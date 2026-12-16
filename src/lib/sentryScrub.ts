// ============================================================
// src/lib/sentryScrub.ts
// Jurnal Saham IDX — Personal Edition
// Spec v3.3 §12.4 Audit & Logging
//
// Sentry tidak boleh menerima email, token, nominal, saldo, modal,
// harga, atau isi catatan finansial. Modul ini murni (tanpa SDK)
// agar mudah diuji unit.
// ============================================================

const SENSITIVE_KEY =
  /(email|e[-_]?mail|token|password|passwd|secret|authorization|cookie|api[-_]?key|apikey|service[-_]?role|nominal|amount|saldo|modal|harga|nilai|realized|lembar|avg[-_]?cost|close[-_]?price|stop[-_]?loss|target|profit|\bpl\b|fee|catatan|alasan)/i;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const RUPIAH_RE = /\bRp\.?\s?[\d.,]+/gi;
const NUMBER_GROUP_RE = /\b\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?\b/g;
const JWT_RE = /\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g;
const KEYED_NUMBER_RE =
  /\b(harga|saldo|modal|nominal|nilai|amount|fee|lembar|lot|realized|profit)\s*[:=]?\s*[\d.,]+/gi;

const REDACTED = '[redacted]';

export function scrubString(value: string): string {
  return value
    .replace(JWT_RE, '[token]')
    .replace(EMAIL_RE, '[email]')
    .replace(RUPIAH_RE, '[nominal]')
    .replace(KEYED_NUMBER_RE, (_m, key: string) => `${key} ${REDACTED}`)
    .replace(NUMBER_GROUP_RE, '[angka]');
}

function stripUrlQuery(value: string): string {
  return value.replace(/[?#].*$/, '');
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 12) return REDACTED;
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (value !== null && typeof value === 'object') {
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return value;
    }
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(key)) {
        result[key] = REDACTED;
      } else {
        result[key] = sanitizeValue(item, depth + 1);
      }
    }
    return result;
  }
  return value;
}

function sanitizeRequest(request: unknown): void {
  if (request === null || typeof request !== 'object') return;
  const req = request as Record<string, unknown>;
  // Body/query bisa memuat transaksi, catatan, atau token; jangan dikirim.
  delete req.data;
  delete req.cookies;
  delete req.query_string;
  if (typeof req.url === 'string') req.url = stripUrlQuery(req.url);
  if (req.headers !== null && typeof req.headers === 'object') {
    const headers = req.headers as Record<string, unknown>;
    for (const key of Object.keys(headers)) {
      if (SENSITIVE_KEY.test(key) || /^(x-)?client-info$/i.test(key)) {
        headers[key] = REDACTED;
      }
    }
  }
}

export function scrubSentryEvent<T extends object>(event: T): T {
  const copy = sanitizeValue(event) as T;
  const record = copy as Record<string, unknown>;
  delete record.user;
  if ('request' in record) sanitizeRequest(record.request);
  if (typeof record.message === 'string') {
    record.message = scrubString(record.message);
  }
  return copy;
}

export function scrubSentryBreadcrumb<T extends object>(crumb: T): T | null {
  if ((crumb as Record<string, unknown>).category === 'console') return null;
  const copy = sanitizeValue(crumb) as T;
  const record = copy as Record<string, unknown>;
  const data = record.data;
  if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
    const dataRecord = data as Record<string, unknown>;
    if (typeof dataRecord.url === 'string') {
      dataRecord.url = stripUrlQuery(dataRecord.url);
    }
  }
  return copy;
}
