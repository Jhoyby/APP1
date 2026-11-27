import {
  BookOpen,
  HandHeart,
  BrainCircuit,
  CalendarCheck,
  ChevronRight,
  ClipboardList,
  History,
  LayoutDashboard,
  Mail,
  ReceiptText,
  ScrollText,
  Settings,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';

interface NavTarget {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

const MEMBER_NAV: NavTarget[] = [
  { to: '/', label: 'Tableau de bord', icon: <LayoutDashboard size={19} />, end: true },
  { to: '/reclamations', label: 'Réclamations', icon: <ClipboardList size={19} /> },
  { to: '/historique', label: 'Historique', icon: <History size={19} /> },
];

const ADMIN_NAV: NavTarget[] = [
  { to: '/admin', label: 'Vue d’ensemble', icon: <LayoutDashboard size={19} />, end: true },
  { to: '/admin/membres', label: 'Membres', icon: <Users size={19} /> },
  { to: '/admin/finances', label: 'Finances', icon: <Wallet size={19} /> },
  { to: '/admin/assistances', label: 'Assistances', icon: <HandHeart size={19} /> },
  { to: '/admin/reclamations', label: 'Réclamations', icon: <ReceiptText size={19} /> },
  { to: '/admin/analyse-ia', label: 'Analyse IA', icon: <BrainCircuit size={19} /> },
  { to: '/admin/audit', label: 'Audit & grand livre', icon: <ScrollText size={19} /> },
  { to: '/admin/mails', label: 'Mails', icon: <Mail size={19} /> },
  { to: '/admin/settings', label: 'Paramètres', icon: <Settings size={19} /> },
  { to: '/admin/evolution', label: 'Évolution des cotisations', icon: <TrendingUp size={19} /> },
  { to: '/admin/cloture', label: 'Clôture d’exercice', icon: <CalendarCheck size={19} /> },
];

export function ThemeSidebar({ mode, onNavigate }: { mode: 'member' | 'admin'; onNavigate?: () => void }) {
  const { member, admin, logoutMember, logoutAdmin } = useAuth();
  const navigate = useNavigate();
  const isAdmin = mode === 'admin';
  const items = isAdmin ? ADMIN_NAV : MEMBER_NAV;
  const displayName = isAdmin ? admin?.fullName || 'Administrateur' : member?.fullName || 'Membre ECOFORCE';
  const displayCode = isAdmin ? 'Accès privilégié' : member?.memberCode || '—';

  const handleLogout = () => {
    if (isAdmin) logoutAdmin();
    else logoutMember();
    onNavigate?.();
    navigate('/', { replace: true });
  };

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <div className="brand-mark">
          <span>🌿</span>
        </div>
        <div>
          <strong>ECOFORCE</strong>
          <small>{isAdmin ? 'Espace de gestion' : 'Mutualité intelligente'}</small>
        </div>
      </div>

      <div className="sidebar__user">
        <div className="sidebar__avatar">{displayName.charAt(0).toUpperCase()}</div>
        <div className="sidebar__user-info">
          <strong>{displayName}</strong>
          <small>{displayCode}</small>
        </div>
        {isAdmin && <ShieldCheck size={16} className="sidebar__shield" />}
      </div>

      <nav className="sidebar__nav" aria-label={isAdmin ? 'Navigation administration' : 'Navigation membre'}>
        <span className="sidebar__section-label">{isAdmin ? 'ADMINISTRATION' : 'MON ESPACE'}</span>
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) => `sidebar__link ${isActive ? 'is-active' : ''}`}
          >
            {item.icon}
            <span>{item.label}</span>
            <ChevronRight size={15} className="sidebar__link-arrow" />
          </NavLink>
        ))}
      </nav>

      <div className="sidebar__footer">
        {isAdmin ? (
          <div className="sidebar__notice">
            <BookOpen size={16} />
            <span>Session admin limitée à 30 min d’inactivité.</span>
          </div>
        ) : (
          <div className="sidebar__notice">
            <BookOpen size={16} />
            <span>Vos données financières sont consultables à tout moment.</span>
          </div>
        )}
        <button type="button" className="sidebar__logout" onClick={handleLogout}>
          {isAdmin ? 'Quitter l’administration' : 'Se déconnecter'}
        </button>
        <span className="sidebar__version">ECOFORCE v1.0.0</span>
      </div>
    </aside>
  );
}
