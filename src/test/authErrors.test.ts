import { describe, expect, it } from 'vitest';
import { pesanErrorAuth } from '@/pages/auth/authErrors';

describe('pesanErrorAuth', () => {
  it('memetakan kredensial salah ke Bahasa Indonesia', () => {
    expect(pesanErrorAuth({ message: 'Invalid login credentials', code: 'invalid_grant' })).toBe(
      'Email atau password salah.',
    );
  });

  it('menolak pendaftaran publik dengan pesan akun pribadi', () => {
    expect(
      pesanErrorAuth({ message: 'Signups not allowed for otp', code: 'signup_disabled' }),
    ).toContain('Akun pribadi');
    expect(pesanErrorAuth({ message: 'User already registered' })).toContain('Akun pribadi');
  });

  it('memetakan error jaringan dan rate limit', () => {
    expect(pesanErrorAuth(new TypeError('Failed to fetch'))).toBe(
      'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.',
    );
    expect(pesanErrorAuth({ message: 'Request rate limit reached' })).toBe(
      'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.',
    );
  });

  it('tidak pernah mengembalikan pesan mentah Supabase', () => {
    const raw = 'some_internal_postgres_stacktrace_xyz';
    const pesan = pesanErrorAuth({ message: raw });
    expect(pesan).not.toContain('some_internal');
    expect(pesan).toBe('Permintaan tidak dapat diproses. Coba lagi atau hubungi pemilik akun.');
  });

  it('menangani password lemah, email invalid, dan link kedaluwarsa', () => {
    expect(pesanErrorAuth({ message: 'Password should be at least 6 characters' })).toBe(
      'Password minimal 12 karakter.',
    );
    expect(pesanErrorAuth({ message: 'Unable to validate email address: invalid format' })).toBe(
      'Format email tidak valid.',
    );
    expect(pesanErrorAuth({ message: 'Email link is invalid or has expired' })).toContain(
      'kedaluwarsa',
    );
  });
});
