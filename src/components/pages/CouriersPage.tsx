import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { ActorContext, saveCourier } from '../../services/dmsService';
import { Courier, Delivery, DeliveryStatus, UserRole } from '../../types/dms';
import { formatDateID } from '../../utils/dateFormat';
import { exportRowsToExcel } from '../../utils/excelExport';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DataTable, DataTableColumn } from '../ui/DataTable';
import { StatusBadge } from '../ui/StatusBadge';

interface CouriersPageProps {
  couriers: Courier[];
  deliveries: Delivery[];
  loading: boolean;
  userRole: UserRole;
  actor: ActorContext;
}

export function CouriersPage({
  couriers,
  deliveries,
  loading,
  userRole,
  actor,
}: CouriersPageProps) {
  const canEdit = userRole === UserRole.ADMIN || userRole === UserRole.OPERATIONS;
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Courier | null>(null);
  const [viewing, setViewing] = useState<Courier | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Courier | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const statsMap = useMemo(() => {
    const map = new Map<string, { assigned: number; delivered: number; failed: number; remaining: number }>();
    for (const d of deliveries) {
      if (!d.courierId) continue;
      if (!map.has(d.courierId)) {
        map.set(d.courierId, { assigned: 0, delivered: 0, failed: 0, remaining: 0 });
      }
      const s = map.get(d.courierId)!;
      s.assigned += 1;
      if (d.status === DeliveryStatus.DELIVERED) s.delivered += 1;
      else if (d.status === DeliveryStatus.FAILED) s.failed += 1;
      else if (d.status === DeliveryStatus.ASSIGNED || d.status === DeliveryStatus.IN_TRANSIT) {
        s.remaining += 1;
      }
    }
    return map;
  }, [deliveries]);

  const openCreate = () => {
    setEditing(null);
    setCode(`CR-${String(couriers.length + 1).padStart(3, '0')}`);
    setName('');
    setPhone('');
    setNotes('');
    setActive(true);
    setModalOpen(true);
  };

  const openEdit = (c: Courier) => {
    setEditing(c);
    setCode(c.courierCode);
    setName(c.name);
    setPhone(c.phone);
    setNotes(c.notes || '');
    setActive(c.active);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim() || !phone.trim()) {
      setFeedback({ type: 'error', text: 'Courier Code, Name, and Phone Number are required.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await saveCourier(
        editing?.id || null,
        {
          courierCode: code.trim(),
          name: name.trim(),
          phone: phone.trim(),
          notes: notes.trim(),
          active,
        },
        actor,
      );
      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: editing ? `Updated courier ${name.trim()}.` : `Added courier ${name.trim()}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save courier.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async () => {
    if (!toggleTarget) return;
    setBusy(true);
    try {
      await saveCourier(
        toggleTarget.id,
        {
          courierCode: toggleTarget.courierCode,
          name: toggleTarget.name,
          phone: toggleTarget.phone,
          notes: toggleTarget.notes,
          active: !toggleTarget.active,
        },
        actor,
      );
      setToggleTarget(null);
      setFeedback({
        type: 'success',
        text: `${toggleTarget.name} is now ${!toggleTarget.active ? 'active' : 'inactive'}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  const columns: DataTableColumn<Courier>[] = [
    {
      key: 'courierCode',
      label: 'Courier ID',
      defaultWidth: 110,
      sortValue: (r) => r.courierCode,
      render: (r) => (
        <span className="font-[family-name:var(--font-mono)] text-xs font-medium text-[#1F2421]">
          {r.courierCode}
        </span>
      ),
    },
    {
      key: 'name',
      label: 'Courier Name',
      defaultWidth: 190,
      sortValue: (r) => r.name,
      render: (r) => <span className="font-medium text-[#1F2421]">{r.name}</span>,
    },
    {
      key: 'phone',
      label: 'Phone Number',
      defaultWidth: 150,
      sortValue: (r) => r.phone,
      render: (r) => <span className="tabular-nums text-xs text-[#535B57]">{r.phone}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      defaultWidth: 110,
      sortValue: (r) => (r.active ? 1 : 0),
      render: (r) =>
        r.active ? (
          <span className="inline-flex items-center rounded bg-[#E8F3EC] px-2 py-0.5 text-xs font-medium text-[#215C3F]">
            Active
          </span>
        ) : (
          <span className="inline-flex items-center rounded bg-[#F2F1EE] px-2 py-0.5 text-xs font-medium text-[#5C625E]">
            Inactive
          </span>
        ),
    },
    {
      key: 'assigned',
      label: 'Total Assigned',
      align: 'right',
      defaultWidth: 115,
      sortValue: (r) => statsMap.get(r.id)?.assigned ?? 0,
      render: (r) => <span className="tabular-nums text-xs">{statsMap.get(r.id)?.assigned ?? 0}</span>,
    },
    {
      key: 'delivered',
      label: 'Delivered',
      align: 'right',
      defaultWidth: 95,
      sortValue: (r) => statsMap.get(r.id)?.delivered ?? 0,
      render: (r) => (
        <span className="tabular-nums text-xs font-medium text-[#215C3F]">
          {statsMap.get(r.id)?.delivered ?? 0}
        </span>
      ),
    },
    {
      key: 'rate',
      label: 'Completion',
      align: 'right',
      defaultWidth: 105,
      sortValue: (r) => {
        const s = statsMap.get(r.id);
        return s && s.assigned > 0 ? s.delivered / s.assigned : 0;
      },
      render: (r) => {
        const s = statsMap.get(r.id);
        const pct = s && s.assigned > 0 ? Math.round((s.delivered / s.assigned) * 100) : 0;
        return <span className="font-[family-name:var(--font-mono)] text-xs tabular-nums">{pct}%</span>;
      },
    },
    {
      key: 'updatedAt',
      label: 'Updated',
      defaultWidth: 115,
      defaultVisible: false,
      sortValue: (r) => r.updatedAt?.toMillis?.() ?? 0,
      render: (r) => <span className="tabular-nums text-xs text-[#767E7A]">{formatDateID(r.updatedAt)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      defaultWidth: 150,
      render: (r) =>
        canEdit ? (
          <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => openEdit(r)}
              className="text-xs font-medium text-[#2F6F6D] hover:underline"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setToggleTarget(r)}
              className="text-xs font-medium text-[#535B57] hover:text-[#1F2421] hover:underline"
            >
              {r.active ? 'Deactivate' : 'Activate'}
            </button>
          </div>
        ) : (
          <span className="text-xs text-[#9BA29E]">View only</span>
        ),
    },
  ];

  const viewingDeliveries = useMemo(() => {
    if (!viewing) return [];
    return deliveries.filter((d) => d.courierId === viewing.id);
  }, [viewing, deliveries]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
            Courier Management
          </h2>
          <p className="mt-1 text-sm text-[#535B57]">
            Master directory of active and inactive couriers. Inactive couriers cannot receive new assignments.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2F6F6D] px-4 py-2 text-sm font-medium text-white hover:bg-[#245957]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Courier</span>
          </button>
        )}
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

      <DataTable
        rows={couriers}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search courier name, code, phone..."
        filterPredicate={(r, q) =>
          r.name.toLowerCase().includes(q) ||
          r.courierCode.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q)
        }
        onRowClick={(c) => setViewing(c)}
        onExport={() =>
          exportRowsToExcel(
            couriers.map((c) => {
              const s = statsMap.get(c.id) ?? { assigned: 0, delivered: 0, failed: 0, remaining: 0 };
              return {
                'Courier Code': c.courierCode,
                Name: c.name,
                Phone: c.phone,
                Status: c.active ? 'Active' : 'Inactive',
                Assigned: s.assigned,
                Delivered: s.delivered,
                Failed: s.failed,
                Remaining: s.remaining,
                'Completion Rate (%)': s.assigned > 0 ? Math.round((s.delivered / s.assigned) * 100) : 0,
              };
            }),
            'FL-DMS_Couriers',
            'Couriers',
          )
        }
        emptyTitle="No couriers registered yet"
        emptyDescription="Add your first courier to begin creating delivery runs and secure mobile links."
      />

      {/* Courier History Drawer */}
      {viewing && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#1F2421]/35 backdrop-blur-[1px]">
          <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#E6E3DC] px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-[#1F2421]">{viewing.name}</h3>
                <p className="mt-0.5 text-xs text-[#767E7A]">
                  {viewing.courierCode} · {viewing.phone} · {viewing.active ? 'Active' : 'Inactive'}
                </p>
              </div>
              <button type="button" onClick={() => setViewing(null)} className="rounded p-1.5 text-[#535B57] hover:bg-[#F3EFE7]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-md border border-[#E6E3DC] bg-[#F8F7F4] p-3">
                  <div className="text-xs text-[#767E7A]">Assigned</div>
                  <div className="mt-1 text-xl font-semibold tabular-nums">{statsMap.get(viewing.id)?.assigned ?? 0}</div>
                </div>
                <div className="rounded-md border border-[#E6E3DC] bg-[#E8F3EC]/60 p-3">
                  <div className="text-xs text-[#215C3F]">Delivered</div>
                  <div className="mt-1 text-xl font-semibold tabular-nums text-[#215C3F]">{statsMap.get(viewing.id)?.delivered ?? 0}</div>
                </div>
                <div className="rounded-md border border-[#E6E3DC] bg-[#F9ECEC]/60 p-3">
                  <div className="text-xs text-[#8C2D2D]">Failed</div>
                  <div className="mt-1 text-xl font-semibold tabular-nums text-[#8C2D2D]">{statsMap.get(viewing.id)?.failed ?? 0}</div>
                </div>
              </div>

              <h4 className="mt-6 text-xs font-semibold uppercase tracking-wide text-[#767E7A]">
                Delivery History ({viewingDeliveries.length})
              </h4>
              <div className="mt-2 divide-y divide-[#EFEDE7]">
                {viewingDeliveries.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#767E7A]">No deliveries assigned yet.</p>
                ) : (
                  viewingDeliveries.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <div className="min-w-0">
                        <div className="font-[family-name:var(--font-mono)] text-xs font-medium text-[#1F2421]">
                          {d.deliveryNumber} · {d.runNumber || '—'}
                        </div>
                        <div className="truncate text-xs text-[#535B57]">{d.recipient}</div>
                        <div className="text-[11px] text-[#767E7A]">{formatDateID(d.deliveryDate)}</div>
                      </div>
                      <StatusBadge status={d.status} />
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/40 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-md rounded-lg border border-[#E6E3DC] bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-3">
              <h3 className="text-base font-semibold text-[#1F2421]">
                {editing ? 'Edit Courier' : 'Add Courier'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#767E7A] hover:text-[#1F2421]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-medium text-[#535B57]">Courier ID *</label>
                <input
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Courier Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Budi Santoso"
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Phone / WhatsApp *</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <label className="flex items-center gap-2 pt-1 text-sm text-[#1F2421]">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBC6BA] text-[#2F6F6D]"
                />
                <span>Active (eligible for new delivery runs)</span>
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md border border-[#E6E3DC] px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-[#2F6F6D] px-4 py-2 text-sm font-medium text-white hover:bg-[#245957] disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Courier'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.active ? 'Deactivate courier?' : 'Activate courier?'}
        description={
          toggleTarget?.active
            ? `${toggleTarget.name} will no longer be eligible for new delivery runs. All historical deliveries remain intact.`
            : `${toggleTarget?.name} will be eligible to receive new delivery runs.`
        }
        confirmLabel={toggleTarget?.active ? 'Deactivate' : 'Activate'}
        destructive={Boolean(toggleTarget?.active)}
        busy={busy}
        onConfirm={() => void handleToggleActive()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
