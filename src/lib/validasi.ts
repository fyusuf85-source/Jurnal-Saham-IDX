// Validasi form transaksi di sisi klien (UX). Validasi kanonik tetap di RPC
// rpc_transaksi_simpan; frontend tidak menghitung FIFO/realized.

export interface TransaksiFormInput {
  kode: string;
  sekuritasId: string;
  lembar: number;
  harga: number;
  feePersen: number;
  isAturan: boolean;
  catatan: string;
  rencana?: {
    kodeSaham: string;
    sekuritasId: string;
    arah: 'beli' | 'jual';
  } | null;
  tipe: 'beli' | 'jual';
}

/**
 * Validasi form transaksi. Mengembalikan pesan error atau null jika valid.
 * Mencakup: field wajib, lot 0/negatif/pecahan, harga negatif/nol, fee 0–5%,
 * ketidakcocokan rencana, dan catatan aturan minimal 3 karakter.
 */
export function validasiTransaksiForm(input: TransaksiFormInput): string | null {
  const kode = input.kode.trim().toUpperCase();
  if (!kode || !input.sekuritasId) {
    return 'Wajib mengisi kode, broker, lembar, dan harga.';
  }
  if (!Number.isFinite(input.lembar) || input.lembar <= 0) {
    return 'Jumlah lembar harus lebih dari 0.';
  }
  if (!Number.isInteger(input.lembar)) {
    return 'Jumlah lembar harus bilangan bulat.';
  }
  if (!Number.isFinite(input.harga) || input.harga <= 0) {
    return 'Harga harus lebih dari 0.';
  }
  if (!Number.isFinite(input.feePersen) || input.feePersen < 0 || input.feePersen > 5) {
    return 'Fee harus antara 0% dan 5%.';
  }
  if (input.rencana) {
    const cocok =
      input.rencana.kodeSaham.toUpperCase() === kode &&
      input.rencana.sekuritasId === input.sekuritasId &&
      input.rencana.arah === input.tipe;
    if (!cocok) {
      return 'Transaksi tidak cocok dengan rencana yang dipilih. Periksa kode, broker, dan arah.';
    }
  }
  if (input.isAturan && input.catatan.trim().length < 3) {
    return 'Catatan minimal 3 karakter untuk menandai transaksi sebagai aturan/pelajaran.';
  }
  return null;
}
