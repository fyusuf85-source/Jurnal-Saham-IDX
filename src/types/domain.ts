export interface Profile {
  user_id: string;
  nama: string | null;
  fee_default_beli: number;
  fee_default_jual: number;
  modal_disetor_cache: number;
  snapshot_usang_sejak: string | null;
  timezone: string;
  locale: string;
  created_at: string;
  updated_at: string;
}

export interface Sekuritas {
  id: string;
  user_id: string;
  nama: string;
  fee_beli: number;
  fee_jual: number;
  warna: string;
  is_aktif: boolean;
  created_at: string;
}

export interface Saham {
  kode: string;
  nama: string;
  sektor: string | null;
  papan: string | null;
  is_active: boolean;
}

export interface BrokerRingkasan {
  sekuritas_id: string;
  nama: string;
  nilai_porto: number;
  nilai_kas: number;
  total: number;
}

export interface DashboardRingkasan {
  nilai_porto: number;
  nilai_kas: number;
  total_aset: number;
  modal_disetor: number;
  total_pl: number;
  unrealized_pl: number;
  realized_pl_bulan_ini: number;
  dividen_ytd: number;
  perubahan_hari_ini: number;
  perubahan_hari_ini_pct: number;
  skor_disiplin: number | null;
  skor_level: string | null;
  skor_sample_size: number;
  harga_terakhir_tanggal: string | null;
  sumber_harga: 'manual' | 'eod' | 'fallback' | null;
  warning: string | null;
  posisi_fallback: number;
  nilai_fallback: number;
  proporsi_fallback_pct: number;
  per_broker: BrokerRingkasan[];
}

export interface PosisiItem {
  sekuritas_id: string;
  broker_nama: string;
  kode_saham: string;
  nama_saham: string | null;
  sektor: string | null;
  lembar: number;
  avg_cost: number;
  total_modal_beli: number;
  realized_pl: number;
  harga_terakhir: number | null;
  harga_pakai: number;
  tanggal_harga: string | null;
  sumber_harga: 'manual' | 'eod' | 'fallback';
  nilai_pasar: number;
  unrealized_pl: number;
  unrealized_pl_pct: number;
  target: number | null;
  stop: number | null;
  bobot_pct: number;
}

export interface PortofolioResponse {
  total_nilai_pasar: number;
  total_modal: number;
  posisi: PosisiItem[];
}

export interface GrafikPoint {
  tanggal: string;
  nilai: number | null;
  return_pct: number | null;
  twr_pct: number | null;
  ihsg_return_pct: number | null;
}

export interface BrokerPerbandingan {
  sekuritas_id: string;
  nama: string;
  nilai_porto: number;
  nilai_kas: number;
  total_aset: number;
  realized_pl: number;
  twr_pct: number | null;
}

export interface PerbandinganBrokerResponse {
  periode: { mulai: string; sampai: string };
  sekuritas: BrokerPerbandingan[];
}

export interface RealizedRow {
  kode_saham: string;
  jumlah_trade: number;
  total_lembar: number;
  total_realized: number;
  win_count: number;
  loss_count: number;
  win_rate: number | null;
  avg_holding_days: number | null;
  total_realized_korporasi: number;
  total_realized_gabungan: number;
}

export interface ValidasiPeringatan {
  kode: string;
  level: 'hard' | 'soft';
  pesan: string;
}

export interface RencanaAktif {
  id: string;
  harga_rencana: number;
  target_jual: number | null;
  stop_loss: number | null;
  lembar_rencana: number;
  lembar_terealisasi: number;
}

export interface ValidasiTransaksi {
  valid: boolean;
  lembar_tersedia: number | null;
  peringatan: ValidasiPeringatan[];
  rencana_aktif: RencanaAktif | null;
  pelajaran_lama: { tanggal: string; catatan: string }[];
  duplikat: boolean;
}

export interface TransferAllocationPreview {
  lot_id?: string;
  tanggal_beli?: string;
  lembar?: number;
  harga_net?: number;
  modal?: number;
}

export interface RincianSplitBroker {
  sekuritas_id: string;
  nama: string;
  lembar_sebelum: number;
  lembar_sesudah: number;
  pecahan: number;
  modal_sebelum: number;
  modal_sesudah: number;
}

export interface ValidasiSplit {
  valid: boolean;
  lembar_sebelum: number;
  lembar_sesudah: number;
  harga_sebelum: number | null;
  harga_sesudah: number | null;
  total_modal_sebelum: number;
  total_modal_sesudah: number;
  peringatan: ValidasiPeringatan[];
  rincian?: RincianSplitBroker[];
}

export interface ValidasiTransfer {
  valid: boolean;
  lembar_tersedia: number | null;
  peringatan: ValidasiPeringatan[];
  rincian_fifo: TransferAllocationPreview[];
  asal_setelah?: number;
  tujuan_sebelum?: number;
  tujuan_setelah?: number;
}

export interface TemuanRekonsiliasi {
  status: 'error' | 'warning';
  kode: string;
  objek: string;
  expected: unknown;
  actual: unknown;
  selisih: unknown;
  rekomendasi: string;
}

export interface RekonsiliasiResponse {
  ok: boolean;
  status: 'ok' | 'warning' | 'error';
  diperiksa_pada: string;
  jumlah_error: number;
  jumlah_warning: number;
  jumlah_temuan: number;
  temuan: TemuanRekonsiliasi[];
}

export type StatusRencana = 'aktif' | 'sebagian' | 'tercapai' | 'batal' | 'kedaluwarsa';

export interface RencanaTradingRow {
  id: string;
  sekuritas_id: string;
  kode_saham: string;
  arah: 'beli' | 'jual';
  alasan: string;
  harga_rencana: number;
  target_jual: number | null;
  stop_loss: number | null;
  lembar_rencana: number;
  lembar_terealisasi: number;
  tanggal_buat: string;
  status: StatusRencana;
  evaluasi_akhir: string | null;
  evaluasi_jsonb: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface SkorKomponen {
  bobot: number;
  nilai: number;
  poin: number;
  pembilang: number;
  penyebut: number;
}

export interface SkorDisiplinResponse {
  skor: number | null;
  level: string;
  confidence: 'low' | 'medium' | 'high';
  sample_size: number;
  komponen: Partial<
    Record<
      'kepatuhan_rencana' | 'kelengkapan_alasan' | 'ketepatan_mencatat' | 'evaluasi_rencana',
      SkorKomponen
    >
  >;
  saran: string;
  pesan: string | null;
  periode: { mulai: string; sampai: string };
}

export interface DividenRow {
  id: string;
  seq: number;
  sekuritas_id: string;
  kode_saham: string;
  tipe: 'tunai' | 'saham';
  tanggal_ex: string | null;
  tanggal_bayar: string;
  jumlah_per_lembar: number | null;
  lembar_tambahan: number | null;
  pajak_pct: number;
  total_bruto: number | null;
  total_bersih: number | null;
  catatan: string | null;
  client_request_id: string | null;
  created_at: string;
}

export interface WinRateAlasanRow {
  alasan: string;
  jumlah_trade: number;
  total_realized: number;
  win_rate: number | null;
  avg_return_pct: number | null;
}

export interface RpcMutationResponse {
  ok: boolean;
  id: string | null;
  error_code?: string;
  message?: string;
  warnings: string[];
}

export interface ExportJsonResponse {
  schema_version: string;
  exported_at: string;
  tables: Record<string, unknown>;
}

export type StatusImportBatch = 'validating' | 'importing' | 'selesai' | 'gagal' | 'dibatalkan';

export interface ImporBatchRow {
  id: string;
  user_id: string;
  nama_file: string | null;
  sumber: string | null;
  idempotency_key: string;
  jumlah_baris: number;
  sukses: number;
  gagal: number;
  status: StatusImportBatch;
  created_at: string;
}

export interface ImporErrorRow {
  baris: number | null;
  pesan: string;
}

export interface ImporTransaksiResponse {
  ok: boolean;
  error_code?: string | null;
  message?: string | null;
  batch_id: string | null;
  total: number;
  sukses: number;
  gagal: number;
  dilewati_duplikat: number;
  errors: ImporErrorRow[];
  warnings: string[];
  duplicate_batch?: boolean;
}

export interface ImporBatalkanResponse extends RpcMutationResponse {
  dihapus?: number;
}

export interface ImporArusDanaResponse {
  ok: boolean;
  error_code?: string | null;
  message?: string | null;
  batch_id: string | null;
  total: number;
  sukses: number;
  gagal: number;
  errors: ImporErrorRow[];
  warnings: string[];
  duplicate_batch?: boolean;
}

export interface WatchlistRow {
  id: string;
  user_id: string;
  kode_saham: string;
  target_beli: number | null;
  catatan: string | null;
  urutan: number;
  created_at: string;
  saham?: {
    nama: string;
    sektor: string | null;
    papan: string | null;
  } | null;
}

export interface SahamMaster {
  kode: string;
  nama: string;
  sektor: string | null;
  papan: string | null;
  is_active: boolean;
}

export interface NotifikasiRow {
  id: string;
  user_id: string;
  tipe: string;
  judul: string;
  isi: string;
  referensi_id: string | null;
  referensi_kode: string | null;
  dibaca: boolean;
  dedupe_key: string;
  created_at: string;
}

export type ReminderJenis =
  | 'mendekat_target'
  | 'mendekat_stop'
  | 'pelajaran_lama'
  | 'tidak_mencatat'
  | 'rencana_kedaluwarsa'
  | 'dividen_ex'
  | 'streak';

export interface ReminderItem {
  id: string;
  jenis: ReminderJenis;
  prioritas: number;
  judul: string;
  isi: string;
  referensi_id: string | null;
  referensi_kode: string | null;
  kode_saham: string | null;
  dibaca: boolean;
  created_at: string;
  tanggal: string;
  dedupe_key: string;
}

export interface ReminderCerdasResponse {
  ok: boolean;
  tanggal: string;
  calendar_estimated: boolean;
  maks_harian: number;
  reminders: ReminderItem[];
}

export interface PelajaranSaatJualItem {
  tanggal: string;
  catatan: string;
  sumber: 'transaksi' | 'rencana';
  referensi_id: string;
}

export interface PelajaranSaatJualResponse {
  ok: boolean;
  kode: string | null;
  pelajaran: PelajaranSaatJualItem[];
}
