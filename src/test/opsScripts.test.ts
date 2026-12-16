// @vitest-environment node
// ============================================================
// src/test/opsScripts.test.ts
// Uji end-to-end scripts/backup.mjs, scripts/check-health.mjs,
// dan scripts/restore.mjs terhadap server PostgREST tiruan
// (tanpa Supabase cloud, tanpa service key asli).
// ============================================================

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import {
  makeJwt,
  startMockSupabase,
  type MockOptions,
  type MockServer,
} from './helpers/mockPostgrest';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();

const SERVICE_KEY = makeJwt({ role: 'service_role', exp: 9999999999 });
const ANON_KEY = makeJwt({ role: 'anon', exp: 9999999999 });

const USER_A = '00000000-0000-0000-0000-0000000000e1';
const USER_B = '00000000-0000-0000-0000-0000000000e2';
const BROKER_B = '00000000-0000-0000-0000-0000000000f1';
const HOUR = 3_600_000;

const cleanupTasks: Array<() => void | Promise<void>> = [];

afterEach(async () => {
  while (cleanupTasks.length > 0) {
    const task = cleanupTasks.pop();
    if (task) await task();
  }
});

async function startMock(options: MockOptions = {}): Promise<MockServer> {
  const server = await startMockSupabase(options);
  cleanupTasks.push(() => server.close());
  return server;
}

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurnal-ops-'));
  cleanupTasks.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const STRIP_ENV = new Set([
  'SUPABASE_URL',
  'VITE_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'BACKUP_DIR',
  'BACKUP_USER_ID',
  'BACKUP_KEEP',
  'ALERT_WEBHOOK_URL',
  'UPTIMEROBOT_HEARTBEAT_URL',
  'RESTORE_USER_ID',
]);

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

async function runScript(
  script: string,
  args: string[],
  env: Record<string, string>,
): Promise<RunResult> {
  const base: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(base)) {
    if (STRIP_ENV.has(key.toUpperCase())) delete base[key];
  }
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [path.join(ROOT, 'scripts', script), ...args],
      {
        cwd: ROOT,
        env: { ...base, ...env },
        timeout: 30_000,
        maxBuffer: 2 * 1024 * 1024,
      },
    );
    return { code: 0, stdout, stderr };
  } catch (err) {
    const e = err as { code?: number | string; stdout?: string; stderr?: string; message?: string };
    return {
      code: typeof e.code === 'number' ? e.code : 1,
      stdout: e.stdout ?? '',
      stderr: e.stderr ?? e.message ?? '',
    };
  }
}

function exportFixture() {
  return {
    schema_version: '3.3',
    exported_at: '2026-12-17T10:00:00+07:00',
    tables: {
      profiles: [{ user_id: USER_A, nama: 'Pemilik Sumber' }],
      saham: [{ kode: 'BBRI' }],
      sekuritas: [{ id: '00000000-0000-0000-0000-000000000c01', user_id: USER_A, nama: 'Broker' }],
      transaksi: [
        { id: '00000000-0000-0000-0000-000000000c02', user_id: USER_A },
        { id: '00000000-0000-0000-0000-000000000c03', user_id: USER_A },
      ],
      arus_dana: [{ id: '00000000-0000-0000-0000-000000000c04', user_id: USER_A }],
    },
  };
}

// ============================================================
// scripts/backup.mjs
// ============================================================
describe('scripts/backup.mjs', () => {
  it('sukses: auto-deteksi 1 profil, tulis file, catat sync_log tanpa data sensitif', async () => {
    const dir = tempDir();
    const exportData = exportFixture();
    let rpcBody: unknown;
    const server = await startMock({
      tables: { profiles: [{ user_id: USER_A }] },
      rpc: {
        fn_export_json_service: (body) => {
          rpcBody = body;
          return { json: exportData };
        },
      },
    });

    const res = await runScript('backup.mjs', [], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      BACKUP_DIR: dir,
    });

    expect(res.code).toBe(0);
    expect(rpcBody).toEqual({ p_user: USER_A });

    const file = path.join(dir, 'jurnal-saham-backup-2026-12-17.json');
    expect(fs.existsSync(file)).toBe(true);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(exportData);
    expect(fs.readdirSync(dir).filter((name) => name.includes('.tmp'))).toHaveLength(0);

    const logPost = server.requests.find(
      (r) => r.method === 'POST' && r.path === '/rest/v1/sync_log',
    );
    const inserted = logPost?.body as {
      jenis?: string;
      status?: string;
      detail?: Record<string, unknown>;
    };
    expect(inserted?.jenis).toBe('backup');
    expect(inserted?.status).toBe('sukses');
    expect(inserted?.detail?.file).toBe('jurnal-saham-backup-2026-12-17.json');
    expect(inserted?.detail?.total_baris).toBe(6);
    expect(inserted?.detail?.jumlah_tabel).toBe(5);

    expect(res.stdout).not.toContain('Pemilik Sumber');
    expect(res.stdout).not.toContain(SERVICE_KEY);
  });

  it('--keep memangkas backup lama dan tidak menyentuh file lain', async () => {
    const dir = tempDir();
    for (const tanggal of ['2026-12-10', '2026-12-11', '2026-12-12']) {
      fs.writeFileSync(path.join(dir, `jurnal-saham-backup-${tanggal}.json`), '{}');
    }
    fs.writeFileSync(path.join(dir, 'catatan.txt'), 'jangan dihapus');

    const server = await startMock({
      tables: { profiles: [{ user_id: USER_A }] },
      rpc: { fn_export_json_service: () => ({ json: exportFixture() }) },
    });

    const res = await runScript('backup.mjs', ['--keep=2', '--out', dir], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    });

    expect(res.code).toBe(0);
    expect(fs.readdirSync(dir).sort()).toEqual([
      'catatan.txt',
      'jurnal-saham-backup-2026-12-12.json',
      'jurnal-saham-backup-2026-12-17.json',
    ]);
  });

  it('menolak anon/publishable key sebelum menghubungi jaringan', async () => {
    const dir = tempDir();
    const server = await startMock({});

    for (const key of [ANON_KEY, 'sb_publishable_contoh']) {
      const res = await runScript('backup.mjs', [], {
        SUPABASE_URL: server.url,
        SUPABASE_SERVICE_ROLE_KEY: key,
        BACKUP_DIR: dir,
      });
      expect(res.code).not.toBe(0);
      expect(res.stderr).toContain('bukan service role key');
    }
    expect(server.requests).toHaveLength(0);
  });

  it('export gagal: catat sync_log gagal, kirim alert, tidak menulis file', async () => {
    const dir = tempDir();
    const alerts: unknown[] = [];
    const server = await startMock({
      tables: { profiles: [{ user_id: USER_A }] },
      rpc: {
        fn_export_json_service: () => ({
          status: 404,
          json: {
            message:
              'Could not find the function public.fn_export_json_service in the schema cache',
            code: 'PGRST202',
          },
        }),
      },
      extra: (req) => {
        if (req.method === 'POST' && req.path === '/alert') {
          alerts.push(req.body);
          return { json: { ok: true } };
        }
        return undefined;
      },
    });

    const res = await runScript('backup.mjs', [], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      BACKUP_DIR: dir,
      ALERT_WEBHOOK_URL: `${server.url}/alert`,
    });

    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain('fn_export_json_service gagal');
    expect(res.stderr).toContain('migration 018');
    expect(fs.readdirSync(dir)).toHaveLength(0);

    const logPost = server.requests.find(
      (r) => r.method === 'POST' && r.path === '/rest/v1/sync_log',
    );
    const inserted = logPost?.body as {
      status?: string;
      detail?: { tahap?: string };
    };
    expect(inserted?.status).toBe('gagal');
    expect(inserted?.detail?.tahap).toBe('export');

    expect(alerts).toHaveLength(1);
    const alertText = JSON.stringify(alerts[0]);
    expect(alertText).toContain('backup gagal');
    expect(alertText).not.toContain(SERVICE_KEY);
    expect(alertText).not.toContain('Pemilik');
  });

  it('menolak bila ada lebih dari satu profil tanpa --user', async () => {
    const dir = tempDir();
    const server = await startMock({
      tables: {
        profiles: [{ user_id: USER_A }, { user_id: USER_B }],
      },
    });

    const res = await runScript('backup.mjs', [], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      BACKUP_DIR: dir,
    });

    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain('lebih dari satu profil');
    expect(fs.readdirSync(dir)).toHaveLength(0);
  });
});

// ============================================================
// scripts/check-health.mjs
// ============================================================
describe('scripts/check-health.mjs', () => {
  it('sehat: ping heartbeat, tanpa alert, abaikan kegagalan lama', async () => {
    let heartbeats = 0;
    const alerts: unknown[] = [];
    const now = Date.now();
    const server = await startMock({
      tables: {
        sync_log: [
          {
            id: 1,
            jenis: 'snapshot_harian',
            status: 'sukses',
            detail: {},
            created_at: new Date(now - 2 * HOUR).toISOString(),
          },
          {
            id: 2,
            jenis: 'reminder',
            status: 'sukses',
            detail: {},
            created_at: new Date(now - 3 * HOUR).toISOString(),
          },
          {
            id: 3,
            jenis: 'backup',
            status: 'sukses',
            detail: {},
            created_at: new Date(now - 24 * HOUR).toISOString(),
          },
          {
            id: 4,
            jenis: 'rekonsiliasi',
            status: 'gagal',
            detail: {},
            created_at: new Date(now - 30 * HOUR).toISOString(),
          },
        ],
      },
      extra: (req) => {
        if (req.method === 'GET' && req.path === '/heartbeat') {
          heartbeats += 1;
          return { json: { ok: true } };
        }
        if (req.method === 'POST' && req.path === '/alert') {
          alerts.push(req.body);
          return { json: { ok: true } };
        }
        return undefined;
      },
    });

    const res = await runScript('check-health.mjs', [], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      UPTIMEROBOT_HEARTBEAT_URL: `${server.url}/heartbeat`,
      ALERT_WEBHOOK_URL: `${server.url}/alert`,
    });

    expect(res.code).toBe(0);
    expect(res.stdout).toContain('Sehat');
    expect(heartbeats).toBe(1);
    expect(alerts).toHaveLength(0);
  });

  it('mendeteksi job gagal/sebagian, kirim alert, exit 1', async () => {
    let heartbeats = 0;
    const alerts: unknown[] = [];
    const now = Date.now();
    const server = await startMock({
      tables: {
        sync_log: [
          {
            id: 1,
            jenis: 'snapshot_harian',
            status: 'sukses',
            detail: {},
            created_at: new Date(now - 2 * HOUR).toISOString(),
          },
          {
            id: 2,
            jenis: 'reminder',
            status: 'sukses',
            detail: {},
            created_at: new Date(now - 2 * HOUR).toISOString(),
          },
          {
            id: 3,
            jenis: 'backup',
            status: 'sukses',
            detail: {},
            created_at: new Date(now - 12 * HOUR).toISOString(),
          },
          {
            id: 4,
            jenis: 'rekonsiliasi',
            status: 'sebagian',
            detail: {},
            created_at: new Date(now - HOUR).toISOString(),
          },
        ],
      },
      extra: (req) => {
        if (req.method === 'GET' && req.path === '/heartbeat') {
          heartbeats += 1;
          return { json: { ok: true } };
        }
        if (req.method === 'POST' && req.path === '/alert') {
          alerts.push(req.body);
          return { json: { ok: true } };
        }
        return undefined;
      },
    });

    const res = await runScript('check-health.mjs', [], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      UPTIMEROBOT_HEARTBEAT_URL: `${server.url}/heartbeat`,
      ALERT_WEBHOOK_URL: `${server.url}/alert`,
    });

    expect(res.code).toBe(1);
    expect(res.stderr).toContain('rekonsiliasi/sebagian');
    expect(heartbeats).toBe(0);
    expect(alerts).toHaveLength(1);
    expect(JSON.stringify(alerts[0])).toContain('rekonsiliasi/sebagian');
  });

  it('mendeteksi snapshot basi dan --max-snapshot-hours 0 menonaktifkannya', async () => {
    let heartbeats = 0;
    const alerts: unknown[] = [];
    const now = Date.now();
    const server = await startMock({
      tables: {
        sync_log: [
          {
            id: 1,
            jenis: 'snapshot_harian',
            status: 'sukses',
            detail: {},
            created_at: new Date(now - 200 * HOUR).toISOString(),
          },
          {
            id: 2,
            jenis: 'reminder',
            status: 'sukses',
            detail: {},
            created_at: new Date(now - HOUR).toISOString(),
          },
          {
            id: 3,
            jenis: 'backup',
            status: 'sukses',
            detail: {},
            created_at: new Date(now - HOUR).toISOString(),
          },
        ],
      },
      extra: (req) => {
        if (req.method === 'GET' && req.path === '/heartbeat') {
          heartbeats += 1;
          return { json: { ok: true } };
        }
        if (req.method === 'POST' && req.path === '/alert') {
          alerts.push(req.body);
          return { json: { ok: true } };
        }
        return undefined;
      },
    });

    const env = {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      UPTIMEROBOT_HEARTBEAT_URL: `${server.url}/heartbeat`,
      ALERT_WEBHOOK_URL: `${server.url}/alert`,
    };

    const basi = await runScript('check-health.mjs', [], env);
    expect(basi.code).toBe(1);
    expect(basi.stderr).toContain('Snapshot harian');
    expect(basi.stderr).toContain('melewati batas 96 jam');
    expect(alerts).toHaveLength(1);
    expect(heartbeats).toBe(0);

    alerts.length = 0;
    const nonaktif = await runScript(
      'check-health.mjs',
      ['--max-snapshot-hours', '0'],
      env,
    );
    expect(nonaktif.code).toBe(0);
    expect(nonaktif.stdout).toContain('Sehat');
    expect(heartbeats).toBe(1);
    expect(alerts).toHaveLength(0);
  });

  it('menolak anon/publishable key sebelum request', async () => {
    const server = await startMock({});
    const res = await runScript('check-health.mjs', [], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: ANON_KEY,
    });
    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain('bukan service role key');
    expect(server.requests).toHaveLength(0);
  });
});

// ============================================================
// scripts/restore.mjs
// ============================================================
interface RestoreBackup {
  schema_version: string;
  exported_at: string;
  tables: Record<string, Array<Record<string, unknown>>>;
}

function restoreBackup(): RestoreBackup {
  return {
    schema_version: '3.3',
    exported_at: '2026-12-17T10:00:00+07:00',
    tables: {
      profiles: [{ user_id: USER_A, nama: 'Pemilik Sumber' }],
      saham: [],
      sekuritas: [
        {
          id: '00000000-0000-0000-0000-000000000c11',
          user_id: USER_A,
          nama: 'Broker Restore',
        },
      ],
      import_batches: [],
      rencana_trading: [],
      transaksi: [
        { id: '00000000-0000-0000-0000-000000000c12', user_id: USER_A, seq: 1 },
      ],
      arus_dana: [
        { id: '00000000-0000-0000-0000-000000000c13', user_id: USER_A },
      ],
      dividen: [],
      aksi_korporasi: [],
      aksi_korporasi_kompensasi: [],
      transfer_saham: [],
      watchlist: [],
      harga_manual: [],
      harga_harian: [],
      benchmark_ihsg: [],
      hari_bursa: [],
    },
  };
}

function restoredTables(backup: RestoreBackup): Record<string, Array<Record<string, unknown>>> {
  const skip = new Set(['saham', 'harga_harian', 'benchmark_ihsg', 'hari_bursa']);
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  for (const [name, rows] of Object.entries(backup.tables)) {
    if (skip.has(name)) continue;
    if (name === 'profiles') {
      tables.profiles = [{ user_id: USER_B, nama: 'Pemilik Sumber' }];
      continue;
    }
    tables[name] = rows.map((row) => {
      const { user_id: _userId, ...rest } = row;
      void _userId;
      return { ...rest, user_id: USER_B };
    });
  }
  tables.posisi_saham = [
    {
      user_id: USER_B,
      sekuritas_id: BROKER_B,
      kode_saham: 'BBRI',
      lembar: 1,
      total_modal_beli: 1000,
      realized_pl: 0,
    },
  ];
  tables.posisi_lots = [
    {
      user_id: USER_B,
      sekuritas_id: BROKER_B,
      kode_saham: 'BBRI',
      lembar_sisa: 1,
      modal_sisa: 1000,
    },
  ];
  tables.jual_lot_allocations = [];
  tables.realized_korporasi = [];
  tables.v_cash_ledger = [
    { user_id: USER_B, amount: 500, referensi_id: 'r1', sumber: 'arus_dana' },
  ];
  tables.snapshot_portofolio = [{ user_id: USER_B, tanggal: '2026-12-17' }];
  return tables;
}

function writeBackupFile(dir: string, backup: unknown): string {
  const file = path.join(dir, 'backup.json');
  fs.writeFileSync(file, JSON.stringify(backup));
  return file;
}

function restoreRpc(backup: RestoreBackup) {
  const counts: Record<string, number> = {};
  for (const [name, rows] of Object.entries(backup.tables)) counts[name] = rows.length;
  return {
    fn_restore_json: () => ({
      json: {
        ok: true,
        user_id: USER_B,
        restored: counts,
        recomputed: true,
        snapshot_usang_sejak: '2026-12-10',
        perlu_snapshot: true,
        warnings: [],
      },
    }),
    fn_restore_snapshot_batch: () => ({
      json: {
        ok: true,
        rebuilt: 3,
        dari: '2026-12-10',
        sampai: '2026-12-12',
        lanjut: false,
      },
    }),
  };
}

describe('scripts/restore.mjs', () => {
  it('happy path: restore + snapshot batch + verifikasi lulus', async () => {
    const dir = tempDir();
    const backup = restoreBackup();
    const file = writeBackupFile(dir, backup);
    const server = await startMock({
      tables: restoredTables(backup),
      rpc: restoreRpc(backup),
    });

    const res = await runScript('restore.mjs', [file, '--user', USER_B, '--yes'], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    });

    expect(res.code).toBe(0);
    expect(res.stdout).toContain('Restore selesai dan verifikasi lulus');
    expect(res.stdout).toContain('Snapshot historis dibangun: 3 hari');
    expect(res.stdout).toContain('Info saldo kas (v_cash_ledger): 500');

    const restoreCall = server.requests.find(
      (r) => r.method === 'POST' && r.path === '/rest/v1/rpc/fn_restore_json',
    );
    expect(restoreCall?.body).toEqual({ p_data: backup, p_user: USER_B });

    const batchCall = server.requests.find(
      (r) =>
        r.method === 'POST' &&
        r.path === '/rest/v1/rpc/fn_restore_snapshot_batch',
    );
    expect(batchCall?.body).toEqual({ p_user: USER_B, p_maks_hari: 365 });
  });

  it('menolak key anon sebelum menghubungi jaringan', async () => {
    const dir = tempDir();
    const file = writeBackupFile(dir, restoreBackup());
    const server = await startMock({});

    const res = await runScript('restore.mjs', [file, '--user', USER_B, '--yes'], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: ANON_KEY,
    });

    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain('bukan service role key');
    expect(server.requests).toHaveLength(0);
  });

  it('menolak backup tidak valid secara lokal tanpa request', async () => {
    const dir = tempDir();
    const file = writeBackupFile(dir, {
      ...restoreBackup(),
      schema_version: '3.2',
    });
    const server = await startMock({});

    const res = await runScript('restore.mjs', [file, '--user', USER_B, '--yes'], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    });

    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain('schema_version backup harus 3.3');
    expect(server.requests).toHaveLength(0);
  });

  it('melaporkan penolakan fn_restore_json (target sudah terisi)', async () => {
    const dir = tempDir();
    const backup = restoreBackup();
    const file = writeBackupFile(dir, backup);
    const server = await startMock({
      tables: restoredTables(backup),
      rpc: {
        fn_restore_json: () => ({
          json: {
            ok: false,
            error_code: 'CONFLICT',
            message: 'CONFLICT: user tujuan sudah memiliki data',
          },
        }),
      },
    });

    const res = await runScript('restore.mjs', [file, '--user', USER_B, '--yes'], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    });

    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain('fn_restore_json menolak data');
    expect(res.stderr).toContain('CONFLICT');
  });

  it('gagal bila verifikasi jumlah baris tidak cocok', async () => {
    const dir = tempDir();
    const backup = restoreBackup();
    const file = writeBackupFile(dir, backup);
    const tables = restoredTables(backup);
    tables.transaksi = [];
    const server = await startMock({
      tables,
      rpc: restoreRpc(backup),
    });

    const res = await runScript('restore.mjs', [file, '--user', USER_B, '--yes'], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    });

    expect(res.code).not.toBe(0);
    expect(res.stdout).toContain('[GAGAL] Jumlah transaksi sama dengan backup');
    expect(res.stderr).toContain('Verifikasi gagal');
  });

  it('menolak bila --user/RESTORE_USER_ID tidak diisi', async () => {
    const dir = tempDir();
    const file = writeBackupFile(dir, restoreBackup());
    const server = await startMock({});

    const res = await runScript('restore.mjs', [file, '--yes'], {
      SUPABASE_URL: server.url,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    });

    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain('UUID user tujuan wajib diisi');
    expect(server.requests).toHaveLength(0);
  });
});
