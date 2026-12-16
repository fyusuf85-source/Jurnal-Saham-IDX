import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { useAuth } from '@/app/providers';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { formatRupiah } from '@/lib/format';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import type { SahamMaster, WatchlistRow } from '@/types/domain';

export function WatchlistPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<WatchlistRow | 'baru' | null>(null);
  const [errorHapus, setErrorHapus] = useState<string | null>(null);

  const watchlistQ = useQuery({
    queryKey: queryKeys.watchlist(),
    enabled: Boolean(supabase && user),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('watchlist')
        .select('*, saham(nama, sektor, papan)')
        .order('urutan', { ascending: true })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as WatchlistRow[];
    },
  });

  const sahamQ = useQuery({
    queryKey: queryKeys.saham(),
    enabled: Boolean(supabase && user),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('saham')
        .select('kode, nama, sektor, papan, is_active')
        .order('kode');
      if (error) throw error;
      return (data ?? []) as SahamMaster[];
    },
  });

  const hapus = useMutation({
    mutationFn: async (row: WatchlistRow) => {
      if (!supabase || !user) throw new Error('Supabase belum siap.');
      const { error } = await supabase
        .from('watchlist')
        .delete()
        .eq('id', row.id)
        .eq('user_id', user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setErrorHapus(null);
      void qc.invalidateQueries({ queryKey: queryKeys.watchlist() });
    },
    onError: (e: Error) => setErrorHapus(e.message),
  });

  const daftarSaham = sahamQ.data ?? [];
  const sahamByKode = new Map(daftarSaham.map((s) => [s.kode, s]));
  const daftar = watchlistQ.data ?? [];
  const nextUrutan = daftar.reduce((maks, item) => Math.max(maks, item.urutan), 0) + 1;

  function buatRencana(item: WatchlistRow) {
    const params = new URLSearchParams({ kode: item.kode_saham });
    if (item.target_beli !== null && item.target_beli !== undefined) {
      params.set('target', String(item.target_beli));
    }
    navigate(`/rencana?${params.toString()}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Watchlist</h1>
          <p className="text-sm text-muted-foreground">
            Daftar saham pantau, target beli, dan catatan pribadi. Belum ada alert harga realtime.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing('baru')}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg transition hover:bg-primary/90 active:scale-95"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
          <span className="hidden sm:inline">Tambah Saham</span>
        </button>
      </div>

      {errorHapus && (
        <p className="rounded-md bg-loss/10 p-3 text-sm text-loss">{errorHapus}</p>
      )}

      {watchlistQ.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : watchlistQ.error ? (
        <ErrorState
          message={(watchlistQ.error as Error).message}
          onRetry={() => void watchlistQ.refetch()}
        />
      ) : daftar.length === 0 ? (
        <EmptyState
          icon={Star}
          title="Watchlist masih kosong"
          description="Simpan saham yang ingin kamu pantau beserta target beli dan catatan, lalu buat rencana saat waktunya tiba."
          action={
            <button
              type="button"
              onClick={() => setEditing('baru')}
              className="text-sm font-medium text-primary"
            >
              Tambah saham pertama
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {daftar.map((item) => {
            const info = sahamByKode.get(item.kode_saham);
            const nama = item.saham?.nama ?? info?.nama;
            const sektor = item.saham?.sektor ?? info?.sektor;
            return (
              <article key={item.id} className="rounded-lg border bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold tracking-tight">{item.kode_saham}</span>
                      <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        #{item.urutan}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {nama ?? 'Saham'}
                      {sektor ? ` · ${sektor}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditing(item)}
                      aria-label={`Ubah watchlist ${item.kode_saham}`}
                      className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Hapus ${item.kode_saham} dari watchlist?`)) {
                          hapus.mutate(item);
                        }
                      }}
                      disabled={hapus.isPending}
                      aria-label={`Hapus watchlist ${item.kode_saham}`}
                      className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Target Beli
                    </p>
                    <p className="angka mt-0.5 text-sm font-semibold">
                      {item.target_beli !== null && item.target_beli !== undefined
                        ? formatRupiah(item.target_beli)
                        : '—'}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <button
                      type="button"
                      onClick={() => buatRencana(item)}
                      className="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-xs font-semibold transition hover:bg-muted"
                    >
                      <ClipboardList className="h-4 w-4" aria-hidden="true" />
                      Buat rencana
                    </button>
                  </div>
                </div>

                {item.catatan && (
                  <p className="mt-3 rounded-md border bg-muted/20 p-3 text-sm">
                    {item.catatan}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {editing && (
        <WatchlistForm
          existing={editing === 'baru' ? undefined : editing}
          daftarSaham={daftarSaham}
          defaultUrutan={nextUrutan}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function WatchlistForm({
  existing,
  daftarSaham,
  defaultUrutan,
  onClose,
}: {
  existing?: WatchlistRow;
  daftarSaham: SahamMaster[];
  defaultUrutan: number;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [kode, setKode] = useState(existing?.kode_saham ?? '');
  const [target, setTarget] = useState(
    existing?.target_beli !== null && existing?.target_beli !== undefined
      ? String(existing.target_beli)
      : '',
  );
  const [catatan, setCatatan] = useState(existing?.catatan ?? '');
  const [urutan, setUrutan] = useState(String(existing?.urutan ?? defaultUrutan));
  const [error, setError] = useState<string | null>(null);

  const simpan = useMutation({
    mutationFn: async () => {
      if (!supabase || !user) throw new Error('Supabase belum siap.');
      const kodeBersih = kode.trim().toUpperCase();
      const payload = {
        target_beli: target.trim() === '' ? null : Number(target),
        catatan: catatan.trim() || null,
        urutan: Number(urutan),
      };
      if (existing) {
        const { error: err } = await supabase
          .from('watchlist')
          .update(payload)
          .eq('id', existing.id)
          .eq('user_id', user.id);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('watchlist').insert({
          user_id: user.id,
          kode_saham: kodeBersih,
          ...payload,
        });
        if (err) {
          if (err.code === '23505') {
            throw new Error('Saham ini sudah ada di watchlist.');
          }
          if (err.code === '23503') {
            throw new Error('Kode saham tidak ditemukan di master saham.');
          }
          throw err;
        }
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.watchlist() });
      onClose();
    },
    onError: (e: Error) => setError(e.message),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const kodeBersih = kode.trim().toUpperCase();
    if (!existing && !kodeBersih) {
      setError('Kode saham wajib diisi.');
      return;
    }
    if (target.trim() !== '') {
      const targetNum = Number(target);
      if (!Number.isFinite(targetNum) || targetNum <= 0) {
        setError('Target beli harus lebih dari 0.');
        return;
      }
    }
    const urutanNum = Number(urutan);
    if (!Number.isInteger(urutanNum) || urutanNum < 0) {
      setError('Urutan harus bilangan bulat 0 atau lebih.');
      return;
    }

    simpan.mutate();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg animate-slide-up overflow-y-auto rounded-t-xl bg-card p-6 shadow-sheet sm:rounded-xl sm:animate-fade-in">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">
              {existing ? 'Ubah Watchlist' : 'Tambah Saham ke Watchlist'}
            </h2>
            <p className="text-xs text-muted-foreground">
              Catat target beli dan alasan pantau sebelum membuat rencana.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-full p-2 hover:bg-muted"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {error && <p className="mb-4 rounded-md bg-loss/10 p-3 text-sm text-loss">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Kode Saham
              </span>
              <input
                type="text"
                required
                placeholder="BBRI"
                maxLength={4}
                list="daftar-saham-master"
                disabled={Boolean(existing)}
                value={kode}
                onChange={(e) => setKode(e.target.value.toUpperCase())}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-bold tracking-widest outline-none focus:ring-1 focus:ring-ring disabled:bg-muted disabled:opacity-70"
              />
              <datalist id="daftar-saham-master">
                {daftarSaham
                  .filter((s) => s.is_active !== false)
                  .map((s) => (
                    <option key={s.kode} value={s.kode}>
                      {s.nama}
                    </option>
                  ))}
              </datalist>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Urutan
              </span>
              <input
                type="number"
                min="0"
                step="1"
                value={urutan}
                onChange={(e) => setUrutan(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
              <span className="mt-1 block text-[11px] text-muted-foreground">
                Angka kecil tampil lebih atas.
              </span>
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Target Beli (Rp, opsional)
            </span>
            <input
              type="number"
              min="0"
              step="0.0001"
              placeholder="8500"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
            />
            <span className="mt-1 block text-[11px] text-muted-foreground">
              Dipakai sebagai prefill harga saat kamu menekan “Buat rencana”.
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Catatan
            </span>
            <textarea
              rows={3}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Mis. tunggu koreksi ke support dan volume konfirmasi."
              className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
          </label>

          <button
            type="submit"
            disabled={simpan.isPending}
            className="inline-flex h-12 w-full items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground shadow-lg transition hover:bg-primary/90 disabled:opacity-60"
          >
            {simpan.isPending ? 'Menyimpan...' : existing ? 'SIMPAN PERUBAHAN' : 'TAMBAH KE WATCHLIST'}
          </button>
        </form>
      </div>
    </div>
  );
}
