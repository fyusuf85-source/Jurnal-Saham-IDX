#!/usr/bin/env node
// ============================================================
// scripts/restore.mjs
// Jurnal Saham IDX — Personal Edition
// Spec v3.3 §8.6, §18.11
//
// Memulihkan backup JSON (hasil rpc_export_json) ke project
// Supabase kosong yang sudah menjalankan seluruh migration.
//
// Script ini berjalan di komputer sendiri dan memakai service_role
// HANYA lewat environment variable. Jangan pernah menaruh service
// key di frontend atau mengirimnya ke browser.
//
// Pemakaian:
//   SUPABASE_URL=https://xxx.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=... \
//   node scripts/restore.mjs backup.json --user <uuid-user-baru>
//
// Opsi:
//   --user, -u <uuid>   user auth tujuan (wajib; atau env RESTORE_USER_ID)
//   --yes, -y           lewati konfirmasi interaktif
//   --help, -h          tampilkan bantuan
// ============================================================

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createClient } from '@supabase/supabase-js';

const REQUIRED_TABLES = [
  'profiles',
  'saham',
  'sekuritas',
  'import_batches',
  'rencana_trading',
  'transaksi',
  'arus_dana',
  'dividen',
  'aksi_korporasi',
  'aksi_korporasi_kompensasi',
  'transfer_saham',
  'watchlist',
  'harga_manual',
  'harga_harian',
  'benchmark_ihsg',
  'hari_bursa',
];

const OPTIONAL_TABLES = [
  'notifikasi',
  'reminder_dismissed',
  'log_perubahan',
  'sync_log',
];

// Tabel milik user yang jumlah barisnya diverifikasi setelah restore.
const USER_TABLES = [
  'profiles',
  'sekuritas',
  'import_batches',
  'rencana_trading',
  'transaksi',
  'arus_dana',
  'dividen',
  'aksi_korporasi',
  'aksi_korporasi_kompensasi',
  'transfer_saham',
  'watchlist',
  'harga_manual',
  'notifikasi',
  'reminder_dismissed',
  'log_perubahan',
];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function printHelp() {
  console.log(`Pemulihan backup Jurnal Saham IDX

Pemakaian:
  SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \\
    node scripts/restore.mjs <file-backup.json> --user <uuid-user-baru> [--yes]

Environment:
  SUPABASE_URL (atau VITE_SUPABASE_URL)   URL project Supabase tujuan.
  SUPABASE_SERVICE_ROLE_KEY               Service role key project tujuan.
  RESTORE_USER_ID                         Alternatif pengganti --user.

Langkah sebelum menjalankan script (lihat docs/RESTORE.md):
  1. Siapkan project Supabase baru dan jalankan migration 001–018.
  2. Buat satu user auth dengan email yang sama; salin UUID user.
  3. Jalankan script ini dari komputer sendiri.
  4. Login ke aplikasi, lalu buka Laporan untuk menjalankan rpc_rekonsiliasi.

Script tidak mencetak email, token, maupun service key.`);
}

function parseArgs(argv) {
  const opts = { file: null, user: null, yes: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--yes' || arg === '-y') {
      opts.yes = true;
    } else if (arg === '--user' || arg === '-u') {
      i += 1;
      if (i >= argv.length) throw new Error('Opsi --user membutuhkan nilai UUID.');
      opts.user = argv[i];
    } else if (arg.startsWith('--user=')) {
      opts.user = arg.slice('--user='.length);
    } else if (arg.startsWith('--')) {
      throw new Error(`Opsi tidak dikenal: ${arg}`);
    } else if (opts.file === null) {
      opts.file = arg;
    } else {
      throw new Error(`Argumen berlebih: ${arg}`);
    }
  }
  return opts;
}

function jwtRole(key) {
  if (key.startsWith('sb_secret_')) return 'service_role';
  if (key.startsWith('sb_publishable_')) return 'anon';
  const parts = key.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    );
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

function validateBackup(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('File backup tidak berupa objek JSON.');
  }
  if (data.schema_version !== '3.3') {
    throw new Error(
      `schema_version backup harus 3.3 (ditemukan: ${String(data.schema_version ?? 'tidak ada')}).`,
    );
  }
  if (
    data.tables === null ||
    typeof data.tables !== 'object' ||
    Array.isArray(data.tables)
  ) {
    throw new Error('Bagian "tables" pada backup tidak ditemukan.');
  }
  for (const table of [...REQUIRED_TABLES, ...OPTIONAL_TABLES]) {
    if (table in data.tables) {
      if (!Array.isArray(data.tables[table])) {
        throw new Error(`Tabel ${table} pada backup harus berupa array.`);
      }
    }
  }
  for (const table of REQUIRED_TABLES) {
    if (!(table in data.tables)) {
      throw new Error(`Tabel wajib ${table} tidak ada pada backup.`);
    }
  }
}

function printBackupSummary(tables) {
  console.log('Ringkasan isi backup:');
  for (const table of [...REQUIRED_TABLES, ...OPTIONAL_TABLES]) {
    if (table in tables) {
      console.log(`  - ${table}: ${tables[table].length} baris`);
    }
  }
}

async function fetchAll(
  client,
  table,
  columns,
  userId,
  { orderBy = ['id'], pageSize = 1000 } = {},
) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    let query = client.from(table).select(columns);
    for (const column of orderBy) {
      query = query.order(column, { ascending: true });
    }
    query = query.range(from, from + pageSize - 1);
    if (userId) query = query.eq('user_id', userId);
    const { data, error } = await query;
    if (error) throw new Error(`Gagal membaca ${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

async function countRows(client, table, userId, { neq = false } = {}) {
  let query = client
    .from(table)
    .select('user_id', { count: 'exact', head: true });
  query = neq ? query.neq('user_id', userId) : query.eq('user_id', userId);
  const { count, error } = await query;
  if (error) throw new Error(`Gagal menghitung ${table}: ${error.message}`);
  return count ?? 0;
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const filePath = opts.file;
  if (!filePath) throw new Error('Path file backup JSON wajib diisi.');
  const userId = (opts.user ?? process.env.RESTORE_USER_ID ?? '').trim();
  if (!UUID_RE.test(userId)) {
    throw new Error(
      'UUID user tujuan wajib diisi lewat --user atau env RESTORE_USER_ID.',
    );
  }

  const url = (
    process.env.SUPABASE_URL ??
    process.env.VITE_SUPABASE_URL ??
    ''
  ).trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url) {
    throw new Error('SUPABASE_URL (atau VITE_SUPABASE_URL) belum diisi.');
  }
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY belum diisi.');
  }
  const role = jwtRole(serviceKey);
  if (role !== null && role !== 'service_role') {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY bukan service role key. Jangan memakai anon/publishable key.',
    );
  }

  const resolved = path.resolve(filePath);
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) throw new Error('Path backup bukan file.');
  let backup;
  try {
    backup = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  } catch {
    throw new Error('File backup bukan JSON yang valid.');
  }
  validateBackup(backup);
  printBackupSummary(backup.tables);

  // Konfirmasi sebelum menulis apa pun. Restore hanya untuk project kosong.
  if (!opts.yes) {
    if (!input.isTTY) {
      throw new Error(
        'Restore membutuhkan konfirmasi. Jalankan ulang dengan --yes di mode non-interaktif.',
      );
    }
    const rl = readline.createInterface({ input, output });
    try {
      const answer = (
        await rl.question(
          'Ketik PULIHKAN untuk melanjutkan restore ke project tujuan: ',
        )
      ).trim();
      if (answer !== 'PULIHKAN') {
        console.log('Restore dibatalkan.');
        return;
      }
    } finally {
      rl.close();
    }
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // ---------- 1. Restore sumber + recompute derived ----------
  console.log('\nMemanggil fn_restore_json...');
  const { data: restoreResult, error: restoreError } = await supabase.rpc(
    'fn_restore_json',
    { p_data: backup, p_user: userId },
  );
  if (restoreError) {
    throw new Error(`fn_restore_json gagal: ${restoreError.message}`);
  }
  if (!restoreResult?.ok) {
    throw new Error(
      `fn_restore_json menolak data: ${restoreResult?.message ?? 'tanpa keterangan'}`,
    );
  }
  console.log(`  Baris dipulihkan: ${JSON.stringify(restoreResult.restored)}`);
  console.log(
    `  Replay derived selesai. Awal snapshot historis: ${restoreResult.snapshot_usang_sejak ?? '-'}`,
  );

  // ---------- 2. Bangun snapshot historis per batch (maks 365 hari) ----------
  let totalSnapshot = 0;
  let snapshotGuard = 0;
  let snapshotDone = restoreResult.snapshot_usang_sejak == null;
  while (!snapshotDone && snapshotGuard < 500) {
    snapshotGuard += 1;
    const { data: batch, error: batchError } = await supabase.rpc(
      'fn_restore_snapshot_batch',
      { p_user: userId, p_maks_hari: 365 },
    );
    if (batchError) {
      throw new Error(`fn_restore_snapshot_batch gagal: ${batchError.message}`);
    }
    if (!batch?.ok) {
      throw new Error(
        `fn_restore_snapshot_batch menolak: ${batch?.message ?? 'tanpa keterangan'}`,
      );
    }
    totalSnapshot += Number(batch.rebuilt ?? 0);
    if (!batch.lanjut) snapshotDone = true;
  }
  if (!snapshotDone) {
    throw new Error('Rebuild snapshot historis belum selesai setelah 500 batch.');
  }
  console.log(`  Snapshot historis dibangun: ${totalSnapshot} hari.`);

  // ---------- 3. Verifikasi integritas ----------
  console.log('\nVerifikasi:');
  const checks = [];
  const addCheck = (label, pass, detail) => {
    checks.push({ label, pass });
    console.log(`  [${pass ? 'OK' : 'GAGAL'}] ${label}${detail ? ` — ${detail}` : ''}`);
  };

  // a. Jumlah baris tabel user = backup.
  for (const table of USER_TABLES) {
    if (!(table in backup.tables)) continue;
    const expected = backup.tables[table].length;
    const actual = await countRows(supabase, table, userId);
    addCheck(
      `Jumlah ${table} sama dengan backup`,
      actual === expected,
      `backup ${expected}, hasil ${actual}`,
    );
  }

  // b. Tidak ada baris milik user lain pada tabel user.
  let totalOther = 0;
  for (const table of USER_TABLES) {
    totalOther += await countRows(supabase, table, userId, { neq: true });
  }
  addCheck(
    'Tidak ada baris lintas user pada tabel user',
    totalOther === 0,
    totalOther === 0 ? '0 baris user lain' : `${totalOther} baris user lain ditemukan`,
  );

  // c. posisi_lots = posisi_saham (lembar dan modal).
  const posisiRows = await fetchAll(
    supabase,
    'posisi_saham',
    'sekuritas_id,kode_saham,lembar,total_modal_beli,realized_pl',
    userId,
    { orderBy: ['kode_saham', 'sekuritas_id'] },
  );
  const lotRows = await fetchAll(
    supabase,
    'posisi_lots',
    'sekuritas_id,kode_saham,lembar_sisa,modal_sisa',
    userId,
  );
  const lotAgg = new Map();
  for (const lot of lotRows) {
    const key = `${lot.sekuritas_id}|${lot.kode_saham}`;
    const agg = lotAgg.get(key) ?? { lembar: 0, modal: 0 };
    agg.lembar += Number(lot.lembar_sisa);
    agg.modal += Number(lot.modal_sisa);
    lotAgg.set(key, agg);
  }
  let posisiConsistent = true;
  for (const pos of posisiRows) {
    const key = `${pos.sekuritas_id}|${pos.kode_saham}`;
    const agg = lotAgg.get(key) ?? { lembar: 0, modal: 0 };
    if (
      Number(pos.lembar) !== agg.lembar ||
      Math.abs(round2(pos.total_modal_beli) - round2(agg.modal)) > 0.01
    ) {
      posisiConsistent = false;
      break;
    }
  }
  if (posisiConsistent && lotAgg.size !== posisiRows.length) {
    // Pastikan tidak ada lot tanpa baris posisi_saham.
    const posKeys = new Set(
      posisiRows.map((p) => `${p.sekuritas_id}|${p.kode_saham}`),
    );
    for (const key of lotAgg.keys()) {
      if (!posKeys.has(key)) {
        posisiConsistent = false;
        break;
      }
    }
  }
  addCheck(
    'sum(modal_sisa) = total_modal_beli dan lembar lot = posisi_saham',
    posisiConsistent,
  );

  // d. Realized posisi = alokasi jual + realized korporasi.
  const jualRows = await fetchAll(
    supabase,
    'jual_lot_allocations',
    'realized_pl',
    userId,
  );
  const korpRows = await fetchAll(
    supabase,
    'realized_korporasi',
    'realized_pl',
    userId,
  );
  const totalJual = jualRows.reduce((s, r) => s + Number(r.realized_pl), 0);
  const totalKorp = korpRows.reduce((s, r) => s + Number(r.realized_pl), 0);
  const totalPosisiRealized = posisiRows.reduce(
    (s, r) => s + Number(r.realized_pl),
    0,
  );
  addCheck(
    'realized jual + realized korporasi = realized posisi',
    Math.abs(
      round2(totalJual + totalKorp) - round2(totalPosisiRealized),
    ) <= 0.01,
    `jual ${round2(totalJual)}, korporasi ${round2(totalKorp)}, posisi ${round2(totalPosisiRealized)}`,
  );

  // e. Saldo kas & jumlah snapshot (ditampilkan untuk pembanding manual).
  const kasRows = await fetchAll(supabase, 'v_cash_ledger', 'amount', userId, {
    orderBy: ['referensi_id', 'sumber'],
  });
  const saldoKas = kasRows.reduce((s, r) => s + Number(r.amount), 0);
  const { count: snapshotCount, error: snapshotError } = await supabase
    .from('snapshot_portofolio')
    .select('user_id', { count: 'exact', head: true })
    .eq('user_id', userId);
  if (snapshotError) {
    throw new Error(`Gagal menghitung snapshot: ${snapshotError.message}`);
  }
  console.log(`  Info saldo kas (v_cash_ledger): ${round2(saldoKas)}`);
  console.log(`  Info baris snapshot_portofolio: ${snapshotCount ?? 0}`);

  const failed = checks.filter((c) => !c.pass);
  if (failed.length > 0) {
    throw new Error(
      `Verifikasi gagal pada ${failed.length} pemeriksaan. Periksa output di atas.`,
    );
  }

  console.log('\nRestore selesai dan verifikasi lulus.');
  console.log(
    'Langkah berikutnya: login ke aplikasi, buka halaman Laporan (rpc_rekonsiliasi), ' +
      'lalu bandingkan posisi, saldo kas, dan realized dengan catatan backup.',
  );
}

main().catch((err) => {
  console.error(`\nGagal: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
