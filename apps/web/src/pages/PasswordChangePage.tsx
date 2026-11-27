import { KeyRound, Leaf, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../api/client';
import { useToast } from '../components/Toast';

const PIN = /^\d{4}$/;
const STRONG_PASSWORD = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{10,}$/;

export function PasswordChangePage() {
  const { changePassword, member } = useAuth();
  const { success } = useToast();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!PIN.test(newPassword) && !STRONG_PASSWORD.test(newPassword)) {
      setError('Le nouveau mot de passe doit contenir 10 caractères minimum (majuscule, minuscule, chiffre, symbole) ou être un code PIN de 4 chiffres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      success('Mot de passe mis à jour. Bienvenue dans ECOFORCE !');
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="standalone-page">
      <div className="standalone-card">
        <div className="standalone-card__brand"><Leaf size={22} /> ECOFORCE</div>
        <div className="standalone-card__icon"><KeyRound size={26} /></div>
        <h1>Changement de mot de passe obligatoire</h1>
        <p>
          Bonjour {member?.fullName || 'membre'}, pour sécuriser votre compte, choisissez un nouveau mot de passe avant d’accéder à votre espace.
        </p>

        <Alert variant="info" title="Mot de passe temporaire">
          Votre mot de passe initial peut être remplacé. Conservez votre nouveau mot de passe en lieu sûr.
        </Alert>
        {error && <Alert variant="error">{error}</Alert>}

        <form onSubmit={submit} className="form-stack">
          <label className="field">
            <span>Mot de passe actuel</span>
            <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" />
          </label>
          <label className="field">
            <span>Nouveau mot de passe</span>
            <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" />
          </label>
          <label className="field">
            <span>Confirmer le nouveau mot de passe</span>
            <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" />
          </label>
          <ul className="password-rules">
            <li className={newPassword.length >= 10 ? 'is-valid' : ''}>10 caractères minimum</li>
            <li className={/[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword) ? 'is-valid' : ''}>Majuscule et minuscule</li>
            <li className={/\d/.test(newPassword) ? 'is-valid' : ''}>Au moins un chiffre</li>
            <li className={/[^A-Za-z0-9]/.test(newPassword) ? 'is-valid' : ''}>Au moins un symbole</li>
          </ul>
          <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
            {submitting ? 'Mise à jour…' : <><ShieldCheck size={17} /> Valider et continuer</>}
          </button>
        </form>
        <p className="standalone-card__footer"><LockKeyhole size={14} /> Votre session restera active sur cet appareil.</p>
      </div>
    </div>
  );
}
