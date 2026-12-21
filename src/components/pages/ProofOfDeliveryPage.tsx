import { useMemo, useState } from 'react';
import { Camera, Maximize2, Search, X } from 'lucide-react';
import { DeliveryProof } from '../../types/dms';
import { formatDateTimeID, toISODateInputJakarta } from '../../utils/dateFormat';
import { exportRowsToExcel } from '../../utils/excelExport';
import { DataTable, DataTableColumn } from '../ui/DataTable';

interface ProofOfDeliveryPageProps {
  proofs: DeliveryProof[];
  loading: boolean;
}

export function ProofOfDeliveryPage({ proofs, loading }: ProofOfDeliveryPageProps) {
  const [viewMode, setViewMode] = useState<'gallery' | 'table'>('gallery');
  const [search, setSearch] = useState('');
  const [lightbox, setLightbox] = useState<DeliveryProof | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return proofs;
    return proofs.filter(
      (p) =>
        p.deliveryNumber.toLowerCase().includes(q) ||
        p.receivedBy.toLowerCase().includes(q) ||
        (p.recipientCompany || '').toLowerCase().includes(q) ||
        (p.courierName || '').toLowerCase().includes(q),
    );
  }, [proofs, search]);

  const columns: DataTableColumn<DeliveryProof>[] = [
    {
      key: 'photo',
      label: 'Photo',
      defaultWidth: 80,
      render: (p) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setLightbox(p);
          }}
          className="block h-10 w-10 overflow-hidden rounded border border-[#E6E3DC] bg-[#F8F7F4]"
        >
          <img
            src={p.photoUrl}
            alt={`POD ${p.deliveryNumber}`}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        </button>
      ),
    },
    {
      key: 'deliveryNumber',
      label: 'Delivery No.',
      defaultWidth: 140,
      sortValue: (p) => p.deliveryNumber,
      render: (p) => (
        <span className="font-[family-name:var(--font-mono)] text-xs font-semibold text-[#1F2421]">
          {p.deliveryNumber}
        </span>
      ),
    },
    {
      key: 'recipientCompany',
      label: 'Customer / Company',
      defaultWidth: 180,
      sortValue: (p) => p.recipientCompany || '',
      render: (p) => <span className="text-sm text-[#1F2421]">{p.recipientCompany || '—'}</span>,
    },
    {
      key: 'receivedBy',
      label: 'Received By',
      defaultWidth: 160,
      sortValue: (p) => p.receivedBy,
      render: (p) => <span className="font-medium text-[#215C3F]">{p.receivedBy}</span>,
    },
    {
      key: 'courierName',
      label: 'Courier',
      defaultWidth: 150,
      sortValue: (p) => p.courierName || '',
      render: (p) => <span className="text-xs text-[#535B57]">{p.courierName || p.courierId}</span>,
    },
    {
      key: 'deliveredAt',
      label: 'Completion Time',
      defaultWidth: 170,
      sortValue: (p) => p.deliveredAt?.toMillis?.() ?? 0,
      render: (p) => <span className="tabular-nums text-xs text-[#535B57]">{formatDateTimeID(p.deliveredAt)}</span>,
    },
  ];

  const handleExport = () => {
    exportRowsToExcel(
      filtered.map((p) => ({
        'Delivery Number': p.deliveryNumber,
        Customer: p.recipientCompany || '',
        'Received By': p.receivedBy,
        Courier: p.courierName || p.courierId,
        'Completed At': formatDateTimeID(p.deliveredAt),
        'Storage Path': p.photoPath,
      })),
      `FL-DMS_POD_${toISODateInputJakarta(new Date())}`,
      'Proof of Delivery',
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
            Proof of Delivery
          </h2>
          <p className="mt-1 text-sm text-[#535B57]">
            Verified recipient names, server timestamps, and delivery photos stored securely in Firebase Storage.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-md border border-[#E6E3DC] bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('gallery')}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'gallery' ? 'bg-[#EAF2F1] text-[#245957]' : 'text-[#535B57] hover:text-[#1F2421]'
            }`}
          >
            Gallery
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'table' ? 'bg-[#EAF2F1] text-[#245957]' : 'text-[#535B57] hover:text-[#1F2421]'
            }`}
          >
            Table
          </button>
        </div>
      </div>

      {viewMode === 'gallery' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#767E7A]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search delivery no., recipient, courier..."
                className="w-full rounded-md border border-[#E6E3DC] bg-white py-2 pl-9 pr-3 text-sm focus:border-[#2F6F6D] focus:outline-none"
              />
            </div>
            <span className="text-xs text-[#767E7A] tabular-nums">
              {filtered.length} verified proof records
            </span>
          </div>

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-72 animate-pulse rounded-lg border border-[#E6E3DC] bg-white" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-[#E6E3DC] bg-white px-6 py-16 text-center">
              <Camera className="mx-auto h-8 w-8 text-[#9BA29E]" />
              <p className="mt-3 text-sm font-medium text-[#1F2421]">No proof-of-delivery photos yet</p>
              <p className="mt-1 text-xs text-[#767E7A]">
                When couriers submit delivery confirmation and photos from their mobile links, they appear here instantly.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((proof) => (
                <div
                  key={proof.id}
                  onClick={() => setLightbox(proof)}
                  className="group cursor-pointer overflow-hidden rounded-lg border border-[#E6E3DC] bg-white transition-colors hover:border-[#2F6F6D]"
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-[#F3EFE7]">
                    <img
                      src={proof.photoUrl}
                      alt={`Proof for ${proof.deliveryNumber}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                    <span className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded bg-[#1F2421]/60 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <Maximize2 className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className="p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-[family-name:var(--font-mono)] text-xs font-semibold text-[#1F2421]">
                        {proof.deliveryNumber}
                      </span>
                      <span className="truncate text-[11px] text-[#767E7A]">
                        {proof.courierName || 'Courier'}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-sm font-medium text-[#1F2421]">
                      {proof.recipientCompany || 'Customer'}
                    </div>
                    <div className="mt-0.5 text-xs text-[#215C3F]">
                      Received by {proof.receivedBy}
                    </div>
                    <div className="mt-1.5 text-[11px] tabular-nums text-[#767E7A]">
                      {formatDateTimeID(proof.deliveredAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <DataTable
          rows={filtered}
          columns={columns}
          loading={loading}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search delivery no., recipient, courier..."
          filterPredicate={() => true}
          onRowClick={(p) => setLightbox(p)}
          onExport={handleExport}
          emptyTitle="No proof records found"
          emptyDescription="Proof records appear automatically once couriers complete deliveries."
        />
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/80 p-4 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div
            className="w-full max-w-3xl overflow-hidden rounded-lg bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E6E3DC] px-5 py-3.5">
              <div>
                <div className="font-[family-name:var(--font-mono)] text-sm font-semibold text-[#1F2421]">
                  {lightbox.deliveryNumber}
                </div>
                <div className="text-xs text-[#535B57]">
                  {lightbox.recipientCompany || '—'} · Received by{' '}
                  <strong className="text-[#215C3F]">{lightbox.receivedBy}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="rounded p-1.5 text-[#535B57] hover:bg-[#F3EFE7]"
                aria-label="Close photo"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto bg-[#F8F7F4] p-4">
              <img
                src={lightbox.photoUrl}
                alt={`Proof for ${lightbox.deliveryNumber}`}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[64vh] w-auto rounded object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E3DC] px-5 py-3 text-xs text-[#535B57]">
              <span>Courier: {lightbox.courierName || lightbox.courierId}</span>
              <span className="tabular-nums">{formatDateTimeID(lightbox.deliveredAt)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
