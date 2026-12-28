import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  Upload,
  XCircle,
} from 'lucide-react';
import { api, type ImporArusDanaBarisInput, type ImporBarisInput } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import {
  formatAngka,
  formatHarga,
  formatPersen,
  formatRupiah,
  formatTanggalWaktu,
} from '@/lib/format';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { cn } from '@/lib/utils';
import type {
  ImporBatchRow,
  ImporTransaksiResponse,
  Sekuritas,
  StatusImportBatch,
} from '@/types/domain';
import {
  LABEL_TARGET,
  MAKS_BARIS_IMPOR,
  NAMA_TEMPLATE_CSV,
  OPSI_PRESET,
  TEMPLATE_HEADERS,
  TEMPLATE_ROWS,
  URUTAN_TARGET,
  bacaFileImpor,
  buatCsv,
  cariIndeksKolom,
  deteksiMapping,
  kunciDuplikat,
  parseAngka,
  parseTanggal,
  parseTipe,
  sanitasiNamaFile,
  validasiBarisImpor,
  type BarisMentah,
  type PresetKey,
  type TargetField,
  type TransaksiDuplikat,
} from './imporUtils';
import {
  bandingkanTransaksiBroker,
  type BarisTransaksiBroker,
} from './rekonsiliasiImport';
import { parseArusKasCsv, type HasilArusKasCsv } from './arusKasImport';

const BTN_PRIMARY =
  'inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50';
const BTN_SECONDARY =
  'inline-flex h-11 items-center justify-center gap-2 rounded-md border bg-card px-4 text-sm font-medium transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50';
const BTN_DANGER =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md border border-loss/30 px-3 text-xs font-medium text-loss transition hover:bg-loss/10 disabled:cursor-not-allowed disabled:opacity-50';

const STATUS_BATCH: Record<StatusImportBatch, { label: string; className: string }> = {
  validating: { label: 'Memvalidasi', className: 'bg-muted text-muted-foreground' },
  importing: { label: 'Mengimpor', className: 'bg-primary/10 text-primary' },
  selesai: { label: 'Selesai', className: 'bg-profit/10 text-profit' },
  gagal: { label: 'Gagal', className: 'bg-loss/10 text-loss' },
  dibatalkan: { label: 'Dibatalkan', className: 'bg-muted text-muted-foreground' },
};

const LANGKAH = [
  { nomor: 1, label: 'Upload' },
  { nomor: 2, label: 'Mapping' },
  { nomor: 3, label: 'Validasi' },
  { nomor: 4, label: 'Selesai' },
] as const;

type Step = 1 | 2 | 3 | 4;
type JenisImpor = 'transaksi' | 'arus-kas';

interface HasilImporArusKas extends HasilArusKasCsv {
  namaFile: string;
  batch: import('@/types/domain').ImporArusDanaResponse | null;
}

function IndikatorLangkah({ step }: { step: Step }) {
  return (
    <ol className="flex items-center gap-1 overflow-x-auto pb-1 sm:gap-2" aria-label="Langkah impor">
      {LANGKAH.map((item, index) => {
        const aktif = item.nomor === step;
        const selesai = item.nomor < step;
        return (
          <li key={item.nomor} className="flex shrink-0 items-center gap-1 sm:gap-2">
            <div
              className={cn(
                'flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium',
                aktif
                  ? 'border-primary bg-primary/10 text-primary'
                  : selesai
                    ? 'border-profit/30 bg-profit/10 text-profit'
                    : 'border-border bg-card text-muted-foreground',
              )}
            >
              <span
                className={cn(
                  'flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold',
                  aktif
                    ? 'bg-primary text-primary-foreground'
                    : selesai
                      ? 'bg-profit text-white'
                      : 'bg-muted text-muted-foreground',
                )}
              >
                {item.nomor}
              </span>
              {item.label}
            </div>
            {index < LANGKAH.length - 1 && <span className="h-px w-3 bg-border sm:w-5" />}
          </li>
        );
      })}
    </ol>
  );
}

function tampilkanSel(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return parseTanggal(value) ?? '';
  if (typeof value === 'object') return '';
  return String(value);
}

function buatKunciIdempotensi(): string {
  const c = globalThis.crypto as Crypto | undefined;
  const acak =
    c && typeof c.randomUUID === 'function'
      ? c.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `impor-${acak}`;
}

export function ImporPage() {
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>(1);
  const [jenisImpor, setJenisImpor] = useState<JenisImpor>('transaksi');
  const [arusKasHasil, setArusKasHasil] = useState<HasilImporArusKas | null>(null);
  const [preset, setPreset] = useState<PresetKey>('manual');
  const [brokerId, setBrokerId] = useState('');
  const [fileInfo, setFileInfo] = useState<{ nama: string; ukuran: number; sheet: string } | null>(
    null,
  );
  const [headers, setHeaders] = useState<string[]>([]);
  const [barisMentah, setBarisMentah] = useState<BarisMentah[]>([]);
  const [mapping, setMapping] = useState<Record<number, TargetField | ''>>({});
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [aksiError, setAksiError] = useState<string | null>(null);
  const [result, setResult] = useState<ImporTransaksiResponse | null>(null);
  const [cancelInfo, setCancelInfo] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [dibatalkanBatchId, setDibatalkanBatchId] = useState<string | null>(null);
  const [rekonsiliasiTerbuka, setRekonsiliasiTerbuka] = useState(false);

  const idemRef = useRef('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cashFileInputRef = useRef<HTMLInputElement | null>(null);

  const brokersQ = useQuery({
    queryKey: queryKeys.sekuritas(),
    queryFn: async () => {
      const { data, error } = await supabase!.from('sekuritas').select('*').order('nama');
      if (error) throw error;
      return (data ?? []) as Sekuritas[];
    },
  });

  const brokers = useMemo(() => brokersQ.data ?? [], [brokersQ.data]);
  const brokerTerpilihId = brokerId || brokers[0]?.id || '';
  const broker = useMemo(
    () => brokers.find((item) => item.id === brokerTerpilihId) ?? null,
    [brokers, brokerTerpilihId],
  );

  const idxKode = useMemo(() => cariIndeksKolom(mapping, 'kode'), [mapping]);
  const kodeListRaw = useMemo(() => {
    if (idxKode === null) return [] as string[];
    const unik = new Set<string>();
    for (const b of barisMentah) {
      const s = tampilkanSel(b.nilai[idxKode]).trim().toUpperCase();
      if (s) unik.add(s);
    }
    return Array.from(unik).sort();
  }, [idxKode, barisMentah]);
  const kodeListKey = kodeListRaw.join(',');

  const sahamKodeQ = useQuery({
    queryKey: ['saham-impor', kodeListKey],
    enabled: kodeListRaw.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase!.from('saham').select('kode').in('kode', kodeListRaw);
      if (error) throw error;
      return new Set(
        ((data ?? []) as { kode: string }[]).map((row) => row.kode.toUpperCase()),
      );
    },
  });

  const idxTanggal = useMemo(() => cariIndeksKolom(mapping, 'tanggal'), [mapping]);
  const rentangTanggal = useMemo(() => {
    if (idxTanggal === null) return null;
    let min: string | null = null;
    let max: string | null = null;
    for (const b of barisMentah) {
      const t = parseTanggal(b.nilai[idxTanggal]);
      if (!t) continue;
      if (!min || t < min) min = t;
      if (!max || t > max) max = t;
    }
    return min && max ? { min, max } : null;
  }, [idxTanggal, barisMentah]);

  const idxTipe = useMemo(() => cariIndeksKolom(mapping, 'tipe'), [mapping]);
  const idxLembar = useMemo(() => {
    const lembar = cariIndeksKolom(mapping, 'lembar');
    if (lembar !== null) return lembar;
    const lot = cariIndeksKolom(mapping, 'lot');
    return lot;
  }, [mapping]);
  const idxHarga = useMemo(() => cariIndeksKolom(mapping, 'harga'), [mapping]);
  const idxFee = useMemo(() => cariIndeksKolom(mapping, 'fee_pct'), [mapping]);

  const barisBrokerRekonsiliasi = useMemo(() => {
    if (idxTanggal === null || idxKode === null || idxTipe === null || idxLembar === null || idxHarga === null) {
      return [];
    }
    const rows: BarisTransaksiBroker[] = [];
    for (const row of barisMentah) {
      const tanggal = parseTanggal(row.nilai[idxTanggal]);
      const kode = tampilkanSel(row.nilai[idxKode]).trim().toUpperCase();
      const tipe = parseTipe(row.nilai[idxTipe]);
      const jumlah = parseAngka(row.nilai[idxLembar]);
      const lembar = jumlah === null ? null : mapping[idxLembar] === 'lot' ? Math.round(jumlah * 100) : jumlah;
      const harga = parseAngka(row.nilai[idxHarga]);
      const fee = idxFee === null ? null : parseAngka(row.nilai[idxFee]);
      if (!tanggal || !kode || !tipe || lembar === null || !Number.isInteger(lembar) || lembar <= 0 || harga === null || harga <= 0) {
        continue;
      }
      rows.push({ tanggal, kode, tipe, lembar, harga, fee_pct: fee });
    }
    return rows;
  }, [barisMentah, idxTanggal, idxKode, idxTipe, idxLembar, idxHarga, idxFee, mapping]);

  const transaksiDupQ = useQuery({
    queryKey: [
      'impor-duplikat',
      brokerTerpilihId,
      rentangTanggal?.min ?? '',
      rentangTanggal?.max ?? '',
    ],
    enabled: Boolean(brokerTerpilihId && rentangTanggal),
    queryFn: async () => {
      const semua: TransaksiDuplikat[] = [];
      const ukuranHalaman = 1000;
      for (let mulai = 0; ; mulai += ukuranHalaman) {
        let query = supabase!
          .from('transaksi')
          .select(
            'id,tanggal,sekuritas_id,kode_saham,tipe,lembar,harga,fee_pct,alasan_kategori,alasan_detail,catatan',
          )
          .eq('sekuritas_id', brokerTerpilihId)
          .order('tanggal', { ascending: true })
          .order('id', { ascending: true })
          .range(mulai, mulai + ukuranHalaman - 1);
        if (rentangTanggal) {
          query = query.gte('tanggal', rentangTanggal.min).lte('tanggal', rentangTanggal.max);
        }
        const { data, error } = await query;
        if (error) throw error;
        const halaman = (data ?? []) as TransaksiDuplikat[];
        semua.push(...halaman);
        if (halaman.length < ukuranHalaman) break;
      }
      return semua;
    },
  });

  const existingKeys = useMemo(() => {
    const set = new Set<string>();
    for (const row of transaksiDupQ.data ?? []) {
      set.add(kunciDuplikat(row));
    }
    return set;
  }, [transaksiDupQ.data]);

  const hasilRekonsiliasi = useMemo(() => {
    if (!rekonsiliasiTerbuka || !transaksiDupQ.data || barisBrokerRekonsiliasi.length === 0) return null;
    return bandingkanTransaksiBroker(barisBrokerRekonsiliasi, transaksiDupQ.data);
  }, [rekonsiliasiTerbuka, transaksiDupQ.data, barisBrokerRekonsiliasi]);

  const batchesQ = useQuery({
    queryKey: queryKeys.importBatches(),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('import_batches')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as ImporBatchRow[];
    },
  });

  const fieldTerpetakan = useMemo(() => {
    const set = new Set<TargetField>();
    for (const f of Object.values(mapping)) {
      if (f) set.add(f);
    }
    return set;
  }, [mapping]);

  const fieldKurang = useMemo(() => {
    const kurang: string[] = [];
    for (const f of ['tanggal', 'kode', 'tipe', 'harga'] as TargetField[]) {
      if (!fieldTerpetakan.has(f)) kurang.push(LABEL_TARGET[f]);
    }
    if (!fieldTerpetakan.has('lot') && !fieldTerpetakan.has('lembar')) {
      kurang.push('Lot atau Lembar');
    }
    return kurang;
  }, [fieldTerpetakan]);
  const mappingLengkap = fieldKurang.length === 0;

  const hasil = useMemo(() => {
    if (!broker || !mappingLengkap || barisMentah.length === 0) return null;
    return validasiBarisImpor({
      baris: barisMentah,
      mapping,
      broker,
      kodeSaham: sahamKodeQ.data ?? new Set<string>(),
      cekKodeSaham: Boolean(sahamKodeQ.data) || kodeListRaw.length === 0,
      existingKeys,
    });
  }, [
    broker,
    mappingLengkap,
    barisMentah,
    mapping,
    sahamKodeQ.data,
    kodeListRaw.length,
    existingKeys,
  ]);

  const referensiMemuat = sahamKodeQ.isFetching || transaksiDupQ.isFetching;
  const referensiError = sahamKodeQ.error ?? transaksiDupQ.error ?? null;

  const importMut = useMutation({
    mutationFn: async () => {
      if (!hasil || !broker) throw new Error('Tidak ada data siap impor.');
      if (hasil.valid.length === 0) throw new Error('Tidak ada baris valid untuk diimpor.');
      if (!idemRef.current) idemRef.current = buatKunciIdempotensi();
      const payload: ImporBarisInput[] = hasil.valid.map((r) => ({
        baris: r.baris,
        tanggal: r.tanggal,
        sekuritas_id: r.sekuritas_id,
        kode: r.kode,
        tipe: r.tipe,
        lembar: r.lembar,
        harga: r.harga,
        fee_pct: r.fee_pct,
        alasan_kategori: r.alasan_kategori,
        alasan_detail: r.alasan_detail,
        catatan: r.catatan,
      }));
      return api.imporTransaksi({
        p_baris: payload,
        p_sumber: preset,
        p_idempotency_key: idemRef.current,
      });
    },
    onSuccess: (res) => {
      setResult(res);
      setAksiError(null);
      setCancelError(null);
      setCancelInfo(null);
      setDibatalkanBatchId(null);
      setStep(4);
      void qc.invalidateQueries();
    },
    onError: (e: Error) => {
      setAksiError(e.message);
    },
  });

  const cashImportMut = useMutation({
    mutationFn: async () => {
      if (!arusKasHasil || arusKasHasil.errors.length > 0 || arusKasHasil.rows.length === 0) {
        throw new Error('File arus kas belum valid.');
      }
      if (!brokerTerpilihId) throw new Error('Pilih broker terlebih dahulu.');
      if (!idemRef.current) idemRef.current = buatKunciIdempotensi();
      const rows: ImporArusDanaBarisInput[] = arusKasHasil.rows.map((row) => ({
        baris: row.baris,
        tanggal: row.tanggal,
        tipe: row.tipe,
        arah: row.arah,
        jumlah: row.jumlah,
        catatan: row.catatan,
      }));
      return api.imporArusDana({
        p_sekuritas_id: brokerTerpilihId,
        p_baris: rows,
        p_idempotency_key: idemRef.current,
        p_nama_file: arusKasHasil.namaFile,
        p_sumber: 'stockbit-csv',
      });
    },
    onSuccess: (res) => {
      setArusKasHasil((prev) => (prev ? { ...prev, batch: res } : prev));
      setAksiError(res.ok ? null : res.message ?? 'Impor arus kas gagal.');
      if (res.ok) { void qc.invalidateQueries(); setStep(4); }
    },
    onError: (e: Error) => setAksiError(e.message),
  });

  const cancelMut = useMutation({
    mutationFn: (batchId: string) => api.batalkanImpor(batchId),
    onSuccess: (res, batchId) => {
      setDibatalkanBatchId(batchId);
      setCancelError(null);
      setCancelInfo(
        res.warnings?.includes('ALREADY_CANCELLED')
          ? 'Batch ini sudah dibatalkan sebelumnya.'
          : `Batch dibatalkan; ${res.dihapus ?? 0} transaksi dihapus dan posisi dihitung ulang.`,
      );
      void qc.invalidateQueries();
    },
    onError: (e: Error) => {
      setCancelError(e.message);
    },
  });

  function resetIdem() {
    idemRef.current = '';
  }

  function resetSemua() {
    idemRef.current = '';
    setStep(1);
    setFileInfo(null);
    setHeaders([]);
    setBarisMentah([]);
    setMapping({});
    setResult(null);
    setAksiError(null);
    setCancelInfo(null);
    setCancelError(null);
    setDibatalkanBatchId(null);
    setParseError(null);
    setArusKasHasil(null);
    setJenisImpor('transaksi');
  }

  function ubahPreset(next: PresetKey) {
    setPreset(next);
    if (headers.length > 0) {
      setMapping(deteksiMapping(headers, next));
    }
    resetIdem();
  }

  function ubahBroker(next: string) {
    setBrokerId(next);
    resetIdem();
  }

  function ubahMapping(kolom: number, field: TargetField | '') {
    setMapping((prev) => {
      const next: Record<number, TargetField | ''> = { ...prev };
      if (field) {
        for (const key of Object.keys(next)) {
          const idx = Number(key);
          if (idx !== kolom && next[idx] === field) next[idx] = '';
        }
      }
      next[kolom] = field;
      return next;
    });
    resetIdem();
  }

  async function tanganiFileArusKas(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setAksiError(null);
    setParseError(null);
    setIsParsing(true);
    idemRef.current = '';
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran file melebihi 5 MB.');
      const hasil = parseArusKasCsv(await file.text());
      setArusKasHasil({ ...hasil, namaFile: sanitasiNamaFile(file.name), batch: null });
      setStep(2);
    } catch (error) {
      setParseError(error instanceof Error ? error.message : 'File arus kas gagal dibaca.');
    } finally {
      setIsParsing(false);
    }
  }

  async function tanganiFile(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setParseError(null);
    setIsParsing(true);
    try {
      const hasilBaca = await bacaFileImpor(file);
      idemRef.current = '';
      setFileInfo({
        nama: sanitasiNamaFile(file.name),
        ukuran: file.size,
        sheet: hasilBaca.namaSheet,
      });
      setHeaders(hasilBaca.headers);
      setBarisMentah(hasilBaca.baris);
      setMapping(deteksiMapping(hasilBaca.headers, preset));
      setResult(null);
      setAksiError(null);
      setCancelInfo(null);
      setCancelError(null);
      setDibatalkanBatchId(null);
      setStep(2);
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'File gagal dibaca.');
    } finally {
      setIsParsing(false);
    }
  }

  function unduhTemplate() {
    const csv = buatCsv(TEMPLATE_HEADERS, TEMPLATE_ROWS);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitasiNamaFile(NAMA_TEMPLATE_CSV);
    a.click();
    URL.revokeObjectURL(url);
  }

  function batalkanBatch(batchId: string) {
    if (
      confirm(
        'Batalkan batch impor ini? Semua transaksi dari batch akan dihapus dan posisi dihitung ulang.',
      )
    ) {
      cancelMut.mutate(batchId);
    }
  }

  function contohKolom(kolom: number): string {
    for (const row of barisMentah) {
      const teks = tampilkanSel(row.nilai[kolom]).trim();
      if (teks) return teks.length > 40 ? `${teks.slice(0, 40)}…` : teks;
    }
    return '—';
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Impor Data</h1>
          <p className="text-sm text-muted-foreground">
            Impor riwayat transaksi dari file CSV / Excel dengan pratinjau dan validasi.
          </p>
        </div>
        <button type="button" onClick={unduhTemplate} className={BTN_SECONDARY}>
          <Download className="h-4 w-4" />
          Template CSV
        </button>
      </div>

      <IndikatorLangkah step={step} />

      {brokersQ.error && (
        <ErrorState
          message={(brokersQ.error as Error).message}
          onRetry={() => void brokersQ.refetch()}
        />
      )}

      {step === 1 && (
        <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-base font-semibold">1. Upload file</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pilih jenis data yang ingin diimpor. File dibaca di browser, divalidasi lebih dulu, dan tidak disimpan ke server.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => setJenisImpor('transaksi')} aria-pressed={jenisImpor === 'transaksi'} className={cn('rounded-lg border p-4 text-left',jenisImpor==='transaksi'?'border-primary bg-primary/5':'hover:bg-muted/40')}>
              <span className="block text-sm font-semibold">Transaksi saham</span>
              <span className="mt-1 block text-xs text-muted-foreground">Beli/jual, validasi ticker dan FIFO.</span>
            </button>
            <button type="button" onClick={() => setJenisImpor('arus-kas')} aria-pressed={jenisImpor === 'arus-kas'} className={cn('rounded-lg border p-4 text-left',jenisImpor==='arus-kas'?'border-primary bg-primary/5':'hover:bg-muted/40')}>
              <span className="block text-sm font-semibold">Arus kas</span>
              <span className="mt-1 block text-xs text-muted-foreground">Setoran, penarikan, biaya, bunga, atau koreksi.</span>
            </button>
          </div>
          {jenisImpor === 'arus-kas' ? (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="button" disabled={isParsing} onClick={() => cashFileInputRef.current?.click()} className={BTN_PRIMARY}>
                  {isParsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {isParsing ? 'Membaca file…' : 'Pilih CSV Arus Kas'}
                </button>
                <input ref={cashFileInputRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e)=>void tanganiFileArusKas(e)} disabled={isParsing} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Header wajib: tanggal,tipe,arah,jumlah,catatan · tanggal dd/mm/yyyy atau yyyy-mm-dd · maks 5 MB/500 baris.</p>
              <p className="mt-1 text-xs text-muted-foreground">Tidak mencatat beli/jual saham atau dividen. Tiap file hanya satu broker. Import atomik: jika satu baris error, tidak ada baris disimpan.</p>
            </>
          ) : (
          <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isParsing}
              onClick={() => fileInputRef.current?.click()}
              className={BTN_PRIMARY}
            >
              {isParsing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {isParsing ? 'Membaca file…' : 'Pilih File CSV / Excel'}
            </button>
            <button type="button" onClick={unduhTemplate} className={BTN_SECONDARY}>
              <Download className="h-4 w-4" />
              Unduh Template CSV
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="sr-only"
              onChange={(e) => void tanganiFile(e)}
              disabled={isParsing}
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Maks 5 MB · maks {MAKS_BARIS_IMPOR} baris per impor · encoding UTF-8 · pemisah , atau ;
            · tanggal dd/mm/yyyy atau yyyy-mm-dd.
          </p>
          {parseError && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-loss/30 bg-loss/5 p-3 text-sm text-loss">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}
          <div className="mt-4 rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Catatan template</p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>
                fee_pct dalam fraksi: 0,0015 berarti 0,15%. Kosongkan untuk memakai fee default
                broker.
              </li>
              <li>
                Kolom lot dikonversi ke lembar (1 lot = 100 lembar). Gunakan kolom lembar untuk odd
                lot.
              </li>
              <li>
                Alasan yang dikenali (teknikal, fundamental, ambil_untung, cut_loss, fomo,
                rebalancing, lainnya) disimpan sebagai kategori; teks lain menjadi detail alasan.
              </li>
            </ul>
          </div>
          </>
          )}
        </section>
      )}

      {step === 2 && jenisImpor === 'arus-kas' && arusKasHasil && (
        <div className="space-y-4">
          <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Pratinjau arus kas</h2>
                <p className="mt-1 text-xs text-muted-foreground">{arusKasHasil.namaFile} · {arusKasHasil.total} baris · {arusKasHasil.rows.length} valid · {arusKasHasil.errors.length} error</p>
              </div>
              <button type="button" onClick={resetSemua} className="text-xs font-medium text-primary hover:underline">Ganti file</button>
            </div>
            <label className="mt-4 block space-y-1 text-sm">
              <span className="text-xs font-medium text-muted-foreground">Broker tujuan arus kas</span>
              <select value={brokerTerpilihId} onChange={(e)=>ubahBroker(e.target.value)} disabled={brokersQ.isLoading} className="h-11 w-full rounded-md border bg-background px-3 text-sm">
                <option value="">Pilih broker</option>
                {brokers.map((item)=><option key={item.id} value={item.id}>{item.nama}</option>)}
              </select>
            </label>
            {arusKasHasil.rows.length>0 && (
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(['setoran','penarikan','biaya','bunga'] as const).map((tipe)=>{
                  const total=arusKasHasil.rows.filter((r)=>r.tipe===tipe).reduce((sum,r)=>sum+r.jumlah,0);
                  const count=arusKasHasil.rows.filter((r)=>r.tipe===tipe).length;
                  return <div key={tipe} className="rounded-md border p-3"><p className="text-xs text-muted-foreground">{tipe} · {count}</p><p className="angka mt-1 text-sm font-semibold">{formatRupiah(total)}</p></div>;
                })}
              </div>
            )}
            {arusKasHasil.errors.length>0 && <div className="mt-4 rounded-md border border-loss/30 bg-loss/5 p-3 text-sm text-loss"><p className="font-semibold">Impor akan ditolak sampai semua baris valid.</p><ul className="mt-2 list-disc space-y-1 pl-5">{arusKasHasil.errors.slice(0,20).map((error,i)=><li key={`${error.baris}-${i}`}>Baris {error.baris}: {error.pesan}</li>)}</ul></div>}
            <div className="mt-4 overflow-x-auto rounded-md border"><table className="min-w-full text-left text-xs"><thead className="bg-muted/50"><tr>{['Baris','Tanggal','Tipe','Arah','Jumlah','Catatan'].map((label)=><th key={label} className="whitespace-nowrap border-b px-3 py-2 font-medium text-muted-foreground">{label}</th>)}</tr></thead><tbody>{arusKasHasil.rows.slice(0,50).map((row)=><tr key={row.baris}><td className="border-b px-3 py-2">{row.baris}</td><td className="border-b px-3 py-2">{row.tanggal}</td><td className="border-b px-3 py-2">{row.tipe}</td><td className="border-b px-3 py-2">{row.arah}</td><td className="angka border-b px-3 py-2 text-right">{formatRupiah(row.jumlah)}</td><td className="border-b px-3 py-2">{row.catatan ?? '—'}</td></tr>)}</tbody></table></div>
            {arusKasHasil.rows.length>50 && <p className="mt-2 text-xs text-muted-foreground">Menampilkan 50 dari {arusKasHasil.rows.length} baris.</p>}
            {aksiError && <p role="alert" className="mt-3 text-sm text-loss">{aksiError}</p>}
            <button type="button" disabled={cashImportMut.isPending||arusKasHasil.errors.length>0||arusKasHasil.rows.length===0||!brokerTerpilihId} onClick={()=>cashImportMut.mutate()} className={`${BTN_PRIMARY} mt-4 w-full`}>
              {cashImportMut.isPending ? 'Mengimpor arus kas…' : `Impor ${arusKasHasil.rows.length} arus kas`}
            </button>
            <p className="mt-2 text-xs text-muted-foreground">Batch atomik dan idempoten. Seluruh baris tersimpan atau tidak ada yang tersimpan.</p>
          </section>
        </div>
      )}

      {step === 2 && jenisImpor === 'transaksi' && (
        <div className="space-y-4">
          <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">2. Sumber & broker</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {fileInfo
                    ? `${fileInfo.nama} · sheet ${fileInfo.sheet} · ${barisMentah.length} baris`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={resetSemua}
                className="text-xs font-medium text-primary hover:underline"
              >
                Ganti file
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-sm">
                <span className="text-xs font-medium text-muted-foreground">
                  Preset sumber / broker
                </span>
                <select
                  value={preset}
                  onChange={(e) => ubahPreset(e.target.value as PresetKey)}
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-ring"
                >
                  {OPSI_PRESET.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-sm">
                <span className="text-xs font-medium text-muted-foreground">
                  Broker tujuan transaksi
                </span>
                <select
                  value={brokerTerpilihId}
                  onChange={(e) => ubahBroker(e.target.value)}
                  disabled={brokersQ.isLoading}
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-ring disabled:opacity-60"
                >
                  <option value="">{brokersQ.isLoading ? 'Memuat broker…' : 'Pilih broker'}</option>
                  {brokers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nama}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {brokersQ.isSuccess && brokers.length === 0 && (
              <p className="mt-2 text-xs text-loss">
                Belum ada broker. Tambahkan broker di{' '}
                <Link to="/pengaturan" className="font-medium underline">
                  Pengaturan
                </Link>
                .
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Preset hanya membantu menebak kolom; sesuaikan mapping di bawah bila perlu.
            </p>
          </section>

          <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-base font-semibold">Preview 10 baris</h2>
            <div className="mt-3 overflow-x-auto rounded-md border">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-muted/50">
                  <tr>
                    {headers.map((h, i) => (
                      <th
                        key={i}
                        className="whitespace-nowrap border-b px-2 py-2 font-medium text-muted-foreground"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {barisMentah.slice(0, 10).map((row) => (
                    <tr key={row.baris}>
                      {headers.map((_, i) => (
                        <td key={i} className="whitespace-nowrap border-b px-2 py-1.5">
                          {tampilkanSel(row.nilai[i])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Menampilkan {Math.min(10, barisMentah.length)} dari {barisMentah.length} baris data.
            </p>
          </section>

          <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Rekonsiliasi dengan jurnal</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Bandingkan file broker dengan transaksi pada broker dan rentang tanggal yang sama. Pemeriksaan ini read-only; tidak menyimpan atau mengubah transaksi.
                </p>
              </div>
              <button
                type="button"
                disabled={!mappingLengkap || !brokerTerpilihId || barisBrokerRekonsiliasi.length === 0 || referensiMemuat || Boolean(referensiError)}
                onClick={() => setRekonsiliasiTerbuka((open) => !open)}
                className={BTN_SECONDARY}
              >
                {rekonsiliasiTerbuka ? 'Tutup pemeriksaan' : 'Bandingkan dengan jurnal'}
              </button>
            </div>
            {!mappingLengkap && (
              <p className="mt-2 text-xs text-warning">Lengkapi mapping tanggal, kode, tipe, lembar/lot, dan harga untuk pemeriksaan.</p>
            )}
            {referensiMemuat && rekonsiliasiTerbuka && (
              <p className="mt-3 text-sm text-muted-foreground">Memuat transaksi jurnal untuk perbandingan…</p>
            )}
            {referensiError && rekonsiliasiTerbuka && (
              <p className="mt-3 text-sm text-loss">Tidak dapat membaca transaksi jurnal: {(referensiError as Error).message}</p>
            )}
            {rekonsiliasiTerbuka && hasilRekonsiliasi && (
              <div className="mt-4 space-y-4" aria-live="polite">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Cocok</p><p className="angka mt-1 text-lg font-semibold text-profit">{formatAngka(hasilRekonsiliasi.cocok.length)}</p></div>
                  <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Berbeda</p><p className="angka mt-1 text-lg font-semibold text-warning">{formatAngka(hasilRekonsiliasi.berbeda.length)}</p></div>
                  <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Hanya di file broker</p><p className="angka mt-1 text-lg font-semibold">{formatAngka(hasilRekonsiliasi.hanyaDiBroker.length)}</p></div>
                  <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Hanya di jurnal</p><p className="angka mt-1 text-lg font-semibold">{formatAngka(hasilRekonsiliasi.hanyaDiJurnal.length)}</p></div>
                </div>
                <p className="text-xs text-muted-foreground">Membandingkan {formatAngka(hasilRekonsiliasi.terhitungBroker)} baris file dengan {formatAngka(hasilRekonsiliasi.terhitungJurnal)} transaksi jurnal pada {broker?.nama ?? 'broker terpilih'} dan rentang {rentangTanggal?.min ?? '—'} sampai {rentangTanggal?.max ?? '—'}. Baris tidak valid tidak ikut; duplikat tetap dihitung sesuai jumlah baris. {idxFee === null ? 'File tidak memetakan fee, jadi fee tidak diperiksa.' : ''} Hasil bukan rekomendasi koreksi.</p>
                {hasilRekonsiliasi.berbeda.length + hasilRekonsiliasi.hanyaDiBroker.length + hasilRekonsiliasi.hanyaDiJurnal.length > 0 ? (
                  <div className="overflow-x-auto rounded-md border">
                    <table className="min-w-full text-left text-xs">
                      <thead className="bg-muted/50"><tr>{['Status','Tanggal','Kode','Tipe','Lembar','Harga broker','Harga jurnal','Catatan'].map((head) => <th key={head} className="whitespace-nowrap border-b px-2 py-2 font-medium text-muted-foreground">{head}</th>)}</tr></thead>
                      <tbody>
                        {hasilRekonsiliasi.berbeda.map((item, i) => <tr key={`beda-${i}`}><td className="border-b px-2 py-2 text-warning">Berbeda: {item.perbedaan.join(', ')}</td><td className="border-b px-2 py-2">{item.broker.tanggal}</td><td className="border-b px-2 py-2 font-medium">{item.broker.kode}</td><td className="border-b px-2 py-2">{item.broker.tipe}</td><td className="angka border-b px-2 py-2 text-right">{formatAngka(item.broker.lembar)}</td><td className="angka border-b px-2 py-2 text-right">{formatHarga(item.broker.harga)}</td><td className="angka border-b px-2 py-2 text-right">{formatHarga(Number(item.jurnal.harga))}</td><td className="border-b px-2 py-2">{item.perbedaan.includes('fee_pct') ? 'Fee berbeda' : 'Periksa detail transaksi'}</td></tr>)}
                        {hasilRekonsiliasi.hanyaDiBroker.map((item, i) => <tr key={`broker-${i}`}><td className="border-b px-2 py-2 text-warning">Tidak ada di jurnal</td><td className="border-b px-2 py-2">{item.tanggal}</td><td className="border-b px-2 py-2 font-medium">{item.kode}</td><td className="border-b px-2 py-2">{item.tipe}</td><td className="angka border-b px-2 py-2 text-right">{formatAngka(item.lembar)}</td><td className="angka border-b px-2 py-2 text-right">{formatHarga(item.harga)}</td><td className="border-b px-2 py-2">—</td><td className="border-b px-2 py-2">Belum tercatat pada jurnal</td></tr>)}
                        {hasilRekonsiliasi.hanyaDiJurnal.map((item, i) => <tr key={`jurnal-${i}`}><td className="border-b px-2 py-2 text-warning">Tidak ada di file</td><td className="border-b px-2 py-2">{item.tanggal}</td><td className="border-b px-2 py-2 font-medium">{item.kode_saham}</td><td className="border-b px-2 py-2">{item.tipe}</td><td className="angka border-b px-2 py-2 text-right">{formatAngka(Number(item.lembar))}</td><td className="border-b px-2 py-2">—</td><td className="angka border-b px-2 py-2 text-right">{formatHarga(Number(item.harga))}</td><td className="border-b px-2 py-2">Tidak ditemukan pada file yang dipilih</td></tr>)}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="rounded-md border border-profit/30 bg-profit/5 p-3 text-sm text-profit">Semua transaksi pada cakupan pemeriksaan cocok. Ini tidak memverifikasi saldo kas atau posisi akhir broker.</p>
                )}
              </div>
            )}
          </section>

          <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-base font-semibold">Mapping kolom ke field</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Kolom wajib: Tanggal, Kode Saham, Tipe, Harga, dan salah satu Lot/Lembar.
            </p>
            <div className="mt-3 space-y-2">
              {headers.map((h, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-center gap-2 rounded-md border p-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{h}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      Contoh: {contohKolom(i)}
                    </p>
                  </div>
                  <select
                    value={mapping[i] ?? ''}
                    onChange={(e) => ubahMapping(i, e.target.value as TargetField | '')}
                    aria-label={`Mapping kolom ${h}`}
                    className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-ring sm:w-56"
                  >
                    <option value="">Abaikan</option>
                    {URUTAN_TARGET.map((f) => (
                      <option key={f} value={f}>
                        {LABEL_TARGET[f]}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            {!mappingLengkap && (
              <div className="mt-3 flex items-start gap-2 rounded-md border border-warning/30 bg-warning/5 p-3 text-xs text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Lengkapi mapping: {fieldKurang.join(', ')}.</span>
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={resetSemua} className={BTN_SECONDARY}>
                <ArrowLeft className="h-4 w-4" />
                Ganti file
              </button>
              <button
                type="button"
                disabled={!mappingLengkap || !brokerTerpilihId}
                onClick={() => setStep(3)}
                className={BTN_PRIMARY}
              >
                Validasi Semua Baris
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        </div>
      )}

      {step === 3 && (
        <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-base font-semibold">3. Validasi semua baris</h2>
          {referensiMemuat ? (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memeriksa kode saham dan duplikat…
              </div>
              <Skeleton className="h-20 w-full" />
            </div>
          ) : referensiError ? (
            <div className="mt-4">
              <ErrorState
                message={(referensiError as Error).message}
                onRetry={() => {
                  void sahamKodeQ.refetch();
                  void transaksiDupQ.refetch();
                }}
              />
            </div>
          ) : !hasil ? (
            <p className="mt-3 text-sm text-muted-foreground">Lengkapi mapping terlebih dahulu.</p>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Total baris</p>
                  <p className="angka mt-1 text-xl font-semibold">{formatAngka(hasil.total)}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Valid siap impor</p>
                  <p className="angka mt-1 text-xl font-semibold text-profit">
                    {formatAngka(hasil.valid.length)}
                  </p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Duplikat (dilewati)</p>
                  <p className="angka mt-1 text-xl font-semibold text-warning">
                    {formatAngka(hasil.duplikat)}
                  </p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Error hard</p>
                  <p
                    className={cn(
                      'angka mt-1 text-xl font-semibold',
                      hasil.jumlahError > 0 ? 'text-loss' : 'text-muted-foreground',
                    )}
                  >
                    {formatAngka(hasil.jumlahError)}
                  </p>
                </div>
              </div>

              {hasil.duplikat > 0 && (
                <div className="mt-3 flex items-start gap-2 rounded-md border border-warning/30 bg-warning/5 p-3 text-xs text-warning">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {hasil.duplikat} baris terdeteksi sama dengan transaksi yang sudah ada (atau
                    duplikat di dalam file) dan akan dilewati otomatis.
                  </span>
                </div>
              )}

              {hasil.errors.length > 0 && (
                <div className="mt-3 rounded-md border border-loss/30 bg-loss/5 p-3">
                  <p className="text-sm font-medium text-loss">
                    Perbaiki {hasil.jumlahError} baris berikut sebelum impor:
                  </p>
                  <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-xs text-loss">
                    {hasil.errors.slice(0, 100).map((e, idx) => (
                      <li key={`${e.baris}-${idx}`}>
                        Baris {e.baris}: {e.pesan}
                      </li>
                    ))}
                    {hasil.errors.length > 100 && (
                      <li>… dan {hasil.errors.length - 100} pesan lainnya.</li>
                    )}
                  </ul>
                </div>
              )}

              {hasil.valid.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm font-medium">
                    Pratinjau {Math.min(10, hasil.valid.length)} baris siap impor
                  </p>
                  <div className="mt-2 overflow-x-auto rounded-md border">
                    <table className="min-w-full text-left text-xs">
                      <thead className="bg-muted/50">
                        <tr>
                          {[
                            'Baris',
                            'Tanggal',
                            'Kode',
                            'Tipe',
                            'Lembar',
                            'Harga',
                            'Fee',
                            'Alasan',
                            'Catatan',
                          ].map((h) => (
                            <th
                              key={h}
                              className="whitespace-nowrap border-b px-2 py-2 font-medium text-muted-foreground"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {hasil.valid.slice(0, 10).map((r) => (
                          <tr key={r.baris}>
                            <td className="border-b px-2 py-1.5">{r.baris}</td>
                            <td className="whitespace-nowrap border-b px-2 py-1.5">
                              {r.tanggal}
                            </td>
                            <td className="border-b px-2 py-1.5 font-medium">{r.kode}</td>
                            <td className="border-b px-2 py-1.5 capitalize">{r.tipe}</td>
                            <td className="angka border-b px-2 py-1.5 text-right">
                              {formatAngka(r.lembar)}
                            </td>
                            <td className="angka border-b px-2 py-1.5 text-right">
                              {formatHarga(r.harga)}
                            </td>
                            <td className="angka border-b px-2 py-1.5 text-right">
                              {r.fee_pct === null
                                ? 'Default'
                                : formatPersen(r.fee_pct * 100, { decimals: 3 })}
                            </td>
                            <td className="border-b px-2 py-1.5">
                              {r.alasan_kategori ?? r.alasan_detail ?? '—'}
                            </td>
                            <td className="max-w-48 truncate border-b px-2 py-1.5">
                              {r.catatan ?? ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {aksiError && (
                <div className="mt-3 flex items-start gap-2 rounded-md border border-loss/30 bg-loss/5 p-3 text-sm text-loss">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{aksiError}</span>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={importMut.isPending}
                  className={BTN_SECONDARY}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Kembali ke Mapping
                </button>
                <button
                  type="button"
                  disabled={
                    hasil.jumlahError > 0 ||
                    hasil.valid.length === 0 ||
                    referensiMemuat ||
                    importMut.isPending
                  }
                  onClick={() => {
                    setAksiError(null);
                    importMut.mutate();
                  }}
                  className={BTN_PRIMARY}
                >
                  {importMut.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {importMut.isPending
                    ? 'Mengimpor…'
                    : `Impor ${hasil.valid.length} transaksi`}
                </button>
              </div>
              {hasil.jumlahError > 0 && (
                <p className="mt-2 text-right text-xs text-muted-foreground">
                  Tombol impor aktif hanya jika tidak ada error hard.
                </p>
              )}
            </>
          )}
        </section>
      )}

      {step === 4 && jenisImpor === 'arus-kas' && arusKasHasil?.batch && (
        <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 text-profit" /><div><h2 className="text-lg font-semibold">Impor arus kas selesai</h2><p className="mt-1 text-sm text-muted-foreground">{arusKasHasil.batch.sukses} dari {arusKasHasil.batch.total} baris tersimpan atomik.</p></div></div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Total baris</p><p className="angka mt-1 text-lg font-semibold">{arusKasHasil.batch.total}</p></div><div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Sukses</p><p className="angka mt-1 text-lg font-semibold text-profit">{arusKasHasil.batch.sukses}</p></div><div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Gagal</p><p className="angka mt-1 text-lg font-semibold text-loss">{arusKasHasil.batch.gagal}</p></div><div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Batch</p><p className="mt-1 truncate text-xs font-mono">{arusKasHasil.batch.batch_id}</p></div></div>
          <button type="button" onClick={resetSemua} className={`${BTN_SECONDARY} mt-4`}>Impor file lain</button>
        </section>
      )}

      {step === 4 && result && (
        <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3">
            {result.ok ? (
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-profit" />
            ) : (
              <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-loss" />
            )}
            <div className="min-w-0">
              <h2 className="text-base font-semibold">
                {result.ok
                  ? result.duplicate_batch
                    ? 'Batch sudah pernah diproses'
                    : result.sukses === 0 && result.dilewati_duplikat > 0
                      ? 'Semua baris duplikat — dilewati'
                      : 'Impor selesai'
                  : 'Impor ditolak'}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {result.message ??
                  (result.ok
                    ? 'Transaksi berhasil dicatat dan posisi sudah dihitung ulang.'
                    : 'Tidak ada transaksi yang diimpor.')}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Total baris</p>
              <p className="angka mt-1 text-xl font-semibold">{formatAngka(result.total)}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Sukses diimpor</p>
              <p className="angka mt-1 text-xl font-semibold text-profit">
                {formatAngka(result.sukses)}
              </p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Duplikat dilewati</p>
              <p className="angka mt-1 text-xl font-semibold text-warning">
                {formatAngka(result.dilewati_duplikat)}
              </p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Gagal</p>
              <p
                className={cn(
                  'angka mt-1 text-xl font-semibold',
                  result.gagal > 0 ? 'text-loss' : 'text-muted-foreground',
                )}
              >
                {formatAngka(result.gagal)}
              </p>
            </div>
          </div>

          {result.ok && result.warnings.includes('DUPLIKAT_DILEWATI') && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-warning/30 bg-warning/5 p-3 text-xs text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {result.dilewati_duplikat} baris duplikat dilewati; hanya baris unik yang
                disimpan.
              </span>
            </div>
          )}

          {!result.ok && result.errors.length > 0 && (
            <div className="mt-3 rounded-md border border-loss/30 bg-loss/5 p-3">
              <p className="text-sm font-medium text-loss">Rincian kegagalan</p>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs text-loss">
                {result.errors.map((e, idx) => (
                  <li key={idx}>
                    {e.baris ? `Baris ${e.baris}: ` : ''}
                    {e.pesan}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.ok && result.batch_id && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {dibatalkanBatchId === result.batch_id ? (
                <span className="text-sm font-medium text-profit">
                  Batch ini sudah dibatalkan; transaksinya sudah dihapus.
                </span>
              ) : (
                <button
                  type="button"
                  disabled={cancelMut.isPending}
                  onClick={() => {
                    const id = result.batch_id;
                    if (id) batalkanBatch(id);
                  }}
                  className={BTN_DANGER}
                >
                  {cancelMut.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Ban className="h-4 w-4" />
                  )}
                  Batalkan batch
                </button>
              )}
              <span className="text-xs text-muted-foreground">
                ID batch: {result.batch_id.slice(0, 8)}…
              </span>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {!result.ok && (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setStep(2);
                }}
                className={BTN_SECONDARY}
              >
                <ArrowLeft className="h-4 w-4" />
                Kembali ke Mapping
              </button>
            )}
            {result.ok && (
              <Link to="/transaksi" className={BTN_SECONDARY}>
                <FileSpreadsheet className="h-4 w-4" />
                Lihat Transaksi
              </Link>
            )}
            <button
              type="button"
              onClick={resetSemua}
              className={result.ok ? BTN_PRIMARY : BTN_SECONDARY}
            >
              <Upload className="h-4 w-4" />
              Impor File Lain
            </button>
          </div>
        </section>
      )}

      <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-base font-semibold">Riwayat impor</h2>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          20 batch terakhir. Batch berstatus selesai dapat dibatalkan untuk menghapus transaksinya
          dan menjalankan ulang replay.
        </p>
        {(cancelError || cancelInfo) && (
          <div
            className={cn(
              'mt-3 rounded-md border p-3 text-xs',
              cancelError
                ? 'border-loss/30 bg-loss/5 text-loss'
                : 'border-profit/30 bg-profit/5 text-profit',
            )}
          >
            {cancelError ?? cancelInfo}
          </div>
        )}
        <div className="mt-3">
          {batchesQ.isLoading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : batchesQ.error ? (
            <ErrorState
              message={(batchesQ.error as Error).message}
              onRetry={() => void batchesQ.refetch()}
            />
          ) : (batchesQ.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada riwayat impor.</p>
          ) : (
            <div className="space-y-2">
              {batchesQ.data!.map((batch) => {
                const meta = STATUS_BATCH[batch.status] ?? STATUS_BATCH.gagal;
                const bisaBatal =
                  batch.status === 'selesai' &&
                  dibatalkanBatchId !== batch.id &&
                  !cancelMut.isPending;
                return (
                  <div
                    key={batch.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{batch.sumber || 'manual'}</span>
                        <span
                          className={cn(
                            'rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                            meta.className,
                          )}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatTanggalWaktu(batch.created_at)} · {formatAngka(batch.jumlah_baris)}{' '}
                        baris · {formatAngka(batch.sukses)} sukses
                        {batch.gagal > 0 ? ` · ${formatAngka(batch.gagal)} gagal` : ''}
                      </p>
                    </div>
                    {batch.status === 'selesai' && (
                      <button
                        type="button"
                        disabled={!bisaBatal}
                        onClick={() => batalkanBatch(batch.id)}
                        className={BTN_DANGER}
                      >
                        {cancelMut.isPending && cancelMut.variables === batch.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Ban className="h-4 w-4" />
                        )}
                        Batalkan
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
