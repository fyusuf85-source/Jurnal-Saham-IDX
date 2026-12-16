import { describe, expect, it } from 'vitest';
import {
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubString,
} from '@/lib/sentryScrub';

describe('scrubString', () => {
  it('menyamarkan email, JWT, rupiah, dan angka ribuan', () => {
    const hasil = scrubString(
      'user a@b.com token eyJabc.def.ghi saldo Rp 12.345.678 harga: 9000 nilai 1.234,56',
    );
    expect(hasil).not.toContain('a@b.com');
    expect(hasil).not.toContain('eyJabc.def.ghi');
    expect(hasil).not.toContain('12.345.678');
    expect(hasil).not.toContain('9000');
    expect(hasil).not.toContain('1.234,56');
    expect(hasil).toContain('[email]');
    expect(hasil).toContain('[token]');
  });
});

describe('scrubSentryEvent', () => {
  it('menghapus user, body request, query, dan field finansial', () => {
    const event = {
      message: 'Gagal untuk budi@example.com',
      user: { id: 'u1', email: 'budi@example.com', ip_address: '1.2.3.4' },
      request: {
        url: 'https://app.example.com/#access_token=rahasia&type=magiclink',
        query_string: 'token=abc',
        data: { saldo: 1000000, catatan: 'rahasia' },
        cookies: { sb: 'token' },
        headers: {
          Authorization: 'Bearer rahasia',
          'X-Client-Info': 'supabase-js',
          'User-Agent': 'Mozilla/5.0',
        },
      },
      extra: {
        saldo: 1234567,
        modal_sisa: 500000,
        jumlah: 5,
        email: 'budi@example.com',
        nested: { daftar: [{ harga: 9000, kode: 'BBCA' }] },
      },
      tags: { kode: 'BBCA', alasan: 'fundamental' },
    };

    const hasil = scrubSentryEvent(event) as Record<string, unknown>;
    const teks = JSON.stringify(hasil);

    expect(teks).not.toContain('budi@example.com');
    expect(teks).not.toContain('1234567');
    expect(teks).not.toContain('500000');
    expect(teks).not.toContain('9000');
    expect(teks).not.toContain('rahasia');
    expect(teks).not.toContain('fundamental');
    expect(hasil.user).toBeUndefined();
    expect(hasil.message).toContain('[email]');
    const req = hasil.request as Record<string, unknown>;
    expect(req.data).toBeUndefined();
    expect(req.cookies).toBeUndefined();
    expect(req.url).toBe('https://app.example.com/');
    expect(JSON.stringify(req.headers)).toContain('[redacted]');
    expect(JSON.stringify(req.headers)).toContain('Mozilla/5.0');
    expect(teks).toContain('BBCA');
    expect(teks).toContain('"jumlah":5');
  });

  it('tidak mengubah objek asli', () => {
    const event = { extra: { saldo: 1000 }, user: { email: 'a@b.com' } };
    scrubSentryEvent(event);
    expect(event.extra.saldo).toBe(1000);
    expect(event.user.email).toBe('a@b.com');
  });
});

describe('scrubSentryBreadcrumb', () => {
  it('membuang breadcrumb console', () => {
    expect(scrubSentryBreadcrumb({ category: 'console', message: 'x' })).toBeNull();
  });

  it('membersihkan data breadcrumb dan query URL', () => {
    const crumb = {
      category: 'fetch',
      message: 'GET gagal untuk a@b.com',
      data: { url: 'https://api.example.com/rpc?token=abc', amount: 5000 },
    };
    const hasil = scrubSentryBreadcrumb(crumb);
    expect(hasil).not.toBeNull();
    const teks = JSON.stringify(hasil);
    expect(teks).not.toContain('a@b.com');
    expect(teks).not.toContain('token=abc');
    expect(teks).not.toContain('5000');
    expect((hasil as { data: { url: string } }).data.url).toBe(
      'https://api.example.com/rpc',
    );
  });
});
