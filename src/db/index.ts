import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function isInternalOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (!host) return true;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  if (host.endsWith('.internal') || host.endsWith('.local')) return true;
  return !host.includes('.');
}

function buildPoolConfig(): PoolConfig {
  const connectionString = (process.env.DATABASE_URL || '').trim();
  const sslSetting = (process.env.DB_SSL || process.env.SQL_SSL || '').trim().toLowerCase();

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

  const host = (process.env.SQL_HOST || process.env.PGHOST || '').trim() || undefined;
  const portRaw = process.env.SQL_PORT || process.env.PGPORT;
  const port = portRaw ? Number(portRaw) : undefined;
  const useSsl = sslSetting === 'true' ? { rejectUnauthorized: false } : undefined;

  return {
    host,
    ...(port && Number.isFinite(port) ? { port } : {}),
    user: (process.env.SQL_USER || process.env.PGUSER || '').trim() || undefined,
    password: process.env.SQL_PASSWORD || process.env.PGPASSWORD || undefined,
    database: (process.env.SQL_DB_NAME || process.env.PGDATABASE || '').trim() || undefined,
    ...(useSsl ? { ssl: useSsl } : {}),
    max: 10,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });
