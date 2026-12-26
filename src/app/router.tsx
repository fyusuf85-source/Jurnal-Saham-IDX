import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppShell } from './AppShell';
import { RequireAuth } from './RequireAuth';
import { AuthPage } from '@/pages/auth/AuthPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { OnboardingPage } from '@/pages/onboarding/OnboardingPage';

const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const TransaksiPage = lazy(() => import('@/pages/transaksi/TransaksiPage').then((m) => ({ default: m.TransaksiPage })));
const PortofolioPage = lazy(() => import('@/pages/portofolio/PortofolioPage').then((m) => ({ default: m.PortofolioPage })));
const TransferPage = lazy(() => import('@/pages/transfer/TransferPage').then((m) => ({ default: m.TransferPage })));
const LaporanPage = lazy(() => import('@/pages/laporan/LaporanPage').then((m) => ({ default: m.LaporanPage })));
const DanaPage = lazy(() => import('@/pages/dana/DanaPage').then((m) => ({ default: m.DanaPage })));
const AksiKorporasiPage = lazy(() => import('@/pages/aksi-korporasi/AksiKorporasiPage').then((m) => ({ default: m.AksiKorporasiPage })));
const RencanaPage = lazy(() => import('@/pages/rencana/RencanaPage').then((m) => ({ default: m.RencanaPage })));
const DividenPage = lazy(() => import('@/pages/dividen/DividenPage').then((m) => ({ default: m.DividenPage })));
const PengaturanPage = lazy(() => import('@/pages/pengaturan/PengaturanPage').then((m) => ({ default: m.PengaturanPage })));
const PanduanRestorePage = lazy(() => import('@/pages/pengaturan/PanduanRestorePage').then((m) => ({ default: m.PanduanRestorePage })));
const ImporPage = lazy(() => import('@/pages/impor/ImporPage').then((m) => ({ default: m.ImporPage })));
const WatchlistPage = lazy(() => import('@/pages/watchlist/WatchlistPage').then((m) => ({ default: m.WatchlistPage })));
const NotFoundPage = lazy(() => import('@/pages/placeholder').then((m) => ({ default: m.NotFoundPage })));

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <AuthPage />,
  },
  {
    path: '/reset-password',
    element: <ResetPasswordPage />,
  },
  {
    path: '/onboarding',
    element: <OnboardingPage />,
  },
  {
    path: '/',
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to="/dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'transaksi', element: <TransaksiPage /> },
          { path: 'portofolio', element: <PortofolioPage /> },
          { path: 'transfer', element: <TransferPage /> },
          { path: 'rencana', element: <RencanaPage /> },
          { path: 'watchlist', element: <WatchlistPage /> },
          { path: 'laporan', element: <LaporanPage /> },
          { path: 'dana', element: <DanaPage /> },
          { path: 'dividen', element: <DividenPage /> },
          { path: 'aksi-korporasi', element: <AksiKorporasiPage /> },
          { path: 'impor', element: <ImporPage /> },
          { path: 'pengaturan', element: <PengaturanPage /> },
          { path: 'pengaturan/restore', element: <PanduanRestorePage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);