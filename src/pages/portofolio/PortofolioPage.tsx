import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { EmptyState } from '@/components/feedback/EmptyState';
import { formatRupiah, formatPersen, formatLot, warnaPL, tandaPL } from '@/lib/format';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';

export function PortofolioPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.portofolio(),
    queryFn: () => api.portofolio(),
  });

  const COLORS = ['#2563EB', '#16A34A', '#DC2626', '#D97706', '#64748B'];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Portofolio</h1>
        <p className="text-sm text-muted-foreground">Posisi saham terbuka berdasarkan FIFO.</p>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : error ? (
        <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />
      ) : (data?.posisi.length ?? 0) === 0 ? (
        <EmptyState title="Portofolio kosong" description="Belum ada posisi saham aktif." />
      ) : (
        <div className="space-y-6">
          <div className="rounded-lg border bg-card p-6 shadow-card">
            <div className="flex justify-between items-end">
              <div>
                <p className="text-sm text-muted-foreground">Nilai Pasar Total</p>
                <p className="angka text-3xl font-bold">{formatRupiah(data!.total_nilai_pasar)}</p>
              </div>
              <div className="text-right">
                <p className="text-sm text-muted-foreground">Total Modal</p>
                <p className="angka text-lg font-semibold">{formatRupiah(data!.total_modal)}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="h-64 rounded-lg border bg-card p-4 shadow-sm">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data!.posisi}
                    dataKey="nilai_pasar"
                    nameKey="kode_saham"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    label
                  >
                    {data!.posisi.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => formatRupiah(value)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
            
            <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="px-4 py-3">Saham</th>
                    <th className="px-4 py-3 text-right">Lot</th>
                    <th className="px-4 py-3 text-right">Market</th>
                    <th className="px-4 py-3 text-right">P/L</th>
                  </tr>
                </thead>
                <tbody>
                  {data!.posisi.map((p) => (
                    <tr key={`${p.sekuritas_id}-${p.kode_saham}`} className="border-b last:border-0 hover:bg-muted/50">
                      <td className="px-4 py-3 font-medium">{p.kode_saham}</td>
                      <td className="px-4 py-3 text-right angka">{formatLot(p.lembar)}</td>
                      <td className="px-4 py-3 text-right angka">{formatRupiah(p.nilai_pasar)}</td>
                      <td className={cn('px-4 py-3 text-right angka', warnaPL(p.unrealized_pl))}>
                        {tandaPL(p.unrealized_pl)}{formatPersen(Math.abs(p.unrealized_pl_pct))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function cn(...args: unknown[]) {
  return args.filter(Boolean).join(' ');
}
