import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

function bolehRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) {
    if (['FORBIDDEN', 'NOT_FOUND', 'VALIDATION_ERROR', 'CONFLICT'].includes(error.code)) {
      return false;
    }
  }
  return failureCount < 2;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      retry: bolehRetry,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: false,
    },
  },
});

export const queryKeys = {
  dashboard: (sekuritasId: string | null = null) => ['dashboard', sekuritasId] as const,
  portofolio: (sekuritasId: string | null = null) => ['portofolio', sekuritasId] as const,
  grafik: (mulai: string, sampai: string, sekuritasId: string | null = null) =>
    ['grafik', mulai, sampai, sekuritasId] as const,
  perbandingan: (mulai: string, sampai: string) => ['perbandingan-broker', mulai, sampai] as const,
  realized: (mulai: string, sampai: string, sekuritasId: string | null = null) =>
    ['realized', mulai, sampai, sekuritasId] as const,
  rekonsiliasi: () => ['rekonsiliasi'] as const,
  sekuritas: () => ['sekuritas'] as const,
  profil: (userId: string | null) => ['profil', userId] as const,
  transaksi: (filter: Record<string, unknown> = {}) => ['transaksi', filter] as const,
  transfer: () => ['transfer'] as const,
  aksiKorporasi: () => ['aksi-korporasi'] as const,
  kompensasi: () => ['aksi-kompensasi'] as const,
  rencana: () => ['rencana'] as const,
  dividen: () => ['dividen'] as const,
  skor: (mulai: string, sampai: string) => ['skor-disiplin', mulai, sampai] as const,
  winRateAlasan: (mulai: string, sampai: string) =>
    ['win-rate-alasan', mulai, sampai] as const,
  importBatches: () => ['import-batches'] as const,
  watchlist: () => ['watchlist'] as const,
  saham: () => ['saham'] as const,
  notifikasi: () => ['notifikasi'] as const,
  reminderCerdas: () => ['reminder-cerdas'] as const,
  pelajaranSaatJual: (kode: string, sekuritasId: string | null) =>
    ['pelajaran-saat-jual', kode, sekuritasId] as const,
};
