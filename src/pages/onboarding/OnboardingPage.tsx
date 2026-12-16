import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Upload,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/app/providers';
import { profilLengkap, useProfil } from '@/app/useProfil';
import { queryKeys } from '@/lib/queryClient';
import { Skeleton } from '@/components/feedback/Skeleton';
import { formatTanggalInput } from '@/lib/format';
import type { Profile } from '@/types/domain';

interface BrokerDraft {
  key: string;
  nama: string;
  fee_beli: string;
  fee_jual: string;
  modal: string;
}

interface Draft {
  step: number;
  nama: string;
  brokers: BrokerDraft[];
}

interface BrokerPopuler {
  nama: string;
  fee_beli: string;
  fee_jual: string;
}

const BROKER_POPULER: BrokerPopuler[] = [
  { nama: 'Ajaib Sekuritas', fee_beli: '0.15', fee_jual: '0.25' },
  { nama: 'Stockbit Sekuritas', fee_beli: '0.15', fee_jual: '0.25' },
  { nama: 'Indo Premier Sekuritas (IPOT)', fee_beli: '0.15', fee_jual: '0.25' },
  { nama: 'Mirae Asset Sekuritas', fee_beli: '0.15', fee_jual: '0.25' },
  { nama: 'Mandiri Sekuritas', fee_beli: '0.18', fee_jual: '0.28' },
  { nama: 'BNI Sekuritas', fee_beli: '0.17', fee_jual: '0.27' },
  { nama: 'BRI Danareksa Sekuritas', fee_beli: '0.15', fee_jual: '0.25' },
  { nama: 'Phillip Sekuritas', fee_beli: '0.18', fee_jual: '0.28' },
  { nama: 'MNC Sekuritas', fee_beli: '0.15', fee_jual: '0.25' },
];

const LABEL_LANGKAH = ['Nama', 'Sekuritas', 'Modal Awal'];

function baruKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `b-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function kunciDraft(userId: string): string {
  return `jurnal-saham.onboarding.${userId}`;
}

function bacaDraft(userId: string): Draft {
  const kosong: Draft = { step: 1, nama: '', brokers: [] };
  try {
    const raw = localStorage.getItem(kunciDraft(userId));
    if (!raw) return kosong;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    const step =
      typeof parsed.step === 'number' && parsed.step >= 1 && parsed.step <= 3
        ? Math.floor(parsed.step)
        : 1;
    const nama = typeof parsed.nama === 'string' ? parsed.nama : '';
    const brokersMentah: unknown[] = Array.isArray(parsed.brokers)
      ? (parsed.brokers as unknown[])
      : [];
    const brokers: BrokerDraft[] = brokersMentah
      .filter(
        (b): b is Record<string, unknown> =>
          b !== null && typeof b === 'object' && typeof (b as Record<string, unknown>).nama === 'string',
      )
      .map((b) => ({
        key: typeof b.key === 'string' ? b.key : baruKey(),
        nama: String(b.nama ?? ''),
        fee_beli: typeof b.fee_beli === 'string' ? b.fee_beli : '0.15',
        fee_jual: typeof b.fee_jual === 'string' ? b.fee_jual : '0.25',
        modal: typeof b.modal === 'string' ? b.modal : '',
      }));
    return { step, nama, brokers };
  } catch {
    return kosong;
  }
}

function simpanDraft(userId: string, draft: Draft) {
  try {
    localStorage.setItem(kunciDraft(userId), JSON.stringify(draft));
  } catch {
    // localStorage penuh/diblokir: draft tidak tersimpan, onboarding tetap berjalan.
  }
}

function hapusDraft(userId: string) {
  try {
    localStorage.removeItem(kunciDraft(userId));
  } catch {
    // abaikan
  }
}

function feeValid(value: string): boolean {
  if (value.trim() === '') return false;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 5;
}

function modalValid(value: string): boolean {
  if (value.trim() === '') return true;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0;
}

export function OnboardingPage() {
  const { user, loading, configured, signOut } = useAuth();
  const profileQ = useProfil(user?.id ?? null, { enabled: Boolean(configured && user) });

  if (!configured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-md rounded-lg border bg-card p-6 shadow-card">
          <p className="text-sm text-muted-foreground">
            Supabase belum dikonfigurasi. Isi <code>VITE_SUPABASE_URL</code> dan{' '}
            <code>VITE_SUPABASE_ANON_KEY</code> di <code>.env.local</code>.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto flex min-h-screen max-w-2xl items-center px-4 py-10">
        <div className="w-full space-y-3 rounded-lg border bg-card p-6 shadow-card">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (profileQ.isLoading) {
    return (
      <div className="mx-auto flex min-h-screen max-w-2xl items-center px-4 py-10">
        <div className="w-full space-y-3 rounded-lg border bg-card p-6 shadow-card">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
    );
  }

  if (profileQ.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-md rounded-lg border bg-card p-6 shadow-card">
          <h1 className="text-lg font-semibold">Profil belum dapat dimuat</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Periksa koneksi internet Anda, lalu coba lagi.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void profileQ.refetch()}
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Coba lagi
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex h-11 items-center justify-center rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted"
            >
              Keluar
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profileQ.data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-md rounded-lg border bg-card p-6 shadow-card">
          <h1 className="text-lg font-semibold">Profil akun belum tersedia</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Profil dibuat otomatis oleh database saat user auth dibuat. Pastikan seluruh migration
            sudah dijalankan, lalu coba lagi.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void profileQ.refetch()}
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Coba lagi
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex h-11 items-center justify-center rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted"
            >
              Keluar
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <OnboardingWizard key={user.id} userId={user.id} profile={profileQ.data} />;
}

function OnboardingWizard({ userId, profile }: { userId: string; profile: Profile }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => bacaDraft(userId));
  const [stage, setStage] = useState<'wizard' | 'prompt'>('wizard');
  const [err, setErr] = useState<string | null>(null);
  const [manual, setManual] = useState({ nama: '', fee_beli: '0.15', fee_jual: '0.25' });

  useEffect(() => {
    if (stage === 'wizard') simpanDraft(userId, draft);
  }, [draft, stage, userId]);

  useEffect(() => {
    if (stage === 'wizard' && draft.nama.trim() === '' && profile.nama) {
      setDraft((d) => ({ ...d, nama: profile.nama ?? '' }));
    }
  }, [draft.nama, profile.nama, stage]);

  const simpan = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
      const namaFinal = draft.nama.trim();
      if (!namaFinal) throw new Error('Nama panggilan wajib diisi.');
      if (namaFinal.length > 80) throw new Error('Nama panggilan maksimal 80 karakter.');

      const bersih = draft.brokers.map((b) => ({
        nama: b.nama.trim(),
        fee_beli: b.fee_beli.trim(),
        fee_jual: b.fee_jual.trim(),
        modal: b.modal.trim(),
      }));
      const namaTerpakai = new Set<string>();
      for (const b of bersih) {
        if (!b.nama) throw new Error('Nama broker tidak boleh kosong.');
        const kunci = b.nama.toLowerCase();
        if (namaTerpakai.has(kunci)) {
          throw new Error(`Broker "${b.nama}" tercantum lebih dari sekali.`);
        }
        namaTerpakai.add(kunci);
        if (!feeValid(b.fee_beli) || !feeValid(b.fee_jual)) {
          throw new Error(`Fee broker "${b.nama}" harus angka antara 0 dan 5%.`);
        }
        if (!modalValid(b.modal)) {
          throw new Error(`Modal awal broker "${b.nama}" harus angka 0 atau lebih.`);
        }
      }

      // 1. Sekuritas (upsert per user_id+nama agar aman bila diulang setelah gagal sebagian).
      let brokerTersimpan: Array<{ id: string; nama: string }> = [];
      if (bersih.length > 0) {
        const payload = bersih.map((b) => ({
          user_id: userId,
          nama: b.nama,
          fee_beli: Number((Number(b.fee_beli) / 100).toFixed(4)),
          fee_jual: Number((Number(b.fee_jual) / 100).toFixed(4)),
        }));
        const { data: upserted, error: errBroker } = await supabase
          .from('sekuritas')
          .upsert(payload, { onConflict: 'user_id,nama' })
          .select('id, nama');
        if (errBroker) {
          throw new Error('Daftar sekuritas gagal disimpan. Coba lagi.');
        }
        brokerTersimpan = (upserted ?? []) as Array<{ id: string; nama: string }>;
      }

      // 2. Modal awal -> arus_dana setoran (hanya nominal > 0; client_request_id mencegah duplikat saat retry).
      const tanggal = formatTanggalInput(new Date());
      for (const b of bersih) {
        const modal = b.modal === '' ? 0 : Number(b.modal);
        if (!(modal > 0)) continue;
        const cocok = brokerTersimpan.find(
          (row) => row.nama.trim().toLowerCase() === b.nama.toLowerCase(),
        );
        if (!cocok) {
          throw new Error(`Broker "${b.nama}" tidak ditemukan setelah disimpan. Coba lagi.`);
        }
        const slug = b.nama
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 40);
        const clientRequestId = `onboarding-modal-${slug || 'broker'}`;
        const { data: existing, error: errCheck } = await supabase
          .from('arus_dana')
          .select('id')
          .eq('user_id', userId)
          .eq('client_request_id', clientRequestId)
          .maybeSingle();
        if (errCheck) throw new Error('Modal awal gagal diperiksa. Coba lagi.');
        if (existing) continue;

        const { error: errModal } = await supabase.from('arus_dana').insert({
          user_id: userId,
          sekuritas_id: cocok.id,
          tanggal,
          tipe: 'setoran',
          arah: 'masuk',
          jumlah: Math.round(modal * 100) / 100,
          catatan: 'Modal awal onboarding',
          sumber: 'manual',
          client_request_id: clientRequestId,
        });
        if (errModal && errModal.code !== '23505') {
          throw new Error('Modal awal gagal disimpan. Coba lagi.');
        }
      }

      // 3. Profil disimpan terakhir: update saja; profil dibuat oleh trigger auth (bukan dari client).
      // Bila langkah sebelumnya gagal, profil tetap belum lengkap dan onboarding bisa diulang dengan aman.
      const { data: updated, error: errProfile } = await supabase
        .from('profiles')
        .update({ nama: namaFinal })
        .eq('user_id', userId)
        .select('user_id')
        .maybeSingle();
      if (errProfile) throw new Error('Profil gagal disimpan. Coba lagi.');
      if (!updated) {
        throw new Error('Profil akun tidak ditemukan. Pastikan migration database sudah berjalan.');
      }

      return namaFinal;
    },
    onSuccess: () => {
      hapusDraft(userId);
      setErr(null);
      setStage('prompt');
      void qc.invalidateQueries({ queryKey: queryKeys.profil(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.sekuritas() });
      void qc.invalidateQueries({ queryKey: ['cash-ledger'] });
      void qc.invalidateQueries({ queryKey: ['kas-broker'] });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard() });
    },
    onError: (e: Error) => {
      setErr(e.message);
    },
  });

  if (profilLengkap(profile) && stage === 'wizard') {
    return <Navigate to="/dashboard" replace />;
  }

  function lanjut() {
    setErr(null);
    if (draft.step === 1) {
      const nama = draft.nama.trim();
      if (!nama) {
        setErr('Nama panggilan wajib diisi.');
        return;
      }
      if (nama.length > 80) {
        setErr('Nama panggilan maksimal 80 karakter.');
        return;
      }
      setDraft((d) => ({ ...d, step: 2, nama }));
      return;
    }
    if (draft.step === 2) {
      const namaTerpakai = new Set<string>();
      for (const b of draft.brokers) {
        const nama = b.nama.trim();
        if (!nama) {
          setErr('Nama broker tidak boleh kosong.');
          return;
        }
        const kunci = nama.toLowerCase();
        if (namaTerpakai.has(kunci)) {
          setErr(`Broker "${nama}" tercantum lebih dari sekali.`);
          return;
        }
        namaTerpakai.add(kunci);
        if (!feeValid(b.fee_beli) || !feeValid(b.fee_jual)) {
          setErr(`Fee broker "${nama}" harus angka antara 0 dan 5%.`);
          return;
        }
      }
      setDraft((d) => ({ ...d, step: 3 }));
    }
  }

  function kembali() {
    setErr(null);
    setDraft((d) => ({ ...d, step: Math.max(1, d.step - 1) }));
  }

  function togglePopuler(item: BrokerPopuler) {
    setErr(null);
    setDraft((d) => {
      const ada = d.brokers.some((b) => b.nama.toLowerCase() === item.nama.toLowerCase());
      if (ada) {
        return {
          ...d,
          brokers: d.brokers.filter((b) => b.nama.toLowerCase() !== item.nama.toLowerCase()),
        };
      }
      return {
        ...d,
        brokers: [
          ...d.brokers,
          {
            key: `populer:${item.nama}`,
            nama: item.nama,
            fee_beli: item.fee_beli,
            fee_jual: item.fee_jual,
            modal: '',
          },
        ],
      };
    });
  }

  function tambahManual() {
    setErr(null);
    const nama = manual.nama.trim();
    if (!nama) {
      setErr('Nama broker manual wajib diisi.');
      return;
    }
    if (!feeValid(manual.fee_beli) || !feeValid(manual.fee_jual)) {
      setErr('Fee broker harus angka antara 0 dan 5%.');
      return;
    }
    if (draft.brokers.some((b) => b.nama.trim().toLowerCase() === nama.toLowerCase())) {
      setErr(`Broker "${nama}" sudah ada di daftar.`);
      return;
    }
    setDraft((d) => ({
      ...d,
      brokers: [
        ...d.brokers,
        {
          key: baruKey(),
          nama,
          fee_beli: manual.fee_beli,
          fee_jual: manual.fee_jual,
          modal: '',
        },
      ],
    }));
    setManual({ nama: '', fee_beli: '0.15', fee_jual: '0.25' });
  }

  function ubahBroker(key: string, patch: Partial<BrokerDraft>) {
    setDraft((d) => ({
      ...d,
      brokers: d.brokers.map((b) => (b.key === key ? { ...b, ...patch } : b)),
    }));
  }

  function hapusBroker(key: string) {
    setDraft((d) => ({ ...d, brokers: d.brokers.filter((b) => b.key !== key) }));
  }

  if (stage === 'prompt') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-lg rounded-lg border bg-card p-6 shadow-card">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-profit/10 text-profit">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">Onboarding selesai</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Punya transaksi lama? Kamu bisa impor riwayat transaksi dari CSV/Excel sekarang, impor
            nanti lewat menu Impor, atau mulai dari kosong.
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => navigate('/impor')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import Sekarang
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="inline-flex h-11 items-center justify-center rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted"
            >
              Import Nanti
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="inline-flex h-11 items-center justify-center rounded-md px-4 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              Mulai dari Kosong
            </button>
          </div>
          <p className="mt-5 border-t pt-4 text-xs leading-5 text-muted-foreground">
            Data ini milikmu. Backup rutin di{' '}
            <Link to="/pengaturan" className="font-medium text-primary underline-offset-4 hover:underline">
              Pengaturan → Backup
            </Link>
            . Alat pencatatan pribadi, bukan saran investasi.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-2xl rounded-lg border bg-card p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Onboarding
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Siapkan Jurnal Saham IDX</h1>
          </div>
          <span className="text-sm text-muted-foreground">
            Langkah {draft.step} dari 3
          </span>
        </div>

        <div className="mt-5" aria-label="Kemajuan onboarding">
          <div className="flex items-center justify-between gap-2">
            {LABEL_LANGKAH.map((label, idx) => {
              const nomor = idx + 1;
              const selesai = nomor < draft.step;
              const aktif = nomor === draft.step;
              return (
                <div key={label} className="flex flex-1 items-center gap-2">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                      selesai
                        ? 'border-primary bg-primary text-primary-foreground'
                        : aktif
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'bg-background text-muted-foreground'
                    }`}
                    aria-hidden="true"
                  >
                    {selesai ? <Check className="h-4 w-4" /> : nomor}
                  </span>
                  <span
                    className={`hidden text-xs font-medium sm:inline ${
                      aktif ? 'text-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    {label}
                  </span>
                  {idx < LABEL_LANGKAH.length - 1 ? (
                    <span
                      className={`h-px flex-1 ${selesai ? 'bg-primary' : 'bg-border'}`}
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          <div
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={3}
            aria-valuenow={draft.step}
            aria-label={`Langkah ${draft.step} dari 3`}
          >
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${(draft.step / 3) * 100}%` }}
            />
          </div>
        </div>

        {err ? (
          <p
            className="mt-4 rounded-md border border-loss/20 bg-loss/5 px-3 py-2 text-sm text-loss"
            role="alert"
          >
            {err}
          </p>
        ) : null}

        {draft.step === 1 ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-start gap-2 rounded-md border bg-muted/20 p-3 text-sm text-muted-foreground">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p>Nama panggilan dipakai untuk sapaan di aplikasi. Bisa diubah nanti di Pengaturan.</p>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Nama panggilan</span>
              <input
                type="text"
                value={draft.nama}
                onChange={(e) => setDraft((d) => ({ ...d, nama: e.target.value }))}
                maxLength={80}
                autoFocus
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring"
                placeholder="Contoh: Budi"
              />
            </label>
            <button
              type="button"
              onClick={lanjut}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Lanjut
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {draft.step === 2 ? (
          <div className="mt-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold">Pilih sekuritas yang kamu gunakan</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Pilih dari daftar populer atau tambah manual. Fee default bisa diedit; langkah ini
                boleh dilewati dan dilengkapi nanti di Pengaturan.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {BROKER_POPULER.map((item) => {
                  const terpilih = draft.brokers.some(
                    (b) => b.nama.toLowerCase() === item.nama.toLowerCase(),
                  );
                  return (
                    <button
                      key={item.nama}
                      type="button"
                      aria-pressed={terpilih}
                      onClick={() => togglePopuler(item)}
                      className={`inline-flex min-h-11 items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm font-medium transition ${
                        terpilih
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'bg-background hover:bg-muted'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {item.nama}
                      </span>
                      {terpilih ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-md border bg-muted/20 p-3">
              <h3 className="text-sm font-semibold">Tambah broker manual</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_110px_110px_auto]">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium">Nama broker</span>
                  <input
                    type="text"
                    value={manual.nama}
                    onChange={(e) => setManual((s) => ({ ...s, nama: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
                    placeholder="Nama sekuritas"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium">Fee beli (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="5"
                    step="0.01"
                    value={manual.fee_beli}
                    onChange={(e) => setManual((s) => ({ ...s, fee_beli: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium">Fee jual (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="5"
                    step="0.01"
                    value={manual.fee_jual}
                    onChange={(e) => setManual((s) => ({ ...s, fee_jual: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
                  />
                </label>
                <div className="sm:self-end">
                  <button
                    type="button"
                    onClick={tambahManual}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted sm:w-auto"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Tambah
                  </button>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold">Broker terpilih ({draft.brokers.length})</h3>
              {draft.brokers.length === 0 ? (
                <p className="mt-2 rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">
                  Belum ada broker dipilih. Kamu bisa lanjut dan menambahkannya nanti.
                </p>
              ) : (
                <div className="mt-2 space-y-2">
                  {draft.brokers.map((b) => (
                    <div
                      key={b.key}
                      className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_110px_110px_auto] sm:items-end"
                    >
                      <div className="min-w-0">
                        <span className="mb-1 block text-xs font-medium text-muted-foreground">
                          Nama broker
                        </span>
                        <p className="truncate text-sm font-medium">{b.nama}</p>
                      </div>
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium">Fee beli (%)</span>
                        <input
                          type="number"
                          min="0"
                          max="5"
                          step="0.01"
                          value={b.fee_beli}
                          onChange={(e) => ubahBroker(b.key, { fee_beli: e.target.value })}
                          aria-label={`Fee beli ${b.nama}`}
                          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium">Fee jual (%)</span>
                        <input
                          type="number"
                          min="0"
                          max="5"
                          step="0.01"
                          value={b.fee_jual}
                          onChange={(e) => ubahBroker(b.key, { fee_jual: e.target.value })}
                          aria-label={`Fee jual ${b.nama}`}
                          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => hapusBroker(b.key)}
                        aria-label={`Hapus ${b.nama}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-loss/10 hover:text-loss"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={kembali}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Kembali
              </button>
              <button
                type="button"
                onClick={lanjut}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                Lanjut
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {draft.step === 3 ? (
          <div className="mt-5 space-y-5">
            <div className="flex items-start gap-2 rounded-md border bg-muted/20 p-3 text-sm text-muted-foreground">
              <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p>
                Catat modal awal per broker sebagai setoran. Kosongkan jika belum ada atau mau skip;
                setoran, penarikan, dan biaya bisa dicatat kapan saja di menu Dana.
              </p>
            </div>
            {draft.brokers.length === 0 ? (
              <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">
                Belum ada broker terpilih. Kamu bisa menyelesaikan onboarding sekarang dan menambah
                broker + dana nanti di Pengaturan dan menu Dana.
              </p>
            ) : (
              <div className="space-y-3">
                {draft.brokers.map((b) => (
                  <label key={b.key} className="block rounded-md border p-3">
                    <span className="mb-1.5 block text-sm font-medium">
                      Modal awal {b.nama} (Rp, opsional)
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      inputMode="numeric"
                      value={b.modal}
                      onChange={(e) => ubahBroker(b.key, { modal: e.target.value })}
                      className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
                      placeholder="Contoh: 10000000"
                    />
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {b.modal.trim() !== '' && Number(b.modal) > 0
                        ? `Setoran awal Rp ${Number(b.modal).toLocaleString('id-ID')}`
                        : 'Tidak dicatat sebagai setoran (skip).'}
                    </span>
                  </label>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={kembali}
                disabled={simpan.isPending}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted disabled:opacity-60"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Kembali
              </button>
              <button
                type="button"
                onClick={() => {
                  setErr(null);
                  for (const b of draft.brokers) {
                    if (!modalValid(b.modal)) {
                      setErr(`Modal awal broker "${b.nama}" harus angka 0 atau lebih.`);
                      return;
                    }
                  }
                  simpan.mutate();
                }}
                disabled={simpan.isPending}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {simpan.isPending ? 'Menyimpan...' : 'Simpan & Selesai'}
                {!simpan.isPending ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
              </button>
            </div>
            {draft.brokers.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setErr(null);
                  simpan.mutate();
                }}
                disabled={simpan.isPending}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Lewati modal awal
              </button>
            ) : (
              <p className="text-center text-xs text-muted-foreground">
                Kosongkan kolom modal untuk melewati pencatatan setoran awal.
              </p>
            )}
          </div>
        ) : null}

        <p className="mt-5 border-t pt-4 text-xs leading-5 text-muted-foreground">
          Data ini milikmu. Backup rutin di Pengaturan → Backup. Alat pencatatan pribadi, bukan saran
          investasi.
        </p>
      </div>
    </div>
  );
}
