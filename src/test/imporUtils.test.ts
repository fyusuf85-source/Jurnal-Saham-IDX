import { describe, expect, it } from 'vitest';
import {
  deteksiMapping,
  parseAngka,
  parseTanggal,
  parseTipe,
  validasiBarisImpor,
} from '@/pages/impor/imporUtils';

describe('parseTanggal', () => {
  it('membaca ISO dan dd/mm/yyyy Asia tanpa tukar hari/bulan', () => {
    expect(parseTanggal('2026-01-05')).toBe('2026-01-05');
    expect(parseTanggal('05/01/2026')).toBe('2026-01-05');
    expect(parseTanggal('5-1-26')).toBe('2026-01-05');
    expect(parseTanggal('2026-01-05T10:00:00Z')).toBe('2026-01-05');
  });

  it('menolak tanggal tidak valid dan serial Excel di luar rentang', () => {
    expect(parseTanggal('31/02/2026')).toBeNull();
    expect(parseTanggal('2026-13-01')).toBeNull();
    expect(parseTanggal('')).toBeNull();
    expect(parseTanggal(123)).toBeNull();
  });

  it('membaca serial tanggal Excel valid', () => {
    // 46027 = 2026-01-05 pada sistem 1900
    expect(parseTanggal(46027)).toBe('2026-01-05');
  });
});

describe('parseAngka', () => {
  it('membaca format Indonesia dan internasional', () => {
    expect(parseAngka('1.234,56')).toBeCloseTo(1234.56, 6);
    expect(parseAngka('1,234.56')).toBeCloseTo(1234.56, 6);
    expect(parseAngka('Rp 8.500')).toBe(8500);
    expect(parseAngka('0,15%')).toBeCloseTo(0.15, 6);
    expect(parseAngka('(1.000)')).toBe(-1000);
  });

  it('menolak teks non-angka', () => {
    expect(parseAngka('abc')).toBeNull();
    expect(parseAngka('')).toBeNull();
    expect(parseAngka(null)).toBeNull();
  });
});

describe('parseTipe', () => {
  it('mengenali beli/jual berbagai variasi', () => {
    expect(parseTipe('BELI')).toBe('beli');
    expect(parseTipe('Buy')).toBe('beli');
    expect(parseTipe('jual')).toBe('jual');
    expect(parseTipe('SELL')).toBe('jual');
    expect(parseTipe('transfer')).toBeNull();
  });
});

describe('deteksiMapping', () => {
  it('mendeteksi kolom preset broker', () => {
    const mapping = deteksiMapping(
      ['Trade Date', 'Symbol', 'Side', 'Lots', 'Price', 'Fee', 'Notes'],
      'stockbit',
    );
    expect(mapping).toEqual({
      0: 'tanggal',
      1: 'kode',
      2: 'tipe',
      3: 'lot',
      4: 'harga',
      5: 'fee_pct',
      6: 'catatan',
    });
  });
});

describe('validasiBarisImpor', () => {
  const mapping = {
    0: 'tanggal' as const,
    1: 'kode' as const,
    2: 'tipe' as const,
    3: 'lot' as const,
    4: 'harga' as const,
  };
  const broker = { id: 'b1', fee_beli: 0.0015, fee_jual: 0.0025 };

  it('memvalidasi baris valid dan memberi fee default broker', () => {
    const hasil = validasiBarisImpor({
      baris: [
        { baris: 2, nilai: ['2026-01-05', 'bbri', 'beli', '2', '4500'] },
        { baris: 3, nilai: ['2026-01-06', 'BBRI', 'jual', '1', '4700'] },
      ],
      mapping,
      broker,
      kodeSaham: new Set(['BBRI']),
      cekKodeSaham: true,
      existingKeys: new Set(),
    });
    expect(hasil.total).toBe(2);
    expect(hasil.valid).toHaveLength(2);
    expect(hasil.jumlahError).toBe(0);
    expect(hasil.valid[0]).toMatchObject({
      kode: 'BBRI',
      tipe: 'beli',
      lembar: 200,
      harga: 4500,
      fee_pct: null,
    });
    expect(hasil.valid[1].tipe).toBe('jual');
  });

  it('melaporkan error hard dan melewati duplikat', () => {
    const existingKeys = new Set([
      'b1|2026-01-05|BBRI|beli|200|4500|0.0015|||',
    ]);
    const hasil = validasiBarisImpor({
      baris: [
        { baris: 2, nilai: ['2026-01-05', 'BBRI', 'beli', '2', '4500'] },
        { baris: 3, nilai: ['2026-01-06', 'ZZZZ', 'beli', '0', '-100'] },
      ],
      mapping,
      broker,
      kodeSaham: new Set(['BBRI']),
      cekKodeSaham: true,
      existingKeys,
    });
    expect(hasil.duplikat).toBe(1);
    expect(hasil.valid).toHaveLength(0);
    expect(hasil.jumlahError).toBe(1);
    expect(hasil.errors.map((e) => e.pesan)).toEqual(
      expect.arrayContaining([
        'Kode saham tidak dikenal: ZZZZ',
        'Lot harus berupa angka lebih dari 0.',
        'Harga harus berupa angka lebih dari 0.',
      ]),
    );
  });
});
