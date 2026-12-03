import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getAppBasePath } from './assetUrl.ts';

interface RouterContextValue {
  path: string;
  search: string;
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

const RouterContext = createContext<RouterContextValue>({
  path: '/',
  search: '',
  navigate: () => {},
});

function getInitialLocation(): { path: string; search: string } {
  if (typeof window === 'undefined') {
    return { path: '/', search: '' };
  }
  const basePrefix = getAppBasePath();
  let pathname = window.location.pathname || '/';
  let search = window.location.search || '';

  // Support GitHub Pages 404.html redirect format: ?p=/route&q=...
  if (search) {
    const params = new URLSearchParams(search);
    const redirected = params.get('p');
    if (redirected) {
      const normalized = redirected.startsWith('/') ? redirected : `/${redirected}`;
      const qIdx = normalized.indexOf('?');
      const restoredPath = qIdx === -1 ? normalized : normalized.slice(0, qIdx);
      const restoredSearch = qIdx === -1 ? '' : normalized.slice(qIdx);
      const browserUrl = `${basePrefix}${restoredPath}${restoredSearch}${window.location.hash || ''}`;
      window.history.replaceState(null, '', browserUrl || '/');
      return { path: restoredPath || '/', search: restoredSearch };
    }
  }

  if (basePrefix && pathname.startsWith(basePrefix)) {
    pathname = pathname.slice(basePrefix.length) || '/';
  }

  return { path: pathname || '/', search };
}

function getCurrentRoutePath(): string {
  const basePrefix = getAppBasePath();
  let pathname = window.location.pathname || '/';
  if (basePrefix && pathname.startsWith(basePrefix)) {
    pathname = pathname.slice(basePrefix.length) || '/';
  }
  return pathname || '/';
}

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [{ path, search }, setLoc] = useState<{ path: string; search: string }>(() =>
    getInitialLocation()
  );

  useEffect(() => {
    const onPopState = () => {
      setLoc({
        path: getCurrentRoutePath(),
        search: window.location.search || '',
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (to.startsWith('http://') || to.startsWith('https://')) {
      const a = document.createElement('a');
      a.href = to;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return;
    }
    const basePrefix = getAppBasePath();
    const target = to.startsWith('/') ? to : `/${to}`;
    const qIdx = target.indexOf('?');
    const nextPath = (qIdx === -1 ? target : target.slice(0, qIdx)) || '/';
    const nextSearch = qIdx === -1 ? '' : target.slice(qIdx);
    const fullBrowserTarget = `${basePrefix}${nextPath}${nextSearch}`;
    const currentBrowserFull = window.location.pathname + window.location.search;

    if (fullBrowserTarget !== currentBrowserFull) {
      if (options?.replace) {
        window.history.replaceState({}, '', fullBrowserTarget || '/');
      } else {
        window.history.pushState({}, '', fullBrowserTarget || '/');
      }
      setLoc({ path: nextPath, search: nextSearch });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return <RouterContext.Provider value={{ path, search, navigate }}>{children}</RouterContext.Provider>;
}

export function useRouter() {
  return useContext(RouterContext);
}

export function Link({
  to,
  children,
  className = '',
  onClick,
}: {
  to: string;
  children: React.ReactNode;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const { navigate } = useRouter();
  const basePrefix = getAppBasePath();
  const isExternal = to.startsWith('http://') || to.startsWith('https://');
  const resolvedHref = isExternal
    ? to
    : `${basePrefix}${to.startsWith('/') ? to : `/${to}`}`;

  return (
    <a
      href={resolvedHref}
      className={className}
      onClick={(e) => {
        if (onClick) onClick(e);
        if (e.defaultPrevented) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
