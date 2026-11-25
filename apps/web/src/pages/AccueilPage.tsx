import { Banknote, CalendarClock, Euro, Landmark, ShieldCheck, Sparkles, TrendingUp, Users } from 'lucide-react';
import { Link } from 'react-router-dom';

const FEATURES = [
  {
    icon: Landmark,
    title: 'Épargne et intérêts',
    description: 'Capital accumulé au prorata de l’exercice, intérêts composés à 10 %/mois, répartition prévue à la clôture.',
  },
  {
    icon: Banknote,
    title: 'Dettes et remboursements',
    description: 'Ajout, suivi des soldes actifs, remboursements partiels et projections. Intégrées dans le grand livre.',
  },
  {
    icon: TrendingUp,
    title: 'Analyse IA (locale)',
    description: 'Prévisions, scores de risque des membres, détection d’anomalies et recommandations issues du moteur sans clé.',
  },
  {
    icon: Euro,
    title: 'Validation de paiement',
    description: 'Les membres valident leurs cotisations : l’information à valider est affichée avant confirmation.',
  },
  {
    icon: ShieldCheck,
    title: 'Portail Administration',
    description: 'Pilotage de la mutalité, gestion des membres, réclamations, IA avancée et diffusion de mails.',
  },
];

const STEPS = [
  {
    title: 'Nos engagements',
    description: 'Exercice glissant à 12 mois, cotisations mensuelles et début/fin définis par l’administration.',
    icon: CalendarClock,
  },
  {
    title: 'Votre espace membre',
    description: 'Accès en temps réel à votre épargne, cotisations, dettes et réclamations depuis votre téléphone.',
    icon: Users,
  },
  {
    title: 'Notre portail privé',
    description: 'Accès sécurisé (code secret) à la pilotation de la mutualité, des finances et des an analyses.',
    icon: ShieldCheck,
  },
];

/** Accueil public : l’écran de bienvenue de l’application (pas de compte membre actif). */
export function AccueilPage() {
  return (
    <section className="landing">
      <div className="landing__hero">
        <span className="landing__eyebrow"><Sparkles size={16} /> ECOFORCE — La mutalité en ligne</span>
        <h1 className="landing__title">Gestion d’épargne et de crédit solidaire</h1>
        <p className="landing__subtitle">
          Une application de mutualité moderne, pour le suivi de l’épargne, des engagements, des dettes et des cotisations — avec analyse intelligente intégrée.
        </p>
        <div className="landing__actions">
          <Link to="/login" className="btn btn--primary"><Users size={16} /> Se connecter au portail membre</Link>
          <Link to="/admin/gate" className="btn btn--ghost"><ShieldCheck size={16} /> Accéder à l’administration (secret)</Link>
        </div>
        <div className="landing__stats">
          <div className="landing__stat"><strong><Landmark size={20} /></strong><span>Exercice à 12 mois</span></div>
          <div className="landing__stat"><strong><Euro size={20} /></strong><span>Intérêts composés 10 %</span></div>
          <div className="landing__stat"><strong><TrendingUp size={20} /></strong><span>Épargne en temps réel</span></div>
          <div className="landing__stat"><strong><ShieldCheck size={20} /></strong><span>Cotisations sécurisées</span></div>
        </div>
      </div>

      <div className="landing__features">
        {FEATURES.map((feature) => (
          <article key={feature.title} className="landing__feature">
            <span className="landing__feature-icon"><feature.icon size={22} /></span>
            <h3>{feature.title}</h3>
            <p>{feature.description}</p>
          </article>
        ))}
      </div>

      <div className="landing__steps">
        {STEPS.map((step) => (
          <div key={step.title} className="landing__step">
            <span className="landing__step-icon"><step.icon size={22} /></span>
            <h3>{step.title}</h3>
            <p>{step.description}</p>
          </div>
        ))}
      </div>

      <section className="landing__cta">
        <h2>Prêt à démarrer votre mutualité ?</h2>
        <p className="landing__cta-sub">Créez vos membres, configurez l’exercice et commencez à collecter ensemble.</p>
        <div className="landing__cta-actions">
          <Link to="/login" className="btn btn--primary"><Users size={16} /> Se connecter au portail membre</Link>
          <Link to="/admin/gate" className="btn btn--ghost"><ShieldCheck size={16} /> Accéder au portail admin (code secret)</Link>
        </div>
      </section>

      <div className="songo-footer"><span className="songo-pill">SONGOLOLO</span></div>
    </section>
  );
}
