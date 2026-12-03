import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const rootDir = import.meta.dirname;

function resolveBasePath(): string {
  const explicit = (process.env.VITE_BASE_PATH || '').trim();
  if (explicit) {
    if (explicit === '.' || explicit === './') return './';
    return explicit.endsWith('/') ? explicit : `${explicit}/`;
  }

  if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REPOSITORY) {
    const hasCname =
      fs.existsSync(path.resolve(rootDir, 'CNAME')) ||
      fs.existsSync(path.resolve(rootDir, 'public/CNAME'));
    if (hasCname) return '/';

    const [owner = '', repo = ''] = process.env.GITHUB_REPOSITORY.split('/');
    if (repo && repo.toLowerCase() === `${owner.toLowerCase()}.github.io`) {
      return '/';
    }
    if (repo) {
      return `/${repo}/`;
    }
  }

  return '/';
}

export default defineConfig(() => {
  const base = resolveBasePath();
  const baseSegments =
    base !== '/' && !base.startsWith('.')
      ? base.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean).length
      : null;

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ and emits GitHub Pages SPA helpers (.nojekyll & 404.html).
      {
        name: 'copy-unbundled-src-assets-and-gh-pages-spa',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const srcUploads = path.resolve(rootDir, 'uploads');
          const distUploads = path.resolve(distDir, 'uploads');
          if (fs.existsSync(distDir) && fs.existsSync(srcUploads)) {
            fs.cpSync(srcUploads, distUploads, {recursive: true, force: true});
          }
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(path.join(distDir, '.nojekyll'), '');
            const redirectHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>AUTONEX AI</title>
    <script>
      (function () {
        var l = window.location;
        var configuredSegments = ${baseSegments === null ? 'null' : String(baseSegments)};
        var segmentsToKeep =
          configuredSegments !== null
            ? configuredSegments
            : l.hostname.toLowerCase().endsWith('.github.io')
              ? 1
              : 0;
        var parts = l.pathname.split('/').filter(Boolean);
        var baseParts = parts.slice(0, segmentsToKeep);
        var routeParts = parts.slice(segmentsToKeep);
        var basePrefix = baseParts.length ? '/' + baseParts.join('/') : '';
        var routePath = '/' + routeParts.join('/');
        var target =
          l.protocol +
          '//' +
          l.hostname +
          (l.port ? ':' + l.port : '') +
          basePrefix +
          '/?p=' +
          encodeURIComponent(routePath + l.search) +
          l.hash;
        l.replace(target);
      })();
    </script>
  </head>
  <body></body>
</html>
`;
            fs.writeFileSync(path.join(distDir, '404.html'), redirectHtml);
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
