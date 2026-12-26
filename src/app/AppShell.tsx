import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Suspense, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  Coins,
  House,
  LayoutDashboard,
  LogOut,
  Menu,
  PieChart,
  Plus,
  Settings,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/app/contexts';
import { useReminderCerdas } from '@/lib/notifikasi';
import { NotifikasiBell } from '@/components/notifikasi/NotifikasiBell';
import { OfflineBanner } from '@/components/feedback/OfflineBanner';

const tabs = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/transaksi', label: 'Transaksi', icon: ClipboardList },
  { to: '/portofolio', label: 'Portofolio', icon: PieChart },
  { to: '/laporan', label: 'Laporan', icon: BarChart3 },
];

const more = [
  { to: '/transfer', label: 'Transfer', icon: Wallet },
  { to: '/dana', label: 'Dana', icon: Wallet },
  { to: '/rencana', label: 'Rencana', icon: ClipboardList },
  { to: '/watchlist', label: 'Watchlist', icon: Star },
  { to: '/dividen', label: 'Dividen', icon: Coins },
  { to: '/aksi-korporasi', label: 'Aksi Korporasi', icon: PieChart },
  { to: '/impor', label: 'Impor', icon: ClipboardList },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings },
];

function NavItem({ to, label, icon: Icon }: { to: string; label: string; icon: typeof House }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition',
          isActive
            ? 'bg-primary/10 text-primary dark:bg-primary/15'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )
      }
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </NavLink>
  );
}

export function AppShell() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  useReminderCerdas();

  return (
    <div className="min-h-screen bg-background lg:flex">
      <aside className="hidden w-60 shrink-0 border-r bg-card lg:flex lg:flex-col">
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <span className="text-base font-semibold">JS</span>
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight">Jurnal Saham IDX</p>
            <p className="text-xs text-muted-foreground">Personal Edition</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Navigasi utama">
          <NavItem to="/dashboard" label="Dashboard" icon={LayoutDashboard} />
          <NavItem to="/transaksi" label="Transaksi" icon={ClipboardList} />
          <NavItem to="/portofolio" label="Portofolio" icon={PieChart} />
          <NavItem to="/laporan" label="Laporan" icon={BarChart3} />
          <div className="px-3 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Lainnya
          </div>
          {more.map((item) => (
            <NavItem key={item.to} {...item} />
          ))}
        </nav>
        <div className="border-t p-3">
          <p className="truncate px-2 pb-2 text-xs text-muted-foreground">{user?.email}</p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
            Keluar
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground">
              JS
            </div>
            <span className="text-sm font-semibold">Jurnal Saham IDX</span>
          </div>
          <div className="flex items-center gap-1">
            <NotifikasiBell />
            <button
              type="button"
              aria-label="Pengaturan"
              onClick={() => navigate('/pengaturan')}
              className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
            >
              <Settings className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Menu lainnya"
              onClick={() => setIsMenuOpen(true)}
              className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        <header className="sticky top-0 z-20 hidden h-14 items-center justify-end border-b bg-background/95 px-8 backdrop-blur lg:flex">
          <NotifikasiBell />
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 lg:px-8 lg:pb-10 lg:pt-6">
          <OfflineBanner />
          <Suspense
            fallback={
              <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
                Memuat…
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>

      {isMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setIsMenuOpen(false)}
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-xl bg-card p-4 pb-24 shadow-sheet">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold">Menu Lainnya</p>
              <button
                type="button"
                onClick={() => setIsMenuOpen(false)}
                className="rounded-full p-2 hover:bg-muted"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {more.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setIsMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-11 items-center gap-3 rounded-md border px-3 text-sm font-medium transition',
                      isActive
                        ? 'border-primary/30 bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )
                  }
                >
                  <item.icon className="h-4 w-4" aria-hidden="true" />
                  {item.label}
                </NavLink>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                void signOut();
              }}
              className="mt-3 flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Keluar
            </button>
          </div>
        </div>
      )}

      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 backdrop-blur lg:hidden"
        aria-label="Navigasi bawah"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-2 pt-1">
          {tabs.slice(0, 2).map((tab) => (
            <BottomTab key={tab.to} {...tab} />
          ))}
          <div className="flex justify-center">
            <button
              type="button"
              aria-label="Catat transaksi"
              onClick={() => navigate('/transaksi?baru=1')}
              className="-mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-background transition active:scale-95"
            >
              <Plus className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>
          {tabs.slice(2).map((tab) => (
            <BottomTab key={tab.to} {...tab} />
          ))}
        </div>
      </nav>
    </div>
  );
}

function BottomTab({ to, label, icon: Icon }: { to: string; label: string; icon: typeof House }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-md text-[11px] font-medium transition',
          isActive ? 'text-primary' : 'text-muted-foreground',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('h-5 w-5', isActive && 'stroke-[2.5]')} aria-hidden="true" />
          <span>{label}</span>
        </>
      )}
    </NavLink>
  );
}
