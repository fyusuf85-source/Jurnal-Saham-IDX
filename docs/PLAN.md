# Rencana Kerja — Jurnal Saham IDX Personal Edition

**Versi target:** 3.3
**Status:** Fase 0 selesai; Fase 1 inti DB berjalan (001–007 lulus PGlite)
**Tanggal:** 13 Desember 2026

## 1. Ringkasan

Aplikasi jurnal trading pribadi, single-user, multi-broker, PWA. Fokus Fase 1: transaksi, FIFO, posisi, transfer, kas, dashboard, laporan, harga manual, snapshot, backup. Semua perhitungan finansial di PostgreSQL; frontend hanya menampilkan.

Rujukan kanonik: `docs/SPEC.md` v3.3, terutama §18.

## 2. Fase

### Fase 0 — Konsolidasi spesifikasi ✅

- [x] Audit v3.2, temuan P0/P1.
- [x] Reparasi encoding arsip.
- [x] §18 Amendemen Kanonik v3.3.
- [x] 5 ADR P0 di `docs/adr/`.
- [x] Rencana kerja dan changelog.
- [ ] Review akhir pengguna atas §18.

**Gate:** spesifikasi disetujui sebelum coding.

### Fase 1 — Inti lokal

**Prasyarat lingkungan (belum terpasang):**

- [ ] Docker Desktop.
- [ ] Supabase CLI.
- [ ] `psql` (atau gunakan `supabase db` sebagai ganti).
- [ ] Git repo + `.gitignore`.

**Langkah implementasi (urutan wajib):**

1. [ ] Inisialisasi proyek: `supabase init`, struktur `supabase/migrations`, `src/`.
2. [x] Migration `001`–`004`: schema core/support + composite ownership (§18.2, §18.13.2). Smoke test PGlite PG17 lulus; verifikasi Supabase lokal menunggu Docker.
3. [x] Migration `005`–`007`: helper fee/kas, replay, view. Lulus PGlite: split/reverse split in-place, largest remainder, pecahan pending, cash compensation, snapshot idempoten.
4. [ ] Migration `008`–`010`: RPC Phase 1, RLS/grant, seed master.
5. [ ] Test SQL: T44, T45, T46, T49, T50 lulus.
6. [ ] Test SQL: T47, T48 (split/kompensasi) lulus atau siap Phase 2.
7. [ ] RPC transaksi/transfer + T52.
8. [ ] Cash ledger, posisi, dashboard read-only.
9. [ ] Harga manual, snapshot, backup/restore + T51.
10. [ ] UI: onboarding, broker, transaksi, portofolio, kas, laporan.
11. [ ] Audit akhir: `rpc_rekonsiliasi`, grant, tidak ada service key di client.

**Gate B (sebelum UI):** migration bersih + test replay/transfer/ownership lulus.
**Gate C (selesai Fase 1):** T1–T28, T34–T52 lulus; backup/restore terbukti.

### Fase 2 — Ditunda

- Rencana trading + skor disiplin.
- Dividen, split UI, kompensasi UI.
- Impor CSV/Excel.
- Watchlist, reminder, notifikasi.
- PWA offline, cloud deploy, cron, monitoring.

## 3. Keputusan yang mengikat

| Topik | Keputusan |
|---|---|
| Jalur tulis | Hybrid; RPC-only untuk event kompleks (ADR-001). |
| Cost basis | `modal_sisa` per lot; satu mesin replay (ADR-002). |
| Split | In-place, tanpa lot turunan (ADR-003). |
| Kompensasi | Input persisten, hasil di `realized_korporasi` (ADR-004). |
| Kepemilikan | Composite FK + restrict (ADR-005). |
| Satuan | Database/RPC `lembar`; UI boleh lot. |
| Backup | Sertakan master, harga, benchmark, kalender; derived rebuild. |

## 4. Risiko aktif

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Docker/Supabase CLI belum ada | Verifikasi Supabase lokal tertunda | Lanjut PGlite untuk SQL; pasang Docker sebelum uji RLS dengan role `authenticated`. |
| Godaan menghitung FIFO di frontend | Angka ganda/tidak konsisten | Gate B; UI hanya format. |
| Migration tambalan | Schema divergen | Perbarui 001–010, bukan file fix baru. |
| Replay mahal saat data besar | Dashboard lambat | Snapshot + index; ukur sebelum optimasi. |
| Test dijalankan sebagai `postgres` | Grant/RLS tidak teruji | Test dengan role `authenticated`/`anon`. |

## 5. Status saat ini

- Spesifikasi v3.3 lengkap dengan §18.
- ADR 001–005 tersedia.
- Git repo aktif; migration 001–007 selesai dan lulus suite PGlite.
- Belum ada kode aplikasi (Vite/frontend) dan RPC Phase 1.
- Langkah berikutnya: `008_rpc_phase1.sql`, `009_rls_grants.sql`, `010_seed_master.sql`; lalu pasang Docker/Supabase CLI untuk verifikasi lokal sebelum UI.
