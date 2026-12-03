import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isInternalOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (!host) return true;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  if (host.endsWith('.internal') || host.endsWith('.local')) return true;
  return !host.includes('.');
}

export interface SafeDbConnectionMeta {
  mode: 'DATABASE_URL' | 'SQL_VARS' | 'UNCONFIGURED';
  host: string;
  port: number;
  database: string;
  sslEnabled: boolean;
}

export function buildPoolConfig(): PoolConfig {
  const connectionString = stripWrappingQuotes(process.env.DATABASE_URL || '');
  const sslSetting = stripWrappingQuotes(
    process.env.DB_SSL || process.env.SQL_SSL || ''
  ).toLowerCase();

  if (connectionString) {
    let hostname = '';
    let sslMode = '';
    try {
      const parsed = new URL(connectionString);
      hostname = parsed.hostname;
      sslMode = (parsed.searchParams.get('sslmode') || '').trim().toLowerCase();
    } catch {
      // Fallback if connectionString is non-standard
    }

    const isLocalOrInternal =
      isInternalOrLocalHost(hostname) ||
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1');

    const explicitSsl =
      sslMode === 'require' ||
      sslMode === 'verify-ca' ||
      sslMode === 'verify-full' ||
      sslSetting === 'true';

    const useSsl =
      sslSetting === 'false' || sslMode === 'disable'
        ? false
        : explicitSsl || (!isLocalOrInternal && process.env.NODE_ENV === 'production')
          ? { rejectUnauthorized: false }
          : undefined;

    return {
      connectionString,
      ...(useSsl !== undefined ? { ssl: useSsl } : {}),
      max: 10,
      connectionTimeoutMillis: 15000,
    };
  }

  const host = stripWrappingQuotes(process.env.SQL_HOST || process.env.PGHOST || '') || undefined;
  const portRaw = stripWrappingQuotes(process.env.SQL_PORT || process.env.PGPORT || '');
  const port = portRaw ? Number(portRaw) : undefined;
  const user = stripWrappingQuotes(process.env.SQL_USER || process.env.PGUSER || '') || undefined;
  const password = process.env.SQL_PASSWORD || process.env.PGPASSWORD || undefined;
  const database =
    stripWrappingQuotes(process.env.SQL_DB_NAME || process.env.PGDATABASE || '') || undefined;

  const isLocalOrInternal = !host || isInternalOrLocalHost(host);
  const useSsl =
    sslSetting === 'false'
      ? false
      : sslSetting === 'true' || (!isLocalOrInternal && process.env.NODE_ENV === 'production')
        ? { rejectUnauthorized: false }
        : undefined;

  return {
    host,
    ...(port && Number.isFinite(port) ? { port } : {}),
    user,
    password,
    database,
    ...(useSsl !== undefined ? { ssl: useSsl } : {}),
    max: 10,
    connectionTimeoutMillis: 15000,
  };
}

export function getSafeDbConnectionMeta(): SafeDbConnectionMeta {
  const connectionString = stripWrappingQuotes(process.env.DATABASE_URL || '');
  const cfg = buildPoolConfig();

  if (connectionString) {
    let host = '(parsed-error)';
    let port = 5432;
    let database = '(unset)';
    try {
      const parsed = new URL(connectionString);
      host = parsed.hostname || '(unset)';
      port = parsed.port ? Number(parsed.port) || 5432 : 5432;
      database = parsed.pathname.replace(/^\/+/, '') || '(unset)';
    } catch {
      // Keep fallback labels
    }
    return {
      mode: 'DATABASE_URL',
      host,
      port,
      database,
      sslEnabled: Boolean(cfg.ssl),
    };
  }

  const hasSqlVars = Boolean(cfg.host || cfg.database || cfg.user);
  return {
    mode: hasSqlVars ? 'SQL_VARS' : 'UNCONFIGURED',
    host: cfg.host || 'localhost (default)',
    port: cfg.port || 5432,
    database: cfg.database || '(unset)',
    sslEnabled: Boolean(cfg.ssl),
  };
}

const CONNECTIVITY_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ECONNRESET',
  'EPIPE',
  '28P01',
  '28000',
  '3D000',
  '3F000',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '53300',
  '53400',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
]);

function scrubSensitiveDbText(raw: string): string {
  return raw
    .replace(/\b(postgres(?:ql)?|https?):\/\/[^/\s@]+@/gi, '$1://[REDACTED]@')
    .replace(/(password\s*=\s*)([^\s;,'"&]+)/gi, '$1[REDACTED]')
    .trim();
}

export interface SafeDbDiagnostic {
  code: string;
  reason: string;
  isConnectivityError: boolean;
}

export function formatSafeDbError(error: unknown): SafeDbDiagnostic {
  const queue: unknown[] = [error];
  const visited = new Set<unknown>();
  const codes: string[] = [];
  const messages: string[] = [];

  while (queue.length > 0 && visited.size < 12) {
    const current = queue.shift();
    if (!current || visited.has(current)) continue;
    visited.add(current);

    if (typeof current === 'string') {
      const cleaned = scrubSensitiveDbText(current);
      if (cleaned) messages.push(cleaned);
      continue;
    }

    if (typeof current === 'object') {
      const rec = current as {
        code?: unknown;
        errno?: unknown;
        message?: unknown;
        cause?: unknown;
        errors?: unknown;
        address?: unknown;
        port?: unknown;
      };
      if (typeof rec.code === 'string' && rec.code.trim()) {
        codes.push(rec.code.trim());
      }
      if (typeof rec.message === 'string') {
        const cleaned = scrubSensitiveDbText(rec.message);
        if (cleaned) messages.push(cleaned);
      }
      if (Array.isArray(rec.errors)) {
        for (const sub of rec.errors) queue.push(sub);
      }
      if (rec.cause) {
        queue.push(rec.cause);
      }
    }
  }

  const primaryCode = codes[0] || 'DB_ERROR';
  const rawJoined = messages.join(' | ');
  const lower = rawJoined.toLowerCase();

  const isConnectivityError =
    codes.some((c) => CONNECTIVITY_ERROR_CODES.has(c) || c.startsWith('ERR_SSL_')) ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('timeout exceeded') ||
    lower.includes('connection terminated') ||
    lower.includes('pg_hba.conf') ||
    lower.includes('does not support ssl') ||
    lower.includes('database system is starting up') ||
    lower.includes('database temporarily unavailable') ||
    (lower.includes('database') && lower.includes('does not exist'));

  let reason = messages.find((m) => m.length > 0) || '';
  if (!reason) {
    if (primaryCode === 'ECONNREFUSED') {
      reason = 'TCP connection refused by PostgreSQL host.';
    } else if (primaryCode === 'ENOTFOUND') {
      reason = 'PostgreSQL hostname DNS resolution failed.';
    } else if (primaryCode === 'ETIMEDOUT') {
      reason = 'PostgreSQL connection attempt timed out.';
    } else if (primaryCode === '3D000') {
      reason = 'Target PostgreSQL database does not exist.';
    } else if (primaryCode === '28P01') {
      reason = 'PostgreSQL username or password authentication failed.';
    } else {
      reason = `PostgreSQL query failed (${primaryCode}).`;
    }
  }

  return {
    code: primaryCode,
    reason,
    isConnectivityError,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      const diag = formatSafeDbError(err);
      console.error(`Unexpected error on idle SQL pool client [${diag.code}]: ${diag.reason}`);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });
