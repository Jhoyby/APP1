import { Menu, WifiOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOnline } from '../hooks/useOnline';
import { ThemeSidebar } from './ThemeSidebar';

const TITLES: Record<string, { title: string; subtitle: string }> = {
  '/': { title: 'Tableau de bord', subtitle: 'Vue d’ensemble de votre exercice en cours' },
  '/reclamations': { title: 'Réclamations', subtitle: 'Signalez un problème et suivez sa résolution' },
  '/historique': { title: 'Historique', subtitle: 'Les résultats de vos exercices clôturés' },
  '/changer-mot-de-passe': { title: 'Sécurité du compte', subtitle: 'Choisissez votre nouveau mot de passe' },
  '/admin': { title: 'Vue d’ensemble', subtitle: 'Pilotage de la mutualité' },
  '/admin/membres': { title: 'Membres', subtitle: 'Gestion des comptes et des engagements' },
  '/admin/finances': { title: 'Finances', subtitle: 'Cotisations, prêts et remboursements' },
  '/admin/assistances': { title: 'Assistances sociales', subtitle: 'Mariage, maladie, décès — suivi du fonds social' },
  '/admin/reclamations': { title: 'Centre de réclamations', subtitle: 'Traitement et régularisation des demandes' },
  '/admin/analyse-ia': { title: 'Analyse intelligente', subtitle: 'Prévisions, scores de risque et détection d’anomalies' },
  '/admin/audit': { title: 'Audit & grand livre', subtitle: 'Traçabilité complète des opérations' },
  '/admin/mails': { title: 'Diffusion de mails', subtitle: 'Outbox, historique et broadcast vers les membres' },
  '/admin/settings': { title: 'Paramètres', subtitle: 'Taux d’intérêt, mode 404 et préférences globales' },
  '/admin/evolution': { title: 'Évolution des cotisations', subtitle: 'Suivi mensuel des cotisations de tous les membres' },
  '/admin/cloture': { title: 'Clôture d’exercice', subtitle: 'Répartition prorata et rapport final' },
};

export function Layout({ mode = 'member' }: { mode?: 'member' | 'admin' }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const online = useOnline();
  const location = useLocation();
  const navigate = useNavigate();
  const { member, admin, logoutMember, logoutAdmin } = useAuth();
  const page = TITLES[location.pathname] || (mode === 'admin' ? TITLES['/admin'] : TITLES['/']);
  const name = mode === 'admin' ? admin?.fullName || 'Administrateur' : member?.fullName || 'Membre';

  useEffect(() => setSidebarOpen(false), [location.pathname]);

  const handleLogout = () => {
    if (mode === 'admin') logoutAdmin();
    else logoutMember();
    navigate('/', { replace: true });
  };

  return (
    <div className={`app-shell ${mode === 'admin' ? 'app-shell--admin' : ''}`}>
      <div className={`sidebar-wrapper ${sidebarOpen ? 'is-open' : ''}`}>
        <ThemeSidebar mode={mode} onNavigate={() => setSidebarOpen(false)} />
      </div>
      {sidebarOpen && <button type="button" className="sidebar-overlay" aria-label="Fermer le menu" onClick={() => setSidebarOpen(false)} />}

      <div className="app-main">
        <header className="topbar">
          <div className="topbar__left">
            <button type="button" className="icon-button topbar__menu" onClick={() => setSidebarOpen((open) => !open)} aria-label="Ouvrir le menu">
              {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <div className="topbar__titles">
              <h1>{page.title}</h1>
              <p>{page.subtitle}</p>
            </div>
          </div>
          <div className="topbar__right">
            {!online && (
              <span className="offline-badge" title="Les données affichées peuvent être issues du cache">
                <WifiOff size={14} /> Hors ligne
              </span>
            )}
            {online && <span className="online-badge"><span className="online-badge__dot" /> En ligne</span>}
            <div className="topbar__user">
              <div className="topbar__avatar">{name.charAt(0).toUpperCase()}</div>
              <div className="topbar__user-info">
                <strong>{name}</strong>
                <small>{mode === 'admin' ? 'Administrateur' : member?.memberCode || 'Membre'}</small>
              </div>
            </div>
            <button type="button" className="btn btn--ghost btn--sm topbar__logout" onClick={handleLogout}>
              {mode === 'admin' ? 'Quitter l’administration' : 'Se déconnecter'}
            </button>
          </div>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
