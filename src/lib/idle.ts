export const IDLE_LIMIT_MS = 30 * 60 * 1000;
export const IDLE_STORAGE_KEY = 'jurnal-saham.last-activity';
export const IDLE_LOGOUT_FLAG = 'jurnal-saham.logout-reason';
export const LOGIN_INTENT_KEY = 'jurnal-saham.login-intent';

function localStore(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : (window.localStorage ?? null);
  } catch {
    return null;
  }
}

function sessionStore(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : (window.sessionStorage ?? null);
  } catch {
    return null;
  }
}

function safeLocalGet(key: string): string | null {
  try {
    return localStore()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string | null): void {
  try {
    const store = localStore();
    if (!store) return;
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  } catch {
    // Penyimpanan lokal diblokir/penuh: idle tetap dilacak di memori.
  }
}

function safeSessionGet(key: string): string | null {
  try {
    return sessionStore()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string | null): void {
  try {
    const store = sessionStore();
    if (!store) return;
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  } catch {
    // abaikan
  }
}

export function bacaAktivitasTerakhir(): number | null {
  const raw = safeLocalGet(IDLE_STORAGE_KEY);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function tulisAktivitasTerakhir(now = Date.now()): void {
  safeLocalSet(IDLE_STORAGE_KEY, String(now));
}

export function hapusAktivitasTerakhir(): void {
  safeLocalSet(IDLE_STORAGE_KEY, null);
}

export function sudahIdle(
  terakhir: number | null,
  now = Date.now(),
  batasMs = IDLE_LIMIT_MS,
): boolean {
  if (terakhir === null) return false;
  return now - terakhir >= batasMs;
}

export function tandaiLogoutIdle(): void {
  safeSessionSet(IDLE_LOGOUT_FLAG, 'idle');
}

export function bacaFlagLogoutIdle(): boolean {
  return safeSessionGet(IDLE_LOGOUT_FLAG) === 'idle';
}

export function hapusFlagLogoutIdle(): void {
  safeSessionSet(IDLE_LOGOUT_FLAG, null);
}

export function tulisIntentLogin(): void {
  safeLocalSet(LOGIN_INTENT_KEY, String(Date.now()));
}

export function bacaIntentLogin(): boolean {
  return safeLocalGet(LOGIN_INTENT_KEY) !== null;
}

export function hapusIntentLogin(): void {
  safeLocalSet(LOGIN_INTENT_KEY, null);
}
