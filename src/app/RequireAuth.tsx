import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './providers';
import { profilLengkap, useProfil } from './useProfil';
import { Skeleton } from '@/components/feedback/Skeleton';

export function RequireAuth() {
  const { user, loading, configured, signOut } = useAuth();
  const location = useLocation();
  const profileQ = useProfil(user?.id ?? null, { enabled: Boolean(configured && user) });

  if (!configured) {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg items-center px-6">
        <div className="w-full rounded-lg border bg-card p-6 shadow-card">
          <p className="text-xs font-semibold tracking-wide text-primary">KONFIGURASI DIPERLUKAN</p>
          <h1 className="mt-2 text-xl font-semibold">Supabase belum terhubung</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Isi <code className="rounded bg-muted px-1">VITE_SUPABASE_URL</code> dan{' '}
            <code className="rounded bg-muted px-1">VITE_SUPABASE_ANON_KEY</code> di file{' '}
            <code className="rounded bg-muted px-1">.env.local</code>. Jangan pakai service key.
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            Setelah itu jalankan ulang <code className="rounded bg-muted px-1">npm run dev</code>.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="mt-4 h-28 w-full" />
        <Skeleton className="mt-3 h-28 w-full" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (profileQ.isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="mt-4 h-28 w-full" />
        <Skeleton className="mt-3 h-28 w-full" />
      </div>
    );
  }

  if (profileQ.isError) {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg items-center px-6">
        <div className="w-full rounded-lg border bg-card p-6 shadow-card">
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

  if (profileQ.data === null) {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg items-center px-6">
        <div className="w-full rounded-lg border bg-card p-6 shadow-card">
          <h1 className="text-lg font-semibold">Profil akun belum tersedia</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Profil dibuat otomatis oleh database saat user auth dibuat. Pastikan seluruh migration
            sudah dijalankan, lalu coba lagi atau hubungi pemilik akun.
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

  return <Outlet />;
}
