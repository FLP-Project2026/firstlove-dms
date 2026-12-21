import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  MapPin,
  Phone,
  RefreshCw,
  Truck,
} from 'lucide-react';
import {
  courierReportFailedDelivery,
  courierStartDeliveryRun,
  courierSubmitProofOfDelivery,
  fetchCourierLinkManifest,
  uploadProofPhoto,
} from '../../services/dmsService';
import {
  CourierLinkManifest,
  CourierStopSnapshot,
  DeliveryStatus,
  FAILURE_REASONS,
} from '../../types/dms';
import { formatDateTimeID } from '../../utils/dateFormat';
import { CompressedImageResult, compressImageFile, formatBytes } from '../../utils/imageCompress';
import { StatusBadge } from '../ui/StatusBadge';

interface CourierPortalPageProps {
  accessToken: string;
  onExitPreview?: () => void;
}

export function CourierPortalPage({ accessToken, onExitPreview }: CourierPortalPageProps) {
  const [manifest, setManifest] = useState<CourierLinkManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedStop, setSelectedStop] = useState<CourierStopSnapshot | null>(null);
  const [mode, setMode] = useState<'confirm' | 'fail'>('confirm');

  // Proof of Delivery form
  const [receivedBy, setReceivedBy] = useState('');
  const [compressed, setCompressed] = useState<CompressedImageResult | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  // Failed Delivery form
  const [failureReason, setFailureReason] = useState<string>(FAILURE_REASONS[0]);
  const [failureNote, setFailureNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const loadManifest = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchCourierLinkManifest(accessToken);
      if (!data) {
        setLoadError('This delivery run link is invalid or has expired. Please contact Head Office.');
      } else if (!data.active) {
        setLoadError('This delivery run link has been deactivated by Head Office.');
      } else {
        setManifest(data);
      }
    } catch {
      setLoadError('Could not load delivery run. Check your internet connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadManifest();
  }, [accessToken]);

  useEffect(() => {
    return () => {
      if (compressed?.previewUrl) URL.revokeObjectURL(compressed.previewUrl);
    };
  }, [compressed]);

  const stats = useMemo(() => {
    if (!manifest) return { total: 0, completed: 0, failed: 0, remaining: 0, hasAssigned: false };
    let completed = 0;
    let failed = 0;
    let hasAssigned = false;
    for (const id of manifest.deliveryIds) {
      const st = manifest.itemsStatus[id]?.status ?? DeliveryStatus.ASSIGNED;
      if (st === DeliveryStatus.DELIVERED) completed += 1;
      else if (st === DeliveryStatus.FAILED || st === DeliveryStatus.RETURNED) failed += 1;
      else if (st === DeliveryStatus.ASSIGNED) hasAssigned = true;
    }
    const total = manifest.deliveryIds.length;
    return {
      total,
      completed,
      failed,
      remaining: Math.max(0, total - completed - failed),
      hasAssigned,
    };
  }, [manifest]);

  const handleStartRun = async () => {
    if (!manifest) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await courierStartDeliveryRun(accessToken, manifest);
      await loadManifest();
      setActionSuccess('Delivery run started. Drive safely!');
    } catch {
      setActionError('Could not start run. Please check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    setActionError(null);
    try {
      const result = await compressImageFile(file, 1280, 0.78);
      if (compressed?.previewUrl) URL.revokeObjectURL(compressed.previewUrl);
      setCompressed(result);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not process photo.');
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manifest || !selectedStop) return;
    if (!receivedBy.trim()) {
      setActionError('Please enter the recipient name who received the delivery.');
      return;
    }
    if (!compressed) {
      setActionError('Please take or select a proof-of-delivery photo.');
      return;
    }
    if (!navigator.onLine) {
      setActionError('No internet connection detected. Please reconnect and tap Submit again.');
      return;
    }

    setSubmitting(true);
    setActionError(null);
    setUploadProgress(5);
    try {
      const { photoPath, photoUrl } = await uploadProofPhoto(
        selectedStop.deliveryId,
        compressed.blob,
        (pct) => setUploadProgress(pct),
      );

      await courierSubmitProofOfDelivery({
        accessToken,
        manifest,
        stop: selectedStop,
        receivedBy: receivedBy.trim(),
        photoPath,
        photoUrl,
      });

      setActionSuccess(`Delivery ${selectedStop.deliveryNumber} confirmed as Delivered.`);
      setSelectedStop(null);
      setReceivedBy('');
      setCompressed(null);
      setUploadProgress(0);
      await loadManifest();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg.includes('storage/unauthorized')) {
        setActionError('Photo upload permission is not enabled yet. Please ask Head Office to publish storage.rules in Firebase Storage.');
      } else {
        setActionError('Upload failed due to a connection or server error. Your photo is still selected — please try again.');
      }
      setUploadProgress(0);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitFailed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manifest || !selectedStop) return;
    if (!navigator.onLine) {
      setActionError('No internet connection detected. Please reconnect and try again.');
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      await courierReportFailedDelivery({
        accessToken,
        manifest,
        stop: selectedStop,
        reason: failureReason,
        note: failureNote.trim(),
      });
      setActionSuccess(`Reported ${selectedStop.deliveryNumber} as Failed Delivery.`);
      setSelectedStop(null);
      setFailureNote('');
      await loadManifest();
    } catch {
      setActionError('Could not save failed delivery report. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F7F4] p-6">
        <div className="text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#2F6F6D] border-t-transparent" />
          <p className="mt-3 text-sm text-[#535B57]">Loading delivery run...</p>
        </div>
      </div>
    );
  }

  if (loadError || !manifest) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F7F4] p-6">
        <div className="w-full max-w-sm rounded-2xl border border-[#E6E3DC] bg-white p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-[#8C2D2D]" />
          <h1 className="mt-3 font-[family-name:var(--font-display)] text-xl font-medium text-[#1F2421]">
            First Love Patisserie
          </h1>
          <p className="mt-2 text-sm text-[#535B57]">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadManifest()}
            className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2F6F6D] px-5 py-2.5 text-sm font-medium text-white"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Retry</span>
          </button>
          {onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="mt-3 block w-full text-xs font-medium text-[#535B57] hover:underline"
            >
              Return to Head Office Dashboard
            </button>
          )}
        </div>
      </div>
    );
  }

  // Detail / Confirmation / Failed Delivery Screen
  if (selectedStop) {
    const statusInfo = manifest.itemsStatus[selectedStop.deliveryId];
    const currentStatus = statusInfo?.status ?? DeliveryStatus.ASSIGNED;
    const isLocked =
      currentStatus === DeliveryStatus.DELIVERED ||
      currentStatus === DeliveryStatus.FAILED ||
      currentStatus === DeliveryStatus.RETURNED;

    return (
      <div className="min-h-screen bg-[#F8F7F4] pb-12">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-[#E6E3DC] bg-white/95 px-4 backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              setSelectedStop(null);
              setActionError(null);
              setCompressed(null);
            }}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#1F2421] active:bg-[#F3EFE7]"
            aria-label="Back to delivery list"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate font-[family-name:var(--font-mono)] text-sm font-semibold text-[#1F2421]">
              {selectedStop.deliveryNumber}
            </div>
          </div>
          <StatusBadge status={currentStatus} />
        </header>

        <main className="mx-auto w-full max-w-2xl space-y-4 p-4">
          {/* Read-only Stop Summary */}
          <div className="rounded-2xl border border-[#E6E3DC] bg-white p-5">
            <h2 className="text-lg font-semibold text-[#1F2421]">{selectedStop.recipient}</h2>
            <div className="mt-2 flex items-start gap-2 text-sm text-[#535B57]">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#2F6F6D]" />
              <span>{selectedStop.address}</span>
            </div>
            {selectedStop.phone && (
              <a
                href={`tel:${selectedStop.phone}`}
                className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E6E3DC] bg-[#F8F7F4] px-4 py-2 text-sm font-medium text-[#245957]"
              >
                <Phone className="h-4 w-4" />
                <span>Call {selectedStop.phone}</span>
              </a>
            )}
            <div className="mt-4 border-t border-[#EFEDE7] pt-3 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-[#767E7A]">Item</span>
                <span className="text-right font-medium text-[#1F2421]">
                  {selectedStop.itemDescription || 'Patisserie Order'}
                </span>
              </div>
              <div className="mt-1.5 flex justify-between gap-4">
                <span className="text-[#767E7A]">Quantity</span>
                <span className="tabular-nums font-semibold text-[#1F2421]">{selectedStop.quantity}</span>
              </div>
              {selectedStop.notes && (
                <div className="mt-2 rounded-lg bg-[#F3EFE7] px-3 py-2 text-xs text-[#535B57]">
                  Note: {selectedStop.notes}
                </div>
              )}
            </div>
          </div>

          {isLocked ? (
            <div className="rounded-2xl border border-[#E6E3DC] bg-white p-5 text-center">
              {currentStatus === DeliveryStatus.DELIVERED ? (
                <>
                  <CheckCircle2 className="mx-auto h-10 w-10 text-[#215C3F]" />
                  <h3 className="mt-2 text-base font-semibold text-[#1F2421]">Delivery Completed</h3>
                  <p className="mt-1 text-sm text-[#535B57]">
                    Received by <strong>{statusInfo?.receivedBy || '—'}</strong>
                  </p>
                  {statusInfo?.deliveredAtMs && (
                    <p className="mt-0.5 text-xs tabular-nums text-[#767E7A]">
                      {formatDateTimeID(statusInfo.deliveredAtMs)}
                    </p>
                  )}
                  {statusInfo?.photoUrl && (
                    <img
                      src={statusInfo.photoUrl}
                      alt="Submitted proof of delivery"
                      referrerPolicy="no-referrer"
                      className="mx-auto mt-4 max-h-64 rounded-xl border border-[#E6E3DC] object-contain"
                    />
                  )}
                </>
              ) : (
                <>
                  <AlertTriangle className="mx-auto h-10 w-10 text-[#8C2D2D]" />
                  <h3 className="mt-2 text-base font-semibold text-[#1F2421]">
                    {currentStatus === DeliveryStatus.RETURNED ? 'Returned' : 'Reported as Failed'}
                  </h3>
                  <p className="mt-1 text-sm text-[#8C2D2D]">{statusInfo?.failureReason || '—'}</p>
                  {statusInfo?.failureNote && (
                    <p className="mt-1 text-xs text-[#535B57]">{statusInfo.failureNote}</p>
                  )}
                </>
              )}
              <p className="mt-4 text-xs text-[#767E7A]">
                Completed records are locked and cannot be edited.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Toggle Action */}
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E6E3DC] bg-white p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('confirm');
                    setActionError(null);
                  }}
                  className={`min-h-[44px] rounded-lg text-sm font-medium transition-colors ${
                    mode === 'confirm' ? 'bg-[#2F6F6D] text-white' : 'text-[#535B57]'
                  }`}
                >
                  Confirm Delivery
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('fail');
                    setActionError(null);
                  }}
                  className={`min-h-[44px] rounded-lg text-sm font-medium transition-colors ${
                    mode === 'fail' ? 'bg-[#8C2D2D] text-white' : 'text-[#535B57]'
                  }`}
                >
                  Failed Delivery
                </button>
              </div>

              {actionError && (
                <div className="rounded-xl border border-[#E6C5C5] bg-[#F9ECEC] p-3.5 text-sm text-[#8C2D2D]">
                  {actionError}
                </div>
              )}

              {mode === 'confirm' ? (
                <form
                  onSubmit={(e) => void handleSubmitProof(e)}
                  className="space-y-4 rounded-2xl border border-[#E6E3DC] bg-white p-5"
                >
                  <div>
                    <label className="text-sm font-medium text-[#1F2421]">
                      Recipient Name (Who received the cake?) *
                    </label>
                    <input
                      required
                      type="text"
                      value={receivedBy}
                      onChange={(e) => setReceivedBy(e.target.value)}
                      placeholder="e.g. Ibu Susi / Security Pak Joko"
                      className="mt-1.5 min-h-[48px] w-full rounded-xl border border-[#CBC6BA] px-3.5 text-base text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none focus:ring-2 focus:ring-[#2F6F6D]/15"
                    />
                  </div>

                  <div>
                    <label className="text-sm font-medium text-[#1F2421]">
                      Proof of Delivery Photo *
                    </label>
                    <input
                      ref={cameraRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handleFilePick(e.target.files?.[0])}
                      className="hidden"
                    />
                    <input
                      ref={galleryRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleFilePick(e.target.files?.[0])}
                      className="hidden"
                    />

                    <div className="mt-2 grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => cameraRef.current?.click()}
                        className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#2F6F6D] bg-[#EAF2F1] px-3 text-sm font-medium text-[#245957]"
                      >
                        <Camera className="h-5 w-5" />
                        <span>Take Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => galleryRef.current?.click()}
                        className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#E6E3DC] bg-[#F8F7F4] px-3 text-sm font-medium text-[#1F2421]"
                      >
                        <ImageIcon className="h-5 w-5" />
                        <span>Gallery</span>
                      </button>
                    </div>

                    {compressed && (
                      <div className="mt-3 overflow-hidden rounded-xl border border-[#E6E3DC] bg-[#F8F7F4]">
                        <img
                          src={compressed.previewUrl}
                          alt="Proof preview"
                          className="max-h-64 w-full object-contain"
                        />
                        <div className="flex items-center justify-between px-3 py-2 text-xs text-[#535B57]">
                          <span>Compressed JPEG ({compressed.width}×{compressed.height})</span>
                          <span className="tabular-nums font-medium">{formatBytes(compressed.sizeBytes)}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {submitting && uploadProgress > 0 && (
                    <div>
                      <div className="flex justify-between text-xs text-[#535B57]">
                        <span>Uploading photo...</span>
                        <span className="tabular-nums">{uploadProgress}%</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#EFEDE7]">
                        <div
                          className="h-full rounded-full bg-[#2F6F6D] transition-all"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#2F6F6D] text-base font-semibold text-white active:scale-[0.99] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-5 w-5" />
                    <span>{submitting ? 'Submitting Proof...' : 'Submit Proof & Complete'}</span>
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={(e) => void handleSubmitFailed(e)}
                  className="space-y-4 rounded-2xl border border-[#E6E3DC] bg-white p-5"
                >
                  <div>
                    <label className="text-sm font-medium text-[#1F2421]">Failure Reason *</label>
                    <select
                      value={failureReason}
                      onChange={(e) => setFailureReason(e.target.value)}
                      className="mt-1.5 min-h-[48px] w-full rounded-xl border border-[#CBC6BA] bg-white px-3 text-base"
                    >
                      {FAILURE_REASONS.map((reason) => (
                        <option key={reason} value={reason}>
                          {reason}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-[#1F2421]">Additional Note (optional)</label>
                    <textarea
                      rows={3}
                      value={failureNote}
                      onChange={(e) => setFailureNote(e.target.value)}
                      placeholder="Describe what happened..."
                      className="mt-1.5 w-full rounded-xl border border-[#CBC6BA] p-3 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#8C2D2D] text-base font-semibold text-white disabled:opacity-50"
                  >
                    <AlertTriangle className="h-5 w-5" />
                    <span>{submitting ? 'Submitting...' : 'Submit Failed Delivery Report'}</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </main>
      </div>
    );
  }

  // Courier Landing Page
  return (
    <div className="min-h-screen bg-[#F8F7F4] pb-12">
      <header className="sticky top-0 z-20 border-b border-[#E6E3DC] bg-white/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div>
            <div className="font-[family-name:var(--font-display)] text-lg font-semibold leading-tight text-[#1F2421]">
              First Love Patisserie
            </div>
            <div className="text-xs text-[#767E7A]">
              {manifest.courierName} · <span className="font-[family-name:var(--font-mono)]">{manifest.runNumber}</span>
            </div>
          </div>
          {onExitPreview ? (
            <button
              type="button"
              onClick={onExitPreview}
              className="rounded-lg border border-[#E6E3DC] px-3 py-1.5 text-xs font-medium text-[#535B57]"
            >
              Exit Preview
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void loadManifest()}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E6E3DC] text-[#535B57]"
              aria-label="Refresh run"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-4 p-4">
        {actionSuccess && (
          <div className="rounded-xl border border-[#C5DEC9] bg-[#E8F3EC] px-4 py-3 text-sm text-[#215C3F]">
            {actionSuccess}
          </div>
        )}
        {actionError && (
          <div className="rounded-xl border border-[#E6C5C5] bg-[#F9ECEC] px-4 py-3 text-sm text-[#8C2D2D]">
            {actionError}
          </div>
        )}

        {/* Counters */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-[#E6E3DC] bg-white p-4 text-center">
            <div className="text-xs text-[#767E7A]">Assigned</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-[#1F2421]">{stats.total}</div>
          </div>
          <div className="rounded-2xl border border-[#E6E3DC] bg-[#E8F3EC]/60 p-4 text-center">
            <div className="text-xs text-[#215C3F]">Completed</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-[#215C3F]">{stats.completed}</div>
          </div>
          <div className="rounded-2xl border border-[#E6E3DC] bg-[#ECF2F6]/60 p-4 text-center">
            <div className="text-xs text-[#2C5574]">Remaining</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-[#2C5574]">{stats.remaining}</div>
          </div>
        </div>

        {/* Start Run CTA */}
        {stats.hasAssigned && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleStartRun()}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#2F6F6D] px-5 text-base font-semibold text-white shadow-sm active:scale-[0.99] disabled:opacity-50"
          >
            <Truck className="h-5 w-5" />
            <span>{submitting ? 'Starting Run...' : 'Start Delivery Run'}</span>
          </button>
        )}

        {/* Stop Cards */}
        <div className="grid gap-3 md:grid-cols-2">
          {manifest.stops.map((stop) => {
            const st = manifest.itemsStatus[stop.deliveryId]?.status ?? DeliveryStatus.ASSIGNED;
            return (
              <button
                key={stop.deliveryId}
                type="button"
                onClick={() => {
                  setSelectedStop(stop);
                  setMode('confirm');
                  setActionError(null);
                  setActionSuccess(null);
                }}
                className="flex w-full flex-col rounded-2xl border border-[#E6E3DC] bg-white p-4 text-left transition-colors active:bg-[#F3EFE7]/60 hover:border-[#2F6F6D]"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-[family-name:var(--font-mono)] text-xs font-semibold text-[#1F2421]">
                    {stop.deliveryNumber}
                  </span>
                  <StatusBadge status={st} />
                </div>
                <div className="mt-2 text-base font-semibold text-[#1F2421]">{stop.recipient}</div>
                <div className="mt-1 text-sm text-[#535B57]">{stop.address}</div>
                <div className="mt-3 flex w-full items-center justify-between border-t border-[#EFEDE7] pt-2.5 text-xs text-[#767E7A]">
                  <span className="truncate">{stop.itemDescription || 'Patisserie Order'}</span>
                  <span className="ml-2 shrink-0 tabular-nums font-medium text-[#1F2421]">
                    Qty {stop.quantity}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
}
