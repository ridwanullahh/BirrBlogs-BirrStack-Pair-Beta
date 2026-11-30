// BismiLLAH — build wrapper: writes public/app-config.js from the CF Pages env
// contract (API_BASE, SITE_BASE) BEFORE `astro build`, then runs the build.
// Env values live ONLY in the CF Pages deployment settings UI (never in the repo).
import { writeFileSync, readFileSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';

const apiBase = (process.env.API_BASE ?? '').replace(/\/+$/, '');
const siteBase = (process.env.SITE_BASE ?? process.env.PUBLIC_SITE_URL ?? '').replace(/\/+$/, '');
if (!apiBase) {
  console.error('[build-pages] API_BASE env is required (set it in CF Pages → Settings → Environment variables)');
  process.exit(1);
}
const src = `// Generated at build by scripts/build-pages.mjs — BismiLLAH. Values come from the CF Pages deployment settings UI.
window.__APP_CONFIG__ = { API_BASE: ${JSON.stringify(apiBase)}, SITE_BASE: ${JSON.stringify(siteBase)} };
`;
writeFileSync('public/app-config.js', src);
// Strip any server-only leftovers from the previous SSR build
rmSync('dist', { recursive: true, force: true });
execSync('npx astro build', { stdio: 'inherit' });
console.log('[build-pages] done — API_BASE=' + apiBase);
