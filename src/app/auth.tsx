import { useEffect, useMemo, useState } from 'react';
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
import { AuthContext, type AuthState } from './contexts';

export function AuthProvider({ children }: { children: React.ReactNode }) {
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

export type { User };