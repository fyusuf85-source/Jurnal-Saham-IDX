import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bell, X } from 'lucide-react';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { dismissReminder, useReminderCerdas } from '@/lib/notifikasi';
import { useAuth } from '@/app/providers';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import {
  formatAngka,
  formatPersen,
  formatRupiah,
  formatTanggal,
  formatTanggalInput,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ReminderItem } from '@/types/domain';

export function DashboardPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [errorReminder, setErrorReminder] = useState<string | null>(null);

  const dashboardQ = useQuery({
    queryKey: queryKeys.dashboard(),
    enabled: Boolean(user),
    queryFn: () => api.dashboard(),
  });

  const portofolioQ = useQuery({
    queryKey: queryKeys.portofolio(),
    enabled: Boolean(user),
    queryFn: () => api.portofolio(),
  });

  const reminderQ = useReminderCerdas();

  const tutupReminder = useMutation({
    mutationFn: (item: ReminderItem) => {
      if (!user) throw new Error('Sesi tidak valid. Silakan login ulang.');
      return dismissReminder(user.id, {
        jenis: item.jenis,
        kode_saham: item.kode_saham,
        tanggal: item.tanggal || reminderQ.data?.tanggal || formatTanggalInput(new Date()),
      });
    },
    onSuccess: () => {
      setErrorReminder(null);
      void qc.invalidateQueries({ queryKey: queryKeys.reminderCerdas() });
      void qc.invalidateQueries({ queryKey: queryKeys.notifikasi() });
    },
    onError: (e: Error) => setErrorReminder(e.message),
  });

  const { data, isLoading, error, refetch } = dashboardQ;
  const posisi = [...(portofolioQ.data?.posisi ?? [])].sort(
    (a, b) => b.unrealized_pl_pct - a.unrealized_pl_pct,
  );
  const posisiTeratas = posisi[0] ?? null;
  const posisiTerbawah = posisi.length > 1 ? posisi[posisi.length - 1] : null;
  const reminders = (reminderQ.data?.reminders ?? []).slice(0, 3);
  const warningHarga = data
    ? Boolean(data.warning) || data.sumber_harga === 'fallback' || data.posisi_fallback > 0
    : false;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Ringkasan portofolio, kas, dan performa.</p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        </div>
      ) : error ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : data ? (
        <div className="space-y-6">
          <div className="rounded-lg border bg-card p-6 shadow-card">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Total Aset
            </p>
            <p className="angka mt-1 text-3xl font-bold tracking-tight">
              {formatRupiah(data.total_aset)}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <div>
                Porto:{' '}
                <span className="angka font-medium text-foreground">
                  {formatRupiah(data.nilai_porto)}
                </span>
              </div>
              <div>
                Kas:{' '}
                <span className="angka font-medium text-foreground">
                  {formatRupiah(data.nilai_kas)}
                </span>
              </div>
              <div>
                Modal Disetor:{' '}
                <span className="angka font-medium text-foreground">
                  {formatRupiah(data.modal_disetor)}
                </span>
              </div>
              <div>
                P/L Hari Ini:{' '}
                <span
                  className={cn(
                    'angka font-medium',
                    data.perubahan_hari_ini >= 0 ? 'text-profit' : 'text-loss',
                  )}
                >
                  {formatRupiah(data.perubahan_hari_ini, { signed: true })} (
                  {formatPersen(data.perubahan_hari_ini_pct, { signed: true })})
                </span>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border bg-card p-4 shadow-card">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Unrealized P/L
              </p>
              <p
                className={cn(
                  'angka mt-1 text-xl font-semibold',
                  data.unrealized_pl >= 0 ? 'text-profit' : 'text-loss',
                )}
              >
                {formatRupiah(data.unrealized_pl, { signed: true })}
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-card">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Realized Bulan Ini
              </p>
              <p
                className={cn(
                  'angka mt-1 text-xl font-semibold',
                  data.realized_pl_bulan_ini >= 0 ? 'text-profit' : 'text-loss',
                )}
              >
                {formatRupiah(data.realized_pl_bulan_ini, { signed: true })}
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-card">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Dividen YTD
              </p>
              <p className="angka mt-1 text-xl font-semibold text-profit">
                {formatRupiah(data.dividen_ytd)}
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-card">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Skor Disiplin
              </p>
              <p className="angka mt-1 text-xl font-semibold">
                {data.skor_disiplin === null ? 'Skor awal' : formatAngka(data.skor_disiplin, 0)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {data.skor_level ?? 'Belum ada data'} · sampel {data.skor_sample_size}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <PosisiHighlightCard
              judul="Posisi Teratas"
              posisi={posisiTeratas}
              kosongText={
                portofolioQ.isLoading
                  ? 'Memuat posisi...'
                  : portofolioQ.error
                    ? 'Posisi belum bisa dimuat.'
                    : 'Belum ada posisi aktif.'
              }
            />
            <PosisiHighlightCard
              judul="Posisi Terbawah"
              posisi={posisiTerbawah}
              kosongText={
                portofolioQ.isLoading
                  ? 'Memuat posisi...'
                  : portofolioQ.error
                    ? 'Posisi belum bisa dimuat.'
                    : 'Belum ada posisi pembanding.'
              }
            />
          </div>

          <section className="rounded-lg border bg-card p-5 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Reminder</h2>
                <p className="text-xs text-muted-foreground">
                  Maksimal 3 pengingat per hari, berdasarkan data jurnalmu sendiri.
                </p>
              </div>
              {reminderQ.data?.tanggal && (
                <span className="text-xs text-muted-foreground">
                  {formatTanggal(reminderQ.data.tanggal)}
                </span>
              )}
            </div>

            {reminderQ.data?.calendar_estimated && (
              <div className="mt-3 flex items-start gap-2 rounded-md bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  Kalender bursa resmi belum terverifikasi untuk hari ini atau periode
                  berjalan; perhitungan hari memakai perkiraan Senin–Jumat.
                </p>
              </div>
            )}

            {errorReminder && (
              <p className="mt-3 rounded-md bg-loss/10 p-3 text-sm text-loss">{errorReminder}</p>
            )}

            {reminderQ.isLoading ? (
              <div className="mt-4 space-y-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : reminderQ.error ? (
              <div className="mt-4 rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                <p>Reminder belum bisa dimuat: {(reminderQ.error as Error).message}</p>
                <button
                  type="button"
                  onClick={() => void reminderQ.refetch()}
                  className="mt-2 text-sm font-medium text-primary hover:underline"
                >
                  Coba lagi
                </button>
              </div>
            ) : reminders.length === 0 ? (
              <div className="mt-4 flex items-center gap-3 rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Tidak ada reminder untuk hari ini.</span>
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                {reminders.map((item) => (
                  <div
                    key={item.id}
                    className={cn(
                      'flex items-start gap-3 rounded-md border p-3',
                      item.dibaca ? 'bg-card' : 'bg-primary/5',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {!item.dibaca && (
                          <span
                            className="h-2 w-2 shrink-0 rounded-full bg-primary"
                            aria-label="Belum dibaca"
                          />
                        )}
                        <p className="text-sm font-semibold">{item.judul}</p>
                        {item.referensi_kode && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">
                            {item.referensi_kode}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">{item.isi}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => tutupReminder.mutate(item)}
                      disabled={tutupReminder.isPending}
                      aria-label={`Tutup reminder ${item.judul}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {warningHarga && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-medium">Harga terakhir belum lengkap</p>
                <p className="mt-0.5 text-xs">
                  {data.warning ??
                    'Harga terakhir belum tersedia; nilai memakai harga terakhir/cost.'}
                </p>
                {data.posisi_fallback > 0 && (
                  <p className="mt-1 text-xs">
                    {data.posisi_fallback} posisi memakai harga fallback (
                    {formatPersen(data.proporsi_fallback_pct, { decimals: 1 })} dari portofolio).
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function PosisiHighlightCard({
  judul,
  posisi,
  kosongText,
}: {
  judul: string;
  posisi: {
    kode_saham: string;
    broker_nama: string;
    unrealized_pl: number;
    unrealized_pl_pct: number;
  } | null;
  kosongText: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-card">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{judul}</p>
      {posisi ? (
        <div className="mt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold tracking-tight">{posisi.kode_saham}</span>
            <span className="text-xs text-muted-foreground">{posisi.broker_nama}</span>
          </div>
          <p
            className={cn(
              'angka mt-1 text-lg font-semibold',
              posisi.unrealized_pl >= 0 ? 'text-profit' : 'text-loss',
            )}
          >
            {formatRupiah(posisi.unrealized_pl, { signed: true })}{' '}
            <span className="text-sm">
              ({formatPersen(posisi.unrealized_pl_pct, { signed: true })})
            </span>
          </p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{kosongText}</p>
      )}
    </div>
  );
}
