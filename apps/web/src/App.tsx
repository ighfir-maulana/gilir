import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from '@/components/AppShell';
import { Button, Loading } from '@/components/ui';
import { signOut, useAuth } from '@/features/auth/AuthProvider';
import { ActivationPage } from '@/features/auth/ActivationPage';
import { CleaningHomePage } from '@/features/cleaning/CleaningHomePage';
import { ChoreHistoryPage } from '@/features/cleaning/ChoreHistoryPage';
import { ChoreSettingsPage } from '@/features/cleaning/ChoreSettingsPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { HistoryPage } from '@/features/history/HistoryPage';
import { SchedulePage } from '@/features/schedule/SchedulePage';
import { StaffPage } from '@/features/staff/StaffPage';
import { StudentsPage } from '@/features/students/StudentsPage';
import { HelpPage } from '@/features/help/HelpPage';
import { TemplatePage } from '@/features/template/TemplatePage';
import { ACTIVATION_PATH } from '@/lib/accessLink';

export function App() {
  const auth = useAuth();
  const [activating, setActivating] = useState(window.location.pathname === ACTIVATION_PATH);

  // Didahulukan dari status login: tautan bisa dibuka di perangkat yang sudah masuk.
  if (activating) {
    return (
      <ActivationPage
        onDone={() => {
          window.history.replaceState(null, '', '/');
          setActivating(false);
        }}
      />
    );
  }

  if (auth.status === 'loading') return <Loading />;
  if (auth.status === 'signed-out') return <LoginPage />;
  if (auth.status === 'no-access') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-5">
        <h1 className="text-2xl font-extrabold">Akun ini bukan pengurus aktif</h1>
        <p className="text-ink-soft">
          Kalau seharusnya masih bertugas, minta admin mendaftarkan Anda lagi.
        </p>
        <Button variant="secondary" onClick={() => void signOut()}>
          Keluar
        </Button>
      </main>
    );
  }
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          {auth.section === 'security' ? (
            <>
              <Route index element={<SchedulePage />} />
              <Route path="riwayat" element={<HistoryPage />} />
              <Route path="pengumuman" element={<TemplatePage />} />
            </>
          ) : (
            <>
              <Route index element={<CleaningHomePage />} />
              <Route path="riwayat" element={<ChoreHistoryPage />} />
              {auth.role === 'admin' && <Route path="atur" element={<ChoreSettingsPage />} />}
            </>
          )}
          <Route path="santri" element={<StudentsPage />} />
          {auth.role === 'admin' && <Route path="pengurus" element={<StaffPage />} />}
          <Route path="bantuan" element={<HelpPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
