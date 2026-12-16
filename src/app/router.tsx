import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppShell } from './AppShell';
import { RequireAuth } from './RequireAuth';
import { AuthPage } from '@/pages/auth/AuthPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { OnboardingPage } from '@/pages/onboarding/OnboardingPage';
import { DashboardPage } from '@/pages/dashboard/DashboardPage';
import { TransaksiPage } from '@/pages/transaksi/TransaksiPage';
import { PortofolioPage } from '@/pages/portofolio/PortofolioPage';
import { DanaPage } from '@/pages/dana/DanaPage';
import { PengaturanPage } from '@/pages/pengaturan/PengaturanPage';
import { PanduanRestorePage } from '@/pages/pengaturan/PanduanRestorePage';
import { TransferPage } from '@/pages/transfer/TransferPage';
import { LaporanPage } from '@/pages/laporan/LaporanPage';
import { AksiKorporasiPage } from '@/pages/aksi-korporasi/AksiKorporasiPage';
import { RencanaPage } from '@/pages/rencana/RencanaPage';
import { DividenPage } from '@/pages/dividen/DividenPage';
import { ImporPage } from '@/pages/impor/ImporPage';
import { WatchlistPage } from '@/pages/watchlist/WatchlistPage';
import { NotFoundPage } from '@/pages/placeholder';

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
