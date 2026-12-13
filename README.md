# Jurnal Saham IDX — Personal Edition

Jurnal trading saham Indonesia (IDX) untuk satu pengguna. Multi-broker, PWA, dibangun dengan React + TypeScript + Vite + Supabase.

**Status:** spesifikasi v3.3 selesai; implementasi Fase 1 belum dimulai.

## Dokumen

| File | Isi |
|---|---|
| [`docs/SPEC.md`](docs/SPEC.md) | Spesifikasi kanonik v3.3 — satu sumber kebenaran |
| [`docs/PLAN.md`](docs/PLAN.md) | Rencana kerja, urutan implementasi, gate |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md) | Riwayat perubahan v3.3 |
| [`docs/adr/`](docs/adr/) | 5 ADR keputusan P0 |
| [`docs/archive/`](docs/archive/) | Spesifikasi v3.2 asli dan hasil reparasi |

## Prinsip inti

- **Satu pengguna**, tanpa registrasi publik, tanpa monetisasi.
- **Semua perhitungan finansial di PostgreSQL**; frontend hanya menampilkan dan memformat.
- **Hybrid write path**: data sederhana direct-write dengan RLS; event kompleks hanya lewat RPC `security definer`.
- **Satu mesin replay FIFO** dengan cutoff, baik untuk posisi terkini maupun snapshot historis.
- **Kepemilikan tidak bisa dipalsukan**: composite FK `(user_id, ...)` sejak migration awal.
- **Uang sebagai `NUMERIC`**, bukan float.

## Fase 1 (inti)

Auth/onboarding, broker, transaksi beli/jual, FIFO, posisi, transfer antar broker, kas, dashboard, laporan, harga manual, snapshot, backup/restore.

Ditunda ke Fase 2: rencana/skor, dividen, split UI, impor, watchlist, reminder, PWA offline, cloud.

## Prasyarat

- Node.js 20+ dan npm.
- Docker Desktop.
- Supabase CLI.
- Git.

## Mulai

```bash
# setelah scaffolding dibuat
npm install
supabase start
npm run dev
```

> Fase 1 dijalankan lokal (Supabase via Docker). Tidak ada deploy cloud sampai Fase 2.

## Aturan kontribusi

1. Baca `docs/SPEC.md` §18 sebelum mengubah schema atau RPC.
2. Jangan menulis langsung ke tabel RPC-only atau derived.
3. Jangan menghitung FIFO/fee/kas di TypeScript.
4. Setiap perubahan schema disertai migration, RLS/grant, dan test SQL.
5. Jangan menyalin blok yang ditandai `DEPRECATED v3.3`.

## Lisensi

Pribadi — tidak untuk distribusi komersial.
