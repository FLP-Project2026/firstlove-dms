import { useMemo, useState } from 'react';
import { CalendarDays, RotateCcw } from 'lucide-react';
import { Courier, Delivery, DeliveryStatus, ModuleKey } from '../../types/dms';
import { formatDateID, formatDateTimeID, toISODateInputJakarta } from '../../utils/dateFormat';
import { exportRowsToExcel } from '../../utils/excelExport';
import { DataTable, DataTableColumn } from '../ui/DataTable';
import { StatusBadge } from '../ui/StatusBadge';

interface DashboardPageProps {
  deliveries: Delivery[];
  couriers: Courier[];
  loading: boolean;
  onOpenDelivery: (delivery: Delivery) => void;
  onNavigate: (module: ModuleKey) => void;
}

export function DashboardPage({
  deliveries,
  couriers,
  loading,
  onOpenDelivery,
  onNavigate,
}: DashboardPageProps) {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const dateFiltered = useMemo(() => {
    return deliveries.filter((d) => {
      const iso = toISODateInputJakarta(d.deliveryDate);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      return true;
    });
  }, [deliveries, dateFrom, dateTo]);

  const counts = useMemo(() => {
    const summary = {
      total: dateFiltered.length,
      pending: 0,
      assigned: 0,
      in_transit: 0,
      delivered: 0,
      failed: 0,
      returned: 0,
    };
    for (const d of dateFiltered) {
      if (d.status in summary) {
        summary[d.status as keyof typeof summary] += 1;
      }
    }
    return summary;
  }, [dateFiltered]);

  const courierSummary = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; active: boolean; assigned: number; delivered: number; failed: number; remaining: number }
    >();
    for (const c of couriers) {
      map.set(c.id, {
        id: c.id,
        name: c.name,
        active: c.active,
        assigned: 0,
        delivered: 0,
        failed: 0,
        remaining: 0,
      });
    }
    for (const d of dateFiltered) {
      if (!d.courierId) continue;
      if (!map.has(d.courierId)) {
        map.set(d.courierId, {
          id: d.courierId,
          name: d.courierName || 'Courier',
          active: false,
          assigned: 0,
          delivered: 0,
          failed: 0,
          remaining: 0,
        });
      }
      const entry = map.get(d.courierId)!;
      entry.assigned += 1;
      if (d.status === DeliveryStatus.DELIVERED) entry.delivered += 1;
      else if (d.status === DeliveryStatus.FAILED) entry.failed += 1;
      else if (d.status === DeliveryStatus.ASSIGNED || d.status === DeliveryStatus.IN_TRANSIT) {
        entry.remaining += 1;
      }
    }
    return Array.from(map.values())
      .filter((c) => c.assigned > 0 || c.active)
      .sort((a, b) => b.assigned - a.assigned);
  }, [couriers, dateFiltered]);

  const activityRows = useMemo(() => {
    if (statusFilter === 'all') return dateFiltered;
    return dateFiltered.filter((d) => d.status === statusFilter);
  }, [dateFiltered, statusFilter]);

  const columns: DataTableColumn<Delivery>[] = [
    {
      key: 'deliveryNumber',
      label: 'Delivery No.',
      defaultWidth: 140,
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
      defaultWidth: 120,
      sortValue: (r) => r.deliveryDate?.toMillis?.() ?? 0,
      render: (r) => <span className="tabular-nums text-xs text-[#535B57]">{formatDateID(r.deliveryDate)}</span>,
    },
    {
      key: 'outlet',
      label: 'Outlet',
      defaultWidth: 150,
      sortValue: (r) => r.outletName || r.outletId,
      render: (r) => <span className="truncate text-xs text-[#535B57]">{r.outletName || r.outletId}</span>,
    },
    {
      key: 'recipient',
      label: 'Recipient',
      defaultWidth: 200,
      sortValue: (r) => r.recipient,
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-[#1F2421]">{r.recipient}</div>
          {r.receivedBy && (
            <div className="truncate text-xs text-[#215C3F]">Received by {r.receivedBy}</div>
          )}
        </div>
      ),
    },
    {
      key: 'courier',
      label: 'Courier',
      defaultWidth: 150,
      sortValue: (r) => r.courierName || '',
      render: (r) =>
        r.courierName ? (
          <span className="text-xs text-[#1F2421]">{r.courierName}</span>
        ) : (
          <span className="text-xs text-[#9BA29E]">Unassigned</span>
        ),
    },
    {
      key: 'status',
      label: 'Status',
      defaultWidth: 130,
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'updatedAt',
      label: 'Last Updated',
      defaultWidth: 165,
      sortValue: (r) => r.updatedAt?.toMillis?.() ?? 0,
      render: (r) => (
        <span className="tabular-nums text-xs text-[#767E7A]">{formatDateTimeID(r.updatedAt)}</span>
      ),
    },
  ];

  const kpiCards = [
    { key: 'all', label: 'Total Deliveries', value: counts.total, tone: 'text-[#1F2421]' },
    { key: DeliveryStatus.PENDING, label: 'Pending', value: counts.pending, tone: 'text-[#7D5B1F]' },
    { key: DeliveryStatus.ASSIGNED, label: 'Assigned', value: counts.assigned, tone: 'text-[#2C5574]' },
    { key: DeliveryStatus.IN_TRANSIT, label: 'In Transit', value: counts.in_transit, tone: 'text-[#1F5654]' },
    { key: DeliveryStatus.DELIVERED, label: 'Delivered', value: counts.delivered, tone: 'text-[#215C3F]' },
    { key: DeliveryStatus.FAILED, label: 'Failed', value: counts.failed, tone: 'text-[#8C2D2D]' },
    { key: DeliveryStatus.RETURNED, label: 'Returned', value: counts.returned, tone: 'text-[#664A33]' },
  ];

  const handleExportActivity = () => {
    exportRowsToExcel(
      activityRows.map((d) => ({
        'Delivery Number': d.deliveryNumber,
        'Delivery Date': formatDateID(d.deliveryDate),
        Outlet: d.outletName || d.outletId,
        Recipient: d.recipient,
        'Received By': d.receivedBy || '',
        Address: d.address,
        Courier: d.courierName || '',
        Run: d.runNumber || '',
        Status: d.status,
        'Last Updated': formatDateTimeID(d.updatedAt),
      })),
      `FL-DMS_Activity_${toISODateInputJakarta(new Date())}`,
      'Delivery Activity',
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Date Filters */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
            Operations Overview
          </h2>
          <p className="mt-1 text-sm text-[#535B57]">
            Real-time delivery status across outlets and active courier runs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-[#E6E3DC] bg-white px-3 py-1.5 text-xs">
            <CalendarDays className="h-3.5 w-3.5 text-[#767E7A]" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Filter from date"
              className="bg-transparent text-[#1F2421] focus:outline-none"
            />
            <span className="text-[#9BA29E]">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Filter to date"
              className="bg-transparent text-[#1F2421] focus:outline-none"
            />
          </div>
          {(dateFrom || dateTo || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setStatusFilter('all');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[#E6E3DC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#535B57] hover:bg-[#F3EFE7] hover:text-[#1F2421]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {kpiCards.map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(card.key === statusFilter ? 'all' : card.key)}
              className={`rounded-lg border p-4 text-left transition-colors ${
                active
                  ? 'border-[#2F6F6D] bg-[#EAF2F1]/60'
                  : 'border-[#E6E3DC] bg-white hover:border-[#CBC6BA]'
              }`}
            >
              <div className="text-xs font-medium text-[#535B57]">{card.label}</div>
              <div className={`mt-2 text-2xl font-semibold tabular-nums ${card.tone}`}>
                {loading ? '—' : card.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Courier Performance Summary */}
      <section className="rounded-lg border border-[#E6E3DC] bg-white">
        <div className="flex items-center justify-between border-b border-[#E6E3DC] px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-[#1F2421]">Courier Performance</h3>
            <p className="text-xs text-[#767E7A]">Live completion metrics for the selected period.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('couriers')}
            className="text-xs font-medium text-[#2F6F6D] hover:underline"
          >
            Manage couriers
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4] text-xs font-semibold text-[#535B57]">
                <th className="px-5 py-2.5">Courier Name</th>
                <th className="px-4 py-2.5 text-right">Assigned</th>
                <th className="px-4 py-2.5 text-right">Delivered</th>
                <th className="px-4 py-2.5 text-right">Failed</th>
                <th className="px-4 py-2.5 text-right">Remaining</th>
                <th className="px-5 py-2.5 text-right">Completion Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEDE7]">
              {courierSummary.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-[#767E7A]">
                    No courier activity yet. Add couriers and assign deliveries to track performance.
                  </td>
                </tr>
              ) : (
                courierSummary.map((row) => {
                  const rate = row.assigned > 0 ? Math.round((row.delivered / row.assigned) * 100) : 0;
                  return (
                    <tr key={row.id} className="hover:bg-[#FAF9F6]">
                      <td className="px-5 py-2.5 font-medium text-[#1F2421]">
                        {row.name}
                        {!row.active && (
                          <span className="ml-2 text-xs font-normal text-[#767E7A]">(Inactive)</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#1F2421]">{row.assigned}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#215C3F]">{row.delivered}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#8C2D2D]">{row.failed}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#2C5574]">{row.remaining}</td>
                      <td className="px-5 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-[#EFEDE7] sm:block">
                            <div
                              className="h-full rounded-full bg-[#2F6F6D]"
                              style={{ width: `${rate}%` }}
                            />
                          </div>
                          <span className="w-10 font-[family-name:var(--font-mono)] text-xs font-medium tabular-nums text-[#1F2421]">
                            {rate}%
                          </span>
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

      {/* Delivery Activity Table */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#1F2421]">Recent Delivery Activity</h3>
          <button
            type="button"
            onClick={() => onNavigate('deliveries')}
            className="text-xs font-medium text-[#2F6F6D] hover:underline"
          >
            Open full table
          </button>
        </div>

        <DataTable
          rows={activityRows}
          columns={columns}
          loading={loading}
          searchPlaceholder="Search delivery no., recipient, courier..."
          filterPredicate={(r, q) =>
            r.deliveryNumber.toLowerCase().includes(q) ||
            r.recipient.toLowerCase().includes(q) ||
            (r.courierName || '').toLowerCase().includes(q) ||
            (r.outletName || r.outletId).toLowerCase().includes(q) ||
            (r.receivedBy || '').toLowerCase().includes(q)
          }
          onRowClick={onOpenDelivery}
          onExport={handleExportActivity}
          pageSize={10}
          emptyTitle="No deliveries to show"
          emptyDescription="Import an Excel file or add a delivery record to start monitoring operations."
          emptyAction={
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="rounded-md bg-[#2F6F6D] px-4 py-2 text-xs font-medium text-white hover:bg-[#245957]"
            >
              Open Excel Import
            </button>
          }
        />
      </section>
    </div>
  );
}
