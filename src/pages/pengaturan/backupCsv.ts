import type { SupabaseClient } from '@supabase/supabase-js';
import { buatCsv, sanitasiNamaFile, unduhBlob } from '@/lib/csv';

export type KelompokTabelCsv = 'Sumber' | 'Turunan' | 'Master';

export interface TabelBackupCsv {
  key: string;
  label: string;
  kelompok: KelompokTabelCsv;
  orderBy: string[];
}

/** Daftar tabel yang bisa diunduh CSV-nya dari Pengaturan → Backup. */
export const DAFTAR_TABEL_CSV: TabelBackupCsv[] = [
  { key: 'transaksi', label: 'Transaksi', kelompok: 'Sumber', orderBy: ['seq'] },
  { key: 'arus_dana', label: 'Arus Dana', kelompok: 'Sumber', orderBy: ['created_at', 'id'] },
  { key: 'sekuritas', label: 'Sekuritas / Broker', kelompok: 'Sumber', orderBy: ['created_at', 'id'] },
  { key: 'rencana_trading', label: 'Rencana Trading', kelompok: 'Sumber', orderBy: ['created_at', 'id'] },
  { key: 'dividen', label: 'Dividen', kelompok: 'Sumber', orderBy: ['seq'] },
  { key: 'aksi_korporasi', label: 'Aksi Korporasi', kelompok: 'Sumber', orderBy: ['seq'] },
  {
    key: 'aksi_korporasi_kompensasi',
    label: 'Kompensasi Pecahan',
    kelompok: 'Sumber',
    orderBy: ['created_at', 'id'],
  },
  { key: 'transfer_saham', label: 'Transfer Saham', kelompok: 'Sumber', orderBy: ['seq'] },
  { key: 'watchlist', label: 'Watchlist', kelompok: 'Sumber', orderBy: ['urutan', 'kode_saham'] },
  { key: 'harga_manual', label: 'Harga Manual', kelompok: 'Sumber', orderBy: ['kode_saham', 'tanggal'] },
  { key: 'notifikasi', label: 'Notifikasi', kelompok: 'Sumber', orderBy: ['created_at', 'id'] },
  {
    key: 'reminder_dismissed',
    label: 'Reminder Dismissed',
    kelompok: 'Sumber',
    orderBy: ['tanggal', 'id'],
  },
  { key: 'import_batches', label: 'Import Batches', kelompok: 'Sumber', orderBy: ['created_at', 'id'] },
  { key: 'log_perubahan', label: 'Log Perubahan', kelompok: 'Sumber', orderBy: ['created_at', 'id'] },
  { key: 'profiles', label: 'Profil', kelompok: 'Sumber', orderBy: ['user_id'] },
  { key: 'posisi_lots', label: 'Posisi Lots', kelompok: 'Turunan', orderBy: ['id'] },
  { key: 'jual_lot_allocations', label: 'Alokasi Jual', kelompok: 'Turunan', orderBy: ['id'] },
  {
    key: 'transfer_lot_allocations',
    label: 'Alokasi Transfer',
    kelompok: 'Turunan',
    orderBy: ['id'],
  },
  { key: 'realized_korporasi', label: 'Realized Korporasi', kelompok: 'Turunan', orderBy: ['id'] },
  {
    key: 'posisi_saham',
    label: 'Posisi Saham',
    kelompok: 'Turunan',
    orderBy: ['kode_saham', 'sekuritas_id'],
  },
  {
    key: 'snapshot_portofolio',
    label: 'Snapshot Portofolio',
    kelompok: 'Turunan',
    orderBy: ['tanggal', 'sekuritas_id'],
  },
  { key: 'saham', label: 'Master Saham', kelompok: 'Master', orderBy: ['kode'] },
  { key: 'harga_harian', label: 'Harga Harian', kelompok: 'Master', orderBy: ['kode_saham', 'tanggal'] },
  { key: 'benchmark_ihsg', label: 'Benchmark IHSG', kelompok: 'Master', orderBy: ['tanggal'] },
  { key: 'hari_bursa', label: 'Kalender Bursa', kelompok: 'Master', orderBy: ['tanggal'] },
];

const PAGE_SIZE = 1000;

function nilaiSel(value: unknown): unknown {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

function kumpulkanKolom(rows: Record<string, unknown>[]): string[] {
  const kolom: string[] = [];
  const terlihat = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!terlihat.has(key)) {
        terlihat.add(key);
        kolom.push(key);
      }
    }
  }
  return kolom;
}

export interface HasilUnduhCsv {
  baris: number;
  namaFile: string;
}

/**
 * Mengunduh satu tabel sebagai CSV. RLS membatasi baris milik user yang login;
 * data dibaca bertahap (1000 baris per halaman) agar tidak terpotong.
 */
export async function unduhCsvTabel(
  client: SupabaseClient,
  tabel: TabelBackupCsv,
): Promise<HasilUnduhCsv> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = client.from(tabel.key).select('*');
    for (const kolom of tabel.orderBy) {
      query = query.order(kolom, { ascending: true });
    }
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < PAGE_SIZE) break;
  }

  if (rows.length === 0) {
    return { baris: 0, namaFile: '' };
  }

  const headers = kumpulkanKolom(rows);
  const csv = buatCsv(
    headers,
    rows.map((row) => headers.map((h) => nilaiSel(row[h]))),
  );
  const tanggal = new Date().toISOString().slice(0, 10);
  const namaFile = sanitasiNamaFile(`jurnal-saham-${tabel.key}-${tanggal}.csv`);
  unduhBlob(namaFile, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  return { baris: rows.length, namaFile };
}
