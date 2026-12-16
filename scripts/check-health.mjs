#!/usr/bin/env node
// ============================================================
// scripts/check-health.mjs
// Jurnal Saham IDX — Personal Edition
// Spec v3.3 §9.3 Cron, §12.5 Backup & Recovery
//
// Memeriksa sync_log (service_role) lalu:
// - keluar kode 1 bila ada job gagal/sebagian dalam jendela jam,
//   atau snapshot/reminder/backup basi;
// - opsional kirim alert ke ALERT_WEBHOOK_URL (Discord/Slack/generic);
// - opsional ping UPTIMEROBOT_HEARTBEAT_URL saat sehat.
//
// Pemakaian:
//   SUPABASE_URL=https://xxx.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=... \
//   node scripts/check-health.mjs
//
// Opsi:
//   --hours <n>             jendela cek kegagalan (default 24)
//   --max-snapshot-hours <n> batas snapshot sukses terakhir (default 96; 0=nonaktif)
//   --max-reminder-hours <n> batas reminder sukses terakhir (default 96; 0=nonaktif)
//   --max-backup-days <n>   batas backup sukses terakhir (default 8; 0=nonaktif)
//   --help, -h
// ============================================================

const UUID_JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function printHelp() {
  console.log(`Pemakaian:
  SUPABASE_URL=https://PROJECT.supabase.co \\
  SUPABASE_SERVICE_ROLE_KEY=... \\
  node scripts/check-health.mjs [--hours 24] [--max-snapshot-hours 96] [--max-reminder-hours 96] [--max-backup-days 8]

Env:
  SUPABASE_URL / VITE_SUPABASE_URL   URL project Supabase
  SUPABASE_SERVICE_ROLE_KEY          wajib (sync_log service-only)
  ALERT_WEBHOOK_URL                  opsional; POST JSON {text, content} saat bermasalah
  UPTIMEROBOT_HEARTBEAT_URL          opsional; di-GET saat semua sehat

Exit code 0 jika sehat, 1 jika ada masalah.`);
}

function parseArgs(argv) {
  const opts = {
    help: false,
    hours: 24,
    maxSnapshotHours: 96,
    maxReminderHours: 96,
    maxBackupDays: 8,
  };
  const ambilAngka = (value, nama) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
      throw new Error(`${nama} harus angka >= 0.`);
    }
    return n;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const [flag, inline] = arg.includes('=') ? arg.split('=', 2) : [arg, undefined];
    const next = () => inline ?? argv[++i];
    if (flag === '--help' || flag === '-h') opts.help = true;
    else if (flag === '--hours') opts.hours = ambilAngka(next(), '--hours');
    else if (flag === '--max-snapshot-hours') {
      opts.maxSnapshotHours = ambilAngka(next(), '--max-snapshot-hours');
    } else if (flag === '--max-reminder-hours') {
      opts.maxReminderHours = ambilAngka(next(), '--max-reminder-hours');
    } else if (flag === '--max-backup-days') {
      opts.maxBackupDays = ambilAngka(next(), '--max-backup-days');
    } else {
      throw new Error(`Argumen tidak dikenal: ${arg}`);
    }
  }
  return opts;
}

function jwtRole(key) {
  if (key.startsWith('sb_secret_')) return 'service_role';
  if (key.startsWith('sb_publishable_')) return 'anon';
  if (!UUID_JWT_RE.test(key)) return null;
  const parts = key.split('.');
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    );
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

async function supabaseGet(url, key, pathAndQuery) {
  const res = await fetch(`${url}/rest/v1/${pathAndQuery}`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Supabase REST ${res.status}: ${body.slice(0, 200)}`);
  }
  return res.json();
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

async function pingHeartbeat() {
  const hb = (process.env.UPTIMEROBOT_HEARTBEAT_URL ?? '').trim();
  if (!hb) return;
  try {
    const res = await fetch(hb, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      console.warn(`Peringatan: heartbeat mengembalikan HTTP ${res.status}.`);
    }
  } catch (err) {
    console.warn(
      `Peringatan: gagal mengirim heartbeat (${err instanceof Error ? err.message : String(err)}).`,
    );
  }
}

function umurJam(iso, now) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return (now - t) / 3_600_000;
}

function formatWaktu(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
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
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url) throw new Error('SUPABASE_URL (atau VITE_SUPABASE_URL) belum diisi.');
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY belum diisi.');
  const role = jwtRole(key);
  if (role !== null && role !== 'service_role') {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY bukan service role key. Jangan memakai anon/publishable key.',
    );
  }

  const now = Date.now();
  const since = new Date(now - opts.hours * 3_600_000).toISOString();
  const masalah = [];

  const gagal = await supabaseGet(
    url,
    key,
    `sync_log?select=id,jenis,status,detail,created_at&status=in.(gagal,sebagian)&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=20`,
  );
  if (Array.isArray(gagal) && gagal.length > 0) {
    const rincian = gagal
      .slice(0, 5)
      .map((r) => `${r.jenis}/${r.status} @ ${formatWaktu(r.created_at)}`)
      .join('; ');
    masalah.push(
      `${gagal.length} job gagal/sebagian dalam ${opts.hours} jam terakhir: ${rincian}`,
    );
  }

  const cekTerakhir = async (jenis, label, batas, faktor, satuan) => {
    if (batas <= 0) return;
    const rows = await supabaseGet(
      url,
      key,
      `sync_log?select=jenis,status,detail,created_at&jenis=eq.${encodeURIComponent(jenis)}&status=eq.sukses&order=created_at.desc&limit=1`,
    );
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row) {
      masalah.push(`${label}: belum ada catatan sukses (${jenis}).`);
      return;
    }
    const jam = umurJam(row.created_at, now);
    console.log(
      `${label}: terakhir sukses ${formatWaktu(row.created_at)}` +
        (jam === null ? '' : ` (${Math.round(jam * 10) / 10} jam lalu).`),
    );
    if (jam !== null && jam > batas * faktor) {
      masalah.push(
        `${label}: sukses terakhir ${Math.round(jam * 10) / 10} jam lalu, melewati batas ${batas} ${satuan}.`,
      );
    }
  };

  await cekTerakhir('snapshot_harian', 'Snapshot harian', opts.maxSnapshotHours, 1, 'jam');
  await cekTerakhir('reminder', 'Reminder', opts.maxReminderHours, 1, 'jam');
  await cekTerakhir('backup', 'Backup', opts.maxBackupDays, 24, 'hari');

  if (masalah.length === 0) {
    console.log(`Sehat: tidak ada masalah sync_log dalam ${opts.hours} jam terakhir.`);
    await pingHeartbeat();
    return;
  }

  const pesan = `Jurnal Saham IDX bermasalah:\n- ${masalah.join('\n- ')}`;
  console.error(pesan);
  await kirimAlert(pesan);
  process.exitCode = 1;
}

main().catch(async (err) => {
  const pesan = `Jurnal Saham IDX health check gagal: ${err instanceof Error ? err.message : String(err)}`;
  console.error(pesan);
  await kirimAlert(pesan);
  process.exitCode = 1;
});
