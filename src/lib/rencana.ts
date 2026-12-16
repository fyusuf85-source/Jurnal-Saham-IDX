// Helper murni untuk form rencana trading: kalkulator R/R, lot maksimum,
// dan validasi input sebelum dikirim ke RPC. Semua angka hanya tampilan/validasi;
// perhitungan finansial kanonik tetap di PostgreSQL.

export type AngkaInput = number | string | null | undefined;

export function toAngka(value: AngkaInput): number {
  if (value === null || value === undefined || value === '') return NaN;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Rasio Risk/Reward = (target - entry) / (entry - stop).
 * Mengembalikan null jika target/stop kosong, tidak valid, atau arahnya terbalik
 * (target <= entry, stop >= entry, atau stop <= 0).
 */
export function rasioRR(
  entry: number | null | undefined,
  target: number | null | undefined,
  stop: number | null | undefined,
): number | null {
  if (
    entry === null ||
    entry === undefined ||
    target === null ||
    target === undefined ||
    stop === null ||
    stop === undefined
  ) {
    return null;
  }
  if (!Number.isFinite(entry) || !Number.isFinite(target) || !Number.isFinite(stop)) {
    return null;
  }
  if (entry <= 0 || stop <= 0 || target <= entry || stop >= entry) return null;
  const reward = target - entry;
  const risk = entry - stop;
  if (risk <= 0) return null;
  return reward / risk;
}

/**
 * Jumlah lot maksimum berdasarkan modal, persentase risiko per trade, dan jarak stop.
 * Hasil dibulatkan ke bawah (tidak pernah melebihi risiko yang diizinkan).
 */
export function hitungLotMaks(
  modal: number,
  risikoPersen: number,
  entry: number,
  stop: number,
): number | null {
  if (
    !Number.isFinite(modal) ||
    !Number.isFinite(risikoPersen) ||
    !Number.isFinite(entry) ||
    !Number.isFinite(stop)
  ) {
    return null;
  }
  const risikoNominal = entry - stop;
  if (modal <= 0 || risikoPersen <= 0 || risikoNominal <= 0) return null;
  return Math.floor((modal * (risikoPersen / 100)) / (risikoNominal * 100));
}

export interface RencanaFormInput {
  sekuritasId: string;
  kode: string;
  arah: 'beli' | 'jual';
  alasan: string;
  hargaRencana: number;
  targetJual: number | null;
  stopLoss: number | null;
  lembarLot: number;
  lotMin?: number;
}

/**
 * Validasi form rencana. Mengembalikan pesan error Bahasa Indonesia atau null.
 * Urutan pemeriksaan mengikuti form UI: broker → kode → alasan → harga → lot → target/stop.
 */
export function validasiRencanaForm(input: RencanaFormInput): string | null {
  if (!input.sekuritasId) return 'Pilih broker terlebih dahulu.';
  if (!input.kode.trim()) return 'Kode saham wajib diisi.';
  if (input.alasan.trim().length < 10) return 'Alasan rencana minimal 10 karakter.';
  if (!(input.hargaRencana > 0) || !Number.isFinite(input.hargaRencana)) {
    return 'Harga rencana harus lebih dari 0.';
  }
  if (!(input.lembarLot > 0) || !Number.isFinite(input.lembarLot)) {
    return 'Lembar rencana harus lebih dari 0.';
  }
  const lotMin = input.lotMin ?? 1;
  if (input.lembarLot < lotMin) {
    return `Lembar rencana tidak boleh di bawah ${lotMin} lot yang sudah terealisasi.`;
  }
  if (input.arah === 'beli') {
    const target = input.targetJual;
    const stop = input.stopLoss;
    if (target === null || !(target > input.hargaRencana) || !Number.isFinite(target)) {
      return 'Target jual harus lebih tinggi dari harga rencana.';
    }
    if (stop === null || !(stop > 0) || !(stop < input.hargaRencana) || !Number.isFinite(stop)) {
      return 'Stop loss harus lebih rendah dari harga rencana.';
    }
  }
  return null;
}
