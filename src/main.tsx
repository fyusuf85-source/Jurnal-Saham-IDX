import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import { AppProvider } from './app/providers';
import { initMonitoring } from './lib/monitoring';
import './index.css';

initMonitoring();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider>
      <RouterProvider router={router} />
    </AppProvider>
  </React.StrictMode>,
);

// Service worker hanya untuk app shell + aset statis (tidak pernah cache API).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Registrasi gagal (mis. browser privat): aplikasi tetap berjalan online.
    });
  });
}
