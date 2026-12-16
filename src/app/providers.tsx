import { QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import * as Sentry from '@sentry/react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { queryClient } from '@/lib/queryClient';
import {
  IDLE_LIMIT_MS,
  IDLE_STORAGE_KEY,
  bacaAktivitasTerakhir,
  bacaIntentLogin,
  hapusAktivitasTerakhir,
  hapusIntentLogin,
  tandaiLogoutIdle,
  tulisAktivitasTerakhir,
} from '@/lib/idle';

type Theme = 'light' | 'dark' | 'system';

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
  configured: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
}

const ThemeContext = createContext<{
  theme: Theme;
  setTheme: (t: Theme) => void;
} | null>(null);

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme harus dipakai di dalam AppProvider');
  return ctx;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AppProvider');
  return ctx;
}

function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      if (event === 'SIGNED_IN' && next?.user && bacaIntentLogin()) {
        // Login lewat magic link: sesi baru sah, mulai hitungan idle dari awal.
        hapusIntentLogin();
        tulisAktivitasTerakhir();
      }
      if (event === 'SIGNED_OUT') {
        hapusAktivitasTerakhir();
      }
      setSession(next);
      setLoading(false);
      queryClient.clear();
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Logout otomatis setelah idle ±30 menit (SPEC §12.3).
  // Aktivitas disimpan di localStorage agar tab lain yang aktif ikut dihitung.
  const userId = session?.user?.id ?? null;
  useEffect(() => {
    if (!supabase || !userId) return;
    const client = supabase;
    const now = Date.now();
    const tersimpan = bacaAktivitasTerakhir();
    if (tersimpan === null) tulisAktivitasTerakhir(now);
    let last = tersimpan ?? now;
    let selesai = false;
    let tulisTerakhir = 0;

    const lakukanLogout = async () => {
      if (selesai) return;
      selesai = true;
      tandaiLogoutIdle();
      hapusAktivitasTerakhir();
      try {
        await client.auth.signOut();
      } catch {
        // Sesi tetap dibersihkan secara lokal oleh Supabase.
      }
      queryClient.clear();
    };

    const cek = () => {
      if (selesai) return;
      const stored = bacaAktivitasTerakhir();
      if (stored !== null && stored > last) last = stored;
      if (Date.now() - last >= IDLE_LIMIT_MS) {
        void lakukanLogout();
      }
    };

    const aktivitas = () => {
      if (selesai) return;
      const t = Date.now();
      last = t;
      if (t - tulisTerakhir >= 5_000) {
        tulisTerakhir = t;
        tulisAktivitasTerakhir(t);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') cek();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== IDLE_STORAGE_KEY || !event.newValue) return;
      const n = Number(event.newValue);
      if (Number.isFinite(n) && n > last) last = n;
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
      'mousemove',
    ];
    for (const ev of events) {
      window.addEventListener(ev, aktivitas, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);
    const interval = window.setInterval(cek, 15_000);
    cek();

    return () => {
      selesai = true;
      for (const ev of events) {
        window.removeEventListener(ev, aktivitas);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
      window.clearInterval(interval);
    };
  }, [userId]);

  const value = useMemo<AuthState>(
    () => ({
      user: session?.user ?? null,
      session,
      loading,
      configured: Boolean(supabase),
      signOut: async () => {
        hapusAktivitasTerakhir();
        if (supabase) await supabase.auth.signOut();
      },
    }),
    [session, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = localStorage.getItem('jurnal-saham-theme');
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
  });

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem('jurnal-saham-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyTheme('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme]);

  const value = useMemo(() => ({ theme, setTheme: setThemeState }), [theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

function ErrorFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Aplikasi mengalami kendala
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Data Anda tetap tersimpan di server. Muat ulang halaman untuk mencoba lagi.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Muat ulang
        </button>
      </div>
    </main>
  );
}

function ErrorBoundary({ children }: { children: React.ReactNode }) {
  return <Sentry.ErrorBoundary fallback={<ErrorFallback />}>{children}</Sentry.ErrorBoundary>;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
