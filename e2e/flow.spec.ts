import { test, expect } from '@playwright/test';

test.describe('Jurnal Saham IDX E2E Flow', () => {
  let hasProfile = false;
  const sekuritasList = [
    { id: 'sec-1', user_id: 'user-1', nama: 'Ajaib Sekuritas', fee_beli: 0.0015, fee_jual: 0.0025, warna: '#2563eb', is_aktif: true, created_at: new Date().toISOString() },
    { id: 'sec-2', user_id: 'user-1', nama: 'Stockbit Sekuritas', fee_beli: 0.0015, fee_jual: 0.0025, warna: '#16a34a', is_aktif: true, created_at: new Date().toISOString() },
  ];
  const transaksiList: Array<Record<string, unknown>> = [];
  const transferList: Array<Record<string, unknown>> = [];

  test.beforeEach(async ({ page }) => {
    hasProfile = false;
    transaksiList.length = 0;
    transferList.length = 0;

    // Mock Supabase REST / Auth endpoints
    const session = {
      access_token: 'mock-access-token',
      refresh_token: 'mock-refresh-token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: {
        id: 'user-1',
        aud: 'authenticated',
        role: 'authenticated',
        email: 'test@jurnalsaham.test',
        email_confirmed_at: '2026-01-01T00:00:00Z',
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: {},
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    };

    await page.route('**/auth/v1/token*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(session),
      });
    });

    await page.route('**/auth/v1/user*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(session.user),
      });
    });

    await page.route('**/auth/v1/logout*', async (route) => {
      await route.fulfill({ status: 204, body: '' });
    });

    await page.route('**/rest/v1/profiles*', async (route) => {
      const method = route.request().method();
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(
            hasProfile
              ? [
                  {
                    user_id: 'user-1',
                    nama: 'Trader Uji',
                    fee_default_beli: 0.0015,
                    fee_default_jual: 0.0025,
                    modal_disetor_cache: 10000000,
                    timezone: 'Asia/Jakarta',
                    locale: 'id-ID',
                  },
                ]
              : [
                  {
                    user_id: 'user-1',
                    nama: null,
                    fee_default_beli: 0.0015,
                    fee_default_jual: 0.0025,
                    modal_disetor_cache: 0,
                    timezone: 'Asia/Jakarta',
                    locale: 'id-ID',
                  },
                ],
          ),
        });
      } else if (method === 'PATCH' || method === 'POST') {
        hasProfile = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ user_id: 'user-1', nama: 'Trader Uji' }]),
        });
      }
    });

    await page.route('**/rest/v1/sekuritas*', async (route) => {
      const method = route.request().method();
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(sekuritasList),
        });
      } else if (method === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ id: 'sec-1', nama: 'Ajaib Sekuritas' }]),
        });
      }
    });

    await page.route('**/rest/v1/transaksi*', async (route) => {
      const method = route.request().method();
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(transaksiList),
        });
      } else {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
        });
      }
    });

    await page.route('**/rest/v1/transfer_saham*', async (route) => {
      const method = route.request().method();
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(transferList),
        });
      } else {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
        });
      }
    });

    await page.route('**/rest/v1/notifikasi*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
    });

    await page.route('**/rest/v1/rencana_trading*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
    });

    await page.route('**/rest/v1/arus_dana*', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });

    // RPC Mock endpoints
    await page.route('**/rest/v1/rpc/*', async (route) => {
      const url = route.request().url();
      if (url.includes('rpc_ringkasan_dashboard')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            nilai_porto: 5000000,
            nilai_kas: 5000000,
            total_aset: 10000000,
            modal_disetor: 10000000,
            total_pl: 0,
            unrealized_pl: 0,
            realized_pl_bulan_ini: 0,
            dividen_ytd: 0,
            perubahan_hari_ini: 0,
            perubahan_hari_ini_pct: 0,
            skor_disiplin: null,
            skor_level: 'Skor awal',
            skor_sample_size: 0,
            harga_terakhir_tanggal: '2026-06-01',
            sumber_harga: 'manual',
            warning: null,
            posisi_fallback: 0,
            nilai_fallback: 0,
            proporsi_fallback_pct: 0,
            per_broker: [{ sekuritas_id: 'sec-1', nama: 'Ajaib Sekuritas', nilai_porto: 5000000, nilai_kas: 5000000, total: 10000000 }],
          }),
        });
      } else if (url.includes('rpc_portofolio_detail')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ total_nilai_pasar: 5000000, total_modal: 5000000, posisi: [] }),
        });
      } else if (url.includes('rpc_grafik_pertumbuhan')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
      } else if (url.includes('rpc_perbandingan_broker')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ periode: { mulai: '2026-01-01', sampai: '2026-12-31' }, sekuritas: [] }),
        });
      } else if (url.includes('rpc_realized_pl_periode')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
      } else if (url.includes('rpc_skor_disiplin')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ skor: null, level: 'Skor awal', confidence: 'low', sample_size: 0, komponen: {}, saran: '', pesan: null, periode: { mulai: '2026-01-01', sampai: '2026-12-31' } }),
        });
      } else if (url.includes('rpc_win_rate_per_alasan')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
      } else if (url.includes('rpc_reminder_cerdas')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, tanggal: '2026-06-01', calendar_estimated: false, maks_harian: 5, reminders: [] }),
        });
      } else if (url.includes('rpc_transaksi_simpan')) {
        transaksiList.push({ id: 'trx-1', kode_saham: 'BBRI', tipe: 'beli', lembar: 1000, harga: 5000, tanggal: '2026-06-01', sekuritas_id: 'sec-1' });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, id: 'trx-1', warnings: [] }),
        });
      } else if (url.includes('rpc_validasi_transaksi')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ valid: true, lembar_tersedia: null, peringatan: [], rencana_aktif: null, pelajaran_lama: [], duplikat: false }),
        });
      } else if (url.includes('rpc_validasi_transfer')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ valid: true, lembar_tersedia: 1000, peringatan: [], rincian_fifo: [] }),
        });
      } else if (url.includes('rpc_transfer_simpan')) {
        transferList.push({ id: 'trf-1', kode_saham: 'BBRI', sekuritas_asal: 'sec-1', sekuritas_tujuan: 'sec-1', lembar: 1000, biaya: 0, tanggal: '2026-06-01' });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, id: 'trf-1', warnings: [] }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
        });
      }
    });
  });

  test('login -> onboarding -> dashboard -> transaksi -> laporan flow', async ({ page }) => {
    // 1. Login Page
    await page.goto('/login');
    await expect(page.locator('h1')).toContainText('Jurnal Saham IDX');

    await page.fill('input[type="email"]', 'test@jurnalsaham.test');
    await page.fill('input[type="password"]', 'PasswordAman123!');
    await page.click('button[type="submit"]');

    // 2. Onboarding Page (karena profile belum lengkap awalnya)
    await page.waitForURL('/onboarding');
    await expect(page.locator('h1')).toContainText('Siapkan Jurnal Saham IDX');

    // Step 1: Nama panggilan
    await page.fill('input[placeholder="Contoh: Budi"]', 'Trader Uji');
    await page.click('button:has-text("Lanjut")');

    // Step 2: Sekuritas (Pilih Ajaib Sekuritas)
    await page.click('button:has-text("Ajaib Sekuritas")');
    await page.click('button:has-text("Lanjut")');

    // Step 3: Modal Awal
    await page.fill('input[placeholder="Contoh: 10000000"]', '10000000');
    await page.click('button:has-text("Simpan & Selesai")');

    // Prompt selesai onboarding
    await expect(page.locator('h1')).toContainText('Onboarding selesai');
    await page.click('button:has-text("Import Nanti")');

    // 3. Dashboard Page
    await page.waitForURL('/dashboard');
    await expect(page.locator('h1')).toContainText('Dashboard');
    await expect(page.locator('text=Total Aset')).toBeVisible();

    // 4. Transaksi Page
    await page.click('text=Transaksi');
    await expect(page.locator('h1')).toContainText('Transaksi');
    await page.click('button:has-text("Catat Transaksi")');

    // Isi Form Transaksi Beli
    await page.fill('input[placeholder="BBRI"]', 'BBRI');
    await page.selectOption('select', { index: 1 });
    await page.fill('input[min="1"][step="1"]', '10'); // 10 lot = 1000 lembar
    await page.fill('input[min="1"][step="0.0001"]', '5000');
    await page.click('button:has-text("SIMPAN TRANSAKSI")');

    // Verifikasi transaksi muncul
    await expect(page.locator('text=BBRI')).toBeVisible();

    // 5. Transfer Page
    await page.click('text=Transfer');
    await expect(page.locator('h1')).toContainText('Transfer Saham');
    await page.click('button:has-text("Transfer Baru")');
    await page.fill('input[placeholder="ABCD"]', 'BBRI');
    await page.getByLabel('Broker Asal').selectOption('sec-1');
    await page.getByLabel('Broker Tujuan').selectOption('sec-2');
    await page.getByLabel('Lembar').fill('10');
    await page.click('button:has-text("SIMPAN TRANSFER")');

    // 6. Laporan Page
    await page.click('text=Laporan');
    await expect(page.locator('h1')).toContainText('Laporan & Evaluasi');
    await expect(page.locator('text=Realized Jual')).toBeVisible();
  });
});
