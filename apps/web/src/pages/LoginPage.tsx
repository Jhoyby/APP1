import { ArrowRight, BadgeCheck, Eye, EyeOff, Leaf, LockKeyhole, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Toast';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../api/client';
import { useToast } from '../components/Toast';

const VERSION = 'v1.0.0 · build 2026.11';
const CLICKS_REQUIRED = 5;
const CLICK_WINDOW_MS = 3000;
const GESTURE_WINDOW_MS = 12_000;
const LONG_PRESS_MS = 1500;

export function LoginPage() {
  const { loginMember, loginAdmin, memberToken, requiresPasswordChange, checkingSession } = useAuth();
  const { success } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [gateOpen, setGateOpen] = useState(location.pathname === '/admin/gate');
  const [secret, setSecret] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [gateSubmitting, setGateSubmitting] = useState(false);
  const [gateError, setGateError] = useState('');

  const clickTimestamps = useRef<number[]>([]);
  const gestureUnlockedUntil = useRef(0);
  const longPressTimer = useRef<number | null>(null);

  useEffect(() => {
    if (location.pathname === '/admin/gate') setGateOpen(true);
  }, [location.pathname]);

  useEffect(() => {
    if (location.pathname === '/login' && memberToken && !requiresPasswordChange && !checkingSession) {
      navigate('/', { replace: true });
    }
  }, [location.pathname, memberToken, navigate, requiresPasswordChange, checkingSession]);

  useEffect(
    () => () => {
      if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current);
    },
    [],
  );

  const onVersionClick = () => {
    const now = Date.now();
    clickTimestamps.current = [...clickTimestamps.current.filter((time) => now - time < CLICK_WINDOW_MS), now].slice(-CLICKS_REQUIRED);
    if (clickTimestamps.current.length >= CLICKS_REQUIRED) {
      gestureUnlockedUntil.current = now + GESTURE_WINDOW_MS;
      clickTimestamps.current = [];
    }
  };

  const cancelLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const onLogoPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (Date.now() > gestureUnlockedUntil.current) return;
    cancelLongPress();
    longPressTimer.current = window.setTimeout(() => {
      gestureUnlockedUntil.current = 0;
      setGateError('');
      setGateOpen(true);
      longPressTimer.current = null;
    }, LONG_PRESS_MS);
  };

  const closeGate = () => {
    setGateOpen(false);
    setGateError('');
    setSecret('');
    setMasterPassword('');
    if (location.pathname === '/admin/gate') navigate('/login', { replace: true });
  };

  const submitMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    if (!phone.trim() || !password) {
      setFormError('Veuillez saisir votre numéro de téléphone et votre code PIN.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await loginMember(phone.trim(), password);
      success(result.requiresPasswordChange ? 'Choisissez un nouveau mot de passe pour continuer.' : `Bienvenue ${result.member.fullName} !`);
      navigate(result.requiresPasswordChange ? '/changer-mot-de-passe' : '/', { replace: true });
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const submitAdmin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setGateError('');
    if (!secret.trim() || !masterPassword) {
      setGateError('Le code secret et le mot de passe maître sont requis.');
      return;
    }
    setGateSubmitting(true);
    try {
      const result = await loginAdmin(secret.trim(), masterPassword);
      success(`Portail administrateur ouvert, ${result.admin.fullName}.`);
      setGateOpen(false);
      navigate('/admin', { replace: true });
    } catch (err) {
      setGateError(errorMessage(err));
    } finally {
      setGateSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-page__glow login-page__glow--one" />
      <div className="login-page__glow login-page__glow--two" />

      <div className="login-layout">
        <section className="login-hero">
          <div className="login-hero__top" onPointerDown={onLogoPointerDown} onPointerUp={cancelLongPress} onPointerLeave={cancelLongPress} onPointerCancel={cancelLongPress} onContextMenu={(event) => event.preventDefault()}>
            <div className="login-logo">
              <span className="login-logo__leaf">🌿</span>
              <span>ECOFORCE</span>
            </div>
            <p className="login-hero__tagline">L’épargne collective, en toute transparence.</p>
          </div>

          <div className="login-hero__content">
            <span className="pill"><Sparkles size={14} /> Gestion intelligente de mutualité</span>
            <h2>12 mois pour construire ensemble quelque chose de solide.</h2>
            <p>
              Suivez vos cotisations en temps réel, gardez un œil sur vos dettes et découvrez votre part finale calculée au prorata de votre épargne.
            </p>
            <div className="login-features">
              <div><span><TrendingUp size={18} /></span><div><strong>Intérêts composés maîtrisés</strong><small>Simulation du mois suivant en un coup d’œil</small></div></div>
              <div><span><BadgeCheck size={18} /></span><div><strong>Audit horodaté</strong><small>Chaque opération est tracée et consultable</small></div></div>
              <div><span><ShieldCheck size={18} /></span><div><strong>Données sécurisées</strong><small>Accès protégé par code PIN et mot de passe</small></div></div>
            </div>
          </div>
          <p className="login-hero__footer">© 2026 ECOFORCE · Caisse d’épargne & crédit solidaire</p>
        </section>

        <section className="login-panel">
          <div className="login-card">
            <div className="login-card__mobile-brand">
              <Leaf size={22} /> <strong>ECOFORCE</strong>
            </div>
            <span className="login-card__eyebrow">Espace membre</span>
            <h1>Content de vous revoir 👋</h1>
            <p className="login-card__intro">Connectez-vous pour consulter votre tableau de bord.</p>

            {formError && <Alert variant="error" title="Connexion impossible">{formError}</Alert>}

            <form onSubmit={submitMember} className="form-stack">
              <label className="field">
                <span>Numéro de téléphone</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="Ex. +243 970 000 000"
                  autoComplete="username"
                  inputMode="tel"
                />
              </label>
              <label className="field">
                <span>Code PIN / Mot de passe</span>
                <div className="input-with-action">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Votre code personnel"
                    autoComplete="current-password"
                  />
                  <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
                {submitting ? 'Connexion en cours…' : <>Se connecter <ArrowRight size={17} /></>}
              </button>
            </form>

            <p className="login-card__hint"><LockKeyhole size={14} /> Votre accès est strictement personnel. Ne partagez jamais votre code PIN.</p>
            <button type="button" className="version-link" onClick={onVersionClick}>{VERSION}</button>
          </div>
        </section>
      </div>

      <Modal
        open={gateOpen}
        onClose={closeGate}
        title="Portail de gestion sécurisé"
        subtitle="Authentification renforcée — accès réservé"
        size="sm"
      >
        <Alert variant="warning" title="Espace confidentiel">
          Toute tentative non autorisée est enregistrée. Après 3 échecs, l’accès est verrouillé 30 minutes.
        </Alert>
        {gateError && <Alert variant="error">{gateError}</Alert>}
        <form onSubmit={submitAdmin} className="form-stack">
          <label className="field">
            <span>Code secret</span>
            <input type="password" value={secret} onChange={(event) => setSecret(event.target.value)} autoComplete="off" placeholder="Code de la passerelle" />
          </label>
          <label className="field">
            <span>Mot de passe maître</span>
            <input type="password" value={masterPassword} onChange={(event) => setMasterPassword(event.target.value)} autoComplete="off" placeholder="Mot de passe administrateur" />
          </label>
          <button type="submit" className="btn btn--primary btn--block" disabled={gateSubmitting}>
            {gateSubmitting ? 'Vérification…' : 'Accéder à l’administration'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
