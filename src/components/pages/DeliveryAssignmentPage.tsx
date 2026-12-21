import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, ShieldOff, ShieldCheck, Truck, X } from 'lucide-react';
import {
  ActorContext,
  createDeliveryRun,
  toggleRunLinkActive,
} from '../../services/dmsService';
import {
  Courier,
  Delivery,
  DeliveryRun,
  DeliveryStatus,
  RunStatus,
  UserRole,
} from '../../types/dms';
import { formatDateID, formatDateTimeID } from '../../utils/dateFormat';
import { buildCourierRunUrl, buildWhatsAppShareUrl } from '../../utils/token';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RunStatusLabel } from '../ui/StatusBadge';

interface DeliveryAssignmentPageProps {
  deliveries: Delivery[];
  couriers: Courier[];
  runs: DeliveryRun[];
  userRole: UserRole;
  actor: ActorContext;
  initialSelectedIds: string[];
  onClearInitialSelected: () => void;
  onOpenCourierPreview: (token: string) => void;
}

export function DeliveryAssignmentPage({
  deliveries,
  couriers,
  runs,
  userRole,
  actor,
  initialSelectedIds,
  onClearInitialSelected,
  onOpenCourierPreview,
}: DeliveryAssignmentPageProps) {
  const canEdit = userRole === UserRole.ADMIN || userRole === UserRole.OPERATIONS;
  const activeCouriers = useMemo(() => couriers.filter((c) => c.active), [couriers]);
  const pendingDeliveries = useMemo(
    () => deliveries.filter((d) => d.status === DeliveryStatus.PENDING),
    [deliveries],
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialSelectedIds.filter((id) => pendingDeliveries.some((d) => d.id === id)),
  );
  const [courierId, setCourierId] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [createdLink, setCreatedLink] = useState<{ runNumber: string; courierName: string; courierPhone: string; url: string; token: string; count: number } | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<DeliveryRun | null>(null);

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleAll = () => {
    if (selectedIds.length === pendingDeliveries.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pendingDeliveries.map((d) => d.id));
    }
  };

  const handleCopy = async (url: string, key: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(key);
      setTimeout(() => setCopiedToken((curr) => (curr === key ? null : curr)), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Clipboard access blocked. Please copy the link manually.' });
    }
  };

  const handleCreateRun = async () => {
    const courier = activeCouriers.find((c) => c.id === courierId);
    const chosen = pendingDeliveries.filter((d) => selectedIds.includes(d.id));
    if (!courier) {
      setFeedback({ type: 'error', text: 'Please select an active courier.' });
      return;
    }
    if (chosen.length === 0) {
      setFeedback({ type: 'error', text: 'Select at least one pending delivery.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const result = await createDeliveryRun(courier, chosen, notes.trim(), runs.length, actor);
      const url = buildCourierRunUrl(result.accessToken);
      setCreatedLink({
        runNumber: result.runNumber,
        courierName: courier.name,
        courierPhone: courier.phone,
        url,
        token: result.accessToken,
        count: chosen.length,
      });
      setSelectedIds([]);
      setNotes('');
      onClearInitialSelected();
      setFeedback({
        type: 'success',
        text: `Created ${result.runNumber} for ${courier.name} with ${chosen.length} deliveries.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create run.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRunActive = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    try {
      await toggleRunLinkActive(revokeTarget, !revokeTarget.active, actor);
      setRevokeTarget(null);
      setFeedback({
        type: 'success',
        text: `Courier link for ${revokeTarget.runNumber} is now ${!revokeTarget.active ? 'enabled' : 'disabled'}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  const runLiveProgress = useMemo(() => {
    const map = new Map<string, { total: number; delivered: number; failed: number; inTransit: number }>();
    for (const d of deliveries) {
      if (!d.runId) continue;
      if (!map.has(d.runId)) {
        map.set(d.runId, { total: 0, delivered: 0, failed: 0, inTransit: 0 });
      }
      const p = map.get(d.runId)!;
      p.total += 1;
      if (d.status === DeliveryStatus.DELIVERED) p.delivered += 1;
      else if (d.status === DeliveryStatus.FAILED) p.failed += 1;
      else if (d.status === DeliveryStatus.IN_TRANSIT) p.inTransit += 1;
    }
    return map;
  }, [deliveries]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
          Delivery Assignment & Runs
        </h2>
        <p className="mt-1 text-sm text-[#535B57]">
          Group multiple pending deliveries into one run and generate a single secure mobile link for the courier.
        </p>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-md border px-4 py-2.5 text-sm ${
            feedback.type === 'success'
              ? 'border-[#C5DEC9] bg-[#E8F3EC] text-[#215C3F]'
              : 'border-[#E6C5C5] bg-[#F9ECEC] text-[#8C2D2D]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {createdLink && (
        <div className="rounded-lg border border-[#2F6F6D]/30 bg-[#EAF2F1] p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="text-sm font-semibold text-[#1F2421]">
                {createdLink.runNumber} ready for {createdLink.courierName} ({createdLink.count} deliveries)
              </div>
              <div className="mt-1 break-all font-[family-name:var(--font-mono)] text-xs text-[#245957]">
                {createdLink.url}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy(createdLink.url, 'created')}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#2F6F6D] bg-white px-3 py-2 text-xs font-medium text-[#245957] hover:bg-[#F8F7F4]"
              >
                {copiedToken === 'created' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedToken === 'created' ? 'Copied' : 'Copy Link'}</span>
              </button>
              <a
                href={buildWhatsAppShareUrl(
                  createdLink.courierPhone,
                  createdLink.courierName,
                  createdLink.runNumber,
                  createdLink.url,
                  createdLink.count,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#2F6F6D] px-3 py-2 text-xs font-medium text-white hover:bg-[#245957]"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Send via WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => onOpenCourierPreview(createdLink.token)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E6E3DC] bg-white px-3 py-2 text-xs font-medium text-[#1F2421] hover:bg-[#F8F7F4]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open Link</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Builder Section */}
      {canEdit && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Pending deliveries selector */}
          <div className="rounded-lg border border-[#E6E3DC] bg-white lg:col-span-2">
            <div className="flex items-center justify-between border-b border-[#E6E3DC] px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-[#1F2421]">
                  1. Select Pending Deliveries ({pendingDeliveries.length})
                </h3>
                <p className="text-xs text-[#767E7A]">Choose orders to include in this courier run.</p>
              </div>
              {pendingDeliveries.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="text-xs font-medium text-[#2F6F6D] hover:underline"
                >
                  {selectedIds.length === pendingDeliveries.length ? 'Clear all' : 'Select all'}
                </button>
              )}
            </div>

            <div className="max-h-[380px] divide-y divide-[#EFEDE7] overflow-y-auto">
              {pendingDeliveries.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-[#767E7A]">
                  All deliveries are currently assigned or completed. Import or add pending deliveries first.
                </div>
              ) : (
                pendingDeliveries.map((d) => {
                  const checked = selectedIds.includes(d.id);
                  return (
                    <label
                      key={d.id}
                      className={`flex cursor-pointer items-start gap-3 px-5 py-3 transition-colors ${
                        checked ? 'bg-[#EAF2F1]/55' : 'hover:bg-[#FAF9F6]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelection(d.id)}
                        className="mt-0.5 h-4 w-4 rounded border-[#CBC6BA] text-[#2F6F6D]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-[family-name:var(--font-mono)] text-xs font-semibold text-[#1F2421]">
                            {d.deliveryNumber}
                          </span>
                          <span className="tabular-nums text-xs text-[#767E7A]">
                            {formatDateID(d.deliveryDate)} · Qty {d.quantity}
                          </span>
                        </div>
                        <div className="mt-0.5 text-sm font-medium text-[#1F2421]">{d.recipient}</div>
                        <div className="truncate text-xs text-[#535B57]">{d.address}</div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* Courier Assignment Card */}
          <div className="rounded-lg border border-[#E6E3DC] bg-white p-5">
            <h3 className="text-sm font-semibold text-[#1F2421]">2. Assign Courier</h3>
            <p className="mt-0.5 text-xs text-[#767E7A]">Only active couriers can be assigned.</p>

            <div className="mt-4 space-y-4">
              <div>
                <label className="text-xs font-medium text-[#535B57]">Active Courier</label>
                <select
                  value={courierId}
                  onChange={(e) => setCourierId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] bg-white px-3 py-2.5 text-sm text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none"
                >
                  <option value="">Select courier...</option>
                  {activeCouriers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.courierCode})
                    </option>
                  ))}
                </select>
                {activeCouriers.length === 0 && (
                  <p className="mt-1 text-xs text-[#8C2D2D]">
                    No active couriers found. Add one in Courier Management first.
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs font-medium text-[#535B57]">Dispatch Note (optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Keep chilled, morning dispatch"
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>

              <div className="rounded-md bg-[#F8F7F4] p-3 text-xs text-[#535B57]">
                Selected deliveries:{' '}
                <strong className="tabular-nums text-[#1F2421]">{selectedIds.length}</strong>
              </div>

              <button
                type="button"
                disabled={busy || selectedIds.length === 0 || !courierId}
                onClick={() => void handleCreateRun()}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#2F6F6D] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#245957] disabled:opacity-40"
              >
                <Truck className="h-4 w-4" />
                <span>{busy ? 'Creating Run...' : 'Create Run & Generate Link'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Existing Delivery Runs */}
      <section className="rounded-lg border border-[#E6E3DC] bg-white">
        <div className="border-b border-[#E6E3DC] px-5 py-3.5">
          <h3 className="text-sm font-semibold text-[#1F2421]">Active & Historical Delivery Runs</h3>
          <p className="text-xs text-[#767E7A]">
            Each run carries a unique 256-bit secret link scoped exclusively to its assigned deliveries.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4] text-xs font-semibold text-[#535B57]">
                <th className="px-5 py-2.5">Run No.</th>
                <th className="px-4 py-2.5">Courier</th>
                <th className="px-4 py-2.5">Progress</th>
                <th className="px-4 py-2.5">Link Status</th>
                <th className="px-4 py-2.5">Created</th>
                <th className="px-5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEDE7]">
              {runs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-[#767E7A]">
                    No delivery runs created yet.
                  </td>
                </tr>
              ) : (
                runs.map((run) => {
                  const prog = runLiveProgress.get(run.id) ?? {
                    total: run.deliveryIds.length,
                    delivered: 0,
                    failed: 0,
                    inTransit: 0,
                  };
                  const derivedStatus: RunStatus =
                    prog.delivered + prog.failed >= prog.total && prog.total > 0
                      ? RunStatus.COMPLETED
                      : prog.inTransit > 0
                        ? RunStatus.IN_TRANSIT
                        : run.status;
                  const url = buildCourierRunUrl(run.accessToken);

                  return (
                    <tr key={run.id} className="hover:bg-[#FAF9F6]">
                      <td className="px-5 py-3">
                        <span className="font-[family-name:var(--font-mono)] text-xs font-semibold text-[#1F2421]">
                          {run.runNumber}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#1F2421]">{run.courierName}</div>
                        <div className="text-xs text-[#767E7A]">{run.courierPhone || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <RunStatusLabel status={derivedStatus} />
                          <span className="tabular-nums text-xs text-[#535B57]">
                            {prog.delivered}/{prog.total} done
                            {prog.failed > 0 ? ` · ${prog.failed} failed` : ''}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {run.active ? (
                          <span className="inline-flex items-center gap-1 text-[#215C3F]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Active</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#8C2D2D]">
                            <ShieldOff className="h-3.5 w-3.5" />
                            <span>Revoked</span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-xs text-[#767E7A]">
                        {formatDateTimeID(run.createdAt)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopy(url, run.id)}
                            className="inline-flex items-center gap-1 rounded border border-[#E6E3DC] bg-white px-2.5 py-1 text-xs font-medium text-[#1F2421] hover:bg-[#F3EFE7]"
                          >
                            {copiedToken === run.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            <span>{copiedToken === run.id ? 'Copied' : 'Copy'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenCourierPreview(run.accessToken)}
                            className="inline-flex items-center gap-1 rounded border border-[#E6E3DC] bg-white px-2.5 py-1 text-xs font-medium text-[#2F6F6D] hover:bg-[#EAF2F1]"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>Open</span>
                          </button>
                          {run.courierPhone && run.active && (
                            <a
                              href={buildWhatsAppShareUrl(
                                run.courierPhone,
                                run.courierName,
                                run.runNumber,
                                url,
                                prog.total,
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-[#E6E3DC] bg-white px-2.5 py-1 text-xs font-medium text-[#215C3F] hover:bg-[#E8F3EC]"
                              title="Send via WhatsApp"
                            >
                              <MessageCircle className="h-3 w-3" />
                            </a>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setRevokeTarget(run)}
                              className="px-2 py-1 text-xs text-[#767E7A] hover:text-[#8C2D2D]"
                            >
                              {run.active ? 'Revoke' : 'Enable'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title={revokeTarget?.active ? 'Revoke courier access link?' : 'Re-enable courier access link?'}
        description={
          revokeTarget?.active
            ? `The courier will no longer be able to open or submit updates for ${revokeTarget.runNumber}.`
            : `The courier will regain access to ${revokeTarget?.runNumber}.`
        }
        confirmLabel={revokeTarget?.active ? 'Revoke Link' : 'Enable Link'}
        destructive={Boolean(revokeTarget?.active)}
        busy={busy}
        onConfirm={() => void handleToggleRunActive()}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
}
