import { describe, expect, it } from 'vitest';
import { hitungLotMaks, rasioRR, validasiRencanaForm } from '@/lib/rencana';

describe('rasioRR', () => {
  it('menghitung R/R valid', () => {
    expect(rasioRR(1000, 1150, 900)).toBeCloseTo(1.5, 10);
    expect(rasioRR(500, 620, 400)).toBeCloseTo(1.2, 10);
    expect(rasioRR(1000, 1300, 900)).toBeCloseTo(3, 10);
  });

  it('mengembalikan null jika stop sama dengan harga entry', () => {
    expect(rasioRR(1000, 1200, 1000)).toBeNull();
  });

  it('mengembalikan null jika stop di atas harga entry', () => {
    expect(rasioRR(1000, 1200, 1100)).toBeNull();
  });

  it('mengembalikan null jika target di bawah atau sama dengan entry', () => {
    expect(rasioRR(1000, 900, 800)).toBeNull();
    expect(rasioRR(1000, 1000, 800)).toBeNull();
  });

  it('mengembalikan null untuk input kosong, nol, negatif, atau non-finite', () => {
    expect(rasioRR(1000, null, 900)).toBeNull();
    expect(rasioRR(1000, 1200, null)).toBeNull();
    expect(rasioRR(null, 1200, 900)).toBeNull();
    expect(rasioRR(1000, 1200, undefined)).toBeNull();
    expect(rasioRR(0, 1200, 900)).toBeNull();
    expect(rasioRR(1000, 1200, 0)).toBeNull();
    expect(rasioRR(-1000, 1200, 900)).toBeNull();
    expect(rasioRR(1000, NaN, 900)).toBeNull();
    expect(rasioRR(1000, 1200, Infinity)).toBeNull();
  });
});

describe('hitungLotMaks', () => {
  it('membulatkan ke bawah sesuai risiko per trade', () => {
    // modal 10jt, risiko 1% = 100rb; risiko per lot = (1000-900)*100 = 10rb => 10 lot
    expect(hitungLotMaks(10_000_000, 1, 1000, 900)).toBe(10);
    expect(hitungLotMaks(10_000_000, 1, 1000, 850)).toBe(6);
  });

  it('mengembalikan null jika input tidak menghasilkan risiko valid', () => {
    expect(hitungLotMaks(0, 1, 1000, 900)).toBeNull();
    expect(hitungLotMaks(10_000_000, 0, 1000, 900)).toBeNull();
    expect(hitungLotMaks(10_000_000, 1, 900, 1000)).toBeNull();
    expect(hitungLotMaks(10_000_000, 1, 1000, 1000)).toBeNull();
  });
});

describe('validasiRencanaForm', () => {
  const dasar = {
    sekuritasId: 'broker-1',
    kode: 'BBRI',
    arah: 'beli' as const,
    alasan: 'Breakout dengan volume tinggi dan risiko terukur',
    hargaRencana: 1000,
    targetJual: 1300,
    stopLoss: 900,
    lembarLot: 2,
  };

  it('lolos untuk rencana beli valid', () => {
    expect(validasiRencanaForm(dasar)).toBeNull();
  });

  it('menolak broker/kode kosong', () => {
    expect(validasiRencanaForm({ ...dasar, sekuritasId: '' })).toBe(
      'Pilih broker terlebih dahulu.',
    );
    expect(validasiRencanaForm({ ...dasar, kode: '  ' })).toBe('Kode saham wajib diisi.');
  });

  it('menolak tanpa alasan atau alasan terlalu pendek', () => {
    expect(validasiRencanaForm({ ...dasar, alasan: '' })).toBe(
      'Alasan rencana minimal 10 karakter.',
    );
    expect(validasiRencanaForm({ ...dasar, alasan: '   pendek   ' })).toBe(
      'Alasan rencana minimal 10 karakter.',
    );
  });

  it('menolak harga negatif/nol dan lot 0', () => {
    expect(validasiRencanaForm({ ...dasar, hargaRencana: -100 })).toBe(
      'Harga rencana harus lebih dari 0.',
    );
    expect(validasiRencanaForm({ ...dasar, hargaRencana: 0 })).toBe(
      'Harga rencana harus lebih dari 0.',
    );
    expect(validasiRencanaForm({ ...dasar, lembarLot: 0 })).toBe(
      'Lembar rencana harus lebih dari 0.',
    );
    expect(validasiRencanaForm({ ...dasar, lembarLot: Number.NaN })).toBe(
      'Lembar rencana harus lebih dari 0.',
    );
  });

  it('menolak lot di bawah realisasi dan target/stop terbalik', () => {
    expect(validasiRencanaForm({ ...dasar, lembarLot: 1, lotMin: 2 })).toBe(
      'Lembar rencana tidak boleh di bawah 2 lot yang sudah terealisasi.',
    );
    expect(validasiRencanaForm({ ...dasar, targetJual: 1000 })).toBe(
      'Target jual harus lebih tinggi dari harga rencana.',
    );
    expect(validasiRencanaForm({ ...dasar, stopLoss: 1000 })).toBe(
      'Stop loss harus lebih rendah dari harga rencana.',
    );
    expect(validasiRencanaForm({ ...dasar, stopLoss: 0 })).toBe(
      'Stop loss harus lebih rendah dari harga rencana.',
    );
  });

  it('rencana jual tidak mewajibkan target/stop', () => {
    expect(
      validasiRencanaForm({ ...dasar, arah: 'jual', targetJual: null, stopLoss: null }),
    ).toBeNull();
  });
});
