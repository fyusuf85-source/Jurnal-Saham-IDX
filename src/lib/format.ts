import { format as formatDateFns, isValid, parseISO } from 'date-fns';
import { id as localeId } from 'date-fns/locale';

export type Angka = number | string | null | undefined;

const DASH = '—';

export function toNumber(value: Angka): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function nf(minimumFractionDigits: number, maximumFractionDigits: number) {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits,
    maximumFractionDigits,
  });
}

export interface RupiahOptions {
  decimals?: number;
  signed?: boolean;
}

/** Format Rupiah untuk tampilan. Tidak dipakai untuk menghitung posisi. */
export function formatRupiah(value: Angka, options: RupiahOptions = {}): string {
  const n = toNumber(value);
  if (n === null) return DASH;
  const decimals = options.decimals ?? 0;
  const abs = Math.abs(n);
  const body = nf(decimals, decimals).format(abs);
  const sign = n < 0 ? '-' : options.signed && n > 0 ? '+' : '';
  return `${sign}Rp ${body}`;
}

export function formatRupiahSigned(value: Angka, decimals = 0): string {
  return formatRupiah(value, { decimals, signed: true });
}

export interface PersenOptions {
  decimals?: number;
  signed?: boolean;
}

/** Input adalah angka persen (3.2 berarti 3,20%), bukan fraksi 0.032. */
export function formatPersen(value: Angka, options: PersenOptions = {}): string {
  const n = toNumber(value);
  if (n === null) return DASH;
  const decimals = options.decimals ?? 2;
  const abs = Math.abs(n);
  const body = nf(decimals, decimals).format(abs);
  const sign = n < 0 ? '-' : options.signed && n > 0 ? '+' : '';
  return `${sign}${body}%`;
}

export function formatAngka(value: Angka, decimals = 0): string {
  const n = toNumber(value);
  if (n === null) return DASH;
  return nf(decimals, decimals).format(n);
}

/** Lembar adalah satuan kanonik; lot hanya tampilan (1 lot = 100 lembar). */
export function formatLembar(value: Angka): string {
  const n = toNumber(value);
  if (n === null) return DASH;
  return `${nf(0, 2).format(n)} lembar`;
}

export function formatLot(value: Angka): string {
  const n = toNumber(value);
  if (n === null) return DASH;
  return `${nf(0, 2).format(n / 100)} lot`;
}

export function formatHarga(value: Angka): string {
  const n = toNumber(value);
  if (n === null) return DASH;
  return nf(0, 4).format(n);
}

export function formatRupiahCompact(value: Angka): string {
  const n = toNumber(value);
  if (n === null) return DASH;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  const fmt = nf(0, 1);
  if (abs >= 1_000_000_000_000) return `${sign}Rp ${fmt.format(abs / 1_000_000_000_000)} T`;
  if (abs >= 1_000_000_000) return `${sign}Rp ${fmt.format(abs / 1_000_000_000)} M`;
  if (abs >= 1_000_000) return `${sign}Rp ${fmt.format(abs / 1_000_000)} jt`;
  if (abs >= 1_000) return `${sign}Rp ${fmt.format(abs / 1_000)} rb`;
  return formatRupiah(n);
}

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return isValid(value) ? value : null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsed = dateOnly ? parseISO(trimmed) : new Date(trimmed);
  return isValid(parsed) ? parsed : null;
}

export type TanggalStyle = 'short' | 'long' | 'month' | 'weekday';

const TANGGAL_PATTERN: Record<TanggalStyle, string> = {
  short: 'd MMM yyyy',
  long: 'd MMMM yyyy',
  month: 'MMMM yyyy',
  weekday: 'EEEE, d MMM yyyy',
};

export function formatTanggal(
  value: string | Date | null | undefined,
  style: TanggalStyle = 'short',
): string {
  const date = toDate(value);
  if (!date) return DASH;
  return formatDateFns(date, TANGGAL_PATTERN[style], { locale: localeId });
}

export function formatTanggalInput(value: string | Date | null | undefined): string {
  const date = toDate(value);
  if (!date) return '';
  return formatDateFns(date, 'yyyy-MM-dd');
}

export function formatWaktu(value: string | Date | null | undefined): string {
  const date = toDate(value);
  if (!date) return DASH;
  return formatDateFns(date, 'HH:mm');
}

export function formatTanggalWaktu(value: string | Date | null | undefined): string {
  const date = toDate(value);
  if (!date) return DASH;
  return formatDateFns(date, 'd MMM yyyy, HH:mm', { locale: localeId });
}

export type PLTone = 'profit' | 'loss' | 'neutral';

export function plTone(value: Angka): PLTone {
  const n = toNumber(value);
  if (n === null || n === 0) return 'neutral';
  return n > 0 ? 'profit' : 'loss';
}

export function warnaPL(value: Angka): string {
  const tone = plTone(value);
  if (tone === 'profit') return 'text-profit';
  if (tone === 'loss') return 'text-loss';
  return 'text-muted-foreground';
}

export function tandaPL(value: Angka): string {
  const n = toNumber(value);
  if (n === null || n === 0) return '';
  return n > 0 ? '+' : '−';
}
