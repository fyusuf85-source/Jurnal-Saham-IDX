// ============================================================
// src/lib/monitoring.ts
// Jurnal Saham IDX — Personal Edition
// Spec v3.3 §12.4 Audit & Logging, §12.8 Insiden
//
// Sentry hanya aktif bila VITE_SENTRY_DSN diisi. Tanpa DSN
// (mis. lokal/CI) modul ini tidak melakukan apa pun.
// ============================================================

import * as Sentry from '@sentry/react';
import { scrubSentryBreadcrumb, scrubSentryEvent } from './sentryScrub';

let sudahDimulai = false;

export function initMonitoring(): void {
  if (sudahDimulai || typeof window === 'undefined') return;
  const dsn = (import.meta.env.VITE_SENTRY_DSN ?? '').trim();
  if (!dsn) return;
  sudahDimulai = true;

  Sentry.init({
    dsn,
    environment:
      (import.meta.env.VITE_SENTRY_ENVIRONMENT ?? '').trim() ||
      (import.meta.env.PROD ? 'production' : 'development'),
    // SDK v11: matikan pengumpulan PII/body/query/header di sumbernya;
    // scrub sebelum kirim tetap dipertahankan sebagai lapisan kedua.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
    },
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    beforeSend(event) {
      return scrubSentryEvent(event);
    },
    beforeBreadcrumb(breadcrumb) {
      return scrubSentryBreadcrumb(breadcrumb);
    },
  });
}

export function monitoringAktif(): boolean {
  return sudahDimulai;
}

export function laporkanError(error: unknown): void {
  if (!sudahDimulai) return;
  Sentry.captureException(error);
}
