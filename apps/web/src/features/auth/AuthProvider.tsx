import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchMyRole, type StaffRole } from '@/services/api';
import { supabase } from '@/lib/supabase';

type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  /** Login berhasil tetapi bukan pengurus aktif. */
  | { status: 'no-access'; session: Session }
  | { status: 'signed-in'; session: Session; role: StaffRole };

const AuthContext = createContext<AuthState>({ status: 'loading' });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;

    async function resolve(session: Session | null) {
      if (!session) return setState({ status: 'signed-out' });
      try {
        const role = await fetchMyRole();
        if (cancelled) return;
        if (!role) return setState({ status: 'no-access', session });
        setState({ status: 'signed-in', session, role });
      } catch {
        if (!cancelled) setState({ status: 'no-access', session });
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
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function useSignedIn() {
  const auth = useAuth();
  if (auth.status !== 'signed-in') throw new Error('useSignedIn dipakai di luar area login');
  return { ...auth, isAdmin: auth.role === 'admin' };
}

export const signOut = () => supabase.auth.signOut();
