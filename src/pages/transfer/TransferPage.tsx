import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Plus, Trash2, Wallet, X } from 'lucide-react';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { formatLot, formatRupiah, formatTanggal, formatTanggalInput } from '@/lib/format';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { cn } from '@/lib/utils';
import type { SimpanTransferInput } from '@/lib/api';
import type { Sekuritas, ValidasiTransfer } from '@/types/domain';

interface TransferRow {
  id: string;
  kode_saham: string;
  tanggal: string;
  sekuritas_asal: string;
  sekuritas_tujuan: string;
  lembar: number;
  biaya: number;
  catatan: string | null;
  created_at: string;
}

function invalidateTransfer(qc: ReturnType<typeof useQueryClient>) {
  for (const key of [
    ['transfer'],
    ['dashboard'],
    ['portofolio'],
    ['kas-broker'],
    ['realized'],
    ['perbandingan-broker'],
  ]) {
    void qc.invalidateQueries({ queryKey: key });
  }
}

export function TransferPage() {
  const qc = useQueryClient();
  const [isFormOpen, setIsFormOpen] = useState(false);

  const brokersQ = useQuery({
    queryKey: queryKeys.sekuritas(),
    queryFn: async () => {
      const { data, error } = await supabase!.from('sekuritas').select('*').order('nama');
      if (error) throw error;
      return data as Sekuritas[];
    },
  });

  const transferQ = useQuery({
    queryKey: queryKeys.transfer(),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('transfer_saham')
        .select('*')
        .order('tanggal', { ascending: false })
        .order('seq', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as TransferRow[];
    },
  });

  const hapus = useMutation({
    mutationFn: (id: string) => api.hapusTransfer(id),
    onSuccess: () => invalidateTransfer(qc),
    onError: (error: Error) => alert(error.message),
  });

  const brokerById = new Map((brokersQ.data ?? []).map((broker) => [broker.id, broker.nama]));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transfer Saham</h1>
          <p className="text-sm text-muted-foreground">
            Pindahkan saham antar sekuritas dengan jejak FIFO.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsFormOpen(true)}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg transition hover:bg-primary/90 active:scale-95"
        >
          <Plus className="h-5 w-5" />
          <span className="hidden sm:inline">Transfer Baru</span>
        </button>
      </div>

      {transferQ.isLoading || brokersQ.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : transferQ.error ? (
        <ErrorState
          message={(transferQ.error as Error).message}
          onRetry={() => void transferQ.refetch()}
        />
      ) : brokersQ.error ? (
        <ErrorState
          message={(brokersQ.error as Error).message}
          onRetry={() => void brokersQ.refetch()}
        />
      ) : (transferQ.data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={Wallet}
          title="Belum ada transfer"
          description="Riwayat perpindahan saham antar broker akan muncul di sini."
          action={
            <button
              type="button"
              onClick={() => setIsFormOpen(true)}
              className="text-sm font-medium text-primary"
            >
              Catat transfer pertama
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {transferQ.data!.map((transfer) => (
            <div
              key={transfer.id}
              className="group relative rounded-lg border bg-card p-4 shadow-sm transition hover:shadow-md"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                      Transfer
                    </span>
                    <span className="font-bold tracking-tight">{transfer.kode_saham}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {brokerById.get(transfer.sekuritas_asal) ?? 'Broker asal'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                    <span className="font-medium text-foreground">
                      {brokerById.get(transfer.sekuritas_tujuan) ?? 'Broker tujuan'}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="angka font-medium">{formatLot(transfer.lembar)}</span>
                    <span className="text-xs text-muted-foreground">
                      {transfer.lembar} lembar
                    </span>
                    {transfer.biaya > 0 && (
                      <span className="text-xs text-muted-foreground">
                        Biaya {formatRupiah(transfer.biaya)}
                      </span>
                    )}
                  </div>
                  {transfer.catatan && (
                    <p className="mt-2 text-xs text-muted-foreground">{transfer.catatan}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">{formatTanggal(transfer.tanggal)}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (
                    confirm(
                      'Hapus transfer ini? Saham akan kembali ke broker asal secara FIFO. Menghapus transfer bisa membuat jual di broker tujuan tidak valid.',
                    )
                  ) {
                    hapus.mutate(transfer.id);
                  }
                }}
                disabled={hapus.isPending}
                className="absolute -right-2 -top-2 hidden h-8 w-8 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90 group-hover:flex"
                aria-label="Hapus transfer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {isFormOpen && (
        <TransferForm
          brokers={brokersQ.data ?? []}
          onClose={() => setIsFormOpen(false)}
          onSaved={() => setIsFormOpen(false)}
        />
      )}
    </div>
  );
}

function TransferForm({
  brokers,
  onClose,
  onSaved,
}: {
  brokers: Sekuritas[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const clientRequestId = useRef(crypto.randomUUID());
  const [form, setForm] = useState<SimpanTransferInput>({
    p_tanggal: formatTanggalInput(new Date()),
    p_kode: '',
    p_sekuritas_asal: '',
    p_sekuritas_tujuan: '',
    p_lembar: 0,
    p_biaya: 0,
    p_catatan: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ValidasiTransfer | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (input: SimpanTransferInput) => api.simpanTransfer(input),
    onSuccess: () => {
      invalidateTransfer(qc);
      onSaved();
    },
    onError: (err: Error) => setError(err.message),
  });

  const cek = useMutation({
    mutationFn: () =>
      api.validasiTransfer({
        p_tanggal: form.p_tanggal,
        p_kode: form.p_kode,
        p_asal: form.p_sekuritas_asal,
        p_tujuan: form.p_sekuritas_tujuan,
        p_lembar: form.p_lembar,
      }),
    onSuccess: (result) => {
      setPreview(result);
      setPreviewError(null);
    },
    onError: (err: Error) => {
      setPreview(null);
      setPreviewError(err.message);
    },
  });

  function validasiLokal(): string | null {
    if (!form.p_kode || !form.p_sekuritas_asal || !form.p_sekuritas_tujuan) {
      return 'Kode saham, broker asal, dan broker tujuan wajib diisi.';
    }
    if (form.p_sekuritas_asal === form.p_sekuritas_tujuan) {
      return 'Broker asal dan tujuan harus berbeda.';
    }
    if (!form.p_lembar || form.p_lembar <= 0) {
      return 'Lembar transfer harus lebih dari 0.';
    }
    if (!Number.isInteger(form.p_lembar)) {
      return 'Lembar transfer harus bilangan bulat.';
    }
    return null;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPreview(null);
    setPreviewError(null);

    const localError = validasiLokal();
    if (localError) {
      setError(localError);
      return;
    }

    save.mutate({
      ...form,
      p_kode: form.p_kode.trim().toUpperCase(),
      p_client_request_id: clientRequestId.current,
    });
  }

  function handlePreview() {
    setError(null);
    setPreview(null);
    setPreviewError(null);

    const localError = validasiLokal();
    if (localError) {
      setError(localError);
      return;
    }

    cek.mutate();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg animate-slide-up overflow-y-auto rounded-t-xl bg-card p-6 shadow-sheet sm:rounded-xl sm:animate-fade-in">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Transfer Saham</h2>
            <p className="text-xs text-muted-foreground">Biaya transfer mengurangi kas broker asal.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && <p className="mb-4 rounded-md bg-loss/10 p-3 text-sm text-loss">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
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
                placeholder="ABCD"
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
              Broker Asal
            </span>
            <select
              required
              value={form.p_sekuritas_asal}
              onChange={(e) => setForm((s) => ({ ...s, p_sekuritas_asal: e.target.value }))}
              className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">Pilih Broker Asal</option>
              {brokers.map((broker) => (
                <option key={broker.id} value={broker.id}>
                  {broker.nama}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Broker Tujuan
            </span>
            <select
              required
              value={form.p_sekuritas_tujuan}
              onChange={(e) => setForm((s) => ({ ...s, p_sekuritas_tujuan: e.target.value }))}
              className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">Pilih Broker Tujuan</option>
              {brokers.map((broker) => (
                <option key={broker.id} value={broker.id}>
                  {broker.nama}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Lembar
              </span>
              <input
                type="number"
                required
                min="1"
                step="1"
                placeholder="0"
                value={form.p_lembar || ''}
                onChange={(e) => setForm((s) => ({ ...s, p_lembar: Number(e.target.value) }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
              <span className="mt-1 block text-xs text-muted-foreground">
                {form.p_lembar > 0 ? formatLot(form.p_lembar) : '1 lot = 100 lembar'}
              </span>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Biaya Transfer
              </span>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="0"
                value={form.p_biaya || ''}
                onChange={(e) => setForm((s) => ({ ...s, p_biaya: Number(e.target.value) }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Catatan
            </span>
            <input
              type="text"
              value={form.p_catatan ?? ''}
              onChange={(e) => setForm((s) => ({ ...s, p_catatan: e.target.value }))}
              placeholder="Opsional"
              className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
          </label>

          {previewError && (
            <p className="rounded-md bg-loss/10 p-3 text-sm text-loss">{previewError}</p>
          )}

          {preview && (
            <div
              className={cn(
                'rounded-md border p-3 text-sm',
                preview.valid ? 'border-profit/30 bg-profit/5' : 'border-loss/30 bg-loss/5',
              )}
            >
              <div className="flex items-center gap-2 font-medium">
                {preview.valid ? (
                  <CheckCircle2 className="h-4 w-4 text-profit" />
                ) : (
                  <X className="h-4 w-4 text-loss" />
                )}
                <span>
                  {preview.valid
                    ? `Tersedia ${formatLot(preview.lembar_tersedia ?? 0)} di broker asal.`
                    : 'Transfer belum valid.'}
                </span>
              </div>
              {preview.rincian_fifo.length > 0 && (
                <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">Alokasi FIFO:</p>
                  {preview.rincian_fifo.map((item, index) => (
                    <p key={`${item.lot_id ?? item.tanggal_beli ?? 'lot'}-${index}`}>
                      {formatTanggal(item.tanggal_beli)} · {formatLot(item.lembar)} @{' '}
                      {formatRupiah(item.harga_net, { decimals: 4 })}
                    </p>
                  ))}
                </div>
              )}
              {preview.peringatan.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs">
                  {preview.peringatan.map((warning, index) => (
                    <li
                      key={`${warning.kode}-${index}`}
                      className={warning.level === 'hard' ? 'text-loss' : 'text-muted-foreground'}
                    >
                      {warning.pesan}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handlePreview}
              disabled={cek.isPending || save.isPending}
              className="h-12 flex-1 rounded-md border bg-background text-sm font-semibold shadow-sm transition hover:bg-muted disabled:opacity-60"
            >
              {cek.isPending ? 'Memeriksa...' : 'Cek FIFO'}
            </button>
            <button
              type="submit"
              disabled={save.isPending || cek.isPending}
              className="h-12 flex-[2] rounded-md bg-primary text-sm font-bold text-primary-foreground shadow-lg transition hover:bg-primary/90 disabled:opacity-60"
            >
              {save.isPending ? 'Menyimpan...' : 'SIMPAN TRANSFER'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
