#!/usr/bin/env node
// ============================================================
// scripts/backup.mjs
// Jurnal Saham IDX — Personal Edition
// Spec v3.3 §8.5, §12.5 Backup & Recovery
//
// Backup JSON terjadwal ke komputer/job runner sendiri melalui
// fn_export_json_service(p_user) sebagai service_role.
//
// Pemakaian:
//   SUPABASE_URL=https://xxx.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=... \
//   node scripts/backup.mjs
//
// Opsi:
//   --user, -u <uuid>   user yang dibackup (atau env BACKUP_USER_ID;
//                       jika kosong dan hanya ada 1 profil, otomatis)
//   --out, -o <dir>     folder output (default: env BACKUP_DIR atau ./backups)
//   --keep <n>          simpan n file backup terbaru (default 8; 0 = semua)
//   --help, -h          tampilkan bantuan
//
// Jangan pernah menaruh service key di frontend/repo. Script ini
// hanya mencetak ringkasan jumlah baris, bukan isi data.
// ============================================================

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_RE = /^jurnal-saham-backup-\d{4}-\d{2}-\d{2}\.json$/;

function printHelp() {
  console.log(`Pemakaian:
  SUPABASE_URL=https://PROJECT.supabase.co \\
  SUPABASE_SERVICE_ROLE_KEY=... \\
  node scripts/backup.mjs [--user UUID] [--out backups] [--keep 8]

Env:
  SUPABASE_URL / VITE_SUPABASE_URL   URL project Supabase
  SUPABASE_SERVICE_ROLE_KEY          wajib; jangan pernah di client/repo
  BACKUP_USER_ID                     user yang dibackup (opsional jika hanya 1 profil)
  BACKUP_DIR                         folder output (default ./backups)
  ALERT_WEBHOOK_URL                  opsional; POST JSON {text, content} bila backup gagal

Catatan:
  - Memanggil RPC fn_export_json_service (migration 018, service_role).
  - File bernama jurnal-saham-backup-YYYY-MM-DD.json (ditimpa jika tanggal sama).
  - --keep 0 menonaktifkan retensi; default menyimpan 8 terbaru.
  - Ringkasan backup juga dicatat ke sync_log (jika diizinkan).`);
}

function parseArgs(argv) {
  const opts = {
    help: false,
    user: undefined,
    out: undefined,
    keep: undefined,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--user' || arg === '-u') opts.user = argv[++i];
    else if (arg.startsWith('--user=')) opts.user = arg.slice('--user='.length);
    else if (arg === '--out' || arg === '-o') opts.out = argv[++i];
    else if (arg.startsWith('--out=')) opts.out = arg.slice('--out='.length);
    else if (arg === '--keep') opts.keep = argv[++i];
    else if (arg.startsWith('--keep=')) opts.keep = arg.slice('--keep='.length);
    else throw new Error(`Argumen tidak dikenal: ${arg}`);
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

function sanitizePesan(value) {
  return String(value ?? '')
    .replace(/https?:\/\/\S+/g, '[url]')
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}

function tulisBackup(data, outDir) {
  const exportedAt =
    typeof data.exported_at === 'string' ? data.exported_at : '';
  const tanggal = /^\d{4}-\d{2}-\d{2}/.test(exportedAt)
    ? exportedAt.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const namaFile = `jurnal-saham-backup-${tanggal}.json`;
  const finalPath = path.join(outDir, namaFile);
  const tempPath = `${finalPath}.${process.pid}.tmp`;
  const isi = `${JSON.stringify(data, null, 2)}\n`;

  fs.mkdirSync(outDir, { recursive: true });
  try {
    fs.writeFileSync(tempPath, isi, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tempPath, finalPath);
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // abaikan pembersihan file sementara
    }
    throw err;
  }
  return { finalPath, namaFile, bytes: Buffer.byteLength(isi, 'utf8') };
}

function pangkasBackup(outDir, keep) {
  if (!Number.isInteger(keep) || keep <= 0) return [];
  const files = fs
    .readdirSync(outDir)
    .filter((name) => FILE_RE.test(name))
    .sort()
    .reverse();
  const dihapus = [];
  for (const name of files.slice(keep)) {
    try {
      fs.unlinkSync(path.join(outDir, name));
      dihapus.push(name);
    } catch {
      // abaikan file yang gagal dihapus
    }
  }
  return dihapus;
}

async function catatSyncLog(supabase, status, detail) {
  try {
    const { error } = await supabase.from('sync_log').insert({
      jenis: 'backup',
      status,
      detail,
    });
    if (error) {
      console.warn(`  Peringatan: gagal mencatat sync_log (${error.message}).`);
    }
  } catch (err) {
    console.warn(
      `  Peringatan: gagal mencatat sync_log (${sanitizePesan(err instanceof Error ? err.message : err)}).`,
    );
  }
}

async function kirimAlert(pesan) {
  const webhook = (process.env.ALERT_WEBHOOK_URL ?? '').trim();
  if (!webhook) return;
  try {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: pesan, content: pesan }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.warn(`Peringatan: webhook alert mengembalikan HTTP ${res.status}.`);
    }
  } catch (err) {
    console.warn(
      `Peringatan: gagal mengirim webhook alert (${err instanceof Error ? err.message : String(err)}).`,
    );
  }
}

async function resolveUserId(supabase, userId) {
  if (userId) {
    if (!UUID_RE.test(userId)) {
      throw new Error('UUID user tidak valid (--user / BACKUP_USER_ID).');
    }
    return userId;
  }
  const { data, error } = await supabase
    .from('profiles')
    .select('user_id')
    .limit(2);
  if (error) {
    throw new Error(`Gagal membaca profiles: ${error.message}`);
  }
  if (!data || data.length === 0) {
    throw new Error('Tidak ada profil. Buat user auth terlebih dahulu.');
  }
  if (data.length > 1) {
    throw new Error(
      'Ada lebih dari satu profil; tentukan user dengan --user atau BACKUP_USER_ID.',
    );
  }
  return data[0].user_id;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const url = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url) throw new Error('SUPABASE_URL (atau VITE_SUPABASE_URL) belum diisi.');
  if (!serviceKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY belum diisi.');
  const role = jwtRole(serviceKey);
  if (role !== null && role !== 'service_role') {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY bukan service role key. Jangan memakai anon/publishable key.',
    );
  }

  const keepRaw = opts.keep ?? process.env.BACKUP_KEEP ?? '8';
  const keep = Number(keepRaw);
  if (!Number.isInteger(keep) || keep < 0) {
    throw new Error('--keep harus bilangan bulat >= 0.');
  }
  const outDir = path.resolve(
    opts.out ?? process.env.BACKUP_DIR ?? path.join(process.cwd(), 'backups'),
  );

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const userId = await resolveUserId(
    supabase,
    (opts.user ?? process.env.BACKUP_USER_ID ?? '').trim(),
  );

  const { data, error } = await supabase.rpc('fn_export_json_service', {
    p_user: userId,
  });
  if (error) {
    const hint = /could not find|schema cache/i.test(error.message)
      ? ' Pastikan migration 018_backup_service.sql sudah diterapkan.'
      : '';
    await catatSyncLog(supabase, 'gagal', {
      tahap: 'export',
      pesan: sanitizePesan(error.message),
    });
    throw new Error(`fn_export_json_service gagal: ${error.message}.${hint}`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('fn_export_json_service mengembalikan data tidak valid.');
  }
  if (data.ok === false || data.error_code) {
    throw new Error(
      `fn_export_json_service menolak: ${data.message ?? data.error_code ?? 'tanpa keterangan'}`,
    );
  }
  if (data.schema_version !== '3.3') {
    throw new Error(
      `schema_version backup harus 3.3 (ditemukan: ${String(data.schema_version)})`,
    );
  }
  if (!data.tables || typeof data.tables !== 'object' || Array.isArray(data.tables)) {
    throw new Error('Bagian "tables" pada backup tidak ditemukan.');
  }

  const { finalPath, namaFile, bytes } = tulisBackup(data, outDir);
  const tables = data.tables;
  let totalBaris = 0;
  const ringkasan = [];
  for (const [table, rows] of Object.entries(tables)) {
    const count = Array.isArray(rows) ? rows.length : 0;
    totalBaris += count;
    ringkasan.push(`${table}=${count}`);
  }
  console.log(`Backup tersimpan: ${finalPath}`);
  console.log(`  Ukuran: ${bytes} byte, ${Object.keys(tables).length} tabel, ${totalBaris} baris.`);
  console.log(`  Rincian: ${ringkasan.join(', ')}`);

  const dihapus = pangkasBackup(outDir, keep);
  if (dihapus.length > 0) {
    console.log(`  Retensi --keep ${keep}: ${dihapus.length} backup lama dihapus.`);
  }

  await catatSyncLog(supabase, 'sukses', {
    file: namaFile,
    bytes,
    total_baris: totalBaris,
    jumlah_tabel: Object.keys(tables).length,
  });
  console.log('Selesai.');
}

main().catch(async (err) => {
  const pesan = `Gagal: ${err instanceof Error ? err.message : String(err)}`;
  console.error(`\n${pesan}`);
  await kirimAlert(`Jurnal Saham IDX backup gagal: ${sanitizePesan(err instanceof Error ? err.message : err)}`);
  process.exitCode = 1;
});
