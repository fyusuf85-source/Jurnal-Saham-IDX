import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/app/providers';
import { Skeleton } from '@/components/feedback/Skeleton';
import { pesanErrorAuth } from './authErrors';

export function ResetPasswordPage() {
  const { user, loading: authLoading, configured } = useAuth();
  const [password, setPassword] = useState('');
  const [konfirmasi, setKonfirmasi] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase || loading) return;
    setError(null);
    if (password.length < 12) {
      setError('Password minimal 12 karakter.');
      return;
    }
    if (password !== konfirmasi) {
      setError('Konfirmasi password tidak sama.');
      return;
    }
    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.updateUser({ password });
      if (authError) {
        setError(pesanErrorAuth(authError));
      } else {
        setDone(true);
        setPassword('');
        setKonfirmasi('');
      }
    } catch (err) {
      setError(pesanErrorAuth(err));
    } finally {
      setLoading(false);
    }
  }

  if (!configured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-md rounded-lg border bg-card p-6 shadow-card">
          <p className="text-sm text-muted-foreground">Supabase belum dikonfigurasi.</p>
          <Link to="/login" className="mt-4 inline-flex text-sm font-medium text-primary hover:underline">
            Kembali ke halaman masuk
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-lg border bg-card p-6 shadow-card">
        <h1 className="text-2xl font-semibold tracking-tight">Atur Password Baru</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Masukkan password baru minimal 12 karakter untuk akun pribadi Anda.
        </p>

        {authLoading ? (
          <div className="mt-6 space-y-3">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ) : done ? (
          <div className="mt-5 space-y-4">
            <p
              className="rounded-md border border-profit/20 bg-profit/5 px-3 py-2 text-sm text-profit"
              role="status"
            >
              Password berhasil diubah. Gunakan password baru untuk masuk berikutnya.
            </p>
            <Link
              to="/dashboard"
              className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Lanjut ke Aplikasi
            </Link>
          </div>
        ) : !user ? (
          <div className="mt-5 space-y-4">
            <p
              className="rounded-md border border-loss/20 bg-loss/5 px-3 py-2 text-sm text-loss"
              role="alert"
            >
              Link reset password tidak valid atau sudah kedaluwarsa. Minta link baru dari halaman
              masuk.
            </p>
            <Link
              to="/login"
              className="inline-flex h-11 w-full items-center justify-center rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted"
            >
              Kembali ke Halaman Masuk
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Password baru</span>
              <input
                type="password"
                required
                minLength={12}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring"
                placeholder="Minimal 12 karakter"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Ulangi password baru</span>
              <input
                type="password"
                required
                minLength={12}
                autoComplete="new-password"
                value={konfirmasi}
                onChange={(e) => setKonfirmasi(e.target.value)}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring"
                placeholder="Ulangi password baru"
              />
            </label>
            {error ? (
              <p className="rounded-md border border-loss/20 bg-loss/5 px-3 py-2 text-sm text-loss" role="alert">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
            </button>
            <Link
              to="/login"
              className="block text-center text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              Kembali ke halaman masuk
            </Link>
          </form>
        )}
      </div>
    </div>
  );
}
