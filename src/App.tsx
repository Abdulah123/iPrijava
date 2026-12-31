import React, { useEffect } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import {
  AppProvider,
  DEACTIVATED_ACCOUNT_MESSAGE,
  DELETED_ACCOUNT_MESSAGE,
  useApp,
} from './context/AppContext';
import { initialRecoveryUrlSnapshot } from './lib/supabase';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { GuestChatPage } from './pages/GuestChatPage';
import { HotelAdminDashboard } from './pages/HotelAdminDashboard';
import { LoginPage } from './pages/LoginPage';
import { ReceptionDashboard } from './pages/ReceptionDashboard';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SetNewPasswordPage } from './pages/SetNewPasswordPage';
import { SuperAdminDashboard } from './pages/SuperAdminDashboard';
import { SupervisorDashboard } from './pages/SupervisorDashboard';
import { WorkerDashboard } from './pages/WorkerDashboard';
import type { UserRole } from './types/iprijava';

function RoleRouteGuard({
  allowedRole,
  children,
}: {
  allowedRole: UserRole;
  children: React.ReactNode;
}) {
  const {
    currentUser,
    authChecking,
    isPasswordRecoverySession,
    departments,
    isLoadingLive,
    logout,
  } = useApp();
  const isBs = allowedRole !== 'superadmin';
  const inactiveReason =
    currentUser?.account_status === 'deleted'
      ? DELETED_ACCOUNT_MESSAGE
      : currentUser?.account_status === 'deactivated'
      ? DEACTIVATED_ACCOUNT_MESSAGE
      : null;

  useEffect(() => {
    if (!authChecking && inactiveReason) {
      void logout(inactiveReason);
    }
  }, [authChecking, inactiveReason, logout]);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
        {isBs ? 'Provjera sesije...' : 'Verifying session...'}
      </div>
    );
  }

  if (
    isPasswordRecoverySession ||
    initialRecoveryUrlSnapshot.hasImplicitRecoveryToken ||
    initialRecoveryUrlSnapshot.type === 'recovery'
  ) {
    return <Navigate to="/reset-password" replace />;
  }

  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  if (inactiveReason) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div
          role="alert"
          className="bg-white border border-red-200 rounded-xl max-w-md w-full p-6 space-y-4"
        >
          <h1 className="font-display text-lg font-semibold text-slate-900">
            {currentUser.account_status === 'deleted'
              ? isBs
                ? 'Profil je obrisan'
                : 'Profile Deleted'
              : isBs
              ? 'Profil je deaktiviran'
              : 'Profile Deactivated'}
          </h1>
          <p className="text-sm text-red-800">{inactiveReason}</p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => void logout(inactiveReason)}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg"
            >
              {isBs ? 'Nazad na prijavu' : 'Return to Sign In'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (currentUser.must_change_password) {
    return <Navigate to="/set-new-password" replace />;
  }

  if (currentUser.role !== allowedRole) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
          <h1 className="font-display text-lg font-semibold text-slate-900">
            {isBs
              ? 'Pristup ograničen za trenutnu ulogu'
              : 'Access Restricted for Current Role'}
          </h1>
          <p className="text-sm text-slate-600">
            {isBs ? (
              <>
                Prijavljeni ste kao <span className="font-semibold">{currentUser.full_name}</span> (
                <span className="font-mono">{currentUser.role}</span>), što nema ovlaštenje za
                otvaranje rute <span className="font-mono">/{allowedRole}</span>.
              </>
            ) : (
              <>
                You are signed in as <span className="font-semibold">{currentUser.full_name}</span> (
                <span className="font-mono">{currentUser.role}</span>), which does not have permission to open{' '}
                <span className="font-mono">/{allowedRole}</span>.
              </>
            )}
          </p>
          <div className="flex items-center gap-3 pt-2">
            <Link
              to={`/${currentUser.role}`}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg"
            >
              {isBs ? `Idi na /${currentUser.role}` : `Go to /${currentUser.role}`}
            </Link>
            <Link
              to="/login"
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              {isBs ? 'Prijava' : 'Sign In'}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (allowedRole === 'reception' && currentUser.hotel_id === null) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Pristup onemogućen — hotel nije dodijeljen
          </h1>
          <p className="text-sm text-slate-600">
            Vaš nalog recepcije trenutno nije povezan ni s jednim hotelom. Kontaktirajte
            administratora hotela ili sistemsku podršku.
          </p>
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void logout()}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg"
            >
              Nazad na prijavu
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (allowedRole === 'supervisor' || allowedRole === 'worker') {
    const hasAssignedIds =
      currentUser.hotel_id !== null && currentUser.assigned_departments.length > 0;
    const hotelDeptsLoaded =
      !isLoadingLive &&
      departments.some((d) => d.hotel_id === currentUser.hotel_id);
    const hasActiveDept =
      hasAssignedIds &&
      departments.some(
        (d) =>
          d.hotel_id === currentUser.hotel_id &&
          d.is_active === true &&
          currentUser.assigned_departments.includes(d.id)
      );

    if (!hasAssignedIds || (hotelDeptsLoaded && !hasActiveDept)) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Pristup onemogućen — odjel nije aktivan
            </h1>
            <p className="text-sm text-slate-600">
              Vaš dodijeljeni odjel trenutno nije aktivan. Kontaktirajte administratora hotela radi
              aktivacije ili ponovne dodjele odjela.
            </p>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => void logout()}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg"
              >
                Nazad na prijavu
              </button>
            </div>
          </div>
        </div>
      );
    }
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LoginPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/set-new-password" element={<SetNewPasswordPage />} />
          <Route path="/chat/:hotelId" element={<GuestChatPage />} />
          <Route path="/chat/:hotelId/" element={<GuestChatPage />} />
          <Route
            path="/superadmin"
            element={
              <RoleRouteGuard allowedRole="superadmin">
                <SuperAdminDashboard />
              </RoleRouteGuard>
            }
          />
          <Route
            path="/admin"
            element={
              <RoleRouteGuard allowedRole="admin">
                <HotelAdminDashboard />
              </RoleRouteGuard>
            }
          />
          <Route
            path="/supervisor"
            element={
              <RoleRouteGuard allowedRole="supervisor">
                <SupervisorDashboard />
              </RoleRouteGuard>
            }
          />
          <Route
            path="/worker"
            element={
              <RoleRouteGuard allowedRole="worker">
                <WorkerDashboard />
              </RoleRouteGuard>
            }
          />
          <Route
            path="/reception"
            element={
              <RoleRouteGuard allowedRole="reception">
                <ReceptionDashboard />
              </RoleRouteGuard>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
