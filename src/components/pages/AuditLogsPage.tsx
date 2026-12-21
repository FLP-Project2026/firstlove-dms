import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fetchAuditLogs } from '../../services/dmsService';
import { AuditLog } from '../../types/dms';
import { formatDateTimeID } from '../../utils/dateFormat';
import { exportRowsToExcel } from '../../utils/excelExport';
import { DataTable, DataTableColumn } from '../ui/DataTable';

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('all');

  const loadLogs = async () => {
    setLoading(true);
    try {
      const data = await fetchAuditLogs(200);
      setLogs(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const uniqueActions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action))).sort(),
    [logs],
  );

  const filtered = useMemo(() => {
    if (actionFilter === 'all') return logs;
    return logs.filter((l) => l.action === actionFilter);
  }, [logs, actionFilter]);

  const columns: DataTableColumn<AuditLog>[] = [
    {
      key: 'timestamp',
      label: 'Timestamp (WIB)',
      defaultWidth: 165,
      sortValue: (l) => l.timestamp?.toMillis?.() ?? 0,
      render: (l) => <span className="tabular-nums text-xs text-[#535B57]">{formatDateTimeID(l.timestamp)}</span>,
    },
    {
      key: 'action',
      label: 'Action',
      defaultWidth: 175,
      sortValue: (l) => l.action,
      render: (l) => (
        <span className="font-[family-name:var(--font-mono)] text-xs font-medium text-[#245957]">
          {l.action}
        </span>
      ),
    },
    {
      key: 'actor',
      label: 'User / Role',
      defaultWidth: 170,
      sortValue: (l) => l.userName || l.userId,
      render: (l) => (
        <div className="text-xs">
          <div className="font-medium text-[#1F2421]">{l.userName || l.userId}</div>
          <div className="capitalize text-[#767E7A]">{l.userRole}</div>
        </div>
      ),
    },
    {
      key: 'deliveryNumber',
      label: 'Delivery No.',
      defaultWidth: 130,
      sortValue: (l) => l.deliveryNumber || '',
      render: (l) => (
        <span className="font-[family-name:var(--font-mono)] text-xs text-[#535B57]">
          {l.deliveryNumber || '—'}
        </span>
      ),
    },
    {
      key: 'summary',
      label: 'Summary',
      defaultWidth: 300,
      render: (l) => <span className="text-xs text-[#1F2421]">{l.summary || '—'}</span>,
    },
    {
      key: 'changes',
      label: 'Recorded Values',
      defaultWidth: 260,
      defaultVisible: false,
      render: (l) => (
        <div className="max-w-[260px] space-y-0.5 truncate font-[family-name:var(--font-mono)] text-[11px] text-[#767E7A]">
          {l.previousValue && <div>Prev: {l.previousValue}</div>}
          {l.newValue && <div>New: {l.newValue}</div>}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
            Audit Logs
          </h2>
          <p className="mt-1 text-sm text-[#535B57]">
            Append-only operational trail. Records cannot be edited or deleted.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#E6E3DC] bg-white px-3.5 py-2 text-xs font-medium text-[#1F2421] hover:bg-[#F3EFE7]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <DataTable
        rows={filtered}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search action, user, delivery number..."
        filterPredicate={(l, q) =>
          l.action.toLowerCase().includes(q) ||
          (l.userName || '').toLowerCase().includes(q) ||
          l.userRole.toLowerCase().includes(q) ||
          (l.deliveryNumber || '').toLowerCase().includes(q) ||
          (l.summary || '').toLowerCase().includes(q)
        }
        onExport={() =>
          exportRowsToExcel(
            filtered.map((l) => ({
              Timestamp: formatDateTimeID(l.timestamp),
              Action: l.action,
              User: l.userName || l.userId,
              Role: l.userRole,
              'Delivery Number': l.deliveryNumber || '',
              Summary: l.summary || '',
              'Previous Value': l.previousValue || '',
              'New Value': l.newValue || '',
            })),
            'FL-DMS_Audit_Logs',
            'Audit Logs',
          )
        }
        toolbarExtra={
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-2 text-xs"
          >
            <option value="all">All Actions</option>
            {uniqueActions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        }
        pageSize={20}
        emptyTitle="No audit events yet"
        emptyDescription="Operational actions such as imports, assignments, proof submissions, and overrides will appear here."
      />
    </div>
  );
}
