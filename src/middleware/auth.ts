import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { hashTokenSha256, verifySessionToken } from '../lib/auth-crypto.ts';
import {
  getDbSessionByTokenHash,
  getOrCreateWebsiteSettings,
  getUserByEmail,
  getUserById,
  getUserByUid,
  upsertFirebaseUser,
} from '../db/queries.ts';

export interface AuthenticatedUser {
  id: number | null;
  uid: string;
  email: string;
  role: 'customer' | 'admin';
  isBlocked: boolean;
  mustChangePassword: boolean;
}

export class SessionBackendUnavailableError extends Error {
  constructor(message = 'Session store is temporarily unavailable.') {
    super(message);
    this.name = 'SessionBackendUnavailableError';
  }
}

export interface DbSessionRecord {
  id: number;
  tokenHash: string;
  userId: number | null;
  role: string;
  email: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface ResolvedAuthResult {
  user: AuthenticatedUser;
  source: 'db_session' | 'hmac' | 'firebase';
  dbSession?: DbSessionRecord;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
  authToken?: string;
  authSource?: 'db_session' | 'hmac' | 'firebase';
  authDbSession?: DbSessionRecord;
}

export const CUSTOMER_COOKIE_NAME = 'anx_customer_session';
export const ADMIN_COOKIE_NAME = 'anx_admin_session';

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = (req.headers['x-forwarded-proto'] || '').toString().toLowerCase();
  if (forwardedProto.split(',')[0].trim() === 'https') return true;
  const origin = (req.headers.origin || '').toString().toLowerCase();
  if (origin.startsWith('https://')) return true;
  return false;
}

export function appendSetCookie(res: Response, cookieHeader: string) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieHeader);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing.map(String), cookieHeader]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieHeader]);
  }
}

export function setSessionCookie(
  req: Request,
  res: Response,
  cookieName: string,
  token: string,
  maxAgeSeconds = 60 * 60 * 24 * 7
) {
  const https = isHttpsRequest(req);
  const attrs = https
    ? `Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`
    : `Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax`;
  appendSetCookie(res, `${cookieName}=${encodeURIComponent(token)}; ${attrs}`);
}

export function clearSessionCookie(req: Request, res: Response, cookieName: string) {
  const https = isHttpsRequest(req);
  const attrs = https
    ? 'Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; Max-Age=0; HttpOnly; SameSite=Lax';
  appendSetCookie(res, `${cookieName}=; ${attrs}`);
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      const val = decodeURIComponent(rawVal);
      if (key) out[key] = val;
    } catch {
      if (key) out[key] = rawVal;
    }
  }
  return out;
}

export async function getConfiguredAdminEmail(): Promise<string> {
  try {
    const settings = await getOrCreateWebsiteSettings();
    return (
      process.env.ADMIN_EMAIL ||
      settings.adminEmail ||
      'deepakdas2357937738@gmail.com'
    )
      .toLowerCase()
      .trim();
  } catch {
    return (process.env.ADMIN_EMAIL || 'deepakdas2357937738@gmail.com')
      .toLowerCase()
      .trim();
  }
}

export async function resolveTokenWithMeta(token: string): Promise<ResolvedAuthResult | null> {
  if (!token) return null;

  // 1. Verify persisted PostgreSQL session record first (supports server restarts & revocation)
  let dbSession: DbSessionRecord | null = null;
  try {
    dbSession = await getDbSessionByTokenHash(hashTokenSha256(token));
  } catch (err) {
    const msg = err instanceof Error && err.message.trim()
      ? err.message
      : 'Database temporarily unavailable. Please try again.';
    throw new SessionBackendUnavailableError(msg);
  }

  if (dbSession) {
    if (dbSession.userId !== null) {
      let dbUser;
      try {
        dbUser = await getUserById(dbSession.userId);
      } catch (err) {
        const msg = err instanceof Error && err.message.trim()
          ? err.message
          : 'Database temporarily unavailable. Please try again.';
        throw new SessionBackendUnavailableError(msg);
      }
      if (!dbUser) return null;
      return {
        user: {
          id: dbUser.id,
          uid: dbUser.uid,
          email: dbUser.email,
          role: dbUser.role === 'admin' ? 'admin' : 'customer',
          isBlocked: dbUser.isBlocked,
          mustChangePassword: dbUser.mustChangePassword,
        },
        source: 'db_session',
        dbSession,
      };
    }
    if (dbSession.role === 'admin') {
      let adminUser = null;
      try {
        adminUser = await getUserByEmail(dbSession.email);
      } catch (err) {
        const msg = err instanceof Error && err.message.trim()
          ? err.message
          : 'Database temporarily unavailable. Please try again.';
        throw new SessionBackendUnavailableError(msg);
      }
      return {
        user: {
          id: adminUser?.id ?? null,
          uid: adminUser?.uid ?? 'admin-console',
          email: dbSession.email,
          role: 'admin',
          isBlocked: adminUser?.isBlocked ?? false,
          mustChangePassword: adminUser?.mustChangePassword ?? false,
        },
        source: 'db_session',
        dbSession,
      };
    }
    return null;
  }

  // 2. Fallback: stateless HMAC token (requires valid AUTH_SESSION_SECRET match)
  const customSession = verifySessionToken(token);
  if (customSession) {
    if (customSession.role === 'admin' && customSession.uid === 'admin-console') {
      return {
        user: {
          id: null,
          uid: 'admin-console',
          email: customSession.email,
          role: 'admin',
          isBlocked: false,
          mustChangePassword: false,
        },
        source: 'hmac',
      };
    }
    let dbUser;
    try {
      dbUser = await getUserByUid(customSession.uid);
    } catch (err) {
      throw new SessionBackendUnavailableError(
        err instanceof Error ? err.message : 'Unable to verify HMAC session user.'
      );
    }
    if (!dbUser) return null;
    return {
      user: {
        id: dbUser.id,
        uid: dbUser.uid,
        email: dbUser.email,
        role: dbUser.role === 'admin' ? 'admin' : 'customer',
        isBlocked: dbUser.isBlocked,
        mustChangePassword: dbUser.mustChangePassword,
      },
      source: 'hmac',
    };
  }

  // 3. Verify Firebase ID token (for Google Sign-In)
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }

  try {
    const email = (decoded.email || '').toLowerCase().trim();
    const adminEmail = await getConfiguredAdminEmail();
    const isAdminEmail = email !== '' && email === adminEmail;
    const dbUser = await upsertFirebaseUser({
      uid: decoded.uid,
      email: email || `${decoded.uid}@firebase.local`,
      fullName: typeof decoded.name === 'string' ? decoded.name : '',
      role: isAdminEmail ? 'admin' : 'customer',
    });
    return {
      user: {
        id: dbUser.id,
        uid: dbUser.uid,
        email: dbUser.email,
        role: dbUser.role === 'admin' || isAdminEmail ? 'admin' : 'customer',
        isBlocked: dbUser.isBlocked,
        mustChangePassword: dbUser.mustChangePassword,
      },
      source: 'firebase',
    };
  } catch (err) {
    throw new SessionBackendUnavailableError(
      err instanceof Error ? err.message : 'Unable to synchronize verified Firebase user.'
    );
  }
}

export async function resolveToken(token: string): Promise<AuthenticatedUser | null> {
  const resolved = await resolveTokenWithMeta(token);
  return resolved ? resolved.user : null;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://dknexora.github.io',
  'https://autonexai.in',
  'https://www.autonexai.in',
  'https://autonexai.com',
  'https://www.autonexai.com',
];

function normalizeOriginEntry(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export function isAllowedCorsOrigin(origin?: string | null): boolean {
  if (!origin) return false;
  const normalized = normalizeOriginEntry(origin);
  if (!normalized) return false;

  const allowed = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  if (process.env.APP_URL) {
    const appOrigin = normalizeOriginEntry(process.env.APP_URL);
    if (appOrigin) allowed.add(appOrigin);
  }
  if (process.env.CORS_ORIGINS) {
    for (const item of process.env.CORS_ORIGINS.split(',')) {
      const originEntry = normalizeOriginEntry(item);
      if (originEntry) allowed.add(originEntry);
    }
  }

  if (allowed.has(normalized)) return true;

  if (
    process.env.NODE_ENV !== 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)
  ) {
    return true;
  }
  return false;
}

export function verifyCsrfForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const hasCustomHeader =
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    Boolean(req.headers['x-csrf-token']);
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if ((originHost === host || isAllowedCorsOrigin(origin)) && hasCustomHeader) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
  return hasCustomHeader;
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[CUSTOMER_COOKIE_NAME] || cookies[ADMIN_COOKIE_NAME] || '';
  }

  if (token) {
    try {
      const resolved = await resolveToken(token);
      if (resolved && !resolved.isBlocked) {
        req.authUser = resolved;
        req.authToken = token;
      }
    } catch {
      // Ignore invalid optional token
    }
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const candidateTokens: Array<{ token: string; fromCookie: boolean }> = [];

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) candidateTokens.push({ token: bearer, fromCookie: false });
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[CUSTOMER_COOKIE_NAME]) {
      candidateTokens.push({ token: cookies[CUSTOMER_COOKIE_NAME], fromCookie: true });
    }
    if (cookies[ADMIN_COOKIE_NAME]) {
      candidateTokens.push({ token: cookies[ADMIN_COOKIE_NAME], fromCookie: true });
    }
  }

  if (candidateTokens.length === 0) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  if (candidateTokens.some((c) => c.fromCookie) && !verifyCsrfForCookieMutation(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }

  try {
    let resolved: ResolvedAuthResult | null = null;
    let matchedToken = '';
    for (const candidate of candidateTokens) {
      const attempt = await resolveTokenWithMeta(candidate.token);
      if (attempt) {
        resolved = attempt;
        matchedToken = candidate.token;
        break;
      }
    }

    if (!resolved) {
      res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      return;
    }
    if (resolved.user.isBlocked) {
      res.status(403).json({ error: 'Your account has been suspended. Please contact support.' });
      return;
    }
    req.authUser = resolved.user;
    req.authToken = matchedToken;
    req.authSource = resolved.source;
    req.authDbSession = resolved.dbSession;
    next();
  } catch (err) {
    if (err instanceof SessionBackendUnavailableError) {
      res.status(503).json({ error: 'Database temporarily unavailable. Please try again.' });
      return;
    }
    res.status(401).json({ error: 'Authentication verification failed.' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  let token = '';
  let fromCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[ADMIN_COOKIE_NAME]) {
      token = cookies[ADMIN_COOKIE_NAME];
      fromCookie = true;
    }
  }

  if (!token) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }

  if (fromCookie && !verifyCsrfForCookieMutation(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }

  try {
    const resolved = await resolveTokenWithMeta(token);
    if (!resolved) {
      res.status(401).json({ error: 'Invalid or expired admin session.' });
      return;
    }
    if (resolved.user.isBlocked) {
      res.status(403).json({ error: 'Account suspended.' });
      return;
    }
    if (resolved.user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    req.authUser = resolved.user;
    req.authToken = token;
    req.authSource = resolved.source;
    req.authDbSession = resolved.dbSession;
    next();
  } catch (err) {
    if (err instanceof SessionBackendUnavailableError) {
      res.status(503).json({ error: 'Database temporarily unavailable. Please try again.' });
      return;
    }
    res.status(401).json({ error: 'Administrator verification failed.' });
  }
};
