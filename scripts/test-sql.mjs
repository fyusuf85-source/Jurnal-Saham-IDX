#!/usr/bin/env node
// ============================================================
// scripts/test-sql.mjs
// Jurnal Saham IDX — Personal Edition
//
// Menjalankan SQL test suite (supabase/tests/*.sql) di PGlite
// (PostgreSQL WASM) tanpa Docker / Supabase CLI.
//
// Alur:
// 1. Buat database PGlite baru per file test.
// 2. Pasang stub Supabase: schema auth, auth.users, auth.uid(),
//    role anon / authenticated / service_role (bypassrls).
// 3. Terapkan semua migration supabase/migrations/*.sql urut.
// 4. Jalankan file test di dalam transaksi yang di-rollback.
// 5. Baca baris hasil `select ... from test_hasil` dan laporkan.
//
// Exit code 1 jika ada error SQL, tidak ada hasil, atau ada
// baris dengan ok=false.
//
// Pemakaian:
//   node scripts/test-sql.mjs            # semua file
//   node scripts/test-sql.mjs 001 003    # filter nama file
// ============================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(root, 'supabase', 'migrations');
const testsDir = path.join(root, 'supabase', 'tests');

const filters = process.argv.slice(2).filter((a) => !a.startsWith('-'));

function readMigration(file) {
  // PGlite sudah menyediakan pgcrypto; ekstensi tidak perlu dibuat.
  return fs
    .readFileSync(path.join(migrationsDir, file), 'utf8')
    .replace(/create extension if not exists pgcrypto;/gi, '');
}

async function setupDb() {
  const db = new PGlite();
  await db.exec(`
    create schema auth;
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create table auth.users (
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb
    );
    create or replace function auth.uid() returns uuid
    language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    -- Tiru default privilege Supabase untuk service_role (bypass RLS).
    grant usage on schema public to service_role;
    alter default privileges in schema public
      grant select, insert, update, delete on tables to service_role;
    alter default privileges in schema public
      grant usage, select on sequences to service_role;
    alter default privileges in schema public
      grant execute on functions to service_role;
  `);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const f of files) {
    try {
      await db.exec(readMigration(f));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`migration ${f} gagal: ${msg}`, { cause: err });
    }
  }
  return db;
}

function extractResults(execResults) {
  const rows = [];
  for (const r of execResults ?? []) {
    if (!r || !Array.isArray(r.rows) || r.rows.length === 0) continue;
    const names = new Set((r.fields ?? []).map((f) => f.name));
    if (names.has('no') && names.has('nama') && names.has('ok')) {
      rows.push(...r.rows);
    }
  }
  return rows;
}

async function runFile(file) {
  const full = path.join(testsDir, file);
  const sql = fs.readFileSync(full, 'utf8');
  const db = await setupDb();
  try {
    const res = await db.exec(sql);
    return extractResults(res);
  } finally {
    await db.close();
  }
}

async function main() {
  if (!fs.existsSync(testsDir)) {
    console.error(`Folder test tidak ditemukan: ${testsDir}`);
    process.exit(1);
  }

  let files = fs
    .readdirSync(testsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  if (filters.length > 0) {
    files = files.filter((f) => filters.some((p) => f.includes(p)));
  }
  if (files.length === 0) {
    console.error('Tidak ada file test SQL yang cocok.');
    process.exit(1);
  }

  let total = 0;
  let failed = 0;
  let fileErrors = 0;
  const failedRows = [];

  for (const file of files) {
    process.stdout.write(`\n▶ ${file}\n`);
    let rows;
    try {
      rows = await runFile(file);
    } catch (err) {
      fileErrors += 1;
      console.error(`  ✖ ERROR: ${err.message}`);
      continue;
    }

    if (rows.length === 0) {
      fileErrors += 1;
      console.error('  ✖ ERROR: tidak ada baris hasil test_hasil (apakah file berakhir dengan select ... from test_hasil?)');
      continue;
    }

    for (const row of rows) {
      total += 1;
      const ok = row.ok === true || row.ok === 't' || row.ok === 'true';
      if (ok) {
        console.log(`  ✔ ${row.no.padEnd(5)} ${row.nama}`);
      } else {
        failed += 1;
        failedRows.push({ file, ...row });
        console.log(`  ✖ ${row.no.padEnd(5)} ${row.nama}`);
        if (row.detail) console.log(`      detail: ${row.detail}`);
      }
    }
  }

  console.log('\n============================================================');
  console.log(
    `SQL test: ${total - failed}/${total} lulus` +
      (fileErrors > 0 ? `, ${fileErrors} file error` : '') +
      (failed > 0 ? `, ${failed} gagal` : '')
  );

  if (fileErrors > 0 || failed > 0 || total === 0) {
    if (failedRows.length > 0) {
      console.error('\nTest gagal:');
      for (const r of failedRows) {
        console.error(`- [${r.file}] ${r.no} ${r.nama}: ${r.detail ?? ''}`);
      }
    }
    process.exit(1);
  }
  console.log('Semua SQL test lulus.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
