import { ReactNode, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Search,
} from 'lucide-react';

export interface DataTableColumn<T> {
  key: string;
  label: string;
  defaultVisible?: boolean;
  defaultWidth?: number;
  minWidth?: number;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number | null | undefined;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T extends { id: string }> {
  rows: T[];
  columns: DataTableColumn<T>[];
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  filterPredicate?: (row: T, searchLower: string) => boolean;
  selectable?: boolean;
  selectedIds?: string[];
  onSelectionChange?: (ids: string[]) => void;
  onRowClick?: (row: T) => void;
  onExport?: () => void;
  exportLabel?: string;
  toolbarExtra?: ReactNode;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  loading?: boolean;
}

export function DataTable<T extends { id: string }>({
  rows,
  columns,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  filterPredicate,
  selectable = false,
  selectedIds = [],
  onSelectionChange,
  onRowClick,
  onExport,
  exportLabel = 'Export Excel',
  toolbarExtra,
  pageSize = 15,
  emptyTitle = 'No records found',
  emptyDescription = 'Adjust your filters or add a new record to get started.',
  emptyAction,
  loading = false,
}: DataTableProps<T>) {
  const [internalSearch, setInternalSearch] = useState('');
  const effectiveSearch = searchValue !== undefined ? searchValue : internalSearch;
  const setSearch = (v: string) => {
    if (onSearchChange) onSearchChange(v);
    else setInternalSearch(v);
    setPage(1);
  };

  const [hiddenKeys, setHiddenKeys] = useState<string[]>(() =>
    columns.filter((c) => c.defaultVisible === false).map((c) => c.key),
  );
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    columns.forEach((c) => {
      if (c.defaultWidth) map[c.key] = c.defaultWidth;
    });
    return map;
  });

  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const resizingRef = useRef<{ key: string; startX: number; startW: number; minW: number } | null>(null);

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hiddenKeys.includes(c.key)),
    [columns, hiddenKeys],
  );

  const filteredRows = useMemo(() => {
    const q = effectiveSearch.trim().toLowerCase();
    let list = rows;
    if (q && filterPredicate) {
      list = rows.filter((r) => filterPredicate(r, q));
    }
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col?.sortValue) {
        list = [...list].sort((a, b) => {
          const av = col.sortValue!(a);
          const bv = col.sortValue!(b);
          if (av === bv) return 0;
          if (av === null || av === undefined) return 1;
          if (bv === null || bv === undefined) return -1;
          if (typeof av === 'number' && typeof bv === 'number') {
            return sortDir === 'asc' ? av - bv : bv - av;
          }
          return sortDir === 'asc'
            ? String(av).localeCompare(String(bv), 'id')
            : String(bv).localeCompare(String(av), 'id');
        });
      }
    }
    return list;
  }, [rows, effectiveSearch, filterPredicate, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage, pageSize]);

  const allPageSelected =
    selectable && pageRows.length > 0 && pageRows.every((r) => selectedIds.includes(r.id));

  const toggleAllOnPage = () => {
    if (!onSelectionChange) return;
    if (allPageSelected) {
      const pageSet = new Set(pageRows.map((r) => r.id));
      onSelectionChange(selectedIds.filter((id) => !pageSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...pageRows.map((r) => r.id)]);
      onSelectionChange(Array.from(merged));
    }
  };

  const toggleRowSelection = (id: string) => {
    if (!onSelectionChange) return;
    if (selectedIds.includes(id)) {
      onSelectionChange(selectedIds.filter((item) => item !== id));
    } else {
      onSelectionChange([...selectedIds, id]);
    }
  };

  const handleSort = (col: DataTableColumn<T>) => {
    if (!col.sortValue) return;
    if (sortKey !== col.key) {
      setSortKey(col.key);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortKey(null);
    }
  };

  const startResize = (e: React.MouseEvent, col: DataTableColumn<T>) => {
    e.stopPropagation();
    e.preventDefault();
    const th = (e.currentTarget as HTMLElement).parentElement;
    const startW = colWidths[col.key] || th?.getBoundingClientRect().width || 160;
    resizingRef.current = {
      key: col.key,
      startX: e.clientX,
      startW,
      minW: col.minWidth ?? 90,
    };

    const onMove = (ev: MouseEvent) => {
      const state = resizingRef.current;
      if (!state) return;
      const next = Math.max(state.minW, state.startW + (ev.clientX - state.startX));
      setColWidths((prev) => ({ ...prev, [state.key]: next }));
    };

    const onUp = () => {
      resizingRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const toggleColumnVisibility = (key: string) => {
    setHiddenKeys((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (columns.length - prev.length <= 1) return prev;
      return [...prev, key];
    });
  };

  return (
    <div className="rounded-lg border border-[#E6E3DC] bg-white">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-[#E6E3DC] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          {filterPredicate && (
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#767E7A]" />
              <input
                type="text"
                value={effectiveSearch}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full rounded-md border border-[#E6E3DC] bg-[#F8F7F4] py-2 pl-9 pr-3 text-sm text-[#1F2421] placeholder:text-[#767E7A] focus:border-[#2F6F6D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2F6F6D]/15"
              />
            </div>
          )}
          {toolbarExtra}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectable && selectedIds.length > 0 && (
            <span className="mr-1 text-xs font-medium text-[#2F6F6D] tabular-nums">
              {selectedIds.length} selected
            </span>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumnMenu((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E6E3DC] bg-white px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap transition-colors hover:bg-[#F8F7F4]"
            >
              <Columns3 className="h-3.5 w-3.5 text-[#535B57]" />
              <span>Column</span>
            </button>
            {showColumnMenu && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setShowColumnMenu(false)}
                />
                <div className="absolute right-0 z-30 mt-1.5 w-56 rounded-md border border-[#E6E3DC] bg-white p-2 shadow-lg">
                  <div className="px-2 py-1 text-xs font-medium text-[#767E7A]">
                    Visible columns
                  </div>
                  <div className="mt-1 max-h-64 space-y-0.5 overflow-y-auto">
                    {columns.map((col) => {
                      const visible = !hiddenKeys.includes(col.key);
                      return (
                        <label
                          key={col.key}
                          className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-[#1F2421] hover:bg-[#F8F7F4]"
                        >
                          <input
                            type="checkbox"
                            checked={visible}
                            onChange={() => toggleColumnVisibility(col.key)}
                            className="h-3.5 w-3.5 rounded border-[#CBC6BA] text-[#2F6F6D] focus:ring-[#2F6F6D]"
                          />
                          <span className="truncate">{col.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {onExport && (
            <button
              type="button"
              onClick={onExport}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E6E3DC] bg-white px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap transition-colors hover:bg-[#F8F7F4]"
            >
              <Download className="h-3.5 w-3.5 text-[#535B57]" />
              <span>{exportLabel}</span>
            </button>
          )}
        </div>
      </div>

      {/* Table Wrapper */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4]">
              {selectable && (
                <th className="w-10 px-4 py-2.5">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleAllOnPage}
                    aria-label="Select all rows on page"
                    className="h-4 w-4 rounded border-[#CBC6BA] text-[#2F6F6D] focus:ring-[#2F6F6D]"
                  />
                </th>
              )}
              {visibleColumns.map((col) => {
                const widthStyle = colWidths[col.key] ? { width: `${colWidths[col.key]}px`, minWidth: `${col.minWidth ?? 90}px` } : undefined;
                const alignClass =
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                const isSorted = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    style={widthStyle}
                    className={`relative select-none whitespace-nowrap px-4 py-2.5 text-xs font-semibold text-[#535B57] ${alignClass}`}
                  >
                    <div
                      onClick={() => handleSort(col)}
                      className={`inline-flex items-center gap-1 ${col.sortValue ? 'cursor-pointer hover:text-[#1F2421]' : ''}`}
                    >
                      <span>{col.label}</span>
                      {col.sortValue && (
                        <span className="text-[#9BA29E]">
                          {isSorted ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-[#2F6F6D]" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 text-[#2F6F6D]" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          )}
                        </span>
                      )}
                    </div>
                    <div
                      onMouseDown={(e) => startResize(e, col)}
                      className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-[#2F6F6D]/30"
                      title="Drag to resize column"
                    />
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EFEDE7]">
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i}>
                  {selectable && <td className="px-4 py-3" />}
                  {visibleColumns.map((c) => (
                    <td key={c.key} className="px-4 py-3">
                      <div className="h-4 w-3/4 animate-pulse rounded bg-[#EFEDE7]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleColumns.length + (selectable ? 1 : 0)}
                  className="px-6 py-14 text-center"
                >
                  <p className="text-sm font-medium text-[#1F2421]">{emptyTitle}</p>
                  <p className="mt-1 text-xs text-[#767E7A]">{emptyDescription}</p>
                  {emptyAction && <div className="mt-4 flex justify-center">{emptyAction}</div>}
                </td>
              </tr>
            ) : (
              pageRows.map((row) => {
                const isSelected = selectedIds.includes(row.id);
                return (
                  <tr
                    key={row.id}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`transition-colors ${
                      isSelected ? 'bg-[#EAF2F1]/60' : 'hover:bg-[#FAF9F6]'
                    } ${onRowClick ? 'cursor-pointer' : ''}`}
                  >
                    {selectable && (
                      <td
                        className="px-4 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRowSelection(row.id)}
                          aria-label={`Select row ${row.id}`}
                          className="h-4 w-4 rounded border-[#CBC6BA] text-[#2F6F6D] focus:ring-[#2F6F6D]"
                        />
                      </td>
                    )}
                    {visibleColumns.map((col) => {
                      const alignClass =
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left';
                      return (
                        <td
                          key={col.key}
                          className={`px-4 py-2.5 align-middle text-[#1F2421] ${alignClass}`}
                        >
                          {col.render(row)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-col gap-2 border-t border-[#E6E3DC] px-4 py-3 text-xs text-[#535B57] sm:flex-row sm:items-center sm:justify-between">
        <span className="tabular-nums">
          {filteredRows.length === 0
            ? '0 records'
            : `Showing ${(safePage - 1) * pageSize + 1}–${Math.min(
                safePage * pageSize,
                filteredRows.length,
              )} of ${filteredRows.length} records`}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#E6E3DC] bg-white text-[#1F2421] hover:bg-[#F8F7F4] disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 font-medium text-[#1F2421] tabular-nums">
            Page {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#E6E3DC] bg-white text-[#1F2421] hover:bg-[#F8F7F4] disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
