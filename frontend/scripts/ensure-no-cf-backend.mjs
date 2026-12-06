#!/usr/bin/env node
// BismiLLAH — strict guard: the api backend must NEVER deploy to Cloudflare (zero workers doctrine). Hijri 1448 AH.
//
// Zero-dependency Node ESM (Node >= 18). Scans the WHOLE repo (frontend + api backend)
// for Cloudflare Workers / Pages Functions deployment vectors and fails the build if any exist.
//
// Checks:
//   a. Any `_worker.js` / `_worker.mjs` file anywhere in the repo.
//   b. A `functions/` dir at repo root or frontend root containing .js/.mjs/.ts files (Pages Functions).
//   c. wrangler.toml / wrangler.json / wrangler.jsonc carrying a `main` key (a Worker entrypoint).
//   d. package.json scripts invoking `wrangler deploy` / `wrangler dev` (FAIL)
//      or `wrangler pages deploy` / `wrangler pages dev` (warning only).
//   e. Build output dirs (dist/out/build/.output/.next at repo root or frontend root)
//      containing a generated `_worker.js` / `_worker.mjs`.
//
// Usage: node scripts/ensure-no-cf-backend.mjs   (run from anywhere inside the repo)

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXCLUDED_DIRS = new Set(['node_modules', '.git', 'dist', 'out', 'build', '.output', '.next']);
const WORKER_FILE_NAMES = new Set(['_worker.js', '_worker.mjs']);
const WRANGLER_FILE_NAMES = new Set(['wrangler.toml', 'wrangler.json', 'wrangler.jsonc']);
const BUILD_OUTPUT_DIR_NAMES = ['dist', 'out', 'build', '.output', '.next'];

// ---- repo root: walk up until .git (fallback: cwd) -------------------------
function findRepoRoot(startDir) {
  let dir = resolve(startDir);
  for (;;) {
    if (existsSync(join(dir, '.git'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return resolve(process.cwd()); // fallback cwd
    dir = parent;
  }
}

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = findRepoRoot(scriptDir);
const repoLabel = basename(repoRoot);

const violations = []; // { path, reason }
const warnings = [];

function rel(absPath) {
  const r = relative(repoRoot, absPath) || '.';
  return sep === '\\' ? r.split(sep).join('/') : r;
}

function walk(dir, onFile, onDir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      if (onDir) onDir(full);
      walk(full, onFile, onDir);
    } else if (entry.isFile()) {
      onFile(full);
    }
  }
}

function hasCodeFiles(dir) {
  let found = false;
  walk(dir, (f) => {
    if (/\.(js|mjs|ts)$/.test(f)) found = true;
  });
  return found;
}

// ---- 1) whole-repo scan (a, c, d) ------------------------------------------
walk(repoRoot, (file) => {
  const base = basename(file);

  // (a) any _worker.js / _worker.mjs file
  if (WORKER_FILE_NAMES.has(base)) {
    violations.push({ path: rel(file), reason: 'CF Workers vector: _worker.js/_worker.mjs file present' });
    return;
  }

  // (c) wrangler config with a `main` key = Worker entrypoint
  if (WRANGLER_FILE_NAMES.has(base)) {
    if (wranglerHasMain(file)) {
      violations.push({ path: rel(file), reason: 'CF Workers vector: wrangler config declares a `main` Worker entrypoint' });
    }
    return;
  }

  // (d) package.json scripts driving wrangler deploys
  if (base === 'package.json') {
    try {
      const pkg = JSON.parse(readFileSync(file, 'utf8'));
      const scripts = pkg && typeof pkg.scripts === 'object' ? pkg.scripts : {};
      for (const [name, cmd] of Object.entries(scripts)) {
        if (typeof cmd !== 'string') continue;
        const c = cmd.replace(/\s+/g, ' ');
        if (/(^| )wrangler pages (deploy|dev)( |$)/.test(c)) {
          warnings.push(`${rel(file)}#scripts.${name}: "${cmd}" uses ${'wrangler pages deploy/dev'} — pages deploy tooling detected (warning only; ensure it never ships a backend)`);
        }
        if (/(^| )wrangler (deploy|dev)( |$)/.test(c)) {
          violations.push({ path: `${rel(file)}#scripts.${name}`, reason: `CF Workers vector: script "${name}" = "${cmd}" invokes wrangler deploy/dev` });
        }
      }
    } catch {
      /* unreadable package.json — skip */
    }
  }
});

function wranglerHasMain(file) {
  const txt = readFileSync(file, 'utf8');
  if (file.endsWith('.toml')) return /^[ \t]*main[ \t]*=/m.test(txt);
  // json / jsonc: strip // line comments (string-aware), then parse
  try {
    return Object.prototype.hasOwnProperty.call(JSON.parse(txt), 'main');
  } catch { /* fall through to comment stripping */ }
  const stripped = stripLineComments(txt);
  try {
    return Object.prototype.hasOwnProperty.call(JSON.parse(stripped), 'main');
  } catch {
    return /^[ \t]*"main"[ \t]*:/.m.test(stripped);
  }
}

function stripLineComments(src) {
  let out = '';
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    out += ch;
  }
  return out;
}

// ---- 2) Pages Functions dirs at repo root / frontend root (b) ---------------
const functionsCandidates = [join(repoRoot, 'functions'), join(repoRoot, 'frontend', 'functions')];
for (const dir of functionsCandidates) {
  if (existsSync(dir) && statSync(dir).isDirectory() && hasCodeFiles(dir)) {
    violations.push({ path: rel(dir) + '/', reason: 'CF Pages Functions vector: functions/ dir with .js/.mjs/.ts files' });
  }
}

// ---- 3) build output dirs carrying a generated _worker (e) ------------------
const outputCandidates = [];
for (const root of [repoRoot, join(repoRoot, 'frontend')]) {
  for (const name of BUILD_OUTPUT_DIR_NAMES) {
    const dir = join(root, name);
    if (existsSync(dir) && statSync(dir).isDirectory()) outputCandidates.push(dir);
  }
}
for (const dir of outputCandidates) {
  let workerFile = null;
  walk(dir, (f) => {
    if (!workerFile && WORKER_FILE_NAMES.has(basename(f))) workerFile = f;
  });
  if (workerFile) {
    violations.push({ path: rel(workerFile), reason: `CF Workers vector: _worker.js/_worker.mjs inside build output dir ${rel(dir)}/` });
  }
}

// ---- verdict ----------------------------------------------------------------
if (violations.length > 0) {
  console.error(`FAIL — no-CF-backend guard (${repoLabel}): ${violations.length} violation(s):`);
  for (const v of violations) console.error(`  - ${v.path} — ${v.reason}`);
  for (const w of warnings) console.warn(`  ! WARNING: ${w}`);
  console.error('');
  console.error('FAIL: api backends and workers must NEVER deploy to Cloudflare. Remove the vector above before deploying this frontend.');
  process.exit(1);
}

for (const w of warnings) console.warn(`! WARNING: ${w}`);
console.log(`BismiLLAH — no-CF-backend guard PASS (${repoLabel}): zero workers, zero Pages Functions, zero _worker.js vectors.`);
process.exit(0);
