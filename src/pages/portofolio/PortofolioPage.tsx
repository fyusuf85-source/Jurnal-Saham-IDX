import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BarChart3 } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import {
  formatAngka,
  formatLot,
  formatPersen,
  formatRupiah,
  formatRupiahCompact,
  formatTanggal,
  formatTanggalInput,
  tandaPL,
  warnaPL,
} from '@/lib/format';

const PALETTE = ['#2563EB', '#16A34A', '#DC2626', '#D97706', '#64748B', '#7C3AED', '#0891B2', '#BE123C'];

const colorSektor = (sektor: string) => {
  let h = 0;
  for (const ch of sektor) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return PALETTE[h % PALETTE.length];
};

interface BrokerAlokasi {
  id: string;
  nama: string;
  lembar: number;
  modal: number;
  nilai: number;
  pl: number;
  bobot: number;
}

interface SektorAlokasi {
  sektor: string;
  jumlah: number;
  lembar: number;
  modal: number;
  nilai: number;
  pl: number;
  bobot: number;
}

interface GrafikPoin {
  tanggal: string;
  nilai: number;
  twr: number;
  ihsg: number;
}

function hariIni(): string {
  return formatTanggalInput(new Date());
}

function awalBulan(): string {
  const now = new Date();
  return formatTanggalInput(new Date(now.getFullYear(), now.getMonth(), 1));
}

function awalTahun(): string {
  return formatTanggalInput(new Date(new Date().getFullYear(), 0, 1));
}

function tahunLalu(): { mulai: string; sampai: string } {
  const tahun = new Date().getFullYear() - 1;
  return { mulai: `${tahun}-01-01`, sampai: `${tahun}-12-31` };
}

export function PortofolioPage() {
  const [brokerId, setBrokerId] = useState<string | null>(null);
  const [periode, setPeriode] = useState(() => ({ mulai: awalTahun(), sampai: hariIni() }));
  const [sektorDipilih, setSektorDipilih] = useState<string | null>(null);
  const [sahamDipilih, setSahamDipilih] = useState<string | null>(null);

  const periodeValid = Boolean(periode.mulai && periode.sampai && periode.mulai <= periode.sampai);

  const portofolioQ = useQuery({
    queryKey: queryKeys.portofolio(),
    enabled: Boolean(supabase),
    queryFn: () => api.portofolio(),
  });

  const grafikQ = useQuery({
    queryKey: queryKeys.grafik(periode.mulai, periode.sampai, brokerId),
    enabled: Boolean(supabase) && periodeValid,
    queryFn: () => api.grafik(periode.mulai, periode.sampai, brokerId),
  });

  const data = portofolioQ.data;
  const posisi = useMemo(() => data?.posisi ?? [], [data]);

  const brokers = useMemo<BrokerAlokasi[]>(() => {
    const map = new Map<string, BrokerAlokasi>();
    for (const p of posisi) {
      const existing = map.get(p.sekuritas_id);
      if (existing) {
        existing.lembar += p.lembar;
        existing.modal += p.total_modal_beli;
        existing.nilai += p.nilai_pasar;
        existing.pl += p.unrealized_pl;
      } else {
        map.set(p.sekuritas_id, {
          id: p.sekuritas_id,
          nama: p.broker_nama,
          lembar: p.lembar,
          modal: p.total_modal_beli,
          nilai: p.nilai_pasar,
          pl: p.unrealized_pl,
          bobot: 0,
        });
      }
    }
    const total = [...map.values()].reduce((sum, b) => sum + b.nilai, 0);
    return [...map.values()]
      .map((b) => ({ ...b, bobot: total > 0 ? (b.nilai / total) * 100 : 0 }))
      .sort((a, b) => b.nilai - a.nilai);
  }, [posisi]);

  const sektorAlokasi = useMemo<SektorAlokasi[]>(() => {
    const map = new Map<string, SektorAlokasi>();
    for (const p of posisi) {
      const sektor = p.sektor?.trim() || 'Lainnya';
      const existing = map.get(sektor);
      if (existing) {
        existing.jumlah += 1;
        existing.lembar += p.lembar;
        existing.modal += p.total_modal_beli;
        existing.nilai += p.nilai_pasar;
        existing.pl += p.unrealized_pl;
      } else {
        map.set(sektor, {
          sektor,
          jumlah: 1,
          lembar: p.lembar,
          modal: p.total_modal_beli,
          nilai: p.nilai_pasar,
          pl: p.unrealized_pl,
          bobot: 0,
        });
      }
    }
    const total = [...map.values()].reduce((sum, s) => sum + s.nilai, 0);
    return [...map.values()]
      .map((s) => ({ ...s, bobot: total > 0 ? (s.nilai / total) * 100 : 0 }))
      .sort((a, b) => b.nilai - a.nilai);
  }, [posisi]);

  const grafikData = useMemo<GrafikPoin[] | null>(() => {
    if (!grafikQ.data) return null;
    let ihsg = 1;
    return grafikQ.data.map((p) => {
      if (p.ihsg_return_pct != null) ihsg *= 1 + p.ihsg_return_pct / 100;
      return {
        tanggal: p.tanggal,
        nilai: p.nilai ?? 0,
        twr: p.twr_pct ?? 0,
        ihsg: (ihsg - 1) * 100,
      };
    });
  }, [grafikQ.data]);

  const brokerTerpilih = brokers.find((b) => b.id === brokerId) ?? null;
  const totalPasar = data?.total_nilai_pasar ?? 0;
  const totalModal = data?.total_modal ?? 0;
  const totalPL = posisi.reduce((sum, p) => sum + p.unrealized_pl, 0);
  const plPct = totalModal > 0 ? (totalPL / totalModal) * 100 : 0;
  const jumlahSaham = posisi.length;
  const jumlahBroker = brokers.length;
  const jumlahSektor = sektorAlokasi.length;

  const posisiTersaring = sektorDipilih
    ? posisi.filter((p) => (p.sektor?.trim() || 'Lainnya') === sektorDipilih)
    : posisi;
  const fallbackCount = posisi.filter((p) => p.sumber_harga === 'fallback').length;
  const tanggalHargaTerakhir = posisi
    .map((p) => p.tanggal_harga)
    .filter((t): t is string => Boolean(t))
    .sort()
    .at(-1);

  const skeletons = (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
      <Skeleton className="h-72 w-full" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Portofolio</h1>
        <p className="text-sm text-muted-foreground">
          Perkembangan nilai portofolio, per sekuritas (broker), dan per sektor.
        </p>
      </div>

      {!supabase ? (
        <ErrorState message="Konfigurasi Supabase belum diisi. Periksa file environment." />
      ) : portofolioQ.isLoading ? (
        skeletons
      ) : portofolioQ.error ? (
        <ErrorState message={(portofolioQ.error as Error).message} onRetry={() => void portofolioQ.refetch()} />
      ) : (data?.posisi.length ?? 0) === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="Portofolio kosong"
          description="Belum ada posisi saham aktif. Tambahkan transaksi beli terlebih dahulu."
        />
      ) : (
        <div className="space-y-6">
          {fallbackCount > 0 ? (
            <p className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {fallbackCount} posisi memakai harga fallback (rata-rata beli). Masukkan harga harian
                (EOD/manual) agar nilai pasar dan grafik akurat.
              </span>
            </p>
          ) : null}

          <div className="rounded-lg border bg-card p-4 shadow-sm">
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Broker untuk grafik perkembangan
                </span>
                <select
                  value={brokerId ?? ''}
                  onChange={(e) => setBrokerId(e.target.value || null)}
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="">Semua broker</option>
                  {brokers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nama}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setPeriode({ mulai: awalBulan(), sampai: hariIni() })}
                  className="h-9 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
                >
                  Bulan ini
                </button>
                <button
                  type="button"
                  onClick={() => setPeriode({ mulai: awalTahun(), sampai: hariIni() })}
                  className="h-9 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
                >
                  YTD
                </button>
                <button
                  type="button"
                  onClick={() => setPeriode(tahunLalu())}
                  className="h-9 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
                >
                  Tahun lalu
                </button>
                <button
                  type="button"
                  onClick={() => setPeriode({ mulai: '2000-01-01', sampai: hariIni() })}
                  className="h-9 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
                >
                  Semua
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:justify-end">
                <label className="block">
                  <span className="mb-1 block text-[11px] text-muted-foreground">Mulai</span>
                  <input
                    type="date"
                    value={periode.mulai}
                    onChange={(e) => setPeriode((p) => ({ ...p, mulai: e.target.value }))}
                    className="h-10 w-full rounded-md border bg-background px-2 text-sm outline-none focus:ring-1 focus:ring-ring"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] text-muted-foreground">Sampai</span>
                  <input
                    type="date"
                    value={periode.sampai}
                    onChange={(e) => setPeriode((p) => ({ ...p, sampai: e.target.value }))}
                    className="h-10 w-full rounded-md border bg-background px-2 text-sm outline-none focus:ring-1 focus:ring-ring"
                  />
                </label>
              </div>
            </div>
            {!periodeValid ? (
              <p className="mt-3 text-sm text-loss">Tanggal mulai tidak boleh melebihi tanggal sampai.</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Nilai Pasar
              </p>
              <p className="angka mt-1 text-xl font-semibold">{formatRupiah(totalPasar)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatAngka(jumlahSaham)} saham · {formatAngka(jumlahBroker)} broker ·{' '}
                {formatAngka(jumlahSektor)} sektor
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Total Modal</p>
              <p className="angka mt-1 text-xl font-semibold">{formatRupiah(totalModal)}</p>
              <p className="mt-1 text-xs text-muted-foreground">Modal beli tercatat</p>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Unrealized P/L
              </p>
              <p className={cn('angka mt-1 text-xl font-semibold', warnaPL(totalPL))}>
                {tandaPL(totalPL)}
                {formatRupiah(Math.abs(totalPL))}
              </p>
              <p className={cn('mt-1 text-xs', warnaPL(totalPL))}>
                {formatPersen(plPct, { signed: true })} dari modal
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Sumber Harga
              </p>
              <p className="mt-1 text-sm font-semibold">
                {fallbackCount === 0 ? 'EOD/manual' : fallbackCount === posisi.length ? 'Fallback' : 'Campuran'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {tanggalHargaTerakhir
                  ? `Terakhir ${formatTanggal(tanggalHargaTerakhir, 'long')}`
                  : 'Belum ada data harga'}
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-lg border bg-card p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Nilai Portofolio</h2>
                <span className="text-xs text-muted-foreground">
                  {brokerTerpilih ? brokerTerpilih.nama : 'Semua broker'} ·{' '}
                  {formatTanggal(periode.mulai, 'short')} – {formatTanggal(periode.sampai, 'short')}
                </span>
              </div>
              {grafikQ.isLoading ? (
                <Skeleton className="h-64 w-full" />
              ) : grafikQ.error ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    {(grafikQ.error as Error).message}
                  </p>
                  <button
                    type="button"
                    onClick={() => void grafikQ.refetch()}
                    className="text-xs font-medium text-primary"
                  >
                    Coba lagi
                  </button>
                </div>
              ) : !grafikData || grafikData.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Belum ada data grafik untuk periode dan broker ini.
                </p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={grafikData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gradNilaiPortofolio" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2563EB" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.35} />
                      <XAxis
                        dataKey="tanggal"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(d: string) => formatTanggal(d, 'short')}
                        minTickGap={24}
                      />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v: number) => formatRupiahCompact(v)}
                        width={80}
                      />
                      <Tooltip
                        formatter={(value) => formatRupiah(Number(value))}
                        labelFormatter={(label) => formatTanggal(String(label), 'short')}
                      />
                      <Area
                        type="monotone"
                        dataKey="nilai"
                        name="Nilai"
                        stroke="#2563EB"
                        fill="url(#gradNilaiPortofolio)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="rounded-lg border bg-card p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">TWR vs IHSG</h2>
                <span className="text-xs text-muted-foreground">Return berkala</span>
              </div>
              {grafikQ.isLoading ? (
                <Skeleton className="h-64 w-full" />
              ) : grafikQ.error ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    {(grafikQ.error as Error).message}
                  </p>
                  <button
                    type="button"
                    onClick={() => void grafikQ.refetch()}
                    className="text-xs font-medium text-primary"
                  >
                    Coba lagi
                  </button>
                </div>
              ) : !grafikData || grafikData.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Belum ada data grafik untuk periode dan broker ini.
                </p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={grafikData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.35} />
                      <XAxis
                        dataKey="tanggal"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(d: string) => formatTanggal(d, 'short')}
                        minTickGap={24}
                      />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v: number) => `${v}%`}
                        width={56}
                      />
                      <Tooltip
                        formatter={(value, name) => {
                          const n = typeof value === 'number' ? value : Number(value);
                          const label = name === 'Nilai' ? formatRupiah(n) : formatPersen(n, { decimals: 2 });
                          return [label, String(name)];
                        }}
                        labelFormatter={(label) => formatTanggal(String(label), 'short')}
                      />
                      <Line
                        type="monotone"
                        dataKey="twr"
                        name="TWR portofolio"
                        stroke="#2563EB"
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="ihsg"
                        name="IHSG"
                        stroke="#D97706"
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border bg-card p-4 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Alokasi per Sektor</h2>
                <span className="text-xs text-muted-foreground">
                  {sektorDipilih
                    ? `Menampilkan saham sektor “${sektorDipilih}” · klik ulang atau “Semua” untuk kosongkan`
                    : 'Klik potongan atau baris untuk memfilter saham'}
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-[1fr_1fr]">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={sektorAlokasi}
                        dataKey="nilai"
                        nameKey="sektor"
                        cx="50%"
                        cy="50%"
                        outerRadius={sektorDipilih ? 92 : 88}
                        label={(entry) => String(entry.sektor ?? '')}
                        onClick={(entry: unknown) => {
                          const nama = (entry as { sektor?: string } | { payload?: { sektor?: string } }) as {
                            sektor?: string;
                            payload?: { sektor?: string };
                          };
                          const klik = nama.sektor ?? nama.payload?.sektor ?? null;
                          setSektorDipilih((prev) => (prev === klik ? null : klik ?? null));
                        }}
                        className="cursor-pointer focus:outline-none"
                      >
                        {sektorAlokasi.map((s) => (
                          <Cell
                            key={s.sektor}
                            fill={colorSektor(s.sektor)}
                            opacity={sektorDipilih && sektorDipilih !== s.sektor ? 0.25 : 1}
                          />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => formatRupiahCompact(Number(value))} />
                      <Legend
                        wrapperStyle={{ fontSize: 11 }}
                        onClick={(entry) => {
                          const klik = String((entry as { dataKey?: unknown }).dataKey ?? '');
                          if (!klik) return;
                          setSektorDipilih((prev) => (prev === klik ? null : klik));
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="px-3 py-2.5">Sektor</th>
                        <th className="px-3 py-2.5 text-right">Saham</th>
                        <th className="px-3 py-2.5 text-right">Nilai</th>
                        <th className="px-3 py-2.5 text-right">Bobot</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sektorAlokasi.map((s) => (
                        <tr
                          key={s.sektor}
                          onClick={() =>
                            setSektorDipilih((prev) => (prev === s.sektor ? null : s.sektor))
                          }
                          className={cn(
                            'cursor-pointer border-b last:border-0 transition',
                            sektorDipilih === s.sektor
                              ? 'bg-primary/10'
                              : 'hover:bg-muted/50',
                          )}
                          aria-pressed={sektorDipilih === s.sektor}
                        >
                          <td className="px-3 py-2.5 font-medium">
                            <span
                              className="mr-2 inline-block h-2.5 w-2.5 rounded-sm"
                              style={{ backgroundColor: colorSektor(s.sektor) }}
                              aria-hidden="true"
                            />
                            {s.sektor}
                          </td>
                          <td className="angka px-3 py-2.5 text-right">{formatAngka(s.jumlah)}</td>
                          <td className="angka px-3 py-2.5 text-right">{formatRupiah(s.nilai)}</td>
                          <td className="angka px-3 py-2.5 text-right">{formatPersen(s.bobot, { decimals: 1 })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sektorDipilih ? (
                    <button
                      type="button"
                      onClick={() => setSektorDipilih(null)}
                      className="mt-3 h-8 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
                    >
                      Tampilkan semua sektor
                    </button>
                  ) : null}
                </div>
              </div>
            </section>

            <section className="rounded-lg border bg-card p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Alokasi per Broker</h2>
                <span className="text-xs text-muted-foreground">Berdasarkan nilai pasar saat ini</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-[1fr_1fr]">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={brokers} layout="vertical" margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.35} />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v: number) => formatRupiahCompact(v)}
                        width={70}
                      />
                      <YAxis
                        type="category"
                        dataKey="nama"
                        width={140}
                        tick={{ fontSize: 11 }}
                        interval={0}
                      />
                      <Tooltip formatter={(value) => formatRupiah(Number(value))} />
                      <Bar dataKey="nilai" name="Nilai Pasar" radius={[0, 4, 4, 0]}>
                        {brokers.map((_, index) => (
                          <Cell key={`broker-${index}`} fill={PALETTE[index % PALETTE.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="px-3 py-2.5">Broker</th>
                        <th className="px-3 py-2.5 text-right">Lembar</th>
                        <th className="px-3 py-2.5 text-right">Nilai</th>
                        <th className="px-3 py-2.5 text-right">P/L</th>
                        <th className="px-3 py-2.5 text-right">Bobot</th>
                      </tr>
                    </thead>
                    <tbody>
                      {brokers.map((b, index) => (
                        <tr key={b.id} className="border-b last:border-0">
                          <td className="px-3 py-2.5 font-medium">
                            <span
                              className="mr-2 inline-block h-2.5 w-2.5 rounded-sm"
                              style={{ backgroundColor: PALETTE[index % PALETTE.length] }}
                              aria-hidden="true"
                            />
                            {b.nama}
                          </td>
                          <td className="angka px-3 py-2.5 text-right">{formatLot(b.lembar)}</td>
                          <td className="angka px-3 py-2.5 text-right">{formatRupiah(b.nilai)}</td>
                          <td className={cn('angka px-3 py-2.5 text-right', warnaPL(b.pl))}>
                            {tandaPL(b.pl)}
                            {formatRupiah(Math.abs(b.pl))}
                          </td>
                          <td className="angka px-3 py-2.5 text-right">{formatPersen(b.bobot, { decimals: 1 })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </div>

          <section className="overflow-x-auto rounded-lg border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <h2 className="text-sm font-semibold">
                Posisi Saham
                {sektorDipilih ? (
                  <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    Sektor: {sektorDipilih}
                  </span>
                ) : null}
              </h2>
              <span className="text-xs text-muted-foreground">
                FIFO · {formatAngka(posisiTersaring.length)} dari {formatAngka(posisi.length)} posisi ·
                klik baris untuk rincian
              </span>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3">Saham</th>
                  <th className="px-4 py-3">Broker</th>
                  <th className="px-4 py-3">Sektor</th>
                  <th className="px-4 py-3 text-right">Lembar</th>
                  <th className="px-4 py-3 text-right">Avg Cost</th>
                  <th className="px-4 py-3 text-right">Harga</th>
                  <th className="px-4 py-3 text-right">Nilai Pasar</th>
                  <th className="px-4 py-3 text-right">Unrealized P/L</th>
                  <th className="px-4 py-3 text-right">Bobot</th>
                </tr>
              </thead>
              <tbody>
                {posisiTersaring.map((p) => {
                  const key = `${p.sekuritas_id}-${p.kode_saham}`;
                  const terpilih = sahamDipilih === key;
                  const stok = posisi.find((x) => `${x.sekuritas_id}-${x.kode_saham}` === key);
                  return (
                    <Fragment key={key}>
                      <tr
                        onClick={() => setSahamDipilih((prev) => (prev === key ? null : key))}
                        className={cn(
                          'cursor-pointer border-b last:border-0 transition',
                          terpilih ? 'bg-primary/10' : 'hover:bg-muted/50',
                        )}
                        aria-pressed={terpilih}
                      >
                        <td className="px-4 py-3">
                          <span className="font-semibold">{p.kode_saham}</span>
                          {p.nama_saham ? (
                            <span className="ml-2 text-xs text-muted-foreground">{p.nama_saham}</span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">{p.broker_nama}</td>
                        <td className="px-4 py-3">{p.sektor?.trim() || 'Lainnya'}</td>
                        <td className="px-4 py-3 text-right angka">{formatLot(p.lembar)}</td>
                        <td className="px-4 py-3 text-right angka">{formatRupiah(p.avg_cost)}</td>
                        <td className="px-4 py-3 text-right angka">{formatRupiah(p.harga_pakai)}</td>
                        <td className="px-4 py-3 text-right angka font-semibold">{formatRupiah(p.nilai_pasar)}</td>
                        <td className={cn('px-4 py-3 text-right angka', warnaPL(p.unrealized_pl))}>
                          {tandaPL(p.unrealized_pl)}
                          {formatRupiah(Math.abs(p.unrealized_pl))}
                          <span className="ml-1 text-xs text-muted-foreground">
                            ({formatPersen(p.unrealized_pl_pct, { signed: true })})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right angka">{formatPersen(p.bobot_pct, { decimals: 1 })}</td>
                      </tr>
                      {terpilih && stok ? (
                        <tr className="border-b border-primary/20 bg-primary/5">
                          <td colSpan={9} className="px-4 py-3">
                            <div className="grid gap-3 text-sm sm:grid-cols-3">
                              <div>
                                <p className="text-xs uppercase tracking-wider text-muted-foreground">
                                  Total Modal Beli
                                </p>
                                <p className="angka font-semibold">{formatRupiah(stok.total_modal_beli)}</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Avg cost {formatRupiah(stok.avg_cost)}/lembar
                                </p>
                              </div>
                              <div>
                                <p className="text-xs uppercase tracking-wider text-muted-foreground">
                                  Realized P/L (sudah dicatat)
                                </p>
                                <p className={cn('angka font-semibold', warnaPL(stok.realized_pl))}>
                                  {tandaPL(stok.realized_pl)}
                                  {formatRupiah(Math.abs(stok.realized_pl))}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs uppercase tracking-wider text-muted-foreground">
                                  Rencana aktif
                                </p>
                                {stok.target || stok.stop ? (
                                  <p className="angka">
                                    Target jual{' '}
                                    {stok.target ? formatRupiah(stok.target) : '—'} · Stop loss{' '}
                                    {stok.stop ? formatRupiah(stok.stop) : '—'}
                                  </p>
                                ) : (
                                  <p className="text-muted-foreground">Belum ada rencana target/stop.</p>
                                )}
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Sumber harga: {stok.sumber_harga}
                                  {stok.tanggal_harga
                                    ? ` · ${formatTanggal(stok.tanggal_harga, 'short')}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </section>

          <p className="text-xs text-muted-foreground">
            TWR mengurangi efek setoran/penarikan dan direfersi ke IHSG (benchmark_ihsg). Nilai
            portofolio berubah mengikuti harga terakhir (sumber: manual/EOD/fallback). Snapshot
            dibangun harian oleh cron.
          </p>
        </div>
      )}
    </div>
  );
}