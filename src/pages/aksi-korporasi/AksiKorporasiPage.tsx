import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Layers, Plus, Trash2, X } from 'lucide-react';
import { api, type SimpanAksiKorporasiInput } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import {
  formatAngka,
  formatHarga,
  formatLot,
  formatRupiah,
  formatTanggal,
  formatTanggalInput,
} from '@/lib/format';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { cn } from '@/lib/utils';
import type { Sekuritas, ValidasiSplit } from '@/types/domain';

interface AksiRow {
  id: string;
  kode_saham: string;
  jenis: 'split' | 'reverse_split';
  tanggal_efektif: string;
  rasio_lama: number;
  rasio_baru: number;
  catatan: string | null;
  created_at: string;
}

interface AlokasiRow {
  aksi_korporasi_id: string;
  sekuritas_id: string;
  kuantitas_pecahan: number;
  lembar_sebelum: number;
  lembar_sesudah: number;
  modal_pecahan: number;
  status: 'menunggu_harga' | 'selesai' | 'perlu_konfirmasi';
}

interface KompensasiRow {
  id: string;
  aksi_korporasi_id: string;
  sekuritas_id: string;
  harga: number;
  tanggal: string;
  bukti: string | null;
}

function labelJenis(jenis: AksiRow['jenis']): string {
  return jenis === 'split' ? 'Split' : 'Reverse Split';
}

function invalidasiAksi(qc: ReturnType<typeof useQueryClient>) {
  for (const key of [
    ['aksi-korporasi'],
    ['aksi-kompensasi'],
    ['dashboard'],
    ['portofolio'],
    ['kas-broker'],
    ['realized'],
    ['perbandingan-broker'],
  ]) {
    void qc.invalidateQueries({ queryKey: key });
  }
}

export function AksiKorporasiPage() {
  const qc = useQueryClient();
  const [isFormOpen, setIsFormOpen] = useState(false);

  const hapusAksi = useMutation({
    mutationFn: (id: string) => api.hapusAksiKorporasi(id),
    onSuccess: () => invalidasiAksi(qc),
    onError: (err: Error) => alert(err.message),
  });

  const brokersQ = useQuery({
    queryKey: queryKeys.sekuritas(),
    queryFn: async () => {
      const { data, error } = await supabase!.from('sekuritas').select('*').order('nama');
      if (error) throw error;
      return data as Sekuritas[];
    },
  });

  const aksiQ = useQuery({
    queryKey: queryKeys.aksiKorporasi(),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('aksi_korporasi')
        .select('*')
        .order('tanggal_efektif', { ascending: false })
        .order('seq', { ascending: false });
      if (error) throw error;
      return data as AksiRow[];
    },
  });

  const alokasiQ = useQuery({
    queryKey: ['aksi-korporasi', 'alokasi'],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('aksi_korporasi_lot_allocations')
        .select(
          'aksi_korporasi_id, sekuritas_id, kuantitas_pecahan, lembar_sebelum, lembar_sesudah, modal_pecahan, status',
        );
      if (error) throw error;
      return data as AlokasiRow[];
    },
  });

  const kompensasiQ = useQuery({
    queryKey: queryKeys.kompensasi(),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('aksi_korporasi_kompensasi')
        .select('*');
      if (error) throw error;
      return data as KompensasiRow[];
    },
  });

  const brokerById = new Map((brokersQ.data ?? []).map((broker) => [broker.id, broker.nama]));

  const alokasiByAksi = new Map<string, AlokasiRow[]>();
  for (const item of alokasiQ.data ?? []) {
    const list = alokasiByAksi.get(item.aksi_korporasi_id) ?? [];
    list.push(item);
    alokasiByAksi.set(item.aksi_korporasi_id, list);
  }

  const kompensasiByKey = new Map<string, KompensasiRow>();
  for (const item of kompensasiQ.data ?? []) {
    kompensasiByKey.set(`${item.aksi_korporasi_id}:${item.sekuritas_id}`, item);
  }

  const isLoading =
    aksiQ.isLoading || alokasiQ.isLoading || kompensasiQ.isLoading || brokersQ.isLoading;
  const error = aksiQ.error ?? alokasiQ.error ?? kompensasiQ.error ?? brokersQ.error;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Aksi Korporasi</h1>
          <p className="text-sm text-muted-foreground">
            Split, reverse split, dan kompensasi pecahan lintas broker.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsFormOpen(true)}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg transition hover:bg-primary/90 active:scale-95"
        >
          <Plus className="h-5 w-5" />
          <span className="hidden sm:inline">Catat Aksi</span>
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState
          message={(error as Error).message}
          onRetry={() => {
            void aksiQ.refetch();
            void alokasiQ.refetch();
            void kompensasiQ.refetch();
            void brokersQ.refetch();
          }}
        />
      ) : (aksiQ.data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={Layers}
          title="Belum ada aksi korporasi"
          description="Riwayat split/reverse split dan kompensasi pecahan akan muncul di sini."
          action={
            <button
              type="button"
              onClick={() => setIsFormOpen(true)}
              className="text-sm font-medium text-primary"
            >
              Catat aksi pertama
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {aksiQ.data!.map((aksi) => {
            const alokasi = alokasiByAksi.get(aksi.id) ?? [];
            const perBroker = new Map<string, AlokasiRow[]>();
            for (const item of alokasi) {
              const list = perBroker.get(item.sekuritas_id) ?? [];
              list.push(item);
              perBroker.set(item.sekuritas_id, list);
            }

            return (
              <div key={aksi.id} className="group relative rounded-lg border bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                          aksi.jenis === 'split'
                            ? 'bg-primary/10 text-primary'
                            : 'bg-amber-500/10 text-amber-600',
                        )}
                      >
                        {labelJenis(aksi.jenis)}
                      </span>
                      <span className="font-bold tracking-tight">{aksi.kode_saham}</span>
                      <span className="text-xs text-muted-foreground">
                        {aksi.rasio_lama} : {aksi.rasio_baru}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Efektif {formatTanggal(aksi.tanggal_efektif)}
                    </p>
                    {aksi.catatan && (
                      <p className="mt-1 text-xs text-muted-foreground">{aksi.catatan}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        confirm(
                          'Hapus aksi korporasi ini? Replay akan dijalankan ulang dan kas kompensasi terkait ikut dihapus.',
                        )
                      ) {
                        hapusAksi.mutate(aksi.id);
                      }
                    }}
                    className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label="Hapus aksi korporasi"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 space-y-3">
                  {Array.from(perBroker.entries()).map(([sekuritasId, items]) => {
                    const sebelum = items.reduce((sum, item) => sum + item.lembar_sebelum, 0);
                    const sesudah = items.reduce((sum, item) => sum + item.lembar_sesudah, 0);
                    const pecahan = items.reduce(
                      (sum, item) => sum + Number(item.kuantitas_pecahan),
                      0,
                    );
                    const perluKonfirmasi = items.some(
                      (item) => item.status === 'perlu_konfirmasi',
                    );
                    const existing = kompensasiByKey.get(`${aksi.id}:${sekuritasId}`);

                    return (
                      <div key={sekuritasId} className="rounded-md border bg-muted/20 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium">
                            {brokerById.get(sekuritasId) ?? 'Broker'}
                          </p>
                          <div className="flex items-center gap-2">
                            {perluKonfirmasi ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-loss/10 px-2 py-0.5 text-[11px] font-medium text-loss">
                                <AlertTriangle className="h-3 w-3" />
                                Perlu konfirmasi
                              </span>
                            ) : pecahan > 0 && existing ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-profit/10 px-2 py-0.5 text-[11px] font-medium text-profit">
                                <CheckCircle2 className="h-3 w-3" />
                                Kompensasi selesai
                              </span>
                            ) : pecahan > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600">
                                <AlertTriangle className="h-3 w-3" />
                                Pecahan {formatAngka(pecahan, 4)} lembar
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-profit/10 px-2 py-0.5 text-[11px] font-medium text-profit">
                                <CheckCircle2 className="h-3 w-3" />
                                Tanpa pecahan
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatLot(sebelum)} → {formatLot(sesudah)}
                        </p>

                        {pecahan > 0 && (
                          <KompensasiForm
                            key={`${aksi.id}:${sekuritasId}:${existing?.harga ?? 'baru'}`}
                            aksiId={aksi.id}
                            sekuritasId={sekuritasId}
                            existing={existing}
                          />
                        )}
                      </div>
                    );
                  })}

                  {alokasi.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      Belum ada alokasi lot. Aksi tetap tersimpan dan akan diterapkan saat ada posisi
                      terbuka pada replay berikutnya.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isFormOpen && (
        <AksiKorporasiForm onClose={() => setIsFormOpen(false)} onSaved={() => setIsFormOpen(false)} />
      )}
    </div>
  );
}

function KompensasiForm({
  aksiId,
  sekuritasId,
  existing,
}: {
  aksiId: string;
  sekuritasId: string;
  existing?: KompensasiRow;
}) {
  const qc = useQueryClient();
  const [harga, setHarga] = useState(existing ? String(existing.harga) : '');
  const [tanggal, setTanggal] = useState(existing?.tanggal ?? formatTanggalInput(new Date()));
  const [bukti, setBukti] = useState(existing?.bukti ?? '');
  const [error, setError] = useState<string | null>(null);
  const [sukses, setSukses] = useState(false);

  const save = useMutation({
    mutationFn: () =>
      api.inputKompensasi({
        p_aksi_id: aksiId,
        p_sekuritas_id: sekuritasId,
        p_harga: Number(harga),
        p_tanggal: tanggal,
        p_bukti: bukti || null,
      }),
    onSuccess: () => {
      setError(null);
      setSukses(true);
      invalidasiAksi(qc);
    },
    onError: (err: Error) => {
      setSukses(false);
      setError(err.message);
    },
  });

  const hargaValid = Number(harga) > 0;

  return (
    <div className="mt-3 rounded-md border bg-card p-3">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Harga Kompensasi
      </p>
      {existing && (
        <p className="mt-1 text-xs text-muted-foreground">
          Tersimpan {formatRupiah(existing.harga, { decimals: 4 })} ·{' '}
          {formatTanggal(existing.tanggal)}
        </p>
      )}
      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <label className="block">
          <span className="sr-only">Harga per lembar</span>
          <input
            type="number"
            min="0"
            step="0.0001"
            placeholder="Harga / lembar"
            value={harga}
            onChange={(e) => {
              setHarga(e.target.value);
              setSukses(false);
            }}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
          />
        </label>
        <label className="block">
          <span className="sr-only">Tanggal kompensasi</span>
          <input
            type="date"
            value={tanggal}
            onChange={(e) => {
              setTanggal(e.target.value);
              setSukses(false);
            }}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
          />
        </label>
        <button
          type="button"
          disabled={!hargaValid || save.isPending}
          onClick={() => {
            setError(null);
            setSukses(false);
            save.mutate();
          }}
          className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {save.isPending ? 'Menyimpan...' : 'Simpan'}
        </button>
      </div>
      <input
        type="text"
        value={bukti}
        onChange={(e) => setBukti(e.target.value)}
        placeholder="Bukti / catatan (opsional)"
        className="mt-2 h-9 w-full rounded-md border bg-background px-3 text-xs outline-none focus:ring-1 focus:ring-ring"
      />
      {error && <p className="mt-2 text-xs text-loss">{error}</p>}
      {sukses && <p className="mt-2 text-xs text-profit">Kompensasi tersimpan.</p>}
    </div>
  );
}

interface AksiFormState {
  p_kode: string;
  p_jenis: 'split' | 'reverse_split';
  p_tanggal: string;
  p_rasio_lama: number;
  p_rasio_baru: number;
  p_catatan: string;
}

function AksiKorporasiForm({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const clientRequestId = useRef(crypto.randomUUID());
  const [form, setForm] = useState<AksiFormState>({
    p_kode: '',
    p_jenis: 'split',
    p_tanggal: formatTanggalInput(new Date()),
    p_rasio_lama: 1,
    p_rasio_baru: 2,
    p_catatan: '',
  });
  const [preview, setPreview] = useState<ValidasiSplit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  const save = useMutation({
    mutationFn: (input: SimpanAksiKorporasiInput) => api.simpanAksiKorporasi(input),
    onSuccess: () => {
      invalidasiAksi(qc);
      onSaved();
    },
    onError: (err: Error) => setError(err.message),
  });

  async function validasi(): Promise<ValidasiSplit | null> {
    setError(null);
    setPreview(null);
    setIsChecking(true);

    try {
      const result = await api.validasiSplit({
        p_kode: form.p_kode.trim().toUpperCase(),
        p_jenis: form.p_jenis,
        p_rasio_lama: form.p_rasio_lama,
        p_rasio_baru: form.p_rasio_baru,
        p_tanggal: form.p_tanggal,
      });
      setPreview(result);
      return result;
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      setIsChecking(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!form.p_kode.trim()) {
      setError('Kode saham wajib diisi.');
      return;
    }
    if (!form.p_rasio_lama || !form.p_rasio_baru) {
      setError('Rasio lama dan rasio baru wajib diisi.');
      return;
    }
    if (!Number.isInteger(form.p_rasio_lama) || !Number.isInteger(form.p_rasio_baru)) {
      setError('Rasio lama dan rasio baru harus bilangan bulat.');
      return;
    }

    const result = await validasi();
    if (!result) return;
    if (!result.valid) {
      setError(
        result.peringatan.find((warning) => warning.level === 'hard')?.pesan ??
          'Data aksi korporasi belum valid.',
      );
      return;
    }

    const konfirmasi = confirm(
      'Split/reverse split mengubah tampilan lot dan harga per lembar, tetapi total modal tidak berubah. Lanjutkan?',
    );
    if (!konfirmasi) return;

    save.mutate({
      p_kode: form.p_kode.trim().toUpperCase(),
      p_jenis: form.p_jenis,
      p_tanggal: form.p_tanggal,
      p_rasio_lama: form.p_rasio_lama,
      p_rasio_baru: form.p_rasio_baru,
      p_catatan: form.p_catatan || null,
      p_client_request_id: clientRequestId.current,
    });
  }

  const rasioEfektif =
    form.p_rasio_lama > 0
      ? form.p_rasio_baru / form.p_rasio_lama
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg animate-slide-up overflow-y-auto rounded-t-xl bg-card p-6 shadow-sheet sm:rounded-xl sm:animate-fade-in">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Catat Aksi Korporasi</h2>
            <p className="text-xs text-muted-foreground">
              Berlaku lintas broker untuk saham yang sama.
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
              onClick={() => {
                setPreview(null);
                setError(null);
                setForm((s) => ({
                  ...s,
                  p_jenis: 'split',
                  p_rasio_lama: 1,
                  p_rasio_baru: 2,
                }));
              }}
              className={cn(
                'h-9 rounded-sm text-sm font-semibold transition',
                form.p_jenis === 'split'
                  ? 'bg-card text-primary shadow-sm'
                  : 'text-muted-foreground',
              )}
            >
              SPLIT
            </button>
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setError(null);
                setForm((s) => ({
                  ...s,
                  p_jenis: 'reverse_split',
                  p_rasio_lama: 5,
                  p_rasio_baru: 1,
                }));
              }}
              className={cn(
                'h-9 rounded-sm text-sm font-semibold transition',
                form.p_jenis === 'reverse_split'
                  ? 'bg-card text-amber-600 shadow-sm'
                  : 'text-muted-foreground',
              )}
            >
              REVERSE SPLIT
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
                placeholder="ABCD"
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
                Tanggal Efektif
              </span>
              <input
                type="date"
                required
                value={form.p_tanggal}
                onChange={(e) => setForm((s) => ({ ...s, p_tanggal: e.target.value }))}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Rasio Lama
              </span>
              <input
                type="number"
                required
                min="1"
                step="1"
                value={form.p_rasio_lama}
                onChange={(e) =>
                  setForm((s) => ({ ...s, p_rasio_lama: Number(e.target.value) }))
                }
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Rasio Baru
              </span>
              <input
                type="number"
                required
                min="1"
                step="1"
                value={form.p_rasio_baru}
                onChange={(e) =>
                  setForm((s) => ({ ...s, p_rasio_baru: Number(e.target.value) }))
                }
                className="h-11 w-full rounded-md border bg-background px-3 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>

          <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            {form.p_jenis === 'split'
              ? `1 lembar lama → ${formatAngka(rasioEfektif, 4)} lembar baru`
              : `${formatAngka(rasioEfektif > 0 ? 1 / rasioEfektif : 0, 4)} lembar lama → 1 lembar baru`}
          </p>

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

          {preview && (
            <div className="rounded-md border p-3 text-sm">
              <p className="font-medium">Pratinjau Dampak</p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <p>
                  Lembar:{' '}
                  <span className="angka text-foreground">
                    {formatAngka(preview.lembar_sebelum)} → {formatAngka(preview.lembar_sesudah)}
                  </span>
                </p>
                <p>
                  Harga:{' '}
                  <span className="angka text-foreground">
                    {formatHarga(preview.harga_sebelum)} → {formatHarga(preview.harga_sesudah)}
                  </span>
                </p>
                <p>
                  Modal:{' '}
                  <span className="angka text-foreground">
                    {formatRupiah(preview.total_modal_sebelum)} →{' '}
                    {formatRupiah(preview.total_modal_sesudah)}
                  </span>
                </p>
              </div>
              {preview.rincian && preview.rincian.length > 0 && (
                <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {preview.rincian.map((item) => (
                    <p key={item.sekuritas_id}>
                      {item.nama}: {formatLot(item.lembar_sebelum)} →{' '}
                      {formatLot(item.lembar_sesudah)}
                      {Number(item.pecahan) > 0
                        ? ` · pecahan ${formatAngka(item.pecahan, 4)} lembar`
                        : ''}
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
              onClick={() => void validasi()}
              disabled={isChecking || save.isPending}
              className="h-12 flex-1 rounded-md border bg-background text-sm font-semibold shadow-sm transition hover:bg-muted disabled:opacity-60"
            >
              {isChecking ? 'Memeriksa...' : 'Cek Dampak'}
            </button>
            <button
              type="submit"
              disabled={isChecking || save.isPending}
              className="h-12 flex-[2] rounded-md bg-primary text-sm font-bold text-primary-foreground shadow-lg transition hover:bg-primary/90 disabled:opacity-60"
            >
              {save.isPending ? 'Menyimpan...' : 'SIMPAN AKSI'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
