import { Home, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { Card } from '../components/Card';

export function NotFoundPage() {
  const [disabled, setDisabled] = useState(false);

  const disableMode = async () => {
    setDisabled(true);
    try {
      await api.patch('/api/admin/settings', { maintenance404: false });
      window.location.reload();
    } catch {
      setDisabled(false);
    }
  };

  return (
    <div className="page-stack">
      <section className="hero-card hero-card--admin">
        <div className="hero-card__content">
          <span className="hero-card__eyebrow"><TriangleAlert size={15} /> Mode 404 activé</span>
          <h2>404 — Page introuvable</h2>
          <p>
            Le site est en mode 404 : toutes les pages affichent ce message. L’accès aux données de l’application est bloqué
            jusqu’à désactivation du mode par l’administration.
          </p>
        </div>
      </section>
      <Card title="Besoin d’aide ?" subtitle="Rédigez un message" icon={<Home size={19} />}>
        <p className="hint-text">
          Contactez l’administration de l’entreprise ou votre membre référent pour désactiver le mode 404 et rétablir l’accès.
        </p>
        <div className="payment-actions">
          <button type="button" className="btn btn--primary" disabled={disabled} onClick={() => void disableMode()}>
            {disabled ? 'Désactivation…' : 'Désactiver le mode 404'}
          </button>
          <Link to="/login" className="btn btn--ghost"><Home size={15} /> Page de connexion</Link>
        </div>
      </Card>
    </div>
  );
}
