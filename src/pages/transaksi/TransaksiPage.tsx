import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, ClipboardList, Filter, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/app/providers';
import {
  formatAngka,
  formatLot,
  formatPersen,
  formatRupiah,
  formatTanggal,
  formatTanggalInput,
} from '@/lib/format';
import { rasioRR } from '@/lib/rencana';
import { validasiTransaksiForm } from '@/lib/validasi';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { cn } from '@/lib/utils';
import type { SimpanTransaksiInput } from '@/lib/api';
import type { RencanaTradingRow, Sekuritas } from '@/types/domain';

const ALASAN_OPTIONS = [
  { value: 'teknikal', label: 'Teknikal' },
  { value: 'fundamental', label: 'Fundamental' },
  { value: 'ambil_untung', label: 'Ambil untung' },
  { value: 'cut_loss', label: 'Cut loss' },
  { value: 'fomo', label: 'FOMO' },
  { value: 'rebalancing', label: 'Rebalancing' },
  { value: 'lainnya', label: 'Lainnya' },
];

export function TransaksiPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const bukaDariQuery = searchParams.get('baru') === '1';
  const [isFormOpen, setIsFormOpen] = useState(bukaDariQuery);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!bukaDariQuery) return;
    setIsFormOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('baru');
    setSearchParams(next, { replace: true });
  }, [bukaDariQuery, searchParams, setSearchParams]);

  const transaksiQ = useQuery({
    queryKey: queryKeys.transaksi({ search }),
    enabled: Boolean(supabase && user),
    queryFn: async () => {
      let q = supabase!
        .from('transaksi')
        .select('*, sekuritas(nama)')
        .order('tanggal', { ascending: false })
        .order('seq', { ascending: false })
        .limit(100);

      if (search) {
        q = q.ilike('kode_saham', `%${search}%`);
      }

      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

  const deleteTrx = useMutation({
    mutationFn: (id: string) => api.hapusTransaksi(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['transaksi'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['portofolio'] });
      void qc.invalidateQueries({ queryKey: queryKeys.reminderCerdas() });
      void qc.invalidateQueries({ queryKey: queryKeys.notifikasi() });
    },
    onError: (e: Error) => alert(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transaksi</h1>
          <p className="text-sm text-muted-foreground">Riwayat beli dan jual saham.</p>
        </div>
        <button
          onClick={() => setIsFormOpen(true)}
          className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 shadow-lg active:scale-95 transition"
        >
          <Plus className="h-5 w-5" />
          <span className="hidden sm:inline">Catat Transaksi</span>
        </button>
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Cari kode saham..."
            value={search}
            onChange={(e) => setSearch(e.target.value.toUpperCase())}
            className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-ring"
          />
        </div>
        <button className="inline-flex h-10 w-10 items-center justify-center rounded-md border bg-card text-muted-foreground hover:bg-muted">
          <Filter className="h-4 w-4" />
        </button>
      </div>

      {transaksiQ.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : transaksiQ.error ? (
        <ErrorState message={(transaksiQ.error as Error).message} onRetry={() => void transaksiQ.refetch()} />
      ) : (transaksiQ.data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Tidak ada transaksi"
          description={search ? `Pencarian "${search}" tidak ditemukan.` : 'Mulai catat transaksi pertama Anda.'}
          action={!search && <button onClick={() => setIsFormOpen(true)} className="text-sm font-medium text-primary">Tambah Transaksi</button>}
        />
      ) : (
        <div className="space-y-3">
          {transaksiQ.data!.map((trx) => (
            <div key={trx.id} className="group relative rounded-lg border bg-card p-4 shadow-sm transition hover:shadow-md">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      "rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                      trx.tipe === 'beli' ? "bg-profit/10 text-profit" : "bg-loss/10 text-loss"
                    )}>
                      {trx.tipe}
                    </span>
                    <span className="font-bold tracking-tight">{trx.kode_saham}</span>
                    <span className="text-xs text-muted-foreground">• {trx.sekuritas?.nama ?? 'Broker'}</span>
                    {trx.is_aturan && (
                      <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                        Aturan
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-sm">
                    <span className="angka font-medium">{formatLot(trx.lembar)}</span>
                    <span className="text-muted-foreground">@</span>
                    <span className="angka font-medium">{formatRupiah(trx.harga)}</span>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">{formatTanggal(trx.tanggal)}</p>
                  <p className="angka mt-1 font-semibold">{formatRupiah(trx.lembar * trx.harga)}</p>
                </div>
              </div>
              <button
                onClick={() => {
                  if (confirm('Hapus transaksi ini? Replay akan dijalankan otomatis.')) {
                    deleteTrx.mutate(trx.id);
                  }
                }}
                disabled={deleteTrx.isPending}
                className="absolute -right-2 -top-2 hidden h-8 w-8 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90 group-hover:flex"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {isFormOpen && (
        <TransaksiForm onClose={() => setIsFormOpen(false)} />
      )}
    </div>
  );
}

function TransaksiForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const clientRequestId = useRef(crypto.randomUUID());
  const [form, setForm] = useState<Partial<SimpanTransaksiInput>>({
    p_tanggal: formatTanggalInput(new Date()),
    p_tipe: 'beli',
    p_kode: '',
    p_lembar: 0,
    p_harga: 0,
    p_sumber_beli: 'pasar',
  });
  const [feeInput, setFeeInput] = useState('');
  const [alasanKategori, setAlasanKategori] = useState('');
  const [alasanDetail, setAlasanDetail] = useState('');
  const [catatan, setCatatan] = useState('');
  const [isAturan, setIsAturan] = useState(false);
  const [rencanaId, setRencanaId] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const brokersQ = useQuery({
    queryKey: queryKeys.sekuritas(),
    queryFn: async () => {
      const { data, error } = await supabase!.from('sekuritas').select('*').order('nama');
      if (error) throw error;
      return data as Sekuritas[];
    },
  });

  const rencanaQ = useQuery({
    queryKey: ['rencana', 'aktif'],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('rencana_trading')
        .select('*')
        .in('status', ['aktif', 'sebagian'])
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as RencanaTradingRow[];
    },
  });

  const kodeSaham = (form.p_kode ?? '').trim().toUpperCase();
  const pelajaranQ = useQuery({
    queryKey: queryKeys.pelajaranSaatJual(kodeSaham, form.p_sekuritas_id ?? null),
    enabled: form.p_tipe === 'jual' && kodeSaham.length >= 2,
    queryFn: () => api.pelajaranSaatJual(kodeSaham, form.p_sekuritas_id ?? null),
  });

  const save = useMutation({
    mutationFn: (data: SimpanTransaksiInput) => api.simpanTransaksi(data),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['transaksi'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['portofolio'] });
      void qc.invalidateQueries({ queryKey: ['rencana'] });
      void qc.invalidateQueries({ queryKey: ['skor-disiplin'] });
      void qc.invalidateQueries({ queryKey: ['win-rate-alasan'] });
      void qc.invalidateQueries({ queryKey: ['pelajaran-saat-jual'] });
      void qc.invalidateQueries({ queryKey: queryKeys.reminderCerdas() });
      void qc.invalidateQueries({ queryKey: queryKeys.notifikasi() });
      onClose();
    },
    onError: (e: Error) => setErr(e.message),
  });

  const brokerById = new Map((brokersQ.data ?? []).map((b) => [b.id, b.nama]));
  const brokerTerpilih = brokersQ.data?.find((b) => b.id === form.p_sekuritas_id);
  const rencanaTerpilih = rencanaQ.data?.find((r) => r.id === rencanaId);

  const kandidatRencana = (rencanaQ.data ?? []).filter((r) => {
    if (r.arah !== form.p_tipe) return false;
    if (!form.p_kode) return true;
    return r.kode_saham === form.p_kode.trim().toUpperCase();
  });

  const feeDefault =
    brokerTerpilih !== undefined
      ? Number(form.p_tipe === 'beli' ? brokerTerpilih.fee_beli : brokerTerpilih.fee_jual)
      : 0;
  const feePersen = feeInput === '' ? feeDefault * 100 : Number(feeInput);
  const feeRate = Number.isFinite(feePersen) ? Math.max(0, feePersen) / 100 : 0;

  const bruto = (form.p_lembar ?? 0) * (form.p_harga ?? 0);
  const feeNominal = bruto * feeRate;
  const totalAkhir = form.p_tipe === 'beli' ? bruto + feeNominal : bruto - feeNominal;

  const rrRencana = rasioRR(
    rencanaTerpilih?.harga_rencana,
    rencanaTerpilih?.target_jual,
    rencanaTerpilih?.stop_loss,
  );
  const dalamRentang =
    rencanaTerpilih?.target_jual !== null &&
    rencanaTerpilih?.target_jual !== undefined &&
    rencanaTerpilih.stop_loss !== null &&
    rencanaTerpilih.stop_loss !== undefined &&
    (form.p_harga ?? 0) >= rencanaTerpilih.stop_loss &&
    (form.p_harga ?? 0) <= rencanaTerpilih.target_jual;

  function gantiTipe(tipe: 'beli' | 'jual') {
    setForm((s) => ({ ...s, p_tipe: tipe, p_sumber_beli: 'pasar' }));
    setRencanaId('');
  }

  function pilihRencana(id: string) {
    setRencanaId(id);
    const rencana = rencanaQ.data?.find((r) => r.id === id);
    if (rencana) {
      setForm((s) => ({
        ...s,
        p_tipe: rencana.arah,
        p_kode: rencana.kode_saham,
        p_sekuritas_id: rencana.sekuritas_id,
      }));
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErr(null);

    const pesan = validasiTransaksiForm({
      kode: form.p_kode ?? '',
      sekuritasId: form.p_sekuritas_id ?? '',
      lembar: form.p_lembar ?? 0,
      harga: form.p_harga ?? 0,
      feePersen,
      isAturan,
      catatan,
      tipe: form.p_tipe ?? 'beli',
      rencana: rencanaTerpilih
        ? {
            kodeSaham: rencanaTerpilih.kode_saham,
            sekuritasId: rencanaTerpilih.sekuritas_id,
            arah: rencanaTerpilih.arah,
          }
        : null,
    });
    if (pesan) {
      setErr(pesan);
      return;
    }

    save.mutate({
      ...form,
      p_kode: (form.p_kode ?? '').trim().toUpperCase(),
      p_fee_pct: feeInput === '' ? null : feeRate,
      p_alasan_kategori: alasanKategori || null,
      p_alasan_detail: alasanDetail.trim() || null,
      p_catatan: catatan.trim() || null,
      p_rencana_id: rencanaTerpilih?.id ?? null,
      p_client_request_id: clientRequestId.current,
      p_is_aturan: isAturan,
    } as SimpanTransaksiInput);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg animate-slide-up overflow-y-auto rounded-t-xl bg-card p-6 shadow-sheet sm:rounded-xl sm:animate-fade-in">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Catat Transaksi</h2>
          <button onClick={onClose} className="rounded-full p-2 hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        {err && <p className="mb-4 rounded-md bg-loss/10 p-3 text-sm text-loss">{err}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-md bg-muted p-1">
            <button
              type="button"
              onClick={() => gantiTipe('beli')}
              className={cn(
                'h-9 rounded-sm text-sm font-semibold transition',
                form.p_tipe === 'beli'
                  ? 'bg-card text-profit shadow-sm'
                  : 'text-muted-foreground',
              )}
            >
              BELI
            </button>
            <button
              type="button"
              onClick={() => gantiTipe('jual')}
              className={cn(
                'h-9 rounded-sm text-sm font-semibold transition',
                form.p_tipe === 'jual'
                  ? 'bg-card text-loss shadow-sm'
                  : 'text-muted-foreground',
              )}
            >
              JUAL
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Tanggal
              </span>
              <input
                type="date"
                required
                value={form.p_tanggal}
                onChange={(e) => setForm((s) => ({ ...s, p_tanggal: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Kode Saham
              </span>
              <input
                type="text"
                required
                placeholder="BBRI"
                maxLength={4}
                value={form.p_kode}
                onChange={(e) =>
                  setForm((s) => ({ ...s, p_kode: e.target.value.toUpperCase() }))
                }
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-bold tracking-widest outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Broker / Sekuritas
            </span>
            <select
              required
              value={form.p_sekuritas_id ?? ''}
              onChange={(e) => setForm((s) => ({ ...s, p_sekuritas_id: e.target.value }))}
              className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">Pilih Broker</option>
              {brokersQ.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nama}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Tautkan ke Rencana (opsional)
            </span>
            <select
              value={rencanaId}
              onChange={(e) => pilihRencana(e.target.value)}
              className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">Tanpa rencana</option>
              {kandidatRencana.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.kode_saham} · {r.arah} · {brokerById.get(r.sekuritas_id) ?? 'Broker'} ·{' '}
                  {formatLot(r.lembar_rencana)}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] text-muted-foreground">
              Menautkan transaksi jual ke rencana membuat skor kepatuhan rencana ikut dihitung.
            </span>
          </label>

          {rencanaTerpilih && (
            <div className="rounded-md border bg-muted/20 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  Rencana {rencanaTerpilih.arah} {rencanaTerpilih.kode_saham}
                </span>
                <span className="text-muted-foreground">
                  Terealisasi {formatLot(rencanaTerpilih.lembar_terealisasi)} /{' '}
                  {formatLot(rencanaTerpilih.lembar_rencana)}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                <span>Entry {formatRupiah(rencanaTerpilih.harga_rencana, { decimals: 0 })}</span>
                {rencanaTerpilih.target_jual !== null && (
                  <span>Target {formatRupiah(rencanaTerpilih.target_jual, { decimals: 0 })}</span>
                )}
                {rencanaTerpilih.stop_loss !== null && (
                  <span>Stop {formatRupiah(rencanaTerpilih.stop_loss, { decimals: 0 })}</span>
                )}
                {rrRencana !== null && <span>R/R {formatAngka(rrRencana, 2)}x</span>}
              </div>
              {rencanaTerpilih.arah === 'jual' &&
                rencanaTerpilih.target_jual !== null &&
                rencanaTerpilih.stop_loss !== null && (
                  <p
                    className={cn(
                      'mt-2 rounded px-2 py-1 text-[11px] font-medium',
                      dalamRentang
                        ? 'bg-profit/10 text-profit'
                        : 'bg-amber-500/10 text-amber-700',
                    )}
                  >
                    {dalamRentang
                      ? 'Harga transaksi berada di dalam rentang rencana.'
                      : 'Harga transaksi di luar rentang stop–target rencana.'}
                  </p>
                )}
            </div>
          )}

          {form.p_tipe === 'jual' && kodeSaham.length >= 2 && (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-400">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                Pelajaran saat jual {kodeSaham}
              </div>
              {pelajaranQ.isLoading ? (
                <p className="mt-2 text-xs text-muted-foreground">Memuat catatan lama...</p>
              ) : pelajaranQ.error ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Catatan lama belum bisa dimuat. Kamu tetap bisa menyimpan transaksi.
                </p>
              ) : (pelajaranQ.data?.pelajaran.length ?? 0) === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Belum ada catatan aturan/pelajaran untuk saham ini.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {pelajaranQ.data!.pelajaran.map((item) => (
                    <li
                      key={`${item.sumber}-${item.referensi_id}`}
                      className="rounded-md border bg-card p-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>{formatTanggal(item.tanggal)}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 font-medium">
                          {item.sumber === 'rencana' ? 'Rencana' : 'Transaksi'}
                        </span>
                      </div>
                      <p className="mt-1 text-sm">{item.catatan}</p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-[11px] text-muted-foreground">
                Pengingat dari jurnalmu sendiri, bukan rekomendasi pasar.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Lot
              </span>
              <input
                type="number"
                required
                min="1"
                step="1"
                placeholder="0"
                value={form.p_lembar ? form.p_lembar / 100 : ''}
                onChange={(e) =>
                  setForm((s) => ({ ...s, p_lembar: Math.round(Number(e.target.value) * 100) }))
                }
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Harga / Lembar
              </span>
              <input
                type="number"
                required
                min="1"
                step="0.0001"
                placeholder="0"
                value={form.p_harga || ''}
                onChange={(e) => setForm((s) => ({ ...s, p_harga: Number(e.target.value) }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Fee (%)
              </span>
              <input
                type="number"
                min="0"
                max="5"
                step="0.01"
                placeholder={formatAngka(feeDefault * 100, 2)}
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
              <span className="mt-1 block text-[11px] text-muted-foreground">
                Kosongkan untuk memakai fee broker (
                {formatPersen(feeDefault * 100, { decimals: 2 })}).
              </span>
            </label>
            {form.p_tipe === 'beli' ? (
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Sumber Beli
                </span>
                <select
                  value={form.p_sumber_beli ?? 'pasar'}
                  onChange={(e) =>
                    setForm((s) => ({
                      ...s,
                      p_sumber_beli: e.target.value as 'pasar' | 'ipo' | 'hmetd',
                    }))
                  }
                  className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="pasar">Pasar</option>
                  <option value="ipo">IPO</option>
                  <option value="hmetd">HMETD</option>
                </select>
              </label>
            ) : (
              <div className="rounded-md border bg-muted/20 px-3 py-2">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Fee Jual
                </p>
                <p className="angka mt-1 text-sm font-semibold">
                  {formatRupiah(feeNominal)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {formatPersen(feePersen, { decimals: 2 })}
                </p>
              </div>
            )}
          </div>

          <div className="rounded-lg bg-muted/30 p-4">
            <div className="space-y-1 text-xs text-muted-foreground">
              <div className="flex justify-between">
                <span>Bruto</span>
                <span className="angka">{formatRupiah(bruto)}</span>
              </div>
              <div className="flex justify-between">
                <span>Fee ({formatPersen(feePersen, { decimals: 2 })})</span>
                <span className="angka">{formatRupiah(feeNominal)}</span>
              </div>
            </div>
            <div className="mt-2 flex items-end justify-between border-t pt-2">
              <span className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
                {form.p_tipe === 'beli' ? 'Total Bayar' : 'Hasil Bersih'}
              </span>
              <span className="angka text-xl font-bold">{formatRupiah(totalAkhir)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Alasan
              </span>
              <select
                value={alasanKategori}
                onChange={(e) => setAlasanKategori(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">Tanpa kategori</option>
                {ALASAN_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Catatan{isAturan ? ' (wajib)' : ''}
              </span>
              <input
                type="text"
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder={isAturan ? 'Tulis aturan/pelajaran...' : 'Opsional'}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          <label className="flex items-start gap-3 rounded-md border p-3">
            <input
              type="checkbox"
              checked={isAturan}
              onChange={(e) => setIsAturan(e.target.checked)}
              className="mt-0.5 h-4 w-4"
            />
            <span className="text-sm">
              <span className="font-medium">Jadikan aturan/pelajaran</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Catatan ini diingatkan saat kamu menjual saham ini (minimal 3 karakter).
              </span>
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Detail Alasan
            </span>
            <textarea
              rows={2}
              value={alasanDetail}
              onChange={(e) => setAlasanDetail(e.target.value)}
              placeholder={
                form.p_tipe === 'jual'
                  ? 'Mis. target tercapai, cut loss sesuai rencana, atau butuh dana.'
                  : 'Mis. breakout resistance dengan volume, atau valuasi masih murah.'
              }
              className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
            <span className="mt-1 block text-[11px] text-muted-foreground">
              Alasan yang konsisten membuat evaluasi win rate per alasan lebih bermakna.
            </span>
          </label>

          <button
            type="submit"
            disabled={save.isPending}
            className="inline-flex h-12 w-full items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground shadow-lg transition hover:bg-primary/90 disabled:opacity-60"
          >
            {save.isPending ? 'Menyimpan...' : 'SIMPAN TRANSAKSI'}
          </button>
        </form>
      </div>
    </div>
  );
}
