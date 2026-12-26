import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Mail, KeyRound, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/app/contexts';
import { profilLengkap, useProfil } from '@/app/useProfil';
import { Skeleton } from '@/components/feedback/Skeleton';
import {
  bacaFlagLogoutIdle,
  hapusAktivitasTerakhir,
  hapusFlagLogoutIdle,
  tulisAktivitasTerakhir,
  tulisIntentLogin,
} from '@/lib/idle';
import { pesanErrorAuth } from './authErrors';

const PESAN_IDLE =
  'Sesi berakhir otomatis karena tidak ada aktivitas selama 30 menit. Silakan masuk lagi.';

type Mode = 'password' | 'magic' | 'forgot';

function emailValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function AuthPage() {
  const { user, configured, signOut } = useAuth();
  const location = useLocation();
  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/dashboard';

  const profileQ = useProfil(user?.id ?? null, { enabled: Boolean(user) });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idleFlag] = useState(() => bacaFlagLogoutIdle());
  const [info, setInfo] = useState<string | null>(() => (idleFlag ? PESAN_IDLE : null));
  const [mode, setMode] = useState<Mode>('password');

  useEffect(() => {
    if (idleFlag) hapusFlagLogoutIdle();
  }, [idleFlag]);

  if (!configured) {
    return <Navigate to="/" replace />;
  }

  if (user) {
    if (profileQ.isLoading) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
          <div className="w-full max-w-md space-y-3 rounded-lg border bg-card p-6 shadow-card">
            <Skeleton className="h-6 w-40" />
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
    if (!profilLengkap(profileQ.data)) {
      return <Navigate to="/onboarding" replace />;
    }
    const tujuan = from === '/login' || from === '/onboarding' ? '/dashboard' : from;
    return <Navigate to={tujuan} replace />;
  }

  function gantiMode(next: Mode) {
    setMode(next);
    setError(null);
    setInfo(null);
    setPassword('');
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase || loading) return;
    setError(null);
    setInfo(null);

    const emailBersih = email.trim();
    if (!emailValid(emailBersih)) {
      setError('Format email tidak valid.');
      return;
    }
    if (mode === 'password' && password.length < 12) {
      setError('Password minimal 12 karakter.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'password') {
        hapusAktivitasTerakhir();
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: emailBersih,
          password,
        });
        if (authError) {
          setError(pesanErrorAuth(authError));
        } else {
          tulisAktivitasTerakhir();
        }
      } else if (mode === 'magic') {
        const { error: authError } = await supabase.auth.signInWithOtp({
          email: emailBersih,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: `${window.location.origin}/login`,
          },
        });
        if (authError) {
          setError(pesanErrorAuth(authError));
        } else {
          tulisIntentLogin();
          setInfo(
            'Link masuk sudah dikirim ke email Anda. Periksa kotak masuk atau folder spam, lalu buka link tersebut di perangkat ini.',
          );
        }
      } else {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(emailBersih, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (authError) {
          setError(pesanErrorAuth(authError));
        } else {
          setInfo(
            'Jika email terdaftar, link reset password sudah dikirim. Periksa kotak masuk atau folder spam.',
          );
        }
      }
    } catch (err) {
      setError(pesanErrorAuth(err));
    } finally {
      setLoading(false);
    }
  }

  const judulTombol =
    mode === 'password'
      ? loading
        ? 'Memproses...'
        : 'Masuk'
      : mode === 'magic'
        ? loading
          ? 'Mengirim...'
          : 'Kirim Magic Link'
        : loading
          ? 'Mengirim...'
          : 'Kirim Email Reset Password';

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-lg border bg-card p-6 shadow-card">
        <div className="mb-6">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <span className="text-lg font-semibold">JS</span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Akun pribadi
            </span>
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">Jurnal Saham IDX</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Catat transaksi, pantau FIFO, posisi, dan arus kas. Masuk dengan akun pribadi yang sudah
            dibuat pemilik; pendaftaran publik tidak tersedia.
          </p>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2" role="tablist" aria-label="Cara masuk">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'password'}
            onClick={() => gantiMode('password')}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-md border text-sm font-medium transition ${
              mode === 'password'
                ? 'border-primary bg-primary/10 text-primary'
                : 'bg-background text-muted-foreground hover:bg-muted'
            }`}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            Password
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'magic'}
            onClick={() => gantiMode('magic')}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-md border text-sm font-medium transition ${
              mode === 'magic'
                ? 'border-primary bg-primary/10 text-primary'
                : 'bg-background text-muted-foreground hover:bg-muted'
            }`}
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            Magic link
          </button>
        </div>

        {mode === 'forgot' ? (
          <div className="mb-4 flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm">
            <span className="font-medium">Reset password lewat email</span>
            <button
              type="button"
              onClick={() => gantiMode('password')}
              className="text-xs font-medium text-primary underline-offset-4 hover:underline"
            >
              Kembali
            </button>
          </div>
        ) : null}

        <form onSubmit={submit} className="space-y-4" noValidate>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring"
              placeholder="nama@email.com"
            />
          </label>

          {mode === 'password' ? (
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Password</span>
              <input
                type="password"
                required
                minLength={12}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring"
                placeholder="Minimal 12 karakter"
              />
            </label>
          ) : null}

          {error ? (
            <p className="rounded-md border border-loss/20 bg-loss/5 px-3 py-2 text-sm text-loss" role="alert">
              {error}
            </p>
          ) : null}
          {info ? (
            <p className="rounded-md border border-profit/20 bg-profit/5 px-3 py-2 text-sm text-profit" role="status">
              {info}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
          >
            {judulTombol}
          </button>
        </form>

        <div className="mt-4 flex items-center justify-between text-sm">
          {mode === 'password' ? (
            <button
              type="button"
              onClick={() => gantiMode('forgot')}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Lupa password?
            </button>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">Butuh akun? Hubungi pemilik.</span>
        </div>

        <p className="mt-5 border-t pt-4 text-xs leading-5 text-muted-foreground">
          Tidak ada pendaftaran publik. Magic link hanya dikirim ke email akun yang sudah terdaftar.
          Alat pencatatan pribadi, bukan saran investasi.
        </p>
      </div>
    </main>
  );
}
