import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

function Kode({ children }: { children: string }) {
  return (
    <pre className="mt-2 overflow-x-auto rounded-md border bg-muted/40 p-3 text-xs leading-relaxed">
      <code>{children}</code>
    </pre>
  );
}

function Langkah({ nomor, judul, children }: { nomor: number; judul: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
        {nomor}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold">{judul}</h3>
        <div className="mt-1 space-y-2 text-sm text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

export function PanduanRestorePage() {
  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/pengaturan"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Kembali ke Pengaturan
        </Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Panduan Restore & Keamanan Akun</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Prosedur memulihkan backup JSON ke project Supabase baru, verifikasi integritas, dan
          menonaktifkan pendaftaran publik.
        </p>
      </div>

      <section className="rounded-lg border bg-card p-5 shadow-card">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold">Aturan keamanan backup</h2>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
              <li>Service role key hanya dipakai di komputer sendiri lewat environment variable; jangan pernah ditaruh di client/browser.</li>
              <li>File backup tidak memuat password hash, token, atau data auth. Jangan menambahkan data tersebut secara manual.</li>
              <li>Simpan backup di cloud pribadi + lokal. Enkripsi ZIP dengan password jika disimpan di cloud publik.</li>
              <li>Jangan mengirim backup lewat chat/email tanpa enkripsi dan jangan mencatat email/token/service key ke log.</li>
              <li>Backup yang belum pernah diuji belum bisa disebut backup: lakukan uji restore minimal sekali.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="rounded-lg border bg-card p-5 shadow-card">
        <h2 className="text-base font-semibold">A. Nonaktifkan signup publik (Supabase Dashboard)</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Aplikasi ini akun pribadi; tidak ada pendaftaran publik di UI. Pastikan juga pendaftaran
          lewat API Supabase dimatikan.
        </p>
        <ol className="mt-4 space-y-1 text-sm text-muted-foreground">
          <li>1. Buka Supabase Dashboard project, pilih <strong>Authentication</strong> → <strong>Sign In / Providers</strong> (atau <strong>Providers</strong>).</li>
          <li>2. Pada bagian <strong>Email</strong> / <strong>User Signups</strong>, matikan opsi <strong>Allow new users to sign up</strong>.</li>
          <li>3. Simpan perubahan. Verifikasi dengan mencoba signup dari luar: harus ditolak.</li>
          <li>4. Buat satu user lewat Dashboard (<strong>Authentication</strong> → <strong>Users</strong> → <strong>Add user</strong>) dengan email sendiri dan password kuat; gunakan magic link untuk login.</li>
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">
          Catatan: jangan memakai anon key + URL di publik. Aktifkan 2FA pada akun Supabase, GitHub, dan
          email utama.
        </p>
      </section>

      <section className="rounded-lg border bg-card p-5 shadow-card">
        <h2 className="text-base font-semibold">B. Skenario restore ke project Supabase baru</h2>
        <ol className="mt-4 space-y-5">
          <Langkah nomor={1} judul="Backup dulu data yang masih ada">
            <p>
              Jika project lama masih bisa diakses, unduh backup JSON terbaru lewat Pengaturan → Backup.
              Simpan file <code>jurnal-saham-backup-YYYY-MM-DD.json</code> di tempat aman.
            </p>
          </Langkah>
          <Langkah nomor={2} judul="Siapkan project Supabase kosong dan jalankan migration">
            <p>
              Buat project baru, lalu jalankan seluruh migration <code>001</code>–<code>015</code> dari
              folder <code>supabase/migrations/</code> secara berurutan di SQL Editor (atau Supabase CLI).
            </p>
          </Langkah>
          <Langkah nomor={3} judul="Buat satu user auth dengan email yang sama">
            <p>
              Buat user di Authentication → Users, lalu salin UUID user tersebut. Profil awal dibuat
              otomatis oleh trigger; jangan membuat profil dari client.
            </p>
          </Langkah>
          <Langkah nomor={4} judul="Jalankan scripts/restore.mjs dari komputer sendiri">
            <p>
              Script memanggil <code>fn_restore_json</code> (hanya <code>service_role</code>), mengganti
              semua <code>user_id</code> ke user baru, merebuild derived, membangun snapshot historis, dan
              memverifikasi hasil. Script tidak mencetak email, token, maupun key.
            </p>
            <Kode>{`set SUPABASE_URL=https://PROJECT-BARU.supabase.co
set SUPABASE_SERVICE_ROLE_KEY=ISI_DI_SHELL_ANDA
node scripts/restore.mjs jurnal-saham-backup-YYYY-MM-DD.json --user UUID-USER-BARU`}</Kode>
            <p>
              Di PowerShell gunakan <code>$env:SUPABASE_URL="..."</code> dan{' '}
              <code>$env:SUPABASE_SERVICE_ROLE_KEY="..."</code>. Konfirmasi dengan mengetik{' '}
              <code>PULIHKAN</code> atau tambahkan <code>--yes</code>.
            </p>
          </Langkah>
          <Langkah nomor={5} judul="Verifikasi hasil restore">
            <p>Script memeriksa otomatis:</p>
            <ul className="list-disc space-y-1 pl-4">
              <li>jumlah transaksi, arus dana, dividen, transfer, split, dan tabel sumber lain = backup;</li>
              <li>tidak ada baris lintas user;</li>
              <li><code>sum(modal_sisa)</code> = <code>total_modal_beli</code> dan lembar lot = posisi saham;</li>
              <li>realized jual + realized korporasi = realized posisi;</li>
              <li>saldo kas (<code>v_cash_ledger</code>) dan jumlah snapshot ditampilkan untuk pembanding.</li>
            </ul>
            <p>
              Setelah login ke aplikasi, buka halaman <strong>Laporan</strong> untuk menjalankan{' '}
              <code>rpc_rekonsiliasi</code>, lalu bandingkan posisi, saldo kas, dan realized P/L dengan
              catatan sebelum restore.
            </p>
          </Langkah>
          <Langkah nomor={6} judul="Perbarui environment aplikasi">
            <p>
              Arahkan <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_ANON_KEY</code> ke project
              baru, lalu deploy ulang. Login dengan user yang sama; data dan pengaturan fee harus kembali.
            </p>
          </Langkah>
        </ol>
      </section>

      <section className="rounded-lg border bg-card p-5 shadow-card">
        <h2 className="text-base font-semibold">C. Ekspor CSV per tabel (bulanan)</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Di Pengaturan → Backup, pilih tabel lalu klik <strong>Unduh CSV</strong>. File CSV memakai
          pemisah koma, BOM UTF-8, dan sel yang diawali karakter formula (<code>=</code>, <code>+</code>,{' '}
          <code>-</code>, <code>@</code>) diamankan agar tidak dieksekusi spreadsheet. Ekspor CSV adalah
          pelengkap; restore penuh memakai backup JSON.
        </p>
      </section>

      <section className="rounded-lg border bg-card p-5 shadow-card">
        <h2 className="text-base font-semibold">D. Frekuensi backup yang disarankan</h2>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
          <li>Export JSON: mingguan dan sebelum setiap migrasi besar.</li>
          <li>Export CSV per tabel: bulanan.</li>
          <li>Backup database tambahan (pg_dump/Supabase backup) sesuai paket yang dipakai.</li>
          <li>Simpan salinan di dua tempat (cloud pribadi + lokal) dan catat tanggal backup terakhir di Pengaturan.</li>
        </ul>
      </section>
    </div>
  );
}
