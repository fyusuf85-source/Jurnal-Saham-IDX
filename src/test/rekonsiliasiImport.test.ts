import { describe, expect, it } from 'vitest';
import { bandingkanTransaksiBroker } from '@/pages/impor/rekonsiliasiImport';

const brokerRows = [
  { tanggal: '2026-01-05', kode: 'BBRI', tipe: 'beli' as const, lembar: 200, harga: 4500, fee_pct: 0.0015 },
  { tanggal: '2026-01-06', kode: 'TLKM', tipe: 'jual' as const, lembar: 100, harga: 2800, fee_pct: 0.0025 },
];
const journalRows = [
  { tanggal: '2026-01-05', kode_saham: 'BBRI', tipe: 'beli', lembar: '200', harga: '4500', fee_pct: '0.0015' },
  { tanggal: '2026-01-06', kode_saham: 'TLKM', tipe: 'jual', lembar: '100', harga: '2810', fee_pct: '0.0025' },
  { tanggal: '2026-01-07', kode_saham: 'ASII', tipe: 'beli', lembar: '100', harga: '5000', fee_pct: '0.0015' },
];

describe('bandingkanTransaksiBroker', () => {
  it('mencocokkan exact, mengisolasi perbedaan nilai dan transaksi yang hanya ada di satu sumber', () => {
    const result = bandingkanTransaksiBroker(brokerRows, journalRows);
    expect(result.cocok).toHaveLength(1);
    expect(result.berbeda).toHaveLength(1);
    expect(result.berbeda[0].perbedaan).toEqual(['harga']);
    expect(result.hanyaDiBroker.map((row) => row.kode)).toEqual([]);
    expect(result.hanyaDiJurnal.map((row) => row.kode_saham)).toEqual(['ASII']);
    expect(result.terhitungBroker).toBe(2);
    expect(result.terhitungJurnal).toBe(3);
  });

  it('mempertahankan multiplicity untuk transaksi yang tanggal dan nilainya sama', () => {
    const duplicate = [brokerRows[0], brokerRows[0]];
    const result = bandingkanTransaksiBroker(duplicate, [journalRows[0]]);
    expect(result.cocok).toHaveLength(1);
    expect(result.hanyaDiBroker).toHaveLength(1);
    expect(result.hanyaDiJurnal).toHaveLength(0);
  });

  it('membandingkan kode secara case-insensitive dan angka dengan toleransi pembulatan kecil', () => {
    const result = bandingkanTransaksiBroker(
      [{ ...brokerRows[0], harga: 4500.00000001 }],
      [{ ...journalRows[0], kode_saham: 'bbri', harga: '4500' }],
    );
    expect(result.cocok).toHaveLength(1);
    expect(result.berbeda).toHaveLength(0);
  });
});
