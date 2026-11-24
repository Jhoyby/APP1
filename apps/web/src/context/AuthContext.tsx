import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AUTH_CHANGE_EVENT,
  ApiError,
  api,
  clearToken,
  getToken,
  setToken,
} from '../api/client';
import type {
  AdminProfile,
  ChangePasswordResponse,
  LoginAdminResponse,
  LoginMemberResponse,
  MemberProfile,
} from '../types';

const MEMBER_CACHE_KEY = 'ecoforce_member';
const TEMP_PASSWORD_KEY = 'ecoforce_temp_password';
const ADMIN_LAST_SEEN_KEY = 'ecoforce_admin_last_seen';
const ADMIN_INACTIVITY_MS = 30 * 60 * 1000;

interface AuthContextValue {
  member: MemberProfile | null;
  admin: AdminProfile | null;
  memberToken: string | null;
  adminToken: string | null;
  requiresPasswordChange: boolean;
  checkingSession: boolean;
  loginMember: (phone: string, password: string) => Promise<LoginMemberResponse>;
  loginAdmin: (secret: string, password: string) => Promise<LoginAdminResponse>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logoutMember: () => void;
  logoutAdmin: () => void;
  logoutAll: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readCachedMember(): MemberProfile | null {
  try {
    const raw = window.localStorage.getItem(MEMBER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as MemberProfile) : null;
  } catch {
    return null;
  }
}

function readTempFlag(): boolean {
  try {
    return window.localStorage.getItem(TEMP_PASSWORD_KEY) === '1';
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [memberToken, setMemberToken] = useState<string | null>(() => getToken('member'));
  const [adminToken, setAdminToken] = useState<string | null>(() => getToken('admin'));
  const [member, setMember] = useState<MemberProfile | null>(() => readCachedMember());
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [requiresPasswordChange, setRequiresPasswordChange] = useState(readTempFlag);
  const [checkingSession, setCheckingSession] = useState(() => !!getToken('member') && !readTempFlag());
  const lastActivity = useRef<number>(Date.now());

  const clearMemberSession = useCallback(() => {
    clearToken('member');
    setMemberToken(null);
    setMember(null);
    setRequiresPasswordChange(false);
    try {
      window.localStorage.removeItem(MEMBER_CACHE_KEY);
      window.localStorage.removeItem(TEMP_PASSWORD_KEY);
    } catch {
      /* no-op */
    }
  }, []);

  const clearAdminSession = useCallback(() => {
    clearToken('admin');
    setAdminToken(null);
    setAdmin(null);
    try {
      window.localStorage.removeItem(ADMIN_LAST_SEEN_KEY);
    } catch {
      /* no-op */
    }
  }, []);

  // Synchronise les onglets et les redirections déclenchées par le client API.
  useEffect(() => {
    const sync = () => {
      setMemberToken(getToken('member'));
      setAdminToken(getToken('admin'));
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === 'ecoforce_token' || event.key === 'ecoforce_admin_token') sync();
    };
    window.addEventListener(AUTH_CHANGE_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Hydrate le profil membre depuis /api/auth/me (sauf session temporaire).
  useEffect(() => {
    if (!memberToken) {
      setCheckingSession(false);
      return;
    }
    if (requiresPasswordChange) {
      setCheckingSession(false);
      return;
    }
    let cancelled = false;
    setCheckingSession(true);
    api
      .get<MemberProfile>('/api/auth/me')
      .then((profile) => {
        if (cancelled) return;
        setMember(profile);
        try {
          window.localStorage.setItem(MEMBER_CACHE_KEY, JSON.stringify(profile));
        } catch {
          /* no-op */
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 403) {
          setRequiresPasswordChange(true);
          try {
            window.localStorage.setItem(TEMP_PASSWORD_KEY, '1');
          } catch {
            /* no-op */
          }
        } else if (!(error instanceof ApiError) || error.status === 401 || error.status === 0) {
          clearMemberSession();
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, [memberToken, requiresPasswordChange, clearMemberSession]);

  // Vérifie la session admin et applique une déconnexion après 30 min d'inactivité.
  useEffect(() => {
    if (!adminToken) {
      setAdmin(null);
      return;
    }
    let cancelled = false;
    api
      .get<AdminProfile>('/api/auth/admin/me', { token: 'admin' })
      .then((profile) => {
        if (!cancelled) setAdmin(profile);
      })
      .catch(() => {
        if (!cancelled) clearAdminSession();
      });

    const markActivity = () => {
      lastActivity.current = Date.now();
      try {
        window.localStorage.setItem(ADMIN_LAST_SEEN_KEY, String(lastActivity.current));
      } catch {
        /* no-op */
      }
    };
    try {
      const stored = Number(window.localStorage.getItem(ADMIN_LAST_SEEN_KEY) || 0);
      lastActivity.current = stored > 0 ? stored : Date.now();
    } catch {
      lastActivity.current = Date.now();
    }
    markActivity();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll'];
    events.forEach((event) => window.addEventListener(event, markActivity, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity.current > ADMIN_INACTIVITY_MS) clearAdminSession();
    }, 30_000);
    return () => {
      cancelled = true;
      events.forEach((event) => window.removeEventListener(event, markActivity));
      window.clearInterval(timer);
    };
  }, [adminToken, clearAdminSession]);

  const loginMember = useCallback(async (phone: string, password: string) => {
    const response = await api.post<LoginMemberResponse>(
      '/api/auth/member/login',
      { phone, password },
      { token: 'none' },
    );
    setToken('member', response.token);
    setMemberToken(response.token);
    setMember(response.member);
    setRequiresPasswordChange(response.requiresPasswordChange);
    try {
      window.localStorage.setItem(MEMBER_CACHE_KEY, JSON.stringify(response.member));
      window.localStorage.setItem(TEMP_PASSWORD_KEY, response.requiresPasswordChange ? '1' : '0');
    } catch {
      /* no-op */
    }
    return response;
  }, []);

  const loginAdmin = useCallback(async (secret: string, password: string) => {
    const response = await api.post<LoginAdminResponse>(
      '/api/auth/secret-gate/admin',
      { secret, password },
      { token: 'none' },
    );
    setToken('admin', response.token);
    setAdminToken(response.token);
    setAdmin(response.admin);
    lastActivity.current = Date.now();
    return response;
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const response = await api.post<ChangePasswordResponse>('/api/auth/password/change', { currentPassword, newPassword });
      setToken('member', response.token);
      setMemberToken(response.token);
      setRequiresPasswordChange(false);
      try {
        window.localStorage.removeItem(TEMP_PASSWORD_KEY);
        window.localStorage.setItem(MEMBER_CACHE_KEY, JSON.stringify({ ...member, mustChangePassword: false }));
      } catch {
        /* no-op */
      }
      setMember((current) => (current ? { ...current, mustChangePassword: false } : current));
    },
    [member],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      member,
      admin,
      memberToken,
      adminToken,
      requiresPasswordChange,
      checkingSession,
      loginMember,
      loginAdmin,
      changePassword,
      logoutMember: clearMemberSession,
      logoutAdmin: clearAdminSession,
      logoutAll: () => {
        clearMemberSession();
        clearAdminSession();
      },
    }),
    [
      admin,
      adminToken,
      changePassword,
      checkingSession,
      clearAdminSession,
      clearMemberSession,
      loginAdmin,
      loginMember,
      member,
      memberToken,
      requiresPasswordChange,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth doit être utilisé dans un AuthProvider.');
  return context;
}
