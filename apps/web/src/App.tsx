import { LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { api } from './api/client';
import { AdminAI } from './pages/AdminAI';
import { AdminAssistances } from './pages/AdminAssistances';
import { AdminAudit } from './pages/AdminAudit';
import { AdminClaims } from './pages/AdminClaims';
import { AdminClose } from './pages/AdminClose';
import { AdminEvolution } from './pages/AdminEvolution';
import { AdminFinance } from './pages/AdminFinance';
import { AdminMembers } from './pages/AdminMembers';
import { AdminMails } from './pages/AdminMails';
import { AdminOverview } from './pages/AdminOverview';
import { AdminSettings } from './pages/AdminSettings';
import { ClaimsPage } from './pages/ClaimsPage';
import { LoginPage } from './pages/LoginPage';
import { MemberDashboard } from './pages/MemberDashboard';
import { MemberHistory } from './pages/MemberHistory';
import { AccueilPage } from './pages/AccueilPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PasswordChangePage } from './pages/PasswordChangePage';

function SessionLoader() {
  return (
    <div className="full-loader">
      <LoaderCircle size={30} className="spin" />
      <p>Vérification de votre session…</p>
    </div>
  );
}

function RequireMember({ children }: { children: ReactNode }) {
  const { memberToken, checkingSession } = useAuth();
  const location = useLocation();
  if (checkingSession) return <SessionLoader />;
  if (!memberToken) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { adminToken } = useAuth();
  const location = useLocation();
  if (!adminToken) return <Navigate to="/admin/gate" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

/** Force le changement de mot de passe avant tout accès membre. */
function PasswordChangeGate({ children }: { children: ReactNode }) {
  const { memberToken, requiresPasswordChange } = useAuth();
  const location = useLocation();
  const isAdminArea = location.pathname.startsWith('/admin');

  if (memberToken && requiresPasswordChange && !isAdminArea && location.pathname !== '/changer-mot-de-passe') {
    return <Navigate to="/changer-mot-de-passe" replace />;
  }
  if (location.pathname === '/changer-mot-de-passe' && memberToken && !requiresPasswordChange) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function RouteIndex() {
  const { adminToken, memberToken } = useAuth();
  if (adminToken) return <Navigate to="/admin" replace />;
  if (memberToken) return <RequireMember><MemberDashboard /></RequireMember>;
  return <AccueilPage />;
}

function RoutesView() {
  const { memberToken, adminToken } = useAuth();
  const [maintenance, setMaintenance] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get<{ maintenance: boolean }>('/api/public/settings')
      .then((settings) => {
        if (active) setMaintenance(settings.maintenance);
      })
      .catch(() => {
        /* statut non disponible : l'application continue normale */
      });
    return () => {
      active = false;
    };
  }, []);

  if (maintenance) return <NotFoundPage />;

  return (
    <PasswordChangeGate>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/admin/gate" element={<LoginPage />} />
        <Route path="/changer-mot-de-passe" element={<RequireMember><PasswordChangePage /></RequireMember>} />

        <Route path="/" element={<RouteIndex />} />
        <Route element={<RequireMember><Layout mode="member" /></RequireMember>}>
          <Route path="/reclamations" element={<ClaimsPage />} />
          <Route path="/historique" element={<MemberHistory />} />
        </Route>

        <Route element={<RequireAdmin><Layout mode="admin" /></RequireAdmin>}>
          <Route path="/admin" element={<AdminOverview />} />
          <Route path="/admin/membres" element={<AdminMembers />} />
          <Route path="/admin/finances" element={<AdminFinance />} />
          <Route path="/admin/assistances" element={<AdminAssistances />} />
          <Route path="/admin/reclamations" element={<AdminClaims />} />
          <Route path="/admin/analyse-ia" element={<AdminAI />} />
          <Route path="/admin/mails" element={<AdminMails />} />
          <Route path="/admin/settings" element={<AdminSettings />} />
          <Route path="/admin/evolution" element={<AdminEvolution />} />
          <Route path="/admin/audit" element={<AdminAudit />} />
          <Route path="/admin/cloture" element={<AdminClose />} />
        </Route>

        <Route path="*" element={<Navigate to={memberToken ? '/' : adminToken ? '/admin' : '/login'} replace />} />
      </Routes>
    </PasswordChangeGate>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <RoutesView />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
