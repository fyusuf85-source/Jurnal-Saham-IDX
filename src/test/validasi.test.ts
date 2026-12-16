import { describe, expect, it } from 'vitest';
import { validasiTransaksiForm } from '@/lib/validasi';

const dasar = {
  kode: 'BBRI',
  sekuritasId: 'broker-1',
  lembar: 500,
  harga: 4500,
  feePersen: 0.15,
  isAturan: false,
  catatan: '',
  tipe: 'beli' as const,
  rencana: null,
};

describe('validasiTransaksiForm', () => {
  it('lolos untuk transaksi valid', () => {
    expect(validasiTransaksiForm(dasar)).toBeNull();
    expect(validasiTransaksiForm({ ...dasar, kode: ' bbri ' })).toBeNull();
  });

  it('menolak kode atau broker kosong', () => {
    expect(validasiTransaksiForm({ ...dasar, kode: '' })).toBe(
      'Wajib mengisi kode, broker, lembar, dan harga.',
    );
    expect(validasiTransaksiForm({ ...dasar, sekuritasId: '' })).toBe(
      'Wajib mengisi kode, broker, lembar, dan harga.',
    );
  });

  it('menolak lot/lembar 0 atau negatif atau pecahan', () => {
    expect(validasiTransaksiForm({ ...dasar, lembar: 0 })).toBe(
      'Jumlah lembar harus lebih dari 0.',
    );
    expect(validasiTransaksiForm({ ...dasar, lembar: -100 })).toBe(
      'Jumlah lembar harus lebih dari 0.',
    );
    expect(validasiTransaksiForm({ ...dasar, lembar: 10.5 })).toBe(
      'Jumlah lembar harus bilangan bulat.',
    );
  });

  it('menolak harga negatif atau nol', () => {
    expect(validasiTransaksiForm({ ...dasar, harga: -4500 })).toBe(
      'Harga harus lebih dari 0.',
    );
    expect(validasiTransaksiForm({ ...dasar, harga: 0 })).toBe(
      'Harga harus lebih dari 0.',
    );
    expect(validasiTransaksiForm({ ...dasar, harga: Number.NaN })).toBe(
      'Harga harus lebih dari 0.',
    );
  });

  it('menolak fee di luar rentang 0–5%', () => {
    expect(validasiTransaksiForm({ ...dasar, feePersen: -0.1 })).toBe(
      'Fee harus antara 0% dan 5%.',
    );
    expect(validasiTransaksiForm({ ...dasar, feePersen: 5.1 })).toBe(
      'Fee harus antara 0% dan 5%.',
    );
    expect(validasiTransaksiForm({ ...dasar, feePersen: 0 })).toBeNull();
    expect(validasiTransaksiForm({ ...dasar, feePersen: 5 })).toBeNull();
  });

  it('menolak transaksi yang tidak cocok dengan rencana terpilih', () => {
    const rencana = { kodeSaham: 'TLKM', sekuritasId: 'broker-1', arah: 'beli' as const };
    expect(validasiTransaksiForm({ ...dasar, rencana })).toBe(
      'Transaksi tidak cocok dengan rencana yang dipilih. Periksa kode, broker, dan arah.',
    );
    expect(
      validasiTransaksiForm({
        ...dasar,
        rencana: { ...rencana, kodeSaham: 'BBRI', arah: 'jual' },
      }),
    ).not.toBeNull();
    expect(
      validasiTransaksiForm({ ...dasar, rencana: { ...rencana, kodeSaham: 'BBRI' } }),
    ).toBeNull();
  });

  it('mewajibkan catatan minimal 3 karakter saat ditandai aturan', () => {
    expect(
      validasiTransaksiForm({ ...dasar, isAturan: true, catatan: '  ' }),
    ).toBe('Catatan minimal 3 karakter untuk menandai transaksi sebagai aturan/pelajaran.');
    expect(
      validasiTransaksiForm({ ...dasar, isAturan: true, catatan: 'Cut loss' }),
    ).toBeNull();
    expect(
      validasiTransaksiForm({ ...dasar, isAturan: false, catatan: '' }),
    ).toBeNull();
  });
});
