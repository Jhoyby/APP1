import { ArrowRight, Landmark, ShieldCheck, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '../components/Card';
import { StatCard } from '../components/StatCard';

/** Accueil public : aucun compte membre n'est activé — lien vers les deux portails. */
export function AccueilPage() {
  return (
    <div className="page-stack">
      <section className="hero-card">
        <div className="hero-card__content">
          <span className="hero-card__eyebrow"><Landmark size={15} /> ECOFORCE — Accueil</span>
          <h2>Gestion de la mutualité</h2>
          <p>
            Accueil de l’application ECOFORCE. Vous n’êtes pas dans le compte d’un membre :
            accédez au portail membre ou à l’espace administration selon votre profil.
          </p>
        </div>
      </section>

      <div className="stats-grid">
        <StatCard label="Portail membre" value="Se connecter" icon={<Users size={20} />} tone="green" hint="Tableau de bord, cotisations, dettes, réclamations" />
        <StatCard label="Administration" value="Accéder" icon={<ShieldCheck size={20} />} tone="blue" hint="Pilotage, gestion, IA, mails" />
      </div>

      <div className="two-column">
        <Card title="Espace membre" subtitle="Rejoignez la mutalité" icon={<Users size={19} />}>
          <p className="hint-text">Vos engagements, votre épargne, vos dettes et vos réclamations sont suivis ici.</p>
          <Link to="/login" className="btn btn--primary btn--sm"><ArrowRight size={15} /> Se connecter au portail membre</Link>
        </Card>
        <Card title="Espace administration" subtitle="Pilotage de la mutalité" icon={<ShieldCheck size={19} />}>
          <p className="hint-text">Gestion des membres, finances, réclamations, analyse IA, mails.</p>
          <Link to="/admin/gate" className="btn btn--ghost btn--sm"><ArrowRight size={15} /> Accéder au portail admin (code secret)</Link>
        </Card>
      </div>
    </div>
  );
}
