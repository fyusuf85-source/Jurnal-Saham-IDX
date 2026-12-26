import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download } from 'lucide-react';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import {
  formatAngka,
  formatPersen,
  formatRupiah,
  formatRupiahCompact,
  formatTanggalInput,
  warnaPL,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SkorDisiplinResponse } from '@/types/domain';

function hariIni(): string {
  return formatTanggalInput(new Date());
}

function awalTahun(): string {
  return formatTanggalInput(new Date(new Date().getFullYear(), 0, 1));
}

function awalBulan(): string {
  const now = new Date();
  return formatTanggalInput(new Date(now.getFullYear(), now.getMonth(), 1));
}

function tahunLalu(): { mulai: string; sampai: string } {
  const year = new Date().getFullYear() - 1;
  return {
    mulai: `${year}-01-01`,
    sampai: `${year}-12-31`,
  };
}

export function LaporanPage() {
  const [periode, setPeriode] = useState(() => ({
    mulai: awalTahun(),
    sampai: hariIni(),
  }));
  const [sekuritasId, setSekuritasId] = useState<string | null>(null);

  const periodeValid = Boolean(
    periode.mulai && periode.sampai && periode.mulai <= periode.sampai,
  );

  const brokersQ = useQuery({
    queryKey: queryKeys.sekuritas(),
    queryFn: async () => {
      const { data, error } = await supabase!.from('sekuritas').select('*').order('nama');
      if (error) throw error;
      return data;
    },
  });

  const realizedQ = useQuery({
    queryKey: queryKeys.realized(periode.mulai, periode.sampai, sekuritasId),
    enabled: periodeValid,
    queryFn: () => api.realizedPeriode(periode.mulai, periode.sampai, sekuritasId),
  });

  const bandingQ = useQuery({
    queryKey: queryKeys.perbandingan(periode.mulai, periode.sampai),
    enabled: periodeValid,
    queryFn: () => api.perbandinganBroker(periode.mulai, periode.sampai),
  });

  const skorQ = useQuery({
    queryKey: queryKeys.skor(periode.mulai, periode.sampai),
    enabled: periodeValid,
    queryFn: () => api.skorDisiplin(periode.mulai, periode.sampai),
  });

  const alasanQ = useQuery({
    queryKey: queryKeys.winRateAlasan(periode.mulai, periode.sampai),
    enabled: periodeValid,
    queryFn: () => api.winRatePerAlasan(periode.mulai, periode.sampai),
  });

  const rows = realizedQ.data ?? [];
  const totals = rows.reduce(
    (acc, row) => ({
      trade: acc.trade + row.jumlah_trade,
      lembar: acc.lembar + row.total_lembar,
      win: acc.win + row.win_count,
      loss: acc.loss + row.loss_count,
      realized: acc.realized + Number(row.total_realized),
      korporasi: acc.korporasi + Number(row.total_realized_korporasi),
      gabungan: acc.gabungan + Number(row.total_realized_gabungan),
      hari: acc.hari + Number(row.avg_holding_days ?? 0) * row.total_lembar,
    }),
    { trade: 0, lembar: 0, win: 0, loss: 0, realized: 0, korporasi: 0, gabungan: 0, hari: 0 },
  );

  const winRate =
    totals.win + totals.loss > 0 ? (totals.win / (totals.win + totals.loss)) * 100 : null;
  const avgHolding = totals.lembar > 0 ? totals.hari / totals.lembar : null;

  const chartData = [...rows]
    .sort((a, b) => Number(b.total_realized_gabungan) - Number(a.total_realized_gabungan))
    .slice(0, 10)
    .map((row) => ({
      kode: row.kode_saham,
      nilai: Number(row.total_realized_gabungan),
    }));

  function unduhPdf() {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const namaFile = `laporan-realized-${periode.mulai}-sampai-${periode.sampai}.pdf`;

    doc.setFontSize(16);
    doc.text('Laporan Realized P/L', 14, 18);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
      `Periode ${periode.mulai} s.d. ${periode.sampai} · Dibuat ${new Date().toLocaleString('id-ID')}`,
      14,
      26,
    );

    const ringkasan = [
      ['Realized Jual', formatRupiah(totals.realized, { signed: true })],
      ['Korporasi', formatRupiah(totals.korporasi, { signed: true })],
      ['Total Gabungan', formatRupiah(totals.gabungan, { signed: true })],
      ['Trade', `${formatAngka(totals.trade)} (${formatAngka(totals.win)} win / ${formatAngka(totals.loss)} loss)`],
      ['Win Rate', winRate === null ? '—' : formatPersen(winRate)],
      ['Avg Holding', avgHolding === null ? '—' : `${formatAngka(avgHolding, 1)} hari`],
    ];

    (doc as unknown as { autoTable: (o: Record<string, unknown>) => void }).autoTable({
      startY: 32,
      head: [['Metrik', 'Nilai']],
      body: ringkasan,
      theme: 'grid',
      headStyles: { fillColor: [37, 99, 235] },
      margin: { left: 14, right: 14 },
    });

    const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.text('Realized per Saham (10 terbesar)', 14, y + 10);

    const tabelSaham = [...rows]
      .sort((a, b) => Number(b.total_realized_gabungan) - Number(a.total_realized_gabungan))
      .slice(0, 10)
      .map((row) => [
        row.kode_saham,
        formatAngka(row.jumlah_trade),
        formatAngka(row.total_lembar),
        `${formatAngka(row.win_count)} / ${formatAngka(row.loss_count)}`,
        formatRupiah(row.total_realized, { signed: true }),
        formatRupiah(row.total_realized_gabungan, { signed: true }),
      ]);

    (doc as unknown as { autoTable: (o: Record<string, unknown>) => void }).autoTable({
      startY: y + 14,
      head: [['Saham', 'Trade', 'Lembar', 'Win/Loss', 'Realized Jual', 'Gabungan']],
      body: tabelSaham,
      theme: 'striped',
      headStyles: { fillColor: [37, 99, 235] },
      margin: { left: 14, right: 14 },
    });

    doc.save(namaFile);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Laporan & Evaluasi</h1>
          <p className="text-sm text-muted-foreground">
            Realized P/L jual dan kompensasi aksi korporasi per periode.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block w-full sm:w-52">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Broker
            </span>
            <select
              value={sekuritasId ?? ''}
              onChange={(e) => setSekuritasId(e.target.value || null)}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">Semua Broker</option>
              {brokersQ.data?.map((broker) => (
                <option key={broker.id} value={broker.id}>
                  {broker.nama}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={unduhPdf}
            disabled={rows.length === 0}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh PDF
          </button>
        </div>
      </div>

      <div className="rounded-lg border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Mulai
            </span>
            <input
              type="date"
              value={periode.mulai}
              onChange={(e) => setPeriode((p) => ({ ...p, mulai: e.target.value }))}
              className="h-10 rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Sampai
            </span>
            <input
              type="date"
              value={periode.sampai}
              onChange={(e) => setPeriode((p) => ({ ...p, sampai: e.target.value }))}
              className="h-10 rounded-md border bg-background px-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
          </label>
          <div className="flex flex-wrap gap-2 pb-0.5">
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
        </div>
        {!periodeValid && (
          <p className="mt-3 text-sm text-loss">Tanggal mulai tidak boleh melebihi tanggal sampai.</p>
        )}
      </div>

      <SkorDisiplinCard
        data={skorQ.data}
        isLoading={skorQ.isLoading}
        error={skorQ.error as Error | null}
        onRetry={() => void skorQ.refetch()}
        periodeValid={periodeValid}
      />

      {realizedQ.isLoading || bandingQ.isLoading ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      ) : realizedQ.error ? (
        <ErrorState
          message={(realizedQ.error as Error).message}
          onRetry={() => void realizedQ.refetch()}
        />
      ) : bandingQ.error ? (
        <ErrorState
          message={(bandingQ.error as Error).message}
          onRetry={() => void bandingQ.refetch()}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Realized Jual
              </p>
              <p className={cn('angka mt-1 text-xl font-semibold', warnaPL(totals.realized))}>
                {formatRupiah(totals.realized, { signed: true })}
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Korporasi
              </p>
              <p className={cn('angka mt-1 text-xl font-semibold', warnaPL(totals.korporasi))}>
                {formatRupiah(totals.korporasi, { signed: true })}
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Total Gabungan
              </p>
              <p className={cn('angka mt-1 text-xl font-semibold', warnaPL(totals.gabungan))}>
                {formatRupiah(totals.gabungan, { signed: true })}
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Win Rate
              </p>
              <p className="angka mt-1 text-xl font-semibold">
                {winRate === null ? '—' : formatPersen(winRate)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatAngka(totals.trade)} trade · {formatAngka(totals.win)} win ·{' '}
                {formatAngka(totals.loss)} loss
              </p>
            </div>
          </div>

          {rows.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="Belum ada realized pada periode ini"
              description="Laporan akan terisi setelah ada transaksi jual atau kompensasi pecahan aksi korporasi."
            />
          ) : (
            <>
              <div className="grid gap-6 lg:grid-cols-5">
                <div className="rounded-lg border bg-card p-4 shadow-sm lg:col-span-3">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Realized per Saham</h2>
                    <span className="text-xs text-muted-foreground">10 terbesar</span>
                  </div>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.35} />
                        <XAxis dataKey="kode" tick={{ fontSize: 12 }} interval={0} />
                        <YAxis
                          tick={{ fontSize: 11 }}
                          tickFormatter={(value) => formatRupiahCompact(Number(value))}
                          width={72}
                        />
                        <Tooltip
                          formatter={(value: number) => formatRupiah(Number(value), { signed: true })}
                          labelFormatter={(label) => `Saham ${label}`}
                        />
                        <Bar dataKey="nilai" name="Realized" radius={[4, 4, 0, 0]}>
                          {chartData.map((item) => (
                            <Cell
                              key={item.kode}
                              fill={item.nilai >= 0 ? '#16A34A' : '#DC2626'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-lg border bg-card p-4 shadow-sm lg:col-span-2">
                  <h2 className="mb-3 text-sm font-semibold">Perbandingan Broker</h2>
                  <div className="space-y-3">
                    {bandingQ.data?.sekuritas.length ? (
                      bandingQ.data.sekuritas.map((broker) => (
                        <div key={broker.sekuritas_id} className="rounded-md border p-3">
                          <div className="flex items-center justify-between gap-3">
                            <p className="truncate text-sm font-medium">{broker.nama}</p>
                            <span className={cn('angka text-sm font-semibold', warnaPL(broker.realized_pl))}>
                              {formatRupiah(broker.realized_pl, { signed: true })}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            <span>Porto {formatRupiah(broker.nilai_porto)}</span>
                            <span>Kas {formatRupiah(broker.nilai_kas)}</span>
                            <span>TWR {broker.twr_pct === null ? '—' : formatPersen(broker.twr_pct)}</span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">Belum ada data broker.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border bg-card shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                  <div>
                    <h2 className="text-sm font-semibold">Win Rate per Alasan</h2>
                    <p className="text-xs text-muted-foreground">
                      Membandingkan kualitas keputusan, bukan sekadar hasil.
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {alasanQ.data?.reduce((sum, row) => sum + row.jumlah_trade, 0) ?? 0} trade
                  </span>
                </div>
                {alasanQ.isLoading ? (
                  <div className="p-4">
                    <Skeleton className="h-24 w-full" />
                  </div>
                ) : alasanQ.error ? (
                  <div className="p-4">
                    <ErrorState
                      message={(alasanQ.error as Error).message}
                      onRetry={() => void alasanQ.refetch()}
                    />
                  </div>
                ) : (alasanQ.data?.length ?? 0) === 0 ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">
                    Belum ada transaksi jual dengan alasan pada periode ini.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                          <th className="px-4 py-2.5">Alasan</th>
                          <th className="px-4 py-2.5 text-right">Trade</th>
                          <th className="px-4 py-2.5 text-right">Win Rate</th>
                          <th className="px-4 py-2.5 text-right">Avg Return</th>
                          <th className="px-4 py-2.5 text-right">Total Realized</th>
                        </tr>
                      </thead>
                      <tbody>
                        {alasanQ.data!.map((row) => (
                          <tr
                            key={row.alasan}
                            className="border-b last:border-0 hover:bg-muted/50"
                          >
                            <td className="px-4 py-2.5 font-medium">
                              {ALASAN_LABEL[row.alasan] ?? row.alasan}
                            </td>
                            <td className="angka px-4 py-2.5 text-right">
                              {formatAngka(row.jumlah_trade)}
                            </td>
                            <td className="angka px-4 py-2.5 text-right">
                              {row.win_rate === null ? '—' : formatPersen(row.win_rate)}
                            </td>
                            <td
                              className={cn(
                                'angka px-4 py-2.5 text-right',
                                warnaPL(row.avg_return_pct),
                              )}
                            >
                              {row.avg_return_pct === null
                                ? '—'
                                : formatPersen(row.avg_return_pct, { signed: true })}
                            </td>
                            <td
                              className={cn(
                                'angka px-4 py-2.5 text-right font-semibold',
                                warnaPL(row.total_realized),
                              )}
                            >
                              {formatRupiah(row.total_realized, { signed: true })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3">Saham</th>
                      <th className="px-4 py-3 text-right">Trade</th>
                      <th className="px-4 py-3 text-right">Lembar</th>
                      <th className="px-4 py-3 text-right">Win / Loss</th>
                      <th className="px-4 py-3 text-right">Win Rate</th>
                      <th className="px-4 py-3 text-right">Avg Hari</th>
                      <th className="px-4 py-3 text-right">Realized Jual</th>
                      <th className="px-4 py-3 text-right">Korporasi</th>
                      <th className="px-4 py-3 text-right">Gabungan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.kode_saham} className="border-b last:border-0 hover:bg-muted/50">
                        <td className="px-4 py-3 font-semibold">{row.kode_saham}</td>
                        <td className="angka px-4 py-3 text-right">{formatAngka(row.jumlah_trade)}</td>
                        <td className="angka px-4 py-3 text-right">{formatAngka(row.total_lembar)}</td>
                        <td className="angka px-4 py-3 text-right">
                          {formatAngka(row.win_count)} / {formatAngka(row.loss_count)}
                        </td>
                        <td className="angka px-4 py-3 text-right">
                          {row.win_rate === null ? '—' : formatPersen(row.win_rate)}
                        </td>
                        <td className="angka px-4 py-3 text-right">
                          {row.avg_holding_days === null ? '—' : formatAngka(row.avg_holding_days, 1)}
                        </td>
                        <td className={cn('angka px-4 py-3 text-right', warnaPL(row.total_realized))}>
                          {formatRupiah(row.total_realized, { signed: true })}
                        </td>
                        <td
                          className={cn(
                            'angka px-4 py-3 text-right',
                            warnaPL(row.total_realized_korporasi),
                          )}
                        >
                          {formatRupiah(row.total_realized_korporasi, { signed: true })}
                        </td>
                        <td
                          className={cn(
                            'angka px-4 py-3 text-right font-semibold',
                            warnaPL(row.total_realized_gabungan),
                          )}
                        >
                          {formatRupiah(row.total_realized_gabungan, { signed: true })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-xs text-muted-foreground">
                Avg hari {avgHolding === null ? '—' : `${formatAngka(avgHolding, 1)} hari`} · Realized
                gabungan = hasil jual + kompensasi pecahan aksi korporasi.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}

const KOMPONEN_SKOR: Array<{
  key: keyof SkorDisiplinResponse['komponen'];
  label: string;
  bobot: number;
}> = [
  { key: 'kepatuhan_rencana', label: 'Kepatuhan rencana', bobot: 40 },
  { key: 'kelengkapan_alasan', label: 'Kelengkapan alasan', bobot: 30 },
  { key: 'ketepatan_mencatat', label: 'Ketepatan mencatat', bobot: 20 },
  { key: 'evaluasi_rencana', label: 'Evaluasi rencana', bobot: 10 },
];

const LEVEL_EMOJI: Record<string, string> = {
  Semai: '🌱',
  Bertumbuh: '🌿',
  Terlatih: '🎯',
  Otodisiplin: '💎',
  'Skor awal': '🌱',
};

const ALASAN_LABEL: Record<string, string> = {
  teknikal: 'Teknikal',
  fundamental: 'Fundamental',
  ambil_untung: 'Ambil untung',
  cut_loss: 'Cut loss',
  fomo: 'FOMO',
  rebalancing: 'Rebalancing',
  lainnya: 'Lainnya',
  tanpa_alasan: 'Tanpa alasan',
};

function SkorDisiplinCard({
  data,
  isLoading,
  error,
  onRetry,
  periodeValid,
}: {
  data?: SkorDisiplinResponse;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  periodeValid: boolean;
}) {
  if (!periodeValid) return null;

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Skor Disiplin</h2>
          <p className="text-xs text-muted-foreground">
            Mengukur proses, bukan hasil. Cut loss sesuai rencana tetap bernilai.
          </p>
        </div>
        {data && (
          <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            {data.confidence === 'high'
              ? 'Data stabil'
              : data.confidence === 'medium'
                ? 'Cukup stabil'
                : 'Data awal'}
          </span>
        )}
      </div>

      {isLoading ? (
        <Skeleton className="mt-3 h-32 w-full" />
      ) : error ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/30 p-3">
          <p className="text-xs text-muted-foreground">{error.message}</p>
          <button
            type="button"
            onClick={onRetry}
            className="text-xs font-medium text-primary"
          >
            Coba lagi
          </button>
        </div>
      ) : data ? (
        <div className="mt-3 grid gap-4 lg:grid-cols-[170px_1fr]">
          <div className="rounded-md border bg-muted/20 p-3">
            <p className="angka text-3xl font-bold tracking-tight">
              {data.skor === null ? '—' : formatAngka(data.skor, 1)}
              <span className="text-sm font-medium text-muted-foreground"> /100</span>
            </p>
            <p className="mt-1 text-sm font-semibold">
              {LEVEL_EMOJI[data.level] ?? '🌱'} {data.level}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatAngka(data.sample_size)} transaksi pada periode ini
            </p>
            {data.pesan && (
              <p className="mt-2 rounded bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-700">
                {data.pesan}
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {KOMPONEN_SKOR.map((item) => {
                const komponen = data.komponen[item.key];
                return (
                  <div key={item.key}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground">{item.label}</span>
                      <span className="angka font-semibold">
                        {komponen
                          ? `${formatPersen(komponen.nilai * 100, { decimals: 0 })}`
                          : '—'}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          !komponen
                            ? 'bg-muted-foreground/20'
                            : komponen.nilai >= 0.8
                              ? 'bg-profit'
                              : komponen.nilai >= 0.5
                                ? 'bg-primary'
                                : 'bg-amber-500',
                        )}
                        style={{ width: `${komponen ? komponen.nilai * 100 : 0}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {komponen
                        ? `Bobot ${item.bobot}% · ${komponen.pembilang}/${komponen.penyebut}`
                        : `Bobot ${item.bobot}% · belum ada data`}
                    </p>
                  </div>
                );
              })}
            </div>
            <p className="rounded-md bg-primary/5 px-3 py-2 text-xs text-foreground">
              {data.saran}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
