interface AuthErrorLike {
  name?: string;
  message?: string;
  code?: string;
  status?: number;
}

/**
 * Menerjemahkan error Supabase Auth menjadi pesan Bahasa Indonesia.
 * Jangan pernah menampilkan pesan mentah dari Supabase ke pengguna.
 */
export function pesanErrorAuth(error: unknown): string {
  if (error instanceof TypeError) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
  }
  const e = (error ?? {}) as AuthErrorLike;
  const pesan = String(e.message ?? '');
  const kode = String(e.code ?? '').toLowerCase();
  const teks = `${pesan} ${kode}`.toLowerCase();

  if (
    /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout/.test(
      teks,
    ) ||
    e.name === 'TypeError'
  ) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
  }
  if (/invalid login credentials|invalid_grant/.test(teks)) {
    return 'Email atau password salah.';
  }
  if (/email not confirmed|email_not_confirmed/.test(teks)) {
    return 'Email belum dikonfirmasi. Periksa kotak masuk email Anda.';
  }
  if (
    /user already registered|user_already_exists|signups not allowed|signup is disabled|signups are disabled|not allowed for otp|email signups are disabled/.test(
      teks,
    )
  ) {
    return 'Akun pribadi: pendaftaran publik tidak tersedia. Gunakan akun yang sudah dibuat pemilik.';
  }
  if (/weak password|password should be at least|password is too short|password_too_short/.test(teks)) {
    return 'Password minimal 12 karakter.';
  }
  if (
    /rate limit|too many requests|over_email_send_rate_limit|over_request_rate_limit|only request this after/.test(
      teks,
    )
  ) {
    return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';
  }
  if (/invalid email|unable to validate email|email address.*invalid|validation_failed/.test(teks)) {
    return 'Format email tidak valid.';
  }
  if (/same password|different from the old password|new password should be different/.test(teks)) {
    return 'Password baru tidak boleh sama dengan password sebelumnya.';
  }
  if (/expired|invalid otp|otp_expired|token has expired|invalid token/.test(teks)) {
    return 'Link sudah kedaluwarsa atau tidak valid. Minta link baru.';
  }
  if (/user not found|user_not_found/.test(teks)) {
    return 'Akun tidak ditemukan. Akun pribadi hanya dibuat lewat Supabase Dashboard.';
  }
  if (/auth session missing|session missing|jwt expired|refresh token|not authenticated/.test(teks)) {
    return 'Sesi sudah berakhir. Silakan login ulang.';
  }
  return 'Permintaan tidak dapat diproses. Coba lagi atau hubungi pemilik akun.';
}
