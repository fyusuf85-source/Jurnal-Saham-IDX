import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { queryKeys } from './queryClient';
import { supabase } from './supabase';
import { useAuth } from '@/app/providers';
import type { NotifikasiRow, ReminderJenis } from '@/types/domain';

export const TIPE_REMINDER: readonly ReminderJenis[] = [
  'mendekat_target',
  'mendekat_stop',
  'pelajaran_lama',
  'tidak_mencatat',
  'rencana_kedaluwarsa',
  'dividen_ex',
  'streak',
];

export function isTipeReminder(tipe: string): tipe is ReminderJenis {
  return (TIPE_REMINDER as readonly string[]).includes(tipe);
}

/** Tanggal kalender Asia/Jakarta (yyyy-mm-dd) untuk sebuah timestamp. */
export function tanggalJakarta(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const ambil = (tipe: string) => parts.find((p) => p.type === tipe)?.value ?? '';
  return `${ambil('year')}-${ambil('month')}-${ambil('day')}`;
}

export async function ambilNotifikasi(limit = 50): Promise<NotifikasiRow[]> {
  if (!supabase) throw new Error('Supabase belum siap.');
  const { data, error } = await supabase
    .from('notifikasi')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as NotifikasiRow[];
}

export async function tandaiNotifikasiDibaca(id: string, dibaca = true): Promise<void> {
  if (!supabase) throw new Error('Supabase belum siap.');
  const { error } = await supabase.from('notifikasi').update({ dibaca }).eq('id', id);
  if (error) throw error;
}

export async function tandaiSemuaNotifikasiDibaca(): Promise<void> {
  if (!supabase) throw new Error('Supabase belum siap.');
  const { error } = await supabase.from('notifikasi').update({ dibaca: true }).eq('dibaca', false);
  if (error) throw error;
}

export async function dismissReminder(
  userId: string,
  input: { jenis: string; kode_saham: string | null; tanggal: string },
): Promise<void> {
  if (!supabase) throw new Error('Supabase belum siap.');
  const { error } = await supabase.from('reminder_dismissed').insert({
    user_id: userId,
    jenis: input.jenis,
    kode_saham: input.kode_saham,
    tanggal: input.tanggal,
  });
  if (error && error.code !== '23505') throw error;
}

export async function hapusNotifikasi(row: NotifikasiRow, userId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase belum siap.');
  const { error } = await supabase.from('notifikasi').delete().eq('id', row.id);
  if (error) throw error;

  // Menghapus notifikasi reminder hari ini tanpa menandai dismissed akan
  // membuatnya dibuat ulang saat rpc_reminder_cerdas dipanggil lagi.
  if (isTipeReminder(row.tipe)) {
    await dismissReminder(userId, {
      jenis: row.tipe,
      kode_saham: row.referensi_kode,
      tanggal: tanggalJakarta(row.created_at),
    }).catch(() => undefined);
  }
}

/**
 * Query global reminder cerdas. Dipanggil di AppShell agar notifikasi
 * dibuat sekali per sesi dan dipakai bersama oleh Dashboard.
 */
export function useReminderCerdas() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useQuery({
    queryKey: queryKeys.reminderCerdas(),
    enabled: Boolean(supabase && user),
    queryFn: async () => {
      const hasil = await api.reminderCerdas();
      void qc.invalidateQueries({ queryKey: queryKeys.notifikasi() });
      return hasil;
    },
  });
}
