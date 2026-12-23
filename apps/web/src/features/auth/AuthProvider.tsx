import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { fetchMyAccess, type Access } from '@/services/api';
import { supabase } from '@/lib/supabase';

type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  /** Login berhasil tetapi bukan pengurus aktif. */
  | { status: 'no-access'; session: Session }
  | ({ status: 'signed-in'; session: Session } & Access);

const AuthContext = createContext<AuthState>({ status: 'loading' });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const queryClient = useQueryClient();
  const lastUser = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function resolve(session: Session | null) {
      // Data milik akun sebelumnya tidak boleh terlihat akun berikutnya di perangkat yang sama.
      const user = session?.user.id ?? null;
      if (user !== lastUser.current) {
        lastUser.current = user;
        setState({ status: 'loading' });
        queryClient.clear();
      }
      if (!session) return setState({ status: 'signed-out' });
      try {
        const access = await fetchMyAccess();
        if (cancelled || lastUser.current !== user) return;
        if (!access) return setState({ status: 'no-access', session });
        setState({ status: 'signed-in', session, ...access });
      } catch {
        if (!cancelled && lastUser.current === user) setState({ status: 'no-access', session });
      }
    }

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Jangan memanggil Supabase langsung di dalam callback (anjuran supabase-js).
      setTimeout(() => void resolve(session), 0);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function useSignedIn() {
  const auth = useAuth();
  if (auth.status !== 'signed-in') throw new Error('useSignedIn dipakai di luar area login');
  return { ...auth, isAdmin: auth.role === 'admin', isSecurity: auth.section === 'security' };
}

export const signOut = () => supabase.auth.signOut();
