// ============================================================
// src/test/helpers/mockPostgrest.ts
// Server HTTP tiruan Supabase PostgREST untuk menguji
// scripts/backup.mjs, scripts/check-health.mjs, scripts/restore.mjs
// tanpa cloud.
// ============================================================

import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface MockRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: http.IncomingHttpHeaders;
  body: unknown;
}

export interface MockResponse {
  status?: number;
  json?: unknown;
  headers?: Record<string, string>;
}

export type RpcHandler = (body: Record<string, unknown>) => MockResponse;

export interface MockOptions {
  tables?: Record<string, Array<Record<string, unknown>>>;
  rpc?: Record<string, RpcHandler>;
  extra?: (req: MockRequest) => MockResponse | undefined;
}

export interface MockServer {
  url: string;
  requests: MockRequest[];
  tables: Record<string, Array<Record<string, unknown>>>;
  close: () => Promise<void>;
}

const FILTER_KEYS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

function send(res: http.ServerResponse, status: number, payload: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(payload));
}

function applyFilter(rows: Array<Record<string, unknown>>, key: string, value: string) {
  if (value.startsWith('eq.')) {
    const target = value.slice(3);
    return rows.filter((r) => String(r[key]) === target);
  }
  if (value.startsWith('neq.')) {
    const target = value.slice(4);
    return rows.filter((r) => String(r[key]) !== target);
  }
  if (value.startsWith('gte.')) {
    const target = value.slice(4);
    return rows.filter((r) => String(r[key] ?? '') >= target);
  }
  if (value.startsWith('in.(') && value.endsWith(')')) {
    const list = value.slice(4, -1).split(',');
    return rows.filter((r) => list.includes(String(r[key])));
  }
  return rows;
}

function banding(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a ?? '').localeCompare(String(b ?? ''));
}

export async function startMockSupabase(options: MockOptions = {}): Promise<MockServer> {
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  for (const [name, rows] of Object.entries(options.tables ?? {})) {
    tables[name] = rows.map((r) => ({ ...r }));
  }
  const requests: MockRequest[] = [];

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    let body: unknown;
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const rec: MockRequest = {
      method: req.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      headers: req.headers,
      body,
    };
    requests.push(rec);

    if (options.extra) {
      const handled = options.extra(rec);
      if (handled) {
        send(res, handled.status ?? 200, handled.json ?? {}, handled.headers);
        return;
      }
    }

    const rpcMatch = url.pathname.match(/^\/rest\/v1\/rpc\/(.+)$/);
    if (rec.method === 'POST' && rpcMatch) {
      const fn = decodeURIComponent(rpcMatch[1]);
      const handler = options.rpc?.[fn];
      if (!handler) {
        send(res, 404, {
          message: `Could not find the function public.${fn} in the schema cache`,
          code: 'PGRST202',
        });
        return;
      }
      const out = handler((body ?? {}) as Record<string, unknown>);
      send(res, out.status ?? 200, out.json ?? {}, out.headers);
      return;
    }

    const tableMatch = url.pathname.match(/^\/rest\/v1\/([^/]+)$/);
    if (tableMatch) {
      const table = decodeURIComponent(tableMatch[1]);
      if (rec.method === 'POST') {
        const incoming = Array.isArray(body) ? body : [body];
        tables[table] = [
          ...(tables[table] ?? []),
          ...(incoming.filter((r) => r && typeof r === 'object') as Array<Record<string, unknown>>),
        ];
        send(res, 201, []);
        return;
      }
      if (rec.method === 'GET' || rec.method === 'HEAD') {
        let rows = [...(tables[table] ?? [])];
        for (const [key, value] of url.searchParams.entries()) {
          if (FILTER_KEYS.has(key)) continue;
          rows = applyFilter(rows, key, value);
        }
        for (const order of [...url.searchParams.getAll('order')].reverse()) {
          const [rawCol, dir] = order.split('.');
          const col = rawCol.replace(/^.*\./, '');
          rows.sort((a, b) => (dir === 'desc' ? -banding(a[col], b[col]) : banding(a[col], b[col])));
        }
        const total = rows.length;
        const offset = Number(url.searchParams.get('offset') ?? '0');
        const limitRaw = url.searchParams.get('limit');
        const limit = limitRaw === null ? undefined : Number(limitRaw);
        const sliced = limit === undefined ? rows.slice(offset) : rows.slice(offset, offset + limit);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const prefer = String(rec.headers.prefer ?? '');
        if (prefer.includes('count=exact') || rec.method === 'HEAD') {
          headers['Content-Range'] = `0-0/${total}`;
        }
        if (rec.method === 'HEAD') {
          res.writeHead(200, headers);
          res.end();
          return;
        }
        send(res, 200, sliced, headers);
        return;
      }
    }

    send(res, 404, { message: `not found: ${rec.method} ${url.pathname}` });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    tables,
    close: async () => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

export function makeJwt(payload: Record<string, unknown>): string {
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.tanda-tangan-uji`;
}
