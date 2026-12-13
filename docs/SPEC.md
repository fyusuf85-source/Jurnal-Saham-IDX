# MASTER PROMPT PACK — JURNAL SAHAM IDX
## PERSONAL EDITION — Single User, Multi-Broker

**Versi:** 3.3 — Personal Edition (konsolidasi v3.2 + amendemen §18)  
**Tanggal:** 13 Desember 2026  
**Status:** **CANONICAL untuk pemakaian pribadi — menggantikan v3.2**  
**Pemilik:** satu pengguna (Anda)  
**Akses:** PWA dari HP dan laptop, sinkron via Supabase  
**Scope:** transaksi, FIFO, posisi per broker, dashboard, laporan, rencana, skor, dividen, split, transfer, impor  
**Bukan:** SaaS, bukan multi-user, bukan produk komersil, bukan aplikasi eksekusi trade, bukan penasihat investasi

> **Aturan utama:** file ini adalah satu sumber kebenaran untuk aplikasi pribadi Anda. Jika ada prompt lama (termasuk `MASTER_PROMPT_JURNAL_SAHAM_IDX_v2.md`) yang bertentangan, **file ini yang menang** untuk pemakaian pribadi. Untuk koreksi teknis v3.2, ikuti §17. Untuk amendemen implementasi v3.3, ikuti **§18**. Jika §1–§17 bertentangan dengan §18, **§18 yang menang** hanya untuk topik yang diubahnya.

> **Catatan v3.3:** §18 menetapkan keputusan implementasi yang sebelumnya ambigu: hybrid write path, `modal_sisa` per lot, split in-place, cash compensation persisten, satu mesin replay, composite ownership sejak migration 001, backup lengkap, security matrix RPC, HMETD, idempotency, satuan `lembar`, serta perbaikan penomoran test. Semua migration dan prompt implementasi wajib merujuk §18.

---

## Keputusan Personal — LOCKED (12 Des 2026; dipertahankan pada v3.2)

| # | Keputusan | Status | Konsekuensi |
|---|---|---|---|
| P-1 | **Single user** — satu akun, hanya Anda | ✅ Final | Tidak ada registrasi publik, tidak ada multi-tenant |
| P-2 | **Lokal dulu, online belakangan** | ✅ Final | Tahap 1: Supabase lokal (Docker) di komputer. Tahap 2: cloud + HP |
| P-3 | **Fitur lengkap** | ✅ Final | Rencana, skor, dividen, split, impor, watchlist, reminder |
| P-4 | **Transfer antar broker sejak awal** | ✅ Final | Two-leg accounting; cost basis dipertahankan |
| P-5 | **Global replay per user** | ✅ Final | Semua broker dihitung dalam satu replay kronologis |
| P-6 | **Split dengan event replay** | ✅ Final | Tidak memutasi transaksi historis; total modal tetap |
| P-7 | **Tanpa monetisasi/PDP komersil** | ✅ Final | Tidak ada Pro, Midtrans, pricing, consent flow |
| P-8 | **Satu environment produksi + backup** | ✅ Final | Local dev + production; backup wajib |
| P-9 | **React + Vite** | ✅ Final | PWA mobile-first; bukan Next.js |

> Keputusan di atas tidak perlu ditanyakan lagi ke AI. Jika AI menyarankan multi-user, subscription, atau Next.js, tolak dan rujuk tabel ini.

---

## Ringkasan Perubahan v3.3 (WAJIB DIBACA)

| # | Keputusan v3.3 | Dampak utama | Rujukan |
|---|---|---|---|
| V-1 | **Hybrid write path** | Tabel event kompleks hanya ditulis lewat RPC `security definer`; tabel sederhana boleh direct write dengan RLS + trigger. Grant DML dicabut eksplisit. | §18.1, §18.8 |
| V-2 | **`modal_sisa` per lot** | Modal rupiah menjadi sumber kebenaran; `harga_net` menjadi tampilan/derivasi. Split dan transfer menjaga total modal eksak. | §18.2, §18.4 |
| V-3 | **Split in-place** | Lot tidak dipecah menjadi lot turunan; `unique(transaksi_beli_id)` tetap berlaku. Jejak before/after disimpan di alokasi aksi korporasi. | §18.5 |
| V-4 | **Cash compensation persisten** | Harga kompensasi disimpan di tabel input, bukan di tabel hasil replay. Realized cash-in-lieu dicatat terpisah dan masuk agregat. | §18.6 |
| V-5 | **Satu mesin replay** | `fn_replay_core(p_user, p_sampai)` menjadi satu-satunya implementasi; recompute dan snapshot historis memanggil fungsi yang sama. | §18.4 |
| V-6 | **Composite ownership sejak awal** | Migration 001/002 langsung memakai composite FK `(user_id, sekuritas_id)` dan `on delete restrict`; bukan ditambal di migration akhir. | §18.3 |
| V-7 | **Backup lengkap** | Export menyertakan `saham`, harga EOD, benchmark, kalender, dan tabel input kompensasi; restore diuji di database bersih. | §18.11 |
| V-8 | **Security matrix RPC** | Daftar RPC read-only vs definer, grant/revoke, dan validasi `auth.uid()` eksplisit. | §18.8, §18.9 |
| V-9 | **Satuan `lembar` di API** | Semua payload RPC memakai `lembar`; UI boleh menampilkan lot. Tidak ada `lot` di kontrak database/RPC. | §18.10 |
| V-10 | **Test & encoding bersih** | Duplikasi T33 dihapus, T29–T32 diurutkan, T10 dikunci, encoding mojibake diperbaiki, dan test v3.3 T44–T52 ditambahkan. | §18.12 |

> **Cara membaca:** §1–§17 tetap berlaku sebagai fondasi. §18 adalah amendemen normatif. Jangan menyalin blok SQL lama yang sudah ditandai **DEPRECATED v3.3**; gunakan DDL/algorithm di §18.

---

## Tahap Lokal dan Online (berlaku untuk seluruh dokumen)

- **Tahap 1 (sekarang):** `supabase start` + `npm run dev` di komputer. Tidak perlu Vercel, domain, cron, Sentry, atau UptimeRobot. Snapshot dibangun saat aplikasi dibuka.
- **Tahap 2 (online):** project Supabase cloud, Vercel, akses HP, cron, dan monitoring. Semua bagian yang menyebut hal tersebut baru dikerjakan di sini.
- Data tahap 1 dipindahkan lewat export JSON + restore. Backup mingguan tetap wajib sejak tahap 1.

---

## 0. Cara Pakai (3 Menit)

1. **Kirim Prompt 0** di awal sesi baru. AI kehilangan memori antar sesi.
2. **Satu prompt per pesan.** Jangan gabungkan Prompt 1–15.
3. **Simpan hasil AI langsung ke repo.** Jangan menumpuk kode di chat.
4. Jika output menyimpang, tempel **§3 Guardrails** dan katakan: *"Patuhi guardrails personal, terutama poin 1–10, serta amendemen kanonik §17 v3.2 dan §18 v3.3."*
5. Sebelum minta implementasi, pastikan prompt merujuk ke **§4 (skema)** dan **§5 (aturan bisnis)**.
6a. Simpan file ini di repo (`docs/SPEC.md`). Setiap prompt yang menyebut §x.y **wajib disertai isi bagian itu** (lampirkan file atau tempel bagiannya).
6. Minta AI menulis **acceptance test** untuk setiap tahap. Jangan terima "sudah selesai" tanpa bukti test lulus.
7. **Backup sebelum migrasi.** Data ini data finansial pribadi; tidak ada tim support yang menyelamatkan Anda.
8. **Sebelum coding, baca §17 dan §18.** Jika ada perbedaan, §18 yang menang untuk topik yang diubahnya. §17 tetap berlaku untuk topik yang tidak diamendemen §18.
9. **Jangan menganggap contoh SQL lama sebagai migration siap produksi.** AI wajib memeriksa urutan migration, constraint, ownership, grant, dan test pada database lokal. Blok yang ditandai **DEPRECATED v3.3** tidak boleh dipakai.

**Urutan eksekusi yang benar:**

```text
Prompt 0  → konteks & guardrails
Prompt 1  → skema core
Prompt 2  → skema pendukung + RLS single-user
Prompt 3  → FIFO global replay + transfer
Prompt 4  → split + dividen
Prompt 5  → cash ledger + snapshot + cron
Prompt 6  → RPC dashboard + TWR
Prompt 7  → RPC rencana + skor + laporan
Prompt 8  → validasi + reminder + watchlist
Prompt 9  → frontend foundation
Prompt 10 → halaman inti
Prompt 11 → rencana/laporan/dana/pengaturan
Prompt 12 → auth + onboarding + backup
Prompt 13 → impor
Prompt 14 → testing
Prompt 15 → deploy + operasi pribadi
```

---

## 1. Ringkasan & Scope

### 1.1 Profil Pemakaian

| Aspek | Nilai |
|---|---|
| Jumlah pengguna | **1 orang** (Anda) |
| Perangkat | HP (utama) + laptop (desktop) |
| Broker | Beberapa sekuritas; semua dalam satu akun |
| Frekuensi transaksi | 1–10 transaksi/bulan (bisa lebih) |
| Tujuan | Mencatat, menghitung FIFO, mengevaluasi proses, disiplin |
| Data | Pribadi; tidak dibagikan, tidak dijual, tidak untuk publik |
| Biaya target | Rp 0–$25/bulan (free tier atau Supabase Pro) |

### 1.2 Prinsip Produk Personal

1. **Satu akun, banyak broker.** Tidak perlu login sebagai user lain.
2. **Mobile-first, desktop-friendly.** Catat transaksi dari HP dalam ≤30 detik.
3. **Semua angka finansial dihitung di PostgreSQL.** Frontend hanya menampilkan.
4. **Manual-first price.** Aplikasi tetap 100% berfungsi tanpa API harga.
5. **Transfer dan split adalah warga kelas satu**, bukan tambahan belakangan.
6. **Backup adalah fitur wajib**, bukan opsional.
7. **Tidak ada fitur komersil** yang menambah kompleksitas tanpa nilai pribadi.

### 1.3 Perbedaan dengan Versi Komersil v2

| Area | v2 Komersil | v3 Personal |
|---|---|---|
| User | Banyak, RLS multi-tenant | **1 user**, RLS tetap sebagai pengaman |
| Auth | Register, consent, onboarding 4 langkah | **1 akun**, onboarding 3 langkah |
| Monetisasi | Freemium, Pro, Midtrans | **Dihapus** |
| PDP | Consent, DPO, privacy policy | **Tidak perlu** apparatus komersil; tetap amankan data |
| Recompute | Per `(user, broker, saham)` | **Global per user** (semua broker) |
| Transfer | P1 | **Fase 1** |
| Split | P1, factor model | **Fase 2**, event replay |
| Environment | Staging + production | **Local + production** |
| Backup | PITR/ops | **Export JSON + pg_dump + restore drill** |
| Metrik | Konversi, churn, NPS | Tidak ada; cukup kesehatan data |

### 1.4 Scope Fitur

**Fase 1 — Inti (wajib):**

- Auth satu akun + RLS.
- CRUD broker/sekuritas.
- Transaksi beli/jual + FIFO.
- Posisi per broker + total.
- Cash ledger (setoran, penarikan, biaya, bunga, koreksi).
- Dashboard: total aset, P/L, TWR vs IHSG.
- Laporan realized + win rate.
- Harga manual + snapshot harian.
- **Transfer antar broker.**
- Backup/export JSON.
- Onboarding 3 langkah.

**Fase 2 — Lengkap:**

- Rencana trading + evaluasi.
- Skor disiplin.
- Dividen tunai/saham.
- Split/reverse split.
- Impor CSV/Excel.
- Watchlist.
- Reminder in-app.
- Laporan per alasan + holding period + R-multiple.
- Export CSV.
- PWA install + offline shell.

**Tidak termasuk:**

- Multi-user, team, sharing.
- Subscription, payment, pricing.
- Push notification (cukup in-app).
- Capacitor/App Store.
- Realtime harga intraday.
- API broker/eksekusi order.
- Fitur sosial/komunitas.

### 1.5 Estimasi Waktu (Realistis, Part-Time)

| Fase | Durasi | Output |
|---|---:|---|
| Fase 1 | 3–4 minggu | Jurnal inti + transfer + dashboard + backup |
| Fase 2 | 4–6 minggu | Rencana, skor, dividen, split, impor, reminder |
| Total | **7–10 minggu** | Aplikasi lengkap untuk pemakaian pribadi |

Jika hanya punya waktu akhir pekan, kalikan 1,5–2×. Tidak ada deadline komersil; utamakan benar daripada cepat.

---

## 2. Arsitektur Personal

### 2.1 Stack

| Layer | Pilihan | Alasan |
|---|---|---|
| Frontend | **React 18 + TypeScript + Vite** | PWA mobile-first, build cepat |
| Routing | **React Router v6** | Sederhana; tidak butuh SSR |
| UI | **Tailwind CSS + shadcn/ui** | Konsisten, cepat, dark mode |
| State server | **TanStack Query** | Cache, invalidasi setelah mutasi |
| State UI | **Zustand** | Bottom sheet, filter, preferensi |
| Chart | **Recharts** | Dashboard/laporan; candlestick tidak perlu |
| Backend | **Supabase** (Auth, Postgres, RLS, Edge Functions, Cron) | SQL sebagai mesin finansial |
| Hosting | **Vercel** (frontend) | Gratis untuk personal |
| Testing | **Vitest + RTL + Playwright + pgTAP/SQL** | Unit, komponen, E2E, SQL |
| Monitoring | **Sentry free** + Supabase logs + UptimeRobot | Error dan uptime |
| Backup | **Export JSON + `pg_dump` mingguan** | Data pribadi harus bisa dipulihkan |

**Prinsip:** jangan tambah dependency sebelum fitur inti stabil. Setiap library = biaya maintenance.

### 2.2 ADR-P-001 — Supabase Single-User, bukan Local-Only

**Konteks:** akses dari HP dan laptop; data harus sinkron; logika finansial berat di SQL.

**Keputusan:** Supabase dengan **satu akun**, bukan aplikasi local-first.

**Alasan:**
- Sinkron HP–laptop tanpa membangun sync engine sendiri.
- FIFO, transfer, split, dan laporan tetap di PostgreSQL; tidak perlu menulis ulang di TypeScript.
- Free tier cukup untuk satu user; upgrade $25/bulan jika butuh backup/PITR.
- RLS tetap melindungi data meskipun hanya satu user.

**Konsekuensi:** butuh internet; data di cloud; harus backup rutin. Jika privasi absolut menjadi prioritas, local-first bisa dipertimbangkan ulang, tetapi bukan pilihan saat ini.

### 2.3 ADR-P-002 — Global Replay per User

**Keputusan:** setiap perubahan transaksi memicu **replay kronologis seluruh user**, bukan per broker/saham.

**Alasan:**
- Transfer antar broker melibatkan dua broker sekaligus; replay per key rawan tidak konsisten.
- Data personal kecil (ratusan–ribuan transaksi); replay penuh masih cepat.
- Split berlaku lintas broker untuk saham yang sama; replay global lebih sederhana.
- Deterministik: satu urutan event, satu hasil.

**Konsekuensi:** jika data tumbuh puluhan ribu transaksi, replay bisa diperlambat; optimasi per key bisa ditambahkan nanti tanpa mengubah model data.

### 2.4 ADR-P-003 — Transfer sebagai Event Dua Kaki

**Keputusan:** `transfer_saham` adalah event tersendiri, bukan dua transaksi beli/jual manual.

**Alasan:**
- Cost basis dan tanggal perolehan harus dipertahankan.
- Transfer bukan realisasi P/L; jangan masuk laporan win rate.
- FIFO di broker tujuan harus mengenali lot yang ditransfer.
- Biaya transfer adalah kas keluar, bukan bagian dari harga beli.

**Konsekuensi:** replay harus membuat lot tujuan dan alokasi transfer; kedua broker di-recompute bersama.

### 2.5 ADR-P-004 — Split sebagai Event Replay

**Keputusan:** split/reverse split disimpan di `aksi_korporasi` dan diterapkan saat replay, bukan dengan meng-update transaksi historis.

**Alasan:**
- Realized P/L masa lalu tidak boleh berubah.
- Backdated transaction sebelum split harus tetap benar.
- Total modal tidak boleh berubah karena split.

**Konsekuensi:** replay memproses split pada urutan pertama di tanggal efektif; lot terbuka disesuaikan, transaksi lama tidak disentuh.

### 2.6 ADR-P-005 — Tanpa Environment Staging

**Keputusan:** local dev + production; tidak ada staging terpisah.

**Alasan:** satu user; biaya dan kompleksitas staging tidak sepadan.

**Konsekuensi:** migrasi diuji di local Supabase dengan data sintetis, backup production sebelum migrasi, lalu apply. Jangan pernah eksperimen langsung di production tanpa backup.

### 2.7 Alur Data

```text
┌──────────────────────────────┐
│  HP / Laptop (PWA React+Vite)│
│  form, chart, query cache    │
└──────────────┬───────────────┘
               │ HTTPS (anon key + JWT)
               ▼
┌──────────────────────────────┐
│  Supabase PostgREST / RPC    │
│  auth.uid() + RLS single-user│
└──────────────┬───────────────┘
               │ SQL
               ▼
┌──────────────────────────────┐
│  PostgreSQL                  │
│  global replay, FIFO, split, │
│  transfer, cash, snapshot    │
└──────────────┬───────────────┘
               │ service_role
               ▼
┌──────────────────────────────┐
│  Edge Functions / pg_cron    │
│  fetch harga, snapshot,      │
│  export backup               │
└──────────────────────────────┘
```

### 2.8 Struktur Folder

```text
src/
├── app/
│   ├── router.tsx
│   ├── providers.tsx
│   └── AppShell.tsx
├── pages/
│   ├── auth/
│   ├── onboarding/
│   ├── dashboard/
│   ├── transaksi/
│   ├── portofolio/
│   ├── transfer/
│   ├── rencana/
│   ├── laporan/
│   ├── dana/
│   ├── dividen/
│   ├── aksi-korporasi/
│   ├── impor/
│   └── pengaturan/
├── components/
│   ├── ui/
│   ├── charts/
│   ├── forms/
│   └── feedback/
├── features/
│   ├── transaksi/
│   ├── portofolio/
│   ├── transfer/
│   ├── rencana/
│   ├── laporan/
│   └── dana/
├── lib/
│   ├── supabase.ts
│   ├── queryClient.ts
│   ├── format.ts
│   └── guards.ts
├── hooks/
├── types/
│   ├── database.ts
│   └── domain.ts
└── styles/

supabase/
├── migrations/
│   ├── 001_schema_core.sql
│   ├── 002_schema_support.sql
│   ├── 003_replay_engine.sql
│   ├── 004_split_dividen.sql
│   ├── 005_cash_snapshot.sql
│   ├── 006_rpc_dashboard.sql
│   ├── 007_rpc_disiplin.sql
│   ├── 008_rpc_validasi.sql
│   ├── 009_rls_single_user.sql
│   └── 010_seed.sql
├── functions/
│   ├── fetch-harga/
│   └── export-backup/
└── tests/
    ├── 001_fifo.sql
    ├── 002_transfer.sql
    ├── 003_split.sql
    └── 004_rls.sql
```

### 2.9 Environment & Biaya

| Environment | Supabase | Frontend | Data |
|---|---|---|---|
| Local | Supabase CLI (`supabase start`) | `npm run dev` | Seed + data uji |
| Production | Project Supabase | Vercel | Data asli |

**Biaya:**

| Item | Free | Berbayar (opsional) |
|---|---|---|
| Supabase | 500 MB DB, pause setelah 1 minggu idle | Pro $25/bln: 8 GB, backup harian, no pause |
| Vercel | Hobby | Pro $20/bln jika butuh domain/team |
| Domain | — | ~Rp 150–250 ribu/tahun |
| Sentry | Free tier | $26/bln jika butuh lebih |
| Total | **Rp 0** | **~$25–45/bln** |

**Rekomendasi:** mulai free tier. Jika sudah rutin mencatat dan data penting, upgrade Supabase Pro untuk backup harian dan menghindari pause.

---

## 3. Guardrails Personal (Non-Negotiable)

Tempel bagian ini ke AI jika output mulai menyimpang.

1. **Uang selalu `NUMERIC`, bukan `FLOAT`.** Harga/cost `NUMERIC(20,4)`; nominal Rupiah `NUMERIC(20,2)`.
2. **Semua kalkulasi finansial di PostgreSQL.** Frontend hanya memformat dan menampilkan. Tidak ada FIFO/P/L di TypeScript.
3. **Satuan wajib konsisten:** database menyimpan jumlah dalam **lembar** (kolom `lembar*`), sehingga odd lot bisa dicatat. 1 lot = 100 lembar hanya dipakai untuk input dan tampilan; `harga`, `harga_net`, `avg_cost` = per lembar.
4. **Pembulatan eksplisit:** harga/cost 4 desimal; Rupiah 2 desimal; `round()` half away from zero. Jangan membulatkan di tengah rantai tanpa alasan.
5. **FIFO deterministik:** urutkan event dengan `(tanggal, prioritas, seq)`; lot dengan `(tanggal_beli, sumber_prioritas, sumber_seq)`.
6. **Global replay per user.** Satu fungsi `fn_recompute_user(p_user)` membangun ulang semua lot, alokasi, dan posisi. Jangan replay per broker.
7. **Transfer dua kaki.** Cost basis dan tanggal perolehan dipertahankan; transfer bukan realisasi P/L.
8. **Split tidak memutasi transaksi historis.** Terapkan sebagai event replay; total modal tetap.
9. **`sekuritas_id` NOT NULL** di transaksi, posisi, kas, dividen, transfer, dan snapshot per broker.
10. **RLS wajib meskipun satu user.** Supabase client memegang anon key; tanpa RLS data bisa bocor. Policy `(select auth.uid()) = user_id`.
11. **Satu akun auth.** Nonaktifkan signup publik setelah akun dibuat; jangan buat user kedua.
12. **Service role key hanya di Edge Function.** Jangan pernah di client, repo, atau log.
13. **Timezone `Asia/Jakarta`.** `tanggal` = `DATE`; `created_at`/`updated_at` = `TIMESTAMPTZ`.
14. **Idempotensi:** cron boleh jalan ulang; impor punya `idempotency_key`; transaksi punya `client_request_id`.
15. **Backup sebelum migrasi.** Export JSON mingguan; uji restore minimal sekali.
16. **Tidak ada fitur komersil.** Jangan tambah subscription, Pro, pricing, consent flow, atau analytics pihak ketiga.
17. **Jangan menyimpan kredensial broker/API key RDN.** Aplikasi bukan eksekutor trade.
18. **Aksesibilitas:** jangan hanya warna hijau/merah; tambahkan ikon, tanda +/−, dan teks.
19. **Test sebelum rilis.** Test FIFO, transfer, split, kas, snapshot, dan RLS wajib lulus.
20. **Definition of Done:** kode + test + loading + empty + error + aksesibilitas + dokumentasi.

---

## 4. Skema Database Personal

### 4.1 Daftar Entitas

| Tabel | Fungsi | Fase | Catatan |
|---|---|---|---|
| `profiles` | Profil Anda, fee default, modal cache | 1 | 1:1 dengan `auth.users` |
| `saham` | Master kode, nama, sektor | 1 | Read-only untuk user |
| `sekuritas` | Broker/RDN Anda | 1 | Beberapa broker dalam satu akun |
| `arus_dana` | Setoran, penarikan, biaya, bunga, koreksi | 1 | Bukan tempat beli/jual/dividen |
| `rencana_trading` | Rencana entry + target/stop | 2 | USP disiplin |
| `transaksi` | Beli/jual | 1 | `seq` untuk FIFO |
| `posisi_lots` | Lot terbuka dari semua sumber | 1 | Dibangun ulang saat replay |
| `jual_lot_allocations` | Jejak alokasi setiap jual | 1 | Source of truth realized |
| `posisi_saham` | Cache agregat per broker/saham | 1 | Bisa direkonsiliasi |
| `dividen` | Dividen tunai/saham | 2 | Cash + stock dividend |
| `aksi_korporasi` | Split/reverse split | 2 | Event replay |
| `transfer_saham` | Transfer antar broker | 1 | Two-leg |
| `transfer_lot_allocations` | Jejak lot yang ditransfer | 1 | Audit |
| `watchlist` | Daftar pantau + target beli | 2 | |
| `snapshot_portofolio` | Nilai harian per broker + total | 1 | Idempoten |
| `harga_harian` | EOD shared | 1 | Write service role |
| `harga_manual` | Harga manual Anda | 1 | Per user |
| `benchmark_ihsg` | IHSG EOD | 1 | Benchmark |
| `hari_bursa` | Kalender bursa | 1 | Skor & cron |
| `notifikasi` | In-app notification | 2 | Dedupe per user |
| `reminder_dismissed` | Reminder yang ditutup | 2 | Per hari |
| `log_perubahan` | Audit trail | 1 | Append-only |
| `import_batches` | Batch import + undo | 2 | Idempotency |
| `sync_log` | Log cron/price | 1 | Service only |

**Dihapus dari versi komersil:** `subscriptions`, `user_consents`, `push_tokens`, `posisi_target`, `right_issue`.

**Rights issue (HMETD):** penebusan dicatat sebagai `transaksi` beli dengan `sumber_beli='hmetd'`, harga tebus, dan fee default 0 (koreksi manual jika ada biaya aktual). Penjualan HMETD dicatat sebagai `arus_dana` tipe `koreksi` (arah masuk).

### 4.2 Konvensi

- **UUID:** `gen_random_uuid()` (extension `pgcrypto`).
- **Waktu:** `timestamptz` untuk `created_at`/`updated_at`; `date` untuk `tanggal`.
- **Uang:** `numeric(20,4)` untuk harga/cost; `numeric(20,2)` untuk nominal Rupiah.
- **Persen:** `numeric(6,4)` (0.0015 = 0.15%); check 0–0.05 untuk fee.
- **Kode saham:** `text` uppercase, check `^[A-Z]{4}$`, FK ke `saham(kode)`.
- **Nama tabel/kolom:** snake_case; Bahasa Indonesia untuk domain.
- **`updated_at`:** trigger generik `fn_set_updated_at()`.
- **Audit:** trigger `fn_log_perubahan()` pada tabel finansial; log append-only.
- **Index:** semua FK; query pattern `(user_id, tanggal desc)`; partial index untuk lot terbuka.
- **RLS:** semua tabel user; policy `(select auth.uid()) = user_id`.
- **`security definer`:** wajib `set search_path = ''`; revoke public execute.

### 4.3 DDL Inti (Fase 1)

> Ini adalah **spesifikasi kanonik**. Prompt 1 meminta AI menghasilkan migration lengkap dari DDL ini. Jangan mengubah nama/tipe tanpa ADR.

```sql
-- ============================================================
-- 001_schema_core.sql
-- Jurnal Saham IDX — Personal Edition
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- updated_at helper ----------
create or replace function public.fn_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- profiles ----------
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nama text,
  fee_default_beli numeric(6,4) not null default 0.0015
    check (fee_default_beli between 0 and 0.05),
  fee_default_jual numeric(6,4) not null default 0.0025
    check (fee_default_jual between 0 and 0.05),
  modal_disetor_cache numeric(20,2) not null default 0,
  snapshot_usang_sejak date,
  timezone text not null default 'Asia/Jakarta',
  locale text not null default 'id-ID',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated
before update on public.profiles
for each row execute function public.fn_set_updated_at();

-- ---------- saham (master, read-only) ----------
create table public.saham (
  kode text primary key check (kode ~ '^[A-Z]{4}$'),
  nama text not null,
  sektor text,
  papan text,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------- sekuritas (broker) ----------
create table public.sekuritas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nama text not null,
  fee_beli numeric(6,4) not null default 0.0015
    check (fee_beli between 0 and 0.05),
  fee_jual numeric(6,4) not null default 0.0025
    check (fee_jual between 0 and 0.05),
  warna text not null default '#2563eb',
  is_aktif boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, nama)
);

-- ---------- import_batches (dibuat awal agar transaksi bisa FK) ----------
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nama_file text,
  sumber text,
  idempotency_key text not null,
  jumlah_baris integer not null default 0,
  sukses integer not null default 0,
  gagal integer not null default 0,
  status text not null default 'validating'
    check (status in ('validating','importing','selesai','gagal','dibatalkan')),
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

-- ---------- arus_dana ----------
-- Hanya event kas manual. Beli/jual/dividen dihitung di v_cash_ledger.
create table public.arus_dana (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null references public.sekuritas(id) on delete cascade,
  tanggal date not null,
  tipe text not null
    check (tipe in ('setoran','penarikan','biaya','bunga','koreksi')),
  arah text not null check (arah in ('masuk','keluar')),
  jumlah numeric(20,2) not null check (jumlah > 0),
  catatan text,
  sumber text not null default 'manual'
    check (sumber in ('manual','impor','sistem')),
  referensi_id uuid,
  created_at timestamptz not null default now(),
  constraint arus_dana_arah_ck check (
    (tipe in ('setoran','bunga') and arah = 'masuk')
    or (tipe in ('penarikan','biaya') and arah = 'keluar')
    or tipe = 'koreksi'
  )
);

-- ---------- rencana_trading ----------
create table public.rencana_trading (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null references public.sekuritas(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  arah text not null default 'beli' check (arah in ('beli','jual')),
  alasan text not null check (length(alasan) >= 10),
  harga_rencana numeric(20,4) not null check (harga_rencana > 0),
  target_jual numeric(20,4) check (target_jual > 0),
  stop_loss numeric(20,4) check (stop_loss > 0),
  lembar_rencana integer not null check (lembar_rencana > 0),
  lembar_terealisasi integer not null default 0 check (lembar_terealisasi >= 0),
  tanggal_buat date not null default (now() at time zone 'Asia/Jakarta')::date,
  status text not null default 'aktif'
    check (status in ('aktif','sebagian','tercapai','batal','kedaluwarsa')),
  evaluasi_akhir text,
  evaluasi_jsonb jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rencana_buy_sanity check (
    arah <> 'beli'
    or (target_jual is not null and stop_loss is not null
        and target_jual > harga_rencana
        and stop_loss < harga_rencana)
  )
);

create trigger trg_rencana_updated
before update on public.rencana_trading
for each row execute function public.fn_set_updated_at();

-- Satu rencana aktif per saham+broker+arah.
create unique index uq_rencana_aktif
  on public.rencana_trading (user_id, sekuritas_id, kode_saham, arah)
  where status in ('aktif','sebagian');

-- ---------- transaksi ----------
create table public.transaksi (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null references public.sekuritas(id) on delete cascade,
  rencana_id uuid references public.rencana_trading(id) on delete set null,
  tanggal date not null check (tanggal >= date '2000-01-01'),
  kode_saham text not null references public.saham(kode),
  tipe text not null check (tipe in ('beli','jual')),
  sumber_beli text not null default 'pasar'
    check (sumber_beli in ('pasar','ipo','hmetd')),
  lembar integer not null check (lembar > 0),
  harga numeric(20,4) not null check (harga > 0),
  fee_pct numeric(6,4) not null
    check (fee_pct between 0 and 0.05), -- diisi RPC/trigger sesuai tipe beli/jual; lihat §17.3
  alasan_kategori text
    check (alasan_kategori in
      ('teknikal','fundamental','ambil_untung','cut_loss','fomo','rebalancing','lainnya')),
  alasan_detail text,
  catatan text,
  is_aturan boolean not null default false,
  external_id text,
  client_request_id text,
  import_batch_id uuid references public.import_batches(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_request_id),
  unique (user_id, external_id)
);

create trigger trg_transaksi_updated
before update on public.transaksi
for each row execute function public.fn_set_updated_at();

-- ---------- posisi_lots (open lots, semua sumber) ----------
-- sumber_seq = seq event asal; dipakai untuk FIFO deterministik.
-- sumber_prioritas: beli=1, dividen_saham=2, transfer_masuk=3.
create table public.posisi_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null references public.sekuritas(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  sumber text not null default 'beli'
    check (sumber in ('beli','dividen_saham','transfer_masuk','koreksi')),
  referensi_id uuid,
  transaksi_beli_id uuid references public.transaksi(id) on delete cascade,
  tanggal_beli date not null,
  sumber_seq bigint not null,
  sumber_prioritas smallint not null default 1
    check (sumber_prioritas between 1 and 4),
  lembar_awal integer not null check (lembar_awal > 0),
  lembar_sisa integer not null check (lembar_sisa >= 0 and lembar_sisa <= lembar_awal),
  harga_net numeric(20,4) not null check (harga_net >= 0),
  created_at timestamptz not null default now(),
  unique (transaksi_beli_id),
  constraint lot_beli_ck check (
    sumber <> 'beli' or transaksi_beli_id is not null
  )
);

-- ---------- jual_lot_allocations ----------
create table public.jual_lot_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trx_jual_id uuid not null references public.transaksi(id) on delete cascade,
  lot_id uuid not null references public.posisi_lots(id) on delete cascade,
  tanggal_jual date not null,
  lembar_dialokasikan integer not null check (lembar_dialokasikan > 0),
  harga_jual_net numeric(20,4) not null check (harga_jual_net > 0),
  harga_beli_net numeric(20,4) not null check (harga_beli_net >= 0),
  realized_pl numeric(20,2) not null,
  created_at timestamptz not null default now(),
  unique (trx_jual_id, lot_id)
);

-- ---------- posisi_saham (cache) ----------
create table public.posisi_saham (
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null references public.sekuritas(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  lembar integer not null default 0 check (lembar >= 0),
  avg_cost numeric(20,4) not null default 0 check (avg_cost >= 0),
  realized_pl numeric(20,2) not null default 0,
  total_modal_beli numeric(20,2) not null default 0
    check (total_modal_beli >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, sekuritas_id, kode_saham)
);
```

**Catatan penting DDL:**

- `transaksi.tanggal` tidak memakai check `<= today` di database; validasi masa depan di RPC/form.
- `unique (user_id, client_request_id)` dan `unique (user_id, external_id)` mengizinkan banyak NULL.
- `posisi_lots.unique (transaksi_beli_id)` mengizinkan banyak NULL untuk lot non-beli.
- `sumber_seq` **bukan** identity lot; ia adalah seq event asal. Ini membuat FIFO stabil meskipun lot dibangun ulang.
- `posisi_saham` tidak dihapus saat flat; baris tetap ada dengan `lembar=0`, `avg_cost=0`, `total_modal_beli=0`, dan `realized_pl` kumulatif.
- `rencana_trading` hanya menjaga sanity untuk `arah='beli'`.

### 4.4 DDL Pendukung (Fase 1 + 2)

```sql
-- ============================================================
-- 002_schema_support.sql
-- ============================================================

-- ---------- dividen ----------
create table public.dividen (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null references public.sekuritas(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  tipe text not null default 'tunai' check (tipe in ('tunai','saham')),
  tanggal_ex date,
  tanggal_bayar date not null,
  jumlah_per_lembar numeric(20,4) check (jumlah_per_lembar >= 0),
  lembar_tambahan integer check (lembar_tambahan > 0),
  pajak_pct numeric(6,4) not null default 0.10
    check (pajak_pct between 0 and 1),
  total_bruto numeric(20,2) check (total_bruto >= 0),
  total_bersih numeric(20,2) check (total_bersih >= 0),
  catatan text,
  created_at timestamptz not null default now(),
  constraint dividen_tunai_ck check (
    tipe <> 'tunai' or (
      jumlah_per_lembar is not null
      and total_bruto is not null
      and total_bersih is not null
    )
  ),
  constraint dividen_saham_ck check (
    tipe <> 'saham' or lembar_tambahan is not null
  )
);

-- ---------- aksi_korporasi (split/reverse split) ----------
create table public.aksi_korporasi (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  jenis text not null check (jenis in ('split','reverse_split')),
  tanggal_efektif date not null,
  rasio_lama integer not null check (rasio_lama > 0),
  rasio_baru integer not null check (rasio_baru > 0),
  check ((jenis = 'split' and rasio_baru > rasio_lama)
      or (jenis = 'reverse_split' and rasio_baru < rasio_lama)),
  catatan text,
  created_at timestamptz not null default now(),
  unique (user_id, kode_saham, jenis, tanggal_efektif)
);


-- ---------- aksi_korporasi_lot_allocations (Hasil Replay) ----------
create table public.aksi_korporasi_lot_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  aksi_korporasi_id uuid not null references public.aksi_korporasi(id) on delete cascade,
  sekuritas_id uuid not null references public.sekuritas(id),
  lot_asal_id uuid,
  lot_tujuan_id uuid,
  kuantitas_teoritis numeric(24,8) not null,
  lembar_bulat integer not null,
  kuantitas_pecahan numeric(24,8) not null,
  modal_awal numeric(20,2) not null,
  modal_ke_lot numeric(20,2) not null,
  modal_pecahan numeric(20,2) not null,
  harga_cash_compensation numeric(20,4),
  nilai_cash_compensation numeric(20,2),
  status text not null check (status in ('menunggu_harga','selesai','perlu_konfirmasi')),
  created_at timestamptz not null default now()
);

-- ---------- transfer_saham (Fase 1) ----------
create table public.transfer_saham (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  tanggal date not null,
  sekuritas_asal uuid not null references public.sekuritas(id) on delete cascade,
  sekuritas_tujuan uuid not null references public.sekuritas(id) on delete cascade,
  lembar integer not null check (lembar > 0),
  biaya numeric(20,2) not null default 0 check (biaya >= 0),
  catatan text,
  created_at timestamptz not null default now(),
  check (sekuritas_asal <> sekuritas_tujuan)
);

-- ---------- transfer_lot_allocations (dibangun saat replay) ----------
create table public.transfer_lot_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  transfer_id uuid not null references public.transfer_saham(id) on delete cascade,
  lot_asal_id uuid not null references public.posisi_lots(id) on delete cascade,
  lot_tujuan_id uuid not null references public.posisi_lots(id) on delete cascade,
  lembar integer not null check (lembar > 0),
  harga_net numeric(20,4) not null check (harga_net >= 0),
  created_at timestamptz not null default now(),
  unique (transfer_id, lot_asal_id)
);

-- ---------- watchlist ----------
create table public.watchlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  target_beli numeric(20,4) check (target_beli > 0),
  catatan text,
  urutan integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, kode_saham)
);

-- ---------- snapshot_portofolio ----------
create table public.snapshot_portofolio (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid references public.sekuritas(id) on delete cascade,
  tanggal date not null,
  nilai_porto numeric(20,2) not null default 0 check (nilai_porto >= 0),
  nilai_kas numeric(20,2) not null default 0,
  total numeric(20,2) generated always as (nilai_porto + nilai_kas) stored,
  sumber_harga text not null default 'eod'
    check (sumber_harga in ('eod','manual','fallback')),
  created_at timestamptz not null default now()
);

-- PostgreSQL 15+: NULL = baris total, tetap unik.
create unique index uq_snapshot
  on public.snapshot_portofolio (user_id, sekuritas_id, tanggal)
  nulls not distinct;

-- ---------- harga ----------
create table public.harga_harian (
  kode_saham text not null references public.saham(kode),
  tanggal date not null,
  open_price numeric(20,4),
  high_price numeric(20,4),
  low_price numeric(20,4),
  close_price numeric(20,4) not null check (close_price > 0),
  volume bigint,
  sumber text not null default 'eod',
  updated_at timestamptz not null default now(),
  primary key (kode_saham, tanggal)
);

create table public.harga_manual (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  tanggal date not null,
  close_price numeric(20,4) not null check (close_price > 0),
  catatan text,
  created_at timestamptz not null default now(),
  unique (user_id, kode_saham, tanggal)
);

create table public.benchmark_ihsg (
  tanggal date primary key,
  close numeric(20,4) not null check (close > 0)
);

-- ---------- kalender bursa ----------
create table public.hari_bursa (
  tanggal date primary key,
  is_trading_day boolean not null default true,
  keterangan text,
  sumber text,
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------- notifikasi ----------
create table public.notifikasi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tipe text not null,
  judul text not null,
  isi text not null,
  referensi_id uuid,
  referensi_kode text,
  dibaca boolean not null default false,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create table public.reminder_dismissed (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  jenis text not null,
  kode_saham text,
  tanggal date not null,
  created_at timestamptz not null default now(),
  unique nulls not distinct (user_id, jenis, kode_saham, tanggal)
);

-- ---------- audit ----------
create table public.log_perubahan (
  id bigint generated always as identity primary key,
  user_id uuid,
  tabel text not null,
  record_id uuid,
  aksi text not null check (aksi in ('insert','update','delete')),
  data_lama jsonb,
  data_baru jsonb,
  created_at timestamptz not null default now()
);

-- ---------- log cron/price ----------
create table public.sync_log (
  id bigint generated always as identity primary key,
  jenis text not null,
  status text not null check (status in ('sukses','gagal','sebagian')),
  detail jsonb,
  created_at timestamptz not null default now()
);
```

### 4.5 Fungsi Harga Efektif

```sql
-- Harga efektif: manual user menang pada tanggal yang sama;
-- jika tidak ada, pakai EOD terakhir <= tanggal.
create or replace function public.fn_harga_efektif(
  p_user uuid,
  p_kode text,
  p_tanggal date
)
returns table (close_price numeric, sumber text, tanggal date)
language sql
stable
security invoker
set search_path = ''
as $$
  select round(x.close_price * coalesce((
           -- sesuaikan harga lama dengan split yang terjadi sesudahnya
           select exp(sum(ln(k.rasio_lama::numeric / k.rasio_baru)))
           from public.aksi_korporasi k
           where k.user_id = p_user and k.kode_saham = p_kode
             and k.tanggal_efektif > x.tanggal
             and k.tanggal_efektif <= p_tanggal
         ), 1), 4), x.sumber, x.tanggal
  from (
    select m.close_price, 'manual'::text as sumber, m.tanggal
    from public.harga_manual m
    where m.user_id = p_user
      and m.kode_saham = p_kode
      and m.tanggal <= p_tanggal
    union all
    select h.close_price, 'eod'::text as sumber, h.tanggal
    from public.harga_harian h
    where h.kode_saham = p_kode
      and h.tanggal <= p_tanggal
  ) x
  order by x.tanggal desc, (x.sumber = 'manual') desc
  limit 1;
$$;
```

`harga_harian` harus berisi harga **asli (unadjusted)**; jangan isi dengan harga yang sudah disesuaikan split, karena akan tersesuaikan dua kali.

**Aturan:** jika `fn_harga_efektif` tidak mengembalikan baris, gunakan `avg_cost` dan tandai `fallback`. Jangan pernah memakai harga exact-date saja.

### 4.6 View Posisi Total

```sql
create or replace view public.v_posisi_total
with (security_invoker = true) as
select
  user_id,
  kode_saham,
  sum(lembar)::integer as lembar,
  case
    when sum(lembar) > 0
    then round(sum(total_modal_beli) / sum(lembar), 4)
    else 0
  end as avg_cost,
  sum(total_modal_beli)::numeric(20,2) as total_modal_beli,
  sum(realized_pl)::numeric(20,2) as realized_pl
from public.posisi_saham
group by user_id, kode_saham;
```

### 4.7 RLS Single-User

**Prinsip:** satu user, tetapi RLS tetap wajib. Tanpa RLS, siapa pun yang memiliki URL + anon key bisa membaca data.

```sql
-- ============================================================
-- 009_rls_single_user.sql
-- ============================================================

-- Tabel yang user boleh tulis penuh.
do $$
declare
  t text;
  tabel text[] := array[
    'sekuritas','arus_dana','rencana_trading','transaksi',
    'dividen','aksi_korporasi','transfer_saham','watchlist',
    'harga_manual','reminder_dismissed','import_batches'
  ];
begin
  foreach t in array tabel loop
    execute format('alter table public.%I enable row level security', t);

    execute format($p$
      create policy %I on public.%I
      for select to authenticated
      using ((select auth.uid()) = user_id)
    $p$, t || '_select', t);

    execute format($p$
      create policy %I on public.%I
      for insert to authenticated
      with check ((select auth.uid()) = user_id)
    $p$, t || '_insert', t);

    execute format($p$
      create policy %I on public.%I
      for update to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id)
    $p$, t || '_update', t);

    execute format($p$
      create policy %I on public.%I
      for delete to authenticated
      using ((select auth.uid()) = user_id)
    $p$, t || '_delete', t);
  end loop;
end $$;

-- Profiles: select/insert/update sendiri; delete lewat auth users.
alter table public.profiles enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy profiles_insert on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy profiles_update on public.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Notifikasi: user boleh baca, tandai dibaca, hapus.
alter table public.notifikasi enable row level security;

create policy notifikasi_select on public.notifikasi
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy notifikasi_update on public.notifikasi
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy notifikasi_delete on public.notifikasi
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Tabel hasil replay: user hanya boleh baca.
do $$
declare
  t text;
  tabel text[] := array[
    'posisi_lots','jual_lot_allocations','transfer_lot_allocations',
    'posisi_saham','snapshot_portofolio','log_perubahan'
  ];
begin
  foreach t in array tabel loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$
      create policy %I on public.%I
      for select to authenticated
      using ((select auth.uid()) = user_id)
    $p$, t || '_select', t);
  end loop;
end $$;

-- Tabel shared: read-only untuk authenticated.
alter table public.saham enable row level security;
create policy saham_read on public.saham
  for select to authenticated using (true);

alter table public.harga_harian enable row level security;
create policy harga_harian_read on public.harga_harian
  for select to authenticated using (true);

alter table public.benchmark_ihsg enable row level security;
create policy benchmark_read on public.benchmark_ihsg
  for select to authenticated using (true);

alter table public.hari_bursa enable row level security;
create policy hari_bursa_read on public.hari_bursa
  for select to authenticated using (true);

-- sync_log: service role only; tanpa policy.
alter table public.sync_log enable row level security;
```

**Catatan:**

- `log_perubahan` append-only; user hanya select. Insert dilakukan trigger `security definer`.
- `snapshot_portofolio` hanya ditulis cron/service; user select.
- `posisi_lots`, `jual_lot_allocations`, `transfer_lot_allocations`, `posisi_saham` hanya ditulis `fn_recompute_user`.
- Jangan menambahkan policy insert/update untuk tabel shared.
- Uji dengan user kedua (jika signup tidak sengaja aktif): user B tidak boleh melihat data Anda.

### 4.8 Trigger & Guard

```sql
-- ---------- profil otomatis ----------
create or replace function public.fn_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, nama)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1))
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger trg_profile_new_user
after insert on auth.users
for each row execute function public.fn_handle_new_user();

-- ---------- modal disetor ----------
create or replace function public.fn_update_modal_disetor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if tg_op = 'DELETE' then
    v_user := old.user_id;
  else
    v_user := new.user_id;
  end if;

  update public.profiles p
  set modal_disetor_cache = coalesce((
    select sum(case
      when a.tipe = 'setoran' then a.jumlah
      when a.tipe = 'penarikan' then -a.jumlah
      else 0
    end)
    from public.arus_dana a
    where a.user_id = v_user
  ), 0)
  where p.user_id = v_user;

  return null;
end;
$$;

create trigger trg_modal_disetor
after insert or update or delete on public.arus_dana
for each row execute function public.fn_update_modal_disetor();

-- ---------- audit generik ----------
create or replace function public.fn_log_perubahan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_record uuid;
  v_lama jsonb;
  v_baru jsonb;
begin
  if tg_op = 'DELETE' then
    v_user := old.user_id;
    v_record := old.id;
    v_lama := to_jsonb(old);
    v_baru := null;
  elsif tg_op = 'UPDATE' then
    v_user := new.user_id;
    v_record := new.id;
    v_lama := to_jsonb(old);
    v_baru := to_jsonb(new);
  else
    v_user := new.user_id;
    v_record := new.id;
    v_lama := null;
    v_baru := to_jsonb(new);
  end if;

  insert into public.log_perubahan
    (user_id, tabel, record_id, aksi, data_lama, data_baru)
  values
    (v_user, tg_table_name, v_record, lower(tg_op), v_lama, v_baru);

  return null;
end;
$$;

create trigger trg_log_transaksi
after insert or update or delete on public.transaksi
for each row execute function public.fn_log_perubahan();

create trigger trg_log_arus
after insert or update or delete on public.arus_dana
for each row execute function public.fn_log_perubahan();

create trigger trg_log_rencana
after insert or update or delete on public.rencana_trading
for each row execute function public.fn_log_perubahan();

create trigger trg_log_transfer
after insert or update or delete on public.transfer_saham
for each row execute function public.fn_log_perubahan();

create trigger trg_log_dividen
after insert or update or delete on public.dividen
for each row execute function public.fn_log_perubahan();

create trigger trg_log_aksi
after insert or update or delete on public.aksi_korporasi
for each row execute function public.fn_log_perubahan();

-- ---------- guard: jangan hapus broker yang masih punya data ----------
create or replace function public.fn_guard_sekuritas_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.transaksi where sekuritas_id = old.id)
     or exists (select 1 from public.arus_dana where sekuritas_id = old.id)
     or exists (select 1 from public.posisi_lots where sekuritas_id = old.id)
     or exists (select 1 from public.transfer_saham
                where sekuritas_asal = old.id or sekuritas_tujuan = old.id)
     or exists (select 1 from public.dividen where sekuritas_id = old.id)
     or exists (select 1 from public.rencana_trading where sekuritas_id = old.id)
  then
    raise exception 'Broker masih memiliki data. Hapus atau pindahkan transaksi terlebih dahulu.';
  end if;
  return old;
end;
$$;

create trigger trg_guard_sekuritas_delete
before delete on public.sekuritas
for each row execute function public.fn_guard_sekuritas_delete();
```

### 4.9 Index Wajib

```sql
create index idx_transaksi_user_tanggal
  on public.transaksi (user_id, tanggal desc, seq desc);

create index idx_transaksi_replay
  on public.transaksi (user_id, tanggal, seq);

create index idx_lots_fifo
  on public.posisi_lots
    (user_id, sekuritas_id, kode_saham, tanggal_beli, sumber_prioritas, sumber_seq)
  where lembar_sisa > 0;

create index idx_alloc_user_tanggal
  on public.jual_lot_allocations (user_id, tanggal_jual desc);

create index idx_alloc_lot
  on public.jual_lot_allocations (lot_id);

create index idx_transfer_user_tanggal
  on public.transfer_saham (user_id, tanggal desc);

create index idx_transfer_alloc
  on public.transfer_lot_allocations (transfer_id);

create index idx_arus_user_tanggal
  on public.arus_dana (user_id, sekuritas_id, tanggal desc);

create index idx_snapshot_user_tanggal
  on public.snapshot_portofolio (user_id, tanggal desc);

create index idx_harga_kode_tanggal
  on public.harga_harian (kode_saham, tanggal desc);

create index idx_harga_manual_user
  on public.harga_manual (user_id, kode_saham, tanggal desc);

create index idx_notifikasi_user_unread
  on public.notifikasi (user_id, dibaca, created_at desc);

create index idx_watchlist_user
  on public.watchlist (user_id, urutan);
```

---

## 5. Aturan Bisnis Kanonik

### 5.1 Satuan dan Pembulatan

| Istilah | Arti | Contoh |
|---|---|---|
| `lembar` | Satuan simpan. 1 lot = 100 lembar (input/tampilan) | 5 lot = 500 lembar |
| `harga` | Harga per lembar | 8.000 |
| `fee_pct` | Persentase fee | 0.0015 = 0.15% |
| `harga_net` | Harga per lembar setelah fee | Beli: `harga × (1 + fee)`; jual: `harga × (1 − fee)` |
| `avg_cost` | Rata-rata biaya **per lembar** | 8.298,14 |
| `total_modal_beli` | Total Rupiah modal lot terbuka | 5.808.700 |
| `realized_pl` | Laba/rugi terealisasi Rupiah | 239.575,00 |

**Pembulatan:**

- `harga_net` dan `harga_jual_net`: 4 desimal.
- `realized_pl`, `total_modal_beli`, `nilai_porto`, `nilai_kas`: 2 desimal.
- `avg_cost`: 4 desimal (tampilan 2 desimal).
- Gunakan `round()` PostgreSQL (half away from zero). Jumlah lembar selalu integer.

### 5.2 Formula Fee

```text
beli:  harga_net_beli   = round(harga × (1 + fee_pct), 4)
       biaya_beli       = round(lembar × harga_net_beli, 2)

jual:  harga_net_jual   = round(harga × (1 - fee_pct), 4)
       proceeds_jual    = round(lembar × harga_net_jual, 2)

realized per alokasi    = round((harga_net_jual - harga_net_beli)
                                × lembar_dialokasikan, 2)
```

**Jangan** memakai `fee_pct / 100` jika `fee_pct` sudah desimal (0.0015). Default beli mengikuti `fee_beli`, default jual mengikuti `fee_jual`, dan HMETD default 0; detail penetapan fee ada di §17.3.

### 5.3 Model Event

Semua perubahan lot berasal dari event. Replay memproses event secara kronologis:

| Prioritas | Event | Sumber | Efek |
|---:|---|---|---|
| 0 | Split / reverse split | `aksi_korporasi` | Sesuaikan lot & harga lot terbuka |
| 1 | Beli | `transaksi` tipe beli | Tambah lot baru |
| 2 | Dividen saham | `dividen` tipe saham | Tambah lot cost 0 |
| 3 | Transfer | `transfer_saham` | Pindahkan lot antar broker |
| 4 | Jual | `transaksi` tipe jual | Konsumsi lot FIFO |

**Urutan:** `(tanggal, prioritas, seq)`.

**Alasan urutan:**

- **Split di awal hari:** transaksi pada tanggal efektif memakai unit pasca-split.
- **Beli sebelum jual:** memungkinkan beli dan jual saham yang sama di hari yang sama.
- **Dividen saham sebelum jual:** lot bonus tersedia untuk dijual hari itu (jika settlement memungkinkan; ini penyederhanaan).
- **Transfer sebelum jual:** lot yang ditransfer masuk bisa langsung dijual di broker tujuan.

**Catatan:** urutan ini tidak mengubah entitlement dividen. User mencatat dividen sesuai actual entitlement dari broker.

### 5.4 Global Replay per User

**Fungsi:** `fn_recompute_user(p_user uuid)`.

**Langkah:**

1. Ambil advisory lock:
   `pg_advisory_xact_lock(hashtextextended(p_user::text, 0))`.
2. Hapus `jual_lot_allocations`, `transfer_lot_allocations`, `posisi_lots`, dan `posisi_saham` untuk user.
3. Bangun event list di temp table:

```text
tmp_events (
  tanggal date,
  prioritas smallint,
  seq bigint,
  jenis text,          -- beli | jual | dividen_saham | transfer | split
  ref_id uuid,
  sekuritas_id uuid,
  kode_saham text,
  lembar integer,
  harga numeric,
  fee_pct numeric,
  rasio_lama integer,
  rasio_baru integer,
  sekuritas_asal uuid,
  sekuritas_tujuan uuid,
  biaya numeric
)
```

Isi dari:

- `transaksi` beli/jual (`prioritas 1/4`).
- `dividen` tipe saham (`prioritas 2`).
- `transfer_saham` (`prioritas 3`).
- `aksi_korporasi` (`prioritas 0`).

4. Siapkan `tmp_lots` dengan kolom yang sama seperti `posisi_lots`, termasuk `id uuid default gen_random_uuid()`, `lembar_sisa`, `harga_net`, `sumber_seq`, `sumber_prioritas`.
5. Proses event satu per satu:

**Beli:**

```text
harga_net = round(harga * (1 + fee_pct), 4)
insert tmp_lots (
  sumber='beli',
  referensi_id=transaksi.id,
  transaksi_beli_id=transaksi.id,
  tanggal_beli=tanggal,
  sumber_seq=seq,
  sumber_prioritas=1,
  lembar_awal=lembar,
  lembar_sisa=lembar,
  harga_net=harga_net
)
```

**Dividen saham:**

```text
insert tmp_lots (
  sumber='dividen_saham',
  referensi_id=dividen.id,
  transaksi_beli_id=null,
  tanggal_beli=tanggal_bayar,
  sumber_seq=dividen.seq,
  sumber_prioritas=2,
  lembar_awal=lembar_tambahan,
  lembar_sisa=lembar_tambahan,
  harga_net=0
)
```

**Split:** diproses per broker dengan jejak kuantitas teoritis dan cost basis per lot. Algoritme implementasi wajib mengikuti §17.4 (largest remainder, tie-break deterministik, dan pemisahan cost basis pecahan). Pseudocode v3.1 yang memakai `modal_gantung` dan memindahkan modal ke lot berikutnya **sudah tidak berlaku** karena dapat mengaburkan asal cost basis.

```text
for each broker yang memegang event.kode_saham:
  hitung kuantitas_teoritis setiap lot = lembar_sisa * rasio_baru / rasio_lama
  hitung total entitlement broker
  tentukan lembar bulat dan kuantitas pecahan sesuai ketentuan aksi
  alokasikan lembar bulat dengan largest remainder + tie-break §17.4
  alokasikan cost basis ke lot turunan dan pecahan secara proporsional
  simpan setiap alokasi pada aksi_korporasi_lot_allocations
  jika harga kompensasi belum tersedia, simpan status menunggu_harga
  verifikasi total cost basis sebelum = cost basis lot + cost basis pecahan
```

**Transfer:**

```text
sisa = event.lembar
for each lot in tmp_lots
  where sekuritas_id = event.sekuritas_asal
    and kode_saham = event.kode_saham
    and lembar_sisa > 0
  order by tanggal_beli, sumber_prioritas, sumber_seq, id
loop
  ambil = least(sisa, lot.lembar_sisa)
  lot.lembar_sisa -= ambil

  insert tmp_lots (
    sumber='transfer_masuk',
    referensi_id=event.ref_id,
    transaksi_beli_id=null,
    tanggal_beli=lot.tanggal_beli,
    sumber_seq=lot.sumber_seq,
    sumber_prioritas=lot.sumber_prioritas,
    lembar_awal=ambil,
    lembar_sisa=ambil,
    harga_net=lot.harga_net
  )

  insert tmp_transfer_alloc (
    transfer_id=event.ref_id,
    lot_asal_id=lot.id,
    lot_tujuan_id=<id lot baru>,
    lembar=ambil,
    harga_net=lot.harga_net
  )

  sisa -= ambil
  exit when sisa = 0
end loop

if sisa > 0 then
  raise exception 'Lot di broker asal tidak cukup untuk transfer.';
end if;
```

**Jual:**

```text
sisa = event.lembar
for each lot in tmp_lots
  where sekuritas_id = event.sekuritas_id
    and kode_saham = event.kode_saham
    and lembar_sisa > 0
  order by tanggal_beli, sumber_prioritas, sumber_seq, id
loop
  ambil = least(sisa, lot.lembar_sisa)
  harga_jual_net = round(event.harga * (1 - event.fee_pct), 4)
  realized = round((harga_jual_net - lot.harga_net) * ambil, 2)

  lot.lembar_sisa -= ambil

  insert tmp_jual_alloc (
    trx_jual_id=event.ref_id,
    lot_id=lot.id,
    tanggal_jual=event.tanggal,
    lembar_dialokasikan=ambil,
    harga_jual_net=harga_jual_net,
    harga_beli_net=lot.harga_net,
    realized_pl=realized
  )

  sisa -= ambil
  exit when sisa = 0
end loop

if sisa > 0 then
  raise exception 'Jual melebihi lot tersedia di broker ini.';
end if;
```

6. Setelah loop, insert `tmp_lots` ke `posisi_lots`, lalu `tmp_jual_alloc` dan `tmp_transfer_alloc` ke tabel final. Karena ID lot sudah dibuat di temp table, FK tetap valid.
7. Rebuild `posisi_saham` per broker/saham:

```text
lembar         = sum(lembar_sisa)
total_modal    = round(sum(lembar_sisa * harga_net), 2)
avg_cost       = total_modal / lembar  -- jika lembar > 0
realized_pl    = sum(jual_lot_allocations.realized_pl)
                 untuk broker/saham tersebut
```

8. Hapus baris `posisi_saham` yang tidak lagi punya lot dan tidak punya realized.
9. Update `profiles.modal_disetor_cache` dari `arus_dana`.
10. Commit.

**Penting:**

- Jangan memakai `created_at` sebagai tie-breaker. Gunakan `seq`.
- Jangan menghapus lot dengan `lembar_sisa = 0`; alokasi jual/transfer masih mereferensikannya.
- Saat flat, `posisi_saham` tetap ada dengan `lembar=0`, `avg_cost=0`, `total_modal_beli=0`, `realized_pl` kumulatif.
- Jika replay dipicu oleh delete beli dan menyebabkan oversell, seluruh transaksi rollback dan user mendapat pesan jelas.

### 5.5 Contoh FIFO (T1)

```text
Beli 5 lot @8.000, fee 0.15% → harga_net = 8.012,0000
Beli 5 lot @8.500, fee 0.15% → harga_net = 8.512,7500
Jual 3 lot @9.000, fee 0.25% → harga_net_jual = 8.977,5000

FIFO:
  2 lot dari batch 1: (8.977,50 - 8.012,00) × 200 = 193.100,00
  1 lot dari batch 2: (8.977,50 - 8.512,75) × 100 =  46.475,00
  realized = 239.575,00

Sisa:
  3 lot batch 1 + 4 lot batch 2 = 7 lot
  total modal = 3×100×8.012 + 4×100×8.512,75
              = 2.403.600 + 3.405.100 = 5.808.700
  avg_cost = 5.808.700 / 700 = 8.298,142857 → 8.298,14
```

**Bukan 239.585,00.** Angka lama salah.

### 5.6 Transfer Antar Broker

**Definisi:** memindahkan saham dari satu sekuritas ke sekuritas lain **tanpa menjual**. Bukan realisasi P/L.

**Aturan:**

1. Transfer selalu dua kaki: keluar dari broker asal, masuk ke broker tujuan.
2. Cost basis (`harga_net`) dan tanggal perolehan (`tanggal_beli`) **dipertahankan**.
3. Lot yang ditransfer mengikuti FIFO broker asal: lot tertua dikirim lebih dulu.
4. Total modal gabungan **tidak berubah**.
5. `realized_pl` **tidak berubah** karena transfer.
6. Biaya transfer adalah **kas keluar** dari broker asal; bukan penambah cost basis.
7. Transfer tidak boleh melebihi lot tersedia di broker asal.
8. Broker asal dan tujuan harus berbeda.
9. Transfer bisa dilakukan berkali-kali; transfer balik diperlakukan sebagai event baru.
10. Jika lot asal berasal dari transfer sebelumnya, `sumber_seq` dan `sumber_prioritas` asli tetap dibawa.

**Contoh sederhana:**

```text
Broker A: beli 5 lot @1.000 (tanpa fee)
Transfer 3 lot dari A ke B

Hasil:
  A: 2 lot @1.000, total modal 200.000
  B: 3 lot @1.000, total modal 300.000
  Total modal: 500.000 (tidak berubah)
  Realized: 0 (bukan jual)
```

**Contoh lot berbeda harga:**

```text
Broker A:
  Lot 1: 2 lot @900  (lebih tua)
  Lot 2: 3 lot @1.100
Transfer 3 lot ke B

FIFO A mengirim:
  2 lot @900 + 1 lot @1.100

B menerima:
  2 lot @900 (tanggal_beli lot 1)
  1 lot @1.100 (tanggal_beli lot 2)

Sisa A: 2 lot @1.100
Total modal A+B tetap sama.
```

**FIFO di broker tujuan:**

- Lot transfer masuk diurutkan berdasarkan `tanggal_beli`, lalu `sumber_prioritas`, lalu `sumber_seq`.
- Jika tanggal perolehan lebih tua dari lot yang sudah ada di B, lot transfer akan dijual lebih dulu. Ini benar secara FIFO.
- Contoh T21: transfer 3 lot @1.000 dari A, lalu B beli 5 lot @1.200, lalu jual 4 lot @1.500. FIFO B: 3 lot @1.000 + 1 lot @1.200 → realized 180.000.

**Kas:**

- Biaya transfer (jika ada) masuk `v_cash_ledger` sebagai `transfer_biaya` negatif di broker asal.
- Tidak ada kas masuk/keluar untuk nilai sahamnya; hanya biaya.

**Edit/hapus transfer:**

- Menghapus transfer memicu replay; lot kembali ke asal secara FIFO.
- Jika setelah dihapus ada jual di broker tujuan yang menyebabkan oversell, replay gagal dan seluruh transaksi rollback.
- UI harus memperingatkan: "Menghapus transfer bisa membuat jual di broker tujuan tidak valid."

### 5.7 Split dan Reverse Split

**Definisi rasio:**

| Aksi | Rasio | Arti |
|---|---|---|
| Split 1:N | `N` | 1 lembar lama → N lembar baru |
| Reverse split N:1 | `1/N` | N lembar lama → 1 lembar baru |

**Split 1:5:**

```text
Sebelum: 2 lot @10.015 (harga_net), total modal 2.003.000
Sesudah: 10 lot @2.003, total modal 2.003.000
```

Perhitungan:

```text
lembar_sisa   = 2 × 5 = 10
harga_net  = 10.015 / 5 = 2.003
total modal = 10 × 100 × 2.003 = 2.003.000
```

**Reverse split 5:1:**

```text
Sebelum: 10 lot @1.000, total modal 1.000.000
Sesudah: 2 lot @5.000, total modal 1.000.000
```

**Aturan:**

1. Split diproses **sebelum** transaksi lain pada tanggal efektif.
2. Hanya lot dengan `lembar_sisa > 0` yang disesuaikan.
3. Kuantitas teoritis dikalikan `rasio_baru / rasio_lama` menggunakan NUMERIC eksak; jumlah lembar bulat dialokasikan dengan largest remainder sesuai §17.4.
4. Total cost basis lot + cost basis pecahan harus tetap (selisih pembulatan ≤ Rp 0,01 per aksi, dicatat eksplisit).
5. Transaksi historis **tidak diubah**.
6. Realized P/L sebelum tanggal efektif **tidak berubah**.
7. Pecahan split/reverse split diproses sesuai aturan agregasi per broker, largest remainder, provenance, dan cash compensation pada §17.4. Jika ketentuan aksi korporasi tidak tersedia, tandai `perlu_konfirmasi`; jangan menolak/menerima secara diam-diam.
8. Cash compensation wajib mengaitkan aksi, broker, lot asal, kuantitas pecahan, cost basis, harga resmi, dan kas bersih. `arus_dana` koreksi dapat mencatat kas masuk, tetapi tidak menggantikan jejak corporate action di §17.4.
9. Beberapa split berurutan diproses kronologis; rasio berlaku berurutan.
10. Backdated transaction sebelum split: replay mengulang dari awal dan menerapkan split pada posisi yang benar.

**Contoh T5:**

```text
Beli 2 lot TLKM @10.000, fee 0.15% → harga_net 10.015
Total modal = 200 × 10.015 = 2.003.000

Split 1:5 → 10 lot @2.003

Jual 10 lot @9.500, fee 0.25% → harga_jual_net 9.476,25
Realized = (9.476,25 - 2.003) × 1.000 = 7.473.250
```

**Peringatan UI:** tampilkan konfirmasi ganda karena split mengubah tampilan lot dan harga per lembar, meskipun total modal tidak berubah.

### 5.8 Dividen

**Dividen tunai:**

- `total_bruto = jumlah_per_lembar × lembar yang dipegang pada ex-date` (user boleh override).
- `total_bersih = total_bruto × (1 - pajak_pct)`.
- Tidak mengubah `avg_cost` dan tidak mengubah lot.
- Masuk `v_cash_ledger` pada `tanggal_bayar`, di broker tempat saham dipegang.
- Pajak default 10%; user bisa mengubah (mis. 0% jika memenuhi syarat reinvestasi). **Bukan saran pajak.**

**Contoh T6:**

```text
Pegang 10 lot = 1.000 lembar
Dividen 50/lembar, pajak 10%
Bruto = 50.000
Bersih = 45.000
Kas +45.000
Avg cost dan realized tidak berubah
```

**Dividen saham / bonus:**

- Tambah `posisi_lots` dengan `sumber='dividen_saham'`, `harga_net=0`, `lembar_awal=lembar_tambahan`, `lembar_sisa=lembar_tambahan`, `tanggal_beli=tanggal_bayar`.
- Total modal **tidak berubah**; avg cost per lembar turun.
- Contoh T7: 10 lot, modal 1.000.000 (1.000/lembar); bonus 1:10 → 11 lot; modal tetap 1.000.000; avg cost = 909,09.
- Jangan memakai `harga_net = avg_cost` (bug lama yang menambah modal fiktif).

**Tanggal:**

- `tanggal_ex` untuk referensi entitlement.
- `tanggal_bayar` untuk kas dan lot.
- Jika dividen saham belum dibayar, jangan buat lot; tunggu tanggal bayar.

### 5.9 Cash Ledger

**Source of truth kas** adalah view `v_cash_ledger`, bukan satu tabel.

> **Koreksi v3.2:** ekspresi beli/jual pada view di bawah wajib diganti dengan rumus harga net 4 desimal yang identik dengan FIFO sebagaimana §17.3. Jangan menjalankan SQL view lama secara literal.

```sql
create or replace view public.v_cash_ledger
with (security_invoker = true) as
select
  a.user_id, a.sekuritas_id, a.tanggal,
  case when a.arah = 'masuk' then a.jumlah else -a.jumlah end as amount,
  'arus_dana'::text as sumber,
  a.id as referensi_id
from public.arus_dana a

union all

select
  t.user_id, t.sekuritas_id, t.tanggal,
  -round(t.lembar * round(t.harga * (1 + t.fee_pct), 4), 2) as amount,
  'beli'::text, t.id
from public.transaksi t
where t.tipe = 'beli'

union all

select
  t.user_id, t.sekuritas_id, t.tanggal,
  round(t.lembar * round(t.harga * (1 - t.fee_pct), 4), 2) as amount,
  'jual'::text, t.id
from public.transaksi t
where t.tipe = 'jual'

union all

select
  d.user_id, d.sekuritas_id, d.tanggal_bayar,
  d.total_bersih as amount,
  'dividen'::text, d.id
from public.dividen d
where d.tipe = 'tunai'

union all

select
  tr.user_id, tr.sekuritas_asal, tr.tanggal,
  -tr.biaya as amount,
  'transfer_biaya'::text, tr.id
from public.transfer_saham tr
where tr.biaya > 0;

-- Wajib: view tidak boleh bisa dibaca anon.
revoke all on public.v_cash_ledger, public.v_posisi_total from anon;
```

**Definisi:**

```text
saldo_kas(user, sekuritas) = sum(amount) from v_cash_ledger
modal_disetor(user)         = sum(setoran) - sum(penarikan) from arus_dana
total_aset                  = nilai_porto + saldo_kas
total_pl                    = total_aset - modal_disetor
unrealized_pl               = nilai_porto - total_modal_beli
realized_pl                 = sum(jual_lot_allocations.realized_pl)
dividen_ytd                 = sum(dividen.total_bersih) where tipe='tunai' and tahun berjalan
```

**Catatan:** `bunga`, `biaya`, `koreksi`, dan `transfer_biaya` mempengaruhi kas, **bukan** modal disetor.

**Contoh T14:**

```text
Setoran 10.000.000
Beli 5 lot @1.000 fee 0.15% → -500.750
Jual 2 lot @1.100 fee 0.25% → +219.450
Dividen net 10.000

Kas = 10.000.000 - 500.750 + 219.450 + 10.000 = 9.728.700
Modal disetor = 10.000.000
```

### 5.10 TWR (Time-Weighted Return)

**Masalah:** grafik nominal naik karena deposit, bukan karena performa.

**Rumus harian:**

```text
r_t = (V_t - V_{t-1} - CF_t) / V_{t-1}
CF_t = setoran_t - penarikan_t   (external cash flow, dianggap di akhir hari)
TWR  = product(1 + r_t) - 1
```

**Contoh T15:**

```text
Hari 1: V = 100.000.000
Hari 2: V = 110.000.000, tidak ada flow → r = +10%
Hari 2: setoran 100.000.000 di akhir hari → V = 210.000.000
Hari 3: V = 210.000.000 → r = 0%
TWR = 1,10 × 1,00 - 1 = +10%
Simple return = (210jt - 200jt) / 200jt = +5%  ← salah secara performa
```

**MVP:** jika snapshot harian belum lengkap, jangan mengarang return. Gunakan TWR hanya pada rentang snapshot valid dan tampilkan coverage/missing dates. Modified Dietz hanya boleh digunakan bila bobot waktu arus kas tersedia dan harus diberi label "Modified Dietz (perkiraan)" sesuai §17.7. Jangan membandingkan total nominal dengan IHSG.

### 5.11 Skor Disiplin

**Filosofi:** mengukur **proses**, bukan hasil. Cut loss sesuai rencana tetap dapat skor tinggi; FOMO yang untung tetap rendah.

| Komponen | Bobot | Definisi | Catatan |
|---|---:|---|---|
| Kepatuhan rencana | 40 | Jual yang punya `rencana_id` dan harga dalam `[stop_loss, target_jual]` ÷ jual yang punya `rencana_id` | Tidak dihitung jika belum ada jual berencana |
| Kelengkapan alasan | 30 | Transaksi dengan `alasan_kategori` ≠ NULL ÷ total transaksi | |
| Ketepatan mencatat | 20 | Transaksi yang dicatat ≤1 hari bursa setelah `tanggal` ÷ total transaksi non-impor | Tidak mendorong sering transaksi |
| Evaluasi rencana | 10 | Rencana selesai dengan `evaluasi_akhir` ÷ rencana selesai | Tidak dihitung jika belum ada rencana selesai |

```text
skor = 100 × sum(bobot × nilai) / sum(bobot)
       -- hanya komponen yang penyebutnya > 0
```

**Sample size:** jika `total_transaksi < 5`, tampilkan **"Skor awal — butuh minimal 5 transaksi"** dan confidence `low`. Jangan tampilkan 0 seolah gagal.

**Level:**

| Skor | Level | Copy |
|---|---|---|
| 0–29 | 🌱 Semai | "Mulai dari mencatat alasan setiap transaksi." |
| 30–59 | 📈 Bertumbuh | "Sudah setengah jalan — rapikan rencana trading-mu." |
| 60–84 | 🛡 Terlatih | "Disiplinmu bagus. Pertahankan evaluasi tiap rencana." |
| 85–100 | 🎯 Otodisiplin | "Prosesmu solid. Hasil akan mengikuti proses." |

**Anti-demotivasi:** skor rendah selalu disertai **satu aksi konkret**, bukan label "gagal".

### 5.12 Validasi Transaksi, Transfer, dan Split

**Transaksi:**

| Cek | Tipe | Aksi |
|---|---|---|
| `lot > 0`, `harga > 0`, `tanggal` valid | Hard | Tolak |
| `tanggal > hari ini` | Hard | Tolak (kecuali impor dengan konfirmasi) |
| Jual > lot tersedia pada tanggal itu | Hard | Tolak; pesan "Jual X lot, tersedia Y lot [KODE] per [tanggal]" |
| Jual di bawah stop loss rencana | Soft | Warning; user boleh lanjut dengan alasan |
| Beli tanpa rencana aktif | Soft | Warning; dorong buat rencana |
| Harga di luar rentang target–stop | Soft | Warning; minta alasan |
| Duplikat identik (kode, tipe, lot, harga, tanggal) | Soft | "Mungkin duplikat" — jangan blokir |
| Fee di luar 0–5% | Hard | Tolak |

**Transfer:**

| Cek | Tipe | Aksi |
|---|---|---|
| Lot > 0 | Hard | Tolak |
| Broker asal ≠ tujuan | Hard | Tolak |
| Lot tersedia di asal pada tanggal itu | Hard | Tolak |
| Tanggal masa depan | Hard | Tolak |
| Biaya negatif | Hard | Tolak |
| Transfer melebihi lot setelah jual di hari yang sama | Hard | Tolak |

**Split:**

| Cek | Tipe | Aksi |
|---|---|---|
| Rasio lama dan baru bilangan bulat > 0 | Hard | Tolak |
| Entitlement per broker dan pecahan | Hard/Soft | Proses sesuai §17.4; jika aturan aksi tidak diketahui tandai `perlu_konfirmasi`, jangan proses diam-diam |
| Tanggal efektif valid | Hard | Tolak jika masa depan |
| Duplikat (kode, jenis, tanggal) | Hard | Tolak |
| Split pada saham tanpa lot | Soft | Warning "Tidak ada lot terdampak" |

**Database trigger** tetap menolak oversell (defense in depth), tetapi RPC harus mengembalikan `valid=false` tanpa exception agar form bisa menampilkan pesan.

**Edit/hapus:**

- Edit beli: replay; jika menyebabkan oversell, tolak dengan pesan.
- Hapus beli: replay; jika menyebabkan oversell, tolak.
- Hapus jual: replay; lot kembali.
- Hapus transfer: replay; lot kembali ke asal.
- Hapus split: replay tanpa split; jika menyebabkan oversell, tolak.

### 5.13 Win Rate, Holding Period, dan R-Multiple

- **Win rate per trade:** satu transaksi jual dianggap win jika `sum(realized_pl) > 0` untuk transaksi itu.
- **Win rate per alasan:** group by `transaksi.alasan_kategori` dari transaksi jual.
- **Holding period:** weighted average `(tanggal_jual - tanggal_beli)` per alokasi, dibulatkan 1 desimal.
- **R-multiple:** `(harga_exit - harga_entry) / (harga_entry - stop_loss)`; hanya untuk transaksi yang punya rencana dengan stop loss. Jika denominator 0 → NULL.
- **Jangan** mencampur win rate per lot dan per transaksi dalam satu laporan; pilih satu dan beri label.

### 5.14 Invariants Wajib

Setelah setiap replay:

```text
sum(lembar_sisa) == posisi_saham.lot
sum(lembar_sisa × harga_net) == posisi_saham.total_modal_beli
sum(allocations.realized_pl) == posisi_saham.realized_pl
tidak ada lembar_sisa < 0
tidak ada lembar_sisa > lembar_awal
jumlah alokasi jual == jumlah transaksi jual (kecuali ditolak)
total lot semua broker sebelum transfer == sesudah transfer
total modal semua broker sebelum split == sesudah split (selisih pembulatan ≤ Rp 0,00005/lembar)
saldo kas == sum(v_cash_ledger)
modal_disetor == sum(setoran) - sum(penarikan)
```

---

## 6. Kontrak RPC

### 6.1 Prinsip

- Semua RPC memakai `auth.uid()`; tidak menerima `user_id` dari client.
- RPC baca: `stable`; RPC tulis: `volatile`/`plpgsql`.
- Return `jsonb` untuk dashboard/agregat; `table` untuk list.
- Error code konsisten: `VALIDATION_ERROR`, `OVERSELL`, `TRANSFER_INSUFFICIENT`, `SPLIT_FRACTIONAL`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`.
- Jangan return stack trace/SQL detail ke client.
- `security definer` hanya untuk cron/trigger/replay; RPC user memakai invoker + RLS, kecuali RPC yang perlu menulis tabel hasil replay.
- Grant execute hanya ke `authenticated`; revoke dari `anon`.

### 6.2 Daftar RPC

| RPC | Parameter | Return | Fase | Catatan |
|---|---|---|---|---|
| `rpc_ringkasan_dashboard` | `p_sekuritas_id uuid default null` | `jsonb` | 1 | 1 call untuk dashboard |
| `rpc_portofolio_detail` | `p_sekuritas_id uuid default null` | `jsonb` | 1 | Array posisi + bobot |
| `rpc_grafik_pertumbuhan` | `p_mulai date, p_sampai date default today, p_sekuritas_id uuid default null` | `table(tanggal, nilai, return_pct, twr_pct, ihsg_return_pct)` | 1 | TWR + IHSG |
| `rpc_perbandingan_broker` | `p_mulai date, p_sampai date default today` | `jsonb` | 1 | Perbandingan nilai, kas, TWR antar broker berdampingan |
| `rpc_realized_pl_periode` | `p_mulai, p_sampai, p_sekuritas_id default null` | `table(kode_saham, jumlah_trade, total_lembar, total_realized, win_count, loss_count, win_rate, avg_holding_days)` | 1 | Dari allocations |
| `rpc_win_rate_per_alasan` | `p_mulai date default 30 hari, p_sampai date default today` | `table(alasan, jumlah_trade, total_realized, win_rate, avg_return_pct)` | 2 | USP |
| `rpc_skor_disiplin` | `p_mulai date default awal bulan, p_sampai date default today` | `jsonb` | 2 | Komponen + sample size |
| `rpc_validasi_transaksi` | `p_tanggal, p_kode, p_tipe, p_lembar, p_harga, p_sekuritas_id` | `jsonb` | 1 | Soft/hard warning |
| `rpc_validasi_transfer` | `p_tanggal, p_kode, p_asal, p_tujuan, p_lembar` | `jsonb` | 1 | Cek lot tersedia |
| `rpc_validasi_split` | `p_kode, p_jenis, p_rasio_lama, p_rasio_baru, p_tanggal` | `jsonb` | 2 | Cek pecahan |
| `rpc_pelajaran_saat_jual` | `p_kode, p_sekuritas_id` | `jsonb` | 2 | Catatan lama |
| `rpc_reminder_cerdas` | — | `jsonb` | 2 | Maks 3/hari |
| `rpc_evaluasi_rencana` | `p_rencana_id, p_status, p_evaluasi, p_aturan jsonb default null` | `jsonb` | 2 | Loop belajar |
| `rpc_input_harga_manual` | `p_kode, p_tanggal, p_close` | `jsonb` | 1 | Hanya `harga_manual` |
| `rpc_impor_transaksi` | `p_baris jsonb, p_sumber text, p_idempotency_key text` | `jsonb` | 2 | Validasi semua dulu |
| `rpc_export_json` | — | `jsonb` | 1 | Backup |
| `rpc_export_csv` | `p_jenis text` | `table(baris text)` | 2 | Streaming/Edge |
| `rpc_rekonsiliasi` | — | `jsonb` | 1 | Cek cache vs source |

### 6.3 Shape JSON Penting

**`rpc_perbandingan_broker`:**

```json
{
  "periode": { "mulai": "2026-01-01", "sampai": "2026-12-31" },
  "sekuritas": [
    {
      "sekuritas_id": "uuid",
      "nama": "Ajaib",
      "nilai_porto": 50000000,
      "nilai_kas": 8000000,
      "total_aset": 58000000,
      "realized_pl": 2500000,
      "twr_pct": 12.5
    },
    {
      "sekuritas_id": "uuid",
      "nama": "IPOT",
      "nilai_porto": 30000000,
      "nilai_kas": 4500000,
      "total_aset": 34500000,
      "realized_pl": 1200000,
      "twr_pct": 8.1
    }
  ]
}
```

### 6.3.1 Shape JSON Penting Lainnya

**`rpc_ringkasan_dashboard`:**

```json
{
  "nilai_porto": 87400000,
  "nilai_kas": 12500000,
  "total_aset": 99900000,
  "modal_disetor": 90000000,
  "total_pl": 9900000,
  "unrealized_pl": 3200000,
  "realized_pl_bulan_ini": 1400000,
  "dividen_ytd": 480000,
  "perubahan_hari_ini": 620000,
  "perubahan_hari_ini_pct": 0.71,
  "skor_disiplin": 82.0,
  "skor_level": "Terlatih",
  "skor_sample_size": 18,
  "harga_terakhir_tanggal": "2026-12-11",
  "sumber_harga": "eod",
  "warning": null,
  "per_broker": [
    { "sekuritas_id": "uuid", "nama": "Ajaib", "nilai_porto": 50000000, "nilai_kas": 8000000, "total": 58000000 }
  ]
}
```

**`rpc_validasi_transaksi`:**

```json
{
  "valid": true,
  "lembar_tersedia": 7,
  "peringatan": [
    {
      "kode": "DI_LUAR_RENCANA",
      "level": "soft",
      "pesan": "Harga 8.950 di atas target rencana 8.900. Tulis alasannya."
    }
  ],
  "rencana_aktif": {
    "id": "uuid",
    "harga_rencana": 8200,
    "target_jual": 8900,
    "stop_loss": 7800,
    "lembar_rencana": 5,
    "lembar_terealisasi": 2
  },
  "pelajaran_lama": [
    { "tanggal": "2026-06-10", "catatan": "Jangan average down BBRI saat IHSG merah." }
  ],
  "duplikat": false
}
```

**`rpc_validasi_transfer`:**

```json
{
  "valid": true,
  "lembar_tersedia": 5,
  "lot_ditransfer": 3,
  "rincian_fifo": [
    { "tanggal_beli": "2026-01-10", "lot": 2, "harga_net": 1000 },
    { "tanggal_beli": "2026-02-10", "lot": 1, "harga_net": 1100 }
  ],
  "peringatan": [
    { "kode": "TRANSFER_FEE", "level": "info", "pesan": "Biaya transfer 5.000 akan mengurangi kas broker asal." }
  ]
}
```

**`rpc_validasi_split`:**

```json
{
  "valid": true,
  "lembar_sebelum": 2,
  "lembar_sesudah": 10,
  "harga_sebelum": 10015,
  "harga_sesudah": 2003,
  "total_modal_sebelum": 2003000,
  "total_modal_sesudah": 2003000,
  "peringatan": []
}
```

**`rpc_skor_disiplin`:**

```json
{
  "skor": 77.0,
  "level": "Terlatih",
  "sample_size": 12,
  "confidence": "medium",
  "komponen": {
    "kepatuhan_rencana": { "bobot": 40, "nilai": 0.8, "poin": 32 },
    "kelengkapan_alasan": { "bobot": 30, "nilai": 0.8, "poin": 24 },
    "ketepatan_mencatat": { "bobot": 20, "nilai": 0.8, "poin": 16 },
    "evaluasi_rencana": { "bobot": 10, "nilai": 0.5, "poin": 5 }
  },
  "saran": "Tulis evaluasi di 1 rencana yang sudah selesai."
}
```

**`rpc_impor_transaksi`:**

```json
{
  "batch_id": "uuid",
  "total": 120,
  "sukses": 117,
  "gagal": 3,
  "dilewati_duplikat": 5,
  "errors": [
    { "baris": 14, "pesan": "Lot harus > 0" },
    { "baris": 22, "pesan": "Kode saham tidak dikenal: XXXX" }
  ]
}
```

### 6.4 Aturan Implementasi RPC

1. **Validasi input** di awal; return error JSON, jangan raise untuk error user.
2. **Gunakan `auth.uid()`**; jika NULL → `FORBIDDEN`.
3. **Filter RLS** tetap aktif; jangan `security definer` untuk RPC baca.
4. **Hitung harga efektif** lewat `fn_harga_efektif`; jangan join exact-date.
5. **Hitung kas** lewat `v_cash_ledger`.
6. **Hitung realized** lewat `jual_lot_allocations`.
7. **Hitung skor** dengan kalender BEI terverifikasi pada `hari_bursa`; fallback weekdays hanya sementara dan harus mengembalikan flag estimasi sesuai §17.5.
8. **Batasi ukuran** list (cursor pagination; max 100 per page).
9. Tidak perlu rate limit buatan sendiri.
10. **Jangan** mengembalikan data user lain, meskipun sebagai agregat.

### 6.5 Pagination

- Gunakan **keyset pagination**, bukan offset, untuk transaksi:
  `where (tanggal, seq) < (p_cursor_tanggal, p_cursor_seq) order by tanggal desc, seq desc limit p_limit`.
- Return `next_cursor` di JSON.
- Untuk laporan agregat, tidak perlu pagination; batasi periode.

---

## 7. Spesifikasi UI/UX

### 7.1 Navigasi

**Mobile:** bottom tab 5 item:

```text
📊 Dashboard | 📝 Transaksi | ➕ | 💼 Portofolio | 📈 Laporan
```

- `➕` di tengah membuka bottom sheet "Catat Transaksi".
- Transfer, dividen, split, rencana, dana, impor, pengaturan via header/sidebar.
- Desktop: sidebar kiri + konten; bottom tab hilang.

**Prinsip:** aksi paling sering (catat transaksi) selalu **1 tap** dari mana pun.

### 7.2 Design Token

| Token | Nilai |
|---|---|
| Primary | `#2563EB` (biru) |
| Profit | `#16A34A` (hijau) |
| Loss | `#DC2626` (merah) |
| Warning | `#D97706` (amber) |
| Neutral | Slate (`#0F172A` – `#F8FAFC`) |
| Font | Inter / system-ui |
| Radius | 12px (card), 8px (input) |
| Spacing | 4px scale |
| Dark mode | Wajib; gunakan token, bukan hardcode |

**Aturan warna:** hijau/merah **hanya** untuk P/L. Jangan memakai hijau untuk tombol sukses umum; gunakan biru. Selalu tambahkan ikon/tanda +/− dan teks, jangan warna saja.

### 7.3 Halaman

| Halaman | Tujuan | Komponen kunci | Data |
|---|---|---|---|
| Auth | Login | Email/password, magic link | Supabase Auth |
| Onboarding | 3 langkah ≤2 menit | Broker, modal awal, prompt impor | `profiles`, `sekuritas`, `arus_dana` |
| Dashboard | 5 detik paham kondisi | Total aset, P/L, grafik TWR, 4 kartu, reminder | `rpc_ringkasan_dashboard`, `rpc_grafik_pertumbuhan` |
| Transaksi | List + form ≤30 detik | Filter, cursor, badge rencana, bottom sheet | `transaksi`, `rpc_validasi_transaksi` |
| Portofolio | Posisi & alokasi | Tabel/kartu, pie saham/sektor, detail per saham | `rpc_portofolio_detail` |
| Transfer | Pindah saham antar broker | Form asal/tujuan/lot, preview FIFO | `transfer_saham`, `rpc_validasi_transfer` |
| Rencana | Rencana + watchlist | Kartu rencana, R/R calculator, evaluasi | `rencana_trading`, `watchlist` |
| Laporan | Evaluasi | Realized, per alasan, skor, dividen | `rpc_realized_pl_periode`, `rpc_win_rate_per_alasan` |
| Dana | Arus kas | Form cepat, list, saldo per broker | `arus_dana`, `v_cash_ledger` |
| Dividen | Catat dividen | Tunai/saham, pajak, preview | `dividen` |
| Aksi Korporasi | Split/reverse | Form rasio, preview lot | `aksi_korporasi`, `rpc_validasi_split` |
| Impor | CSV/Excel | Wizard mapping, preview, error | `rpc_impor_transaksi` |
| Pengaturan | Profil & data | Broker, fee, backup, restore, tema | `profiles`, `sekuritas` |

### 7.4 Form Catat Transaksi (≤30 Detik)

| Field | Wajib | UI |
|---|---|---|
| Tipe | ✅ | Segmented BELI/JUAL besar |
| Tanggal | ✅ | Default hari ini; kalender cepat |
| Kode saham | ✅ | Autocomplete; tampilkan harga terakhir |
| Broker | ✅ | Default broker terakhir; dropdown |
| Lot | ✅ | Numeric keypad; tampil ekuivalensi lembar |
| Harga/lembar | ✅ | Prefill harga terakhir; boleh override |
| Fee % | ⬜ | Default broker; tampil total fee (0 jika HMETD) |
| Sumber beli | ✅ | Pilihan: Pasar / IPO / HMETD |
| Alasan | ⬜ didorong | Chip: teknikal/fundamental/ambil untung/cut loss/FOMO/rebalancing/lainnya |
| Catatan | ⬜ | Textarea; tombol "simpan sebagai pelajaran" |
| Rencana | ⬜ | Dropdown rencana aktif; prefill target/stop |

**Logika:**

- Total transaksi dihitung live dengan helper yang sama seperti backend: `round(lembar × round(harga × (1 ± fee_pct), 4), 2)`; input default dalam lot, bisa diganti ke lembar untuk odd lot. Fee default mengikuti tipe transaksi; HMETD default 0.
- Saat JUAL: cek lot tersedia; jika kurang, tampilkan warning dan blokir submit.
- Saat JUAL dengan rencana: jika harga di luar target–stop, minta alasan.
- Saat JUAL dengan pelajaran lama: tampilkan card "Kamu pernah menulis..." (Fase 2).
- Setelah simpan: invalidate query dashboard/portofolio; tampilkan toast + "Catat lagi".
- Optimistic update; rollback jika error.
- Cegah double submit dengan `client_request_id`.

### 7.5 Form Transfer

| Field | Wajib | UI |
|---|---|---|
| Kode saham | ✅ | Autocomplete; hanya saham yang dimiliki |
| Broker asal | ✅ | Dropdown; tampilkan lot tersedia |
| Broker tujuan | ✅ | Dropdown; tidak boleh sama |
| Tanggal | ✅ | Default hari ini |
| Lot | ✅ | Numeric; maks = lot tersedia |
| Biaya | ⬜ | Default 0; tampilkan kas keluar |
| Catatan | ⬜ | Textarea |

**Preview:**

- Tampilkan rincian FIFO lot yang akan dikirim: tanggal beli, lot, harga net.
- Tampilkan posisi asal/tujuan sebelum-sesudah.
- Tampilkan total modal gabungan sebelum-sesudah (harus sama).
- Peringatan jika transfer menyebabkan posisi asal 0.
- Konfirmasi ganda karena transfer mengubah FIFO di dua broker.

**Setelah simpan:** invalidate portofolio/dashboard; tampilkan link "Lihat riwayat transfer".

### 7.6 Form Split / Reverse Split

| Field | Wajib | UI |
|---|---|---|
| Kode saham | ✅ | Autocomplete; hanya saham yang dimiliki |
| Jenis | ✅ | Split / Reverse split |
| Rasio | ✅ | Dua angka bulat: lama : baru (split 1:5 → 1 dan 5; reverse 5:1 → 5 dan 1) |
| Tanggal efektif | ✅ | Default hari ini |
| Catatan | ⬜ | Textarea |

**Preview:**

- Lot sebelum/sesudah, harga sebelum/sesudah, total modal sebelum/sesudah.
- Jika hasil pecahan: tampilkan entitlement bulat/pecahan per broker, status aturan aksi, dan cash compensation; ikuti §17.4. Jangan blokir atau mengubah cost basis secara diam-diam.
- Peringatan: "Split mengubah lot dan harga per lembar, tetapi total modal tetap."

### 7.7 Form Dividen

| Field | Wajib | UI |
|---|---|---|
| Tipe | ✅ | Tunai / Saham |
| Kode | ✅ | Autocomplete |
| Broker | ✅ | Dropdown |
| Tanggal ex | ⬜ | Date |
| Tanggal bayar | ✅ | Date |
| Jumlah/lembar (tunai) | ✅ | Numeric |
| Lot tambahan (saham) | ✅ | Numeric |
| Pajak % | ⬜ | Default 10%; bisa 0% |
| Catatan | ⬜ | Textarea |

**Preview tunai:** bruto, pajak, bersih, kas setelah dividen.
**Preview saham:** lot sebelum/sesudah, avg cost sebelum/sesudah, total modal (harus sama).

### 7.8 Dashboard

Urutan blok:

1. **Header aset:** total aset, P/L hari ini (Rp & %), modal disetor.
2. **Filter broker:** Total / per broker.
3. **Grafik TWR** vs IHSG; toggle 1B/3B/6B/1T/Semua; label "return %, bukan nominal".
4. **4 kartu:** unrealized, realized bulan ini, dividen YTD, skor disiplin.
5. **Posisi teratas/terbawah** (2 kartu).
6. **Reminder** (maks 3, dismissable).
7. **Warning harga:** jika `sumber_harga='fallback'`, tampilkan "Harga terakhir belum tersedia; nilai memakai harga terakhir/cost."

**Jangan** menampilkan "perubahan hari ini" yang mencampur deposit. Hitung `perubahan_hari_ini` dari market movement + cash flow terpisah.

### 7.9 Portofolio

- Tabel di desktop; kartu di mobile.
- Kolom: kode, sektor, broker, lot, avg cost, harga terakhir, nilai pasar, unrealized (Rp & %), bobot, target/stop.
- Filter per broker; tab "Total" + per broker.
- Detail saham: grafik harga + marker transaksi, riwayat transaksi, dividen, transfer, split, rencana, catatan.
- Alokasi: pie per saham + per sektor + cash %.
- Peringatan: harga fallback, posisi tanpa stop loss.
- Tombol cepat: Transfer, Split, Jual.

### 7.10 Rencana Trading

- Kartu rencana: kode, status, rentang entry, target, stop, alasan, risiko %, R/R.
- Tombol "Catat transaksi dari rencana" → form prefill.
- Kalkulator R/R real-time:
  `R/R = (target - harga_entry) / (harga_entry - stop)`.
  Jika `stop >= entry` → invalid. Jika R/R < 1.5 → warning, bukan blokir.
- Saran lot maks:
  `lot_maks = floor((modal × risiko_pct) / ((entry - stop) × 100))`.
- Evaluasi wajib saat status terminal: 3 pertanyaan (apa yang terjadi, pelajaran, ulangi/tidak).
- Rencana >30 hari tanpa aksi → reminder.

### 7.11 Laporan

- Filter periode: bulan/kuartal/tahun/custom.
- Filter broker: total/per broker.
- Tab 1: realized per bulan (bar chart) + total + win rate.
- Tab 2: per alasan (tabel win rate, total P/L, avg return) — USP.
- Tab 3: skor disiplin tren + breakdown komponen.
- Tab 4: dividen + yield on cost.
- Tab 5: riwayat transfer (bukan P/L; informational).
- Tab 6: perbandingan multi-broker (nilai, kas, TWR berdampingan).
- Export CSV (Fase 2).
- Setiap angka punya tooltip definisi (win rate per trade, holding period, R-multiple).

### 7.12 Dana

- Form cepat: setoran/penarikan/biaya/bunga/koreksi + broker + tanggal + nominal + catatan.
- List riwayat dengan saldo berjalan.
- Kartu saldo kas per broker; total kas.
- Penjelasan: "Modal disetor = setoran − penarikan. Bunga/biaya mempengaruhi kas, bukan modal."
- Jangan menampilkan dividen sebagai `arus_dana` manual; tampilkan dari tabel dividen.
- Tampilkan biaya transfer di riwayat kas.

### 7.13 Pengaturan & Backup

- Profil: nama, email, password.
- Sekuritas: CRUD, fee beli/jual, warna (biaya minimum broker dicatat sebagai `arus_dana` tipe `biaya`). Blokir hapus jika masih ada data.
- Preferensi: tema, notifikasi, zona waktu (default Asia/Jakarta).
- **Backup:**
  - "Unduh JSON lengkap" (semua tabel).
  - "Unduh CSV" per jenis (transaksi, posisi, kas, dividen, transfer, split).
  - "Panduan restore" langkah demi langkah.
  - Riwayat backup terakhir.
- **Data:** impor, reset data (konfirmasi ketik "HAPUS SEMUA").
- Keamanan: logout semua perangkat, 2FA (via Supabase).
- Tidak ada menu Pro/payment/pricing.

### 7.14 Onboarding (3 Langkah)

1. **Nama panggilan** — simpan ke `profiles.nama`.
2. **Sekuritas** — pilih dari daftar populer atau input manual; fee default bisa diedit.
3. **Modal awal** — input per sekuritas → buat `arus_dana` tipe setoran; boleh skip.
Sesudah onboarding, **prompt impor** — "Punya transaksi lama? Import nanti / Mulai dari kosong."

**Aturan:** tidak ada consent komersil; onboarding bisa di-skip kecuali nama. Progress indicator. Simpan sekali di akhir; jika keluar, lanjutkan dari langkah terakhir.

### 7.15 Empty, Loading, Error, Offline

Setiap halaman wajib punya:

- **Loading:** skeleton, bukan spinner full-screen.
- **Empty:** ilustrasi ringan + CTA konkret ("Catat transaksi pertama").
- **Error:** pesan manusiawi + tombol "Coba lagi"; jangan tampilkan raw error.
- **Offline:** banner "Kamu offline. Data terakhir ditampilkan." Jangan izinkan transaksi offline sampai ada queue (Fase 2+).
- **Success:** toast singkat; jangan modal berlebihan.

### 7.16 Aksesibilitas

- Kontras WCAG AA.
- Fokus keyboard terlihat.
- Label `aria` untuk chart dan progress ring.
- Jangan warna saja; gunakan ikon/tanda.
- Target tap ≥44px.
- Hormati `prefers-reduced-motion`.
- Chart menyediakan tabel alternatif (toggle "Lihat data").

### 7.17 Copy Tone

- Tegas, mendukung, tidak menghakimi.
- Contoh: "Kamu jual di luar rencana. Tulis alasannya — biar bulan depan lebih baik."
- Hindari: "pasti untung", "sinyal", "auto profit", "rekomendasi".
- Tetap tampilkan catatan singkat: "Alat pencatatan pribadi, bukan saran investasi."

---

## 8. Auth, Onboarding, dan Backup

### 8.1 Satu Akun, Banyak Perangkat

**Model:** satu akun Supabase Auth untuk Anda. Login dari HP dan laptop memakai akun yang sama. Sesi dikelola Supabase; tidak ada registrasi publik.

**Setup awal:**

1. Buat project Supabase.
2. Buat **satu** user lewat dashboard Supabase (email + password) atau magic link.
3. Setelah user dibuat, **nonaktifkan signup publik** di Auth settings.
4. Jangan membagikan anon key + URL ke publik; jika perlu, batasi akses.
5. Simpan kredensial di password manager.

**Alternatif:** magic link (lebih aman, tanpa password). Pilih salah satu; jangan campur tanpa alasan.

### 8.2 Auth Flow

- Login email/password atau magic link.
- Email confirmation aktif.
- Password minimal 12 karakter; gunakan password manager.
- Lupa password via email.
- Sesi refresh otomatis; logout = revoke session.
- 2FA di akun Supabase/GitHub/Vercel (bukan di app) sangat disarankan.
- Jangan menyimpan token di localStorage jika bisa; Supabase client default menyimpan session di localStorage. Untuk personal, ini dapat diterima dengan CSP ketat dan perangkat pribadi. Jika ingin lebih aman, gunakan httpOnly cookie via Edge Function, tetapi itu menambah kompleksitas; keputusan: **default Supabase + perangkat pribadi + logout otomatis**.
- Jangan login di perangkat umum.

### 8.3 RLS

- RLS aktif di semua tabel user.
- Policy `(select auth.uid()) = user_id`.
- Uji: user kedua (jika signup aktif) tidak bisa membaca data Anda; `anon` tidak bisa.
- Service role hanya di Edge Function.
- Jangan mematikan RLS untuk "mempermudah debugging" di production.

### 8.4 Onboarding

**3 langkah, ≤2 menit:**

1. **Nama panggilan** → `profiles.nama`.
2. **Sekuritas** → pilih broker populer atau input manual; fee default bisa diedit.
3. **Modal awal** → `arus_dana` tipe setoran per broker; boleh skip.
Sesudah onboarding, **prompt impor** → "Import nanti" / "Mulai dari kosong".

**Tidak ada:**

- Consent PDP komersil.
- Disclaimer wajib OJK.
- Pilihan paket Pro.
- Undangan tim.

**Tetap ada:** catatan singkat "Data ini milikmu. Backup rutin." dengan link ke Pengaturan → Backup.

### 8.5 Backup & Export

**Tujuan:** data finansial pribadi harus bisa dipulihkan jika Supabase bermasalah, akun terkunci, atau migrasi salah.

**Lapisan backup:**

| Lapisan | Frekuensi | Cara | Retensi |
|---|---|---|---|
| Export JSON | Mingguan / sebelum migrasi | Menu Pengaturan → Unduh JSON | Simpan di cloud pribadi + lokal |
| Export CSV | Bulanan | Per tabel | Sama |
| `pg_dump` | Mingguan | GitHub Action / laptop | 3–6 bulan |
| Supabase backup | Harian (Pro) | Dashboard Supabase | Sesuai plan |

**Isi export JSON:**

```text
profiles, sekuritas, arus_dana, rencana_trading, transaksi,
posisi_lots, jual_lot_allocations, posisi_saham,
dividen, aksi_korporasi, transfer_saham, transfer_lot_allocations,
watchlist, snapshot_portofolio, harga_manual, notifikasi,
import_batches, log_perubahan (opsional)
```

**Aturan:**

- Jangan memasukkan service key, token, atau password hash.
- Beri nama file: `jurnal-saham-backup-YYYY-MM-DD.json`.
- Enkripsi ZIP dengan password jika disimpan di cloud publik.
- Jangan mengirim backup lewat chat/email tanpa enkripsi.
- Setelah export, buka file dan pastikan jumlah transaksi masuk akal.

### 8.6 Restore

**Skenario:** ganti project Supabase, data rusak, atau migrasi gagal.

**Langkah:**

1. Siapkan project Supabase baru.
2. Jalankan semua migration dari repo.
3. Buat ulang satu user auth dengan email yang sama.
4. Import JSON lewat script/Edge Function restore (bukan copy-paste manual).
5. Verifikasi:
   - jumlah transaksi = backup;
   - `posisi_saham` == hasil replay;
   - saldo kas == backup;
   - realized P/L == backup.
6. Jalankan `rpc_rekonsiliasi`.
7. Simpan log restore.

**Implementasi restore:** `fn_restore_json(p_data jsonb, p_user uuid)`, hanya boleh dijalankan `service_role`, dipanggil dari `scripts/restore.mjs` di komputer sendiri:

1. `set_config('app.restore','on',true)` agar trigger replay dan audit dilewati.
2. Ganti semua `user_id` lama dengan `p_user`.
3. Insert tabel sumber dengan `OVERRIDING SYSTEM VALUE` agar `id`, `seq`, dan `created_at` tetap sama.
4. `setval` semua sequence `seq` ke nilai maksimum.
5. Jalankan `fn_recompute_user` (tabel turunan dibangun ulang, tidak diimpor).

**Uji restore minimal sekali sebelum data terlalu banyak.** Backup yang belum pernah diuji bukan backup.

### 8.7 Hapus Data / Hapus Akun

**Hapus data (reset):**

- Menu Pengaturan → "Reset data".
- Konfirmasi ketik `HAPUS SEMUA`.
- Hapus transaksi, lot, alokasi, posisi, arus dana, dividen, transfer, split, snapshot, notifikasi.
- Pertahankan `profiles` dan `sekuritas` (opsional).
- Backup dulu.

**Hapus akun:**

- Tidak ada tombol di app untuk MVP personal.
- Prosedur: export backup → hapus user di Supabase Dashboard → cascade.
- Jika ingin tombol, buat Edge Function `delete-account` dengan konfirmasi; tetap backup dulu.

---

## 9. Harga, Snapshot, dan Reminder

### 9.1 Price Provider

```ts
interface PriceProvider {
  getRealtime(kode: string): Promise<Quote | null>;
  getHistory(kode: string, dari: Date, sampai: Date): Promise<DailyBar[]>;
  getIHSGHistory(dari: Date, sampai: Date): Promise<DailyBar[]>;
}
```

**Strategi:**

| Fase | Sumber | Catatan |
|---|---|---|
| Fase 1 | Manual per user + EOD seed | 100% berfungsi tanpa API |
| Fase 2 | Penyedia EOD resmi/berizin | Caching 5 menit shared |
| Fase 3 | Realtime intraday | Opsional; untuk reminder target/stop |

**Aturan:**

- Jangan scraping situs yang melanggar ToS.
- Jangan hardcode API key; pakai secret Edge Function.
- Simpan `sumber` dan `updated_at`.
- Jika fetch gagal, pertahankan harga terakhir; catat `sync_log`.
- Harga manual Anda **tidak** mempengaruhi user lain (meskipun hanya satu user, tabelnya tetap terpisah dari `harga_harian`).
- `harga_harian` hanya ditulis service role/cron.

### 9.2 Snapshot Harian

**Jadwal:** 18:15 WIB, Senin–Jumat, hanya `hari_bursa.is_trading_day = true`.

**Langkah:**

1. Untuk setiap broker aktif:
   - `nilai_porto = Î£(lembar_sisa × harga_efektif(tanggal))`.
   - `nilai_kas = Î£(v_cash_ledger.amount where tanggal <= tanggal)`.
   - `sumber_harga = 'eod' | 'manual' | 'fallback'`.
2. Upsert per broker.
3. Upsert baris total (`sekuritas_id NULL`) dari jumlah per broker.
4. Idempoten (`on conflict` + unique nulls not distinct).
5. Catat `sync_log`.

**Fallback harga:**

- Cari harga terakhir ≤ tanggal (manual/EOD).
- Jangan memakai harga dari tanggal sesudah tanggal snapshot.
- Jika tetap tidak ada, pakai `avg_cost` dan set `fallback`.
- Jangan pernah memakai harga exact-date saja.

**Bangun ulang setelah input mundur:**

- Perubahan pada transaksi, arus dana, dividen, transfer, split, atau harga manual mengisi `profiles.snapshot_usang_sejak` dengan tanggal paling awal yang terdampak.
- `rpc_bangun_ulang_snapshot()` menghitung ulang snapshot dari tanggal itu sampai hari ini, lalu mengosongkan penanda. Aplikasi memanggilnya sesudah mutasi dan saat dibuka.
- Posisi tanggal lampau **tidak boleh** dihitung dari `lembar_sisa` saat ini. Pakai `fn_replay_ke_temp(p_user, p_sampai)`, mesin yang sama dengan `fn_recompute_user` tetapi berhenti di `p_sampai`.

**Backfill:** saat mulai memakai app, buat snapshot historis dari tanggal transaksi pertama sampai hari ini (batched, max 365 hari) agar grafik tidak kosong. Jika harga historis tidak lengkap, mulai dari tanggal snapshot pertama dan beri catatan.

### 9.3 Cron

| Waktu WIB | Job | Aksi |
|---|---|---|
| 17:45 | `fetch-harga` | Fetch EOD + IHSG; upsert; `sync_log` |
| 18:15 | `fn_snapshot_harian` | Snapshot per broker + total |
| Setiap 15 menit (09:00–16:00) | `fn_reminder` | Tahap online; in-app |
| 02:00 | `fn_rekonsiliasi` | Cek cache, log warning |
| 03:00 | `fn_bersih_log` | Retensi log 90 hari |

**Skip:** weekend + `hari_bursa` false. Jika cron gagal, retry 2× dengan backoff; alert via UptimeRobot/email.

**Catatan free tier:** Supabase free tier bisa pause setelah 1 minggu idle. Cron rutin membantu menjaga aktif, tetapi jangan mengandalkan cron sebagai satu-satunya alasan. Jika data penting, pertimbangkan Pro.

### 9.4 Reminder Cerdas (Fase 2)

| # | Trigger | Logika | Contoh |
|---|---|---|---|
| 1 | Mendekat target | `harga >= 0.9 × target` | "BBCA 8.950 → targetmu 9.000." |
| 2 | Mendekat stop | `harga <= 1.05 × stop` | "BBRI 4.480, stop 4.450." |
| 3 | Pelajaran lama | Aturan user match kondisi | "6 bln lalu kamu tulis: jangan average down saat IHSG merah." |
| 4 | Tidak mencatat | Tidak ada transaksi/rencana ≥5 hari | "3 hari tak mencatat." |
| 5 | Rencana kedaluwarsa | Aktif >30 hari tanpa aksi | "Rencana ANTAM 30 hari." |
| 6 | Dividen | Ex-date saham yang dipegang | "BUMI ex-date besok." |
| 7 | Streak | 10 transaksi berurutan sesuai rencana | "🔥 10 transaksi sesuai rencana." |

**Aturan:**

- Logika ada di `fn_reminder(p_user)` (internal). `rpc_reminder_cerdas` hanya memanggilnya dengan `auth.uid()`. Cron memanggil `fn_reminder` langsung karena di cron `auth.uid()` kosong.
- Maksimal 3 reminder/hari, urut prioritas.
- Dedupe: `unique(user_id, dedupe_key)`; key menyertakan tanggal.
- Dismiss → `reminder_dismissed`; jangan muncul lagi hari itu.
- Semua pesan berbasis data user sendiri; tidak ada "saham X bagus".
- Reminder #2: bedakan "mendekat" (≤105% stop) vs "menembus" (≤stop); jangan panik.
- In-app first; push tidak termasuk.

### 9.5 Notifikasi

- Tabel `notifikasi`; `dibaca` boolean.
- In-app bell + badge unread.
- `referensi_kode` untuk kode saham; `referensi_id` untuk UUID rencana/transaksi.
- RLS: user hanya lihat miliknya.
- Jangan kirim email push di MVP personal kecuali opt-in.

### 9.6 Watchlist

- Daftar saham pantau + target beli + catatan.
- Tombol "Buat rencana" dari watchlist.
- Tidak ada alert harga realtime di Fase 1; reminder Fase 2.

---

## 10. Impor Broker (Fase 2)

### 10.1 Format

**Template transaksi:**

```csv
tanggal,kode,tipe,lot,harga,fee_pct,alasan,catatan
2026-01-05,BBRI,beli,5,4500,0.0015,fundamental,Entry awal
2026-01-12,BBRI,jual,2,4700,0.0025,ambil_untung,TP1
```

**Preset broker:** Stockbit, Ajaib, IPOT, Mirae (mapping kolom best-effort). Excel via SheetJS. Encoding UTF-8; delimiter `,`/`;`; desimal `,`/`.`; tanggal `dd/mm/yyyy`/`yyyy-mm-dd`.

**Fase 2:** impor transaksi. Dividen, transfer, dan split dicatat via UI (bukan CSV) agar tidak salah event.

### 10.2 UX Wizard

1. Upload file.
2. Pilih sumber (preset/manual mapping).
3. Preview 10 baris + deteksi kolom.
4. Mapping kolom → field target.
5. Validasi semua baris.
6. Ringkasan: valid, error, duplikat.
7. Tombol "Impor N transaksi" aktif hanya jika tidak ada error hard.
8. Setelah import: hasil + link "Batalkan batch".

### 10.3 RPC Import

**Prinsip:**

- Validasi **semua** baris dulu; kumpulkan error.
- Jika ada error hard → **tidak ada** insert (all-or-nothing).
- Jika hanya warning duplikat → insert baris unik, laporkan dilewati.
- Insert dalam satu transaksi; replay otomatis setelah insert.
- `idempotency_key` mencegah import ganda.
- Maks 500 baris/panggilan.
- Buat `import_batches` + `import_batch_id` di transaksi.
- Batalkan batch: hapus transaksi dengan `import_batch_id`, replay, tandai `dibatalkan`.

**Validasi:**

- Kode ada di `saham`.
- Lot > 0; harga > 0; fee 0–5%.
- Tanggal valid; tidak masa depan.
- Tipe beli/jual.
- Duplikat: `external_id`/`client_request_id`; atau exact match → warning.
- Jual melebihi lot → error hard.
- Urutan baris: jika ada jual sebelum beli di file, validasi terhadap posisi setelah semua beli? **Aturan:** urutkan baris `(tanggal, baris)`; validasi replay; jika jual mendahului beli pada tanggal yang sama, urutkan beli dulu. Jika tetap oversell, error.

### 10.4 Keamanan CSV

- Cegah **CSV injection** saat export: prefix `'` untuk sel yang diawali `=`, `+`, `-`, `@`.
- Jangan mengeksekusi formula.
- Batasi ukuran file 5MB.
- Sanitasi nama file.
- Jangan menyimpan file asli lebih dari 24 jam.
- Jangan mengimpor file dari sumber tidak dikenal.

### 10.5 Batalkan Batch

- Hapus transaksi dengan `import_batch_id`.
- Replay user.
- Tandai `import_batches.status='dibatalkan'`.
- Jika ada transaksi lain yang bergantung (mis. jual setelah import), replay bisa gagal; tampilkan pesan dan minta hapus manual berurutan.

---

## 11. Testing & QA

### 11.1 Piramida Test

| Layer | Tool | Fokus |
|---|---|---|
| SQL unit/integration | pgTAP atau `test_hasil` + transaksi rollback | FIFO, transfer, split, cash, snapshot, RLS |
| Frontend unit | Vitest | format, kalkulator R/R, validasi form |
| Component | React Testing Library | form, badge, empty state |
| E2E | Playwright | onboarding → transaksi → transfer → dashboard → laporan |
| Security | RLS matrix, anon test | isolasi data |
| Performance | Lighthouse | mobile >90 |
| Accessibility | axe | WCAG AA |

### 11.2 Matriks Test (Dikoreksi)

> Angka skenario ditulis dalam lot agar mudah dibaca; di database dikalikan 100 (lembar).
> Jalankan di local, dalam transaksi yang di-rollback. Setiap test menulis ke `test_hasil`.

| # | Skenario | Setup | Ekspektasi |
|---|---|---|---|
| T1 | FIFO dasar | Beli 5 lot @8.000 fee 0,15%; beli 5 @8.500 fee 0,15%; jual 3 @9.000 fee 0,25% | Lot 7; realized **239.575,00**; total modal **5.808.700**; avg **8.298,14** |
| T2 | Oversell | Jual 999 lot dari posisi 7 | RPC `valid=false`; tidak ada insert; trigger menolak jika bypass |
| T3 | Edit beli | Ubah harga beli pertama 8.000 → 8.200 | Realized **199.515,00**; total modal **5.868.790**; avg **8.383,99** |
| T4 | Hapus jual | Hapus transaksi jual T1 | Lot 10; realized **0**; total modal **8.262.375**; avg **8.262,3750** |
| T5 | Split 1:5 | Beli 2 lot TLKM @10.000 fee 0,15%; split 1:5; jual 10 @9.500 fee 0,25% | Lot 0; realized **7.473.250,00**; total modal sebelum/sesudah **2.003.000** |
| T6 | Dividen tunai | Pegang 10 lot; dividen 50/lembar; pajak 10% | Bruto 50.000; net **45.000**; kas +45.000; avg & realized tidak berubah |
| T7 | Dividen saham | 10 lot, modal 1.000.000 (1.000/lembar); bonus 1:10 | Lot 11; modal tetap **1.000.000**; avg **909,09**; lot bonus cost 0 |
| T8 | Snapshot idempotent | Jalankan `fn_snapshot_harian` 2× | Tidak ada duplikat; total sama; unique nulls not distinct bekerja |
| T9 | Backdated + seq | Beli 5 @100 (d-2), 5 @110 (d-1), jual 3 @120; insert 5 @90 (d-2) setelahnya | FIFO `(tanggal, seq)`: 3 dari @100 → realized **6.000,00**; sisa 2@100 + 5@90 + 5@110 |
| T10 | Skor disiplin | 4/5 jual sesuai rencana; 4/5 beralasan; 4/5 dicatat tepat waktu; 1/2 rencana dievaluasi | 32+24+16+5 = **77,00** (5/5 tepat waktu → **81,00**) |
| T11 | Transfer dasar | Beli 5 lot @1.000 di A; transfer 3 ke B | A 2 lot, B 3 lot; avg 1.000; total modal **500.000**; realized 0 |
| T12 | Reverse split | 10 lot @1.000; reverse 5:1 | 2 lot @5.000; total modal **1.000.000** |
| T13 | Concurrency | Dua jual 4 lot dari 5 lot bersamaan | Satu sukses, satu gagal; tidak pernah `lot < 0` |
| T14 | Cash ledger | Setoran 10.000.000; beli 5 @1.000 fee 0,15%; jual 2 @1.100 fee 0,25%; dividen net 10.000 | Kas **9.728.700**; modal **10.000.000** |
| T15 | TWR | V0=100jt; V1=110jt; setoran 100jt; V2=210jt | TWR **+10%**, bukan +5% |
| T16 | RLS/anon | `anon` select; user kedua select | 0 baris / ditolak; tidak ada kebocoran |
| T17 | Sample size | User dengan 3 transaksi | Label "Skor awal", confidence low; bukan 0 |
| T18 | Import idempotent | Import file sama 2× dengan key sama | Tidak menggandakan; duplikat dilaporkan |
| T19 | Split + backdated | Beli 10 @1.000; split 1:5; jual 10 @300; edit beli jadi 12 @1.200 | 60 lot @240; realized **60.000**; sisa 50 lot; modal **1.200.000** |
| T20 | Backup/restore | Export JSON → restore ke project baru | Jumlah transaksi, posisi, kas, realized sama |
| T21 | Transfer FIFO | A beli 5 @1.000; transfer 3 ke B; B beli 5 @1.200; jual 4 @1.500 | FIFO B: 3@1.000 + 1@1.200; realized **180.000**; sisa **4@1.200** |
| T22 | Snapshot hari libur | Tidak ada harga exact-date | Memakai harga terakhir; bukan avg cost |
| T23 | Harga manual | User insert ke `harga_harian` | Ditolak RLS; hanya `harga_manual` yang bisa ditulis |
| T24 | Replay invariants | Bandingkan lots vs posisi vs allocations | Selisih 0; tidak ada lot negatif |
| T25 | Split pecahan | 101 lembar; reverse 5:1 | 20 lembar masuk posisi; 0,2 lembar tercatat sebagai entitlement pecahan per broker; status menunggu harga cash compensation; tidak ada realized P/L fiktif |
| T26 | Transfer kurang | Transfer 10 lot dari 5 lot | Ditolak; tidak ada lot negatif |
| T27 | Hapus transfer | Hapus transfer setelah ada jual di tujuan | Replay gagal/rollback dengan pesan; data utuh |
| T28 | Rasio 3:1 | 300 lembar @100; reverse 3:1 | **100 lembar @300**; total modal 30.000 |
| T33 | HMETD tebus | Beli 2 lembar @1.000 dengan sumber_beli='hmetd', fee 0 | Lembar 2; harga_net 1.000; modal **2.000**; kas **-2.000** |
| T34 | Ownership broker | User B membuat transaksi dengan broker milik A | Ditolak oleh composite FK/RPC; tidak ada data tersimpan |
| T35 | Ownership transfer | Broker asal milik A, broker tujuan milik B | Ditolak; tidak ada lot/kas yang berubah |
| T36 | Fee beli vs jual | Fee broker beli 0,15%, jual 0,25%; transaksi masing-masing | Harga net dan kas memakai fee sesuai tipe; tidak memakai default tunggal |
| T37 | HMETD fee default | Beli HMETD 100 lembar @1.000 tanpa fee aktual | Fee 0; modal dan kas 100.000 |
| T38 | Konsistensi FIFO-kas | Harga 8.500; fee 0,15%; 137 lembar | Cash ledger memakai ound(harga_net 4 desimal x lembar, 2); sama dengan basis transaksi FIFO sesuai toleransi |
| T39 | Pecahan split multi-lot | Lot 3 dan 7 lembar; aksi rasio 5:1 | Alokasi deterministik; total lembar dan modal terjaga; tidak ada modal tanpa asal |
| T40 | Cash compensation | Aksi menghasilkan pecahan; harga kompensasi belum ada lalu diisi | Awalnya pending tanpa realized fiktif; setelah harga masuk, kas dan realized direkonsiliasi |
| T41 | Kalender BEI | Hari kerja yang merupakan libur bursa dan tanggal tanpa data kalender | Hari libur tidak dianggap hari bursa; fallback diberi flag dan tidak menjadi skor final |
| T42 | TWR data tidak lengkap | Snapshot sebelumnya hilang atau V awal nol | Tidak menghasilkan return palsu; coverage/warning/status dikembalikan |
| T43 | Rekonsiliasi end-to-end | Ada beli, jual, transfer, split, dividen, cash flow, snapshot | Semua check konsisten; setiap selisih muncul sebagai temuan yang dapat ditelusuri |
| T29 | Pecahan antar lot | Lot 3 lembar @100 + 7 lembar @100; reverse 5:1 | Diterima: total **2 lembar**, average cost gabungan **500**; cost basis lot turunan tetap terlacak (300 dan 700); total modal 1.000 |
| T30 | Harga sebelum split | Harga manual 10.000; split 1:5; belum ada harga baru | Harga efektif **2.000** |
| T31 | Skor tanpa rencana | Tidak ada jual berencana/rencana selesai; alasan 5/5; tepat waktu 5/5 | **100,00** |
| T32 | Akses view | `anon` select `v_cash_ledger` dan `v_posisi_total` | Ditolak |
| T33 | HMETD tebus | Beli 2 lembar @1.000 dengan `sumber_beli='hmetd'`, fee 0 | Lembar 2; harga_net 1.000; modal **2.000**; kas **-2.000** |

### 11.3 Perhitungan T1 (Detail)

```text
harga_net beli 1 = 8.000 × 1,0015 = 8.012,0000
harga_net beli 2 = 8.500 × 1,0015 = 8.512,7500
harga_net jual   = 9.000 × 0,9975 = 8.977,5000

Alokasi:
  2 lot × 100 = 200 lembar × (8.977,50 − 8.012,00) = 193.100,00
  1 lot × 100 = 100 lembar × (8.977,50 − 8.512,75) =  46.475,00
  total realized = 239.575,00

Sisa:
  3 lot × 100 × 8.012,00 = 2.403.600
  4 lot × 100 × 8.512,75 = 3.405.100
  total modal = 5.808.700
  avg = 5.808.700 / 700 = 8.298,142857 → 8.298,14
```

### 11.4 Perhitungan T4 (Koreksi)

```text
Hapus jual T1 → semua 10 lot kembali:
  5 lot × 100 × 8.012,00 = 4.006.000
  5 lot × 100 × 8.512,75 = 4.256.375
  total modal = 8.262.375
  avg = 8.262.375 / 1.000 = 8.262,3750
```

**Bukan 8.362.525.** Angka di v2 salah; personal edition memakai **8.262.375**.

### 11.5 Perhitungan T21 (Transfer FIFO)

```text
A: beli 5 lot @1.000 (tanpa fee)
Transfer 3 lot ke B → B punya 3 lot @1.000, tanggal beli asli
B: beli 5 lot @1.200
B: jual 4 lot @1.500 (tanpa fee)

FIFO B:
  3 lot @1.000 → (1.500 − 1.000) × 300 = 150.000
  1 lot @1.200 → (1.500 − 1.200) × 100 =  30.000
  realized = 180.000

Sisa B:
  0 lot @1.000
  4 lot @1.200
```

### 11.6 Invariants

Setelah setiap replay:

```text
sum(lembar_sisa) == posisi_saham.lot
sum(lembar_sisa × harga_net) == posisi_saham.total_modal_beli
sum(allocations.realized_pl) == posisi_saham.realized_pl
tidak ada lembar_sisa < 0
tidak ada lembar_sisa > lembar_awal
jumlah alokasi jual == jumlah transaksi jual (kecuali oversell ditolak)
total lot semua broker sebelum transfer == sesudah transfer
total modal semua broker sebelum split == sesudah split (selisih ≤ Rp 0,00005/lembar)
saldo kas == sum(v_cash_ledger)
modal_disetor == sum(setoran) - sum(penarikan)
```

### 11.7 RLS Test

1. `anon` select semua tabel user **dan view** → 0 baris/ditolak.
2. User kedua (jika signup aktif) select/insert/update/delete data Anda → 0 baris/ditolak.
3. Anda select data sendiri → ada.
4. `service_role` bypass (hanya Edge Function).
5. `harga_harian` insert oleh authenticated → ditolak.
6. `posisi_lots` insert oleh authenticated → ditolak (hanya replay).

Gunakan `set local role authenticated` + `set local request.jwt.claims` di test SQL.

### 11.8 CI

```text
lint → typecheck → unit → build → SQL test (local Supabase) → E2E (preview) → deploy
```

- Migrasi diuji di local Supabase dengan data sintetis.
- Jangan deploy jika test finansial/RLS gagal.
- Jalankan `supabase db lint` dan `supabase gen types`.
- Backup production sebelum migrasi.

### 11.9 Release Gate

- [ ] T1–T43 lulus (termasuk test tambahan §17.13).
- [ ] RLS/anon test lulus.
- [ ] Tidak ada error TypeScript.
- [ ] Lighthouse mobile >90.
- [ ] axe tidak ada critical.
- [ ] Backup restore diuji.
- [ ] Cron 3 hari berturut sukses.
- [ ] Export JSON & restore diuji.
- [ ] Transfer & split diuji dengan data nyata.
- [ ] Tidak ada service key di client.

---

## 12. Keamanan & Operasi Personal

### 12.1 RLS & Grant

- RLS semua tabel user.
- Policy `(select auth.uid())`.
- Index pada `user_id`.
- `security definer` + `set search_path = ''`.
- Revoke execute dari `public`/`anon`; grant ke `authenticated`.
- Service role hanya Edge Function.
- Jangan mematikan RLS di production.

### 12.2 Rate Limit

Tidak dibuat (di luar scope). Cukup rate limit bawaan Supabase Auth saat online.

### 12.3 Header & Browser

- CSP: `default-src 'self'`; izinkan Supabase/Vercel/Sentry.
- HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`.
- Jangan cache response API berisi data finansial di service worker.
- PWA cache hanya app shell + aset statis.
- Logout otomatis setelah idle (mis. 30 menit) di perangkat pribadi.

### 12.4 Audit & Logging

- `log_perubahan` mencatat insert/update/delete transaksi, arus dana, rencana, transfer, dividen, split.
- Jangan log nominal/email di Sentry; scrub `beforeSend`.
- Log akses export/backup.
- Retensi log 90 hari; snapshot 5 tahun atau sesuai kebutuhan.

### 12.5 Backup & Recovery

- Supabase PITR (Pro) atau `pg_dump` harian/mingguan.
- Uji restore minimal 1× sebelum data banyak.
- Dokumentasikan RPO/RTO:
  - RPO: 1 hari (backup harian) atau 1 minggu (manual).
  - RTO: 1–2 jam.
- Backup sebelum migrasi besar.
- Simpan salinan di dua tempat (cloud pribadi + lokal).

### 12.6 Keamanan Akun

- 2FA di Supabase, GitHub, Vercel, dan email utama.
- Password manager; jangan pakai password yang sama.
- Jangan login di perangkat umum.
- Logout semua perangkat jika HP/laptop hilang (Supabase dashboard).
- Jangan membagikan anon key + URL di publik.
- Jangan menyimpan kredensial broker.

### 12.7 Kepatuhan

- Ini aplikasi pribadi, bukan layanan publik.
- Tetap tampilkan catatan: "Alat pencatatan pribadi, bukan saran investasi."
- Tidak ada klaim pajak; dividen pajak default 10% adalah asumsi yang bisa diubah.
- Tidak ada data user lain; tidak ada PDP komersil.
- Jika suatu saat dibagikan ke orang lain, evaluasi ulang PDP/OJK sebelum rilis.

### 12.8 Insiden

1. Deteksi (Sentry/UptimeRobot/log).
2. Isolasi (revoke key, disable endpoint).
3. Assess dampak data.
4. Pulihkan dari backup.
5. Perbaiki + post-mortem.
6. Dokumentasi di runbook pribadi.

### 12.9 Biaya & Upgrade

| Item | Free | Kapan upgrade |
|---|---|---|
| Supabase | 500 MB, pause 1 minggu | Data >500 MB, butuh backup harian/PITR, tidak mau pause |
| Vercel | Hobby | Butuh domain/team/analytics |
| Sentry | Free | Butuh retensi error lebih lama |
| Domain | — | Jika ingin URL cantik |

**Rekomendasi:** free tier sampai rutin mencatat; lalu Supabase Pro $25/bln untuk backup dan ketenangan.

---

## 13. Roadmap Personal

### 13.1 Fase 1 — Inti (3–4 Minggu)

| Minggu | Fokus | Output |
|---|---|---|
| 1 | Fondasi | Repo, CI, Supabase local, schema core, auth satu akun |
| 2 | Jurnal inti | Transaksi, global replay FIFO, posisi, validasi |
| 3 | Multi-broker | Transfer, cash ledger, dashboard dasar, snapshot |
| 4 | Laporan & backup | Laporan realized, TWR, export JSON, test, deploy |

**Fase 1 wajib:** auth, broker, transaksi, FIFO, posisi, transfer, kas, dashboard, laporan, harga manual, snapshot, backup.

### 13.2 Fase 2 — Lengkap (4–6 Minggu)

| Minggu | Fokus | Output |
|---|---|---|
| 5 | Rencana & skor | Rencana, R/R, evaluasi, skor disiplin |
| 6 | Dividen & split | Dividen tunai/saham, split/reverse, preview |
| 7 | Impor | Wizard CSV/Excel, validasi, batch undo |
| 8 | Reminder & watchlist | In-app reminder, watchlist, pelajaran |
| 9 | Polish | Laporan per alasan, holding, R-multiple, aksesibilitas |
| 10 | Stabilisasi | Test lengkap, backup restore drill, dokumentasi |

### 13.3 Urutan Dependency

```text
Schema → Replay FIFO → Transfer → Split/Dividen
      → Cash/Snapshot → RPC → Frontend → Import → Test → Deploy
```

Jangan mengerjakan frontend sebelum FIFO/transfer/split lulus test SQL.

### 13.4 Jika Di Belakang Jadwal

Potong dengan urutan ini:

1. Impor → input manual.
2. Reminder/watchlist → tunda.
3. Laporan per alasan → laporan dasar.
4. Export CSV → JSON saja.
5. PWA offline → online saja.

**Jangan potong:** FIFO correctness, transfer, split correctness, RLS, backup, restore.

---

## 14. Prompt Pack Personal (Siap Pakai)

> **Cara pakai:** kirim **Prompt 0** sekali per sesi baru. Setelah itu satu prompt per pesan. Ganti bagian `[...]` sesuai kebutuhan. Jangan menggabungkan prompt.

### Prompt 0 — Konteks & Guardrails Personal

**Tujuan:** menyamakan konteks sebelum coding. AI harus mengonfirmasi guardrails dan tidak langsung menulis kode.

**Tempel:**

```text
Saya membangun "Jurnal Saham IDX — Personal Edition" untuk pemakaian saya sendiri.

PRODUK
- Jurnal trading saham Indonesia untuk SATU user (saya).
- Mencatat transaksi beli/jual di BEBERAPA broker/sekuritas.
- Menghitung FIFO, posisi per broker, transfer antar broker, split,
  dividen, P/L, kas, skor disiplin, dan rencana trading.
- Bisa diakses dari HP dan laptop via PWA + Supabase.
- Bukan SaaS, bukan multi-user, bukan komersil.
- Bukan aplikasi eksekusi trade; tidak menyimpan kredensial broker.
- Bukan rekomendasi investasi; tidak ada sinyal beli/jual.

STACK
- React 18 + TypeScript + Vite (PWA), React Router.
- Tailwind CSS + shadcn/ui, TanStack Query + Zustand, Recharts.
- Supabase: Auth, Postgres + RLS, Edge Functions, Cron.
- Vercel untuk frontend. UI Bahasa Indonesia, mobile-first.

KEPUTUSAN FINAL (JANGAN DITANYAKAN LAGI)
- Single user, satu akun.
- Akses HP + laptop.
- Fitur lengkap: rencana, skor, dividen, split, impor, watchlist, reminder.
- Transfer antar broker sejak awal.
- Global replay per user (semua broker dalam satu replay).
- Tanpa monetisasi, Pro, Midtrans, pricing, consent komersil.
- Vite, bukan Next.js.

GUARDRAILS WAJIB
1. Uang NUMERIC(20,4), bukan float. Nominal Rupiah NUMERIC(20,2).
2. Semua kalkulasi finansial di PostgreSQL (RPC/trigger), bukan frontend.
3. Simpan jumlah dalam lembar (1 lot = 100 lembar untuk input). harga/harga_net/avg_cost = per lembar.
4. FIFO deterministik: event (tanggal, prioritas, seq);
   lot (tanggal_beli, sumber_prioritas, sumber_seq).
5. Global replay per user; advisory lock; jangan replay per broker.
6. Transfer dua kaki; cost basis dan tanggal perolehan dipertahankan.
7. Split event replay; jangan mutasi transaksi historis.
8. sekuritas_id NOT NULL di transaksi/posisi/kas/dividen/transfer/snapshot.
9. RLS wajib meskipun satu user; policy auth.uid() = user_id.
10. Service role key hanya di Edge Function.
11. Timezone Asia/Jakarta; tanggal DATE; created_at TIMESTAMPTZ.
12. Idempoten untuk cron/import; backup sebelum migrasi.

SPESIFIKASI
- Acuan ada di docs/SPEC.md. Jika bagian § yang dirujuk tidak terlampir,
  minta dulu; jangan menebak isinya.

TUGAS AWAL
Konfirmasi 12 guardrails + keputusan final di atas dalam bahasa Indonesia,
lalu sebutkan 3 risiko teknis terbesar dalam implementasi personal ini.
Jangan menulis kode dulu.
```

**Output yang diharapkan:** konfirmasi + 3 risiko, tanpa kode dan tanpa menanyakan ulang scope.

---

### Prompt 1 — Skema Core

**Tujuan:** membuat migration inti yang benar dan bisa dijalankan.

**Tempel:**

```text
Buat file supabase/migrations/001_schema_core.sql untuk Jurnal Saham IDX Personal.
Gunakan spesifikasi kanonik §4.3. Jangan mengubah nama/tipe kolom.

Tabel:
profiles, saham, sekuritas, import_batches, arus_dana,
rencana_trading, transaksi, posisi_lots, jual_lot_allocations, posisi_saham.

Wajib:
- gen_random_uuid(), bukan uuid-ossp.
- seq bigint generated always as identity unique di transaksi.
- posisi_lots punya sumber_seq dan sumber_prioritas untuk FIFO.
- sekuritas_id NOT NULL di transaksi, posisi_lots, posisi_saham, arus_dana.
- posisi_saham PK (user_id, sekuritas_id, kode_saham), semua NOT NULL.
- posisi_lots unique(transaksi_beli_id), check lembar_sisa 0..lembar_awal.
- jual_lot_allocations unique(trx_jual_id, lot_id).
- check fee 0..0.05, lembar > 0, harga > 0, kode_saham ^[A-Z]{4}$.
- trigger updated_at untuk profiles, rencana_trading, transaksi.
- komentar kolom untuk unit (per lembar, Rupiah, lembar).

Jangan buat RPC, trigger replay, atau tabel pendukung dulu.
Tampilkan SQL lengkap. Setelah SQL, tulis daftar constraint yang bisa gagal
dan cara memverifikasinya.
```

**Acceptance:** `supabase db reset` sukses; tidak ada PK nullable; semua FK valid; `supabase db lint` bersih.

---

### Prompt 2 — Skema Pendukung & RLS

**Tempel:**

```text
Buat supabase/migrations/002_schema_support.sql dan 009_rls_single_user.sql
untuk Jurnal Saham IDX Personal. Gunakan §4.4, §4.7, §4.8, §4.9.

Tabel:
dividen, aksi_korporasi, transfer_saham, transfer_lot_allocations,
watchlist, snapshot_portofolio, harga_harian, harga_manual,
benchmark_ihsg, hari_bursa, notifikasi, reminder_dismissed,
log_perubahan, sync_log.

Wajib:
- snapshot unique (user_id, sekuritas_id, tanggal) NULLS NOT DISTINCT.
- total generated always as (nilai_porto + nilai_kas) stored.
- notifikasi unique(user_id, dedupe_key), referensi_kode text.
- reminder_dismissed unique nulls not distinct.
- transfer_lot_allocations unique(transfer_id, lot_asal_id).
- RLS enable semua tabel user; policy select/insert/update/delete
  memakai (select auth.uid()) = user_id, kecuali:
  - posisi_lots, jual_lot_allocations, transfer_lot_allocations,
    posisi_saham, snapshot_portofolio, log_perubahan: select only.
  - saham, harga_harian, benchmark_ihsg, hari_bursa: read authenticated.
  - sync_log: tanpa policy (service only).
- trigger handle_new_user, update_modal_disetor, log_perubahan.
- guard delete sekuritas yang masih punya data.
- index §4.9.
- seed 10 saham + hari_bursa Senin-Jumat 2026 (placeholder).

Tampilkan SQL lengkap. Jangan membuat RPC dulu.
```

**Acceptance:** RLS matrix lulus; `anon` tidak bisa baca; user kedua tidak bisa baca; guard delete broker bekerja.

---

### Prompt 3 — FIFO Global Replay + Transfer

**Tujuan:** mesin replay deterministik, termasuk transfer dua kaki.

**Tempel:**

```text
Buat supabase/migrations/003_replay_engine.sql untuk Jurnal Saham IDX Personal.
Implementasikan §5.3–§5.6.

Fungsi:
1. fn_recompute_user(p_user uuid) — global replay:
   - advisory lock hashtextextended(p_user::text, 0)
   - hapus jual_lot_allocations, transfer_lot_allocations,
     posisi_lots, posisi_saham untuk user
   - bangun event dari transaksi, dividen saham, transfer, split
   - urut (tanggal, prioritas, seq): split 0, beli 1, dividen 2,
     transfer 3, jual 4
   - proses lot di temp table dengan id uuid yang dibuat di awal
   - beli: lot baru; dividen saham: cost 0; transfer: FIFO asal,
     lot tujuan mempertahankan tanggal_beli/sumber_seq/harga_net;
     jual: FIFO broker yang sama
   - oversell / transfer kurang -> raise exception bahasa Indonesia
   - insert lots, allocations, posisi_saham
   - posisi_saham flat tetap ada dengan realized kumulatif
2. fn_recompute_statement() — statement-level trigger dengan transition
   tables; panggil fn_recompute_user sekali per distinct user_id. Buat trigger
   terpisah untuk insert, update, delete (transition table tidak bisa
   digabung untuk beberapa event). Lewati jika app.restore = 'on'.
3. trigger di transaksi, dividen, transfer_saham, aksi_korporasi.

Aturan:
- harga_net beli = round(harga*(1+fee_pct),4)
- harga_jual_net = round(harga*(1-fee_pct),4)
- realized = round((harga_jual_net - harga_beli_net)*lembar,2)
- jangan pakai created_at sebagai tie-breaker; pakai seq.
- jangan hapus lot dengan lembar_sisa = 0.

Setelah SQL, buat test SQL T1, T2, T3, T4, T9, T11, T21, T26.
Tampilkan hasil yang diharapkan.
```

**Acceptance:** T1–T4, T9, T11, T21, T26 lulus; transfer tidak mengubah total modal; tidak ada lot negatif.

---

### Prompt 4 — Split & Dividen

**Tempel:**

```text
Buat supabase/migrations/004_split_dividen.sql untuk Jurnal Saham IDX Personal.
Implementasikan §5.7–§5.8.

1. Perluas fn_recompute_user:
   - event split/reverse split dari aksi_korporasi, prioritas 0.
   - rasio disimpan sebagai rasio_lama dan rasio_baru (integer).
   - gunakan algoritme largest remainder dan jejak cost basis per lot sesuai §17.4.
   - pecahan dipisahkan sebagai entitlement/cash compensation; jangan menolak atau memindahkan modal secara diam-diam.
   - jika aturan aksi tidak diketahui, statuskan perlu_konfirmasi.
   - total cost basis lot + pecahan harus sama dengan total sebelum aksi dalam toleransi pembulatan.
2. Dividen tunai:
   - total_bruto, total_bersih, pajak.
   - tidak mengubah lot/avg cost.
3. Dividen saham:
   - lot baru sumber='dividen_saham', harga_net=0,
     tanggal_beli=tanggal_bayar, sumber_prioritas=2.
   - total modal tidak berubah.
4. RPC rpc_validasi_split(p_kode, p_jenis, p_rasio_lama, p_rasio_baru, p_tanggal)
   returns jsonb: lot/harga/modal sebelum-sesudah, valid, peringatan.
5. Test T5, T7, T12, T19, T25, T28, T29.

Jangan memutasi transaksi historis. Jangan memakai harga_net=avg_cost
untuk dividen saham. Jangan memakai modal_gantung tanpa provenance; ikuti §17.4.
```

**Acceptance:** T5, T7, T12, T19, T25, T28, T29, T39, T40 lulus; split tidak mengubah realized historis; pecahan selalu terlacak dan cash compensation tidak menghasilkan realized fiktif.

---

### Prompt 5 — Cash Ledger, Snapshot, Cron

**Tempel:**

```text
Buat supabase/migrations/005_cash_snapshot.sql untuk Jurnal Saham IDX Personal.
Implementasikan §5.9–§5.10 dan §9.

1. View v_cash_ledger:
   union arus_dana (sign by arah), beli (-), jual (+),
   dividen tunai (+), biaya transfer (-).
   Jangan double count dividen di arus_dana.
2. fn_update_modal_disetor:
   modal_disetor_cache = sum(setoran) - sum(penarikan) ONLY.
   bunga/biaya/koreksi tidak mengubah modal.
3. fn_snapshot_harian(p_tanggal date default today WIB), memakai
   fn_replay_ke_temp untuk posisi per tanggal; plus
   rpc_bangun_ulang_snapshot() sesuai §9.2:
   - per broker: nilai_porto = sum(lembar_sisa*harga_efektif),
     nilai_kas = sum(v_cash_ledger <= tanggal),
     sumber_harga eod/manual/fallback.
   - baris total (sekuritas_id NULL).
   - on conflict update; idempotent.
   - harga fallback: last known <= tanggal; baru avg_cost.
4. rpc_rekonsiliasi(): cek posisi_saham vs lots/allocations,
   modal cache vs arus_dana, snapshot duplikat.
5. pg_cron: fetch harga 17:45, snapshot 18:15,
   skip weekend & hari_bursa false.
6. sync_log untuk setiap job.

Test T6, T8, T14, T22, T30.
Jelaskan cara membuktikan snapshot tidak dobel saat dijalankan 2x.
```

**Acceptance:** snapshot hari libur tidak jatuh ke cost; total row unik; kas T14 = 9.728.700; modal = 10.000.000.

---

### Prompt 6 — RPC Dashboard, Portofolio & TWR

**Tempel:**

```text
Buat supabase/migrations/006_rpc_dashboard.sql untuk Jurnal Saham IDX Personal.
Gunakan §6 dan §5.10.

1. rpc_ringkasan_dashboard(p_sekuritas_id uuid default null) returns jsonb:
   nilai_porto, nilai_kas, total_aset, modal_disetor, total_pl,
   unrealized_pl, realized_pl_bulan_ini, dividen_ytd,
   perubahan_hari_ini, perubahan_hari_ini_pct,
   skor_disiplin, skor_level, skor_sample_size,
   harga_terakhir_tanggal, sumber_harga, warning, per_broker.

2. rpc_portofolio_detail(p_sekuritas_id default null) returns jsonb:
   array per saham: kode, sektor, broker, lembar, avg_cost,
   harga_terakhir, nilai_pasar, unrealized_pl, unrealized_pl_pct,
   realized_pl, bobot_pct, tanggal_harga, target, stop.

3. rpc_grafik_pertumbuhan(p_mulai, p_sampai default today,
   p_sekuritas_id default null) returns table:
   tanggal, nilai, return_pct, twr_pct, ihsg_return_pct.
   - TWR dari snapshot + arus kas eksternal (setoran-penarikan).
   - IHSG full outer join, forward fill.
   - baseline 0 -> null.

4. rpc_performance_twr(...) returns jsonb ringkasan.

Aturan:
- harga efektif via fn_harga_efektif; jangan exact-date.
- kas via v_cash_ledger.
- realized via jual_lot_allocations.
- jangan hitung di frontend.
- filter RLS otomatis; jangan menerima user_id dari client.

Test shape JSON dan T15 (TWR 10%, bukan 5%).
```

**Acceptance:** dashboard 1 call; angka konsisten; TWR benar; tidak ada query exact-date.

---

### Prompt 7 — RPC Rencana, Skor & Laporan

**Tempel:**

```text
Buat supabase/migrations/007_rpc_disiplin.sql untuk Jurnal Saham IDX Personal.
Gunakan §5.11–§5.13 dan §6.

1. rpc_skor_disiplin(p_mulai default awal bulan, p_sampai default today)
   returns jsonb: skor, level, sample_size, confidence,
   komponen (bobot/nilai/poin), saran.
   - 40% kepatuhan rencana; 30% alasan; 20% ketepatan mencatat;
     10% evaluasi.
   - komponen tanpa data tidak dihitung; bobot dinormalisasi.
   - total transaksi <5 -> "Skor awal", confidence low.

2. rpc_evaluasi_rencana(p_rencana_id, p_status, p_evaluasi,
   p_aturan jsonb default null)
   - validasi transisi status; isi evaluasi_akhir;
     jika "jangan ulangi" simpan aturan.
   - update lembar_terealisasi dari transaksi terkait.

3. rpc_realized_pl_periode(p_mulai, p_sampai, p_sekuritas_id default null)
   returns table: kode_saham, jumlah_trade, total_lembar, total_realized,
   win_count, loss_count, win_rate, avg_holding_days.
   - dari jual_lot_allocations, bukan posisi_saham.

4. rpc_win_rate_per_alasan(p_mulai default 30 hari, p_sampai default today)
   returns table: alasan, jumlah_trade, total_realized, win_rate,
   avg_return_pct.

5. rpc_export_json() returns jsonb: semua data user (backup).

Test T10, T17, dan T31. Tunjukkan perhitungan 77.00.
```

**Acceptance:** T10 = 77.00 (atau 81.00); T31 lulus; user baru tidak diberi 0; laporan memakai alokasi.

---

### Prompt 8 — Validasi, Pelajaran & Reminder

**Tempel:**

```text
Buat supabase/migrations/008_rpc_validasi.sql untuk Jurnal Saham IDX Personal.
Gunakan §5.12 dan §9.4.

1. rpc_validasi_transaksi(p_tanggal, p_kode, p_tipe, p_lembar, p_harga,
   p_sekuritas_id) returns jsonb:
   valid, lembar_tersedia, peringatan[], rencana_aktif,
   pelajaran_lama, duplikat.
   - hard: lot/harga/tanggal/fee/oversell.
   - soft: di luar rencana, beli tanpa rencana, duplikat.
   - pesan Indonesia, bukan raw error.

2. rpc_validasi_transfer(p_tanggal, p_kode, p_asal, p_tujuan, p_lembar)
   returns jsonb: valid, lembar_tersedia, rincian_fifo, peringatan.

3. rpc_pelajaran_saat_jual(p_kode, p_sekuritas_id) returns jsonb:
   catatan/aturan lama yang relevan, maks 3, terbaru.

4. rpc_reminder_cerdas() returns jsonb:
   7 trigger §9.4, maks 3/hari, dedupe per user, dismiss-aware.

5. Tabel notifikasi & reminder_dismissed sudah ada; jangan buat ulang.

Aturan:
- jangan blokir karena soft warning.
- jangan memakai keyword matching untuk aturan; gunakan is_aturan + catatan
  untuk MVP, user_rules untuk nanti.
- semua pesan berbasis data user; tidak ada rekomendasi pasar.

Test T2, T16, T21, T26.
```

**Acceptance:** oversell valid=false tanpa crash; transfer kurang ditolak; soft warning tidak memblokir; tidak ada kebocoran.

### Prompt 9 — Frontend Foundation

**Tempel:**

```text
Buat fondasi frontend Jurnal Saham IDX Personal dengan React 18 + TS + Vite.
Gunakan §2.8, §7.1, §7.2, §7.15, §7.16.

Deliverables:
1. src/app/router.tsx — route auth, onboarding, app shell, 404;
   halaman: dashboard, transaksi, portofolio, transfer, rencana,
   laporan, dana, dividen, aksi-korporasi, impor, pengaturan.
2. src/app/providers.tsx — QueryClient, theme, auth provider, error boundary.
3. src/app/AppShell.tsx — bottom tab mobile + sidebar desktop;
   center + button; menu Transfer/Dividen/Split/Impor/Pengaturan.
4. src/lib/supabase.ts — client anon key; jangan service key.
5. src/lib/format.ts — formatRupiah, formatTanggal, formatPersen,
   warnaPL, formatLot; edge case 0/negatif/desimal.
6. src/lib/queryClient.ts — staleTime, retry, invalidation helper.
7. src/components/feedback — Skeleton, EmptyState, ErrorState, OfflineBanner.
8. Design token Tailwind (warna, radius, spacing, dark mode).
9. PWA manifest + service worker: cache shell saja, jangan cache API finansial.
10. Halaman placeholder untuk semua route.

Aturan:
- mobile-first; tap target >=44px.
- jangan hardcode warna; gunakan token.
- jangan menampilkan raw error Supabase.
- belum ada logika finansial di frontend.
- tidak ada halaman pricing/Pro/legal komersil.

Tampilkan kode lengkap per file. Setelah itu, jelaskan cara menjalankan.
```

**Acceptance:** `npm run dev` jalan; navigasi mobile/desktop; dark mode; tidak ada service key; Lighthouse skeleton >90.

---

### Prompt 10 — Halaman Inti

**Tempel:**

```text
Buat halaman inti Jurnal Saham IDX Personal sesuai §7.4–§7.9.
Gunakan RPC dari Prompt 6 dan 8.

1. DashboardPage:
   - header total aset, P/L hari ini (Rp & %), modal disetor.
   - filter broker Total/per broker.
   - grafik TWR vs IHSG (Recharts), toggle 1B/3B/6B/1T/Semua.
   - 4 kartu: unrealized, realized bulan ini, dividen YTD, skor ring.
   - 2 kartu posisi teratas/terbawah.
   - reminder list (maks 3, dismiss).
   - warning harga fallback.

2. TransaksiPage:
   - list dengan filter kode/tipe/broker/tanggal, cursor pagination.
   - badge sesuai rencana / di luar rencana / tanpa rencana.
   - detail transaksi: fee, net, alasan, catatan, edit/hapus.

3. TransaksiForm (bottom sheet mobile, dialog desktop):
   - field §7.4; prefill harga terakhir; fee default broker.
   - hitung total live; validasi via rpc_validasi_transaksi.
   - soft warning dengan konfirmasi; hard warning blokir.
   - client_request_id untuk cegah double submit.
   - optimistic update + rollback.

4. PortofolioPage:
   - tabel/kartu posisi; filter broker; tab Total + per broker.
   - pie saham/sektor; detail saham dengan marker transaksi.
   - target/stop dari rencana aktif.
   - tombol cepat Transfer/Split/Jual.

5. TransferPage:
   - form §7.5; preview FIFO; validasi via rpc_validasi_transfer.
   - tampilkan posisi asal/tujuan sebelum-sesudah.
   - konfirmasi ganda; setelah simpan invalidate dashboard/portofolio.

Aturan:
- semua angka dari RPC, bukan hitung di TS.
- loading skeleton, empty state, error state.
- aksesibilitas: label, fokus, bukan warna saja.
- form transaksi <=30 detik.

Tampilkan kode lengkap. Jangan stub.
```

**Acceptance:** catat transaksi <30 detik; transfer mempertahankan total modal; tidak ada perhitungan FIFO di frontend.

---

### Prompt 11 — Rencana, Laporan, Dana, Pengaturan

**Tempel:**

```text
Buat halaman Rencana, Laporan, Dana, Dividen, Aksi Korporasi, dan
Pengaturan sesuai §7.10–§7.13.

1. RencanaPage:
   - kartu rencana aktif; form entry/target/stop/alasan/lot/risiko%.
   - kalkulator R/R real-time; warning jika R/R <1.5.
   - saran lot maks = floor((modal*risiko%)/((entry-stop)*100)).
   - tombol "Catat transaksi dari rencana".
   - evaluasi 3 pertanyaan saat status terminal.

2. LaporanPage:
   - filter periode + broker; tab realized, per alasan, skor, dividen,
     riwayat transfer.
   - bar chart, tabel win rate, holding period, R-multiple.
   - tooltip definisi; export CSV (Fase 2).

3. DanaPage:
   - form setoran/penarikan/biaya/bunga/koreksi.
   - list saldo berjalan; kartu kas per broker.
   - penjelasan modal vs kas.

4. DividenPage:
   - form tunai/saham; preview bruto/net/avg cost.
   - daftar dividen + yield on cost.

5. AksiKorporasiPage:
   - form split/reverse; preview lot/harga/modal.
   - tampilkan entitlement pecahan, status cash compensation, dan konfirmasi sesuai §17.4; konfirmasi ganda untuk aksi yang berdampak pada posisi.

6. PengaturanPage:
   - profil, sekuritas CRUD (blokir hapus jika ada data), fee, tema.
   - backup JSON/CSV; panduan restore; reset data.
   - keamanan: logout semua perangkat.
   - tidak ada menu Pro/payment/pricing.

Aturan:
- jangan menghitung realized/skor di frontend.
- angka negatif/0 harus aman.
- konfirmasi reset dengan ketik "HAPUS SEMUA".
- jangan tampilkan data user lain.

Tampilkan kode lengkap per file.
```

**Acceptance:** R/R guard stop=entry; laporan konsisten dengan RPC; split pecahan tercatat dan direkonsiliasi sesuai §17.4; backup JSON bisa diunduh.

---

### Prompt 12 — Auth, Onboarding & Backup

**Tempel:**

```text
Buat modul auth, onboarding, dan backup Jurnal Saham IDX Personal sesuai §8.

1. AuthPage:
   - login email/password + magic link.
   - tidak ada register publik; pesan "Akun pribadi".
   - error Bahasa Indonesia; jangan raw Supabase.
   - redirect onboarding jika profil belum lengkap, dashboard jika sudah.

2. OnboardingPage 3 langkah:
   - nama panggilan.
   - sekuritas populer/manual + fee.
   - modal awal -> arus_dana setoran (boleh skip).
   - prompt import.
   - progress indicator; simpan di akhir; resume.

3. RequireAuth route guard.
4. Nonaktifkan signup publik: dokumentasikan langkah di Supabase Dashboard.
5. Backup:
   - tombol "Unduh JSON" memanggil rpc_export_json / Edge Function.
   - tombol "Unduh CSV" per tabel.
   - halaman panduan restore.
   - tampilkan tanggal backup terakhir.
6. fn_restore_json + scripts/restore.mjs sesuai §8.6, dan test T20.
   Tidak ada consent PDP, pricing, atau disclaimer wajib komersil.
7. Profile trigger sudah ada; jangan buat profile dari client.

Aturan:
- jangan log email/token.
- jangan simpan service key di client.
- backup tidak boleh memuat password hash/token.
```

**Acceptance:** login satu akun; onboarding 3 langkah; export JSON lengkap; restore terdokumentasi.

---

### Prompt 13 — Impor Broker

**Tempel:**

```text
Buat fitur impor Jurnal Saham IDX Personal sesuai §10.

1. ImportPage wizard:
   - upload CSV/Excel (SheetJS), max 5MB.
   - pilih preset/manual mapping.
   - preview 10 baris + auto-detect kolom.
   - mapping ke tanggal/kode/tipe/lot/harga/fee/catatan.
   - validasi semua baris; ringkasan valid/error/duplikat.
   - tombol import aktif jika tidak ada error hard.
2. rpc_impor_transaksi(p_baris jsonb, p_sumber text,
   p_idempotency_key text):
   - validasi semua dulu; error hard -> tidak insert.
   - urutkan (tanggal, baris); insert satu transaksi.
   - max 500 baris; import_batches + import_batch_id.
   - duplicate check via external_id/client_request_id;
     exact match -> warning.
   - return batch_id, sukses, gagal, dilewati, errors.
3. Batalkan batch:
   - hapus transaksi dengan import_batch_id; replay; status dibatalkan.
4. Template CSV + 3 baris contoh.
5. Keamanan CSV: sanitasi formula injection saat export.

Aturan:
- jangan insert per baris di luar transaction.
- jangan memblokir transaksi sah hanya karena exact match.
- jangan menyimpan file asli >24 jam.
- dividen/transfer/split tidak diimpor lewat CSV (pakai UI).
```

**Acceptance:** import dua kali dengan key sama tidak menggandakan; error hard tidak partial; batch bisa dibatalkan.

---

### Prompt 14 — Testing & QA

**Tempel:**

```text
Buat test suite Jurnal Saham IDX Personal sesuai §11.

1. SQL test supabase/tests/001_fifo.sql:
   - T1-T4, T5, T6, T7, T8, T9, T10, T13, T14, T15, T22.
   - helper tc_report(no, nama, ok, detail).
   - jalankan dalam transaksi rollback; jangan production.
   - expected numbers persis §11.
2. SQL test 002_transfer.sql:
   - T11, T21, T26, T27.
3. SQL test 003_split.sql:
   - T12, T19, T25.
4. RLS test 004_rls.sql:
   - anon select semua tabel user -> 0/ditolak.
   - user kedua (jika signup aktif) -> 0/ditolak.
   - authenticated insert ke harga_harian/posisi_lots -> ditolak.
5. Frontend Vitest:
   - formatRupiah/Tanggal/Persen edge case.
   - R/R calculator (stop=harga, target<entry).
   - validasi form (lot 0, harga negatif, tanpa alasan).
6. Playwright E2E:
   - login -> onboarding -> transaksi -> transfer -> dashboard -> laporan.
   - logout/login; route guard.
7. CI:
   - lint, typecheck, unit, build, SQL test local, E2E preview.
   - gagal jika test finansial/RLS gagal.

Jangan mengubah expected number agar test lulus. Jika implementasi berbeda,
jelaskan mengapa dan tunjukkan perhitungan.
```

**Acceptance:** semua test lulus; tidak ada test di-skip; CI merah jika RLS bocor.

---

### Prompt 15 — Deploy & Operasi Personal (Tahap 2, saat mau online)

**Tempel:**

```text
Bantu deploy Jurnal Saham IDX Personal ke production sesuai §2.9, §8, §12.

1. Supabase:
   - satu project production + local dev.
   - migration 001-010 berurutan; backup sebelum migrasi.
   - secrets Edge Functions; SMTP custom.
   - backup harian/mingguan; uji restore.
   - nonaktifkan signup publik setelah akun dibuat.
2. Vercel:
   - env VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY (jangan service key).
   - custom domain, SSL, PWA manifest.
   - preview deployment untuk PR.
3. Pre-launch checklist:
   - T1-T27 lulus; RLS/anon lulus.
   - cron 3 hari berturut; snapshot konsisten.
   - Lighthouse mobile >90; axe critical 0.
   - export JSON & restore teruji.
   - Sentry + UptimeRobot + sync_log alert.
4. Operasi pribadi:
   - jadwal backup mingguan (kalender).
   - cek `rpc_rekonsiliasi` bulanan.
   - update dependency bulanan.
   - runbook insiden + rollback.
5. Rollback:
   - migration reversible/documented; restore backup; feature flag.
   - runbook langkah demi langkah.

Berikan langkah konkret per perintah, bukan teori.
```

**Acceptance:** production jalan; backup restore berhasil; tidak ada service key di client; checklist tercentang dengan bukti.

---

## 15. Saran & Rekomendasi Personal

### 15.1 Lakukan Sebelum Coding (P0)

1. **Buat akun Supabase dan satu user.** Nonaktifkan signup publik.
2. **Tentukan broker yang dipakai** dan fee default masing-masing.
3. **Kumpulkan data historis** (Excel/broker) untuk uji impor dan replay.
4. **Tetapkan kebijakan harga:** manual dulu; EOD opsional.
5. **Tulis test T1–T4 lebih dulu.** Jangan coding UI sebelum FIFO lulus.
6. **Tentukan format tanggal/pembulatan** dan dokumentasikan.
7. **Siapkan backup mingguan** sebelum data masuk.
8. **Uji transfer dengan data sintetis** sebelum data nyata.
9. **Uji split dengan data sintetis** sebelum data nyata.
10. **Jangan menambah fitur komersil** yang tidak Anda pakai.

### 15.2 Urutan Pengerjaan yang Aman

```text
1. Schema core + RLS
2. FIFO replay + test T1-T4
3. Transfer + test T11/T21/T26/T27
4. Split/dividen + test T5/T7/T12/T19/T25
5. Cash/snapshot + test T6/T8/T14/T22
6. RPC dashboard/laporan + test T10/T15
7. Frontend foundation
8. Halaman inti + transfer
9. Rencana/skor/laporan
10. Impor
11. Test lengkap + backup restore
12. Deploy
```

### 15.3 Jangan Dilakukan

- Jangan mencampur Next.js dan Vite.
- Jangan membuat multi-user/team.
- Jangan menambah subscription/Pro/payment.
- Jangan memakai `posisi_target` dan `rencana_trading` sekaligus.
- Jangan menyimpan lot dividen di `avg_cost`.
- Jangan meng-update transaksi historis untuk split.
- Jangan menulis harga manual ke `harga_harian`.
- Jangan memakai `created_at` sebagai tie-breaker FIFO.
- Jangan memakai `hari_bertransaksi` sebagai denominator konsistensi.
- Jangan memakai replay per broker (transfer butuh global).
- Jangan menghapus lot `lembar_sisa=0` yang masih direferensikan alokasi.
- Jangan menganggap backup ada tanpa pernah restore.
- Jangan menunda RLS sampai "nanti".
- Jangan menulis test yang di-skip agar CI hijau.

### 15.4 Keputusan yang Sudah Final

| # | Keputusan | Status |
|---|---|---|
| P-1 | Single user | ✅ |
| P-2 | Lokal dulu, HP + laptop setelah online | ✅ |
| P-3 | Fitur lengkap | ✅ |
| P-4 | Transfer sejak awal | ✅ |
| P-5 | Global replay per user | ✅ |
| P-6 | Split event replay | ✅ |
| P-7 | Tanpa monetisasi/PDP komersil | ✅ |
| P-8 | Satu environment + backup | ✅ |
| P-9 | Vite | ✅ |

Tidak ada pertanyaan terbuka. Prompt pack siap dipakai.

---

## 16. Lampiran

### 16.1 Checklist Go-Live Personal

- [ ] T1–T43 lulus (termasuk test tambahan §17.13).
- [ ] RLS/anon test lulus.
- [ ] Tidak ada service key di client.
- [ ] Backup JSON/CSV berfungsi.
- [ ] Restore diuji di project bersih.
- [ ] Cron snapshot 3 hari berturut.
- [ ] Harga fallback tidak membuat portofolio jatuh ke cost.
- [ ] Transfer mempertahankan total modal.
- [ ] Split tidak mengubah realized historis.
- [ ] Pecahan split tercatat dengan provenance; cash compensation pending/final sesuai bukti dan aturan aksi.
- [ ] Login dari HP dan laptop.
- [ ] PWA install di HP.
- [ ] Lighthouse mobile >90; axe critical 0.
- [ ] Sentry + UptimeRobot aktif.
- [ ] Runbook backup/restore/rollback tertulis.
- [ ] Tidak ada halaman pricing/Pro.

### 16.2 Glossary

| Istilah | Arti |
|---|---|
| FIFO | First In First Out; lot tertua dijual lebih dulu |
| Lot | 100 lembar saham |
| Harga net | Harga per lembar setelah fee |
| Realized P/L | Laba/rugi dari transaksi jual |
| Unrealized P/L | Laba/rugi kertas dari posisi terbuka |
| TWR | Time-Weighted Return; return yang dinetralkan dari deposit/withdrawal |
| RLS | Row Level Security PostgreSQL |
| Global replay | Membangun ulang semua lot/alokasi user dari event |
| Transfer | Pindah saham antar broker tanpa jual |
| Reverse split | Penggabungan saham; N lembar menjadi 1 |
| R-multiple | Rasio profit terhadap risiko awal |
| Allocation ledger | Tabel jejak lot yang terjual/ditransfer |

### 16.3 ADR Log

| ADR | Keputusan | Alasan |
|---|---|---|
| ADR-P-001 | Supabase single-user | Sinkron HP–laptop, SQL untuk finansial |
| ADR-P-002 | Global replay per user | Transfer lintas broker, split lintas broker |
| ADR-P-003 | Transfer event dua kaki | Cost basis dan tanggal perolehan tetap |
| ADR-P-004 | Split event replay | Tidak merusak realized historis |
| ADR-P-005 | Tanpa staging | Satu user; cukup local + production |
| ADR-P-006 | Tanpa monetisasi | Pemakaian pribadi |
| ADR-P-007 | Manual-first price | Tetap berfungsi tanpa API |

### 16.4 Perbedaan Angka Penting vs v2

| Test | v2 | Personal v3 | Alasan |
|---|---|---|---|
| T1 | 239.585 | **239.575** | Aritmetika v2 salah |
| T4 | 8.362.525 | **8.262.375** | Total modal 10 lot dihitung ulang |
| Backdated (v2 T7 → v3 T9) | 7.000 | **6.000** | FIFO jual 3 lot dari 5 @100 |
| T10 | 59 | **77** | 32+24+16+5 |
| T11 | — | **500.000** | Transfer 5 lot @1.000, 3 pindah |
| T21 | — | **180.000** | FIFO transfer 3@1.000 + 1@1.200 |

### 16.5 Sumber

- Dokumen ini menggabungkan dan menyesuaikan 13 file di folder ini untuk pemakaian pribadi.
- `MASTER_PROMPT_JURNAL_SAHAM_IDX_v2.md` adalah versi komersil; arsipkan, jangan dipakai untuk personal.
- Semua angka test di §11 sudah dihitung ulang.
- Jika ada perbedaan antara file ini dan prompt lama, file ini yang menang.

---

**Penutup dokumen dasar v3.1.** Ketentuan penyempurnaan dan koreksi teknis versi 3.2 tercantum pada §17 setelah lampiran ini dan wajib dibaca sebelum implementasi.

---

## 17. Penyempurnaan Kanonik v3.2 (Wajib Diikuti)

Bagian ini merupakan **amendemen resmi** terhadap v3.1. Tujuannya memperbaiki ketidakkonsistenan teknis yang ditemukan saat audit spesifikasi. Bagian ini tidak membatalkan keputusan personal yang telah berstatus LOCKED. Seluruh isi v1–v16 tetap berlaku, kecuali pada butir yang secara eksplisit diperjelas atau digantikan oleh §17 ini.

### 17.1 Prinsip perubahan dan urutan prioritas

1. Semua keputusan pada tabel **Keputusan Personal — LOCKED** tetap final: single user, lokal dulu lalu online, fitur lengkap, transfer sejak awal, global replay per user, split event replay, tanpa monetisasi, satu environment produksi + backup, dan React + Vite.
2. Tidak ada perubahan ke Next.js, multi-user, SaaS, subscription, broker execution, atau realtime intraday sebagai kebutuhan inti.
3. Jika §17 bertentangan dengan teks v3.1, **§17 yang menang hanya untuk topik yang diubahnya**. Bagian lain tetap berlaku.
4. AI pengembang tidak boleh mengubah nama tabel/kolom, stack, fase, atau keputusan final secara diam-diam. Perubahan struktural baru memerlukan ADR tertulis, dampak migrasi, dan persetujuan pemilik.
5. SQL pada §17 adalah spesifikasi perubahan. AI tetap wajib memeriksa kompatibilitas versi PostgreSQL/Supabase lokal, urutan migration, dan constraint yang sudah ada sebelum menjalankan migration.

### 17.2 Integritas kepemilikan data lintas tabel — P0

**Masalah yang diperbaiki:** banyak tabel menyimpan `user_id` dan `sekuritas_id`, tetapi FK lama hanya menunjuk `sekuritas(id)`. FK tersebut membuktikan broker ada, tetapi tidak membuktikan broker itu milik `user_id` pada baris transaksi. RLS saja tidak cukup untuk menjamin konsistensi relasi yang dibuat oleh RPC, trigger, atau service role.

**Aturan kanonik:**

- Setiap relasi milik pengguna harus memvalidasi kepemilikan pada level database, bukan hanya frontend.
- Untuk relasi broker, gunakan composite FK `(user_id, sekuritas_id)` ke `sekuritas(user_id, id)`.
- Transfer memvalidasi kedua broker asal dan tujuan terhadap `user_id` yang sama.
- Referensi ke rencana, batch impor, dan transaksi lain yang dimiliki user juga harus menggunakan composite FK jika tabel referensi memiliki `user_id`.
- RPC mutasi wajib mengambil identitas dari `auth.uid()`; abaikan atau tolak `user_id` yang dikirim client.
- Trigger/replay yang memakai `SECURITY DEFINER` tetap memvalidasi bahwa semua referensi yang diproses adalah milik `p_user`.

**Migration konseptual wajib:** jalankan pemeriksaan data yatim/salah pemilik terlebih dahulu. Jangan langsung menambahkan constraint jika ada data lama yang tidak konsisten.

```sql
-- Tambahkan kandidat key unik yang diperlukan oleh composite FK.
alter table public.sekuritas
  add constraint uq_sekuritas_user_id_id unique (user_id, id);

-- Contoh pola. Terapkan ke seluruh tabel yang memiliki user_id + sekuritas_id.
alter table public.arus_dana
  drop constraint if exists arus_dana_sekuritas_id_fkey;
alter table public.arus_dana
  add constraint arus_dana_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.transaksi
  drop constraint if exists transaksi_sekuritas_id_fkey;
alter table public.transaksi
  add constraint transaksi_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.rencana_trading
  drop constraint if exists rencana_trading_sekuritas_id_fkey;
alter table public.rencana_trading
  add constraint rencana_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.dividen
  drop constraint if exists dividen_sekuritas_id_fkey;
alter table public.dividen
  add constraint dividen_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.transfer_saham
  drop constraint if exists transfer_saham_sekuritas_asal_fkey;
alter table public.transfer_saham
  drop constraint if exists transfer_saham_sekuritas_tujuan_fkey;
alter table public.transfer_saham
  add constraint transfer_asal_owner_fk
  foreign key (user_id, sekuritas_asal)
  references public.sekuritas(user_id, id) on delete restrict;
alter table public.transfer_saham
  add constraint transfer_tujuan_owner_fk
  foreign key (user_id, sekuritas_tujuan)
  references public.sekuritas(user_id, id) on delete restrict;

-- Tabel hasil replay/cache juga wajib memiliki composite FK broker.
-- Terapkan pola yang sama pada posisi_lots dan posisi_saham.
```

**Daftar pemeriksaan cakupan:** `arus_dana`, `rencana_trading`, `transaksi`, `dividen`, `posisi_lots`, `posisi_saham`, dan `snapshot_portofolio` harus memiliki relasi broker yang terikat ke user. `transfer_saham` harus mengikat kedua broker. `transfer_lot_allocations` harus memastikan transfer dan lot asal/tujuan berada di user yang sama; jangan mengandalkan UUID acak sebagai kontrol kepemilikan.

Untuk tabel yang mereferensikan tabel milik user, tambahkan candidate key `(user_id, id)` pada tabel induk dan composite FK yang sepadan. Minimal cakup `transaksi.rencana_id → rencana_trading`, `transaksi.import_batch_id → import_batches`, `jual_lot_allocations.trx_jual_id → transaksi`, `transfer_lot_allocations.transfer_id → transfer_saham`, serta lot asal/tujuan. Bila relasi lintas tabel membuat migration terlalu kompleks, implementasikan validasi ownership dalam satu RPC transaksional dan tambahkan test negatif khusus; dokumentasikan alasan dan residual risk. Jangan meninggalkan relasi tanpa pemeriksaan.

**Penting:** `ON DELETE CASCADE` untuk data finansial historis tidak boleh dipakai secara otomatis hanya demi memudahkan penghapusan broker. Gunakan `RESTRICT` untuk broker yang telah memiliki data. Penghapusan broker tetap melalui guard §4.8; penghapusan akun/user mengikuti prosedur ekspor dan konfirmasi eksplisit.

**Acceptance test:** buat user A dan B; buat broker milik A; coba insert transaksi dengan `user_id=B` dan `sekuritas_id` milik A melalui SQL langsung, RPC, dan jalur service yang relevan. Semua harus gagal dan tidak meninggalkan baris. Ulangi untuk transfer dengan broker asal milik A dan broker tujuan milik B.

### 17.3 Fee dan pembulatan — satu sumber rumus untuk FIFO dan kas

**Masalah yang diperbaiki:** `transaksi.fee_pct` sebelumnya memiliki default tunggal 0,15%, sehingga transaksi jual berpotensi memakai default beli. `v_cash_ledger` juga menghitung kas dari `lembar × harga × (1 ± fee)` tanpa terlebih dahulu menggunakan `harga_net` 4 desimal yang dipakai FIFO. Dua jalur ini dapat menghasilkan selisih.

**Aturan kanonik:**

1. `fee_pct` pada transaksi adalah **fee aktual transaksi** yang tersimpan sebagai desimal (0.0015 = 0,15%). Nilai ini menjadi sumber kebenaran historis; perubahan fee default broker tidak boleh mengubah transaksi lama.
2. Default beli diambil dari `sekuritas.fee_beli`; default jual dari `sekuritas.fee_jual`. Jika konfigurasi broker tidak tersedia, gunakan `profiles.fee_default_beli` atau `profiles.fee_default_jual`.
3. Sebelum insert, trigger/RPC mengisi fee berdasarkan `tipe`. Client boleh mengirim fee aktual yang sudah dikonfirmasi, tetapi tidak boleh memakai satu default yang sama untuk beli dan jual secara otomatis.
4. `sumber_beli='hmetd'` memiliki fee default 0. Fee hanya boleh nonzero jika memang ada biaya aktual yang dibuktikan dan dicatat secara eksplisit; default sistem tetap 0.
5. Semua perhitungan memakai rumus harga net yang sama, dibulatkan 4 desimal sebelum dikalikan lembar.
6. Nominal kas transaksi dihitung dari `lembar × harga_net`, bukan menghitung ulang dari harga bruto dan fee secara terpisah.
7. `fee_pct` dibatasi 0–5% sesuai check yang telah ada; nilai di luar rentang ditolak.

```text
Beli:
  harga_net = round(harga × (1 + fee_pct), 4)
  nilai_kas = round(lembar × harga_net, 2)  -- arus kas keluar

Jual:
  harga_net = round(harga × (1 - fee_pct), 4)
  nilai_kas = round(lembar × harga_net, 2)  -- arus kas masuk

FIFO per alokasi:
  realized_pl = round((harga_net_jual - harga_net_lot) × lembar_dialokasikan, 2)
```

**Perubahan DDL yang diminta:** hapus default tunggal `fee_pct default 0.0015` dari definisi `transaksi`; biarkan kolom `NOT NULL` tanpa default dan wajib diisi oleh RPC/trigger. Implementasikan trigger `BEFORE INSERT` yang:

- memastikan `NEW.user_id = auth.uid()` pada jalur authenticated;
- memverifikasi `sekuritas` milik user;
- jika `NEW.fee_pct` tidak diberikan melalui RPC, memilih `fee_beli` atau `fee_jual` sesuai `tipe`;
- untuk HMETD memilih 0 jika tidak ada fee aktual eksplisit;
- tidak pernah mengganti fee pada `UPDATE` hanya karena default broker berubah.

Jangan menambahkan default SQL yang tidak dapat membedakan beli/jual. Pada form, tampilkan fee default yang digunakan dan izinkan koreksi manual sebelum simpan.

**Perubahan view kas:** bagian beli/jual di `v_cash_ledger` wajib memakai ekspresi identik dengan FIFO:

```sql
-- Beli
-round(
  t.lembar * round(t.harga * (1 + t.fee_pct), 4),
  2
)

-- Jual
 round(
  t.lembar * round(t.harga * (1 - t.fee_pct), 4),
  2
)
```

Jangan menulis ulang rumus dengan jalur pembulatan berbeda. Implementasi terbaik adalah membuat helper SQL immutable untuk `fn_harga_net_beli(harga, fee)` dan `fn_harga_net_jual(harga, fee)`, lalu memakainya di replay dan view kas. Jika helper dibuat, test helper untuk batas nilai dan kasus desimal.

**Rekonsiliasi pembulatan:** realized P/L disimpan per alokasi dengan 2 desimal. Kas jual dihitung sekali per transaksi dari jumlah lembar dan harga net transaksi. Selisih kumulatif akibat pembulatan per alokasi harus dihitung dan dilaporkan oleh `rpc_rekonsiliasi`; targetnya nol atau maksimal toleransi Rp0,01 per transaksi yang dapat dijelaskan. Jangan menutupi selisih dengan mengubah cost basis.

### 17.4 Split/reverse split, pecahan, dan cash compensation

**Masalah yang diperbaiki:** aturan lama menolak pecahan berdasarkan total lembar per broker, sementara contoh T29 mengizinkan penggabungan pecahan antar-lot. Selain itu, istilah `modal_gantung` tidak boleh menjadi tempat menampung modal yang kehilangan hubungan audit dengan lot asal.

**Aturan kanonik:**

1. Split/reverse split tetap event replay; transaksi historis tidak dimutasi.
2. Semua kuantitas dihitung sebagai rasio eksak menggunakan `NUMERIC`, bukan pembulatan floating point.
3. Entitlement pecahan dihitung **per broker dan per aksi**, dengan jejak kontribusi setiap lot asal.
4. Pecahan dari beberapa lot pada broker yang sama boleh diagregasi untuk menentukan jumlah lembar bulat yang diterima, sepanjang aturan aksi korporasi/broker memang memperbolehkan agregasi tersebut. Jangan mengagregasi lintas broker.
5. Pembagian lembar bulat ke lot turunan memakai metode deterministik largest remainder: hitung kuantitas teoritis tiap lot, ambil bagian integer bawah, lalu distribusikan sisa lembar menurut pecahan terbesar; tie-break berdasarkan `(tanggal_beli, sumber_prioritas, sumber_seq, lot_id)`.
6. Cost basis yang dialokasikan ke lembar yang tetap dimiliki harus proporsional terhadap bagian kuantitas teoritis yang tetap. Cost basis untuk pecahan yang diuangkan dikeluarkan dari lot dan menjadi cost basis disposisi/cash-in-lieu, bukan dipindahkan diam-diam ke lot lain.
7. Jika data harga cash compensation belum tersedia, jangan mengarang laba/rugi. Catat entitlement pecahan dan status `menunggu_harga_cash_compensation`; nilai realized baru final ketika harga kompensasi resmi dimasukkan.
8. Total cost basis sebelum aksi = cost basis lot pasca-aksi + cost basis pecahan yang menunggu/diterima kompensasi, dengan toleransi pembulatan yang terukur.
9. Jika aturan agregasi/kompensasi dari aksi yang bersangkutan tidak diketahui, sistem menandai aksi `perlu_konfirmasi`, tidak memproses diam-diam.

**Tambahan struktur yang direkomendasikan:** pertahankan `aksi_korporasi` sebagai event utama dan buat tabel hasil replay `aksi_korporasi_lot_allocations` (read-only untuk user) dengan minimal kolom:

- `id`, `user_id`, `aksi_korporasi_id`, `sekuritas_id`, `lot_asal_id`, `lot_tujuan_id` nullable;
- `kuantitas_teoritis numeric(24,8)`, `lembar_bulat integer`, `kuantitas_pecahan numeric(24,8)`;
- `modal_awal numeric(20,2)`, `modal_ke_lot numeric(20,2)`, `modal_pecahan numeric(20,2)`;
- `harga_cash_compensation numeric(20,4)` nullable, `nilai_cash_compensation numeric(20,2)` nullable;
- `status` (`menunggu_harga`, `selesai`, `perlu_konfirmasi`), `created_at`.

Jika implementasi memilih nama atau struktur berbeda, hasilnya harus menyediakan informasi audit yang sama dan dijelaskan dalam ADR. `modal_gantung` tidak boleh menjadi saldo modal tanpa identitas lot, aksi korporasi, broker, dan dasar perhitungan.

**Tanggal dan harga:** harga historis tetap disimpan unadjusted. `fn_harga_efektif` menyesuaikan harga lama hanya untuk tampilan/perbandingan pasca-split; jangan mengubah harga sumber. Penyesuaian harga harus menggunakan produk rasio aksi yang benar, dengan validasi tidak ada aksi duplikat atau rasio nol.

**Test baru:**

- Split 1:5 pada 2 lot: kuantitas ×5, harga per lembar ÷5, total cost basis tetap.
- Reverse split dengan total kuantitas bulat tetapi kuantitas per lot pecahan: alokasi largest remainder deterministik dan total modal tetap.
- Reverse split dengan entitlement pecahan yang dikompensasi tunai: cost basis pecahan dipisahkan, nilai kas masuk sesuai harga resmi, realized P/L dihitung dan ditautkan ke aksi.
- Harga kompensasi belum tersedia: status pending, tidak ada realized P/L fiktif.
- Replay berulang: alokasi dan hasil identik.
- Edit transaksi backdated sebelum split: seluruh alokasi dihitung ulang secara deterministik.

### 17.5 Kalender BEI dan penentuan hari bursa

**Masalah yang diperbaiki:** fallback Senin–Jumat bukan kalender resmi BEI. Hari libur nasional, cuti bersama, libur bursa, dan perubahan jadwal dapat menyebabkan skor ketepatan pencatatan, snapshot, serta reminder salah.

**Aturan kanonik:**

1. `hari_bursa` adalah sumber kebenaran kalender. Isinya harus berdasarkan kalender resmi BEI atau sumber resmi yang dapat diverifikasi.
2. Kolom minimal: `tanggal`, `is_trading_day`, `keterangan`, `sumber`, `verified_at`, `updated_at`. Tambahkan `sesi_pagi_mulai`, `sesi_pagi_selesai`, `sesi_siang_mulai`, `sesi_siang_selesai` hanya jika fitur memang memerlukannya.
3. Kalender tahunan harus dimuat sebelum tahun berjalan atau saat sumber resmi menerbitkan kalender. Perubahan khusus harus bisa diperbarui tanpa migration.
4. Hari kerja Senin–Jumat hanya boleh menjadi fallback sementara untuk tanggal yang belum memiliki data kalender. Hasil yang memakai fallback harus diberi flag `calendar_estimated=true` dan tidak boleh dianggap valid untuk skor final.
5. Jika tanggal tidak ditemukan dalam kalender, UI menampilkan peringatan kalender belum diverifikasi; snapshot dapat memakai kebijakan fallback yang terdokumentasi, tetapi reminder dan skor tidak boleh mengklaim presisi resmi.
6. `rpc_skor_disiplin`, snapshot, dan reminder wajib membaca kalender yang sama.

**Test:** hari libur di tengah minggu, cuti bersama/libur bursa, hari perdagangan khusus, akhir pekan, tanggal tanpa kalender, dan perubahan kalender yang menyebabkan skor dihitung ulang. Tidak boleh ada klaim “hari bursa resmi” dari fallback weekday.

### 17.6 Definisi posisi flat dan histori

Dokumen v3.1 telah menetapkan `posisi_saham` tidak dihapus saat flat. v3.2 menegaskan aturan ini untuk seluruh lapisan:

- Baris `posisi_saham` dengan `lembar=0`, `avg_cost=0`, dan `total_modal_beli=0` boleh dipertahankan untuk histori dan realized P/L kumulatif.
- `posisi_lots` yang sudah habis boleh tetap disimpan sebagai hasil replay historis jika dibutuhkan untuk audit, atau dibangun ulang sesuai desain replay; jangan tampilkan sebagai lot terbuka.
- Tampilan portofolio aktif menyembunyikan posisi dengan `lembar=0` secara default, tetapi halaman Detail Saham dan laporan histori tetap dapat menampilkan transaksi, lot yang telah ditutup, dan realized P/L.
- Jangan menghapus `posisi_saham` hanya karena jumlah lembar nol. Jangan menjumlahkan baris flat sebagai nilai portofolio aktif.
- `v_posisi_total` dan seluruh RPC harus membedakan `posisi_aktif` dari `histori_posisi` secara eksplisit.
- Jika satu broker tidak lagi memegang saham, histori transaksi tetap tersimpan; penghapusan broker ditolak jika masih ada data historis.

### 17.7 TWR, external cash flow, dan kelengkapan snapshot

**Definisi yang dipertahankan:** TWR mengukur performa portofolio tanpa membiarkan setoran/penarikan eksternal dianggap sebagai keuntungan/kerugian. v3.1 menggunakan konvensi arus kas eksternal pada akhir hari.

**Penegasan v3.2:**

1. Konvensi MVP tetap **external cash flow pada akhir hari**. Setoran/penarikan yang tercatat pada tanggal `d` dianggap terjadi setelah pengukuran return hari `d`; snapshot penutupan hari `d` yang memuat flow tersebut dipakai sebagai nilai akhir, sedangkan flow dikurangkan dalam rumus return hari itu.
2. Rumus harian: `r_d = (V_d - V_(d-1) - CF_d) / V_(d-1)`, dengan `CF_d = setoran_d - penarikan_d`. `V_d` mencakup nilai saham + kas setelah seluruh transaksi dan flow hari itu.
3. `TWR = product(1 + r_d) - 1`. Jangan menghitung TWR jika `V_(d-1) <= 0`; kembalikan status `insufficient_base` atau mulai seri dari hari pertama nilai positif.
4. Untuk MVP, setoran/penarikan intraday tetap memakai konvensi akhir hari. UI dan laporan harus menampilkan catatan metodologi ini. Jangan menyebutnya TWR intraday atau Modified Dietz jika belum menghitung bobot waktu.
5. Jika snapshot hari sebelumnya atau harga yang diperlukan hilang, jangan mengisi return dengan nol. Tandai periode tidak lengkap dan hitung dari rentang data valid; tampilkan `coverage_pct` dan `missing_dates`.
6. Jika ada corporate action, transfer internal antar broker tidak boleh dihitung sebagai external cash flow pada total portofolio. Pada level broker, transfer saham adalah perpindahan aset internal dan harus dinetralisasi saat menghitung return per broker agar perbandingan tidak salah.
7. IHSG hanya dibandingkan pada tanggal perdagangan yang cocok dan dengan basis tanggal awal yang sama. Jika tanggal benchmark hilang, tandai gap; jangan interpolasi diam-diam.
8. Jika menggunakan Modified Dietz sebagai fallback, hanya boleh dilakukan bila nilai awal/akhir dan waktu/proporsi arus kas tersedia. Beri label “Modified Dietz (perkiraan)”; jangan menyebutnya TWR.

**Tambahan field/return RPC:** sertakan `metode_return`, `coverage_pct`, `jumlah_snapshot_hilang`, `tanggal_awal_valid`, `tanggal_akhir_valid`, dan `warning`. Untuk TWR yang dihitung dengan konvensi akhir hari, `metode_return='TWR_EOD_FLOW'`.

**Test:** deposit/withdrawal akhir hari, beberapa flow pada satu hari, saldo awal nol, snapshot hilang, hari libur, harga saham hilang, transfer saham antar broker, dan benchmark IHSG tidak lengkap.

### 17.8 Rekonsiliasi dan audit trail

`rpc_rekonsiliasi` yang sudah tercantum di §6 harus menjadi fitur operasional yang nyata, bukan hanya nama RPC. Sediakan halaman **Rekonsiliasi** yang menampilkan status dan detail:

1. Jumlah lembar dari `posisi_lots` terbuka vs `posisi_saham.lembar` per broker/saham.
2. Total modal lot terbuka vs `posisi_saham.total_modal_beli`.
3. Realized P/L dari alokasi vs cache posisi dan laporan.
4. Saldo kas per broker vs agregat `v_cash_ledger`.
5. Modal disetor vs setoran dikurangi penarikan.
6. Transfer: jumlah/lot keluar asal sama dengan lot masuk tujuan; tidak ada lot yang hilang atau tercipta.
7. Split: total cost basis sebelum dan sesudah, termasuk cost basis pecahan yang menunggu cash compensation.
8. Snapshot total vs jumlah snapshot per broker.
9. Referensi lintas user/broker yang tidak valid.
10. Event yang belum lengkap, harga fallback, kalender fallback, dan cash compensation pending.

Setiap temuan memiliki `status` (`ok`, `warning`, `error`), `kode`, `objek`, `expected`, `actual`, `selisih`, dan `rekomendasi`. Rekonsiliasi bersifat read-only; tombol perbaikan harus memanggil prosedur koreksi eksplisit dengan konfirmasi dan audit log. Dilarang mengubah saldo/cache langsung dari UI.

Audit trail harus mencatat siapa/apa yang mengubah, tabel, record, aksi, waktu, nilai sebelum/sesudah, dan correlation/request ID jika tersedia. Tabel audit bersifat append-only bagi user biasa. Trigger audit harus aman untuk INSERT/UPDATE/DELETE dan tidak boleh gagal diam-diam. Hindari menyimpan secret/token atau data autentikasi dalam payload audit. Perubahan hasil replay dicatat sebagai proses sistem/recompute, bukan dianggap sebagai edit manual transaksi sumber.

### 17.9 Harga, umur data, dan sumber nilai

- Setiap harga yang dipakai untuk valuasi harus menyertakan `tanggal_harga`, `sumber_harga`, dan `umur_hari_bursa` atau informasi setara.
- Jika harga terakhir bukan dari tanggal valuasi, tampilkan label “harga terakhir tersedia” dan tanggalnya; jangan memberi kesan harga real-time.
- Harga fallback `avg_cost` hanya untuk menjaga tampilan nilai sementara, wajib diberi warning dan tidak boleh dipakai diam-diam sebagai harga pasar pada perhitungan performa.
- Jika sebagian posisi memakai fallback, RPC dashboard/laporan mengembalikan jumlah posisi dan proporsi nilai yang terdampak.
- Harga manual mengungguli EOD hanya pada tanggal yang sama sesuai aturan `fn_harga_efektif`; perubahan harga manual menandai snapshot terkait sebagai usang.
- Harga EOD tetap unadjusted. Penyesuaian aksi korporasi dilakukan satu kali pada fungsi harga efektif.

### 17.10 HMETD dan dividen saham — aturan input yang dapat diaudit

Keputusan v3.1 untuk HMETD dipertahankan: penebusan dicatat sebagai transaksi beli dengan `sumber_beli='hmetd'`, fee default 0; penjualan HMETD dicatat sebagai `arus_dana` tipe `koreksi` arah masuk. Penegasan:

- Catatan penjualan HMETD wajib memuat kode saham, jumlah hak, harga jual per hak atau total bruto, biaya/pajak jika ada, tanggal, dan referensi bukti broker. Nilai kas yang masuk adalah nilai bersih aktual.
- `koreksi` HMETD tidak dihitung sebagai setoran/modal disetor. Ia hanya menambah saldo kas.
- Penebusan HMETD mengurangi kas melalui transaksi beli dan menambah lot dengan basis biaya sesuai harga tebus + fee aktual (default fee 0).
- Jangan menganggap HMETD otomatis sebagai saham sebelum penebusan selesai dan saham hasil penebusan tercatat.
- Dividen saham baru membentuk lot pada `tanggal_bayar` sesuai ketentuan v3.1; jangan membuat lot lebih awal jika belum dibayar/didistribusikan.
- Dividen tunai harus menyimpan bruto, pajak, bersih, tanggal ex, tanggal bayar, broker penerima, dan bukti/catatan. Pajak default di aplikasi adalah parameter pencatatan, bukan nasihat pajak.

### 17.11 Detail saham sebagai pusat histori

Tambahkan penegasan UI/UX tanpa mengubah navigasi utama: halaman **Detail Saham** menjadi pusat informasi per kode saham, dengan filter gabungan/tiap broker. Minimal menampilkan:

- posisi aktif dan lot terbuka per broker;
- average cost dan total modal per broker serta gabungan;
- riwayat beli/jual lengkap, termasuk fee, alasan, rencana, dan status impor;
- histori transfer masuk/keluar dan alokasi lot yang dipindahkan;
- aksi korporasi, split, dividen, HMETD, dan cash compensation;
- realized P/L per transaksi jual dan per periode;
- harga terakhir, tanggal, sumber, umur harga, serta penanda fallback;
- tautan ke dokumen/bukti jika fitur lampiran ditambahkan kelak.

Angka gabungan tidak boleh menjumlahkan lot dua kali saat transfer. Detail transaksi harus bisa ditelusuri kembali ke event sumber dan hasil alokasinya.

### 17.12 Prompt pack: protokol kerja AI pengembang

Semua Prompt 0–15 tetap digunakan dan urutannya tidak berubah. Tambahkan instruksi wajib berikut ke Prompt 0 dan terapkan pada setiap prompt implementasi:

```text
PROTOKOL IMPLEMENTASI v3.2
1. Baca MASTER_PROMPT_JURNAL_SAHAM_IDX_PERSONAL.md versi 3.2 secara utuh, khususnya §3, §4, §5, §6, §11, §12, dan §17.
2. Sebelum mengubah file, inspeksi repository, branch aktif, struktur migration, schema aktual, dan fitur yang sudah ada. Jangan mengasumsikan repo kosong.
3. Buat feature branch khusus untuk satu tahap/kelompok perubahan. Jangan bekerja langsung pada main.
4. Buat ringkasan kondisi awal, rencana file yang akan diubah, migration yang dibutuhkan, risiko data, dan acceptance test. Tunggu persetujuan jika perubahan berisiko menghapus/mengubah data historis atau mengubah keputusan LOCKED.
5. Implementasikan dalam irisan kecil. Hindari duplikasi tabel, fungsi, route, komponen, atau migration. Periksa apakah helper/komponen sejenis sudah tersedia.
6. Semua perhitungan finansial tetap di PostgreSQL. Frontend hanya validasi UX ringan dan presentasi; validasi otoritatif tetap di database/RPC.
7. Jalankan test relevan setelah setiap irisan, kemudian seluruh regression suite. Jangan mengklaim lulus tanpa menampilkan perintah dan ringkasan hasil aktual.
8. Untuk migration: backup dulu, uji pada local Supabase, verifikasi data lama, jalankan migration dari database kosong dan dari versi sebelumnya, lalu lakukan rollback/restore drill jika relevan.
9. Jangan melakukan destructive reset, drop tabel/kolom, truncate, atau menghapus histori tanpa persetujuan eksplisit.
10. Setelah selesai, laporkan: ringkasan, file berubah, migration, test yang dijalankan dan hasilnya, risiko/known issues, cara menjalankan, serta commit hash jika commit dibuat.
11. Jangan commit perubahan yang test-nya gagal. Jangan push/deploy ke production tanpa persetujuan eksplisit.
12. Jika menemukan konflik spesifikasi, berhenti pada titik itu, jelaskan bagian yang bertentangan, dan usulkan ADR; jangan memilih sendiri.
```

**Penyesuaian per prompt:**

- Prompt 1: implementasikan composite ownership constraints untuk tabel core dan validasi migration.
- Prompt 2: terapkan composite ownership pada tabel pendukung, RLS/grant, dan negative tests lintas user.
- Prompt 3: satu helper fee/harga net untuk FIFO; global replay transactional, lock per user, rollback penuh jika event gagal; audit transfer asal/tujuan.
- Prompt 4: split dengan jejak lot, largest remainder, pending cash compensation, serta dividen tunai/saham; jangan memakai `modal_gantung` tanpa provenance.
- Prompt 5: cash ledger menggunakan harga net yang sama; snapshot tidak memakai harga masa depan; snapshot usang dibangun ulang dari replay sampai tanggal.
- Prompt 6: TWR EOD-flow dengan coverage dan missing-date flags; transfer antar broker netral pada total user.
- Prompt 7: skor disiplin memakai kalender BEI terverifikasi; laporan dapat ditelusuri ke transaksi/alokasi.
- Prompt 8: validasi ownership, kalender, duplikat, HMETD, dan reminder; jangan menganggap weekday fallback sebagai kalender resmi.
- Prompt 9–11: UI menampilkan umur harga, status fallback, rekonsiliasi, dan Detail Saham; pertahankan mobile-first.
- Prompt 12: backup/export/restore; verifikasi integritas dan kepemilikan setelah restore.
- Prompt 13: impor all-or-nothing sesuai aturan lama, fee beli/jual sesuai tipe, dedupe dan ownership diuji.
- Prompt 14: jalankan seluruh matriks test T1–T33 dan test tambahan T34–T43.
- Prompt 15: operasi online tahap 2 saja; tidak mengubah kebutuhan lokal tahap 1.

### 17.13 Test tambahan T34–T43

| # | Skenario | Setup | Ekspektasi |
|---|---|---|---|
| T34 | Ownership broker | User B membuat transaksi dengan broker milik A | Ditolak oleh composite FK/RPC; tidak ada data tersimpan |
| T35 | Ownership transfer | Broker asal milik A, broker tujuan milik B | Ditolak; tidak ada lot/kas yang berubah |
| T36 | Fee beli vs jual | Fee broker beli 0,15%, jual 0,25%; transaksi masing-masing | Harga net dan kas memakai fee sesuai tipe; tidak memakai default tunggal |
| T37 | HMETD fee default | Beli HMETD 100 lembar @1.000 tanpa fee aktual | Fee 0; modal dan kas 100.000 |
| T38 | Konsistensi FIFO-kas | Harga 8.500; fee 0,15%; 137 lembar | Cash ledger memakai `round(harga_net 4 desimal × lembar, 2)`; sama dengan basis transaksi FIFO sesuai toleransi |
| T39 | Pecahan split multi-lot | Lot 3 dan 7 lembar; aksi rasio 5:1 | Alokasi deterministik; total lembar dan modal terjaga; tidak ada modal tanpa asal |
| T40 | Cash compensation | Aksi menghasilkan pecahan; harga kompensasi belum ada lalu diisi | Awalnya pending tanpa realized fiktif; setelah harga masuk, kas dan realized direkonsiliasi |
| T41 | Kalender BEI | Hari kerja yang merupakan libur bursa dan tanggal tanpa data kalender | Hari libur tidak dianggap hari bursa; fallback diberi flag dan tidak menjadi skor final |
| T42 | TWR data tidak lengkap | Snapshot sebelumnya hilang atau V awal nol | Tidak menghasilkan return palsu; coverage/warning/status dikembalikan |
| T43 | Rekonsiliasi end-to-end | Ada beli, jual, transfer, split, dividen, cash flow, snapshot | Semua check konsisten; setiap selisih muncul sebagai temuan yang dapat ditelusuri |

### 17.14 Release gate v3.2

Rilis tidak boleh dilakukan hanya karena aplikasi berhasil build. Semua syarat berikut wajib:

- [ ] Keputusan LOCKED tidak berubah.
- [ ] Composite ownership constraints/validasi telah diterapkan pada seluruh relasi user-broker yang relevan.
- [ ] Fee beli dan jual dipilih sesuai tipe; HMETD default fee 0.
- [ ] FIFO dan cash ledger menggunakan helper/rumus harga net yang identik.
- [ ] Split/reverse split memiliki provenance lot dan aturan pecahan yang teruji.
- [ ] Tidak ada modal yang mengambang tanpa relasi ke lot/aksi korporasi.
- [ ] Kalender BEI terverifikasi tersedia; fallback weekday ditandai sementara.
- [ ] Posisi flat dipertahankan untuk histori dan disembunyikan hanya pada tampilan aktif.
- [ ] TWR menampilkan metode, coverage, dan missing-data warning.
- [ ] Rekonsiliasi kas, lot, modal, realized, transfer, split, dan snapshot lulus.
- [ ] Harga fallback/usia harga terlihat oleh pengguna.
- [ ] T1–T43 lulus, termasuk negative tests ownership, concurrency, backup/restore, dan regression.
- [ ] Backup dibuat sebelum migration; restore telah diuji.
- [ ] Tidak ada secret/service-role key di frontend, repository, atau log.
- [ ] Tidak ada deploy/push production tanpa persetujuan pemilik.

### 17.15 Roadmap revisi yang tidak mengubah fase final

Urutan besar v3.1 tetap dipertahankan. Penyesuaian prioritas teknis:

1. **Sebelum coding:** audit schema aktual, selesaikan ownership dan fee/pembulatan, definisikan split pecahan, dan tetapkan kalender BEI.
2. **Core database dan finance engine:** composite FK, helper harga net, replay global, transfer, cash ledger, invariants, dan test SQL.
3. **Snapshot/TWR/dashboard:** pastikan metodologi dan coverage benar sebelum mempercantik visual.
4. **Fitur fase 2:** split/dividen/HMETD, rencana/skor, impor, watchlist/reminder, laporan.
5. **UI dan stabilisasi:** Detail Saham, Rekonsiliasi, status umur harga, error/empty/loading, accessibility.
6. **Operasi:** backup/restore, keamanan, release gate. Tahap online tetap dilakukan hanya saat pemilik siap.

**Kesimpulan v3.2:** spesifikasi v3.1 tetap menjadi fondasi dan semua keputusan final dipertahankan. v3.2 memperketat integritas kepemilikan, menyatukan perhitungan fee/kas/FIFO, membuat split pecahan dapat diaudit, menjadikan kalender BEI terverifikasi, memperjelas histori posisi flat dan metodologi TWR, serta menambahkan rekonsiliasi dan protokol kerja AI yang aman. Dokumen ini adalah spesifikasi; implementasi dan kelulusan test tetap harus dibuktikan pada repository dan database aktual.

---

# 18. Amendemen Kanonik v3.3 (Wajib Diikuti)

Bagian ini adalah **amendemen resmi v3.3** terhadap v3.2. Fokusnya: menghilangkan kontradiksi implementasi yang ditemukan saat audit pra-coding, tanpa mengubah keputusan LOCKED. Jika §1–§17 bertentangan dengan §18, **§18 yang menang hanya untuk topik yang diubahnya**.

## 18.0 Prinsip dan prioritas

1. Keputusan LOCKED P-1 sampai P-9 tetap final. Tidak ada perubahan ke multi-user, SaaS, subscription, Next.js, broker execution, atau realtime intraday.
2. §18 tidak mengubah model bisnis FIFO/transfer/split; ia memperjelas **cara menyimpan, menulis, dan mengaudit** hasilnya.
3. Semua migration dan prompt implementasi wajib merujuk §18. Blok SQL yang ditandai **DEPRECATED v3.3** tidak boleh disalin.
4. Perubahan schema v3.3 harus masuk ke migration awal (001/002), bukan migration tambalan di akhir. Database baru dibangun langsung dengan aturan v3.3.
5. Setiap RPC mutasi wajib mengambil identitas dari `auth.uid()`, tidak menerima `user_id` dari client, dan memvalidasi kepemilikan seluruh referensi.
6. Jika implementasi menemukan konflik baru, berhenti dan buat ADR; jangan memilih diam-diam.

---

## 18.1 Hybrid write path (V-1)

### 18.1.1 Kategori tabel

| Kategori | Tabel | Jalur tulis |
|---|---|---|
| **Direct-write** | `profiles`, `sekuritas`, `arus_dana`, `watchlist`, `harga_manual`, `reminder_dismissed` | Client boleh `INSERT/UPDATE/DELETE` lewat PostgREST dengan RLS + constraint/trigger. |
| **Direct-write terbatas** | `notifikasi` | Client hanya `SELECT/UPDATE (dibaca)/DELETE`; `INSERT` hanya lewat fungsi definer. |
| **RPC-only** | `transaksi`, `transfer_saham`, `dividen`, `aksi_korporasi`, `aksi_korporasi_kompensasi`, `rencana_trading`, `import_batches` | Tidak ada grant DML ke `authenticated`. Mutasi hanya lewat RPC `security definer`. |
| **Read-only derived** | `posisi_lots`, `jual_lot_allocations`, `transfer_lot_allocations`, `aksi_korporasi_lot_allocations`, `realized_korporasi`, `posisi_saham`, `snapshot_portofolio`, `log_perubahan` | Hanya `SELECT`. Ditulis oleh replay/snapshot/trigger. |
| **Shared read-only** | `saham`, `harga_harian`, `benchmark_ihsg`, `hari_bursa` | Hanya `SELECT` untuk `authenticated`. |
| **Service-only** | `sync_log` | Tanpa policy/grant untuk user. |

### 18.1.2 Aturan implementasi

1. RLS saja **tidak cukup**; grant tabel harus dicabut eksplisit. Supabase dapat memberikan grant default ke `anon`/`authenticated`.
2. Tabel RPC-only tetap memberi `SELECT` ke `authenticated` agar halaman list/detail bisa membaca; `INSERT/UPDATE/DELETE` dicabut.
3. RPC yang menulis tabel RPC-only **wajib** `security definer`, karena caller tidak memiliki grant DML. RPC baca memakai `security invoker`.
4. Setiap fungsi definer wajib:
   - `set search_path = ''` dan mengutip schema secara eksplisit;
   - membaca `v_user := auth.uid()` dan menolak NULL;
   - memvalidasi broker/rencana/batch/transaksi milik `v_user`;
   - `revoke all on function ... from public, anon; grant execute ... to authenticated;`.
5. Jangan memberi `EXECUTE` ke `anon` untuk RPC mutasi apa pun.
6. Trigger replay/audit tetap `security definer`, bukan RPC publik.
7. Direct-write tetap memakai trigger/constraint yang sama; jalur ini tidak boleh melewati invariant FIFO, ownership, atau fee.

### 18.1.3 Konsekuensi untuk form

- Form transaksi/transfer memanggil RPC simpan, bukan `supabase.from('transaksi').insert()`.
- Form dana/broker/harga manual boleh memanggil PostgREST langsung, tetapi tetap menangani error constraint dengan pesan manusiawi.
- `rpc_validasi_*` tetap dipanggil sebelum simpan untuk soft warning; RPC simpan tetap melakukan validasi hard yang sama.

## 18.2 DDL delta v3.3 (V-2, V-3, V-4, V-6)

> **Untuk database baru:** gabungkan kolom/tabel di bawah langsung ke `001_schema_core.sql` dan `002_schema_support.sql`. **Untuk database v3.2 yang sudah ada:** jalankan sebagai migration terpisah setelah backup, dengan pemeriksaan data yatim lebih dulu. Jangan menyalin §4.3/§4.4 secara literal tanpa delta ini.

### 18.2.1 Modal rupiah per lot dan alokasi jual

```sql
-- posisi_lots: modal rupiah menjadi sumber kebenaran
alter table public.posisi_lots
  add column modal_sisa numeric(20,2) not null default 0
    check (modal_sisa >= 0);

-- jual_lot_allocations: modal yang keluar per alokasi
alter table public.jual_lot_allocations
  add column modal_keluar numeric(20,2) not null default 0
    check (modal_keluar >= 0);

-- candidate key untuk composite FK
alter table public.posisi_lots
  add constraint uq_posisi_lots_user_id_id unique (user_id, id);
```

**Arti kolom:**

- `modal_sisa` = modal Rupiah yang masih melekat pada lot terbuka. Ini **otoritatif**.
- `harga_net` = `round(modal_sisa / lembar_sisa, 4)` saat `lembar_sisa > 0`; hanya cache tampilan.
- `jual_lot_allocations.modal_keluar` = bagian modal lot yang dikonsumsi jual; `realized_pl = round(proceeds - modal_keluar, 2)`.
- Saat lot habis, `modal_sisa = 0`; lot tetap disimpan untuk audit alokasi.

### 18.2.2 Idempotency dan metadata HMETD

```sql
alter table public.arus_dana
  add column kode_saham text references public.saham(kode),
  add column metadata jsonb,
  add column client_request_id text;

alter table public.transfer_saham
  add column client_request_id text;

alter table public.dividen
  add column client_request_id text;

alter table public.aksi_korporasi
  add column client_request_id text;

create unique index uq_arus_dana_client_request
  on public.arus_dana (user_id, client_request_id)
  where client_request_id is not null;

create unique index uq_transfer_client_request
  on public.transfer_saham (user_id, client_request_id)
  where client_request_id is not null;

create unique index uq_dividen_client_request
  on public.dividen (user_id, client_request_id)
  where client_request_id is not null;

create unique index uq_aksi_client_request
  on public.aksi_korporasi (user_id, client_request_id)
  where client_request_id is not null;

alter table public.arus_dana
  add constraint arus_dana_hmetd_ck check (
    tipe <> 'koreksi'
    or coalesce(metadata->>'jenis', '') <> 'hmetd'
    or kode_saham is not null
  );
```

**Aturan HMETD:** penjualan hak dicatat `arus_dana` `tipe='koreksi'`, `arah='masuk'`, `kode_saham` wajib, `metadata` minimal `{"jenis":"hmetd","jumlah_hak":...,"harga_per_hak":...,"biaya":...,"bukti":"..."}`. Ini tidak menambah modal disetor.

### 18.2.3 Tabel input cash compensation (persisten)

```sql
create table public.aksi_korporasi_kompensasi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  aksi_korporasi_id uuid not null,
  sekuritas_id uuid not null,
  harga numeric(20,4) not null check (harga > 0),
  tanggal date not null,
  bukti text,
  created_at timestamptz not null default now(),
  unique (user_id, aksi_korporasi_id, sekuritas_id)
);
```

Tabel ini adalah **input user**, bukan hasil replay. Harga kompensasi tidak boleh disimpan di tabel hasil replay.

### 18.2.4 Tabel hasil replay cash compensation

```sql
create table public.realized_korporasi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  aksi_korporasi_id uuid not null,
  sekuritas_id uuid not null,
  lot_id uuid not null,
  lembar_pecahan numeric(24,8) not null check (lembar_pecahan > 0),
  modal_pecahan numeric(20,2) not null check (modal_pecahan >= 0),
  harga_kompensasi numeric(20,4) not null check (harga_kompensasi > 0),
  nilai_kompensasi numeric(20,2) not null check (nilai_kompensasi >= 0),
  realized_pl numeric(20,2) not null,
  created_at timestamptz not null default now(),
  unique (user_id, aksi_korporasi_id, lot_id)
);
```

### 18.2.5 Redefinisi alokasi split (in-place)

```sql
create table public.aksi_korporasi_lot_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  aksi_korporasi_id uuid not null,
  sekuritas_id uuid not null,
  lot_id uuid not null,
  kuantitas_teoritis numeric(24,8) not null check (kuantitas_teoritis >= 0),
  lembar_sebelum integer not null check (lembar_sebelum >= 0),
  lembar_sesudah integer not null check (lembar_sesudah >= 0),
  kuantitas_pecahan numeric(24,8) not null default 0
    check (kuantitas_pecahan >= 0),
  modal_sebelum numeric(20,2) not null check (modal_sebelum >= 0),
  modal_sesudah numeric(20,2) not null check (modal_sesudah >= 0),
  modal_pecahan numeric(20,2) not null default 0 check (modal_pecahan >= 0),
  modal_dialihkan_dari_lot_id uuid,
  status text not null
    check (status in ('menunggu_harga','selesai','perlu_konfirmasi')),
  created_at timestamptz not null default now(),
  unique (user_id, aksi_korporasi_id, lot_id)
);
```

`harga_cash_compensation` **tidak** ada di tabel ini; harga ada di `aksi_korporasi_kompensasi`. `realized_korporasi` menyimpan hasil final.

### 18.2.6 Candidate key dan composite FK

Jalankan setelah semua tabel dibuat. Untuk database baru, masukkan langsung ke definisi tabel.

```sql
-- Candidate keys
alter table public.sekuritas add constraint uq_sekuritas_user_id_id unique (user_id, id);
alter table public.transaksi add constraint uq_transaksi_user_id_id unique (user_id, id);
alter table public.rencana_trading add constraint uq_rencana_user_id_id unique (user_id, id);
alter table public.import_batches add constraint uq_import_user_id_id unique (user_id, id);
alter table public.transfer_saham add constraint uq_transfer_user_id_id unique (user_id, id);
alter table public.dividen add constraint uq_dividen_user_id_id unique (user_id, id);
alter table public.aksi_korporasi add constraint uq_aksi_user_id_id unique (user_id, id);

-- Broker ownership: RESTRICT, bukan CASCADE
alter table public.arus_dana drop constraint if exists arus_dana_sekuritas_id_fkey;
alter table public.arus_dana add constraint arus_dana_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.rencana_trading drop constraint if exists rencana_trading_sekuritas_id_fkey;
alter table public.rencana_trading add constraint rencana_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.transaksi drop constraint if exists transaksi_sekuritas_id_fkey;
alter table public.transaksi add constraint transaksi_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.dividen drop constraint if exists dividen_sekuritas_id_fkey;
alter table public.dividen add constraint dividen_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.posisi_lots drop constraint if exists posisi_lots_sekuritas_id_fkey;
alter table public.posisi_lots add constraint posisi_lots_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.posisi_saham drop constraint if exists posisi_saham_sekuritas_id_fkey;
alter table public.posisi_saham add constraint posisi_saham_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.snapshot_portofolio drop constraint if exists snapshot_portofolio_sekuritas_id_fkey;
alter table public.snapshot_portofolio add constraint snapshot_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.transfer_saham drop constraint if exists transfer_saham_sekuritas_asal_fkey;
alter table public.transfer_saham drop constraint if exists transfer_saham_sekuritas_tujuan_fkey;
alter table public.transfer_saham add constraint transfer_asal_owner_fk
  foreign key (user_id, sekuritas_asal)
  references public.sekuritas(user_id, id) on delete restrict;
alter table public.transfer_saham add constraint transfer_tujuan_owner_fk
  foreign key (user_id, sekuritas_tujuan)
  references public.sekuritas(user_id, id) on delete restrict;

-- Referensi lintas tabel milik user
alter table public.transaksi drop constraint if exists transaksi_rencana_id_fkey;
alter table public.transaksi add constraint transaksi_rencana_owner_fk
  foreign key (user_id, rencana_id)
  references public.rencana_trading(user_id, id) on delete restrict;

alter table public.transaksi drop constraint if exists transaksi_import_batch_id_fkey;
alter table public.transaksi add constraint transaksi_import_owner_fk
  foreign key (user_id, import_batch_id)
  references public.import_batches(user_id, id) on delete restrict;

alter table public.posisi_lots drop constraint if exists posisi_lots_transaksi_beli_id_fkey;
alter table public.posisi_lots add constraint posisi_lots_trx_beli_owner_fk
  foreign key (user_id, transaksi_beli_id)
  references public.transaksi(user_id, id) on delete cascade;

alter table public.jual_lot_allocations drop constraint if exists jual_lot_allocations_trx_jual_id_fkey;
alter table public.jual_lot_allocations drop constraint if exists jual_lot_allocations_lot_id_fkey;
alter table public.jual_lot_allocations add constraint jual_alloc_trx_owner_fk
  foreign key (user_id, trx_jual_id)
  references public.transaksi(user_id, id) on delete cascade;
alter table public.jual_lot_allocations add constraint jual_alloc_lot_owner_fk
  foreign key (user_id, lot_id)
  references public.posisi_lots(user_id, id) on delete cascade;

alter table public.transfer_lot_allocations drop constraint if exists transfer_lot_allocations_transfer_id_fkey;
alter table public.transfer_lot_allocations drop constraint if exists transfer_lot_allocations_lot_asal_id_fkey;
alter table public.transfer_lot_allocations drop constraint if exists transfer_lot_allocations_lot_tujuan_id_fkey;
alter table public.transfer_lot_allocations add constraint transfer_alloc_trx_owner_fk
  foreign key (user_id, transfer_id)
  references public.transfer_saham(user_id, id) on delete cascade;
alter table public.transfer_lot_allocations add constraint transfer_alloc_asal_owner_fk
  foreign key (user_id, lot_asal_id)
  references public.posisi_lots(user_id, id) on delete cascade;
alter table public.transfer_lot_allocations add constraint transfer_alloc_tujuan_owner_fk
  foreign key (user_id, lot_tujuan_id)
  references public.posisi_lots(user_id, id) on delete cascade;

alter table public.aksi_korporasi_lot_allocations add constraint aksi_alloc_aksi_owner_fk
  foreign key (user_id, aksi_korporasi_id)
  references public.aksi_korporasi(user_id, id) on delete cascade;
alter table public.aksi_korporasi_lot_allocations add constraint aksi_alloc_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;
alter table public.aksi_korporasi_lot_allocations add constraint aksi_alloc_lot_owner_fk
  foreign key (user_id, lot_id)
  references public.posisi_lots(user_id, id) on delete cascade;

alter table public.aksi_korporasi_kompensasi add constraint kompensasi_aksi_owner_fk
  foreign key (user_id, aksi_korporasi_id)
  references public.aksi_korporasi(user_id, id) on delete cascade;
alter table public.aksi_korporasi_kompensasi add constraint kompensasi_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.realized_korporasi add constraint realized_korporasi_aksi_owner_fk
  foreign key (user_id, aksi_korporasi_id)
  references public.aksi_korporasi(user_id, id) on delete cascade;
alter table public.realized_korporasi add constraint realized_korporasi_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;
alter table public.realized_korporasi add constraint realized_korporasi_lot_owner_fk
  foreign key (user_id, lot_id)
  references public.posisi_lots(user_id, id) on delete cascade;
```

**Catatan penting:**

- `ON DELETE SET NULL` tidak dipakai pada composite FK karena akan mencoba mengosongkan `user_id` yang `NOT NULL`. Untuk melepas rencana/batch, lakukan update eksplisit lewat RPC atau trigger `BEFORE DELETE`, lalu gunakan `RESTRICT`.
- `snapshot_portofolio.sekuritas_id` boleh NULL untuk baris total; `MATCH SIMPLE` membuat FK dilewati saat NULL.
- `posisi_lots.referensi_id` bersifat polimorfik; kepemilikan divalidasi di replay dan tidak diberi FK.
- Jangan menambahkan `ON DELETE CASCADE` pada broker/sumber finansial. Hapus broker hanya jika tidak ada data, lewat guard §4.8.

---

## 18.3 Pemeriksaan cakupan ownership (V-6)

Sebelum migration dianggap selesai, verifikasi:

| Relasi | Composite key wajib | Delete policy |
|---|---|---|
| `arus_dana` → `sekuritas` | `(user_id, sekuritas_id)` | restrict |
| `rencana_trading` → `sekuritas` | `(user_id, sekuritas_id)` | restrict |
| `transaksi` → `sekuritas` | `(user_id, sekuritas_id)` | restrict |
| `transaksi` → `rencana_trading` | `(user_id, rencana_id)` | restrict |
| `transaksi` → `import_batches` | `(user_id, import_batch_id)` | restrict |
| `dividen` → `sekuritas` | `(user_id, sekuritas_id)` | restrict |
| `posisi_lots` → `sekuritas` | `(user_id, sekuritas_id)` | restrict |
| `posisi_lots` → `transaksi` | `(user_id, transaksi_beli_id)` | cascade (derived) |
| `posisi_saham` → `sekuritas` | `(user_id, sekuritas_id)` | restrict |
| `snapshot_portofolio` → `sekuritas` | `(user_id, sekuritas_id)` | restrict |
| `transfer_saham` → `sekuritas` asal/tujuan | dua composite FK | restrict |
| `jual_lot_allocations` → `transaksi`/`posisi_lots` | dua composite FK | cascade (derived) |
| `transfer_lot_allocations` → `transfer`/lot asal/tujuan | tiga composite FK | cascade (derived) |
| `aksi_korporasi_lot_allocations` → aksi/sekuritas/lot | tiga composite FK | cascade/restrict |
| `aksi_korporasi_kompensasi` → aksi/sekuritas | dua composite FK | cascade/restrict |
| `realized_korporasi` → aksi/sekuritas/lot | tiga composite FK | cascade/restrict |

**Negative test wajib:** user B tidak bisa membuat transaksi/transfer dengan broker milik user A, meskipun memakai SQL langsung, RPC, atau service role. Tidak boleh ada baris tersisa setelah percobaan gagal (T34/T35).

## 18.4 Satu mesin replay dan algoritma `modal_sisa` (V-2, V-5)

### 18.4.1 Fungsi kanonik

```sql
-- Satu-satunya implementasi replay.
-- Mengisi temp table; tidak menulis tabel final.
public.fn_replay_core(p_user uuid, p_sampai date default null)
  returns void
  language plpgsql
  security definer
  set search_path = '';

-- Wrapper yang mempersist hasil ke tabel final.
public.fn_recompute_user(p_user uuid)
  returns void
  language plpgsql
  security definer
  set search_path = '';

-- Alias kompatibilitas untuk snapshot historis.
-- DEPRECATED v3.3: jangan membuat implementasi kedua.
public.fn_replay_ke_temp(p_user uuid, p_sampai date)
  returns void
  language sql
  security definer
  set search_path = ''
as $$ select public.fn_replay_core(p_user, p_sampai); $$;
```

`fn_replay_core` memakai `pg_advisory_xact_lock(hashtextextended(p_user::text, 0))`, membuat/mengganti temp table `tmp_lots`, `tmp_jual_alloc`, `tmp_transfer_alloc`, `tmp_aksi_alloc`, `tmp_realized_korporasi`, lalu memproses event `tanggal <= coalesce(p_sampai, date '9999-12-31')`.

**Larangan:** jangan menyalin loop replay ke `fn_snapshot_harian`, `fn_replay_ke_temp`, atau RPC. Semua pemanggil memakai `fn_replay_core`.

### 18.4.2 Urutan event

| Prioritas | Event | Sumber | Efek |
|---:|---|---|---|
| 0 | Split/reverse split | `aksi_korporasi` | Sesuaikan lot in-place |
| 1 | Beli | `transaksi` tipe beli | Lot baru |
| 2 | Dividen saham | `dividen` tipe saham | Lot baru, modal 0 |
| 3 | Transfer | `transfer_saham` | Pindah lot dua kaki |
| 4 | Jual | `transaksi` tipe jual | Konsumsi FIFO |

Urutan: `(tanggal, prioritas, seq)`. Jangan memakai `created_at` sebagai tie-breaker.

### 18.4.3 Beli

```text
harga_net = fn_harga_net_beli(harga, fee_pct)
modal     = round(lembar * harga_net, 2)

insert tmp_lots (
  sumber='beli',
  referensi_id=transaksi.id,
  transaksi_beli_id=transaksi.id,
  tanggal_beli=tanggal,
  sumber_seq=seq,
  sumber_prioritas=1,
  lembar_awal=lembar,
  lembar_sisa=lembar,
  modal_sisa=modal,
  harga_net=harga_net
)
```

### 18.4.4 Dividen saham

```text
insert tmp_lots (
  sumber='dividen_saham',
  referensi_id=dividen.id,
  transaksi_beli_id=null,
  tanggal_beli=tanggal_bayar,
  sumber_seq=dividen.seq,
  sumber_prioritas=2,
  lembar_awal=lembar_tambahan,
  lembar_sisa=lembar_tambahan,
  modal_sisa=0,
  harga_net=0
)
```

Total modal tidak berubah. Jangan memakai `harga_net = avg_cost`.

### 18.4.5 Transfer

```text
sisa = transfer.lembar
for each lot in tmp_lots
  where sekuritas_id = transfer.sekuritas_asal
    and kode_saham = transfer.kode_saham
    and lembar_sisa > 0
  order by tanggal_beli, sumber_prioritas, sumber_seq, id
loop
  ambil = least(sisa, lot.lembar_sisa)

  modal_ambil = case
    when ambil = lot.lembar_sisa then lot.modal_sisa
    else round(lot.modal_sisa * ambil / lot.lembar_sisa, 2)
  end

  lot.lembar_sisa -= ambil
  lot.modal_sisa  -= modal_ambil
  lot.harga_net = case
    when lot.lembar_sisa > 0
    then round(lot.modal_sisa / lot.lembar_sisa, 4)
    else 0
  end

  insert tmp_lots (
    sumber='transfer_masuk',
    referensi_id=transfer.id,
    transaksi_beli_id=null,
    tanggal_beli=lot.tanggal_beli,
    sumber_seq=lot.sumber_seq,
    sumber_prioritas=lot.sumber_prioritas,
    lembar_awal=ambil,
    lembar_sisa=ambil,
    modal_sisa=modal_ambil,
    harga_net=round(modal_ambil / ambil, 4)
  )

  insert tmp_transfer_alloc (
    transfer_id=transfer.id,
    lot_asal_id=lot.id,
    lot_tujuan_id=<id lot baru>,
    lembar=ambil,
    harga_net=lot.harga_net
  )

  sisa -= ambil
  exit when sisa = 0
end loop

if sisa > 0 then
  raise exception 'TRANSFER_INSUFFICIENT: lot di broker asal tidak cukup.';
end if
```

**Invariant transfer:** `sum(modal_sisa asal) + sum(modal_sisa tujuan)` sebelum = sesudah. `realized_pl` tidak berubah.

### 18.4.6 Jual

```text
harga_jual_net = fn_harga_net_jual(harga, fee_pct)
sisa = jual.lembar

for each lot in tmp_lots
  where sekuritas_id = jual.sekuritas_id
    and kode_saham = jual.kode_saham
    and lembar_sisa > 0
  order by tanggal_beli, sumber_prioritas, sumber_seq, id
loop
  ambil = least(sisa, lot.lembar_sisa)

  modal_keluar = case
    when ambil = lot.lembar_sisa then lot.modal_sisa
    else round(lot.modal_sisa * ambil / lot.lembar_sisa, 2)
  end

  proceeds = round(ambil * harga_jual_net, 2)
  realized = round(proceeds - modal_keluar, 2)

  lot.lembar_sisa -= ambil
  lot.modal_sisa  -= modal_keluar
  lot.harga_net = case
    when lot.lembar_sisa > 0
    then round(lot.modal_sisa / lot.lembar_sisa, 4)
    else 0
  end

  insert tmp_jual_alloc (
    trx_jual_id=jual.id,
    lot_id=lot.id,
    tanggal_jual=jual.tanggal,
    lembar_dialokasikan=ambil,
    harga_jual_net=harga_jual_net,
    harga_beli_net=lot.harga_net,
    modal_keluar=modal_keluar,
    realized_pl=realized
  )

  sisa -= ambil
  exit when sisa = 0
end loop

if sisa > 0 then
  raise exception 'OVERSELL: jual melebihi lot tersedia di broker ini.';
end if
```

### 18.4.7 Rebuild `posisi_saham`

```text
lembar            = sum(lembar_sisa)
total_modal_beli  = sum(modal_sisa)
avg_cost          = case when lembar > 0
                     then round(total_modal_beli / lembar, 4)
                     else 0 end
realized_pl       = sum(jual_lot_allocations.realized_pl)
                  + sum(realized_korporasi.realized_pl)
```

- Baris flat (`lembar=0`) tetap ada; `avg_cost=0`, `total_modal_beli=0`, `realized_pl` kumulatif.
- Hapus baris `posisi_saham` hanya jika tidak punya lot dan tidak punya realized; atau pertahankan sesuai §17.6. Pilihan v3.3: **pertahankan** untuk histori.

### 18.4.8 Urutan persistensi

`fn_recompute_user` harus menghapus anak sebelum induk:

1. `realized_korporasi`
2. `aksi_korporasi_lot_allocations`
3. `jual_lot_allocations`
4. `transfer_lot_allocations`
5. `posisi_lots`
6. `posisi_saham`

Lalu insert dari temp table. Jangan menghapus lot `lembar_sisa=0` yang masih direferensikan alokasi; alokasi dihapus lebih dulu, tetapi lot historis tetap disimpan.

### 18.4.9 Trigger replay

- Statement-level trigger dengan transition table, terpisah untuk `INSERT`, `UPDATE`, `DELETE`.
- Pasang pada `transaksi`, `transfer_saham`, `dividen`, `aksi_korporasi`.
- Panggil `fn_recompute_user` sekali per distinct `user_id`; jangan per baris.
- Lewati jika `current_setting('app.restore', true) = 'on'`.
- `arus_dana` tidak memicu replay; cukup trigger `fn_update_modal_disetor`.
- Jika replay gagal (oversell/transfer kurang), seluruh statement rollback. RPC menangkap exception dan mengembalikan JSON error, bukan stack trace.

### 18.4.10 Invariants v3.3

```text
sum(posisi_lots.lembar_sisa) == posisi_saham.lembar
sum(posisi_lots.modal_sisa)  == posisi_saham.total_modal_beli
sum(jual_lot_allocations.realized_pl)
  + sum(realized_korporasi.realized_pl) == posisi_saham.realized_pl
tidak ada lembar_sisa < 0
tidak ada lembar_sisa > lembar_awal
tidak ada modal_sisa < 0
total modal semua broker sebelum transfer == sesudah transfer
total modal semua broker sebelum split == sesudah split + modal pecahan pending/final
saldo kas == sum(v_cash_ledger)
modal_disetor == sum(setoran) - sum(penarikan)
```

## 18.5 Split/reverse split in-place (V-3)

Algoritme §17.4 tetap berlaku untuk perhitungan kuantitas, largest remainder, agregasi per broker, dan cash compensation. Perubahan v3.3:

1. **Lot tidak dipecah menjadi lot turunan.** Tidak ada `lot_tujuan_id` baru. Lot yang sama dimutasi in-place; `unique(transaksi_beli_id)` tetap berlaku.
2. **`modal_sisa` otoritatif.** Setelah split, `modal_sisa` lot diisi modal yang tetap melekat; `harga_net = round(modal_sisa / lembar_sisa, 4)`.
3. **Jejak before/after di `aksi_korporasi_lot_allocations`:** `lot_id`, `lembar_sebelum`, `lembar_sesudah`, `modal_sebelum`, `modal_sesudah`, `kuantitas_teoritis`, `kuantitas_pecahan`, `modal_pecahan`, `status`.
4. **Tidak ada `modal_gantung`.** Modal yang tidak lagi melekat pada lembar bulat harus menjadi `modal_pecahan` dengan `lot_id` asal, atau dialihkan eksplisit dengan `modal_dialihkan_dari_lot_id`.
5. **Jika `lembar_sesudah > 0`:** update `lembar_awal = lembar_sesudah`, `lembar_sisa = lembar_sesudah`, `modal_sisa = modal_sesudah`, `harga_net = round(modal_sesudah / lembar_sesudah, 4)`.
6. **Jika `lembar_sesudah = 0`:** pertahankan baris lot dengan `lembar_sisa=0`, `modal_sisa=0`, `harga_net=0`; jangan mengubah `lembar_awal` ke 0 (check `lembar_awal > 0`). Seluruh modalnya menjadi `modal_pecahan` atau dialihkan.
7. **Jika hasil per lot sama dengan kuantitas teoritis (tidak ada pecahan):** modal lot tidak berubah; hanya kuantitas dan harga per lembar yang berubah.
8. **Jika ada pecahan yang diuangkan:** keluarkan `modal_pecahan` dari lot, catat di allocation, dan jangan membuat realized sampai harga kompensasi tersedia.
9. **Jika aturan aksi tidak diketahui:** status `perlu_konfirmasi`; jangan memproses diam-diam.
10. **Verifikasi:** `sum(modal_sebelum) = sum(modal_sesudah) + sum(modal_pecahan) + sum(modal_dialihkan)` untuk setiap aksi/broker, dengan toleransi pembulatan Rp0,01.

**Tie-break largest remainder:** `(tanggal_beli, sumber_prioritas, sumber_seq, lot_id)`. Jangan memakai UUID acak tanpa urutan deterministik.

**Contoh T29 (reverse 5:1, lot 3 dan 7 lembar):** total teoritis 2,0 lembar; hasil 2 lembar. Lot 3 lembar → 1 lembar (modal 300), lot 7 lembar → 1 lembar (modal 700); total modal 1.000; avg cost gabungan 500; provenance tetap 300/700. Tidak ada modal mengambang.

**Contoh T25 (101 lembar, reverse 5:1):** 20 lembar bulat + 0,2 lembar pecahan. `modal_pecahan` dihitung dari 0,2/20,2 bagian modal; status `menunggu_harga`; tidak ada realized fiktif.

**Larangan:** jangan membuat lot baru per hasil split; jangan mengubah transaksi historis; jangan memindahkan modal ke lot lain tanpa mencatat `modal_dialihkan_dari_lot_id`.

---

## 18.6 Cash compensation persisten (V-4)

### 18.6.1 Alur

1. User mencatat aksi split/reverse split.
2. Replay membuat `aksi_korporasi_lot_allocations` untuk setiap lot, termasuk `kuantitas_pecahan` dan `modal_pecahan`.
3. Jika `aksi_korporasi_kompensasi` untuk aksi+broker belum ada:
   - status allocation = `menunggu_harga`;
   - **tidak ada** baris `realized_korporasi`;
   - tampilan menunjukkan entitlement pecahan dan nilai pending.
4. User mengisi harga kompensasi resmi lewat `rpc_input_kompensasi` (definer).
5. Replay berikutnya:
   - hitung `nilai_kompensasi = round(kuantitas_pecahan * harga, 2)`;
   - `realized_pl = round(nilai_kompensasi - modal_pecahan, 2)`;
   - insert `realized_korporasi` per lot;
   - status allocation = `selesai`.
6. Kas masuk dicatat di `arus_dana` tipe `koreksi`, arah `masuk`, `kode_saham`, `referensi_id = aksi_korporasi_id`, `metadata = {"jenis":"cash_compensation", ...}`. **Jangan** membuat kas dari dalam replay; RPC yang mengelola kas agar idempoten.

### 18.6.2 RPC input

```sql
public.rpc_input_kompensasi(
  p_aksi_id uuid,
  p_sekuritas_id uuid,
  p_harga numeric,
  p_tanggal date,
  p_bukti text default null,
  p_client_request_id text default null
) returns jsonb
```

Validasi: aksi dan broker milik `auth.uid()`; harga > 0; tanggal wajar; pecahan > 0; tidak ada duplikat (unique aksi+broker). Jika sudah ada, update harga dan tanggal, lalu replay; jangan membuat baris kas ganda.

### 18.6.3 Agregasi realized

`posisi_saham.realized_pl` = `sum(jual_lot_allocations.realized_pl)` + `sum(realized_korporasi.realized_pl)`. Laporan `rpc_realized_pl_periode` harus menyertakan komponen ini atau menampilkan tab terpisah; jangan menyembunyikannya.

### 18.6.4 Larangan

- Jangan menyimpan `harga_cash_compensation` di tabel hasil replay.
- Jangan menghitung realized saat harga belum ada.
- Jangan memakai `harga_net = avg_cost` untuk mengisi modal pecahan.
- Jangan menghapus `aksi_korporasi_kompensasi` saat replay; itu input user.

## 18.7 Fee, harga net, dan cash ledger — satu rumus (V-2)

### 18.7.1 Helper immutable

```sql
create or replace function public.fn_harga_net_beli(
  p_harga numeric,
  p_fee_pct numeric
) returns numeric
language sql
immutable
strict
set search_path = ''
as $$
  select round(p_harga * (1 + p_fee_pct), 4);
$$;

create or replace function public.fn_harga_net_jual(
  p_harga numeric,
  p_fee_pct numeric
) returns numeric
language sql
immutable
strict
set search_path = ''
as $$
  select round(p_harga * (1 - p_fee_pct), 4);
$$;
```

Replay, RPC, dan `v_cash_ledger` **wajib** memakai helper ini. Jangan menulis ulang ekspresi dengan pembulatan berbeda.

### 18.7.2 Cash ledger

```sql
create or replace view public.v_cash_ledger
with (security_invoker = true) as
select a.user_id, a.sekuritas_id, a.tanggal,
       case when a.arah = 'masuk' then a.jumlah else -a.jumlah end as amount,
       'arus_dana'::text as sumber, a.id as referensi_id
from public.arus_dana a

union all
select t.user_id, t.sekuritas_id, t.tanggal,
       -round(t.lembar * public.fn_harga_net_beli(t.harga, t.fee_pct), 2),
       'beli'::text, t.id
from public.transaksi t
where t.tipe = 'beli'

union all
select t.user_id, t.sekuritas_id, t.tanggal,
       round(t.lembar * public.fn_harga_net_jual(t.harga, t.fee_pct), 2),
       'jual'::text, t.id
from public.transaksi t
where t.tipe = 'jual'

union all
select d.user_id, d.sekuritas_id, d.tanggal_bayar,
       d.total_bersih, 'dividen'::text, d.id
from public.dividen d
where d.tipe = 'tunai'

union all
select tr.user_id, tr.sekuritas_asal, tr.tanggal,
       -tr.biaya, 'transfer_biaya'::text, tr.id
from public.transfer_saham tr
where tr.biaya > 0;
```

**Aturan:** `arus_dana` tidak boleh mencatat beli/jual/dividen tunai/biaya transfer; itu double count. Kas kompensasi memakai `koreksi` dengan `metadata.jenis='cash_compensation'`.

### 18.7.3 Fee trigger

`transaksi.fee_pct` tetap `NOT NULL` tanpa default. RPC mengisi fee; trigger `BEFORE INSERT` menjadi pertahanan terakhir:

- Jika `NEW.fee_pct IS NULL`:
  - `sumber_beli='hmetd'` → 0;
  - `tipe='beli'` → `sekuritas.fee_beli` fallback `profiles.fee_default_beli`;
  - `tipe='jual'` → `sekuritas.fee_jual` fallback `profiles.fee_default_jual`.
- Jika `NEW.fee_pct` tidak null, jangan ganti (fee aktual historis).
- Pada `UPDATE`, jangan mengganti fee karena default broker berubah.
- Validasi `0 <= fee_pct <= 0.05`; di luar itu raise.
- Jika `auth.uid()` tidak null dan `NEW.user_id <> auth.uid()`, raise `FORBIDDEN`.
- Validasi broker milik user; composite FK adalah lapisan kedua.

### 18.7.4 Rekonsiliasi pembulatan

- `realized_pl` per alokasi memakai `modal_keluar` (rupiah) dan `proceeds` (rupiah), bukan selisih harga per lembar.
- `rpc_rekonsiliasi` menghitung selisih kumulatif antara `sum(realized_pl)` dan `sum(proceeds - modal_keluar)`; target 0 atau ≤ Rp0,01 per transaksi.
- Jangan menutupi selisih dengan mengubah `modal_sisa` atau cost basis.

---

## 18.8 RLS, grant, dan security matrix (V-1, V-8)

### 18.8.1 Matriks tabel

| Tabel | Select | Insert | Update | Delete | Penulis |
|---|---|---|---|---|---|
| `profiles` | ✅ auth | trigger | ✅ auth | cascade auth | user/trigger |
| `sekuritas` | ✅ auth | ✅ auth | ✅ auth | ✅ auth (guard) | user |
| `arus_dana` | ✅ auth | ✅ auth | ✅ auth | ✅ auth | user |
| `watchlist` | ✅ auth | ✅ auth | ✅ auth | ✅ auth | user |
| `harga_manual` | ✅ auth | ✅ auth | ✅ auth | ✅ auth | user |
| `reminder_dismissed` | ✅ auth | ✅ auth | ✅ auth | ✅ auth | user |
| `notifikasi` | ✅ auth | ❌ | ✅ auth | ✅ auth | definer |
| `transaksi` | ✅ auth | ❌ | ❌ | ❌ | RPC definer |
| `transfer_saham` | ✅ auth | ❌ | ❌ | ❌ | RPC definer |
| `dividen` | ✅ auth | ❌ | ❌ | ❌ | RPC definer |
| `aksi_korporasi` | ✅ auth | ❌ | ❌ | ❌ | RPC definer |
| `aksi_korporasi_kompensasi` | ✅ auth | ❌ | ❌ | ❌ | RPC definer |
| `rencana_trading` | ✅ auth | ❌ | ❌ | ❌ | RPC definer |
| `import_batches` | ✅ auth | ❌ | ❌ | ❌ | RPC definer |
| `posisi_lots` | ✅ auth | ❌ | ❌ | ❌ | replay |
| `jual_lot_allocations` | ✅ auth | ❌ | ❌ | ❌ | replay |
| `transfer_lot_allocations` | ✅ auth | ❌ | ❌ | ❌ | replay |
| `aksi_korporasi_lot_allocations` | ✅ auth | ❌ | ❌ | ❌ | replay |
| `realized_korporasi` | ✅ auth | ❌ | ❌ | ❌ | replay |
| `posisi_saham` | ✅ auth | ❌ | ❌ | ❌ | replay |
| `snapshot_portofolio` | ✅ auth | ❌ | ❌ | ❌ | snapshot |
| `log_perubahan` | ✅ auth | ❌ | ❌ | ❌ | trigger |
| `saham` | ✅ auth | ❌ | ❌ | ❌ | service |
| `harga_harian` | ✅ auth | ❌ | ❌ | ❌ | service |
| `benchmark_ihsg` | ✅ auth | ❌ | ❌ | ❌ | service |
| `hari_bursa` | ✅ auth | ❌ | ❌ | ❌ | service |
| `sync_log` | ❌ | ❌ | ❌ | ❌ | service |

### 18.8.2 Grant/revoke eksplisit

```sql
-- Tidak ada akses anon ke objek publik.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;

-- RPC-only: baca boleh, tulis tidak.
revoke insert, update, delete on
  public.transaksi, public.transfer_saham, public.dividen,
  public.aksi_korporasi, public.aksi_korporasi_kompensasi,
  public.rencana_trading, public.import_batches
from authenticated;

-- Derived: baca saja.
revoke insert, update, delete on
  public.posisi_lots, public.jual_lot_allocations,
  public.transfer_lot_allocations, public.aksi_korporasi_lot_allocations,
  public.realized_korporasi, public.posisi_saham,
  public.snapshot_portofolio, public.log_perubahan
from authenticated;

-- Shared: baca saja.
revoke insert, update, delete on
  public.saham, public.harga_harian, public.benchmark_ihsg, public.hari_bursa
from authenticated;

-- Direct-write: pastikan grant ada.
grant select, insert, update, delete on
  public.sekuritas, public.arus_dana, public.watchlist,
  public.harga_manual, public.reminder_dismissed
to authenticated;

grant select, update, delete on public.notifikasi to authenticated;
grant select, update on public.profiles to authenticated;

-- View tidak boleh dibaca anon.
revoke all on public.v_cash_ledger, public.v_posisi_total from anon;
grant select on public.v_cash_ledger, public.v_posisi_total to authenticated;
```

**Catatan:** `revoke all on all tables` juga mencabut `SELECT`; tambahkan `grant select` untuk tabel yang perlu dibaca. Jangan mengandalkan grant default Supabase.

### 18.8.3 Pola fungsi definer

```sql
create or replace function public.rpc_transaksi_simpan(...)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.'
    );
  end if;

  if not exists (
    select 1 from public.sekuritas s
    where s.user_id = v_user and s.id = p_sekuritas_id
  ) then
    return jsonb_build_object(
      'ok', false, 'error_code', 'NOT_FOUND',
      'message', 'Broker tidak ditemukan.'
    );
  end if;

  -- validasi, idempotency, insert/update, tangkap OVERSELL
  ...
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.rpc_transaksi_simpan(...) from public, anon;
grant execute on function public.rpc_transaksi_simpan(...) to authenticated;
```

**Larangan definer:** jangan memakai `search_path` default; jangan menerima `p_user`; jangan menampilkan `SQLERRM` mentah; jangan memberi execute ke `public`.

### 18.8.4 Matriks RPC

| RPC | Mode | Menulis | Catatan |
|---|---|---|---|
| `rpc_ringkasan_dashboard` | invoker | — | RLS |
| `rpc_portofolio_detail` | invoker | — | RLS |
| `rpc_grafik_pertumbuhan` | invoker | — | RLS |
| `rpc_perbandingan_broker` | invoker | — | RLS |
| `rpc_realized_pl_periode` | invoker | — | RLS |
| `rpc_win_rate_per_alasan` | invoker | — | RLS |
| `rpc_skor_disiplin` | invoker | — | RLS |
| `rpc_validasi_transaksi` | invoker | — | RLS |
| `rpc_validasi_transfer` | invoker | — | RLS |
| `rpc_validasi_split` | invoker | — | RLS |
| `rpc_pelajaran_saat_jual` | invoker | — | RLS |
| `rpc_rekonsiliasi` | invoker | — | read-only |
| `rpc_export_json` | invoker | — | read-only |
| `rpc_export_csv` | invoker | — | read-only |
| `rpc_input_harga_manual` | invoker | `harga_manual` | direct-write table |
| `rpc_transaksi_simpan` | definer | `transaksi` | validasi + replay |
| `rpc_transaksi_hapus` | definer | `transaksi` | tangkap oversell |
| `rpc_transfer_simpan` | definer | `transfer_saham` | validasi + replay |
| `rpc_transfer_hapus` | definer | `transfer_saham` | tangkap oversell |
| `rpc_dividen_simpan` | definer | `dividen` | Phase 2 |
| `rpc_dividen_hapus` | definer | `dividen` | Phase 2 |
| `rpc_aksi_korporasi_simpan` | definer | `aksi_korporasi` | Phase 2 |
| `rpc_aksi_korporasi_hapus` | definer | `aksi_korporasi` | Phase 2 |
| `rpc_input_kompensasi` | definer | `aksi_korporasi_kompensasi` | Phase 2 |
| `rpc_rencana_simpan` | definer | `rencana_trading` | Phase 2 |
| `rpc_evaluasi_rencana` | definer | `rencana_trading` | Phase 2 |
| `rpc_impor_transaksi` | definer | `transaksi` + batch | Phase 2 |
| `rpc_reminder_cerdas` | definer | `notifikasi` | Phase 2 |
| `rpc_bangun_ulang_snapshot` | definer | `snapshot_portofolio` | Phase 1 |

## 18.9 Kontrak RPC delta (V-1, V-8, V-9)

### 18.9.1 Format respons mutasi

Semua RPC mutasi mengembalikan `jsonb`:

```json
{
  "ok": true,
  "id": "uuid",
  "warnings": [],
  "error_code": null,
  "message": null
}
```

Error user tidak memakai exception mentah:

```json
{
  "ok": false,
  "id": null,
  "error_code": "OVERSELL",
  "message": "Jual 300 lembar, tersedia 200 lembar BBRI per 2026-12-13.",
  "warnings": []
}
```

Kode: `VALIDATION_ERROR`, `OVERSELL`, `TRANSFER_INSUFFICIENT`, `SPLIT_FRACTIONAL`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`, `DUPLICATE_REQUEST`.

### 18.9.2 RPC Phase 1

```sql
rpc_transaksi_simpan(
  p_id uuid default null,
  p_tanggal date,
  p_kode text,
  p_tipe text,
  p_sekuritas_id uuid,
  p_lembar integer,
  p_harga numeric,
  p_fee_pct numeric default null,
  p_sumber_beli text default 'pasar',
  p_alasan_kategori text default null,
  p_alasan_detail text default null,
  p_catatan text default null,
  p_rencana_id uuid default null,
  p_client_request_id text default null
) returns jsonb
```

Aturan:

- `p_id` null = insert; tidak null = update.
- `auth.uid()` wajib; broker, rencana, dan transaksi harus milik user.
- `p_tanggal <= (now() at time zone 'Asia/Jakarta')::date`; tolak masa depan.
- `p_lembar > 0`, `p_harga > 0`, `p_fee_pct` 0–0.05.
- `p_fee_pct` null → fee broker sesuai tipe; HMETD → 0.
- `p_sumber_beli` hanya untuk beli; jual memakai default `pasar`.
- Idempotency: jika `p_client_request_id` sudah ada untuk user, kembalikan `id` yang sama dengan `ok=true` dan `warnings=["DUPLICATE_REQUEST"]`; jangan insert kedua.
- Insert/update memicu replay; tangkap `OVERSELL` dan kembalikan `ok=false`.
- Jangan mengembalikan detail SQL/stack trace.

```sql
rpc_transaksi_hapus(p_id uuid) returns jsonb
```

- Validasi ownership; delete; replay; jika replay gagal (menyebabkan oversell), rollback dan kembalikan `ok=false` dengan pesan.
- Jangan menghapus transaksi yang terikat batch impor tanpa membatalkan batch.

```sql
rpc_transfer_simpan(
  p_id uuid default null,
  p_tanggal date,
  p_kode text,
  p_sekuritas_asal uuid,
  p_sekuritas_tujuan uuid,
  p_lembar integer,
  p_biaya numeric default 0,
  p_catatan text default null,
  p_client_request_id text default null
) returns jsonb
```

- Broker asal ≠ tujuan; keduanya milik user; saham dikenal; lembar > 0; biaya ≥ 0; tanggal tidak masa depan.
- Idempotency sama seperti transaksi.
- Tangkap `TRANSFER_INSUFFICIENT`.

```sql
rpc_transfer_hapus(p_id uuid) returns jsonb
```

- Hapus transfer; replay; jika jual di broker tujuan menjadi tidak valid, rollback dan jelaskan.

```sql
rpc_bangun_ulang_snapshot() returns jsonb
```

- Definer; baca `profiles.snapshot_usang_sejak`.
- Jika null, kembalikan `{ok:true, rebuilt:0}`.
- Loop tanggal dari penanda sampai hari ini (maks 365 hari per panggilan), panggil `fn_snapshot_harian`.
- Kosongkan penanda setelah sukses.
- Kembalikan `{ok, rebuilt, dari, sampai, warnings}`.

### 18.9.3 RPC baca yang berubah

- `rpc_validasi_transfer` mengembalikan `lembar_tersedia`, `lembar_ditransfer`, `rincian_fifo[].lembar`, bukan `lot_*`.
- `rpc_realized_pl_periode` menambahkan `total_realized_korporasi` dan `total_realized_gabungan`; `total_realized` tetap realized jual.
- `rpc_rekonsiliasi` menambahkan temuan `modal_sisa`, `modal_keluar`, `realized_korporasi`, `aksi_korporasi_lot_allocations`, dan ownership.
- `rpc_export_json` mengembalikan `schema_version="3.3"` dan manifest lengkap (§18.11).

### 18.9.4 Idempotency

- `transaksi`: `client_request_id` sudah ada.
- `transfer_saham`, `dividen`, `aksi_korporasi`, `arus_dana`: kolom baru §18.2.2.
- Jika request duplikat, RPC mengembalikan baris yang sudah ada; bukan error 500.
- `import_batches` tetap memakai `idempotency_key`.

---

## 18.10 Satuan dan format (V-9)

1. **Database dan RPC selalu `lembar`.** Tidak ada field `lot` di JSON RPC.
2. UI boleh menampilkan lot: `lot = lembar / 100`; input default lot, bisa ganti ke lembar untuk odd lot.
3. Contoh yang benar:
   - `lembar_tersedia: 500`, `lembar_ditransfer: 300`, `rincian_fifo[].lembar: 200`.
   - Bukan `lot_ditransfer: 3` yang ambigu.
4. `harga`, `harga_net`, `avg_cost` selalu per lembar.
5. `fee_pct` disimpan desimal (`0.0015`); UI menampilkan persen (`0,15%`).
6. `realized_pl`, `total_modal_beli`, `nilai_porto`, `nilai_kas` Rupiah 2 desimal; `harga_net` 4 desimal.
7. Format tanggal `YYYY-MM-DD` di API; UI `id-ID`.

---

## 18.11 Backup dan restore lengkap (V-7)

### 18.11.1 Manifest export

| Tabel | Sertakan | Restore order | Catatan |
|---|---|---:|---|
| `profiles` | ✅ | 2 | `user_id` diremap |
| `saham` | ✅ | 1 | Master kode; wajib sebelum transaksi |
| `sekuritas` | ✅ | 3 | Broker |
| `import_batches` | ✅ | 4 | Batch |
| `rencana_trading` | ✅ | 5 | Phase 2 |
| `transaksi` | ✅ | 6 | Event |
| `arus_dana` | ✅ | 7 | Kas |
| `dividen` | ✅ | 8 | Phase 2 |
| `aksi_korporasi` | ✅ | 9 | Phase 2 |
| `aksi_korporasi_kompensasi` | ✅ | 10 | Input Phase 2 |
| `transfer_saham` | ✅ | 11 | Phase 1 |
| `watchlist` | ✅ | 12 | Phase 2 |
| `harga_manual` | ✅ | 13 | Harga user |
| `harga_harian` | ✅ | 14 | EOD shared |
| `benchmark_ihsg` | ✅ | 15 | IHSG |
| `hari_bursa` | ✅ | 16 | Kalender |
| `notifikasi` | ⬜ opsional | 17 | Boleh kosong |
| `reminder_dismissed` | ⬜ opsional | 18 | Boleh kosong |
| `log_perubahan` | ⬜ opsional | 19 | Audit |
| `sync_log` | ⬜ opsional | 20 | Diagnostik |
| `posisi_lots` | ❌ | — | Rebuild replay |
| `jual_lot_allocations` | ❌ | — | Rebuild replay |
| `transfer_lot_allocations` | ❌ | — | Rebuild replay |
| `aksi_korporasi_lot_allocations` | ❌ | — | Rebuild replay |
| `realized_korporasi` | ❌ | — | Rebuild replay |
| `posisi_saham` | ❌ | — | Rebuild replay |
| `snapshot_portofolio` | ❌ | — | Rebuild snapshot |

**Alasan `saham`, harga, benchmark, dan kalender wajib:** tanpa itu, restore ke project baru bisa gagal FK untuk kode di luar seed, dan snapshot/TWR historis tidak dapat direproduksi.

### 18.11.2 Restore

1. Backup production/local sebelum restore.
2. Siapkan project kosong; jalankan semua migration v3.3.
3. Buat satu user auth dengan email yang sama.
4. Set `app.restore='on'`.
5. Insert tabel sumber sesuai urutan; ganti `user_id` lama dengan user baru; gunakan `OVERRIDING SYSTEM VALUE` untuk `id`, `seq`, `created_at`.
6. `setval` semua sequence ke maksimum.
7. Jalankan `fn_recompute_user(p_user)`.
8. Bangun snapshot historis dari tanggal transaksi pertama (batched, maks 365 hari/panggilan).
9. Verifikasi:
   - jumlah transaksi/arus/dividen/transfer/split = backup;
   - `posisi_saham` = hasil replay;
   - `sum(modal_sisa)` = `total_modal_beli`;
   - realized jual + realized korporasi = laporan;
   - saldo kas = `v_cash_ledger`;
   - tidak ada baris lintas user.
10. `set app.restore='off'`; simpan log restore.

### 18.11.3 Shape `rpc_export_json`

```json
{
  "schema_version": "3.3",
  "exported_at": "2026-12-13T10:00:00+07:00",
  "tables": {
    "saham": [],
    "sekuritas": [],
    "transaksi": [],
    "arus_dana": [],
    "transfer_saham": [],
    "harga_harian": [],
    "benchmark_ihsg": [],
    "hari_bursa": [],
    "profiles": [],
    "catatan": "posisi_lots dan tabel turunan tidak diexport; dibangun ulang saat restore."
  }
}
```

Jangan menyertakan service key, token, password hash, atau data auth.

## 18.12 Test matrix — perbaikan dan tambahan (V-10)

### 18.12.1 Perbaikan test yang ada

| Isu | Keputusan v3.3 |
|---|---|
| T10 punya dua ekspektasi (77,00 dan 81,00) | **Kanonik: 77,00** untuk skenario 4 dari 5 hari on-time. 81,00 hanya berlaku jika skenario diubah menjadi 5/5 on-time; jangan mencampur keduanya dalam satu test. |
| T33 duplikat | Pertahankan **satu** T33 (yang menguji snapshot idempoten). Nomor setelahnya tidak digeser; cukup hapus duplikat dan catat di changelog test. |
| T29–T32 tidak berurutan | Urutkan ulang: T29 reverse split pecahan, T30 split rasio besar (`exp(sum(ln()))`), T31 split dengan lot lintas broker, T32 reverse split tanpa pecahan. Isi assertion tidak berubah selain penyesuaian `modal_sisa`. |
| T29–T32 memakai kolom lama | Ganti `harga_cash_compensation` di tabel hasil replay dengan `aksi_korporasi_kompensasi.harga`; ganti `lot_tujuan_id` dengan `lot_id` in-place. |
| Test fee memakai ekspresi ad hoc | Semua test fee wajib memanggil `fn_harga_net_beli`/`fn_harga_net_jual`. |

### 18.12.2 Test baru v3.3

**T44 — Hybrid write path ditegakkan.**

- Sebagai `authenticated`, `insert into transaksi ...` lewat PostgREST/SQL harus gagal `permission denied`.
- `insert into arus_dana ...` dengan `user_id = auth.uid()` harus berhasil.
- `insert into notifikasi ...` sebagai user harus gagal; insert lewat fungsi definer berhasil.
- `update posisi_lots ...` sebagai user harus gagal.
- RPC `rpc_transaksi_simpan` berhasil menulis `transaksi` dan memicu replay.
- **Lulus jika:** semua grant/revoke §18.8.2 terbukti, bukan hanya RLS.

**T45 — `modal_sisa` otoritatif pada jual parsial.**

- Beli 300 lembar @1.000, fee 0,15% → modal lot = 300.450,00.
- Jual 100 lembar @1.100, fee 0,25% → `modal_keluar` = 100.150,00; `realized_pl` = 109.725,00 − 100.150,00 = 9.575,00.
- Sisa lot: `lembar_sisa=200`, `modal_sisa=200.300,00`, `harga_net=1.001,5000`.
- `posisi_saham.total_modal_beli` = 200.300,00.
- **Lulus jika:** tidak ada selisih pembulatan > Rp0,01 dan `harga_net` konsisten dengan `modal_sisa/lembar_sisa`.

**T46 — Transfer dua kaki mempertahankan modal dan provenance.**

- Dua lot di broker A: L1 100 lembar modal 100.000 (beli lebih dulu), L2 100 lembar modal 120.000.
- Transfer 150 lembar A→B.
- Broker A: L1 habis (0/0), L2 sisa 50 lembar modal 60.000.
- Broker B: lot baru 100 lembar modal 100.000 (tanggal beli = L1), lot baru 50 lembar modal 60.000 (tanggal beli = L2).
- Jual berikutnya di B harus mengonsumsi lot hasil transfer L1 lebih dulu.
- **Lulus jika:** total modal A+B sebelum = sesudah (220.000), `realized_pl` tidak berubah, dan `transfer_lot_allocations` mencatat dua baris.

**T47 — Split in-place, bukan lot turunan.**

- Beli 100 lembar @1.000 (modal 100.000), split 1:2.
- Setelah replay: **satu** baris `posisi_lots` dengan `id` sama, `lembar_awal=200`, `lembar_sisa=200`, `modal_sisa=100.000`, `harga_net=500,0000`.
- `aksi_korporasi_lot_allocations` mencatat `lembar_sebelum=100`, `lembar_sesudah=200`, `modal_sebelum=100.000`, `modal_sesudah=100.000`.
- **Lulus jika:** jumlah baris lot tidak bertambah dan `unique(transaksi_beli_id)` tetap valid.

**T48 — Reverse split pecahan menunggu harga kompensasi.**

- Beli 101 lembar @1.000 (modal 101.000), reverse split 5:1 → 20 lembar bulat + 0,2 pecahan.
- Tanpa `aksi_korporasi_kompensasi`: allocation `status='menunggu_harga'`, `realized_korporasi` kosong, `posisi_saham.realized_pl` tidak berubah.
- Input kompensasi @50 → `nilai_kompensasi=10,00`; `modal_pecahan=1.000,00`; `realized_pl=−990,00`.
- `posisi_saham.realized_pl` = −990,00 dan `total_modal_beli` = 100.000,00 (20 lembar × 5.000).
- **Lulus jika:** tidak ada realized sebelum harga ada, dan input harga dua kali tidak membuat baris kas ganda.

**T49 — Composite ownership menolak lintas user.**

- User B mencoba `insert into transaksi (user_id, sekuritas_id, ...)` memakai `sekuritas_id` milik user A, baik lewat RPC, SQL langsung dengan role `authenticated`, maupun `service_role`.
- Semua percobaan gagal dengan FK/validasi.
- Hapus broker A yang masih dipakai `transaksi`/`arus_dana` harus gagal `restrict`, bukan menghapus data.
- **Lulus jika:** tidak ada baris tersisa setelah percobaan, dan `rpc_rekonsiliasi` tidak menemukan baris lintas user.

**T50 — Determinisme replay dan cutoff snapshot.**

- Jalankan `fn_recompute_user` dua kali berturut-turut; hash tabel hasil harus identik.
- Catat `posisi_saham` per 2026-06-30; jalankan `fn_replay_core(user, '2026-06-30')`; hasil harus sama dengan snapshot historis yang tersimpan.
- Tambah transaksi bertanggal 2026-07-01; replay cutoff 2026-06-30 tidak boleh berubah.
- **Lulus jika:** urutan event `(tanggal, prioritas, seq)` menghasilkan keluaran stabil tanpa memakai `created_at`.

**T51 — Backup/restore round-trip lengkap.**

- Export memuat `saham`, `sekuritas`, `transaksi`, `arus_dana`, `transfer_saham`, `harga_harian`, `benchmark_ihsg`, `hari_bursa`, `profiles`.
- Restore ke project kosong: jumlah baris sumber sama, `posisi_saham` hasil replay sama dengan sebelum backup, snapshot historis dapat dibangun ulang.
- Saldo kas = `v_cash_ledger`; `modal_disetor` = setoran − penarikan.
- **Lulus jika:** semua invariant §18.4.10 terpenuhi dan tidak ada baris lintas user.

**T52 — Idempotency mutasi.**

- Panggil `rpc_transaksi_simpan` dua kali dengan `client_request_id` sama → `ok=true`, `id` sama, hanya satu baris `transaksi`.
- Ulangi untuk `rpc_transfer_simpan`, `rpc_input_kompensasi`, dan insert `arus_dana` langsung (unique index parsial).
- `rpc_transaksi_hapus` dua kali → panggilan kedua `ok=false` dengan `NOT_FOUND`, bukan error 500.
- **Lulus jika:** tidak ada duplikat baris dan tidak ada replay ganda yang mengubah posisi.

### 18.12.3 Aturan menjalankan test

1. Test SQL dijalankan pada Supabase lokal dengan role nyata (`authenticated`, `anon`, `service_role`), bukan hanya `postgres`.
2. Setiap test membuat data dengan `user_id` berbeda-beda dan membersihkan dirinya sendiri.
3. Test replay wajib membandingkan tabel final, bukan hanya return value RPC.
4. Test yang gagal karena implementasi belum ada ditandai `SKIP`, bukan `PASS`.
5. Laporan test mencantumkan versi spec (`3.3`) dan commit hash migration.

## 18.13 Fase 1 inti dan urutan migration

### 18.13.1 Ruang lingkup Fase 1

**Diimplementasikan penuh (UI + RPC + test):**

- Auth email/password, onboarding profil, seed broker awal.
- CRUD `sekuritas` (broker) dengan guard hapus.
- `transaksi` beli/jual via RPC, replay FIFO otomatis.
- `transfer_saham` dua kaki via RPC.
- `arus_dana` direct-write + `modal_disetor` terjaga trigger.
- `v_cash_ledger`, saldo kas per broker dan total.
- `posisi_saham`, `posisi_lots`, halaman portofolio.
- Dashboard ringkas dan laporan realized sederhana.
- `harga_manual` dan `rpc_input_harga_manual`.
- `snapshot_portofolio` + `rpc_bangun_ulang_snapshot`.
- Backup/restore sesuai §18.11.

**Schema dibuat, fitur ditunda (Fase 2):**

- `dividen`, `aksi_korporasi`, `aksi_korporasi_kompensasi`, `aksi_korporasi_lot_allocations`, `realized_korporasi`.
- `rencana_trading` dan skor disiplin.
- `import_batches`.
- `watchlist`, `notifikasi`, `reminder_dismissed`.
- PWA offline, cron, Sentry.

**Alasan schema Phase 2 tetap dibuat di Fase 1:** replay dan FK bergantung pada tabel tersebut. Replay harus berjalan benar saat tabel kosong, dan migration tidak boleh dipecah ulang hanya karena fitur UI menyusul. RPC Phase 2 tidak wajib ada; jika dibuat, wajib mengikuti §18.8.4.

### 18.13.2 Urutan migration database baru

| # | File | Isi |
|---:|---|---|
| 1 | `001_extensions.sql` | `pgcrypto`, schema `public`, konfigurasi dasar. |
| 2 | `002_schema_core.sql` | `profiles`, `saham`, `sekuritas`, `rencana_trading`, `import_batches`, `transaksi`, `posisi_lots`, `jual_lot_allocations`, `posisi_saham` — **dengan kolom v3.3**. |
| 3 | `003_schema_support.sql` | `arus_dana`, `transfer_saham`, `transfer_lot_allocations`, `dividen`, `aksi_korporasi`, `aksi_korporasi_kompensasi`, `aksi_korporasi_lot_allocations`, `realized_korporasi`, `snapshot_portofolio`, `harga_manual`, `harga_harian`, `benchmark_ihsg`, `hari_bursa`, `watchlist`, `notifikasi`, `reminder_dismissed`, `log_perubahan`, `sync_log`. |
| 4 | `004_constraints.sql` | Candidate key + composite FK §18.2.6. |
| 5 | `005_helpers.sql` | `fn_harga_net_beli`, `fn_harga_net_jual`, `fn_update_modal_disetor`, trigger audit. |
| 6 | `006_replay.sql` | `fn_replay_core`, `fn_recompute_user`, `fn_snapshot_harian`, trigger replay statement-level. |
| 7 | `007_views.sql` | `v_cash_ledger`, `v_posisi_total`, view dashboard. |
| 8 | `008_rpc_phase1.sql` | RPC Phase 1 + `revoke/grant execute`. |
| 9 | `009_rls_grants.sql` | Policy RLS + `revoke all` + grant tabel §18.8.2. |
| 10 | `010_seed_master.sql` | Seed `saham` minimal, `hari_bursa`, placeholder `benchmark_ihsg`. |

**Aturan urutan:** grant dan RLS dijalankan setelah semua objek ada; view setelah helper; composite FK setelah semua tabel; seed setelah constraint. Jangan membuat migration tambalan bernomor `011_fix_*` untuk hal yang seharusnya sudah benar di 002–004.

### 18.13.3 Urutan implementasi yang diizinkan

1. Schema, constraint, seed, dan pemeriksaan ownership.
2. Helper fee/kas + replay + test SQL T44, T45, T46, T49, T50.
3. RPC transaksi dan transfer + T52.
4. Cash ledger, posisi, dashboard read-only.
5. Harga manual, snapshot, backup/restore + T51.
6. UI: onboarding, broker, transaksi, portofolio, kas, laporan.
7. Baru setelah itu: evaluasi Fase 2.

**Gerbang keras:** tidak ada halaman yang menampilkan angka sebelum test FIFO, transfer, dan replay lulus di database nyata. UI hanya memformat; tidak menghitung ulang posisi.

### 18.13.4 Definition of Done Fase 1

- Semua migration berjalan dari database kosong tanpa error.
- Test T1–T28, T34–T52 lulus; test Phase 2 ditandai `SKIP` dengan alasan.
- `rpc_rekonsiliasi` bersih: tanpa oversell, tanpa modal negatif, tanpa baris lintas user.
- Backup lalu restore ke project kosong menghasilkan posisi dan kas identik.
- Tidak ada service key di bundle frontend.
- Tidak ada perhitungan FIFO/fee/kas di TypeScript.
- Dokumentasi pengguna singkat tersedia dalam bahasa Indonesia.

---

## 18.14 Delta prompt pack implementasi

Setiap prompt coding yang diturunkan dari spec ini wajib memuat preamble berikut:

```text
Baca docs/SPEC.md versi 3.3, khususnya §18. Patuhi hybrid write path §18.1.
Jangan menulis langsung ke tabel RPC-only. Jangan menghitung FIFO/fee/kas di frontend.
Gunakan composite ownership FK §18.2.6. Setiap RPC definer memakai auth.uid(),
search_path='', validasi ownership, dan grant hanya ke authenticated.
Sertakan migration, RLS/ grant, dan test SQL untuk setiap perubahan.
Jangan menyalin blok yang ditandai DEPRECATED v3.3.
```

**Larangan prompt:**

1. "Buat semua fitur sekaligus" — melanggar urutan §18.13.3.
2. "Lewati RLS karena aplikasi hanya untuk satu user" — melanggar P-8 dan §18.8.
3. "Kirim `user_id` dari frontend" — RPC wajib memakai `auth.uid()`.
4. "Hitung posisi di React dari daftar transaksi" — melanggar P-3.
5. "Perbaiki dengan migration tambalan" tanpa memperbarui migration awal.
6. "Anggap test lulus" tanpa output SQL yang dapat diperiksa.

**Template prompt per modul:**

```text
Tugas: <modul>.
Scope: <tabel/RPC yang disentuh>.
Rujukan: SPEC v3.3 §<nomor>.
Keluaran: migration, RPC (jika perlu), policy/grant, test SQL, catatan risiko.
Definisi selesai: <test yang harus lulus>.
Larangan: <daftar larangan di atas>.
```

---

## 18.15 Release gate

### 18.15.1 Gate A — sebelum coding

- [ ] §18 sudah dibaca dan disetujui.
- [ ] ADR P0 (hybrid path, `modal_sisa`, split in-place, kompensasi persisten, ownership) tersimpan di `docs/adr/`.
- [ ] Environment siap: Docker Desktop, Supabase CLI, `psql`, Node, Git.
- [ ] Repo diinisialisasi; `.env.local` masuk `.gitignore`.
- [ ] Tidak ada implementasi UI sebelum gate B lulus.

### 18.15.2 Gate B — sebelum UI

- [ ] Migration 001–010 berjalan bersih pada database kosong.
- [ ] T44, T45, T46, T47, T49, T50 lulus.
- [ ] Tidak ada grant DML ke `authenticated` pada tabel RPC-only dan derived.
- [ ] `rpc_transaksi_simpan` menolak broker milik user lain.
- [ ] Replay deterministik dan idempoten.
- [ ] `rpc_rekonsiliasi` tanpa temuan kritis.

### 18.15.3 Gate C — sebelum Fase 1 dinyatakan selesai

- [ ] T1–T28, T34–T52 lulus; T29–T33 lulus atau `SKIP` dengan alasan Phase 2.
- [ ] Transfer dan jual setelah transfer menghasilkan FIFO yang benar.
- [ ] Backup/restore round-trip (T51) lulus.
- [ ] Snapshot historis dapat dibangun ulang dan cocok dengan cutoff (T50).
- [ ] Saldo kas = `v_cash_ledger` untuk semua broker.
- [ ] Tidak ada rahasia di client; tidak ada `service_role` di browser.
- [ ] Dokumentasi cara pakai dan cara restore tersedia.

**Jika salah satu gate gagal:** berhenti, catat temuan, perbaiki di migration/spec yang benar, lalu ulangi gate. Jangan menambal di UI.

---

## Kesimpulan v3.3

v3.3 tidak mengubah arah produk. Ia menutup celah yang akan meledak saat coding: jalur tulis yang ambigu, modal lot yang tidak utuh, split yang menghasilkan lot palsu, kompensasi kas yang hilang saat replay, dan FK yang tidak menjamin kepemilikan. Dengan §18:

1. **Satu sumber kebenaran finansial** — `modal_sisa` per lot, helper fee tunggal, dan satu mesin replay.
2. **Satu jalur tulis per tabel** — direct-write untuk data sederhana, RPC definer untuk event kompleks, derived read-only.
3. **Kepemilikan tidak bisa dipalsukan** — composite FK dan validasi RPC, bukan hanya RLS.
4. **Split dan kompensasi dapat diaudit** — lot in-place, jejak before/after, harga kompensasi sebagai input persisten.
5. **Backup benar-benar dapat dipulihkan** — master, harga, benchmark, dan kalender ikut; derived dibangun ulang.
6. **Test menjadi kontrak** — T44–T52 mengunci keputusan v3.3 dan mencegah regresi.

Dokumen ini tetap **spesifikasi**, bukan bukti implementasi. Fase 1 dinyatakan selesai hanya setelah migration, test SQL, dan bukti backup/restore ada di repository dan database aktual.

