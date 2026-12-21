import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ActorContext,
  commitImportBatch,
  deleteImportMapping,
  fetchExistingDeliveryNumbers,
  saveImportMapping,
} from '../../services/dmsService';
import {
  INTERNAL_IMPORT_FIELDS,
  ImportBatch,
  ImportMapping,
  InternalImportFieldKey,
  Outlet,
  UserRole,
} from '../../types/dms';
import { formatDateID, formatDateTimeID, parseIndonesianDate } from '../../utils/dateFormat';
import { excelColLetter, exportRowsToExcel } from '../../utils/excelExport';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface ExcelImportPageProps {
  outlets: Outlet[];
  batches: ImportBatch[];
  mappings: ImportMapping[];
  userRole: UserRole;
  actor: ActorContext;
}

interface ParsedCellMeta {
  colIndex: number;
  letter: string;
  header: string;
  inferredType: string;
  samples: string[];
}

interface ValidatedImportRow {
  excelRowNumber: number;
  deliveryNumber: string;
  deliveryDate: Date | null;
  originOutlet: string;
  outletId: string;
  outletName: string;
  recipient: string;
  phone: string;
  address: string;
  itemDescription: string;
  quantity: number;
  notes: string;
  courierName: string;
  rawSourceData: Record<string, string | number | boolean | null>;
  errors: string[];
  isDuplicate: boolean;
}

type Step = 'upload' | 'inspect' | 'map' | 'preview';

function buildGridWithMerges(sheet: XLSX.WorkSheet): string[][] {
  const ref = sheet['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const maxRows = Math.min(range.e.r + 1, 1000);
  const maxCols = Math.min(range.e.c + 1, 80);

  const grid: string[][] = Array.from({ length: maxRows }, () =>
    Array.from({ length: maxCols }, () => ''),
  );

  for (let r = range.s.r; r < maxRows; r += 1) {
    for (let c = range.s.c; c < maxCols; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr];
      if (!cell) continue;
      // Use formatted text `w` to preserve leading zeros and Indonesian date formats
      const formatted =
        cell.w !== undefined && cell.w !== null
          ? String(cell.w).trim()
          : cell.v !== undefined && cell.v !== null
            ? String(cell.v).trim()
            : '';
      grid[r][c] = formatted;
    }
  }

  // Propagate merged cell anchor value across merged span
  const merges = sheet['!merges'] ?? [];
  for (const merge of merges) {
    const anchor = grid[merge.s.r]?.[merge.s.c] ?? '';
    for (let r = merge.s.r; r <= Math.min(merge.e.r, maxRows - 1); r += 1) {
      for (let c = merge.s.c; c <= Math.min(merge.e.c, maxCols - 1); c += 1) {
        if (!grid[r][c]) grid[r][c] = anchor;
      }
    }
  }

  return grid;
}

function guessHeaderRow(grid: string[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  const scanLimit = Math.min(grid.length, 20);
  for (let r = 0; r < scanLimit; r += 1) {
    const row = grid[r];
    const nonEmpty = row.filter((v) => v.trim().length > 0).length;
    const textLike = row.filter((v) => /[a-zA-Z]/.test(v)).length;
    const score = nonEmpty * 2 + textLike;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }
  return bestIdx;
}

function inferColumnType(values: string[]): string {
  const filled = values.filter((v) => v.trim() !== '');
  if (filled.length === 0) return 'Empty';
  const leadingZero = filled.some((v) => /^0\d{2,}$/.test(v.trim()));
  if (leadingZero) return 'Text / ID (leading zero)';
  const dateMatches = filled.filter((v) => parseIndonesianDate(v) !== null && /[\/\-.]|[A-Za-z]/.test(v));
  if (dateMatches.length >= Math.ceil(filled.length * 0.6)) return 'Date';
  const numMatches = filled.filter((v) => !Number.isNaN(Number(v.replace(/,/g, ''))));
  if (numMatches.length >= Math.ceil(filled.length * 0.7)) return 'Numeric';
  return 'Text';
}

export function ExcelImportPage({
  outlets,
  batches,
  mappings,
  userRole,
  actor,
}: ExcelImportPageProps) {
  const canImport = userRole === UserRole.ADMIN || userRole === UserRole.OPERATIONS;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>('upload');
  const [filename, setFilename] = useState('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [mergeCount, setMergeCount] = useState(0);
  const [grid, setGrid] = useState<string[][]>([]);
  const [headerRow, setHeaderRow] = useState(0);

  const [columnMap, setColumnMap] = useState<Partial<Record<InternalImportFieldKey, number>>>({});
  const [mappingName, setMappingName] = useState('');
  const [activeMappingId, setActiveMappingId] = useState<string | undefined>(undefined);
  const [defaultOutletId, setDefaultOutletId] = useState<string>(outlets[0]?.id || 'OUT-HO');

  const [validatedRows, setValidatedRows] = useState<ValidatedImportRow[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadSheet = (wb: XLSX.WorkBook, name: string) => {
    const sheet = wb.Sheets[name];
    if (!sheet) return;
    const parsedGrid = buildGridWithMerges(sheet);
    setSelectedSheet(name);
    setGrid(parsedGrid);
    setMergeCount(sheet['!merges']?.length ?? 0);
    const suggested = guessHeaderRow(parsedGrid);
    setHeaderRow(suggested);
    setColumnMap({});
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      setFeedback({ type: 'error', text: 'Please upload a valid Excel file (.xlsx or .xls).' });
      return;
    }
    setFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
      setWorkbook(wb);
      setFilename(file.name);
      setSheetNames(wb.SheetNames);
      if (wb.SheetNames.length > 0) {
        loadSheet(wb, wb.SheetNames[0]);
      }
      setStep('inspect');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? `Could not read Excel file: ${err.message}` : 'Failed to parse workbook.',
      });
    }
  };

  const detectedColumns: ParsedCellMeta[] = useMemo(() => {
    const headerCells = grid[headerRow] ?? [];
    const sampleRows = grid.slice(headerRow + 1, headerRow + 15);
    const maxCols = Math.max(headerCells.length, ...sampleRows.map((r) => r.length), 0);
    const cols: ParsedCellMeta[] = [];
    for (let c = 0; c < maxCols; c += 1) {
      const samples = sampleRows
        .map((r) => r[c] ?? '')
        .filter((v) => v.trim() !== '')
        .slice(0, 3);
      const header = (headerCells[c] ?? '').trim() || `(Column ${excelColLetter(c)})`;
      cols.push({
        colIndex: c,
        letter: excelColLetter(c),
        header,
        inferredType: inferColumnType(sampleRows.map((r) => r[c] ?? '')),
        samples,
      });
    }
    return cols;
  }, [grid, headerRow]);

  const applySavedMapping = (mapping: ImportMapping) => {
    if (mapping.sheetName && workbook && workbook.SheetNames.includes(mapping.sheetName)) {
      loadSheet(workbook, mapping.sheetName);
    }
    setHeaderRow(mapping.headerRow);
    const nextMap: Partial<Record<InternalImportFieldKey, number>> = {};
    for (const [key, val] of Object.entries(mapping.columnMap)) {
      const num = Number(val);
      if (Number.isInteger(num) && num >= 0) {
        nextMap[key as InternalImportFieldKey] = num;
      }
    }
    setColumnMap(nextMap);
    setActiveMappingId(mapping.id);
    setMappingName(mapping.name);
    setFeedback({ type: 'success', text: `Applied saved mapping "${mapping.name}".` });
  };

  const handleSaveMapping = async () => {
    if (!mappingName.trim()) {
      setFeedback({ type: 'error', text: 'Enter a name to save this column mapping.' });
      return;
    }
    setBusy(true);
    try {
      const cleanMap: Record<string, number> = {};
      for (const [k, v] of Object.entries(columnMap)) {
        if (v !== undefined) cleanMap[k] = v;
      }
      const id = await saveImportMapping(
        null,
        {
          name: mappingName.trim(),
          sheetName: selectedSheet,
          headerRow,
          columnMap: cleanMap,
          dateFormatHint: 'DD/MM/YYYY',
        },
        actor,
      );
      setActiveMappingId(id);
      setFeedback({ type: 'success', text: `Saved mapping "${mappingName.trim()}" for future imports.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save mapping.' });
    } finally {
      setBusy(false);
    }
  };

  const runPreviewValidation = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const existingNumbers = await fetchExistingDeliveryNumbers();
      const seenInFile = new Set<string>();
      const dataRows = grid.slice(headerRow + 1);
      const results: ValidatedImportRow[] = [];

      const getVal = (row: string[], key: InternalImportFieldKey): string => {
        const idx = columnMap[key];
        if (idx === undefined || idx < 0) return '';
        return (row[idx] ?? '').trim();
      };

      for (let i = 0; i < dataRows.length; i += 1) {
        const row = dataRows[i];
        const hasAny = row.some((v) => v.trim() !== '');
        if (!hasAny) continue;

        const excelRowNumber = headerRow + i + 2; // 1-indexed Excel row number
        const errors: string[] = [];

        const deliveryNumber = getVal(row, 'deliveryNumber');
        const dateRaw = getVal(row, 'deliveryDate');
        const originOutlet = getVal(row, 'originOutlet');
        const recipient = getVal(row, 'recipientName');
        const phone = getVal(row, 'recipientPhone');
        const address = getVal(row, 'deliveryAddress');
        const itemDescription = getVal(row, 'itemDescription');
        const qtyRaw = getVal(row, 'quantity');
        const notes = getVal(row, 'deliveryNotes');
        const courierName = getVal(row, 'courierName');

        if (!deliveryNumber) errors.push('Missing Delivery Number');
        const parsedDate = parseIndonesianDate(dateRaw);
        if (!dateRaw) errors.push('Missing Delivery Date');
        else if (!parsedDate) errors.push(`Invalid date format ("${dateRaw}")`);
        if (!recipient) errors.push('Missing Recipient Name');
        if (!address) errors.push('Missing Delivery Address');

        let quantity = 1;
        if (qtyRaw) {
          const n = Number(qtyRaw.replace(/,/g, ''));
          if (Number.isNaN(n) || n < 0) errors.push(`Invalid Quantity ("${qtyRaw}")`);
          else quantity = n;
        }

        const lowerNum = deliveryNumber.toLowerCase();
        const isDuplicate =
          Boolean(deliveryNumber) &&
          (existingNumbers.has(lowerNum) || seenInFile.has(lowerNum));
        if (deliveryNumber) {
          if (existingNumbers.has(lowerNum)) errors.push('Duplicate: already exists in database');
          else if (seenInFile.has(lowerNum)) errors.push('Duplicate: repeated in this Excel file');
          seenInFile.add(lowerNum);
        }

        // Match outlet by name/code if provided, else use default
        const matchedOutlet = originOutlet
          ? outlets.find(
              (o) =>
                o.code.toLowerCase() === originOutlet.toLowerCase() ||
                o.name.toLowerCase().includes(originOutlet.toLowerCase()),
            )
          : outlets.find((o) => o.id === defaultOutletId);

        // Preserve original source columns for full traceability
        const rawSourceData: Record<string, string | number | boolean | null> = {};
        detectedColumns.slice(0, 50).forEach((col) => {
          const val = (row[col.colIndex] ?? '').trim();
          if (val !== '') {
            rawSourceData[col.header.slice(0, 60)] = val.slice(0, 200);
          }
        });

        results.push({
          excelRowNumber,
          deliveryNumber,
          deliveryDate: parsedDate,
          originOutlet,
          outletId: matchedOutlet?.id || defaultOutletId || 'OUT-HO',
          outletName: matchedOutlet?.name || originOutlet || 'Head Office',
          recipient,
          phone,
          address,
          itemDescription,
          quantity,
          notes,
          courierName,
          rawSourceData,
          errors,
          isDuplicate,
        });
      }

      setValidatedRows(results);
      setStep('preview');
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Validation failed.' });
    } finally {
      setBusy(false);
    }
  };

  const validRows = useMemo(
    () => validatedRows.filter((r) => r.errors.length === 0),
    [validatedRows],
  );
  const invalidRows = useMemo(
    () => validatedRows.filter((r) => r.errors.length > 0),
    [validatedRows],
  );
  const duplicateCount = useMemo(
    () => validatedRows.filter((r) => r.isDuplicate).length,
    [validatedRows],
  );

  const handleDownloadErrorReport = () => {
    exportRowsToExcel(
      invalidRows.map((r) => ({
        'Excel Row': r.excelRowNumber,
        'Delivery Number': r.deliveryNumber,
        Recipient: r.recipient,
        Address: r.address,
        Errors: r.errors.join('; '),
      })),
      `FL-DMS_Import_Errors_${filename.replace(/\.(xlsx|xls)$/i, '')}`,
      'Import Errors',
    );
  };

  const handleConfirmImport = async () => {
    if (validRows.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await commitImportBatch({
        filename,
        sheetName: selectedSheet,
        headerRow: headerRow + 1,
        mappingId: activeMappingId,
        totalRows: validatedRows.length,
        failedCount: invalidRows.length - duplicateCount,
        duplicateCount,
        validRows: validRows.map((r) => ({
          deliveryNumber: r.deliveryNumber,
          deliveryDate: r.deliveryDate || new Date(),
          outletId: r.outletId,
          outletName: r.outletName,
          recipient: r.recipient,
          phone: r.phone,
          address: r.address,
          itemDescription: r.itemDescription,
          quantity: r.quantity,
          notes: r.notes,
          rawSourceData: r.rawSourceData,
        })),
        actor,
      });
      setConfirmOpen(false);
      setStep('upload');
      setWorkbook(null);
      setGrid([]);
      setValidatedRows([]);
      setFeedback({
        type: 'success',
        text: `Imported ${res.importedCount} deliveries as batch ${res.batchCode}. Duplicates and invalid rows were skipped without overwriting existing records.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Import failed.' });
    } finally {
      setBusy(false);
    }
  };

  const stepsList: Array<{ key: Step; label: string }> = [
    { key: 'upload', label: '1. Upload Excel' },
    { key: 'inspect', label: '2. Inspect Worksheet' },
    { key: 'map', label: '3. Column Mapping' },
    { key: 'preview', label: '4. Preview & Confirm' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
          Excel Import & Structure Inspector
        </h2>
        <p className="mt-1 text-sm text-[#535B57]">
          Upload your original exported Excel file (.xlsx or .xls). Inspect sheets, pick the real header row, map columns, and verify duplicates before importing.
        </p>
      </div>

      {/* Transparent reference file notice */}
      <div className="flex items-start gap-3 rounded-lg border border-[#D8CFC0] bg-[#F3EFE7] px-4 py-3 text-xs leading-relaxed text-[#535B57]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2F6F6D]" />
        <div>
          <strong className="text-[#1F2421]">Adapts to your actual Excel export:</strong> No arbitrary template or fixed column names are assumed. Upload any real <code className="font-[family-name:var(--font-mono)]">.xlsx</code> / <code className="font-[family-name:var(--font-mono)]">.xls</code> export below to inspect its exact layout and save reusable mappings. You can also share your reference Excel file in chat if you want custom automatic presets tuned for your external system.
        </div>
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

      {/* Stepper */}
      <div className="flex flex-wrap gap-2">
        {stepsList.map((s) => (
          <div
            key={s.key}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              step === s.key
                ? 'border-[#2F6F6D] bg-[#EAF2F1] text-[#245957]'
                : 'border-[#E6E3DC] bg-white text-[#767E7A]'
            }`}
          >
            {s.label}
          </div>
        ))}
      </div>

      {/* Step 1: Upload */}
      {step === 'upload' && (
        <div className="rounded-lg border border-dashed border-[#C7C2B7] bg-white px-6 py-14 text-center">
          <FileSpreadsheet className="mx-auto h-10 w-10 text-[#2F6F6D]" />
          <h3 className="mt-4 text-base font-semibold text-[#1F2421]">
            Upload exported Excel file
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#767E7A]">
            Supports .xlsx and .xls workbooks. Multi-sheet files, merged cells, leading zeros, and Indonesian DD/MM/YYYY date formats are preserved and inspected locally before anything is written to Firestore.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            className="hidden"
          />
          {canImport ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-6 inline-flex items-center gap-2 rounded-md bg-[#2F6F6D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#245957]"
            >
              <Upload className="h-4 w-4" />
              <span>Choose Excel File</span>
            </button>
          ) : (
            <p className="mt-4 text-xs text-[#8C2D2D]">Your role has view-only access and cannot import files.</p>
          )}
        </div>
      )}

      {/* Step 2: Inspect Worksheet */}
      {step === 'inspect' && (
        <div className="space-y-4 rounded-lg border border-[#E6E3DC] bg-white p-5">
          <div className="flex flex-col gap-3 border-b border-[#E6E3DC] pb-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#1F2421]">Inspect: {filename}</h3>
              <p className="text-xs text-[#767E7A]">
                {sheetNames.length} worksheet(s) · {grid.length} rows detected · {mergeCount} merged cell range(s)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-medium text-[#535B57]">Worksheet:</label>
              <select
                value={selectedSheet}
                onChange={(e) => workbook && loadSheet(workbook, e.target.value)}
                className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-1.5 text-xs"
              >
                {sheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setStep('map')}
                className="rounded-md bg-[#2F6F6D] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#245957]"
              >
                Continue to Column Mapping
              </button>
            </div>
          </div>

          <p className="text-xs text-[#535B57]">
            Click any row below to mark it as the <strong>Header Row</strong> (currently Row{' '}
            <span className="font-[family-name:var(--font-mono)] font-semibold">{headerRow + 1}</span>).
          </p>

          <div className="max-h-[420px] overflow-auto rounded-md border border-[#E6E3DC]">
            <table className="w-full border-collapse text-left text-xs">
              <tbody>
                {grid.slice(0, 25).map((row, rIdx) => {
                  const isHeader = rIdx === headerRow;
                  return (
                    <tr
                      key={rIdx}
                      onClick={() => setHeaderRow(rIdx)}
                      className={`cursor-pointer border-b border-[#EFEDE7] ${
                        isHeader ? 'bg-[#EAF2F1] font-semibold text-[#1F2421]' : 'hover:bg-[#FAF9F6]'
                      }`}
                    >
                      <td className="sticky left-0 border-r border-[#E6E3DC] bg-[#F8F7F4] px-2.5 py-1.5 text-center font-[family-name:var(--font-mono)] text-[11px] text-[#767E7A]">
                        {rIdx + 1}
                      </td>
                      {row.slice(0, 15).map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="max-w-[180px] truncate border-r border-[#EFEDE7] px-2.5 py-1.5"
                        >
                          {cell || <span className="text-[#C5C0B6]">—</span>}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Step 3: Column Mapping */}
      {step === 'map' && (
        <div className="space-y-5">
          {/* Saved mappings bar */}
          {mappings.length > 0 && (
            <div className="rounded-lg border border-[#E6E3DC] bg-white p-4">
              <div className="text-xs font-semibold text-[#1F2421]">Reuse Saved Mapping</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {mappings.map((m) => (
                  <div
                    key={m.id}
                    className="inline-flex items-center gap-2 rounded-md border border-[#E6E3DC] bg-[#F8F7F4] px-3 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => applySavedMapping(m)}
                      className="font-medium text-[#245957] hover:underline"
                    >
                      {m.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteImportMapping(m.id)}
                      className="text-[#9BA29E] hover:text-[#8C2D2D]"
                      aria-label={`Delete mapping ${m.name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-5">
            <div className="rounded-lg border border-[#E6E3DC] bg-white p-5 lg:col-span-3">
              <h3 className="text-sm font-semibold text-[#1F2421]">Map Excel Columns to FL-DMS Fields</h3>
              <p className="mt-0.5 text-xs text-[#767E7A]">
                Header Row {headerRow + 1} · All unmapped columns are preserved inside raw source data for audit traceability.
              </p>

              <div className="mt-4 space-y-3">
                {INTERNAL_IMPORT_FIELDS.map((field) => (
                  <div key={field.key} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-2">
                    <label className="text-xs font-medium text-[#1F2421]">
                      {field.label}{' '}
                      {field.required && <span className="text-[#8C2D2D]">*</span>}
                    </label>
                    <select
                      value={columnMap[field.key] ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setColumnMap((prev) => ({
                          ...prev,
                          [field.key]: raw === '' ? undefined : Number(raw),
                        }));
                      }}
                      className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-2 text-xs text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none"
                    >
                      <option value="">— Not mapped —</option>
                      {detectedColumns.map((col) => (
                        <option key={col.colIndex} value={col.colIndex}>
                          {col.letter}: {col.header} ({col.inferredType})
                        </option>
                      ))}
                    </select>
                  </div>
                ))}

                <div className="grid grid-cols-1 items-center gap-2 border-t border-[#EFEDE7] pt-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-[#535B57]">
                    Fallback Outlet (if not mapped)
                  </label>
                  <select
                    value={defaultOutletId}
                    onChange={(e) => setDefaultOutletId(e.target.value)}
                    className="rounded-md border border-[#E6E3DC] bg-white px-2.5 py-2 text-xs"
                  >
                    {outlets.length === 0 && <option value="OUT-HO">Head Office</option>}
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Save Mapping + Proceed */}
              <div className="mt-6 flex flex-col gap-3 border-t border-[#E6E3DC] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={mappingName}
                    onChange={(e) => setMappingName(e.target.value)}
                    placeholder="Save mapping name..."
                    className="rounded-md border border-[#E6E3DC] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveMapping()}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E6E3DC] bg-white px-3 py-1.5 text-xs font-medium hover:bg-[#F3EFE7]"
                  >
                    <BookmarkCheck className="h-3.5 w-3.5 text-[#2F6F6D]" />
                    <span>Save Mapping</span>
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('inspect')}
                    className="rounded-md border border-[#E6E3DC] px-3.5 py-2 text-xs font-medium"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runPreviewValidation()}
                    className="rounded-md bg-[#2F6F6D] px-4 py-2 text-xs font-medium text-white hover:bg-[#245957]"
                  >
                    {busy ? 'Validating...' : 'Validate & Preview'}
                  </button>
                </div>
              </div>
            </div>

            {/* Detected Columns Reference */}
            <div className="rounded-lg border border-[#E6E3DC] bg-white p-5 lg:col-span-2">
              <h3 className="text-sm font-semibold text-[#1F2421]">Detected Source Columns</h3>
              <div className="mt-3 max-h-[460px] divide-y divide-[#EFEDE7] overflow-y-auto">
                {detectedColumns.map((col) => (
                  <div key={col.colIndex} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#1F2421]">
                        <span className="mr-1.5 font-[family-name:var(--font-mono)] text-[#2F6F6D]">
                          {col.letter}
                        </span>
                        {col.header}
                      </span>
                      <span className="text-[11px] text-[#767E7A]">{col.inferredType}</span>
                    </div>
                    {col.samples.length > 0 && (
                      <div className="mt-1 truncate text-[11px] text-[#767E7A]">
                        Sample: {col.samples.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Preview & Confirm */}
      {step === 'preview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#E6E3DC] bg-white p-4">
              <div className="text-xs text-[#535B57]">Total Rows</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{validatedRows.length}</div>
            </div>
            <div className="rounded-lg border border-[#E6E3DC] bg-[#E8F3EC]/50 p-4">
              <div className="text-xs text-[#215C3F]">Valid Rows</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-[#215C3F]">{validRows.length}</div>
            </div>
            <div className="rounded-lg border border-[#E6E3DC] bg-[#F7F1E3]/60 p-4">
              <div className="text-xs text-[#7D5B1F]">Duplicates Skipped</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-[#7D5B1F]">{duplicateCount}</div>
            </div>
            <div className="rounded-lg border border-[#E6E3DC] bg-[#F9ECEC]/60 p-4">
              <div className="text-xs text-[#8C2D2D]">Rows With Errors</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-[#8C2D2D]">{invalidRows.length}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStep('map')}
              className="rounded-md border border-[#E6E3DC] bg-white px-3.5 py-2 text-xs font-medium"
            >
              Adjust Mapping
            </button>
            <div className="flex flex-wrap gap-2">
              {invalidRows.length > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadErrorReport}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E6E3DC] bg-white px-3.5 py-2 text-xs font-medium text-[#8C2D2D] hover:bg-[#F9ECEC]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Error Report</span>
                </button>
              )}
              <button
                type="button"
                disabled={validRows.length === 0 || busy}
                onClick={() => setConfirmOpen(true)}
                className="rounded-md bg-[#2F6F6D] px-4 py-2 text-xs font-medium text-white hover:bg-[#245957] disabled:opacity-40"
              >
                Confirm Import ({validRows.length} valid rows)
              </button>
            </div>
          </div>

          <div className="max-h-[420px] overflow-auto rounded-lg border border-[#E6E3DC] bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#F8F7F4]">
                <tr className="border-b border-[#E6E3DC] font-semibold text-[#535B57]">
                  <th className="px-3 py-2.5">Row</th>
                  <th className="px-3 py-2.5">Delivery No.</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Recipient</th>
                  <th className="px-3 py-2.5">Address</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEDE7]">
                {validatedRows.slice(0, 200).map((row) => {
                  const hasErr = row.errors.length > 0;
                  return (
                    <tr key={row.excelRowNumber} className={hasErr ? 'bg-[#F9ECEC]/40' : ''}>
                      <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-[#767E7A]">
                        {row.excelRowNumber}
                      </td>
                      <td className="px-3 py-2 font-[family-name:var(--font-mono)] font-medium">
                        {row.deliveryNumber || <span className="text-[#8C2D2D]">Missing</span>}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {row.deliveryDate ? formatDateID(row.deliveryDate) : <span className="text-[#8C2D2D]">Invalid</span>}
                      </td>
                      <td className="px-3 py-2">{row.recipient || <span className="text-[#8C2D2D]">Missing</span>}</td>
                      <td className="max-w-[220px] truncate px-3 py-2">
                        {row.address || <span className="text-[#8C2D2D]">Missing</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.quantity}</td>
                      <td className="px-3 py-2">
                        {hasErr ? (
                          <span className="inline-flex items-center gap-1 text-[#8C2D2D]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>{row.errors.join(' · ')}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#215C3F]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Ready</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Import History */}
      <section className="rounded-lg border border-[#E6E3DC] bg-white">
        <div className="border-b border-[#E6E3DC] px-5 py-3.5">
          <h3 className="text-sm font-semibold text-[#1F2421]">Import History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4] font-semibold text-[#535B57]">
                <th className="px-5 py-2.5">Batch ID</th>
                <th className="px-4 py-2.5">Filename</th>
                <th className="px-4 py-2.5">Sheet</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">Imported</th>
                <th className="px-4 py-2.5 text-right">Duplicates</th>
                <th className="px-4 py-2.5 text-right">Failed</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-5 py-2.5">Uploaded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEDE7]">
              {batches.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-8 text-center text-[#767E7A]">
                    No Excel imports recorded yet.
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id} className="hover:bg-[#FAF9F6]">
                    <td className="px-5 py-2.5 font-[family-name:var(--font-mono)] font-medium">{b.batchCode}</td>
                    <td className="px-4 py-2.5 font-medium text-[#1F2421]">{b.filename}</td>
                    <td className="px-4 py-2.5 text-[#535B57]">{b.sheetName || '—'}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{b.totalRows}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#215C3F]">{b.successCount}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#7D5B1F]">{b.duplicateCount ?? 0}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#8C2D2D]">{b.failedCount}</td>
                    <td className="px-4 py-2.5 capitalize">{b.status}</td>
                    <td className="px-5 py-2.5 tabular-nums text-[#767E7A]">{formatDateTimeID(b.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Excel Import"
        description={`Import ${validRows.length} valid deliveries from "${filename}"? ${invalidRows.length > 0 ? `${invalidRows.length} duplicate/invalid row(s) will NOT be imported.` : ''} Existing delivery records will never be overwritten.`}
        confirmLabel={`Import ${validRows.length} Deliveries`}
        busy={busy}
        onConfirm={() => void handleConfirmImport()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
