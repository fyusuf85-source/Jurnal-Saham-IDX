import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  IDLE_LIMIT_MS,
  bacaAktivitasTerakhir,
  bacaFlagLogoutIdle,
  bacaIntentLogin,
  hapusAktivitasTerakhir,
  hapusFlagLogoutIdle,
  hapusIntentLogin,
  sudahIdle,
  tandaiLogoutIdle,
  tulisAktivitasTerakhir,
  tulisIntentLogin,
} from '@/lib/idle';

describe('sudahIdle', () => {
  it('belum idle jika belum ada aktivitas tercatat', () => {
    expect(sudahIdle(null, 1_000_000)).toBe(false);
  });

  it('idle tepat pada batas 30 menit', () => {
    const now = 100_000_000;
    expect(sudahIdle(now - IDLE_LIMIT_MS + 1, now)).toBe(false);
    expect(sudahIdle(now - IDLE_LIMIT_MS, now)).toBe(true);
    expect(sudahIdle(now - IDLE_LIMIT_MS - 1, now)).toBe(true);
  });

  it('menghormati batas kustom', () => {
    expect(sudahIdle(1000, 1500, 500)).toBe(true);
    expect(sudahIdle(1000, 1499, 500)).toBe(false);
  });
});

describe('penyimpanan idle', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('membaca/menulis/menghapus timestamp aktivitas', () => {
    tulisAktivitasTerakhir(123456);
    expect(bacaAktivitasTerakhir()).toBe(123456);
    hapusAktivitasTerakhir();
    expect(bacaAktivitasTerakhir()).toBeNull();
  });

  it('menolak nilai aktivitas rusak', () => {
    window.localStorage.setItem('jurnal-saham.last-activity', 'bukan-angka');
    expect(bacaAktivitasTerakhir()).toBeNull();
    window.localStorage.setItem('jurnal-saham.last-activity', '-5');
    expect(bacaAktivitasTerakhir()).toBeNull();
  });

  it('flag logout idle dan intent login tersimpan di storage yang benar', () => {
    expect(bacaFlagLogoutIdle()).toBe(false);
    tandaiLogoutIdle();
    expect(bacaFlagLogoutIdle()).toBe(true);
    hapusFlagLogoutIdle();
    expect(bacaFlagLogoutIdle()).toBe(false);

    expect(bacaIntentLogin()).toBe(false);
    tulisIntentLogin();
    expect(bacaIntentLogin()).toBe(true);
    hapusIntentLogin();
    expect(bacaIntentLogin()).toBe(false);
  });

  it('tidak melempar saat localStorage diblokir', () => {
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => tulisAktivitasTerakhir(1)).not.toThrow();
    expect(bacaAktivitasTerakhir()).toBeNull();
  });

  it('idle logout flag tersimpan di sessionStorage (tab ini saja)', () => {
    tandaiLogoutIdle();
    expect(window.sessionStorage.getItem('jurnal-saham.logout-reason')).toBe('idle');
    expect(window.localStorage.getItem('jurnal-saham.logout-reason')).toBeNull();
  });
});
