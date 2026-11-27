import type { FundType } from '../types';

const envBase = import.meta.env.VITE_API_URL as string | undefined;
export const API_BASE = envBase !== undefined ? envBase.replace(/\/$/, '') : (import.meta.env.DEV ? 'http://localhost:3001' : '');

export const TOKEN_KEY = 'ecoforce_token';
export const ADMIN_TOKEN_KEY = 'ecoforce_admin_token';
export const AUTH_CHANGE_EVENT = 'ecoforce:auth-change';

export type TokenKind = 'member' | 'admin';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getToken(kind: TokenKind = 'member'): string | null {
  try {
    return window.localStorage.getItem(kind === 'admin' ? ADMIN_TOKEN_KEY : TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(kind: TokenKind, token: string): void {
  try {
    window.localStorage.setItem(kind === 'admin' ? ADMIN_TOKEN_KEY : TOKEN_KEY, token);
  } catch {
    /* stockage indisponible : la session restera en mémoire */
  }
  notifyAuthChange();
}

export function clearToken(kind: TokenKind): void {
  try {
    window.localStorage.removeItem(kind === 'admin' ? ADMIN_TOKEN_KEY : TOKEN_KEY);
  } catch {
    /* no-op */
  }
  notifyAuthChange();
}

export function notifyAuthChange(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

function inferTokenKind(path: string): TokenKind | 'none' {
  if (path === '/api/auth/member/login' || path === '/api/auth/admin/login') return 'none';
  if (path.startsWith('/api/admin/') || path.startsWith('/api/auth/admin/')) return 'admin';
  return 'member';
}

function extractMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const message = (payload as { message?: unknown }).message;
    if (Array.isArray(message)) return message.map(String).join(' · ');
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

function redirectOnUnauthorized(kind: TokenKind | 'none', path: string): void {
  if (kind === 'none' || path === '/api/auth/member/login' || path === '/api/auth/admin/login') return;
  clearToken(kind);
  const target = kind === 'admin' ? '/admin/gate' : '/login';
  if (window.location.pathname !== target) window.location.assign(target);
}

export interface RequestOptions {
  /** Force le type de jeton à utiliser ('none' pour une route publique). */
  token?: TokenKind | 'none';
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  const kind = options.token === undefined ? inferTokenKind(path) : options.token;
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  const token = kind === 'none' ? null : getToken(kind);
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.', 0);
  }

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      /* réponse non JSON */
    }
    const fallback =
      response.status === 401
        ? 'Votre session a expiré. Veuillez vous reconnecter.'
        : response.status === 403
          ? 'Accès refusé.'
          : `Une erreur est survenue (${response.status}).`;
    const message = extractMessage(payload, fallback);
    if (response.status === 401) redirectOnUnauthorized(kind, path);
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, body, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PATCH', path, body, options),
  delete: <T>(path: string, options?: RequestOptions) => request<T>('DELETE', path, undefined, options),

  /** Télécharge une réponse binaire (CSV) en conservant l'en-tête d'authentification. */
  async download(path: string, filename: string): Promise<void> {
    const headers: Record<string, string> = {};
    const token = getToken('admin') || getToken('member');
    if (token) headers.Authorization = `Bearer ${token}`;
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${path}`, { headers });
    } catch {
      throw new ApiError('Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.', 0);
    }
    if (!response.ok) {
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        /* no-op */
      }
      if (response.status === 401) redirectOnUnauthorized('admin', path);
      throw new ApiError(extractMessage(payload, `Téléchargement impossible (${response.status}).`), response.status);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Une erreur inattendue est survenue.';
}

export type { FundType };
