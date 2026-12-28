import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Coins, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, type SimpanDividenInput } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import {
  formatAngka,
  formatPersen,
  formatRupiah,
  formatTanggal,
  formatTanggalInput,
} from '@/lib/format';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { cn } from '@/lib/utils';
import type { DividenRow, Sekuritas } from '@/types/domain';

function invalidasiDividen(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: queryKeys.dividen() });
  void qc.invalidateQueries({ queryKey: ['dashboard'] });
  void qc.invalidateQueries({ queryKey: ['cash-ledger'] });
  void qc.invalidateQueries({ queryKey: ['portofolio'] });
  void qc.invalidateQueries({ queryKey: ['kas-broker'] });
}

export function DividenPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<DividenRow | 'baru' | null>(null);

  const brokersQ = useQuery({
    queryKey: queryKeys.sekuritas(),
    queryFn: async () => {
      const { data, error } = await supabase!.from('sekuritas').select('*').order('nama');
      if (error) throw error;
      return data as Sekuritas[];
    },
  });

  const dividenQ = useQuery({
    queryKey: queryKeys.dividen(),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('dividen')
        .select('*')
        .order('tanggal_bayar', { ascending: false })
        .order('seq', { ascending: false });
      if (error) throw error;
      return data as DividenRow[];
    },
  });

  const hapus = useMutation({
    mutationFn: (row: DividenRow) => api.hapusDividen(row.id),
    onSuccess: () => invalidasiDividen(qc),
    onError: (err: Error) => alert(err.message),
  });

  const brokerById = new Map((brokersQ.data ?? []).map((broker) => [broker.id, broker.nama]));
  const rows = dividenQ.data ?? [];
  const tahunIni = new Date().getFullYear();

  const tunaiTahunIni = rows
    .filter((row) => row.tipe === 'tunai' && row.tanggal_bayar.startsWith(String(tahunIni)))
    .reduce((sum, row) => sum + Number(row.total_bersih ?? 0), 0);
  const sahamTahunIni = rows
    .filter((row) => row.tipe === 'saham' && row.tanggal_bayar.startsWith(String(tahunIni)))
    .reduce((sum, row) => sum + Number(row.lembar_tambahan ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dividen</h1>
          <p className="text-sm text-muted-foreground">
            Dividen tunai masuk kas; dividen saham menambah lot tanpa modal.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing('baru')}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg transition hover:bg-primary/90 active:scale-95"
        >
          <Plus className="h-5 w-5" />
          <span className="hidden sm:inline">Catat Dividen</span>
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Dividen Tunai {tahunIni} (bersih)
          </p>
          <p className="angka mt-1 text-xl font-semibold text-profit">
            {formatRupiah(tunaiTahunIni)}
          </p>
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Dividen Saham {tahunIni}
          </p>
          <p className="angka mt-1 text-xl font-semibold">
            {formatAngka(sahamTahunIni)} lembar
          </p>
        </div>
      </div>

      {dividenQ.isLoading || brokersQ.isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : dividenQ.error || brokersQ.error ? (
        <ErrorState
          message={((dividenQ.error ?? brokersQ.error) as Error).message}
          onRetry={() => {
            void dividenQ.refetch();
            void brokersQ.refetch();
          }}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Coins}
          title="Belum ada dividen"
          description="Catat dividen tunai atau saham setelah tanggal pembayaran."
          action={
            <button
              type="button"
              onClick={() => setEditing('baru')}
              className="text-sm font-medium text-primary"
            >
              Catat dividen pertama
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <div key={row.id} className="rounded-lg border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold tracking-tight">{row.kode_saham}</span>
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                        row.tipe === 'tunai'
                          ? 'bg-profit/10 text-profit'
                          : 'bg-primary/10 text-primary',
                      )}
                    >
                      {row.tipe === 'tunai' ? 'Tunai' : 'Saham'}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {brokerById.get(row.sekuritas_id) ?? 'Broker'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Bayar {formatTanggal(row.tanggal_bayar)}
                    {row.tanggal_ex ? ` · Ex ${formatTanggal(row.tanggal_ex)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(row)}
                    className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Ubah dividen"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={hapus.isPending}
                    onClick={() => {
                      if (hapus.isPending) return;
                      if (
                        confirm(
                          row.tipe === 'saham'
                            ? 'Hapus dividen saham ini? Lot bonus akan dihapus dan replay dijalankan ulang.'
                            : 'Hapus dividen tunai ini? Catatan kas terkait ikut hilang.',
                        )
                      ) {
                        hapus.mutate(row);
                      }
                    }}
                    className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                    aria-label="Hapus dividen"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {row.tipe === 'tunai' ? (
                  <>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Per Lembar
                      </p>
                      <p className="angka mt-0.5 text-sm font-semibold">
                        {formatRupiah(row.jumlah_per_lembar, { decimals: 2 })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Bruto
                      </p>
                      <p className="angka mt-0.5 text-sm font-semibold">
                        {formatRupiah(row.total_bruto)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Pajak
                      </p>
                      <p className="angka mt-0.5 text-sm font-semibold">
                        {formatPersen(Number(row.pajak_pct) * 100)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Bersih
                      </p>
                      <p className="angka mt-0.5 text-sm font-semibold text-profit">
                        {formatRupiah(row.total_bersih)}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Lembar Tambahan
                      </p>
                      <p className="angka mt-0.5 text-sm font-semibold text-primary">
                        {formatAngka(row.lembar_tambahan)} lembar
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Modal Ditambah
                      </p>
                      <p className="angka mt-0.5 text-sm font-semibold">Rp 0</p>
                    </div>
                  </>
                )}
              </div>

              {row.catatan && (
                <p className="mt-3 text-xs text-muted-foreground">{row.catatan}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <DividenForm
          existing={editing === 'baru' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

interface DividenFormState {
  p_sekuritas_id: string;
  p_kode: string;
  p_tipe: 'tunai' | 'saham';
  p_tanggal_ex: string;
  p_tanggal_bayar: string;
  p_jumlah_per_lembar: string;
  p_lembar_tambahan: string;
  p_pajak_pct: string;
  p_total_bruto: string;
  p_catatan: string;
}

function DividenForm({
  existing,
  onClose,
}: {
  existing?: DividenRow;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const clientRequestId = useRef(
    existing?.client_request_id ?? crypto.randomUUID(),
  );
  const [form, setForm] = useState<DividenFormState>({
    p_sekuritas_id: existing?.sekuritas_id ?? '',
    p_kode: existing?.kode_saham ?? '',
    p_tipe: existing?.tipe ?? 'tunai',
    p_tanggal_ex: existing?.tanggal_ex ?? '',
    p_tanggal_bayar: existing?.tanggal_bayar ?? formatTanggalInput(new Date()),
    p_jumlah_per_lembar: existing?.jumlah_per_lembar
      ? String(existing.jumlah_per_lembar)
      : '',
    p_lembar_tambahan: existing?.lembar_tambahan ? String(existing.lembar_tambahan) : '',
    p_pajak_pct: existing ? String(Number(existing.pajak_pct) * 100) : '10',
    p_total_bruto:
      existing?.tipe === 'tunai' && existing.total_bruto !== null
        ? String(existing.total_bruto)
        : '',
    p_catatan: existing?.catatan ?? '',
  });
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
    mutationFn: (input: SimpanDividenInput) => api.simpanDividen(input),
    onSuccess: () => {
      invalidasiDividen(qc);
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  const hariIni = formatTanggalInput(new Date());
  const pajak = Number(form.p_pajak_pct) / 100;
  const brutoManual = Number(form.p_total_bruto);
  const prakiraBersih =
    form.p_total_bruto && brutoManual >= 0 ? brutoManual * (1 - pajak) : null;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending) return;
    setError(null);

    if (!form.p_sekuritas_id) {
      setError('Pilih broker terlebih dahulu.');
      return;
    }
    if (!form.p_kode.trim()) {
      setError('Kode saham wajib diisi.');
      return;
    }
    if (!form.p_tanggal_bayar) {
      setError('Tanggal bayar wajib diisi.');
      return;
    }
    if (form.p_tanggal_bayar > hariIni) {
      setError('Tanggal bayar tidak boleh masa depan.');
      return;
    }
    if (form.p_tanggal_ex && form.p_tanggal_ex > form.p_tanggal_bayar) {
      setError('Tanggal ex tidak boleh setelah tanggal bayar.');
      return;
    }
    if (pajak < 0 || pajak > 1) {
      setError('Pajak harus antara 0% dan 100%.');
      return;
    }

    if (form.p_tipe === 'tunai') {
      const perLembar = Number(form.p_jumlah_per_lembar);
      if (!(perLembar >= 0) || form.p_jumlah_per_lembar === '') {
        setError('Jumlah dividen per lembar wajib diisi.');
        return;
      }
      if (form.p_total_bruto && brutoManual < 0) {
        setError('Total bruto tidak boleh negatif.');
        return;
      }
    } else if (!form.p_lembar_tambahan || Number(form.p_lembar_tambahan) <= 0) {
      setError('Lembar tambahan wajib lebih dari 0.');
      return;
    }

    save.mutate({
      p_id: existing?.id ?? null,
      p_sekuritas_id: form.p_sekuritas_id,
      p_kode: form.p_kode.trim().toUpperCase(),
      p_tipe: form.p_tipe,
      p_tanggal_ex: form.p_tanggal_ex || null,
      p_tanggal_bayar: form.p_tanggal_bayar,
      p_jumlah_per_lembar:
        form.p_tipe === 'tunai' ? Number(form.p_jumlah_per_lembar) : null,
      p_lembar_tambahan:
        form.p_tipe === 'saham' ? Math.round(Number(form.p_lembar_tambahan)) : null,
      p_pajak_pct: form.p_tipe === 'tunai' ? pajak : 0,
      p_total_bruto:
        form.p_tipe === 'tunai' && form.p_total_bruto ? brutoManual : null,
      p_total_bersih: null,
      p_catatan: form.p_catatan || null,
      p_client_request_id: clientRequestId.current,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg animate-slide-up overflow-y-auto rounded-t-xl bg-card p-6 shadow-sheet sm:rounded-xl sm:animate-fade-in">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">
              {existing ? 'Ubah Dividen' : 'Catat Dividen'}
            </h2>
            <p className="text-xs text-muted-foreground">
              Hanya catat dividen yang sudah dibayar.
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
              disabled={Boolean(existing)}
              onClick={() => setForm((s) => ({ ...s, p_tipe: 'tunai' }))}
              className={cn(
                'h-9 rounded-sm text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60',
                form.p_tipe === 'tunai'
                  ? 'bg-card text-profit shadow-sm'
                  : 'text-muted-foreground',
              )}
            >
              TUNAI
            </button>
            <button
              type="button"
              disabled={Boolean(existing)}
              onClick={() => setForm((s) => ({ ...s, p_tipe: 'saham' }))}
              className={cn(
                'h-9 rounded-sm text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60',
                form.p_tipe === 'saham'
                  ? 'bg-card text-primary shadow-sm'
                  : 'text-muted-foreground',
              )}
            >
              SAHAM / BONUS
            </button>
          </div>
          {existing && (
            <p className="text-[11px] text-muted-foreground">
              Tipe dividen tidak dapat diubah. Hapus lalu catat ulang bila tipe salah.
            </p>
          )}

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
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Tanggal Ex (opsional)
              </span>
              <input
                type="date"
                value={form.p_tanggal_ex}
                onChange={(e) => setForm((s) => ({ ...s, p_tanggal_ex: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Tanggal Bayar
              </span>
              <input
                type="date"
                required
                value={form.p_tanggal_bayar}
                onChange={(e) => setForm((s) => ({ ...s, p_tanggal_bayar: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          {form.p_tipe === 'tunai' ? (
            <>
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Jumlah / Lembar
                  </span>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.0001"
                    value={form.p_jumlah_per_lembar}
                    onChange={(e) =>
                      setForm((s) => ({ ...s, p_jumlah_per_lembar: e.target.value }))
                    }
                    className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Pajak (%)
                  </span>
                  <input
                    type="number"
                    required
                    min="0"
                    max="100"
                    step="0.01"
                    value={form.p_pajak_pct}
                    onChange={(e) => setForm((s) => ({ ...s, p_pajak_pct: e.target.value }))}
                    className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Total Bruto Manual (opsional)
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Kosongkan agar dihitung dari lembar pada tanggal ex"
                  value={form.p_total_bruto}
                  onChange={(e) => setForm((s) => ({ ...s, p_total_bruto: e.target.value }))}
                  className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
                />
              </label>

              <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                Bruto dihitung server dari lembar yang dipegang pada tanggal ex. Isi manual bila
                ingin override. Perkiraan bersih:{' '}
                <span className="angka font-semibold text-foreground">
                  {prakiraBersih === null ? '—' : formatRupiah(prakiraBersih)}
                </span>
                .
              </p>
            </>
          ) : (
            <>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Lembar Tambahan
                </span>
                <input
                  type="number"
                  required
                  min="1"
                  step="1"
                  value={form.p_lembar_tambahan}
                  onChange={(e) =>
                    setForm((s) => ({ ...s, p_lembar_tambahan: e.target.value }))
                  }
                  className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
                />
              </label>
              <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                Lot bonus ditambahkan pada tanggal bayar dengan modal Rp 0. Total modal tidak
                berubah; avg cost per lembar turun.
              </p>
            </>
          )}

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Catatan
            </span>
            <input
              type="text"
              value={form.p_catatan}
              onChange={(e) => setForm((s) => ({ ...s, p_catatan: e.target.value }))}
              placeholder="Opsional, mis. sumber pengumuman"
              className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
          </label>

          <button
            type="submit"
            disabled={save.isPending}
            className="inline-flex h-12 w-full items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground shadow-lg transition hover:bg-primary/90 disabled:opacity-60"
          >
            {save.isPending ? 'Menyimpan...' : existing ? 'SIMPAN PERUBAHAN' : 'SIMPAN DIVIDEN'}
          </button>
        </form>
      </div>
    </div>
  );
}
