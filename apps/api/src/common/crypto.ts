import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { argon2id } from '@noble/hashes/argon2.js';

const ARGON_PARAMS = { m: 19456, t: 2, p: 1, dkLen: 32 };
const PARAMS_STRING = `m=${ARGON_PARAMS.m},t=${ARGON_PARAMS.t},p=${ARGON_PARAMS.p}`;

const toBase64Url = (input: Uint8Array): string =>
  Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');

const fromBase64Url = (input: string): Buffer =>
  Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/** Hash Argon2id avec sel aléatoire, au format `argon2id$params$salt$hash`. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = argon2id(Buffer.from(password, 'utf8'), salt, ARGON_PARAMS);
  return `argon2id$${PARAMS_STRING}$${salt.toString('base64')}$${Buffer.from(hash).toString('base64')}`;
}

export function verifyPassword(stored: string, password: string): boolean {
  try {
    const [algorithm, params, saltB64, hashB64] = stored.split('$');
    if (algorithm !== 'argon2id' || !params || !saltB64 || !hashB64) return false;
    const parsed = Object.fromEntries(
      params.split(',').map((entry) => [entry.split('=')[0], Number(entry.split('=')[1])]),
    );
    const expected = Buffer.from(hashB64, 'base64');
    const actual = Buffer.from(
      argon2id(Buffer.from(password, 'utf8'), Buffer.from(saltB64, 'base64'), {
        m: parsed.m,
        t: parsed.t,
        p: parsed.p,
        dkLen: expected.length,
      }),
    );
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export interface JwtPayload {
  sub: string;
  role: 'MEMBER' | 'SUPER_ADMIN' | 'TEMP';
  typ: 'access' | 'temp' | 'admin';
  ver?: number;
  iat: number;
  exp: number;
}

export function signJwt(payload: Omit<JwtPayload, 'iat' | 'exp'>, secret: string, ttlSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  const body: JwtPayload = { ...payload, iat: now, exp: now + ttlSeconds };
  const header = toBase64Url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const claims = toBase64Url(Buffer.from(JSON.stringify(body)));
  const signature = createHmac('sha256', secret).update(`${header}.${claims}`).digest();
  return `${header}.${claims}.${toBase64Url(signature)}`;
}

export function verifyJwt(token: string, secret: string): JwtPayload | null {
  try {
    const [header, claims, signature] = token.split('.');
    if (!header || !claims || !signature) return null;
    const expected = createHmac('sha256', secret).update(`${header}.${claims}`).digest();
    const actual = fromBase64Url(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(fromBase64Url(claims).toString('utf8')) as JwtPayload;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function safeEqualText(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

export function randomToken(): string {
  return toBase64Url(randomBytes(32));
}

export function passwordIsStrong(password: string): boolean {
  return (
    password.length >= 10 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

/** Génère un mot de passe aléatoire fort (utilisé quand l'admin ne fournit pas le sien). */
export function randomPassword(length = 12): string {
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digit = '23456789';
  const symbol = '!@#$%*?';
  const all = lower + upper + digit + symbol;
  const pick = (set: string, n: number): string => {
    let out = '';
    const bytes = randomBytes(n);
    for (let i = 0; i < n; i += 1) out += set[bytes[i] % set.length];
    return out;
  };
  const size = Math.max(10, length);
  const required = [pick(lower, 1), pick(upper, 1), pick(digit, 1), pick(symbol, 1)];
  const rest = pick(all, size - required.length).split('');
  const pool = [...required, ...rest];
  // mélange Fisher–Yates
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = randomBytes(1)[0] % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.join('');
}
