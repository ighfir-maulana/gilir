import {
  CircleHelp,
  History,
  House,
  KeyRound,
  LogOut,
  MessageSquareText,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { signOut, useSignedIn } from '@/features/auth/AuthProvider';
import { env } from '@/lib/env';
import type { StaffSection } from '@/services/api';

const HOME = { to: '/', label: 'Beranda', icon: House };
const STUDENTS = { to: '/santri', label: 'Santri', icon: Users };
const HISTORY = { to: '/riwayat', label: 'Riwayat', icon: History };
const STAFF = { to: '/pengurus', label: 'Pengurus', icon: KeyRound };

const SECTION: Record<
  StaffSection,
  { title: string; links: readonly (typeof HOME)[]; adminLinks: readonly (typeof HOME)[] }
> = {
  security: {
    title: 'Jaga Malam',
    links: [
      HOME,
      STUDENTS,
      HISTORY,
      { to: '/pengumuman', label: 'Teks WA', icon: MessageSquareText },
    ],
    adminLinks: [STAFF],
  },
  cleaning: {
    title: 'Piket Kebersihan',
    links: [HOME, STUDENTS, HISTORY],
    adminLinks: [{ to: '/atur', label: 'Atur', icon: SlidersHorizontal }, STAFF],
  },
};

export function AppShell() {
  const { role, isAdmin, section } = useSignedIn();
  const { title, links: baseLinks, adminLinks } = SECTION[section];
  const links = isAdmin ? [...baseLinks, ...adminLinks] : baseLinks;
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  // Pindah halaman: mulai dari atas dan beri tahu pembaca layar (WCAG 2.4.3).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  const headerAction =
    'flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-white/80 hover:text-white';

  return (
    <div className="min-h-dvh pb-24 sm:pb-0">
      <a
        href="#konten"
        className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-paper focus:p-3"
      >
        Lewati ke konten
      </a>
      <header className="on-dark bg-botol text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-5 py-2 sm:py-3">
          <p className="mr-auto leading-tight">
            <span className="block font-extrabold tracking-tight">{title}</span>
            <span className="block text-xs text-white/75">{env.VITE_ORG_NAME}</span>
          </p>
          <nav aria-label="Menu utama" className="hidden gap-1 sm:flex">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.to === '/'}
                className={({ isActive }) =>
                  `flex min-h-11 items-center rounded-lg px-3 font-semibold ${isActive ? 'text-white underline decoration-kunyit decoration-[3px] underline-offset-8' : 'text-white/80 hover:text-white'}`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="-mr-2 flex gap-1">
            <NavLink to="/bantuan" className={headerAction}>
              <CircleHelp className="size-4" aria-hidden />
              Bantuan
            </NavLink>
            <button type="button" onClick={() => void signOut()} className={headerAction}>
              <LogOut className="size-4" aria-hidden />
              Keluar
              <span className="sr-only">({role === 'admin' ? 'admin' : 'operator'})</span>
            </button>
          </div>
        </div>
      </header>

      <main
        ref={main}
        id="konten"
        tabIndex={-1}
        className="mx-auto max-w-5xl px-5 py-6 outline-none sm:py-8"
      >
        <Outlet />
      </main>

      <nav
        aria-label="Menu utama"
        className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-[0.8125rem] font-semibold ${isActive ? 'text-daun' : 'text-ink-soft'}`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span aria-hidden className="absolute inset-x-5 top-0 h-1 rounded-b bg-daun" />
                )}
                <Icon className="size-6" aria-hidden />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
