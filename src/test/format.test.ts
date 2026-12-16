import { describe, expect, it } from 'vitest';
import {
  formatAngka,
  formatHarga,
  formatLembar,
  formatLot,
  formatPersen,
  formatRupiah,
  formatRupiahCompact,
  formatRupiahSigned,
  formatTanggal,
  formatTanggalInput,
  toNumber,
  warnaPL,
  tandaPL,
} from '@/lib/format';

describe('formatRupiah', () => {
  it('memformat angka dengan pemisah ribuan Indonesia', () => {
    expect(formatRupiah(8000)).toBe('Rp 8.000');
    expect(formatRupiah(239575)).toBe('Rp 239.575');
    expect(formatRupiah(0)).toBe('Rp 0');
  });

  it('menangani desimal dan nilai negatif', () => {
    expect(formatRupiah(8298.14, { decimals: 2 })).toBe('Rp 8.298,14');
    expect(formatRupiah(-1500)).toBe('-Rp 1.500');
    expect(formatRupiah(-1500, { signed: true })).toBe('-Rp 1.500');
  });

  it('menambahkan tanda + hanya saat signed dan positif', () => {
    expect(formatRupiahSigned(1500)).toBe('+Rp 1.500');
    expect(formatRupiahSigned(0)).toBe('Rp 0');
    expect(formatRupiahSigned(-1500)).toBe('-Rp 1.500');
  });

  it('menerima string numerik dari database', () => {
    expect(formatRupiah('5000000')).toBe('Rp 5.000.000');
  });

  it('mengembalikan dash untuk nilai kosong/tidak valid', () => {
    const dash = formatRupiah(null);
    expect(formatRupiah(undefined)).toBe(dash);
    expect(formatRupiah('')).toBe(dash);
    expect(formatRupiah('abc')).toBe(dash);
    expect(formatRupiah(NaN)).toBe(dash);
    expect(formatRupiah(Infinity)).toBe(dash);
    expect(dash.trim().length).toBeGreaterThan(0);
  });
});

describe('formatPersen', () => {
  it('memperlakukan input sebagai angka persen (bukan fraksi)', () => {
    expect(formatPersen(3.2)).toBe('3,20%');
    expect(formatPersen(0.15)).toBe('0,15%');
    expect(formatPersen(12.345, { decimals: 1 })).toBe('12,3%');
  });

  it('menangani negatif, signed, dan nilai kosong', () => {
    expect(formatPersen(-2.5)).toBe('-2,50%');
    expect(formatPersen(2.5, { signed: true })).toBe('+2,50%');
    expect(formatPersen(0, { signed: true })).toBe('0,00%');
    expect(formatPersen(null)).toBe(formatPersen(undefined));
    expect(formatPersen('')).not.toContain('%');
  });
});

describe('formatTanggal', () => {
  it('memformat tanggal ISO tanpa pergeseran zona waktu', () => {
    expect(formatTanggal('2026-01-05')).toBe('5 Jan 2026');
    expect(formatTanggal('2026-12-31', 'long')).toBe('31 Desember 2026');
    expect(formatTanggal('2026-01-05', 'month')).toBe('Januari 2026');
  });

  it('memformat input date dan waktu', () => {
    expect(formatTanggalInput('2026-01-05')).toBe('2026-01-05');
    expect(formatTanggalInput('')).toBe('');
    expect(formatTanggalInput('bukan-tanggal')).toBe('');
  });

  it('mengembalikan dash untuk tanggal kosong atau invalid', () => {
    const dash = formatTanggal(null);
    expect(formatTanggal(undefined)).toBe(dash);
    expect(formatTanggal('')).toBe(dash);
    expect(formatTanggal('2026-13-45')).toBe(dash);
    expect(formatTanggal('abc')).toBe(dash);
    expect(dash).toBe('—');
  });
});

describe('helper angka & P/L', () => {
  it('toNumber menolak nilai non-finite', () => {
    expect(toNumber('10250')).toBe(10250);
    expect(toNumber('')).toBeNull();
    expect(toNumber(undefined)).toBeNull();
    expect(toNumber('Infinity')).toBeNull();
  });

  it('lembar vs lot tetap berbasis 100 lembar', () => {
    expect(formatLembar(101)).toBe('101 lembar');
    expect(formatLembar(20.5)).toBe('20,5 lembar');
    expect(formatLot(500)).toBe('5 lot');
    expect(formatAngka(8298.142857, 2)).toBe('8.298,14');
    expect(formatHarga(8000.5)).toBe('8.000,5');
  });

  it('format ringkas menjaga tanda negatif', () => {
    expect(formatRupiahCompact(1_250_000)).toBe('Rp 1,3 jt');
    expect(formatRupiahCompact(-2_000_000_000)).toBe('-Rp 2 M');
    expect(formatRupiahCompact(500)).toBe('Rp 500');
  });

  it('warna dan tanda P/L', () => {
    expect(warnaPL(100)).toBe('text-profit');
    expect(warnaPL(-100)).toBe('text-loss');
    expect(warnaPL(0)).toBe('text-muted-foreground');
    expect(tandaPL(100)).toBe('+');
    expect(tandaPL(-100)).toBe('−');
    expect(tandaPL(0)).toBe('');
  });
});
