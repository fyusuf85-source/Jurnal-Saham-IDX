import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/app/providers';
import { queryKeys } from '@/lib/queryClient';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { formatRupiah, formatTanggal, formatTanggalInput } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Plus, Wallet, X } from 'lucide-react';
import type { Sekuritas } from '@/types/domain';

interface KasBrokerRow {
  sekuritas_id: string;
  saldo_kas: number | string;
}

interface LedgerRow {
  sekuritas_id: string;
  tanggal: string;
  amount: number | string;
  sumber: string;
  referensi_id: string;
}

const LABEL_SUMBER: Record<string, string> = {
  arus_dana: 'Arus dana',
  beli: 'Pembelian saham',
  jual: 'Penjualan saham',
  dividen: 'Dividen tunai',
  transfer_biaya: 'Biaya transfer',
};

type TipeArus = 'setoran' | 'penarikan' | 'biaya' | 'bunga' | 'koreksi';

const TIPE_ARUS: Array<{ value: TipeArus; label: string; arah: 'masuk' | 'keluar' }> = [
  { value: 'setoran', label: 'Setoran', arah: 'masuk' },
  { value: 'penarikan', label: 'Penarikan', arah: 'keluar' },
  { value: 'biaya', label: 'Biaya', arah: 'keluar' },
  { value: 'bunga', label: 'Bunga', arah: 'masuk' },
  { value: 'koreksi', label: 'Koreksi', arah: 'masuk' },
];

export function DanaPage() {
  const [isFormOpen, setIsFormOpen] = useState(false);

  const { data: brokers, isLoading: isBrokersLoading } = useQuery({
    queryKey: queryKeys.sekuritas(),
    queryFn: async () => {
      const { data, error } = await supabase!.from('sekuritas').select('*').order('nama');
      if (error) throw error;
      return data as Sekuritas[];
    },
  });

  const { data: saldo } = useQuery({
    queryKey: ['kas-broker'],
    queryFn: async () => {
      const { data, error } = await supabase!.from('v_kas_broker').select('*');
      if (error) throw error;
      return data as KasBrokerRow[];
    },
  });

  const { data: ledger, isLoading: isLedgerLoading, error, refetch } = useQuery({
    queryKey: ['cash-ledger'],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('v_cash_ledger')
        .select('*')
        .order('tanggal', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as LedgerRow[];
    },
  });

  const brokerById = new Map((brokers ?? []).map((broker) => [broker.id, broker.nama]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dana & Kas</h1>
          <p className="text-sm text-muted-foreground">
            Catatan setoran, penarikan, dan saldo kas per broker.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsFormOpen(true)}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg transition hover:bg-primary/90 active:scale-95"
        >
          <Plus className="h-5 w-5" />
          <span className="hidden sm:inline">Tambah Arus Dana</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {isBrokersLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          brokers?.map((b) => {
            const row = saldo?.find((s) => s.sekuritas_id === b.id);
            return (
              <div key={b.id} className="rounded-lg border bg-card p-4 shadow-sm">
                <p className="text-xs font-medium uppercase text-muted-foreground">{b.nama}</p>
                <div className="mt-1 flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-primary" />
                  <p className="angka text-lg font-bold">{formatRupiah(row?.saldo_kas ?? 0)}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="rounded-lg border bg-card shadow-sm">
        <div className="border-b px-4 py-3">
          <h2 className="font-semibold">Riwayat Arus Kas</h2>
        </div>
        {isLedgerLoading ? (
          <div className="p-4 space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : error ? (
          <div className="p-4"><ErrorState message={(error as Error).message} onRetry={() => void refetch()} /></div>
        ) : (ledger?.length ?? 0) === 0 ? (
          <EmptyState title="Belum ada transaksi kas" description="Setoran modal awal akan muncul di sini." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Keterangan</th>
                  <th className="px-4 py-3 text-right">Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {ledger!.map((row) => {
                  const amount = Number(row.amount);
                  return (
                    <tr key={row.referensi_id + row.tanggal} className="border-b last:border-0 hover:bg-muted/50">
                      <td className="px-4 py-3">{formatTanggal(row.tanggal)}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{LABEL_SUMBER[row.sumber] ?? row.sumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {brokerById.get(row.sekuritas_id) ?? 'Broker'}
                        </p>
                      </td>
                      <td
                        className={cn(
                          'angka px-4 py-3 text-right font-bold',
                          amount >= 0 ? 'text-profit' : 'text-loss',
                        )}
                      >
                        {amount >= 0 ? '+' : ''}
                        {formatRupiah(amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isFormOpen && (
        <ArusDanaForm brokers={brokers ?? []} onClose={() => setIsFormOpen(false)} />
      )}
    </div>
  );
}

interface ArusDanaFormState {
  p_sekuritas_id: string;
  p_tanggal: string;
  p_tipe: TipeArus;
  p_arah: 'masuk' | 'keluar';
  p_jumlah: string;
  p_catatan: string;
}

function ArusDanaForm({
  brokers,
  onClose,
}: {
  brokers: Sekuritas[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const clientRequestId = useRef(crypto.randomUUID());
  const [form, setForm] = useState<ArusDanaFormState>({
    p_sekuritas_id: brokers.length === 1 ? brokers[0].id : '',
    p_tanggal: formatTanggalInput(new Date()),
    p_tipe: 'setoran',
    p_arah: 'masuk',
    p_jumlah: '',
    p_catatan: '',
  });
  const [err, setErr] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async (state: ArusDanaFormState) => {
      if (!user) throw new Error('Sesi tidak valid. Silakan login ulang.');
      const { error } = await supabase!.from('arus_dana').insert({
        user_id: user.id,
        sekuritas_id: state.p_sekuritas_id,
        tanggal: state.p_tanggal,
        tipe: state.p_tipe,
        arah: state.p_arah,
        jumlah: Number(state.p_jumlah),
        catatan: state.p_catatan || null,
        sumber: 'manual',
        client_request_id: clientRequestId.current,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cash-ledger'] });
      void qc.invalidateQueries({ queryKey: ['kas-broker'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (error: Error) => setErr(error.message),
  });

  function gantiTipe(tipe: TipeArus) {
    const meta = TIPE_ARUS.find((item) => item.value === tipe);
    setForm((s) => ({ ...s, p_tipe: tipe, p_arah: meta?.arah ?? 'masuk' }));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErr(null);

    if (!form.p_sekuritas_id) {
      setErr('Pilih broker terlebih dahulu.');
      return;
    }
    if (!form.p_tanggal) {
      setErr('Tanggal wajib diisi.');
      return;
    }
    if (form.p_tanggal > formatTanggalInput(new Date())) {
      setErr('Tanggal tidak boleh masa depan.');
      return;
    }
    const jumlah = Number(form.p_jumlah);
    if (!Number.isFinite(jumlah) || jumlah <= 0) {
      setErr('Jumlah harus lebih dari 0.');
      return;
    }

    save.mutate({ ...form, p_jumlah: String(jumlah) });
  }

  const jumlahNum = Number(form.p_jumlah);
  const dampak = Number.isFinite(jumlahNum) ? jumlahNum : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg animate-slide-up overflow-y-auto rounded-t-xl bg-card p-6 shadow-sheet sm:rounded-xl sm:animate-fade-in">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Tambah Arus Dana</h2>
            <p className="text-xs text-muted-foreground">
              Setoran dan penarikan memperbarui modal disetor.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        {err && <p className="mb-4 rounded-md bg-loss/10 p-3 text-sm text-loss">{err}</p>}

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
                Broker
              </span>
              <select
                required
                value={form.p_sekuritas_id}
                onChange={(e) => setForm((s) => ({ ...s, p_sekuritas_id: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">Pilih Broker</option>
                {brokers.map((broker) => (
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
                Tipe
              </span>
              <select
                value={form.p_tipe}
                onChange={(e) => gantiTipe(e.target.value as TipeArus)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              >
                {TIPE_ARUS.map((tipe) => (
                  <option key={tipe.value} value={tipe.value}>
                    {tipe.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Jumlah (Rp)
              </span>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                placeholder="10000000"
                value={form.p_jumlah}
                onChange={(e) => setForm((s) => ({ ...s, p_jumlah: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          {form.p_tipe === 'koreksi' && (
            <div className="grid grid-cols-2 gap-2 rounded-md bg-muted p-1">
              {(['masuk', 'keluar'] as const).map((arah) => (
                <button
                  key={arah}
                  type="button"
                  onClick={() => setForm((s) => ({ ...s, p_arah: arah }))}
                  className={cn(
                    'h-9 rounded-sm text-xs font-semibold uppercase transition',
                    form.p_arah === arah
                      ? arah === 'masuk'
                        ? 'bg-card text-profit shadow-sm'
                        : 'bg-card text-loss shadow-sm'
                      : 'text-muted-foreground',
                  )}
                >
                  Koreksi {arah}
                </button>
              ))}
            </div>
          )}

          <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            {form.p_arah === 'masuk' ? 'Menambah' : 'Mengurangi'} saldo kas{' '}
            <span className="angka font-semibold text-foreground">
              {formatRupiah(dampak)}
            </span>
            . Setoran dan penarikan memperbarui modal disetor; biaya, bunga, dan koreksi
            hanya mengubah saldo kas.
          </p>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Catatan
            </span>
            <input
              type="text"
              value={form.p_catatan}
              onChange={(e) => setForm((s) => ({ ...s, p_catatan: e.target.value }))}
              placeholder="Opsional, mis. transfer dari rekening bank"
              className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
          </label>

          <button
            type="submit"
            disabled={save.isPending}
            className="inline-flex h-12 w-full items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground shadow-lg transition hover:bg-primary/90 disabled:opacity-60"
          >
            {save.isPending ? 'Menyimpan...' : 'SIMPAN ARUS DANA'}
          </button>
        </form>
      </div>
    </div>
  );
}
