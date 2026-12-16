import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Pencil,
  Plus,
  Target,
  X,
} from 'lucide-react';
import {
  api,
  type EvaluasiRencanaInput,
  type SimpanRencanaInput,
} from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import {
  formatAngka,
  formatHarga,
  formatPersen,
  formatRupiah,
  formatTanggal,
  formatTanggalInput,
} from '@/lib/format';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { cn } from '@/lib/utils';
import { hitungLotMaks, rasioRR, validasiRencanaForm } from '@/lib/rencana';
import type { RencanaTradingRow, Sekuritas, StatusRencana } from '@/types/domain';

const STATUS_META: Record<StatusRencana, { label: string; className: string }> = {
  aktif: { label: 'Aktif', className: 'bg-primary/10 text-primary' },
  sebagian: { label: 'Sebagian', className: 'bg-amber-500/10 text-amber-600' },
  tercapai: { label: 'Tercapai', className: 'bg-profit/10 text-profit' },
  batal: { label: 'Batal', className: 'bg-muted text-muted-foreground' },
  kedaluwarsa: { label: 'Kedaluwarsa', className: 'bg-loss/10 text-loss' },
};

function invalidasiRencana(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: queryKeys.rencana() });
  void qc.invalidateQueries({ queryKey: ['dashboard'] });
  void qc.invalidateQueries({ queryKey: ['skor-disiplin'] });
}

export function RencanaPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const kodePrefill = (searchParams.get('kode') ?? '').trim().toUpperCase();
  const targetPrefill = (searchParams.get('target') ?? '').trim();
  const [tab, setTab] = useState<'aktif' | 'selesai' | 'semua'>('aktif');
  const [editing, setEditing] = useState<RencanaTradingRow | 'baru' | null>(() =>
    kodePrefill ? 'baru' : null,
  );
  const [evaluating, setEvaluating] = useState<RencanaTradingRow | null>(null);

  useEffect(() => {
    if (kodePrefill) setEditing('baru');
  }, [kodePrefill]);

  function tutupForm() {
    setEditing(null);
    if (kodePrefill || targetPrefill) {
      const next = new URLSearchParams(searchParams);
      next.delete('kode');
      next.delete('target');
      setSearchParams(next, { replace: true });
    }
  }

  const brokersQ = useQuery({
    queryKey: queryKeys.sekuritas(),
    queryFn: async () => {
      const { data, error } = await supabase!.from('sekuritas').select('*').order('nama');
      if (error) throw error;
      return data as Sekuritas[];
    },
  });

  const rencanaQ = useQuery({
    queryKey: queryKeys.rencana(),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('rencana_trading')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as RencanaTradingRow[];
    },
  });

  const brokerById = new Map((brokersQ.data ?? []).map((broker) => [broker.id, broker.nama]));
  const semua = rencanaQ.data ?? [];
  const aktif = semua.filter((item) => item.status === 'aktif' || item.status === 'sebagian');
  const selesai = semua.filter(
    (item) => item.status === 'tercapai' || item.status === 'batal' || item.status === 'kedaluwarsa',
  );
  const rows = tab === 'aktif' ? aktif : tab === 'selesai' ? selesai : semua;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Rencana Trading</h1>
          <p className="text-sm text-muted-foreground">
            Tulis rencana sebelum entry, lalu evaluasi prosesnya setelah selesai.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing('baru')}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg transition hover:bg-primary/90 active:scale-95"
        >
          <Plus className="h-5 w-5" />
          <span className="hidden sm:inline">Buat Rencana</span>
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-md bg-muted p-1 sm:max-w-md">
        {([
          ['aktif', `Aktif (${aktif.length})`],
          ['selesai', `Selesai (${selesai.length})`],
          ['semua', `Semua (${semua.length})`],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={cn(
              'h-9 rounded-sm text-xs font-semibold transition sm:text-sm',
              tab === value ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {rencanaQ.isLoading || brokersQ.isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : rencanaQ.error || brokersQ.error ? (
        <ErrorState
          message={((rencanaQ.error ?? brokersQ.error) as Error).message}
          onRetry={() => {
            void rencanaQ.refetch();
            void brokersQ.refetch();
          }}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={tab === 'aktif' ? 'Belum ada rencana aktif' : 'Belum ada rencana'}
          description="Rencana membantu menjaga entry, target, dan stop loss tetap terukur."
          action={
            <button
              type="button"
              onClick={() => setEditing('baru')}
              className="text-sm font-medium text-primary"
            >
              Buat rencana pertama
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {rows.map((rencana) => {
            const meta = STATUS_META[rencana.status];
            const rr = rasioRR(rencana.harga_rencana, rencana.target_jual, rencana.stop_loss);
            const progres =
              rencana.lembar_rencana > 0
                ? Math.min(100, (rencana.lembar_terealisasi / rencana.lembar_rencana) * 100)
                : 0;
            const bisaDiubah = rencana.status === 'aktif' || rencana.status === 'sebagian';

            return (
              <div key={rencana.id} className="rounded-lg border bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold tracking-tight">{rencana.kode_saham}</span>
                      <span
                        className={cn(
                          'rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                          rencana.arah === 'beli'
                            ? 'bg-profit/10 text-profit'
                            : 'bg-loss/10 text-loss',
                        )}
                      >
                        {rencana.arah}
                      </span>
                      <span
                        className={cn(
                          'rounded-md px-1.5 py-0.5 text-[10px] font-semibold',
                          meta.className,
                        )}
                      >
                        {meta.label}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {brokerById.get(rencana.sekuritas_id) ?? 'Broker'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Dibuat {formatTanggal(rencana.tanggal_buat)}
                    </p>
                  </div>

                  {bisaDiubah && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(rencana)}
                        className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label="Ubah rencana"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEvaluating(rencana)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold hover:bg-muted"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Evaluasi
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Harga Rencana
                    </p>
                    <p className="angka mt-0.5 text-sm font-semibold">
                      {formatHarga(rencana.harga_rencana)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Target
                    </p>
                    <p className="angka mt-0.5 text-sm font-semibold text-profit">
                      {formatHarga(rencana.target_jual)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Stop Loss
                    </p>
                    <p className="angka mt-0.5 text-sm font-semibold text-loss">
                      {formatHarga(rencana.stop_loss)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      R/R
                    </p>
                    <p
                      className={cn(
                        'angka mt-0.5 text-sm font-semibold',
                        rr === null ? 'text-muted-foreground' : rr < 1.5 ? 'text-amber-600' : 'text-profit',
                      )}
                    >
                      {rr === null ? '—' : `${formatAngka(rr, 2)}x`}
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-sm text-muted-foreground">{rencana.alasan}</p>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Terealisasi {formatAngka(rencana.lembar_terealisasi / 100, 0)} /{' '}
                      {formatAngka(rencana.lembar_rencana / 100, 0)} lot
                    </span>
                    <span>{formatAngka(progres, 0)}%</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${progres}%` }}
                    />
                  </div>
                </div>

                {rencana.evaluasi_akhir && (
                  <div className="mt-3 rounded-md border bg-muted/20 p-3">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Evaluasi
                    </p>
                    <p className="mt-1 text-sm">{rencana.evaluasi_akhir}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <RencanaForm
          existing={editing === 'baru' ? undefined : editing}
          prefillKode={editing === 'baru' ? kodePrefill : undefined}
          prefillTarget={editing === 'baru' ? targetPrefill : undefined}
          onClose={tutupForm}
        />
      )}

      {evaluating && (
        <EvaluasiRencanaForm
          rencana={evaluating}
          onClose={() => setEvaluating(null)}
        />
      )}
    </div>
  );
}

interface RencanaFormState {
  p_sekuritas_id: string;
  p_kode: string;
  p_arah: 'beli' | 'jual';
  p_alasan: string;
  p_harga_rencana: string;
  p_target_jual: string;
  p_stop_loss: string;
  p_lembar_lot: string;
  p_tanggal_buat: string;
}

function RencanaForm({
  existing,
  prefillKode,
  prefillTarget,
  onClose,
}: {
  existing?: RencanaTradingRow;
  prefillKode?: string;
  prefillTarget?: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState<RencanaFormState>({
    p_sekuritas_id: existing?.sekuritas_id ?? '',
    p_kode: existing?.kode_saham ?? prefillKode?.toUpperCase() ?? '',
    p_arah: existing?.arah ?? 'beli',
    p_alasan: existing?.alasan ?? '',
    p_harga_rencana: existing ? String(existing.harga_rencana) : prefillTarget ?? '',
    p_target_jual: existing?.target_jual ? String(existing.target_jual) : '',
    p_stop_loss: existing?.stop_loss ? String(existing.stop_loss) : '',
    p_lembar_lot: existing ? String(existing.lembar_rencana / 100) : '',
    p_tanggal_buat: existing?.tanggal_buat ?? formatTanggalInput(new Date()),
  });
  const [modal, setModal] = useState('');
  const [risikoPct, setRisikoPct] = useState('1');
  const [error, setError] = useState<string | null>(null);

  const brokersQ = useQuery({
    queryKey: queryKeys.sekuritas(),
    queryFn: async () => {
      const { data, error } = await supabase!.from('sekuritas').select('*').order('nama');
      if (error) throw error;
      return data as Sekuritas[];
    },
  });

  const save = useMutation({
    mutationFn: (input: SimpanRencanaInput) => api.simpanRencana(input),
    onSuccess: () => {
      invalidasiRencana(qc);
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  const entry = Number(form.p_harga_rencana);
  const target = form.p_target_jual ? Number(form.p_target_jual) : null;
  const stop = form.p_stop_loss ? Number(form.p_stop_loss) : null;
  const rr = rasioRR(entry, target, stop);
  const risikoNominal = entry - (stop ?? 0);
  const lotMin = existing ? Math.max(1, Math.ceil(existing.lembar_terealisasi / 100)) : 1;
  const lotMaks = hitungLotMaks(Number(modal), Number(risikoPct), entry, stop ?? 0);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const lotInput = form.p_lembar_lot ? Number(form.p_lembar_lot) : NaN;
    const pesan = validasiRencanaForm({
      sekuritasId: form.p_sekuritas_id,
      kode: form.p_kode,
      arah: form.p_arah,
      alasan: form.p_alasan,
      hargaRencana: entry,
      targetJual: target,
      stopLoss: stop,
      lembarLot: lotInput,
      lotMin,
    });
    if (pesan) {
      setError(pesan);
      return;
    }

    save.mutate({
      p_id: existing?.id ?? null,
      p_sekuritas_id: form.p_sekuritas_id,
      p_kode: form.p_kode.trim().toUpperCase(),
      p_arah: form.p_arah,
      p_alasan: form.p_alasan.trim(),
      p_harga_rencana: entry,
      p_target_jual: target,
      p_stop_loss: stop,
      p_lembar_rencana: Math.round(lotInput * 100),
      p_tanggal_buat: form.p_tanggal_buat,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg animate-slide-up overflow-y-auto rounded-t-xl bg-card p-6 shadow-sheet sm:rounded-xl sm:animate-fade-in">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">
              {existing ? 'Ubah Rencana' : 'Buat Rencana'}
            </h2>
            <p className="text-xs text-muted-foreground">
              Rencana mengikat proses, bukan menjamin hasil.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && <p className="mb-4 rounded-md bg-loss/10 p-3 text-sm text-loss">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-md bg-muted p-1">
            <button
              type="button"
              onClick={() => setForm((s) => ({ ...s, p_arah: 'beli' }))}
              className={cn(
                'h-9 rounded-sm text-sm font-semibold transition',
                form.p_arah === 'beli'
                  ? 'bg-card text-profit shadow-sm'
                  : 'text-muted-foreground',
              )}
            >
              RENCANA BELI
            </button>
            <button
              type="button"
              onClick={() => setForm((s) => ({ ...s, p_arah: 'jual' }))}
              className={cn(
                'h-9 rounded-sm text-sm font-semibold transition',
                form.p_arah === 'jual'
                  ? 'bg-card text-loss shadow-sm'
                  : 'text-muted-foreground',
              )}
            >
              RENCANA JUAL
            </button>
          </div>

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
                value={form.p_kode}
                onChange={(e) =>
                  setForm((s) => ({ ...s, p_kode: e.target.value.toUpperCase() }))
                }
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-bold tracking-widest outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Tanggal
              </span>
              <input
                type="date"
                required
                value={form.p_tanggal_buat}
                onChange={(e) => setForm((s) => ({ ...s, p_tanggal_buat: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Broker
            </span>
            <select
              required
              value={form.p_sekuritas_id}
              onChange={(e) => setForm((s) => ({ ...s, p_sekuritas_id: e.target.value }))}
              className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">Pilih Broker</option>
              {brokersQ.data?.map((broker) => (
                <option key={broker.id} value={broker.id}>
                  {broker.nama}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Harga
              </span>
              <input
                type="number"
                required
                min="1"
                step="0.0001"
                value={form.p_harga_rencana}
                onChange={(e) =>
                  setForm((s) => ({ ...s, p_harga_rencana: e.target.value }))
                }
                className="h-11 w-full rounded-md border bg-background px-2 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Target
              </span>
              <input
                type="number"
                min="0"
                step="0.0001"
                value={form.p_target_jual}
                onChange={(e) => setForm((s) => ({ ...s, p_target_jual: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-2 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Stop
              </span>
              <input
                type="number"
                min="0"
                step="0.0001"
                value={form.p_stop_loss}
                onChange={(e) => setForm((s) => ({ ...s, p_stop_loss: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-2 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Lembar (lot)
              </span>
              <input
                type="number"
                required
                min={lotMin}
                step="1"
                value={form.p_lembar_lot}
                onChange={(e) => setForm((s) => ({ ...s, p_lembar_lot: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
              {existing && existing.lembar_terealisasi > 0 && (
                <span className="mt-1 block text-[11px] text-muted-foreground">
                  Minimal {lotMin} lot karena sudah terealisasi{' '}
                  {formatAngka(existing.lembar_terealisasi / 100, 0)} lot.
                </span>
              )}
            </label>
            <div
              className={cn(
                'rounded-md border px-3 py-2 text-xs',
                rr === null
                  ? 'text-muted-foreground'
                  : rr < 1.5
                    ? 'border-amber-500/30 bg-amber-500/5 text-amber-600'
                    : 'border-profit/30 bg-profit/5 text-profit',
              )}
            >
              <p className="font-medium">Rasio R/R</p>
              <p className="angka mt-0.5 text-lg font-bold">
                {rr === null ? '—' : `${formatAngka(rr, 2)}x`}
              </p>
              <p className="mt-0.5">
                {rr === null
                  ? 'Isi target dan stop yang valid.'
                  : rr < 1.5
                    ? 'R/R di bawah 1,5. Pertimbangkan ulang.'
                    : 'R/R memadai.'}
              </p>
            </div>
          </div>

          <div className="rounded-md border bg-muted/20 p-3">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Kalkulator Lot Maksimum
            </p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-[11px] text-muted-foreground">Modal (Rp)</span>
                <input
                  type="number"
                  min="0"
                  value={modal}
                  onChange={(e) => setModal(e.target.value)}
                  placeholder="10000000"
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus:ring-1 focus:ring-ring"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] text-muted-foreground">
                  Risiko per trade (%)
                </span>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={risikoPct}
                  onChange={(e) => setRisikoPct(e.target.value)}
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus:ring-1 focus:ring-ring"
                />
              </label>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Maksimum{' '}
              <span className="angka font-semibold text-foreground">
                {lotMaks === null ? '—' : `${formatAngka(lotMaks, 0)} lot`}
              </span>{' '}
              ({formatRupiah(risikoNominal > 0 ? risikoNominal * 100 : 0)} risiko per lot).
            </p>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Alasan / Tesis
            </span>
            <textarea
              required
              rows={3}
              minLength={10}
              value={form.p_alasan}
              onChange={(e) => setForm((s) => ({ ...s, p_alasan: e.target.value }))}
              placeholder="Mengapa entry di harga ini? Apa yang membuat rencana ini batal?"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
            <span className="mt-1 block text-[11px] text-muted-foreground">
              {form.p_alasan.trim().length}/10 karakter minimum
            </span>
          </label>

          <button
            type="submit"
            disabled={save.isPending}
            className="inline-flex h-12 w-full items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground shadow-lg transition hover:bg-primary/90 disabled:opacity-60"
          >
            {save.isPending ? 'Menyimpan...' : existing ? 'SIMPAN PERUBAHAN' : 'SIMPAN RENCANA'}
          </button>
        </form>
      </div>
    </div>
  );
}

function EvaluasiRencanaForm({
  rencana,
  onClose,
}: {
  rencana: RencanaTradingRow;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<'tercapai' | 'batal' | 'kedaluwarsa'>('tercapai');
  const [evaluasi, setEvaluasi] = useState('');
  const [janganUlangi, setJanganUlangi] = useState(false);
  const [aturan, setAturan] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (input: EvaluasiRencanaInput) => api.evaluasiRencana(input),
    onSuccess: () => {
      invalidasiRencana(qc);
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (evaluasi.trim().length < 10) {
      setError('Evaluasi minimal 10 karakter.');
      return;
    }

    if (janganUlangi && aturan.trim().length < 3) {
      setError('Tulis aturan yang ingin dipertahankan agar tidak diulang.');
      return;
    }

    save.mutate({
      p_rencana_id: rencana.id,
      p_status: status,
      p_evaluasi: evaluasi.trim(),
      p_aturan: {
        ulangi: !janganUlangi,
        aturan: janganUlangi ? aturan.trim() : null,
      },
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg animate-slide-up overflow-y-auto rounded-t-xl bg-card p-6 shadow-sheet sm:rounded-xl sm:animate-fade-in">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Evaluasi Rencana</h2>
            <p className="text-xs text-muted-foreground">
              {rencana.kode_saham} · entry {formatHarga(rencana.harga_rencana)} ·{' '}
              {formatAngka(rencana.lembar_terealisasi / 100, 0)} lot terealisasi
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        {rencana.target_jual !== null && rencana.stop_loss !== null && (
          <div className="mb-4 grid grid-cols-2 gap-2 rounded-md bg-muted/30 p-3 text-xs">
            <p>
              Target <span className="angka font-semibold">{formatHarga(rencana.target_jual)}</span>
            </p>
            <p>
              Stop <span className="angka font-semibold">{formatHarga(rencana.stop_loss)}</span>
            </p>
            <p>
              R/R{' '}
              <span className="angka font-semibold">
                {rasioRR(rencana.harga_rencana, rencana.target_jual, rencana.stop_loss) === null
                  ? '—'
                  : `${formatAngka(
                      rasioRR(rencana.harga_rencana, rencana.target_jual, rencana.stop_loss)!,
                      2,
                    )}x`}
              </span>
            </p>
            <p>
              Progres{' '}
              <span className="angka font-semibold">
                {formatPersen(
                  rencana.lembar_rencana > 0
                    ? (rencana.lembar_terealisasi / rencana.lembar_rencana) * 100
                    : 0,
                  { decimals: 0 },
                )}
              </span>
            </p>
          </div>
        )}

        {error && <p className="mb-4 rounded-md bg-loss/10 p-3 text-sm text-loss">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-md bg-muted p-1">
            {([
              ['tercapai', 'Tercapai', 'text-profit'],
              ['batal', 'Batal', 'text-muted-foreground'],
              ['kedaluwarsa', 'Kedaluwarsa', 'text-loss'],
            ] as const).map(([value, label, tone]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatus(value)}
                className={cn(
                  'h-9 rounded-sm text-xs font-semibold transition',
                  status === value ? `bg-card shadow-sm ${tone}` : 'text-muted-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Apa yang terjadi?
            </span>
            <textarea
              required
              rows={3}
              minLength={10}
              value={evaluasi}
              onChange={(e) => setEvaluasi(e.target.value)}
              placeholder="Hasil, emosi, dan pelajaran dari rencana ini."
              className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
          </label>

          <label className="flex items-start gap-3 rounded-md border p-3">
            <input
              type="checkbox"
              checked={janganUlangi}
              onChange={(e) => setJanganUlangi(e.target.checked)}
              className="mt-0.5 h-4 w-4"
            />
            <span className="text-sm">
              <span className="font-medium">Jangan ulangi kesalahan ini</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Simpan aturan belajar untuk evaluasi berikutnya.
              </span>
            </span>
          </label>

          {janganUlangi && (
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Aturan yang Dipertahankan
              </span>
              <input
                type="text"
                value={aturan}
                onChange={(e) => setAturan(e.target.value)}
                placeholder="Contoh: tunggu konfirmasi volume sebelum entry"
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          )}

          <div className="flex items-start gap-2 rounded-md bg-amber-500/5 p-3 text-xs text-amber-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Evaluasi bersifat final. Setelah disimpan, rencana tidak bisa diubah lagi.
            </p>
          </div>

          <button
            type="submit"
            disabled={save.isPending}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-bold text-primary-foreground shadow-lg transition hover:bg-primary/90 disabled:opacity-60"
          >
            <Target className="h-4 w-4" />
            {save.isPending ? 'Menyimpan...' : 'SIMPAN EVALUASI'}
          </button>
        </form>
      </div>
    </div>
  );
}
