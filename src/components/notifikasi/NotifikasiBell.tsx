import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Trash2, X } from 'lucide-react';
import { useAuth } from '@/app/providers';
import { ambilNotifikasi, hapusNotifikasi, tandaiNotifikasiDibaca, tandaiSemuaNotifikasiDibaca } from '@/lib/notifikasi';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { formatTanggalWaktu } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import type { NotifikasiRow } from '@/types/domain';

export function NotifikasiBell() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [errorAksi, setErrorAksi] = useState<string | null>(null);

  const notifQ = useQuery({
    queryKey: queryKeys.notifikasi(),
    enabled: Boolean(supabase && user),
    queryFn: () => ambilNotifikasi(),
  });

  const daftar = notifQ.data ?? [];
  const unread = daftar.filter((n) => !n.dibaca).length;

  function invalidasi() {
    void qc.invalidateQueries({ queryKey: queryKeys.notifikasi() });
    void qc.invalidateQueries({ queryKey: queryKeys.reminderCerdas() });
  }

  const bacaSatu = useMutation({
    mutationFn: (id: string) => tandaiNotifikasiDibaca(id, true),
    onSuccess: invalidasi,
    onError: (e: Error) => setErrorAksi(e.message),
  });

  const bacaSemua = useMutation({
    mutationFn: () => tandaiSemuaNotifikasiDibaca(),
    onSuccess: invalidasi,
    onError: (e: Error) => setErrorAksi(e.message),
  });

  const hapus = useMutation({
    mutationFn: (row: NotifikasiRow) => {
      if (!user) throw new Error('Sesi tidak valid. Silakan login ulang.');
      return hapusNotifikasi(row, user.id);
    },
    onSuccess: invalidasi,
    onError: (e: Error) => setErrorAksi(e.message),
  });

  function bukaPanel() {
    setErrorAksi(null);
    setIsOpen(true);
    void notifQ.refetch();
  }

  return (
    <>
      <button
        type="button"
        aria-label={unread > 0 ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'}
        onClick={bukaPanel}
        className="relative flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {isOpen &&
        createPortal(
          <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Daftar notifikasi">
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setIsOpen(false)}
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
          />
          <aside className="absolute right-0 top-0 flex h-full w-full max-w-sm animate-slide-up flex-col bg-card shadow-sheet sm:animate-fade-in">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div>
                <h2 className="text-base font-semibold">Notifikasi</h2>
                <p className="text-xs text-muted-foreground">
                  {unread > 0 ? `${unread} belum dibaca` : 'Semua sudah dibaca'}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {unread > 0 && (
                  <button
                    type="button"
                    onClick={() => bacaSemua.mutate()}
                    disabled={bacaSemua.isPending}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
                  >
                    <CheckCheck className="h-4 w-4" aria-hidden="true" />
                    Tandai semua
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Tutup"
                  className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {errorAksi && (
                <p className="rounded-md bg-loss/10 p-3 text-sm text-loss">{errorAksi}</p>
              )}
              {notifQ.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : notifQ.error ? (
                <ErrorState
                  message={(notifQ.error as Error).message}
                  onRetry={() => void notifQ.refetch()}
                />
              ) : daftar.length === 0 ? (
                <EmptyState
                  icon={Bell}
                  title="Belum ada notifikasi"
                  description="Pengingat dari rencana, aturan, dan portofoliomu akan muncul di sini."
                />
              ) : (
                daftar.map((item) => (
                  <article
                    key={item.id}
                    className={cn(
                      'rounded-lg border p-3 transition',
                      item.dibaca ? 'bg-card' : 'border-primary/25 bg-primary/5',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {!item.dibaca && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-primary"
                              aria-label="Belum dibaca"
                            />
                          )}
                          <p className="text-sm font-semibold">{item.judul}</p>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{item.isi}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                          <span>{formatTanggalWaktu(item.created_at)}</span>
                          {item.referensi_kode && (
                            <span className="rounded bg-muted px-1.5 py-0.5 font-semibold text-foreground">
                              {item.referensi_kode}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => hapus.mutate(item)}
                        disabled={hapus.isPending}
                        aria-label={`Hapus notifikasi ${item.judul}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    {!item.dibaca && (
                      <button
                        type="button"
                        onClick={() => bacaSatu.mutate(item.id)}
                        disabled={bacaSatu.isPending}
                        className="mt-2 text-xs font-medium text-primary hover:underline disabled:opacity-50"
                      >
                        Tandai dibaca
                      </button>
                    )}
                  </article>
                ))
              )}
            </div>
          </aside>
          </div>,
          document.body,
        )}
    </>
  );
}
