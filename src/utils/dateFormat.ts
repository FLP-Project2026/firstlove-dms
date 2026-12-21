import { Timestamp } from 'firebase/firestore';

const JAKARTA_TZ = 'Asia/Jakarta';

type DateInput = Timestamp | Date | number | string | null | undefined;

export function toJsDate(value: DateInput): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const parsed = parseIndonesianDate(value);
    if (parsed) return parsed;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Formats dates strictly in Indonesian DD/MM/YYYY format using Asia/Jakarta timezone.
 */
export function formatDateID(value: DateInput): string {
  const date = toJsDate(value);
  if (!date) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: JAKARTA_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  return `${day}/${month}/${year}`;
}

/**
 * Formats date and time in Indonesian DD/MM/YYYY HH:mm WIB (Asia/Jakarta).
 */
export function formatDateTimeID(value: DateInput): string {
  const date = toJsDate(value);
  if (!date) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: JAKARTA_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '';
  return `${day}/${month}/${year} ${hour}:${minute} WIB`;
}

/**
 * Returns YYYY-MM-DD in Asia/Jakarta for native <input type="date"> controls.
 */
export function toISODateInputJakarta(value: DateInput): string {
  const date = toJsDate(value);
  if (!date) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  return `${year}-${month}-${day}`;
}

export function getMonthKeyJakarta(value: DateInput): string {
  const iso = toISODateInputJakarta(value);
  return iso ? iso.slice(0, 7) : '';
}

const INDONESIAN_MONTHS: Record<string, number> = {
  jan: 0, januari: 0, january: 0,
  feb: 1, februari: 1, february: 1,
  mar: 2, maret: 2, march: 2,
  apr: 3, april: 3,
  mei: 4, may: 4,
  jun: 5, juni: 5, june: 5,
  jul: 6, juli: 6, july: 6,
  agu: 7, agus: 7, agustus: 7, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  okt: 9, oktober: 9, oct: 9, october: 9,
  nov: 10, november: 10,
  des: 11, desember: 11, dec: 11, december: 11,
};

/**
 * Parses common Indonesian Excel date strings (DD/MM/YYYY, DD-MM-YYYY, "20 Des 2026", Excel serial numbers, ISO).
 */
export function parseIndonesianDate(raw: unknown): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (raw instanceof Timestamp) return raw.toDate();

  // Excel serial date number
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const text = String(raw).trim();
  if (!text) return null;

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (optional HH:mm)
  const dmy = text.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    const hour = dmy[4] ? Number(dmy[4]) : 9;
    const minute = dmy[5] ? Number(dmy[5]) : 0;
    const second = dmy[6] ? Number(dmy[6]) : 0;
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      // Build as Jakarta UTC+7
      const iso = `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}+07:00`;
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }

  // DD MMM YYYY (Indonesian or English month name)
  const textDate = text.match(/^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{2,4})$/);
  if (textDate) {
    const day = Number(textDate[1]);
    const monthIdx = INDONESIAN_MONTHS[textDate[2].toLowerCase()];
    let year = Number(textDate[3]);
    if (year < 100) year += 2000;
    if (monthIdx !== undefined && day >= 1 && day <= 31) {
      const iso = `${String(year).padStart(4, '0')}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T09:00:00+07:00`;
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }

  // YYYY-MM-DD
  const ymd = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymd) {
    const d = new Date(text.includes('T') ? text : `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}T09:00:00+07:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}
