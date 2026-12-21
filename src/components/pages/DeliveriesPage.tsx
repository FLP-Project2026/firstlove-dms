import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Edit3,
  Plus,
  RotateCcw,
  Truck,
  X,
} from 'lucide-react';
import {
  ActorContext,
  adminUpdateDeliveryStatus,
  createDelivery,
  reassignSingleDelivery,
  updateDeliveryDetails,
} from '../../services/dmsService';
import {
  Courier,
  Delivery,
  DeliveryProof,
  DeliveryStatus,
  Outlet,
  UserRole,
} from '../../types/dms';
import { formatDateID, formatDateTimeID, toISODateInputJakarta } from '../../utils/dateFormat';
import { exportRowsToExcel } from '../../utils/excelExport';
import { buildCourierRunUrl } from '../../utils/token';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DataTable, DataTableColumn } from '../ui/DataTable';
import { StatusBadge } from '../ui/StatusBadge';

interface DeliveriesPageProps {
  deliveries: Delivery[];
  couriers: Courier[];
  outlets: Outlet[];
  proofs: DeliveryProof[];
  loading: boolean;
  userRole: UserRole;
  actor: ActorContext;
  selectedDelivery: Delivery | null;
  onSelectDelivery: (d: Delivery | null) => void;
  onGoToAssign: (ids: string[]) => void;
}

export function DeliveriesPage({
  deliveries,
  couriers,
  outlets,
  proofs,
  loading,
  userRole,
  actor,
  selectedDelivery,
  onSelectDelivery,
  onGoToAssign,
}: DeliveriesPageProps) {
  const canEdit = userRole === UserRole.ADMIN || userRole === UserRole.OPERATIONS;
  const isAdmin = userRole === UserRole.ADMIN;

  const [statusFilter, setStatusFilter] = useState('all');
  const [courierFilter, setCourierFilter] = useState('all');
  const [outletFilter, setOutletFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add Delivery Form state
  const [newNum, setNewNum] = useState('');
  const [newDate, setNewDate] = useState(toISODateInputJakarta(new Date()));
  const [newOutletId, setNewOutletId] = useState(outlets[0]?.id || 'OUT-HO');
  const [newRecipient, setNewRecipient] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newItem, setNewItem] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newNotes, setNewNotes] = useState('');

  // Detail Drawer Edit / Reassign / Correction state
  const [editMode, setEditMode] = useState(false);
  const [editRecipient, setEditRecipient] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editItem, setEditItem] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editNotes, setEditNotes] = useState('');
  const [reassignCourierId, setReassignCourierId] = useState('');
  const [correctionStatus, setCorrectionStatus] = useState<DeliveryStatus>(DeliveryStatus.RETURNED);
  const [correctionReason, setCorrectionReason] = useState('');
  const [confirmCorrection, setConfirmCorrection] = useState(false);

  const activeCouriers = useMemo(() => couriers.filter((c) => c.active), [couriers]);

  const filtered = useMemo(() => {
    return deliveries.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (courierFilter === 'unassigned' && d.courierId) return false;
      if (courierFilter !== 'all' && courierFilter !== 'unassigned' && d.courierId !== courierFilter) {
        return false;
      }
      if (outletFilter !== 'all' && d.outletId !== outletFilter) return false;
      const iso = toISODateInputJakarta(d.deliveryDate);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      return true;
    });
  }, [deliveries, statusFilter, courierFilter, outletFilter, dateFrom, dateTo]);

  const relatedProof = useMemo(() => {
    if (!selectedDelivery) return null;
    return (
      proofs.find((p) => p.id === selectedDelivery.lastProofId) ||
      proofs.find((p) => p.deliveryId === selectedDelivery.id) ||
      null
    );
  }, [selectedDelivery, proofs]);

  useEffect(() => {
    if (!selectedDelivery) return;
    setEditMode(false);
    setEditRecipient(selectedDelivery.recipient);
    setEditPhone(selectedDelivery.phone || '');
    setEditAddress(selectedDelivery.address);
    setEditItem(selectedDelivery.itemDescription || '');
    setEditQty(String(selectedDelivery.quantity));
    setEditNotes(selectedDelivery.notes || '');
    setReassignCourierId('');
    setCorrectionReason('');
    setCorrectionStatus(
      selectedDelivery.status === DeliveryStatus.FAILED
        ? DeliveryStatus.RETURNED
        : DeliveryStatus.PENDING,
    );
  }, [selectedDelivery?.id]);

  const openDetail = (d: Delivery) => {
    onSelectDelivery(d);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNum.trim() || !newRecipient.trim() || !newAddress.trim()) {
      setFeedback({ type: 'error', text: 'Delivery Number, Recipient, and Address are required.' });
      return;
    }
    const duplicate = deliveries.some(
      (d) => d.deliveryNumber.trim().toLowerCase() === newNum.trim().toLowerCase(),
    );
    if (duplicate) {
      setFeedback({ type: 'error', text: `Delivery Number "${newNum.trim()}" already exists.` });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const outlet = outlets.find((o) => o.id === newOutletId);
      await createDelivery(
        {
          deliveryNumber: newNum.trim(),
          deliveryDate: new Date(`${newDate}T09:00:00+07:00`),
          outletId: outlet?.id || newOutletId || 'OUT-HO',
          outletName: outlet?.name || 'Head Office',
          recipient: newRecipient.trim(),
          phone: newPhone.trim(),
          address: newAddress.trim(),
          itemDescription: newItem.trim(),
          quantity: Number(newQty) || 1,
          notes: newNotes.trim(),
        },
        actor,
      );
      setShowAddModal(false);
      setNewNum('');
      setNewRecipient('');
      setNewPhone('');
      setNewAddress('');
      setNewItem('');
      setNewQty('1');
      setNewNotes('');
      setFeedback({ type: 'success', text: 'Delivery created successfully.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create delivery.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!selectedDelivery) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateDeliveryDetails(
        selectedDelivery,
        {
          recipient: editRecipient.trim(),
          phone: editPhone.trim(),
          address: editAddress.trim(),
          itemDescription: editItem.trim(),
          quantity: Number(editQty) || 1,
          notes: editNotes.trim(),
        },
        actor,
      );
      setEditMode(false);
      setFeedback({ type: 'success', text: `Updated ${selectedDelivery.deliveryNumber}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleReassign = async () => {
    if (!selectedDelivery || !reassignCourierId) return;
    const courier = activeCouriers.find((c) => c.id === reassignCourierId);
    if (!courier) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await reassignSingleDelivery(selectedDelivery, courier, actor);
      setReassignCourierId('');
      setFeedback({
        type: 'success',
        text: `Reassigned ${selectedDelivery.deliveryNumber} to ${courier.name} (${res.runNumber}).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Reassignment failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusCorrection = async () => {
    if (!selectedDelivery) return;
    setBusy(true);
    setFeedback(null);
    try {
      await adminUpdateDeliveryStatus(selectedDelivery, correctionStatus, correctionReason.trim(), actor);
      setConfirmCorrection(false);
      setCorrectionReason('');
      setFeedback({
        type: 'success',
        text: `Status for ${selectedDelivery.deliveryNumber} updated to ${correctionStatus}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Status update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const columns: DataTableColumn<Delivery>[] = [
    {
      key: 'deliveryNumber',
      label: 'Delivery No.',
      defaultWidth: 135,
      sortValue: (r) => r.deliveryNumber,
      render: (r) => (
        <span className="font-[family-name:var(--font-mono)] text-xs font-medium text-[#1F2421]">
          {r.deliveryNumber}
        </span>
      ),
    },
    {
      key: 'deliveryDate',
      label: 'Date',
      defaultWidth: 110,
      sortValue: (r) => r.deliveryDate?.toMillis?.() ?? 0,
      render: (r) => <span className="tabular-nums text-xs text-[#535B57]">{formatDateID(r.deliveryDate)}</span>,
    },
    {
      key: 'outlet',
      label: 'Outlet',
      defaultWidth: 145,
      sortValue: (r) => r.outletName || r.outletId,
      render: (r) => <span className="text-xs text-[#535B57]">{r.outletName || r.outletId}</span>,
    },
    {
      key: 'recipient',
      label: 'Recipient',
      defaultWidth: 190,
      sortValue: (r) => r.recipient,
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-[#1F2421]">{r.recipient}</div>
          <div className="truncate text-xs text-[#767E7A]">{r.phone || '—'}</div>
        </div>
      ),
    },
    {
      key: 'address',
      label: 'Address',
      defaultWidth: 220,
      sortValue: (r) => r.address,
      render: (r) => <div className="line-clamp-1 max-w-[240px] text-xs text-[#535B57]">{r.address}</div>,
    },
    {
      key: 'itemDescription',
      label: 'Item',
      defaultWidth: 180,
      defaultVisible: true,
      render: (r) => <span className="line-clamp-1 text-xs text-[#535B57]">{r.itemDescription || '—'}</span>,
    },
    {
      key: 'quantity',
      label: 'Qty',
      defaultWidth: 70,
      align: 'right',
      sortValue: (r) => r.quantity,
      render: (r) => <span className="tabular-nums text-xs font-medium">{r.quantity}</span>,
    },
    {
      key: 'courier',
      label: 'Courier / Run',
      defaultWidth: 155,
      sortValue: (r) => r.courierName || '',
      render: (r) =>
        r.courierName ? (
          <div className="text-xs">
            <div className="font-medium text-[#1F2421]">{r.courierName}</div>
            <div className="font-[family-name:var(--font-mono)] text-[11px] text-[#767E7A]">{r.runNumber}</div>
          </div>
        ) : (
          <span className="text-xs text-[#9BA29E]">Unassigned</span>
        ),
    },
    {
      key: 'status',
      label: 'Status',
      defaultWidth: 125,
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'updatedAt',
      label: 'Updated',
      defaultWidth: 150,
      defaultVisible: false,
      sortValue: (r) => r.updatedAt?.toMillis?.() ?? 0,
      render: (r) => <span className="tabular-nums text-xs text-[#767E7A]">{formatDateTimeID(r.updatedAt)}</span>,
    },
  ];

  const handleExport = () => {
    exportRowsToExcel(
      filtered.map((d) => ({
        'Delivery Number': d.deliveryNumber,
        'Delivery Date': formatDateID(d.deliveryDate),
        Outlet: d.outletName || d.outletId,
        Recipient: d.recipient,
        Phone: d.phone || '',
        Address: d.address,
        Item: d.itemDescription || '',
        Quantity: d.quantity,
        Notes: d.notes || '',
        Courier: d.courierName || '',
        'Run Number': d.runNumber || '',
        Status: d.status,
        'Received By': d.receivedBy || '',
        'Delivered At': formatDateTimeID(d.deliveredAt),
        'Failure Reason': d.failureReason || '',
        'Last Updated': formatDateTimeID(d.updatedAt),
      })),
      `FL-DMS_Deliveries_${toISODateInputJakarta(new Date())}`,
      'Deliveries',
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
            Delivery Management
          </h2>
          <p className="mt-1 text-sm text-[#535B57]">
            Central database of all deliveries, assignments, and completion details.
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => onGoToAssign(selectedIds)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#2F6F6D] bg-[#EAF2F1] px-3.5 py-2 text-sm font-medium text-[#245957] hover:bg-[#dcebe9]"
              >
                <Truck className="h-4 w-4" />
                <span>Assign Selected ({selectedIds.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#2F6F6D] px-4 py-2 text-sm font-medium text-white hover:bg-[#245957]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Delivery</span>
            </button>
          </div>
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
        rows={filtered}
        columns={columns}
        loading={loading}
        selectable={canEdit}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        searchPlaceholder="Search delivery no., recipient, address, phone..."
        filterPredicate={(r, q) =>
          r.deliveryNumber.toLowerCase().includes(q) ||
          r.recipient.toLowerCase().includes(q) ||
          r.address.toLowerCase().includes(q) ||
          (r.phone || '').toLowerCase().includes(q) ||
          (r.courierName || '').toLowerCase().includes(q) ||
          (r.itemDescription || '').toLowerCase().includes(q)
        }
        onRowClick={openDetail}
        onExport={handleExport}
        toolbarExtra={
          <>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-2 text-xs text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value={DeliveryStatus.PENDING}>Pending</option>
              <option value={DeliveryStatus.ASSIGNED}>Assigned</option>
              <option value={DeliveryStatus.IN_TRANSIT}>In Transit</option>
              <option value={DeliveryStatus.DELIVERED}>Delivered</option>
              <option value={DeliveryStatus.FAILED}>Failed</option>
              <option value={DeliveryStatus.RETURNED}>Returned</option>
            </select>
            <select
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value)}
              aria-label="Filter by outlet"
              className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-2 text-xs text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none"
            >
              <option value="all">All Outlets</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <select
              value={courierFilter}
              onChange={(e) => setCourierFilter(e.target.value)}
              aria-label="Filter by courier"
              className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-2 text-xs text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none"
            >
              <option value="all">All Couriers</option>
              <option value="unassigned">Unassigned</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="From date"
              className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none"
            />
            {(statusFilter !== 'all' || courierFilter !== 'all' || outletFilter !== 'all' || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setCourierFilter('all');
                  setOutletFilter('all');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="inline-flex items-center gap-1 rounded px-2 py-1.5 text-xs text-[#535B57] hover:bg-[#F3EFE7]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </>
        }
        emptyTitle="No deliveries match your filters"
        emptyDescription="Add a delivery manually or import your Excel export file."
      />

      {/* Detail Slide-Over Drawer */}
      {selectedDelivery && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#1F2421]/35 backdrop-blur-[1px]">
          <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#E6E3DC] px-6 py-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-[family-name:var(--font-mono)] text-base font-semibold text-[#1F2421]">
                    {selectedDelivery.deliveryNumber}
                  </span>
                  <StatusBadge status={selectedDelivery.status} />
                </div>
                <p className="mt-1 text-xs text-[#767E7A]">
                  {formatDateID(selectedDelivery.deliveryDate)} · {selectedDelivery.outletName || selectedDelivery.outletId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectDelivery(null)}
                className="rounded p-1.5 text-[#535B57] hover:bg-[#F3EFE7]"
                aria-label="Close details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {/* Recipient / Order Info */}
              <section>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[#535B57]">
                    Delivery Details
                  </h4>
                  {canEdit && selectedDelivery.status !== DeliveryStatus.DELIVERED && !editMode && (
                    <button
                      type="button"
                      onClick={() => setEditMode(true)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#2F6F6D] hover:underline"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>

                {!editMode ? (
                  <dl className="mt-3 divide-y divide-[#EFEDE7] text-sm">
                    <div className="flex justify-between gap-4 py-2">
                      <dt className="text-[#767E7A]">Recipient</dt>
                      <dd className="text-right font-medium text-[#1F2421]">{selectedDelivery.recipient}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-2">
                      <dt className="text-[#767E7A]">Phone</dt>
                      <dd className="text-right tabular-nums text-[#1F2421]">{selectedDelivery.phone || '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-2">
                      <dt className="text-[#767E7A]">Address</dt>
                      <dd className="max-w-[300px] text-right text-[#1F2421]">{selectedDelivery.address}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-2">
                      <dt className="text-[#767E7A]">Items</dt>
                      <dd className="text-right text-[#1F2421]">{selectedDelivery.itemDescription || '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-2">
                      <dt className="text-[#767E7A]">Quantity</dt>
                      <dd className="text-right font-medium tabular-nums text-[#1F2421]">{selectedDelivery.quantity}</dd>
                    </div>
                    {selectedDelivery.notes && (
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-[#767E7A]">Notes</dt>
                        <dd className="max-w-[300px] text-right text-[#535B57]">{selectedDelivery.notes}</dd>
                      </div>
                    )}
                  </dl>
                ) : (
                  <div className="mt-3 space-y-3">
                    <input
                      type="text"
                      value={editRecipient}
                      onChange={(e) => setEditRecipient(e.target.value)}
                      placeholder="Recipient name"
                      className="w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="Phone number"
                      className="w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm"
                    />
                    <textarea
                      value={editAddress}
                      onChange={(e) => setEditAddress(e.target.value)}
                      rows={2}
                      placeholder="Delivery address"
                      className="w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={editItem}
                        onChange={(e) => setEditItem(e.target.value)}
                        placeholder="Item description"
                        className="col-span-2 rounded-md border border-[#E6E3DC] px-3 py-2 text-sm"
                      />
                      <input
                        type="number"
                        min={0}
                        value={editQty}
                        onChange={(e) => setEditQty(e.target.value)}
                        placeholder="Qty"
                        className="rounded-md border border-[#E6E3DC] px-3 py-2 text-sm"
                      />
                    </div>
                    <textarea
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      rows={2}
                      placeholder="Delivery notes"
                      className="w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditMode(false)}
                        className="rounded-md border border-[#E6E3DC] px-3 py-1.5 text-xs font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveEdit()}
                        className="inline-flex items-center gap-1 rounded-md bg-[#2F6F6D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#245957]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Save Changes</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Courier & Run Assignment */}
              <section className="border-t border-[#E6E3DC] pt-5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[#767E7A]">
                  Assignment & Courier Link
                </h4>
                <dl className="mt-3 divide-y divide-[#EFEDE7] text-sm">
                  <div className="flex justify-between py-2">
                    <dt className="text-[#767E7A]">Assigned Courier</dt>
                    <dd className="font-medium text-[#1F2421]">{selectedDelivery.courierName || 'Unassigned'}</dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-[#767E7A]">Delivery Run</dt>
                    <dd className="font-[family-name:var(--font-mono)] text-xs text-[#1F2421]">
                      {selectedDelivery.runNumber || '—'}
                    </dd>
                  </div>
                  {selectedDelivery.runAccessToken && (
                    <div className="py-2">
                      <dt className="text-xs text-[#767E7A]">Courier Run Link</dt>
                      <dd className="mt-1 break-all font-[family-name:var(--font-mono)] text-[11px] text-[#2F6F6D]">
                        {buildCourierRunUrl(selectedDelivery.runAccessToken)}
                      </dd>
                    </div>
                  )}
                </dl>

                {canEdit && selectedDelivery.status !== DeliveryStatus.DELIVERED && (
                  <div className="mt-3 flex gap-2">
                    <select
                      value={reassignCourierId}
                      onChange={(e) => setReassignCourierId(e.target.value)}
                      className="flex-1 rounded-md border border-[#E6E3DC] bg-white px-3 py-2 text-xs text-[#1F2421]"
                    >
                      <option value="">Select active courier to assign / reassign...</option>
                      {activeCouriers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.courierCode})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!reassignCourierId || busy}
                      onClick={() => void handleReassign()}
                      className="rounded-md bg-[#2F6F6D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#245957] disabled:opacity-40"
                    >
                      Assign
                    </button>
                  </div>
                )}
              </section>

              {/* Proof of Delivery / Failure Details */}
              {(relatedProof || selectedDelivery.status === DeliveryStatus.DELIVERED) && (
                <section className="border-t border-[#E6E3DC] pt-5">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#767E7A]">
                    <Camera className="h-3.5 w-3.5" />
                    <span>Proof of Delivery</span>
                  </h4>
                  <div className="mt-3 rounded-lg border border-[#E6E3DC] bg-[#F8F7F4] p-4">
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-[#767E7A]">Received By</span>
                        <div className="mt-0.5 font-medium text-[#1F2421]">
                          {relatedProof?.receivedBy || selectedDelivery.receivedBy || '—'}
                        </div>
                      </div>
                      <div>
                        <span className="text-[#767E7A]">Completion Time</span>
                        <div className="mt-0.5 tabular-nums font-medium text-[#1F2421]">
                          {formatDateTimeID(relatedProof?.deliveredAt || selectedDelivery.deliveredAt)}
                        </div>
                      </div>
                    </div>
                    {relatedProof?.photoUrl && (
                      <div className="mt-3 overflow-hidden rounded-md border border-[#E6E3DC] bg-white">
                        <img
                          src={relatedProof.photoUrl}
                          alt={`Proof of delivery for ${selectedDelivery.deliveryNumber}`}
                          referrerPolicy="no-referrer"
                          className="max-h-72 w-full object-contain"
                        />
                      </div>
                    )}
                  </div>
                </section>
              )}

              {selectedDelivery.status === DeliveryStatus.FAILED && (
                <section className="border-t border-[#E6E3DC] pt-5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[#8C2D2D]">
                    Failed Delivery Report
                  </h4>
                  <div className="mt-2 rounded-md border border-[#E6C5C5] bg-[#F9ECEC] p-3.5 text-sm text-[#8C2D2D]">
                    <div className="font-medium">{selectedDelivery.failureReason || 'Unspecified reason'}</div>
                    {selectedDelivery.failureNote && (
                      <div className="mt-1 text-xs">{selectedDelivery.failureNote}</div>
                    )}
                    <div className="mt-2 text-xs opacity-80">
                      Reported: {formatDateTimeID(selectedDelivery.failedAt)}
                    </div>
                  </div>
                </section>
              )}

              {/* Original Source Excel Data (Traceability) */}
              {selectedDelivery.rawSourceData && Object.keys(selectedDelivery.rawSourceData).length > 0 && (
                <section className="border-t border-[#E6E3DC] pt-5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[#767E7A]">
                    Original Source Excel Data
                  </h4>
                  <dl className="mt-2 divide-y divide-[#EFEDE7] rounded-md border border-[#E6E3DC] bg-[#FAF9F6] px-3 text-xs">
                    {Object.entries(selectedDelivery.rawSourceData).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-4 py-1.5">
                        <dt className="truncate font-medium text-[#535B57]">{k}</dt>
                        <dd className="truncate text-right text-[#1F2421]">{String(v ?? '—')}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}

              {/* Admin Status Correction */}
              {isAdmin && (
                <section className="border-t border-[#E6E3DC] pt-5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[#767E7A]">
                    Administrator Status Override (Audited)
                  </h4>
                  <div className="mt-2.5 space-y-2">
                    <select
                      value={correctionStatus}
                      onChange={(e) => setCorrectionStatus(e.target.value as DeliveryStatus)}
                      className="w-full rounded-md border border-[#E6E3DC] bg-white px-3 py-2 text-xs"
                    >
                      <option value={DeliveryStatus.PENDING}>Pending</option>
                      <option value={DeliveryStatus.RETURNED}>Returned to Outlet</option>
                      <option value={DeliveryStatus.FAILED}>Failed</option>
                    </select>
                    <input
                      type="text"
                      value={correctionReason}
                      onChange={(e) => setCorrectionReason(e.target.value)}
                      placeholder="Reason for status correction (logged in audit trail)"
                      className="w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setConfirmCorrection(true)}
                      disabled={busy || !correctionReason.trim()}
                      className="rounded-md border border-[#E6E3DC] bg-white px-3.5 py-2 text-xs font-medium text-[#1F2421] hover:bg-[#F3EFE7] disabled:opacity-40"
                    >
                      Apply Audited Correction
                    </button>
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Delivery Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/40 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="w-full max-w-lg rounded-lg border border-[#E6E3DC] bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-3">
              <h3 className="text-base font-semibold text-[#1F2421]">Add Delivery Record</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-[#767E7A] hover:text-[#1F2421]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-[#535B57]">Delivery Number *</label>
                <input
                  required
                  value={newNum}
                  onChange={(e) => setNewNum(e.target.value)}
                  placeholder="e.g. DO-2026-001"
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Delivery Date *</label>
                <input
                  required
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-[#535B57]">Origin Outlet</label>
                <select
                  value={newOutletId}
                  onChange={(e) => setNewOutletId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] bg-white px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                >
                  {outlets.length === 0 && <option value="OUT-HO">Head Office</option>}
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Recipient Name *</label>
                <input
                  required
                  value={newRecipient}
                  onChange={(e) => setNewRecipient(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Recipient Phone</label>
                <input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="0812..."
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-[#535B57]">Delivery Address *</label>
                <textarea
                  required
                  rows={2}
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Item Description</label>
                <input
                  value={newItem}
                  onChange={(e) => setNewItem(e.target.value)}
                  placeholder="Whole Mille Crepe"
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Quantity</label>
                <input
                  type="number"
                  min={1}
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-[#535B57]">Notes</label>
                <input
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm focus:border-[#2F6F6D] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-md border border-[#E6E3DC] px-4 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F8F7F4]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-[#2F6F6D] px-4 py-2 text-sm font-medium text-white hover:bg-[#245957] disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Delivery'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={confirmCorrection}
        title="Confirm status correction"
        description={`Change ${selectedDelivery?.deliveryNumber ?? ''} from "${selectedDelivery?.status}" to "${correctionStatus}"? This action will be permanently recorded in the audit log.`}
        confirmLabel="Confirm Correction"
        destructive
        busy={busy}
        onConfirm={() => void handleStatusCorrection()}
        onCancel={() => setConfirmCorrection(false)}
      />
    </div>
  );
}
