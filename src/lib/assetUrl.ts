const ENV = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
const API_BASE = (ENV.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

/**
 * Returns the deployment base path prefix without a trailing slash (e.g. '' or '/my-repo').
 */
export function getAppBasePath(): string {
  const viteBase = (ENV.BASE_URL || '/').trim();

  if (viteBase && viteBase !== '/' && viteBase !== './' && viteBase !== '.') {
    const clean = `/${viteBase.replace(/^\/+|\/+$/g, '')}`;
    return clean === '/' ? '' : clean;
  }

  // Fallback auto-detection when built with relative base './' and hosted on *.github.io/<repo>/
  if (typeof window !== 'undefined' && (viteBase === './' || viteBase === '.')) {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.github.io')) {
      const segments = window.location.pathname.split('/').filter(Boolean);
      const knownRoutes = new Set([
        'products',
        'offers',
        'n8n-workflows',
        'website-development',
        'applications',
        'presentations',
        'product',
        'order',
        'login',
        'register',
        'dashboard',
        'my-orders',
        'contact',
        'about',
        'privacy-policy',
        'terms',
        'admin',
      ]);
      if (segments.length > 0 && !knownRoutes.has(segments[0])) {
        return `/${segments[0]}`;
      }
    }
  }

  return '';
}

/**
 * Resolves static asset and upload URLs so they work both at root '/' and GitHub Pages subpaths '/<repo>/'.
 */
export function resolveAssetUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;

  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('uploads/')) {
    const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    if (API_BASE) return `${API_BASE}${normalized}`;
    const base = getAppBasePath();
    return `${base}${normalized}`;
  }

  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('src/assets/')) {
    const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    const base = getAppBasePath();
    return `${base}${normalized}`;
  }

  if (trimmed.startsWith('/')) {
    const base = getAppBasePath();
    if (base && !trimmed.startsWith(`${base}/`)) {
      return `${base}${trimmed}`;
    }
  }

  return trimmed;
}

/**
 * Resolves API request URLs; supports optional VITE_API_BASE_URL for static frontends.
 */
export function resolveApiUrl(url: string): string {
  if (!API_BASE || !url.startsWith('/')) return url;
  return `${API_BASE}${url}`;
}

/**
 * Safely parses JSON from an HTTP response without crashing on HTML 404/SPA pages.
 */
export async function readJsonSafe<T = Record<string, unknown>>(res: Response): Promise<T> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    return {
      error:
        res.status === 404 || res.status === 405
          ? 'Backend server is unavailable on this static host. Configure VITE_API_BASE_URL or contact us via WhatsApp.'
          : 'Unexpected non-JSON response from server.',
    } as T;
  }
  return (await res.json().catch(() => ({}))) as T;
}
