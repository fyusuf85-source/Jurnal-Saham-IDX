import { getSupabase } from './supabase';
import type {
  DashboardRingkasan,
  ExportJsonResponse,
  GrafikPoint,
  ImporBatalkanResponse,
  ImporTransaksiResponse,
  PelajaranSaatJualResponse,
  PerbandinganBrokerResponse,
  PortofolioResponse,
  RealizedRow,
  RekonsiliasiResponse,
  ReminderCerdasResponse,
  RpcMutationResponse,
  SkorDisiplinResponse,
  ValidasiSplit,
  ValidasiTransaksi,
  ValidasiTransfer,
  WinRateAlasanRow,
} from '@/types/domain';

export class ApiError extends Error {
  code: string;

  constructor(message: string, code = 'RPC_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

interface ErrorPayload {
  error_code?: string;
  message?: string;
}

const PESAN_UMUM: Record<string, string> = {
  FORBIDDEN: 'Sesi tidak valid. Silakan login ulang.',
  NOT_FOUND: 'Data tidak ditemukan.',
  VALIDATION_ERROR: 'Data yang dikirim belum lengkap atau tidak valid.',
  CONFLICT: 'Data bertentangan dengan catatan yang sudah ada.',
};

function pesanManusiawi(error: { message?: string; code?: string }, data?: unknown): string {
  if (data && typeof data === 'object') {
    const payload = data as ErrorPayload;
    if (payload.message) return payload.message;
    if (payload.error_code && PESAN_UMUM[payload.error_code]) {
      return PESAN_UMUM[payload.error_code];
    }
  }
  if (error.code && PESAN_UMUM[error.code]) return PESAN_UMUM[error.code];
  if (
    error.code === 'PGRST202' ||
    /could not find the function|schema cache/i.test(error.message ?? '')
  ) {
    return 'Fitur database belum tersedia. Jalankan migration terbaru di Supabase.';
  }
  if (error.message && !/relation|column|syntax|constraint|violates/i.test(error.message)) {
    return error.message;
  }
  return 'Permintaan belum bisa diproses. Coba lagi.';
}

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const client = getSupabase();
  const { data, error } = await client.rpc(name, args);

  if (error) {
    throw new ApiError(
      pesanManusiawi({ message: error.message, code: error.code }),
      error.code ?? 'RPC_ERROR',
    );
  }

  if (data && typeof data === 'object' && 'error_code' in data) {
    const payload = data as ErrorPayload & { ok?: boolean };
    const hasError = payload.error_code != null || payload.ok === false;
    if (hasError) {
      throw new ApiError(
        payload.message ?? PESAN_UMUM[payload.error_code ?? ''] ?? 'Permintaan ditolak.',
        payload.error_code ?? 'RPC_ERROR',
      );
    }
  }

  return data as T;
}

async function mutation<T extends RpcMutationResponse>(
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const result = await rpc<T>(name, args);
  if (!result.ok) {
    throw new ApiError(result.message ?? 'Perubahan tidak bisa disimpan.', result.error_code);
  }
  return result;
}

/**
 * RPC tanpa melempar error JSON dari data. Dipakai untuk respons yang membawa
 * daftar errors (mis. validasi impor) agar UI bisa menampilkan rincian baris.
 */
async function rpcMentah<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const client = getSupabase();
  const { data, error } = await client.rpc(name, args);

  if (error) {
    throw new ApiError(
      pesanManusiawi({ message: error.message, code: error.code }),
      error.code ?? 'RPC_ERROR',
    );
  }

  return data as T;
}

export interface SimpanTransaksiInput {
  p_id?: string | null;
  p_tanggal: string;
  p_kode: string;
  p_tipe: 'beli' | 'jual';
  p_sekuritas_id: string;
  p_lembar: number;
  p_harga: number;
  p_fee_pct?: number | null;
  p_sumber_beli?: 'pasar' | 'ipo' | 'hmetd';
  p_alasan_kategori?: string | null;
  p_alasan_detail?: string | null;
  p_catatan?: string | null;
  p_rencana_id?: string | null;
  p_client_request_id?: string | null;
  p_is_aturan?: boolean | null;
}

export interface SimpanTransferInput {
  p_id?: string | null;
  p_tanggal: string;
  p_kode: string;
  p_sekuritas_asal: string;
  p_sekuritas_tujuan: string;
  p_lembar: number;
  p_biaya?: number;
  p_catatan?: string | null;
  p_client_request_id?: string | null;
}

export interface SimpanAksiKorporasiInput {
  p_id?: string | null;
  p_kode: string;
  p_jenis: 'split' | 'reverse_split';
  p_tanggal: string;
  p_rasio_lama: number;
  p_rasio_baru: number;
  p_catatan?: string | null;
  p_client_request_id?: string | null;
}

export interface InputKompensasiInput {
  p_aksi_id: string;
  p_sekuritas_id: string;
  p_harga: number;
  p_tanggal: string;
  p_bukti?: string | null;
  p_client_request_id?: string | null;
}

export interface SimpanRencanaInput {
  p_id?: string | null;
  p_sekuritas_id: string;
  p_kode: string;
  p_arah: 'beli' | 'jual';
  p_alasan: string;
  p_harga_rencana: number;
  p_target_jual?: number | null;
  p_stop_loss?: number | null;
  p_lembar_rencana: number;
  p_tanggal_buat?: string | null;
}

export interface EvaluasiRencanaInput {
  p_rencana_id: string;
  p_status: 'tercapai' | 'batal' | 'kedaluwarsa';
  p_evaluasi: string;
  p_aturan?: Record<string, unknown> | null;
}

export interface SimpanDividenInput {
  p_id?: string | null;
  p_sekuritas_id: string;
  p_kode: string;
  p_tipe: 'tunai' | 'saham';
  p_tanggal_ex?: string | null;
  p_tanggal_bayar: string;
  p_jumlah_per_lembar?: number | null;
  p_lembar_tambahan?: number | null;
  p_pajak_pct?: number;
  p_total_bruto?: number | null;
  p_total_bersih?: number | null;
  p_catatan?: string | null;
  p_client_request_id?: string | null;
}

export interface ImporBarisInput {
  baris: number;
  tanggal: string;
  sekuritas_id: string;
  kode: string;
  tipe: 'beli' | 'jual';
  lembar: number;
  harga: number;
  fee_pct?: number | null;
  alasan_kategori?: string | null;
  alasan_detail?: string | null;
  catatan?: string | null;
}

export interface ImporTransaksiInput {
  p_baris: ImporBarisInput[];
  p_sumber: string;
  p_idempotency_key: string;
}

export interface ImporArusDanaBarisInput {
  baris: number;
  tanggal: string;
  tipe: 'setoran' | 'penarikan' | 'biaya' | 'bunga' | 'koreksi';
  arah: 'masuk' | 'keluar';
  jumlah: number;
  catatan?: string | null;
}

export interface ImporArusDanaInput {
  p_sekuritas_id: string;
  p_baris: ImporArusDanaBarisInput[];
  p_idempotency_key: string;
  p_nama_file?: string | null;
  p_sumber?: string;
}

export interface BangunUlangSnapshotResponse extends RpcMutationResponse {
  rebuilt: number;
  dari: string | null;
  sampai: string | null;
}

export const api = {
  dashboard: (sekuritasId: string | null = null) =>
    rpc<DashboardRingkasan>('rpc_ringkasan_dashboard', { p_sekuritas_id: sekuritasId }),

  portofolio: (sekuritasId: string | null = null) =>
    rpc<PortofolioResponse>('rpc_portofolio_detail', { p_sekuritas_id: sekuritasId }),

  grafik: (mulai: string, sampai: string, sekuritasId: string | null = null) =>
    rpc<GrafikPoint[]>('rpc_grafik_pertumbuhan', {
      p_mulai: mulai,
      p_sampai: sampai,
      p_sekuritas_id: sekuritasId,
    }),

  perbandinganBroker: (mulai: string, sampai: string) =>
    rpc<PerbandinganBrokerResponse>('rpc_perbandingan_broker', {
      p_mulai: mulai,
      p_sampai: sampai,
    }),

  realizedPeriode: (mulai: string, sampai: string, sekuritasId: string | null = null) =>
    rpc<RealizedRow[]>('rpc_realized_pl_periode', {
      p_mulai: mulai,
      p_sampai: sampai,
      p_sekuritas_id: sekuritasId,
    }),

  validasiTransaksi: (input: {
    p_tanggal: string;
    p_kode: string;
    p_tipe: 'beli' | 'jual';
    p_lembar: number;
    p_harga: number;
    p_sekuritas_id: string;
  }) => rpc<ValidasiTransaksi>('rpc_validasi_transaksi', { ...input }),

  validasiTransfer: (input: {
    p_tanggal: string;
    p_kode: string;
    p_asal: string;
    p_tujuan: string;
    p_lembar: number;
  }) => rpc<ValidasiTransfer>('rpc_validasi_transfer', { ...input }),

  validasiSplit: (input: {
    p_kode: string;
    p_jenis: 'split' | 'reverse_split';
    p_rasio_lama: number;
    p_rasio_baru: number;
    p_tanggal: string;
  }) => rpc<ValidasiSplit>('rpc_validasi_split', { ...input }),

  rekonsiliasi: () => rpc<RekonsiliasiResponse>('rpc_rekonsiliasi'),

  exportJson: () => rpc<ExportJsonResponse>('rpc_export_json'),

  simpanTransaksi: (input: SimpanTransaksiInput) =>
    mutation<RpcMutationResponse>('rpc_transaksi_simpan', {
      p_id: input.p_id ?? null,
      p_tanggal: input.p_tanggal,
      p_kode: input.p_kode,
      p_tipe: input.p_tipe,
      p_sekuritas_id: input.p_sekuritas_id,
      p_lembar: input.p_lembar,
      p_harga: input.p_harga,
      p_fee_pct: input.p_fee_pct ?? null,
      p_sumber_beli: input.p_sumber_beli ?? 'pasar',
      p_alasan_kategori: input.p_alasan_kategori ?? null,
      p_alasan_detail: input.p_alasan_detail ?? null,
      p_catatan: input.p_catatan ?? null,
      p_rencana_id: input.p_rencana_id ?? null,
      p_client_request_id: input.p_client_request_id ?? null,
      p_is_aturan: input.p_is_aturan ?? null,
    }),

  pelajaranSaatJual: (p_kode: string, p_sekuritas_id: string | null = null) =>
    rpc<PelajaranSaatJualResponse>('rpc_pelajaran_saat_jual', {
      p_kode,
      p_sekuritas_id,
    }),

  reminderCerdas: () => rpc<ReminderCerdasResponse>('rpc_reminder_cerdas'),

  hapusTransaksi: (id: string) =>
    mutation<RpcMutationResponse>('rpc_transaksi_hapus', { p_id: id }),

  simpanTransfer: (input: SimpanTransferInput) =>
    mutation<RpcMutationResponse>('rpc_transfer_simpan', {
      p_id: input.p_id ?? null,
      p_tanggal: input.p_tanggal,
      p_kode: input.p_kode,
      p_sekuritas_asal: input.p_sekuritas_asal,
      p_sekuritas_tujuan: input.p_sekuritas_tujuan,
      p_lembar: input.p_lembar,
      p_biaya: input.p_biaya ?? 0,
      p_catatan: input.p_catatan ?? null,
      p_client_request_id: input.p_client_request_id ?? null,
    }),

  hapusTransfer: (id: string) =>
    mutation<RpcMutationResponse>('rpc_transfer_hapus', { p_id: id }),

  simpanAksiKorporasi: (input: SimpanAksiKorporasiInput) =>
    mutation<RpcMutationResponse>('rpc_aksi_korporasi_simpan', {
      p_id: input.p_id ?? null,
      p_kode: input.p_kode,
      p_jenis: input.p_jenis,
      p_tanggal: input.p_tanggal,
      p_rasio_lama: input.p_rasio_lama,
      p_rasio_baru: input.p_rasio_baru,
      p_catatan: input.p_catatan ?? null,
      p_client_request_id: input.p_client_request_id ?? null,
    }),

  hapusAksiKorporasi: (id: string) =>
    mutation<RpcMutationResponse>('rpc_aksi_korporasi_hapus', { p_id: id }),

  inputKompensasi: (input: InputKompensasiInput) =>
    mutation<RpcMutationResponse>('rpc_input_kompensasi', {
      p_aksi_id: input.p_aksi_id,
      p_sekuritas_id: input.p_sekuritas_id,
      p_harga: input.p_harga,
      p_tanggal: input.p_tanggal,
      p_bukti: input.p_bukti ?? null,
      p_client_request_id: input.p_client_request_id ?? null,
    }),

  skorDisiplin: (mulai: string, sampai: string) =>
    rpc<SkorDisiplinResponse>('rpc_skor_disiplin', {
      p_mulai: mulai,
      p_sampai: sampai,
    }),

  winRatePerAlasan: (mulai: string, sampai: string) =>
    rpc<WinRateAlasanRow[]>('rpc_win_rate_per_alasan', {
      p_mulai: mulai,
      p_sampai: sampai,
    }),

  simpanRencana: (input: SimpanRencanaInput) =>
    mutation<RpcMutationResponse>('rpc_rencana_simpan', {
      p_id: input.p_id ?? null,
      p_sekuritas_id: input.p_sekuritas_id,
      p_kode: input.p_kode,
      p_arah: input.p_arah,
      p_alasan: input.p_alasan,
      p_harga_rencana: input.p_harga_rencana,
      p_target_jual: input.p_target_jual ?? null,
      p_stop_loss: input.p_stop_loss ?? null,
      p_lembar_rencana: input.p_lembar_rencana,
      p_tanggal_buat: input.p_tanggal_buat ?? null,
    }),

  evaluasiRencana: (input: EvaluasiRencanaInput) =>
    mutation<RpcMutationResponse>('rpc_evaluasi_rencana', {
      p_rencana_id: input.p_rencana_id,
      p_status: input.p_status,
      p_evaluasi: input.p_evaluasi,
      p_aturan: input.p_aturan ?? null,
    }),

  simpanDividen: (input: SimpanDividenInput) =>
    mutation<RpcMutationResponse>('rpc_dividen_simpan', {
      p_id: input.p_id ?? null,
      p_sekuritas_id: input.p_sekuritas_id,
      p_kode: input.p_kode,
      p_tipe: input.p_tipe,
      p_tanggal_ex: input.p_tanggal_ex ?? null,
      p_tanggal_bayar: input.p_tanggal_bayar,
      p_jumlah_per_lembar: input.p_jumlah_per_lembar ?? null,
      p_lembar_tambahan: input.p_lembar_tambahan ?? null,
      p_pajak_pct: input.p_pajak_pct ?? 0.1,
      p_total_bruto: input.p_total_bruto ?? null,
      p_total_bersih: input.p_total_bersih ?? null,
      p_catatan: input.p_catatan ?? null,
      p_client_request_id: input.p_client_request_id ?? null,
    }),

  hapusDividen: (id: string) =>
    mutation<RpcMutationResponse>('rpc_dividen_hapus', { p_id: id }),

  imporTransaksi: (input: ImporTransaksiInput) =>
    rpcMentah<ImporTransaksiResponse>('rpc_impor_transaksi', {
      p_baris: input.p_baris,
      p_sumber: input.p_sumber,
      p_idempotency_key: input.p_idempotency_key,
    }),

  imporArusDana: (input: ImporArusDanaInput) =>
    rpcMentah<import('@/types/domain').ImporArusDanaResponse>('rpc_impor_arus_dana', {
      p_sekuritas_id: input.p_sekuritas_id,
      p_baris: input.p_baris,
      p_idempotency_key: input.p_idempotency_key,
      p_nama_file: input.p_nama_file ?? null,
      p_sumber: input.p_sumber ?? 'impor',
    }),

  batalkanImpor: (batchId: string) =>
    mutation<ImporBatalkanResponse>('rpc_impor_batalkan', { p_batch_id: batchId }),

  inputHargaManual: (input: { p_kode: string; p_tanggal: string; p_close: number }) =>
    mutation<RpcMutationResponse>('rpc_input_harga_manual', { ...input }),

  bangunUlangSnapshot: () =>
    rpc<BangunUlangSnapshotResponse>('rpc_bangun_ulang_snapshot'),
};
