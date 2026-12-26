import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Download, Moon, Plus, Save, Sun, Trash2 } from 'lucide-react';
import { useTheme } from '@/app/contexts';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/app/contexts';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { formatTanggalWaktu } from '@/lib/format';
import { sanitasiNamaFile, unduhBlob } from '@/lib/csv';
import type { Sekuritas } from '@/types/domain';
import { DAFTAR_TABEL_CSV, unduhCsvTabel, type KelompokTabelCsv } from './backupCsv';

const KELOMPOK_TABEL: KelompokTabelCsv[] = ['Sumber', 'Turunan', 'Master'];

function kunciBackupTerakhir(userId: string) {
  return `jurnal-saham.backup-terakhir.${userId}`;
}

function downloadJson(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  unduhBlob(sanitasiNamaFile(name), blob);
}

export function PengaturanPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const qc = useQueryClient();
  const [nama, setNama] = useState<string | null>(null);
  const [newBroker, setNewBroker] = useState({ nama: '', fee_beli: '0.15', fee_jual: '0.25' });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tabelCsv, setTabelCsv] = useState(DAFTAR_TABEL_CSV[0].key);
  const [lastBackup, setLastBackup] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    try {
      setLastBackup(localStorage.getItem(kunciBackupTerakhir(user.id)));
    } catch {
      setLastBackup(null);
    }
  }, [user?.id]);

  const profileQ = useQuery({
    queryKey: queryKeys.profil(user?.id ?? null),
    enabled: Boolean(supabase && user),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('profiles')
        .select('*')
        .eq('user_id', user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as { nama: string | null; modal_disetor_cache: number } | null;
    },
  });

  const brokersQ = useQuery({
    queryKey: queryKeys.sekuritas(),
    enabled: Boolean(supabase && user),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('sekuritas')
        .select('*')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as Sekuritas[];
    },
  });

  const saveProfile = useMutation({
    mutationFn: async () => {
      const value = (nama ?? profileQ.data?.nama ?? '').trim();
      const { error } = await supabase!
        .from('profiles')
        .update({ nama: value || null })
        .eq('user_id', user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setMsg('Profil disimpan.');
      setErr(null);
      void qc.invalidateQueries({ queryKey: queryKeys.profil(user?.id ?? null) });
    },
    onError: (e: Error) => {
      setErr(e.message);
      setMsg(null);
    },
  });

  const addBroker = useMutation({
    mutationFn: async () => {
      const payload = {
        user_id: user!.id,
        nama: newBroker.nama.trim(),
        fee_beli: Number(newBroker.fee_beli) / 100,
        fee_jual: Number(newBroker.fee_jual) / 100,
      };
      const { error } = await supabase!.from('sekuritas').insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      setNewBroker({ nama: '', fee_beli: '0.15', fee_jual: '0.25' });
      setMsg('Broker ditambahkan.');
      setErr(null);
      void qc.invalidateQueries({ queryKey: queryKeys.sekuritas() });
    },
    onError: (e: Error) => {
      setErr(e.message.includes('duplicate') ? 'Nama broker sudah dipakai.' : e.message);
      setMsg(null);
    },
  });

  const deleteBroker = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase!.from('sekuritas').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      setMsg('Broker dihapus.');
      setErr(null);
      void qc.invalidateQueries({ queryKey: queryKeys.sekuritas() });
    },
    onError: (e: Error) => {
      setErr(
        e.message.includes('violates') || e.message.includes('foreign key')
          ? 'Broker tidak bisa dihapus karena sudah punya data transaksi/lot.'
          : e.message,
      );
      setMsg(null);
    },
  });

  const exportBackup = useMutation({
    mutationFn: async () => {
      const data = await api.exportJson();
      downloadJson(`jurnal-saham-backup-${new Date().toISOString().slice(0, 10)}.json`, data);
      return data;
    },
    onSuccess: (data) => {
      const exported = (data as { exported_at?: string }).exported_at;
      const stamp = exported ?? new Date().toISOString();
      if (user?.id) {
        try {
          localStorage.setItem(kunciBackupTerakhir(user.id), stamp);
        } catch {
          // Penyimpanan lokal penuh/diblokir: tanggal backup terakhir tidak tersimpan.
        }
      }
      setLastBackup(stamp);
      setMsg(`Backup JSON diunduh${exported ? ` (${formatTanggalWaktu(exported)})` : ''}.`);
      setErr(null);
    },
    onError: (e: Error) => {
      setErr(e.message);
      setMsg(null);
    },
  });

  const exportCsv = useMutation({
    mutationFn: async () => {
      const tabel = DAFTAR_TABEL_CSV.find((t) => t.key === tabelCsv);
      if (!tabel) throw new Error('Tabel CSV tidak dikenal.');
      return unduhCsvTabel(supabase!, tabel);
    },
    onSuccess: (hasil) => {
      const tabel = DAFTAR_TABEL_CSV.find((t) => t.key === tabelCsv);
      if (hasil.baris === 0) {
        setMsg(`Tabel ${tabel?.label ?? tabelCsv} belum memiliki data untuk diekspor.`);
      } else {
        setMsg(`CSV ${tabel?.label ?? tabelCsv} diunduh (${hasil.baris} baris).`);
      }
      setErr(null);
    },
    onError: (e: Error) => {
      setErr(`Gagal mengunduh CSV: ${e.message}`);
      setMsg(null);
    },
  });

  function onAddBroker(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (!newBroker.nama.trim()) {
      setErr('Nama broker wajib diisi.');
      return;
    }
    addBroker.mutate();
  }

  const profileName = nama ?? profileQ.data?.nama ?? '';

  const TEMA_LABEL: Record<Exclude<typeof theme, undefined>, string> = {
    light: 'Terang',
    dark: 'Gelap',
    system: 'Ikuti Sistem',
  };

  const TEMA_ICON: Record<Exclude<typeof theme, undefined>, JSX.Element> = {
    light: <Moon className="h-4 w-4" aria-hidden="true" />,
    dark: <Sun className="h-4 w-4" aria-hidden="true" />,
    system: <svg className="h-4 w-4" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3c4.97 0 9 4.03 9 9s-4.03 9-9 9-9-4.03-9-9 4.03-9 9-9z" fill="currentColor"/></svg>,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pengaturan</h1>
        <p className="text-sm text-muted-foreground">Profil, broker/sekuritas, fee default, tema, dan backup data.</p>
      </div>

      {msg ? (
        <p className="rounded-md border border-profit/20 bg-profit/5 px-3 py-2 text-sm text-profit" role="status">
          {msg}
        </p>
      ) : null}
      {err ? (
        <p className="rounded-md border border-loss/20 bg-loss/5 px-3 py-2 text-sm text-loss" role="alert">
          {err}
        </p>
      ) : null}

      <section className="rounded-lg border bg-card p-5 shadow-card">
        <h2 className="text-base font-semibold">Tema Tampilan</h2>
        <p className="mt-1 text-sm text-muted-foreground">Pilih warna tampilan aplikasi.</p>
        <div className="mt-4 flex gap-2">
          {(['light', 'dark', 'system'] as const).map((tema) => (
            <button
              key={tema}
              type="button"
              onClick={() => setTheme(tema)}
              aria-pressed={theme === tema}
              className={`flex min-h-10 items-center gap-2 rounded-md border px-3 py-2 text-sm transition ${theme === tema ? 'border-primary bg-primary/10 text-primary' : 'border-muted text-muted-foreground hover:bg-muted/50'}`}
            >
              {TEMA_ICON[tema]}
              <span>{TEMA_LABEL[tema]}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-5 shadow-card">
        <h2 className="text-base font-semibold">Profil</h2>
        <p className="mt-1 text-sm text-muted-foreground">Nama tampil di aplikasi. Email: {user?.email ?? '—'}</p>
        {profileQ.isLoading ? (
          <Skeleton className="mt-4 h-11 w-full max-w-md" />
        ) : profileQ.error ? (
          <div className="mt-4">
            <ErrorState message={(profileQ.error as Error).message} onRetry={() => void profileQ.refetch()} />
          </div>
        ) : (
          <div className="mt-4 flex max-w-md flex-col gap-3 sm:flex-row">
            <label className="block flex-1">
              <span className="mb-1.5 block text-sm font-medium">Nama</span>
              <input
                value={profileName}
                onChange={(e) => setNama(e.target.value)}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring"
                placeholder="Nama panggilan"
              />
            </label>
            <div className="sm:self-end">
              <button
                type="button"
                onClick={() => saveProfile.mutate()}
                disabled={saveProfile.isPending}
                className="inline-flex h-11 min-w-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {saveProfile.isPending ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-lg border bg-card p-5 shadow-card">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">Broker / Sekuritas</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Fee disimpan sebagai desimal (0.15% = 0.0015). Jangan hitung P/L di UI.
            </p>
          </div>
        </div>

        <form onSubmit={onAddBroker} className="mt-4 grid gap-3 rounded-md border bg-muted/20 p-4 md:grid-cols-[1fr_140px_140px_auto]">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Nama broker</span>
            <input
              value={newBroker.nama}
              onChange={(e) => setNewBroker((s) => ({ ...s, nama: e.target.value }))}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
              placeholder="Contoh: Ajaib Sekuritas"
              required
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Fee beli (%)</span>
            <input
              type="number"
              min="0"
              max="5"
              step="0.01"
              value={newBroker.fee_beli}
              onChange={(e) => setNewBroker((s) => ({ ...s, fee_beli: e.target.value }))}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Fee jual (%)</span>
            <input
              type="number"
              min="0"
              max="5"
              step="0.01"
              value={newBroker.fee_jual}
              onChange={(e) => setNewBroker((s) => ({ ...s, fee_jual: e.target.value }))}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
            />
          </label>
          <div className="md:self-end">
            <button
              type="submit"
              disabled={addBroker.isPending}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 md:w-auto"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {addBroker.isPending ? 'Menambah...' : 'Tambah'}
            </button>
          </div>
        </form>

        <div className="mt-4 overflow-x-auto">
          {brokersQ.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : brokersQ.error ? (
            <ErrorState message={(brokersQ.error as Error).message} onRetry={() => void brokersQ.refetch()} />
          ) : (brokersQ.data?.length ?? 0) === 0 ? (
            <p className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              Belum ada broker. Tambahkan broker sebelum mencatat transaksi.
            </p>
          ) : (
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-3 font-medium">Nama</th>
                  <th className="px-3 py-3 font-medium">Fee Beli</th>
                  <th className="px-3 py-3 font-medium">Fee Jual</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {brokersQ.data!.map((b) => (
                  <tr key={b.id} className="border-b last:border-0">
                    <td className="px-3 py-3 font-medium">{b.nama}</td>
                    <td className="angka px-3 py-3">{ (Number(b.fee_beli) * 100).toFixed(2) }%</td>
                    <td className="angka px-3 py-3">{ (Number(b.fee_jual) * 100).toFixed(2) }%</td>
                    <td className="px-3 py-3">
                      <span
                        className={
                          b.is_aktif
                            ? 'inline-flex rounded-full bg-profit/10 px-2 py-0.5 text-xs font-medium text-profit'
                            : 'inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground'
                        }
                      >
                        {b.is_aktif ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        aria-label={`Hapus ${b.nama}`}
                        onClick={() => {
                          setMsg(null);
                          setErr(null);
                          if (window.confirm(`Hapus broker \"${b.nama}\"? Gagal jika sudah ada data terkait.`)) {
                            deleteBroker.mutate(b.id);
                          }
                        }}
                        disabled={deleteBroker.isPending}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-loss/10 hover:text-loss disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-5 shadow-card">
        <h2 className="text-base font-semibold">Backup & Export</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Data ini milikmu. Backup rutin. Export JSON berisi data sumber (transaksi, arus dana,
          transfer, harga, master); posisi/lot/snapshot dihitung ulang saat restore/replay. File
          backup tidak memuat password, token, atau service key.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => exportBackup.mutate()}
            disabled={exportBackup.isPending}
            className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exportBackup.isPending ? 'Menyiapkan...' : 'Unduh JSON'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <label>
              <span className="sr-only">Pilih tabel untuk export CSV</span>
              <select
                value={tabelCsv}
                onChange={(e) => setTabelCsv(e.target.value)}
                className="h-11 rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
              >
                {KELOMPOK_TABEL.map((kelompok) => (
                  <optgroup key={kelompok} label={kelompok}>
                    {DAFTAR_TABEL_CSV.filter((t) => t.kelompok === kelompok).map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => exportCsv.mutate()}
              disabled={exportCsv.isPending}
              className="inline-flex h-11 items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted disabled:opacity-60"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exportCsv.isPending ? 'Mengekspor...' : 'Unduh CSV'}
            </button>
          </div>

          <Link
            to="/pengaturan/restore"
            className="inline-flex h-11 items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Panduan Restore
          </Link>
        </div>

        <p className="mt-4 text-sm" role="status">
          <span className="text-muted-foreground">Backup JSON terakhir: </span>
          <span className="font-medium">
            {lastBackup ? formatTanggalWaktu(lastBackup) : 'belum ada di perangkat ini'}
          </span>
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          Simpan file backup di cloud pribadi + lokal. Enkripsi ZIP dengan password bila disimpan di
          cloud publik, dan jangan mengirim backup lewat chat/email tanpa enkripsi. Setelah export,
          buka file dan pastikan jumlah transaksi masuk akal.
        </p>
      </section>
    </div>
  );
}
