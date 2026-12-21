import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Courier, Delivery, DeliveryStatus, Outlet } from '../../types/dms';
import {
  formatDateID,
  formatDateTimeID,
  getMonthKeyJakarta,
  toISODateInputJakarta,
} from '../../utils/dateFormat';
import { exportRowsToExcel } from '../../utils/excelExport';
import { StatusBadge } from '../ui/StatusBadge';

type ReportTab = 'daily' | 'monthly' | 'courier' | 'completion' | 'failed' | 'history';

const REPORT_TABS: Array<{ key: ReportTab; label: string }> = [
  { key: 'daily', label: 'Daily Delivery' },
  { key: 'monthly', label: 'Monthly Delivery' },
  { key: 'courier', label: 'Courier Performance' },
  { key: 'completion', label: 'Delivery Completion' },
  { key: 'failed', label: 'Failed Deliveries' },
  { key: 'history', label: 'Delivery History' },
];

interface ReportsPageProps {
  deliveries: Delivery[];
  couriers: Courier[];
  outlets: Outlet[];
}

export function ReportsPage({ deliveries, couriers, outlets }: ReportsPageProps) {
  const [tab, setTab] = useState<ReportTab>('daily');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [courierFilter, setCourierFilter] = useState('all');
  const [outletFilter, setOutletFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const filtered = useMemo(() => {
    return deliveries.filter((d) => {
      const iso = toISODateInputJakarta(d.deliveryDate);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      if (courierFilter !== 'all' && d.courierId !== courierFilter) return false;
      if (outletFilter !== 'all' && d.outletId !== outletFilter) return false;
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      return true;
    });
  }, [deliveries, dateFrom, dateTo, courierFilter, outletFilter, statusFilter]);

  const dailySummary = useMemo(() => {
    const map = new Map<string, { dateKey: string; label: string; total: number; pending: number; assigned: number; inTransit: number; delivered: number; failed: number; returned: number }>();
    for (const d of filtered) {
      const key = toISODateInputJakarta(d.deliveryDate) || 'unknown';
      if (!map.has(key)) {
        map.set(key, {
          dateKey: key,
          label: formatDateID(d.deliveryDate),
          total: 0,
          pending: 0,
          assigned: 0,
          inTransit: 0,
          delivered: 0,
          failed: 0,
          returned: 0,
        });
      }
      const row = map.get(key)!;
      row.total += 1;
      if (d.status === DeliveryStatus.PENDING) row.pending += 1;
      if (d.status === DeliveryStatus.ASSIGNED) row.assigned += 1;
      if (d.status === DeliveryStatus.IN_TRANSIT) row.inTransit += 1;
      if (d.status === DeliveryStatus.DELIVERED) row.delivered += 1;
      if (d.status === DeliveryStatus.FAILED) row.failed += 1;
      if (d.status === DeliveryStatus.RETURNED) row.returned += 1;
    }
    return Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [filtered]);

  const monthlySummary = useMemo(() => {
    const map = new Map<string, { month: string; total: number; delivered: number; failed: number; returned: number; pending: number }>();
    for (const d of filtered) {
      const key = getMonthKeyJakarta(d.deliveryDate) || 'unknown';
      if (!map.has(key)) {
        map.set(key, { month: key, total: 0, delivered: 0, failed: 0, returned: 0, pending: 0 });
      }
      const row = map.get(key)!;
      row.total += 1;
      if (d.status === DeliveryStatus.DELIVERED) row.delivered += 1;
      else if (d.status === DeliveryStatus.FAILED) row.failed += 1;
      else if (d.status === DeliveryStatus.RETURNED) row.returned += 1;
      else row.pending += 1;
    }
    return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
  }, [filtered]);

  const courierSummary = useMemo(() => {
    const map = new Map<string, { name: string; total: number; delivered: number; failed: number; remaining: number }>();
    for (const d of filtered) {
      const key = d.courierId || 'unassigned';
      if (!map.has(key)) {
        map.set(key, { name: d.courierName || 'Unassigned', total: 0, delivered: 0, failed: 0, remaining: 0 });
      }
      const row = map.get(key)!;
      row.total += 1;
      if (d.status === DeliveryStatus.DELIVERED) row.delivered += 1;
      else if (d.status === DeliveryStatus.FAILED) row.failed += 1;
      else if (d.status === DeliveryStatus.ASSIGNED || d.status === DeliveryStatus.IN_TRANSIT) row.remaining += 1;
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filtered]);

  const completedRows = useMemo(
    () => filtered.filter((d) => d.status === DeliveryStatus.DELIVERED),
    [filtered],
  );
  const failedRows = useMemo(
    () => filtered.filter((d) => d.status === DeliveryStatus.FAILED || d.status === DeliveryStatus.RETURNED),
    [filtered],
  );

  const handleExport = () => {
    const stamp = toISODateInputJakarta(new Date());
    if (tab === 'daily') {
      exportRowsToExcel(
        dailySummary.map((r) => ({
          Date: r.label,
          Total: r.total,
          Pending: r.pending,
          Assigned: r.assigned,
          'In Transit': r.inTransit,
          Delivered: r.delivered,
          Failed: r.failed,
          Returned: r.returned,
        })),
        `FL-DMS_Daily_Report_${stamp}`,
        'Daily Report',
      );
      return;
    }
    if (tab === 'monthly') {
      exportRowsToExcel(
        monthlySummary.map((r) => ({
          Month: r.month,
          Total: r.total,
          Delivered: r.delivered,
          Failed: r.failed,
          Returned: r.returned,
          'Pending / Active': r.pending,
          'Completion Rate (%)': r.total > 0 ? Math.round((r.delivered / r.total) * 100) : 0,
        })),
        `FL-DMS_Monthly_Report_${stamp}`,
        'Monthly Report',
      );
      return;
    }
    if (tab === 'courier') {
      exportRowsToExcel(
        courierSummary.map((r) => ({
          Courier: r.name,
          Assigned: r.total,
          Delivered: r.delivered,
          Failed: r.failed,
          Remaining: r.remaining,
          'Completion Rate (%)': r.total > 0 ? Math.round((r.delivered / r.total) * 100) : 0,
        })),
        `FL-DMS_Courier_Performance_${stamp}`,
        'Courier Performance',
      );
      return;
    }
    const source = tab === 'completion' ? completedRows : tab === 'failed' ? failedRows : filtered;
    exportRowsToExcel(
      source.map((d) => ({
        'Delivery Number': d.deliveryNumber,
        'Delivery Date': formatDateID(d.deliveryDate),
        Outlet: d.outletName || d.outletId,
        Recipient: d.recipient,
        Address: d.address,
        Courier: d.courierName || '',
        Run: d.runNumber || '',
        Status: d.status,
        'Received By': d.receivedBy || '',
        'Completed At': formatDateTimeID(d.deliveredAt),
        'Failure Reason': d.failureReason || '',
        'Failure Note': d.failureNote || '',
      })),
      `FL-DMS_${tab}_Report_${stamp}`,
      REPORT_TABS.find((t) => t.key === tab)?.label || 'Report',
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
            Delivery Reports
          </h2>
          <p className="mt-1 text-sm text-[#535B57]">
            Filter operational reports by date range, outlet, courier, or status and export directly to Excel.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#2F6F6D] px-4 py-2 text-sm font-medium text-white hover:bg-[#245957]"
        >
          <Download className="h-4 w-4" />
          <span>Export Excel</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 rounded-lg border border-[#E6E3DC] bg-white p-1">
        {REPORT_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              tab === t.key
                ? 'bg-[#EAF2F1] text-[#245957]'
                : 'text-[#535B57] hover:bg-[#F8F7F4] hover:text-[#1F2421]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E6E3DC] bg-white p-3.5 text-xs">
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="rounded-md border border-[#E6E3DC] px-2.5 py-1.5"
          aria-label="Date from"
        />
        <span className="text-[#9BA29E]">to</span>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded-md border border-[#E6E3DC] px-2.5 py-1.5"
          aria-label="Date to"
        />
        <select
          value={outletFilter}
          onChange={(e) => setOutletFilter(e.target.value)}
          className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-1.5"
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
          className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-1.5"
        >
          <option value="all">All Couriers</option>
          {couriers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-1.5"
        >
          <option value="all">All Statuses</option>
          {Object.values(DeliveryStatus).map((st) => (
            <option key={st} value={st}>
              {st.replace('_', ' ')}
            </option>
          ))}
        </select>
        <span className="ml-auto tabular-nums text-[#767E7A]">{filtered.length} matching records</span>
      </div>

      {/* Report Body */}
      <div className="overflow-x-auto rounded-lg border border-[#E6E3DC] bg-white">
        {tab === 'daily' && (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4] text-xs font-semibold text-[#535B57]">
                <th className="px-5 py-2.5">Date</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">Pending</th>
                <th className="px-4 py-2.5 text-right">Assigned</th>
                <th className="px-4 py-2.5 text-right">In Transit</th>
                <th className="px-4 py-2.5 text-right">Delivered</th>
                <th className="px-4 py-2.5 text-right">Failed</th>
                <th className="px-5 py-2.5 text-right">Returned</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEDE7] tabular-nums">
              {dailySummary.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-xs text-[#767E7A]">No records for selected filters.</td></tr>
              ) : (
                dailySummary.map((r) => (
                  <tr key={r.dateKey} className="hover:bg-[#FAF9F6]">
                    <td className="px-5 py-2.5 font-medium">{r.label}</td>
                    <td className="px-4 py-2.5 text-right">{r.total}</td>
                    <td className="px-4 py-2.5 text-right text-[#7D5B1F]">{r.pending}</td>
                    <td className="px-4 py-2.5 text-right text-[#2C5574]">{r.assigned}</td>
                    <td className="px-4 py-2.5 text-right text-[#1F5654]">{r.inTransit}</td>
                    <td className="px-4 py-2.5 text-right text-[#215C3F]">{r.delivered}</td>
                    <td className="px-4 py-2.5 text-right text-[#8C2D2D]">{r.failed}</td>
                    <td className="px-5 py-2.5 text-right text-[#664A33]">{r.returned}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === 'monthly' && (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4] text-xs font-semibold text-[#535B57]">
                <th className="px-5 py-2.5">Month</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">Delivered</th>
                <th className="px-4 py-2.5 text-right">Failed</th>
                <th className="px-4 py-2.5 text-right">Returned</th>
                <th className="px-4 py-2.5 text-right">Active / Pending</th>
                <th className="px-5 py-2.5 text-right">Completion Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEDE7] tabular-nums">
              {monthlySummary.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-xs text-[#767E7A]">No records for selected filters.</td></tr>
              ) : (
                monthlySummary.map((r) => (
                  <tr key={r.month} className="hover:bg-[#FAF9F6]">
                    <td className="px-5 py-2.5 font-[family-name:var(--font-mono)] text-xs font-medium">{r.month}</td>
                    <td className="px-4 py-2.5 text-right">{r.total}</td>
                    <td className="px-4 py-2.5 text-right text-[#215C3F]">{r.delivered}</td>
                    <td className="px-4 py-2.5 text-right text-[#8C2D2D]">{r.failed}</td>
                    <td className="px-4 py-2.5 text-right text-[#664A33]">{r.returned}</td>
                    <td className="px-4 py-2.5 text-right">{r.pending}</td>
                    <td className="px-5 py-2.5 text-right font-[family-name:var(--font-mono)] text-xs">
                      {r.total > 0 ? Math.round((r.delivered / r.total) * 100) : 0}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === 'courier' && (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4] text-xs font-semibold text-[#535B57]">
                <th className="px-5 py-2.5">Courier</th>
                <th className="px-4 py-2.5 text-right">Assigned</th>
                <th className="px-4 py-2.5 text-right">Delivered</th>
                <th className="px-4 py-2.5 text-right">Failed</th>
                <th className="px-4 py-2.5 text-right">Remaining</th>
                <th className="px-5 py-2.5 text-right">Completion Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEDE7] tabular-nums">
              {courierSummary.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-xs text-[#767E7A]">No courier metrics available.</td></tr>
              ) : (
                courierSummary.map((r) => (
                  <tr key={r.name} className="hover:bg-[#FAF9F6]">
                    <td className="px-5 py-2.5 font-medium">{r.name}</td>
                    <td className="px-4 py-2.5 text-right">{r.total}</td>
                    <td className="px-4 py-2.5 text-right text-[#215C3F]">{r.delivered}</td>
                    <td className="px-4 py-2.5 text-right text-[#8C2D2D]">{r.failed}</td>
                    <td className="px-4 py-2.5 text-right text-[#2C5574]">{r.remaining}</td>
                    <td className="px-5 py-2.5 text-right font-[family-name:var(--font-mono)] text-xs">
                      {r.total > 0 ? Math.round((r.delivered / r.total) * 100) : 0}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {(tab === 'completion' || tab === 'failed' || tab === 'history') && (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4] text-xs font-semibold text-[#535B57]">
                <th className="px-5 py-2.5">Delivery No.</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Recipient</th>
                <th className="px-4 py-2.5">Courier</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-5 py-2.5">{tab === 'failed' ? 'Reason / Note' : 'Received By / Time'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEDE7]">
              {(tab === 'completion' ? completedRows : tab === 'failed' ? failedRows : filtered).length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-xs text-[#767E7A]">No records match this report.</td></tr>
              ) : (
                (tab === 'completion' ? completedRows : tab === 'failed' ? failedRows : filtered).map((d) => (
                  <tr key={d.id} className="hover:bg-[#FAF9F6]">
                    <td className="px-5 py-2.5 font-[family-name:var(--font-mono)] text-xs font-medium">{d.deliveryNumber}</td>
                    <td className="px-4 py-2.5 tabular-nums text-xs text-[#535B57]">{formatDateID(d.deliveryDate)}</td>
                    <td className="px-4 py-2.5 text-sm">{d.recipient}</td>
                    <td className="px-4 py-2.5 text-xs text-[#535B57]">{d.courierName || 'Unassigned'}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={d.status} /></td>
                    <td className="px-5 py-2.5 text-xs text-[#535B57]">
                      {tab === 'failed'
                        ? `${d.failureReason || '—'}${d.failureNote ? ` — ${d.failureNote}` : ''}`
                        : d.receivedBy
                          ? `${d.receivedBy} · ${formatDateTimeID(d.deliveredAt)}`
                          : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
