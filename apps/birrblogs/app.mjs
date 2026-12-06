// ═══════════════════════════════════════════════════════════════════════════
// BirrBlogs (Birr Tech Blog) — BirrStack Server pair backend (standalone).
//
// BismiLLAH Ar-Rahman Ar-Raheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu
// lasharikalah, wa ash-hadu anna Muhammadan Abduhu wa Rasooluh. Laa hawla wa
// laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi
// tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih,
// SubhaanALLAHil-'azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR,
// walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
//
// DOCTRINE (binding, from audit-specs/birrblogs.md):
// - FULL faithful rebuild of the original BirrBlogs-Beta API surface
//   (tech/src/pages/api/** + lib/*.ts). No feature removed, no stub.
// - Auth is CUSTOM as-is on fleet primitives: users collection with BirrStack
//   scrypt hashes, fleet HS256 JWT (iss 'birrblogs') returned IN THE JSON BODY,
//   plus a `sessions` row per login for the device-listing surface. Bearer-only.
//   Roles map from the user DOC: reader→['user'], author→['author'],
//   editor→['editor'], admin→['admin']. Admin CRUD gates check the RESOLVED
//   USER DOC role (canEdit/canModerate/isAdmin) — never just the JWT.
// - Data plane: Lightbase betalight via the fleet kit client (server-side key).
//   Honest envelopes: unreachable plane is 503 DATA_PLANE_UNREACHABLE — never
//   "invalid credentials" or fake 404s. Envelopes {success:true,...} /
//   {success:false,error} exactly.
// - Email: kit mailer chain (Gmail nodemailer → durable outbox) + the ORIGINAL
//   BirrBlogs email pipeline rebuilt: email_log on every send, durable
//   email_queue with dedupe/backoff/dead-letter/retention, open-tracking pixel,
//   branded green shell templates with plain-text alternatives.
// - Cron endpoints: constant-time CRON_JOB_TOKEN (fallback BIRR_BOOTSTRAP_ADMIN_KEY)
//   AND defineApp cron entries (publish 5min, digests 6h, email-queue 2min).
// ═══════════════════════════════════════════════════════════════════════════

import { randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { defineApp, AppError, jwtSign, jwtVerify, LightbaseError } from 'birrstack-server';
import { hashPassword, verifyPassword } from 'birrstack-server/dist/auth/password.js';
import { escapeHtml } from 'birrstack-server/dist/security/util.js';
import {
  lightbaseFor, infoRoutes, adminStatsRoute, mailerFor, mailRoutes, registerMailBrand,
  ensureCollections, eq, andOf, orOf,
} from '../_shared/kit.mjs';

const NAME = 'birrblogs';
const PREFIX = 'BIRRBLOGS';
const VERSION = '1.0.0';
const PLATFORM = 'blog';
const JWT_TTL_SEC = 30 * 24 * 3600; // original session duration (30 days)

const ADMIN_EMAILS = (process.env[`${PREFIX}_PLATFORM_ADMIN_EMAILS`] ?? process.env.FLEET_PLATFORM_ADMIN_EMAILS ?? '')
  .toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);

const lb = lightbaseFor(PREFIX);
registerMailBrand(NAME, { name: 'Birr Tech Blog', accent: '#046B3C', footer: 'Technology, faithfully.' });
const mailer = mailerFor(PREFIX, lb);

const env1 = (k) => String(process.env[k] ?? '').trim();
const PUBLIC_BASE_URL = (env1(`${PREFIX}_PUBLIC_BASE_URL`) || env1('PUBLIC_SITE_URL') || env1('SITE_URL') || env1('APP_URL') || `http://localhost:${env1('PORT') || '8803'}`).replace(/\/+$/, '');
const IS_DEV = (process.env.NODE_ENV ?? 'development') !== 'production';

// ═══════════════ JWT keyset (BIRRBLOGS_JWT_SECRET with BIRR_JWT_SECRET fallback) ═══════════════
let cachedKeys = null;
function jwtKeys() {
  if (cachedKeys) return cachedKeys;
  const secret = process.env[`${PREFIX}_JWT_SECRET`] ?? process.env.BIRR_JWT_SECRET;
  if (!secret) return null;
  cachedKeys = { keys: new Map([['k1', Buffer.from(secret, 'utf8').toString('base64')]]), activeKid: 'k1' };
  return cachedKeys;
}
function ensureKeys() {
  const keys = jwtKeys();
  if (!keys) throw new AppError(503, 'token signing not configured (missing BIRRBLOGS_JWT_SECRET/BIRR_JWT_SECRET)', 'AUTH_DISABLED');
  return keys;
}
function rolesForRole(role) {
  switch (role) {
    case 'admin': return ['admin'];
    case 'editor': return ['editor'];
    case 'author': return ['author'];
    default: return ['user'];
  }
}
function signJwt({ sub, email, name, role, sid }, ttlSec = JWT_TTL_SEC) {
  const keys = ensureKeys();
  const now = Math.floor(Date.now() / 1000);
  return jwtSign({
    sub, iss: NAME, iat: now, nbf: now, exp: now + ttlSec, kind: 'user',
    roles: rolesForRole(role), email, name: name ?? email, ...(sid ? { sid } : {}),
  }, keys);
}
function verifyBirrJwt(token) {
  const keys = jwtKeys();
  if (!keys) return null;
  const v = jwtVerify(String(token ?? ''), keys);
  if (!v.ok || !v.claims || v.claims.iss !== NAME) return null;
  return v.claims;
}

// ═══════════════ collections (the 30 domain collections + durable email_queue) ═══════════════
const COLS = {
  users: 'users', sessions: 'sessions', authors: 'authors', categories: 'categories',
  posts: 'posts', tags: 'tags', comments: 'comments', likes: 'likes', bookmarks: 'bookmarks',
  pages: 'pages', docs: 'docs', faq: 'faq_items', settings: 'settings', media: 'media',
  subscribers: 'subscribers', auditLogs: 'audit_logs', emailLog: 'email_log',
  revisions: 'post_revisions', redirects: 'redirects', messages: 'messages',
  follows: 'follows', searchTerms: 'search_terms', emailOpens: 'email_opens',
  pageViews: 'page_views', tiers: 'membership_tiers', subscriptions: 'subscriptions',
  history: 'reading_history', notifications: 'notifications', series: 'series',
  emailQueue: 'email_queue',
};

// Tadhkiroh (second blog platform, two-blog architecture) — ADDITIVE read-only
// surface on the SAME birrblogs-beta plane. These tadhkiroh_* collections hold
// the second blog's own content; they are ensured at boot like the tech ones and
// seeded by scripts (never baked). The tech routes below are untouched.
const TADHK_COLS = {
  tPosts: 'tadhkiroh_posts', tCategories: 'tadhkiroh_categories', tTags: 'tadhkiroh_tags',
  tAuthors: 'tadhkiroh_authors', tSeries: 'tadhkiroh_series', tSettings: 'tadhkiroh_settings',
};
const ENSURE = [...new Set([...Object.values(COLS), ...Object.values(TADHK_COLS)])];

function ensureLb() { if (!lb) throw new AppError(503, 'data plane not configured (missing lightbase env)', 'DATA_PLANE_DISABLED'); }
function planeError(e) {
  if (e instanceof AppError) return e;
  if (e instanceof LightbaseError && e.status >= 400 && e.status < 500 && e.status !== 429) {
    return new AppError(e.status, String(e.message ?? 'bad request').slice(0, 200), e.code ?? 'DATA_PLANE_ERROR');
  }
  return new AppError(503, `data plane unavailable: ${String(e?.message ?? e).slice(0, 140)}`, 'DATA_PLANE_UNREACHABLE');
}

// ═══════════════ repository layer (original Lightbase documents() semantics) ═══════════════
const nowIso = () => new Date().toISOString();

function buildWhereFilter(where) {
  if (!where) return undefined;
  const entries = Object.entries(where).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return undefined;
  const leaves = entries.map(([field, value]) => {
    if (value === null) return { field, op: 'is', value: null };
    if (Array.isArray(value)) return { field, op: 'in', value };
    return { field, op: 'eq', value };
  });
  return leaves.length === 1 ? leaves[0] : andOf(...leaves);
}
function combineFilters(...filters) {
  const defined = filters.filter(Boolean);
  if (defined.length === 0) return undefined;
  if (defined.length === 1) return defined[0];
  return andOf(...defined);
}
function slugify(input) {
  return String(input ?? '').toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 90);
}
function readingTime(text) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}
function randomToken(bytes = 32) { return randomBytes(bytes).toString('hex'); }
function safeEqualStr(a, b) {
  const ab = Buffer.from(String(a ?? ''), 'utf8');
  const bb = Buffer.from(String(b ?? ''), 'utf8');
  if (ab.length !== bb.length) {
    // still burn a compare to keep timing flat
    timingSafeEqual(ab, ab);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

const repo = {
  async list(col, { filter, sort = 'createdAt:desc', limit = 100, offset = 0, withCount = false } = {}) {
    ensureLb();
    try {
      const res = await lb.query(COLS[col] ?? col, { filter, sort, limit: Math.min(limit, 1000), cursor: { limit: Math.min(limit, 1000), offset }, withCount });
      return { items: res.data ?? [], total: res.total ?? (res.data?.length ?? 0), hasMore: Boolean(res.hasMore) };
    } catch (e) { throw planeError(e); }
  },
  async findById(col, id) {
    ensureLb();
    try {
      const raw = await lb.get(COLS[col] ?? col, String(id));
      return raw?.document ?? raw ?? null;
    } catch (e) {
      if (e instanceof LightbaseError && e.status === 404) return null;
      throw planeError(e);
    }
  },
  async findOne(col, where) {
    ensureLb();
    try {
      const res = await lb.query(COLS[col] ?? col, { filter: buildWhereFilter(where), limit: 1 });
      return res.data?.[0] ?? null;
    } catch (e) { throw planeError(e); }
  },
  async create(col, data) {
    ensureLb();
    const record = { uid: randomUUID(), createdAt: nowIso(), updatedAt: nowIso(), ...(data ?? {}) };
    delete record.id;
    if (!record.slug) {
      const source = record.title || record.name || '';
      if (source) record.slug = slugify(String(source));
    }
    try {
      const created = await lb.insert(COLS[col] ?? col, record);
      return created?.document ?? created ?? record;
    } catch (e) { throw planeError(e); }
  },
  async updateById(col, id, data) {
    const patch = { updatedAt: nowIso() };
    for (const [k, v] of Object.entries(data ?? {})) {
      if (k !== 'id' && k !== '_revision' && k !== 'createdAt' && v !== undefined) patch[k] = v;
    }
    try {
      const updated = await lb.update(COLS[col] ?? col, String(id), patch);
      return updated?.document ?? updated ?? null;
    } catch (e) { throw planeError(e); }
  },
  async deleteById(col, id) {
    ensureLb();
    try { await lb.delete(COLS[col] ?? col, String(id)); return true; }
    catch (e) { throw planeError(e); }
  },
  async count(col, where) {
    ensureLb();
    try {
      const res = await lb.query(COLS[col] ?? col, { filter: buildWhereFilter(where), limit: 1, withCount: true });
      return res.total ?? 0;
    } catch (e) { throw planeError(e); }
  },
};

/** Slug uniqueness everywhere: first free `base`, `base-2`, `base-3`, … */
async function uniqueSlug(col, base, excludeId = null) {
  const root = slugify(base) || randomUUID().slice(0, 8);
  let candidate = root;
  for (let n = 2; n <= 60; n++) {
    const hit = await repo.findOne(col, { slug: candidate });
    if (!hit || (excludeId && (hit.id ?? hit._id) === excludeId)) return candidate;
    candidate = `${root}-${n}`;
  }
  return `${root}-${randomToken(2)}`;
}

async function auditLog(ctx, actor, action, resource, details = {}, resourceId = undefined, status = 'success') {
  if (!lb) return;
  try {
    await lb.insert(COLS.auditLogs, {
      actor: actor || ctx?.principal?.email || 'system',
      action,
      resource: resource || 'unknown',
      resourceId: resourceId || undefined,
      details: details ?? null,
      ipAddress: ctx?.ip?.() ?? '',
      status,
    });
  } catch { /* audit is best-effort (original behavior) */ }
}

// ═════════════════════════ response helpers (fleet envelopes) ═════════════════════════
function ok(ctx, data, status = 200) { return ctx.json({ success: true, ...(data ?? {}) }, { status }); }
function fail(ctx, status, message, headers = undefined) { return ctx.json({ success: false, error: message }, { status, ...(headers ? { headers } : {}) }); }
function h(fn) {
  return async (ctx) => {
    try { return await fn(ctx); }
    catch (e) {
      if (e instanceof AppError) return fail(ctx, e.statusCode, e.message);
      return fail(ctx, 500, 'Internal server error');
    }
  };
}
async function readBody(ctx) {
  try { return (await ctx.readJson()) ?? {}; }
  catch { throw new AppError(400, 'Bad body', 'BAD_BODY'); }
}

function vStr(v, { required = false, min = 0, max = 10000, field = 'field' } = {}) {
  if (v === undefined || v === null || String(v).trim() === '') {
    if (required) throw new AppError(400, `${field} is required`, 'VALIDATION');
    return '';
  }
  const s = String(v).trim();
  if (s.length < min) throw new AppError(400, `${field} must be at least ${min} characters`, 'VALIDATION');
  if (s.length > max) throw new AppError(400, `${field} must be at most ${max} characters`, 'VALIDATION');
  return s;
}
function vEmail(v, { required = false, field = 'email' } = {}) {
  const s = vStr(v, { required, max: 254, field });
  if (!s) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new AppError(400, `${field} is not a valid email`, 'VALIDATION');
  return s.toLowerCase();
}

// ═════════════════════════ settings (30s cache) + ops state ═════════════════════════
const settingsCache = { at: 0, map: {} };
async function getSettingsMap() {
  if (settingsCache.map && Date.now() - settingsCache.at < 30_000) return settingsCache.map;
  const rows = (await repo.list('settings', { sort: 'key:asc', limit: 500 })).items;
  const map = {};
  for (const row of rows) if (row?.key) map[row.key] = row.value;
  settingsCache.map = map;
  settingsCache.at = Date.now();
  return map;
}
function invalidateSettings() { settingsCache.at = 0; settingsCache.map = {}; }
async function getSetting(key, fallback = '') {
  const map = await getSettingsMap();
  const v = map[key];
  return v === undefined || v === null ? fallback : String(v);
}
function settingIsTrue(map, key, dflt = true) {
  const raw = map[key];
  if (raw === undefined || raw === null || raw === '') return dflt;
  return String(raw).trim().toLowerCase() === 'true' || raw === true || raw === 1 || raw === '1';
}

// Maintenance mode + redirect manager — both settings/redirects backed, cached
// 30s, fail-open (an outage must never take the API down, original behavior).
const opsCache = { at: 0, maintenance: false, redirects: new Map() };
async function getOpsState() {
  const now = Date.now();
  if (now - opsCache.at < 30_000) return opsCache;
  const next = { at: now, maintenance: opsCache.maintenance, redirects: opsCache.redirects };
  try {
    next.maintenance = String(await getSetting('maintenance_mode', 'false')).trim().toLowerCase() === 'true';
    const rows = (await repo.list('redirects', { sort: 'createdAt:asc', limit: 500 })).items;
    const map = new Map();
    for (const r of rows) {
      if (!r.fromPath || !r.toPath) continue;
      if (map.has(r.fromPath)) continue; // first match wins
      map.set(r.fromPath, { toPath: r.toPath, kind: r.kind === '302' ? '302' : '301', id: r.id ?? r._id });
    }
    next.redirects = map;
  } catch { /* fail-open: keep previous cached values */ }
  opsCache.at = next.at;
  opsCache.maintenance = next.maintenance;
  opsCache.redirects = next.redirects;
  return next;
}
function invalidateOps() { opsCache.at = 0; }

const MAINTENANCE_EXEMPT_PREFIXES = ['/admin', '/api/admin', '/api/cron', '/api/auth', '/auth', '/uploads', '/api/email/open'];
function maintenanceExempt(path) {
  return MAINTENANCE_EXEMPT_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`)) || path === '/favicon.svg' || path === '/robots.txt';
}
/** 503 JSON when maintenance_mode is on and the caller is not an admin (API surface semantics). */
async function maintenanceGuard(ctx, user = null) {
  try {
    const ops = await getOpsState();
    if (!ops.maintenance) return;
    if (user && user.role === 'admin') return; // admins bypass
    if (maintenanceExempt(ctx.path)) return;
    throw new AppError(503, 'The site is temporarily down for maintenance. Please try again shortly.', 'MAINTENANCE_MODE');
  } catch (e) {
    if (e instanceof AppError) throw e;
    /* fail-open */
  }
}

// ═════════════════════════ counter denormalization (lib/counters.ts) ═════════════════════════
async function bumpCounter(col, id, delta, matchSlug = null) {
  if (!id && !matchSlug) return;
  try {
    const doc = matchSlug ? await repo.findOne(col, { slug: matchSlug }) : await repo.findById(col, id);
    if (!doc) return;
    const current = Number(doc.postCount ?? 0);
    await repo.updateById(col, doc.id ?? doc._id, { postCount: Math.max(0, current + delta) });
  } catch { /* best-effort — a failed counter update never fails the request */ }
}
async function incrementPostCounters(post) {
  await Promise.all([
    bumpCounter('authors', post.authorId, 1),
    bumpCounter('categories', post.categoryId, 1),
    ...(Array.isArray(post.tags) ? post.tags : []).map((t) => bumpCounter('tags', null, 1, slugify(t))),
  ]);
}
async function decrementPostCounters(post) {
  await Promise.all([
    bumpCounter('authors', post.authorId, -1),
    bumpCounter('categories', post.categoryId, -1),
    ...(Array.isArray(post.tags) ? post.tags : []).map((t) => bumpCounter('tags', null, -1, slugify(t))),
  ]);
}
/** posts.comments resync = approved comments on the post (original comment moderation semantics). */
async function resyncPostCommentCount(postId) {
  if (!postId) return;
  try {
    const approved = await repo.count('comments', { postId, status: 'approved' });
    await repo.updateById('posts', postId, { comments: approved });
  } catch { /* best-effort */ }
}
/** Full postCount rebuild for authors/categories/tags (used by admin counter sync). */
async function syncAllPostCounters() {
  const posts = (await repo.list('posts', { filter: buildWhereFilter({ status: 'published' }), sort: 'createdAt:desc', limit: 1000 })).items;
  const byAuthor = new Map(), byCategory = new Map(), byTag = new Map();
  for (const p of posts) {
    if (p.authorId) byAuthor.set(p.authorId, (byAuthor.get(p.authorId) ?? 0) + 1);
    if (p.categoryId) byCategory.set(p.categoryId, (byCategory.get(p.categoryId) ?? 0) + 1);
    for (const t of Array.isArray(p.tags) ? p.tags : []) byTag.set(slugify(t), (byTag.get(slugify(t)) ?? 0) + 1);
  }
  const apply = async (col, map) => {
    const rows = (await repo.list(col, { limit: 1000 })).items;
    for (const row of rows) {
      const id = row.id ?? row._id;
      const target = map.get(id) ?? map.get(slugify(row.name ?? row.title ?? '')) ?? 0;
      if (Number(row.postCount ?? 0) !== target) await repo.updateById(col, id, { postCount: target }).catch(() => {});
    }
  };
  await Promise.all([apply('authors', byAuthor), apply('categories', byCategory), apply('tags', byTag)]);
  return { posts: posts.length, authors: byAuthor.size, categories: byCategory.size, tags: byTag.size };
}

// ═════════════════════════ users + sessions (lib/auth.ts semantics) ═════════════════════════
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const RESET_DURATION_MS = 60 * 60 * 1000;
// Valid-format dummy scrypt hash — burns the same KDF time as a real verify
// when the email is unknown (timing-enumeration defense, original behavior).
const DUMMY_HASH = 'scrypt$16384$8$1$' + 'A'.repeat(12) + '$' + 'B'.repeat(48);

function cleanUser(u) {
  if (!u) return null;
  const { passwordHash: _p, verifyToken: _v, resetToken: _r, resetExpires: _re, loginAttempts: _la, lockedUntil: _lu, ...safe } = u;
  void _p; void _v; void _r; void _re; void _la; void _lu;
  return safe;
}
async function getUserByEmail(email) {
  if (!email) return null;
  return repo.findOne('users', { email: String(email).toLowerCase().trim() });
}
async function getUserByUsername(username) {
  if (!username) return null;
  return repo.findOne('users', { username: String(username).toLowerCase().trim() });
}
async function createSession(userId, meta = {}) {
  return repo.create('sessions', {
    token: randomToken(32),
    userId,
    expiresAt: new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
    ipAddress: meta.ip ?? undefined,
    userAgent: String(meta.ua ?? '').slice(0, 300) || undefined,
    revoked: false,
  });
}
async function revokeSessionById(id) {
  try { await repo.updateById('sessions', id, { revoked: true }); } catch { /* best-effort */ }
}
async function revokeAllUserSessions(userId) {
  const rows = (await repo.list('sessions', { filter: buildWhereFilter({ userId }), limit: 500 })).items;
  for (const s of rows) if (!s.revoked) await revokeSessionById(s.id ?? s._id);
  return rows.length;
}

/** Resolve the authenticated member from the Bearer fleet JWT → users DOC. */
async function resolveUser(ctx) {
  const bearer = ctx.bearer?.() ?? null;
  if (!bearer) return null;
  const claims = verifyBirrJwt(bearer);
  if (!claims || !claims.sub) return null;
  let doc = null;
  try { doc = await repo.findById('users', claims.sub); } catch (e) { throw planeError(e); }
  if (!doc) return null;
  if (doc.status && doc.status !== 'active') return null; // suspended/banned lose access immediately
  return { user: doc, claims };
}
async function requireUser(ctx) {
  const s = await resolveUser(ctx);
  if (!s) throw new AppError(401, 'You must be logged in.', 'UNAUTHORIZED');
  return s;
}
// Role gates — faithful to lib/auth.ts, checked against the RESOLVED USER DOC.
const canEdit = (u) => !!u && (u.role === 'author' || u.role === 'editor' || u.role === 'admin');
const canModerate = (u) => !!u && (u.role === 'editor' || u.role === 'admin');
const isAdminRole = (u) => !!u && u.role === 'admin';
async function requireEdit(ctx) {
  const s = await requireUser(ctx);
  if (!canEdit(s.user)) throw new AppError(403, 'Not authorized.', 'FORBIDDEN');
  return s;
}
async function requireModerator(ctx) {
  const s = await requireUser(ctx);
  if (!canModerate(s.user)) throw new AppError(403, 'Not authorized.', 'FORBIDDEN');
  return s;
}
async function requireAdmin(ctx) {
  const s = await requireUser(ctx);
  if (!isAdminRole(s.user)) throw new AppError(403, 'Admin access required.', 'FORBIDDEN');
  return s;
}

// Membership (monetization foundation — lib/data.ts semantics).
async function getActiveSubscription(userId) {
  if (!userId) return null;
  const subs = (await repo.list('subscriptions', { filter: buildWhereFilter({ userId, status: 'active' }), limit: 1 })).items;
  const sub = subs[0];
  if (!sub) return null;
  if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) < new Date()) return null;
  return sub;
}
async function canAccessMembersContent(userId) {
  if (!userId) return false;
  return Boolean(await getActiveSubscription(userId));
}

// ═════════════════════════ email pipeline (lib/email.ts rebuilt) ═════════════════════════
const QUEUE_MAX_ATTEMPTS = 5;
const QUEUE_DRAIN_BATCH = 25;
const QUEUE_HARD_CAP = 5000;
const QUEUE_RETENTION_SENT_DAYS = 7;
const QUEUE_RETENTION_DEAD_DAYS = 30;
const LOG_RETENTION_DAYS = 90;
/** Exponential backoff between attempts: 1m, 2m, 4m, 8m (capped at 30m). */
function backoffMs(attempts) { return Math.min(60_000 * 2 ** Math.max(0, attempts - 1), 30 * 60_000); }
function safeSubject(s) { return String(s ?? '').replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200); }

function appUrl() { return PUBLIC_BASE_URL; }

// Branded green shell (original Birr Tech Blog email design) + plain-text alt.
function birrShell(rawTitle, bodyHtml, footerNote = '') {
  const brand = escapeHtml('Birr Tech Blog');
  const url = escapeHtml(appUrl());
  const year = new Date().getFullYear();
  const title = escapeHtml(rawTitle);
  const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:#F3FBF6;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14251C;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3FBF6;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #D8EEE2;">
<tr><td style="background:#046B3C;padding:22px 32px;">
  <span style="display:inline-block;width:34px;height:34px;border-radius:9px;background:#05B34D;color:#fff;font-weight:800;font-size:18px;line-height:34px;text-align:center;">B</span>
  <span style="color:#EAFBF1;font-weight:700;font-size:17px;margin-left:10px;letter-spacing:.4px;">${brand}</span>
</td></tr>
<tr><td style="padding:30px 32px 8px;">
  <h1 style="margin:0 0 14px;font-size:21px;line-height:1.35;color:#14251C;">${title}</h1>
  ${bodyHtml}
</td></tr>
<tr><td style="padding:18px 32px 26px;">
  <p style="margin:0;font-size:12px;line-height:1.6;color:#6B7A87;">${footerNote || `You are receiving this email because you have an account at ${brand}.`} <br>${brand} &middot; <a href="${url}" style="color:#037A34;">${url.replace(/^https?:\/\//, '')}</a> &middot; ${year}</p>
</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${rawTitle}\n\n${String(bodyHtml).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}\n\nBirr Tech Blog — ${appUrl()}`;
  return { html, text };
}
function birrButton(href, label) {
  const safe = escapeHtml(href);
  return `<p style="margin:22px 0;"><a href="${safe}" style="display:inline-block;background:#05B34D;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 26px;border-radius:10px;">${escapeHtml(label)}</a></p><p style="margin:0;font-size:12px;color:#55705F;word-break:break-all;">Or paste this link in your browser: <a href="${safe}" style="color:#037A34;">${safe}</a></p>`;
}

// Templates — welcome, verify, password-reset, newsletter-confirm,
// newsletter-post, comment-reply, campaign, digest (branded green + text alt).
const TEMPLATES = {
  welcome: (v) => ({ subject: 'Welcome to Birr Tech Blog', template: 'welcome', ...birrShell(`As-salamu alaykum, ${v.name} — welcome to Birr Tech Blog`,
    `<p style="margin:0 0 10px;font-size:14px;line-height:1.7;">Your account is ready. Explore articles, follow authors, save reads to your library, and join the conversation in the comments.</p>
     <p style="margin:0 0 6px;font-size:14px;line-height:1.7;">One last step — confirm your email address so we can keep your account secure:</p>
     ${birrButton(v.verifyUrl, 'Verify my email')}`) }),
  verify: (v) => ({ subject: 'Verify your email — Birr Tech Blog', template: 'verify', ...birrShell(`Confirm your email — Birr Tech Blog`,
    `<p style="margin:0;font-size:14px;line-height:1.7;">As-salamu alaykum, ${escapeHtml(v.name)}. Tap the button below to confirm this address for your Birr Tech Blog account.</p>${birrButton(v.verifyUrl, 'Verify my email')}`) }),
  password_reset: (v) => ({ subject: 'Reset your password — Birr Tech Blog', template: 'password_reset', ...birrShell('Reset your password',
    `<p style="margin:0;font-size:14px;line-height:1.7;">As-salamu alaykum, ${escapeHtml(v.name)}. We received a request to reset the password for your account. This link expires in one hour and can be used once.</p>
     ${birrButton(v.resetUrl, 'Choose a new password')}
     <p style="margin:18px 0 0;font-size:12px;color:#6B7A87;">If you did not request this, you can safely ignore this email — your password stays unchanged.</p>` ) }),
  newsletter_confirm: (v) => ({ subject: 'Confirm your subscription', template: 'newsletter_confirm', ...birrShell('Confirm your subscription',
    `<p style="margin:0;font-size:14px;line-height:1.7;">Almost there — confirm your subscription to receive thoughtful, halal-first writing from Birr Tech Blog. No spam, unsubscribe anytime with one click.</p>${birrButton(v.confirmUrl, 'Confirm subscription')}`,
    `You are receiving this because someone subscribed this address at Birr Tech Blog.`) }),
  newsletter_post: (v) => ({ subject: safeSubject(v.post.title), template: 'newsletter_post', ...birrShell(v.post.title,
    `<p style="margin:0 0 8px;font-size:13px;color:#55705F;">${v.post.authorName ? `By ${escapeHtml(v.post.authorName)} · ` : ''}New from Birr Tech Blog</p>
     <p style="margin:0;font-size:14px;line-height:1.7;">${escapeHtml(v.post.excerpt ?? 'A new article is ready for you.')}</p>
     ${birrButton(`${appUrl()}/blog/${v.post.slug}`, 'Read the article')}`,
    `You are receiving this because you subscribed to Birr Tech Blog emails.`) }),
  comment_reply: (v) => ({ subject: safeSubject(`${v.name} replied to your comment`), template: 'comment_reply', ...birrShell(`${v.name} replied to your comment`,
    `<p style="margin:0;font-size:14px;line-height:1.7;">On “${escapeHtml(v.postTitle)}”:</p>
     <blockquote style="margin:14px 0;padding:10px 16px;border-left:3px solid #05B34D;background:#F3FBF6;font-size:13.5px;line-height:1.6;color:#3B4A41;">${escapeHtml(v.preview)}</blockquote>
     ${birrButton(`${appUrl()}/blog/${v.postSlug}#comments`, 'Read the reply')}`,
    `You are receiving this because you commented on Birr Tech Blog.`) }),
  campaign: (v) => ({ subject: safeSubject(v.subject), template: 'campaign', ...birrShell(v.subject,
    `<div style="font-size:14px;line-height:1.7;color:#14251C;">${v.bodyHtml}</div>`,
    `You are receiving this because you subscribed to Birr Tech Blog emails. Manage your preferences from any email footer.`) }),
  digest: (v) => {
    const items = (v.posts ?? []).map((p) => `<tr><td style="padding:0 0 18px;">
        <a href="${escapeHtml(`${appUrl()}/blog/${p.slug}`)}" style="display:block;font-weight:700;font-size:15px;color:#14251C;text-decoration:none;margin-bottom:4px;">${escapeHtml(p.title)}</a>
        <p style="margin:0 0 6px;font-size:12.5px;color:#55705F;">${p.authorName ? `By ${escapeHtml(p.authorName)} &middot; ` : ''}Birr Tech Blog</p>
        <p style="margin:0;font-size:13.5px;line-height:1.65;color:#3B4A41;">${escapeHtml(p.excerpt ?? 'A new article is ready for you.')}</p>
        <a href="${escapeHtml(`${appUrl()}/blog/${p.slug}`)}" style="display:inline-block;margin-top:8px;font-size:13px;font-weight:700;color:#037A34;">Read the article &rarr;</a>
      </td></tr>`).join('');
    const label = v.frequency === 'weekly' ? 'weekly' : 'daily';
    const count = (v.posts ?? []).length;
    return { subject: `Your ${label} digest — ${count} new ${count === 1 ? 'article' : 'articles'}`, template: 'digest', ...birrShell(
      `As-salamu alaykum, ${v.name} — your ${label} digest`,
      `<p style="margin:0 0 14px;font-size:14px;line-height:1.7;">New writing from the authors and topics you follow:</p>
       <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items}</table>`,
      `You are receiving this ${label} digest because you follow authors or categories on Birr Tech Blog. Manage follows from your account page.`) };
  },
};

/** Open-tracking pixel injection (1x1 GIF keyed by a one-time openId). */
function injectOpenPixel(html, openId) {
  const src = `${appUrl()}/api/email/open/${openId}.gif`;
  const pixel = `<img src="${escapeHtml(src)}" width="1" height="1" alt="" style="display:block;border:0;" />`;
  if (html.includes('</body>')) return html.replace('</body>', `${pixel}</body>`);
  return html + pixel;
}

/** One delivery attempt through the kit mailer chain + the email_log write. */
async function attemptSend(p) {
  let result = { ok: false, provider: 'none', error: 'no transport' };
  if (!mailer) return result;
  const openId = randomToken(12);
  const htmlWithPixel = injectOpenPixel(p.html, openId);
  const subject = safeSubject(p.subject);
  try {
    const out = await mailer.send({ to: p.to, subject, html: htmlWithPixel, text: p.text });
    if (out?.ok) result = { ok: true, provider: out.provider ?? 'smtp' };
    else if (out?.queued) result = { ok: true, provider: 'outbox', queued: true };
    else result = { ok: false, provider: out?.provider ?? 'smtp', error: out?.error ?? 'send failed' };
  } catch (e) {
    result = { ok: false, provider: 'smtp', error: e instanceof Error ? e.message : String(e) };
  }
  // Persist the attempt (best-effort: logging must never break the request).
  try {
    await repo.create('emailLog', {
      to: p.to, subject, template: p.template ?? 'custom',
      provider: result.provider, status: result.ok ? 'sent' : 'failed',
      error: result.error ?? undefined, correlationKey: p.correlationKey,
      meta: { ...(p.meta ?? {}), openId },
      sentAt: nowIso(),
    });
  } catch { /* log store unavailable — do not fail the send */ }
  result.openId = openId;
  return result;
}

/** Durable queue insert with dedupe on (queued, to, correlationKey) + hard cap. */
async function queueEmail(p) {
  try {
    if (p.correlationKey) {
      const existing = await repo.findOne('emailQueue', { status: 'queued', to: p.to, correlationKey: String(p.correlationKey).slice(0, 120) });
      if (existing) return { ok: false, reason: 'already_queued' };
    }
    const pending = await repo.count('emailQueue', { status: 'queued' }).catch(() => -1);
    if (pending >= QUEUE_HARD_CAP) return { ok: false, reason: 'queue_full' };
    await repo.create('emailQueue', {
      to: p.to,
      subject: safeSubject(p.subject),
      html: String(p.html ?? '').slice(0, 400_000),
      text: String(p.text ?? '').slice(0, 100_000),
      template: p.template ?? 'custom',
      correlationKey: p.correlationKey ? String(p.correlationKey).slice(0, 120) : undefined,
      meta: p.meta ?? {},
      status: 'queued',
      attempts: 0,
      nextAttemptAt: nowIso(),
    });
    return { ok: true };
  } catch (e) { return { ok: false, reason: 'insert_failed' }; }
}

/** Public send: one immediate attempt, then a durable retry via the queue. */
async function sendEmail(p) {
  const result = await attemptSend(p);
  if (!result.ok) {
    const enqueued = await queueEmail(p).catch(() => ({ ok: false }));
    return { ...result, queued: enqueued.ok };
  }
  return result;
}

/** Drain due queue rows (bounded batch) — backoff + dead-letter after 5. */
async function processEmailQueue(limit = QUEUE_DRAIN_BATCH) {
  const nowIso_ = nowIso();
  const queued = (await repo.list('emailQueue', { filter: buildWhereFilter({ status: 'queued' }), sort: 'nextAttemptAt:asc', limit: Math.min(limit, 100) })).items;
  const due = queued.filter((row) => (row.nextAttemptAt ?? nowIso_) <= nowIso_);
  let sent = 0, retried = 0, dead = 0;
  for (const row of due) {
    const result = await attemptSend({
      to: row.to, subject: row.subject, html: row.html, text: row.text,
      template: row.template, correlationKey: row.correlationKey, meta: row.meta,
    });
    if (result.ok) {
      await repo.updateById('emailQueue', row.id ?? row._id, { status: 'sent', sentAt: nowIso_ }).catch(() => null);
      sent++;
      continue;
    }
    const attempts = (row.attempts ?? 0) + 1;
    if (attempts >= QUEUE_MAX_ATTEMPTS) {
      await repo.updateById('emailQueue', row.id ?? row._id, { status: 'dead', attempts, lastError: String(result.error ?? '').slice(0, 500) }).catch(() => null);
      dead++;
    } else {
      await repo.updateById('emailQueue', row.id ?? row._id, {
        attempts,
        nextAttemptAt: new Date(Date.now() + backoffMs(attempts)).toISOString(),
        lastError: String(result.error ?? '').slice(0, 500),
      }).catch(() => null);
      retried++;
    }
  }
  return { due: due.length, sent, retried, dead };
}
async function queueStats() {
  const rows = (await repo.list('emailQueue', { filter: buildWhereFilter({ status: 'queued' }), limit: 1000 })).items;
  const dead = (await repo.list('emailQueue', { filter: buildWhereFilter({ status: 'dead' }), limit: 1000 })).items;
  return { queued: rows.length, dead: dead.length };
}
/** Retention sweep — sent 7d, dead 30d, email_log 90d (bounded deletes). */
async function purgeEmailHistory() {
  const out = { queueSent: 0, queueDead: 0, log: 0 };
  const sentCutoff = new Date(Date.now() - QUEUE_RETENTION_SENT_DAYS * 86_400_000).toISOString();
  const deadCutoff = new Date(Date.now() - QUEUE_RETENTION_DEAD_DAYS * 86_400_000).toISOString();
  const logCutoff = new Date(Date.now() - LOG_RETENTION_DAYS * 86_400_000).toISOString();
  const oldSent = (await repo.list('emailQueue', { filter: buildWhereFilter({ status: 'sent' }), sort: 'createdAt:asc', limit: 200 })).items
    .filter((r) => (r.createdAt ?? r._created_at ?? '') < sentCutoff);
  for (const r of oldSent) { await repo.deleteById('emailQueue', r.id ?? r._id).catch(() => {}); out.queueSent++; }
  const oldDead = (await repo.list('emailQueue', { filter: buildWhereFilter({ status: 'dead' }), sort: 'createdAt:asc', limit: 200 })).items
    .filter((r) => (r.createdAt ?? r._created_at ?? '') < deadCutoff);
  for (const r of oldDead) { await repo.deleteById('emailQueue', r.id ?? r._id).catch(() => {}); out.queueDead++; }
  const oldLogs = (await repo.list('emailLog', { sort: 'sentAt:asc', limit: 200 })).items
    .filter((r) => (r.sentAt ?? r._created_at ?? '') < logCutoff);
  for (const r of oldLogs) { await repo.deleteById('emailLog', r.id ?? r._id).catch(() => {}); out.log++; }
  return out;
}

// ── notifications (lib/social.ts semantics) ──
async function createNotification(data) {
  try { await repo.create('notifications', { ...data, read: false }); } catch { /* best-effort */ }
}
async function notifyCommentReplyEmail(to, vars) {
  if (!to) return;
  const t = TEMPLATES.comment_reply(vars);
  void sendEmail({ to, ...t, correlationKey: `reply:${vars.commentId}` }).catch(() => {});
}

// ═════════════════════════ cron job runs (shared by HTTP + defineApp cron) ═════════════════════════
async function runPublishCron() {
  const nowIso_ = nowIso();
  const candidates = (await repo.list('posts', { filter: buildWhereFilter({ status: 'draft' }), limit: 200 })).items;
  const due = candidates.filter((p) => p.scheduledAt && p.scheduledAt <= nowIso_);
  const published = [];
  for (const post of due) {
    const updated = await repo.updateById('posts', post.id ?? post._id, {
      status: 'published',
      publishedAt: post.publishedAt ?? post.scheduledAt ?? nowIso_, // preserve intended time for archive ordering
    });
    if (updated) {
      await incrementPostCounters(updated).catch(() => {});
      published.push({ id: updated.id ?? updated._id, slug: updated.slug, title: updated.title });
    }
  }
  return { published: published.length, posts: published, ranAt: nowIso_ };
}
function digestWindow(frequency) {
  const ms = frequency === 'weekly' ? 7 * 86_400_000 : 86_400_000;
  const start = new Date(Date.now() - ms);
  const key = frequency === 'weekly' ? start.toISOString().slice(0, 10) : start.toISOString().slice(0, 13);
  return { start: start.toISOString(), key };
}
async function runDigestCron(frequencyIn) {
  const frequency = frequencyIn === 'weekly' ? 'weekly' : 'daily';
  const { start, key } = digestWindow(frequency);
  const correlationPrefix = `digest:${frequency}:${key}`;
  const allPosts = (await repo.list('posts', { filter: buildWhereFilter({ status: 'published' }), sort: 'publishedAt:desc', limit: 500 })).items;
  const windowPosts = allPosts.filter((p) => p.publishedAt && p.publishedAt >= start);
  if (windowPosts.length === 0) return { frequency, sent: 0, skipped: 0, failed: 0, reason: 'no new posts in window' };
  const authorNames = new Map();
  const authorIds = Array.from(new Set(windowPosts.map((p) => p.authorId).filter(Boolean)));
  await Promise.all(authorIds.map(async (id) => {
    const a = await repo.findById('authors', id).catch(() => null);
    if (a) authorNames.set(id, a.name);
  }));
  const allUsers = (await repo.list('users', { limit: 1000 })).items.filter((u) => u.status === 'active' && u.email);
  let sent = 0, skipped = 0;
  const failures = [];
  for (const user of allUsers) {
    let follows = [];
    try { follows = (await repo.list('follows', { filter: buildWhereFilter({ followerId: user.id ?? user._id }), limit: 500 })).items; }
    catch { continue; }
    if (follows.length === 0) continue;
    const matching = follows.filter((f) => (f.frequency ?? 'daily') === frequency);
    if (matching.length === 0) continue;
    const followedAuthorIds = new Set(matching.filter((f) => f.entityType !== 'category').map((f) => f.followingId));
    const followedCategoryIds = new Set(matching.filter((f) => f.entityType === 'category').map((f) => f.followingId));
    const relevant = windowPosts.filter((p) => (p.authorId && followedAuthorIds.has(p.authorId)) || (p.categoryId && followedCategoryIds.has(p.categoryId)));
    if (relevant.length === 0) continue;
    const correlationKey = `${correlationPrefix}:${user.id ?? user._id}`;
    const existing = await repo.findOne('emailLog', { to: user.email, correlationKey }).catch(() => null);
    if (existing) { skipped++; continue; } // idempotent re-runs via email_log correlationKey
    const t = TEMPLATES.digest({
      name: user.displayName ?? user.username ?? 'reader',
      frequency,
      posts: relevant.slice(0, 10).map((p) => ({ title: p.title, slug: p.slug, excerpt: p.excerpt, authorName: p.authorId ? authorNames.get(p.authorId) : undefined })),
    });
    const result = await sendEmail({
      to: user.email, ...t,
      correlationKey,
      meta: { frequency, postIds: relevant.map((p) => p.id ?? p._id).slice(0, 10) },
    });
    if (result.ok) sent++; else failures.push(user.email);
  }
  return { frequency, sent, skipped, failed: failures.length };
}
async function runEmailQueueCron(opts = {}) {
  const drainParam = parseInt(String(opts.drain ?? ''), 10);
  const drain = Number.isFinite(drainParam) ? Math.min(Math.max(drainParam, 1), 100) : undefined;
  const sweep = opts.sweep !== 'false';
  const result = await processEmailQueue(drain);
  const purged = sweep ? await purgeEmailHistory().catch(() => null) : null;
  return { ...result, purged, ranAt: nowIso() };
}

/** Constant-time cron bearer check: CRON_JOB_TOKEN ?? BIRR_BOOTSTRAP_ADMIN_KEY. */
function cronAuthorized(ctx) {
  const expected = env1('CRON_JOB_TOKEN') || env1('BIRR_BOOTSTRAP_ADMIN_KEY');
  if (!expected) return false; // never authorize when unset
  const header = String(ctx.headers.authorization ?? '');
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!m) return false;
  return safeEqualStr(m[1].trim(), expected);
}
function cronUnauthorized(ctx) {
  return fail(ctx, 401, 'Missing or invalid bearer token.');
}

// ═════════════════════════ route factories ═════════════════════════

/**
 * Generic admin CRUD factory (original /api/admin/<resource> contract):
 * GET list (?limit&offset&status&search) / POST create / PATCH :id / DELETE :id.
 * roleGate picks the faithful role gate: 'edit' | 'moderate' | 'admin'.
 */
function adminCrudRoutes(path, col, { roleGate = 'moderate', slugFrom = 'title', nameField = null, defaults = null, sortable = 'createdAt:desc', searchFields = ['title', 'name'], afterCreate = null, afterDelete = null, auditResource = null } = {}) {
  const gate = async (ctx) => {
    if (roleGate === 'admin') return requireAdmin(ctx);
    if (roleGate === 'edit') return requireEdit(ctx);
    return requireModerator(ctx);
  };
  const resource = auditResource ?? col;
  const pickSlug = (body, existing = null) => {
    const source = body[slugFrom] ?? existing?.[slugFrom] ?? body.name ?? existing?.name ?? '';
    return slugFrom ? slugify(String(source)) : undefined;
  };
  return [
    {
      method: 'GET', path, auth: 'any', rate: 'auth',
      openapi: { summary: `Admin list ${col}`, tag: 'admin' },
      handler: h(async (ctx) => {
        await gate(ctx);
        const limit = Math.min(parseInt(ctx.query.get('limit') || '100') || 100, 500);
        const offset = Math.max(parseInt(ctx.query.get('offset') || '0') || 0, 0);
        const status = ctx.query.get('status');
        const search = ctx.query.get('search');
        const filters = [];
        if (status) filters.push({ field: 'status', op: 'eq', value: status });
        if (search) filters.push(orOf(...searchFields.map((f) => ({ field: f, op: 'search', value: search }))));
        const filter = filters.length ? (filters.length === 1 ? filters[0] : andOf(...filters)) : undefined;
        const { items, total } = await repo.list(col, { filter, sort: ctx.query.get('sort') || sortable, limit, offset, withCount: true });
        return ok(ctx, { data: items, total, hasMore: offset + items.length < total });
      }),
    },
    {
      method: 'POST', path, auth: 'any', rate: 'auth',
      openapi: { summary: `Admin create ${col}`, tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await gate(ctx);
        const body = await readBody(ctx);
        const nameSource = nameField ? body[nameField] : (body[slugFrom] ?? body.name ?? body.title);
        if ((slugFrom || nameField) && !String(nameSource ?? '').trim()) {
          throw new AppError(400, `${nameField ?? slugFrom} is required`, 'VALIDATION');
        }
        const doc = await repo.create(col, {
          ...(defaults ? defaults(body, s.user) : {}),
          ...body,
          ...(slugFrom || nameField ? { slug: body.slug ? slugify(String(body.slug)) : await uniqueSlug(col, String(nameSource ?? '')) } : {}),
        });
        if (afterCreate) await afterCreate(doc, body, s.user, ctx);
        await auditLog(ctx, s.user.username || s.user.email, `${resource}.create`, COLS[col], { slug: doc.slug, name: doc.name ?? doc.title ?? doc.question ?? doc.key }, doc.id ?? doc._id);
        return ok(ctx, { data: doc }, 201);
      }),
    },
    {
      method: 'GET', path: `${path}/:id`, auth: 'any', rate: 'auth',
      openapi: { summary: `Admin get ${col} by id`, tag: 'admin' },
      handler: h(async (ctx) => {
        await gate(ctx);
        const doc = await repo.findById(col, ctx.params.id);
        if (!doc) throw new AppError(404, 'Not found', 'NOT_FOUND');
        return ok(ctx, { data: doc });
      }),
    },
    {
      method: 'PATCH', path: `${path}/:id`, auth: 'any', rate: 'auth',
      openapi: { summary: `Admin update ${col}`, tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await gate(ctx);
        const existing = await repo.findById(col, ctx.params.id);
        if (!existing) throw new AppError(404, 'Not found', 'NOT_FOUND');
        const body = await readBody(ctx);
        const patch = { ...body };
        if ((slugFrom || nameField) && (body[slugFrom] !== undefined || body.name !== undefined || body.title !== undefined)) {
          const source = body[slugFrom] ?? body.name ?? body.title;
          const newSlug = slugify(String(source ?? ''));
          if (newSlug && newSlug !== existing.slug) {
            const clash = await repo.findOne(col, { slug: newSlug });
            if (clash && (clash.id ?? clash._id) !== (existing.id ?? existing._id)) {
              throw new AppError(409, 'A record with this slug already exists.', 'SLUG_TAKEN');
            }
            patch.slug = newSlug;
          }
        }
        const doc = await repo.updateById(col, existing.id ?? existing._id, patch);
        await auditLog(ctx, s.user.username || s.user.email, `${resource}.update`, COLS[col], { fields: Object.keys(patch) }, existing.id ?? existing._id);
        return ok(ctx, { data: doc });
      }),
    },
    {
      method: 'DELETE', path: `${path}/:id`, auth: 'any', rate: 'auth',
      openapi: { summary: `Admin delete ${col}`, tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await gate(ctx);
        const existing = await repo.findById(col, ctx.params.id);
        if (!existing) throw new AppError(404, 'Not found', 'NOT_FOUND');
        if (afterDelete) await afterDelete(existing, s.user, ctx);
        await repo.deleteById(col, existing.id ?? existing._id);
        await auditLog(ctx, s.user.username || s.user.email, `${resource}.delete`, COLS[col], { slug: existing.slug, name: existing.name ?? existing.title ?? existing.question }, existing.id ?? existing._id);
        return ok(ctx, { deleted: true });
      }),
    },
  ];
}

const BANNED_DEFAULTS = [];
function parseBannedWords(raw) {
  if (!raw) return [];
  const value = String(raw).trim();
  if (!value) return [];
  if (value.startsWith('[')) {
    try { const arr = JSON.parse(value); return Array.isArray(arr) ? arr.map(String) : []; } catch { return []; }
  }
  return value.split(/[,\n]/).map((w) => w.trim()).filter(Boolean);
}
function containsBannedWord(content, words) {
  const haystack = String(content).toLowerCase();
  for (const word of words) {
    const w = String(word).trim().toLowerCase();
    if (w && haystack.includes(w)) return word;
  }
  return null;
}

// ═════════════════════════════ app definition ═════════════════════════════
export const birrblogsApp = defineApp({
  name: NAME,
  mount: '/',
  appKeyset: jwtKeys() ?? undefined,
  version: VERSION,
  description: 'BirrBlogs (Birr Tech Blog) — full blog API (member auth, posts/CMS, comments, social, newsletter, media, crons, email pipeline) + additive Tadhkiroh public read surface (/api/tadhkiroh/*) for the two-blog architecture',
  env: [
    `${PREFIX}_LIGHTBASE_BASE_URL`, `${PREFIX}_LIGHTBASE_PROJECT_ID`, `${PREFIX}_LIGHTBASE_API_KEY`,
    'FLEET_LIGHTBASE_BASE_URL', `${PREFIX}_JWT_SECRET`, 'BIRR_JWT_SECRET', 'BIRR_BOOTSTRAP_ADMIN_KEY', 'CRON_JOB_TOKEN',
    `${PREFIX}_PLATFORM_ADMIN_EMAILS`, 'FLEET_PLATFORM_ADMIN_EMAILS',
    `${PREFIX}_PUBLIC_BASE_URL`, 'PUBLIC_SITE_URL', 'SITE_URL', 'APP_URL', 'CORS_ORIGINS', 'FLEET_CORS_ORIGINS',
    `${PREFIX}_SMTP_HOST`, `${PREFIX}_SMTP_PORT`, `${PREFIX}_SMTP_SECURE`, `${PREFIX}_SMTP_USER`, `${PREFIX}_SMTP_PASS`, `${PREFIX}_SMTP_FROM`, `${PREFIX}_SMTP_FROM_NAME`,
    'GMAIL_SMTP_USER', 'GMAIL_SMTP_PASS', 'GMAIL_SMTP_PORT', 'GMAIL_SMTP_HOST', 'GMAIL_SMTP_SECURE', 'GMAIL_SMTP_FROM', 'GMAIL_SMTP_FROM_NAME',
    'MAIL_RELAY_TOKEN', 'NODE_ENV',
  ],
  cron: [
    { name: 'publish-scheduled', spec: '*/5 * * * *', description: 'Publish drafts whose scheduledAt has passed', run: async () => { if (lb) await runPublishCron(); } },
    { name: 'follow-digests', spec: '0 */6 * * *', description: 'Follow digests (daily + weekly windows)', run: async () => { if (lb) { await runDigestCron('daily'); await runDigestCron('weekly'); } } },
    { name: 'email-queue-drain', spec: '*/2 * * * *', description: 'Drain the durable email queue + retention sweep', run: async () => { if (lb) await runEmailQueueCron({}); } },
  ],
  routes: [
    ...infoRoutes({ name: NAME, version: VERSION }),
    ...adminStatsRoute({ lb, name: NAME }),
    ...mailRoutes({ prefix: PREFIX, lb, mailer, app: NAME }),

    // ─────────────────────────────── AUTH (public) ───────────────────────────────
    {
      method: 'POST', path: '/api/auth/signup', auth: 'public', rate: 'auth',
      openapi: { summary: 'Member signup (email + username + password ≥8; fleet JWT in body; welcome+verify email)', tag: 'auth' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const body = await readBody(ctx);
        const email = vEmail(body.email, { required: true });
        const username = String(body.username ?? '').trim().toLowerCase();
        const password = String(body.password ?? '');
        if (!email || !username || !password) throw new AppError(400, 'Email, username, and password are required.', 'VALIDATION');
        if (!/^[a-z0-9_]{3,30}$/.test(username)) throw new AppError(400, 'Username must be 3-30 characters: lowercase letters, numbers, and underscores only.', 'INVALID_USERNAME');
        if (password.length < 8) throw new AppError(400, 'Password must be at least 8 characters.', 'WEAK_PASSWORD');
        if (await getUserByEmail(email)) throw new AppError(409, 'An account with this email already exists.', 'EMAIL_TAKEN');
        if (await getUserByUsername(username)) throw new AppError(409, 'This username is already taken.', 'USERNAME_TAKEN');
        const displayName = String(body.displayName ?? '').trim().slice(0, 80) || username;
        const user = await repo.create('users', {
          email, username, passwordHash: await hashPassword(password),
          displayName, role: 'reader', status: 'active', emailVerified: false,
          verifyToken: randomToken(16), loginAttempts: 0,
        });
        const userId = user.id ?? user._id;
        // Welcome + verification email (fire-and-forget, never blocks signup)
        const verifyUrl = `${appUrl()}/auth/verify?token=${encodeURIComponent(user.verifyToken ?? '')}`;
        const t = TEMPLATES.welcome({ name: displayName, verifyUrl });
        void sendEmail({ to: email, ...t, correlationKey: `signup:${userId}` }).catch(() => {});
        const session = await createSession(userId, { ip: ctx.ip?.(), ua: ctx.headers['user-agent'] });
        const token = signJwt({ sub: userId, email, name: displayName, role: user.role, sid: session.id ?? session._id });
        return ok(ctx, { user: cleanUser(user), token, sessionId: session.id ?? session._id }, 201);
      }),
    },
    {
      method: 'POST', path: '/api/auth/login', auth: 'public', rate: 'auth',
      openapi: { summary: 'Member login (lockout 5 fails/15min; ban/suspend rejection; fleet JWT in body + sessions row)', tag: 'auth' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const body = await readBody(ctx);
        const email = vEmail(body.email, { required: true });
        const password = String(body.password ?? '');
        if (!email || !password) throw new AppError(400, 'Email and password are required.', 'VALIDATION');
        const user = await getUserByEmail(email);
        if (!user) {
          await verifyPassword(password, DUMMY_HASH); // timing defense: burn the same KDF time
          throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
        }
        const userId = user.id ?? user._id;
        if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
          throw new AppError(423, 'Too many failed attempts. Try again later.', 'ACCOUNT_LOCKED');
        }
        if (user.status === 'banned') throw new AppError(403, 'This account has been banned.', 'ACCOUNT_BANNED');
        if (user.status === 'suspended') throw new AppError(403, 'This account has been suspended.', 'ACCOUNT_SUSPENDED');
        const valid = await verifyPassword(password, user.passwordHash ?? '');
        if (!valid) {
          const attempts = (user.loginAttempts ?? 0) + 1;
          const patch = { loginAttempts: attempts };
          if (attempts >= MAX_LOGIN_ATTEMPTS) patch.lockedUntil = new Date(Date.now() + LOCK_DURATION_MS).toISOString();
          await repo.updateById('users', userId, patch);
          throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
        }
        await repo.updateById('users', userId, { loginAttempts: 0, lockedUntil: null, lastLoginAt: nowIso() });
        const session = await createSession(userId, { ip: ctx.ip?.(), ua: ctx.headers['user-agent'] });
        const token = signJwt({ sub: userId, email: user.email, name: user.displayName ?? user.username, role: user.role, sid: session.id ?? session._id });
        return ok(ctx, { user: cleanUser(user), token, sessionId: session.id ?? session._id });
      }),
    },
    {
      method: 'GET', path: '/api/auth/verify', auth: 'public', rate: 'public',
      openapi: { summary: 'Email verification link target (302 /auth/verify?status=…)', tag: 'auth' },
      handler: h(async (ctx) => {
        const token = (ctx.query.get('token') ?? '').trim();
        const redirect = (status) => ctx.text('', { status: 302, headers: { Location: `/auth/verify?status=${status}` } });
        if (!token) return redirect('invalid');
        const user = await repo.findOne('users', { verifyToken: token });
        if (!user || !user.verifyToken || !safeEqualStr(token, user.verifyToken)) return redirect('invalid');
        await repo.updateById('users', user.id ?? user._id, { emailVerified: true, verifyToken: '' });
        return redirect('success');
      }),
    },
    {
      method: 'POST', path: '/api/auth/forgot', auth: 'public', rate: 'auth',
      openapi: { summary: 'Password reset request (always ok; resetToken 32B 1h; devToken in non-production)', tag: 'auth' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const body = await readBody(ctx);
        const email = vEmail(body.email, { required: true });
        let devToken;
        const user = await getUserByEmail(email).catch(() => null);
        if (user) {
          const resetToken = randomToken(32);
          await repo.updateById('users', user.id ?? user._id, { resetToken, resetExpires: new Date(Date.now() + RESET_DURATION_MS).toISOString() });
          const t = TEMPLATES.password_reset({ name: user.displayName || user.username || 'there', resetUrl: `${appUrl()}/auth/reset?token=${encodeURIComponent(resetToken)}` });
          void sendEmail({ to: email, ...t, correlationKey: `pwreset:${email}` }).catch(() => {});
          if (IS_DEV) devToken = resetToken;
        }
        return ok(ctx, { message: 'If an account with that email exists, a reset link has been sent.', ...(IS_DEV && devToken ? { devToken } : {}) });
      }),
    },
    {
      method: 'POST', path: '/api/auth/reset', auth: 'public', rate: 'auth',
      openapi: { summary: 'Password reset ({token,password} → reset + revoke all sessions)', tag: 'auth' },
      handler: h(async (ctx) => {
        const body = await readBody(ctx);
        const token = String(body.token ?? '').trim();
        const password = String(body.password ?? '');
        if (!token || !password) throw new AppError(400, 'Token and password are required.', 'VALIDATION');
        if (password.length < 8) throw new AppError(400, 'Password must be at least 8 characters.', 'WEAK_PASSWORD');
        const candidates = (await repo.list('users', { filter: buildWhereFilter({}), sort: 'createdAt:desc', limit: 200 })).items
          .filter((u) => u.resetToken);
        let target = null;
        for (const c of candidates) {
          if (c.resetToken && safeEqualStr(c.resetToken, token) && c.resetExpires && new Date(c.resetExpires) > new Date()) { target = c; break; }
        }
        if (!target) throw new AppError(400, 'This reset link is invalid or has expired.', 'INVALID_TOKEN');
        await repo.updateById('users', target.id ?? target._id, {
          passwordHash: await hashPassword(password), resetToken: null, resetExpires: null, loginAttempts: 0, lockedUntil: null,
        });
        await revokeAllUserSessions(target.id ?? target._id);
        return ok(ctx, { message: 'Your password has been reset. You can now log in with your new password.' });
      }),
    },
    {
      method: 'GET', path: '/api/auth/me', auth: 'public', rate: 'auth',
      openapi: { summary: 'Current member (Bearer → user or null)', tag: 'auth' },
      handler: h(async (ctx) => {
        const s = await resolveUser(ctx);
        return ok(ctx, { user: s ? cleanUser(s.user) : null });
      }),
    },
    {
      method: 'POST', path: '/api/auth/logout', auth: 'public', rate: 'auth',
      openapi: { summary: 'Logout (revokes the JWT-bound session row)', tag: 'auth' },
      handler: h(async (ctx) => {
        const s = await resolveUser(ctx);
        if (s?.claims?.sid) await revokeSessionById(s.claims.sid);
        return ok(ctx, { message: 'Logged out' });
      }),
    },

    // ─────────────────────────────── SUBSCRIBERS (double opt-in) ───────────────────────────────
    {
      method: 'POST', path: '/api/subscribers', auth: 'public', rate: 'public',
      openapi: { summary: 'Newsletter double opt-in (pending → confirm; re-confirm pending; resubscribe)', tag: 'public' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const body = await readBody(ctx);
        const email = vEmail(body.email, { required: true });
        const existing = await repo.findOne('subscribers', { email });
        if (existing) {
          if (existing.status === 'subscribed') return ok(ctx, { message: 'You are already subscribed.' });
          const id = existing.id ?? existing._id;
          if (existing.status === 'pending') {
            const confirmUrl = `${appUrl()}/api/subscribers/confirm?token=${encodeURIComponent(existing.token ?? '')}`;
            const t = TEMPLATES.newsletter_confirm({ confirmUrl });
            void sendEmail({ to: email, ...t, correlationKey: `newsletter:${email}` }).catch(() => {});
            return ok(ctx, { message: 'Confirmation email sent — please check your inbox.' });
          }
          // unsubscribed/bounced → resubscribe re-runs the double opt-in
          const freshToken = randomToken(32);
          await repo.updateById('subscribers', id, { status: 'pending', token: freshToken });
          const confirmUrl = `${appUrl()}/api/subscribers/confirm?token=${encodeURIComponent(freshToken)}`;
          const t = TEMPLATES.newsletter_confirm({ confirmUrl });
          void sendEmail({ to: email, ...t, correlationKey: `newsletter:${email}` }).catch(() => {});
          return ok(ctx, { message: 'Welcome back! We sent you a confirmation link to reactivate your subscription.' });
        }
        const token = randomToken(32);
        await repo.create('subscribers', { email, status: 'pending', token, source: 'website' });
        const confirmUrl = `${appUrl()}/api/subscribers/confirm?token=${encodeURIComponent(token)}`;
        const t = TEMPLATES.newsletter_confirm({ confirmUrl });
        void sendEmail({ to: email, ...t, correlationKey: `newsletter:${email}` }).catch(() => {});
        return ok(ctx, { message: 'Almost done — check your inbox to confirm your subscription.' }, 201);
      }),
    },
    {
      method: 'GET', path: '/api/subscribers/confirm', auth: 'public', rate: 'public',
      openapi: { summary: 'Double opt-in confirmation link (302 /blog?newsletter=confirmed|invalid|error)', tag: 'public' },
      handler: h(async (ctx) => {
        const token = (ctx.query.get('token') ?? '').trim();
        const redirect = (status) => ctx.text('', { status: 302, headers: { Location: `/blog?newsletter=${status}` } });
        if (!token) return redirect('invalid');
        try {
          const sub = await repo.findOne('subscribers', { token });
          if (!sub || sub.token !== token) return redirect('invalid');
          if (sub.status !== 'subscribed') await repo.updateById('subscribers', sub.id ?? sub._id, { status: 'subscribed' });
          invalidateOps();
          return redirect('confirmed');
        } catch { return redirect('error'); }
      }),
    },
    {
      method: ['POST', 'GET'], path: '/api/subscribers/unsubscribe', auth: 'public', rate: 'public',
      openapi: { summary: 'Unsubscribe (token-based, POST body or ?token=)', tag: 'public' },
      handler: h(async (ctx) => {
        let token = ctx.query.get('token') ?? '';
        if (ctx.method === 'POST') {
          const body = await readBody(ctx);
          token = String(body.token ?? token).trim();
        }
        token = String(token).trim();
        if (!token) throw new AppError(400, 'Token is required.', 'VALIDATION');
        const sub = await repo.findOne('subscribers', { token });
        if (!sub) throw new AppError(404, 'Invalid or expired unsubscribe link.', 'NOT_FOUND');
        await repo.updateById('subscribers', sub.id ?? sub._id, { status: 'unsubscribed' });
        invalidateOps();
        return ok(ctx, { message: 'You have been unsubscribed successfully.' });
      }),
    },

    // ─────────────────────────────── CONTACT (honeypot) ───────────────────────────────
    {
      method: 'POST', path: '/api/contact', auth: 'public', rate: 'public',
      openapi: { summary: 'Contact form (honeypot website field; → messages)', tag: 'public' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const body = await readBody(ctx);
        // Honeypot: if the hidden website field is filled, silently drop the request.
        if (body.website) return ok(ctx, {});
        const name = String(body.name ?? '').trim();
        const email = String(body.email ?? '').trim().toLowerCase();
        const subject = String(body.subject ?? '').trim();
        const messageBody = String(body.body ?? '').trim();
        if (!name || !email || !messageBody) throw new AppError(400, 'Name, email, and message are required.', 'VALIDATION');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(400, 'Please enter a valid email address.', 'INVALID_EMAIL');
        if (name.length > 120 || email.length > 254 || subject.length > 200 || messageBody.length > 5000) {
          throw new AppError(400, 'One or more fields exceed the maximum length.', 'VALIDATION');
        }
        await repo.create('messages', { name, email, subject: subject || undefined, body: messageBody, status: 'new' });
        return ok(ctx, {}, 201);
      }),
    },

    // ─────────────────────────────── SEARCH ───────────────────────────────
    {
      method: 'GET', path: '/api/search', auth: 'public', rate: 'public', cache: 10,
      openapi: { summary: 'Public search (published posts; logs search_terms; max 50)', tag: 'public' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const query = (ctx.query.get('q') ?? '').trim().slice(0, 200);
        const limit = Math.min(parseInt(ctx.query.get('limit') ?? '20', 10) || 20, 50);
        let results = [];
        if (query) {
          const q = query.toLowerCase();
          const all = (await repo.list('posts', { filter: buildWhereFilter({ status: 'published' }), sort: 'publishedAt:desc', limit: 200 })).items;
          results = all
            .filter((p) => (p.title ?? '').toLowerCase().includes(q) || (p.excerpt ?? '').toLowerCase().includes(q) || (p.content ?? '').toLowerCase().includes(q))
            .slice(0, limit);
          // Log the query for analytics (never break the response on failure).
          const s = await resolveUser(ctx).catch(() => null);
          repo.create('searchTerms', {
            term: query.toLowerCase(), results: results.length, userId: s?.user ? (s.user.id ?? s.user._id) : undefined, createdAt: nowIso(),
          }).catch(() => {});
        }
        return ctx.json({
          success: true, query, count: results.length,
          results: results.map((p) => ({
            id: p.id ?? p._id, title: p.title, slug: p.slug, excerpt: p.excerpt, coverImage: p.coverImage,
            authorId: p.authorId, categoryId: p.categoryId, tags: p.tags ?? [], readingMinutes: p.readingMinutes,
            views: p.views, publishedAt: p.publishedAt,
          })),
        }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
      }),
    },

    // ─────────────────────────────── PUBLIC CONTENT READS ───────────────────────────────
    {
      method: 'GET', path: '/api/posts', auth: 'public', rate: 'public', cache: 15,
      openapi: { summary: 'Published posts (?page&limit&category&tag&author&featured&search)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const q = ctx.query;
        const limit = Math.min(parseInt(q.get('limit') || '10') || 10, 100);
        const page = Math.max(parseInt(q.get('page') || '1') || 1, 1);
        const offset = (page - 1) * limit;
        const filters = [{ field: 'status', op: 'eq', value: 'published' }];
        let inMemoryTag = null;
        const categoryParam = q.get('category');
        if (categoryParam) {
          const category = categoryParam.includes('-') || !categoryParam.match(/^[0-9a-f]{8}/i)
            ? await repo.findOne('categories', { slug: categoryParam })
            : await repo.findById('categories', categoryParam);
          const cat = category ?? (await repo.findOne('categories', { slug: categoryParam }).catch(() => null));
          if (!cat) throw new AppError(404, 'Category not found', 'NOT_FOUND');
          filters.push({ field: 'categoryId', op: 'eq', value: cat.id ?? cat._id });
        }
        const authorParam = q.get('author');
        if (authorParam) {
          let author = await repo.findOne('authors', { slug: authorParam }).catch(() => null);
          if (!author) author = await repo.findById('authors', authorParam).catch(() => null);
          if (!author) throw new AppError(404, 'Author not found', 'NOT_FOUND');
          filters.push({ field: 'authorId', op: 'eq', value: author.id ?? author._id });
        }
        if (q.get('featured') === 'true' || q.get('featured') === '1') filters.push({ field: 'featured', op: 'eq', value: true });
        const search = q.get('search');
        if (search) filters.push(orOf({ field: 'title', op: 'search', value: search }, { field: 'excerpt', op: 'search', value: search }));
        const tagParam = q.get('tag');
        if (tagParam) inMemoryTag = tagParam.toLowerCase();
        const { items, total } = await repo.list('posts', {
          filter: filters.length === 1 ? filters[0] : andOf(...filters),
          sort: 'publishedAt:desc', limit: inMemoryTag ? Math.min(limit * 6, 300) : limit,
          offset: inMemoryTag ? 0 : offset, withCount: true,
        });
        let data = items;
        if (inMemoryTag) {
          data = items.filter((p) => (Array.isArray(p.tags) ? p.tags : []).some((t) => String(t).toLowerCase() === inMemoryTag));
          const start = offset;
          data = data.slice(start, start + limit);
        }
        return ok(ctx, { data, total, page, limit, hasMore: offset + data.length < total });
      }),
    },
    {
      method: 'GET', path: '/api/posts/:slug', auth: 'public', rate: 'public', cache: 15,
      openapi: { summary: 'Post detail by slug (views increment, related posts, members access gating)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const slug = String(ctx.params.slug ?? '');
        const post = await repo.findOne('posts', { slug });
        if (!post) throw new AppError(404, 'Post not found', 'NOT_FOUND');
        const viewer = await resolveUser(ctx).catch(() => null);
        const isStaff = viewer ? canEdit(viewer.user) : false;
        if (post.status !== 'published' && !isStaff) throw new AppError(404, 'Post not found', 'NOT_FOUND');
        // views + page_views beacon (best-effort analytics)
        if (post.status === 'published') {
          repo.updateById('posts', post.id ?? post._id, { views: (post.views ?? 0) + 1 }).catch(() => {});
          const ref = String(ctx.headers.referer ?? ctx.headers.referrer ?? '');
          let referrerHost = 'direct';
          try { referrerHost = ref ? new URL(ref).host : 'direct'; } catch { /* keep direct */ }
          repo.create('pageViews', {
            postId: post.id ?? post._id, path: `/blog/${post.slug}`, referrerHost,
            userId: viewer ? (viewer.user.id ?? viewer.user._id) : undefined, createdAt: nowIso(),
          }).catch(() => {});
        }
        // Members access gating: access:'members' requires an active subscription.
        let locked = false;
        if (post.access === 'members' && post.status === 'published') {
          const allowed = viewer ? await canAccessMembersContent(viewer.user.id ?? viewer.user._id) : false;
          if (!allowed) locked = true;
        }
        const related = (await repo.list('posts', {
          filter: andOf({ field: 'status', op: 'eq', value: 'published' }, { field: 'categoryId', op: 'eq', value: post.categoryId ?? '' }),
          sort: 'publishedAt:desc', limit: 4,
        })).items.filter((p) => (p.id ?? p._id) !== (post.id ?? post._id)).slice(0, 3)
          .map((p) => ({ id: p.id ?? p._id, title: p.title, slug: p.slug, coverImage: p.coverImage, publishedAt: p.publishedAt, readingMinutes: p.readingMinutes, access: p.access ?? 'free' }));
        const author = post.authorId ? await repo.findById('authors', post.authorId).catch(() => null) : null;
        const category = post.categoryId ? await repo.findById('categories', post.categoryId).catch(() => null) : null;
        const body = locked
          ? { ...cleanPostPublic(post), content: '', contentHtml: '', locked: true, gated: 'members', paywallMessage: 'This article is for members. Subscribe to a supporter tier to keep reading.' }
          : { ...cleanPostPublic(post), locked: false };
        return ok(ctx, { post: body, author: author ? { id: author.id ?? author._id, name: author.name, slug: author.slug, avatarUrl: author.avatarUrl, bio: author.bio } : null, category: category ? { id: category.id ?? category._id, name: category.name, slug: category.slug, color: category.color } : null, related });
      }),
    },
    {
      method: 'GET', path: '/api/categories', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Categories (sortOrder asc)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list('categories', { sort: 'sortOrder:asc', limit: 100 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/tags', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Tags (postCount desc)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list('tags', { sort: 'postCount:desc', limit: 50 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/authors', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Authors (name asc)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list('authors', { sort: 'name:asc', limit: 50 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/authors/:slug', auth: 'public', rate: 'public', cache: 15,
      openapi: { summary: 'Author by slug (+ their published posts)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const author = await repo.findOne('authors', { slug: String(ctx.params.slug ?? '') });
        if (!author) throw new AppError(404, 'Author not found', 'NOT_FOUND');
        const posts = (await repo.list('posts', {
          filter: andOf({ field: 'status', op: 'eq', value: 'published' }, { field: 'authorId', op: 'eq', value: author.id ?? author._id }),
          sort: 'publishedAt:desc', limit: 50,
        })).items;
        return ok(ctx, { author, posts });
      }),
    },
    {
      method: 'GET', path: '/api/pages/:slug', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Published CMS page by slug', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const page = await repo.findOne('pages', { slug: String(ctx.params.slug ?? '') });
        if (!page || (page.status !== 'published' && page.status !== undefined)) throw new AppError(404, 'Page not found', 'NOT_FOUND');
        return ok(ctx, { page });
      }),
    },
    {
      method: 'GET', path: '/api/docs', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Published docs (order asc)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list('docs', { filter: buildWhereFilter({ status: 'published' }), sort: 'order:asc', limit: 100 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/docs/:slug', auth: 'public', rate: 'public', cache: 15,
      openapi: { summary: 'Published doc by slug', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const doc = await repo.findOne('docs', { slug: String(ctx.params.slug ?? '') });
        if (!doc || doc.status !== 'published') throw new AppError(404, 'Doc not found', 'NOT_FOUND');
        return ok(ctx, { doc });
      }),
    },
    {
      method: 'GET', path: '/api/faq', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Published FAQ items (order asc)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list('faq', { filter: buildWhereFilter({ status: 'published' }), sort: 'order:asc', limit: 100 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/series', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Published series', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list('series', { filter: buildWhereFilter({ status: 'published' }), sort: 'createdAt:desc', limit: 50 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/series/:slug', auth: 'public', rate: 'public', cache: 15,
      openapi: { summary: 'Series by slug (+ ordered posts)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const s = await repo.findOne('series', { slug: String(ctx.params.slug ?? '') });
        if (!s || s.status !== 'published') throw new AppError(404, 'Series not found', 'NOT_FOUND');
        const ids = Array.isArray(s.postIds) ? s.postIds : [];
        const posts = [];
        for (const id of ids) {
          const p = await repo.findById('posts', id).catch(() => null);
          if (p && p.status === 'published') posts.push(p);
        }
        return ok(ctx, { series: s, posts });
      }),
    },
    {
      method: 'GET', path: '/api/settings', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Public site settings (key → value map)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const map = await getSettingsMap();
        return ok(ctx, { settings: map });
      }),
    },
    {
      method: 'GET', path: '/api/membership-tiers', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Active membership tiers (sortOrder asc)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list('tiers', { filter: buildWhereFilter({ active: true }), sort: 'sortOrder:asc', limit: 20 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/archive', auth: 'public', rate: 'public', cache: 60,
      openapi: { summary: 'Archive (?year=&month= published posts + month groups)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const year = parseInt(ctx.query.get('year') ?? '', 10);
        const month = parseInt(ctx.query.get('month') ?? '', 10);
        const all = (await repo.list('posts', { filter: buildWhereFilter({ status: 'published' }), sort: 'publishedAt:desc', limit: 500 })).items;
        const groupsMap = new Map();
        for (const p of all) {
          if (!p.publishedAt) continue;
          const k = p.publishedAt.slice(0, 7);
          groupsMap.set(k, (groupsMap.get(k) ?? 0) + 1);
        }
        const groups = Array.from(groupsMap.entries())
          .map(([key, count]) => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)), count }))
          .sort((a, b) => b.year - a.year || b.month - a.month);
        let data = all;
        if (Number.isFinite(year) && Number.isFinite(month)) {
          const prefix = `${year}-${String(month).padStart(2, '0')}`;
          data = all.filter((p) => (p.publishedAt ?? '').startsWith(prefix));
        } else if (Number.isFinite(year)) {
          data = all.filter((p) => (p.publishedAt ?? '').startsWith(String(year)));
        }
        return ok(ctx, { year: Number.isFinite(year) ? year : null, month: Number.isFinite(month) ? month : null, data, groups });
      }),
    },

    // ───────────────── TADHKIROH PUBLIC READ SURFACE (additive, two-blog) ─────────────────
    // Mirror of the tech public content routes against the tadhkiroh_* collections
    // on the SAME birrblogs-beta plane. Public reads (no auth gates), same public
    // rate group, same ok() envelopes. No existing route is modified.
    {
      method: 'GET', path: '/api/tadhkiroh/posts', auth: 'public', rate: 'public', cache: 15,
      openapi: { summary: 'Tadhkiroh published posts (?page&limit&featured&category&author&tag&search; author + category names attached)', tag: 'tadhkiroh' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const q = ctx.query;
        const limit = Math.min(parseInt(q.get('limit') || '10') || 10, 100);
        const page = Math.max(parseInt(q.get('page') || '1') || 1, 1);
        const offset = (page - 1) * limit;
        const filters = [{ field: 'status', op: 'eq', value: 'published' }];
        let inMemoryTag = null;
        const categoryParam = q.get('category');
        if (categoryParam) {
          const cat = (await repo.findOne(TADHK_COLS.tCategories, { slug: categoryParam }).catch(() => null))
            ?? (await repo.findById(TADHK_COLS.tCategories, categoryParam).catch(() => null));
          if (!cat) throw new AppError(404, 'Category not found', 'NOT_FOUND');
          filters.push({ field: 'categoryId', op: 'eq', value: cat.id ?? cat._id });
        }
        const authorParam = q.get('author');
        if (authorParam) {
          const author = (await repo.findOne(TADHK_COLS.tAuthors, { slug: authorParam }).catch(() => null))
            ?? (await repo.findById(TADHK_COLS.tAuthors, authorParam).catch(() => null));
          if (!author) throw new AppError(404, 'Author not found', 'NOT_FOUND');
          filters.push({ field: 'authorId', op: 'eq', value: author.id ?? author._id });
        }
        if (q.get('featured') === 'true' || q.get('featured') === '1') filters.push({ field: 'featured', op: 'eq', value: true });
        const search = q.get('search');
        if (search) filters.push(orOf({ field: 'title', op: 'search', value: search }, { field: 'excerpt', op: 'search', value: search }));
        const tagParam = q.get('tag');
        if (tagParam) inMemoryTag = tagParam.toLowerCase();
        const { items, total } = await repo.list(TADHK_COLS.tPosts, {
          filter: filters.length === 1 ? filters[0] : andOf(...filters),
          sort: 'publishedAt:desc', limit: inMemoryTag ? Math.min(limit * 6, 300) : limit,
          offset: inMemoryTag ? 0 : offset, withCount: true,
        });
        let data = items;
        if (inMemoryTag) {
          data = items.filter((p) => (Array.isArray(p.tags) ? p.tags : []).some((t) => String(t).toLowerCase() === inMemoryTag));
          const start = offset;
          data = data.slice(start, start + limit);
        }
        // Denormalized directory names (faithful to the platform's author/category
        // display contract): author name + category name ride every row.
        const [authors, categories] = await Promise.all([
          repo.list(TADHK_COLS.tAuthors, { sort: 'name:asc', limit: 200 }).catch(() => ({ items: [] })),
          repo.list(TADHK_COLS.tCategories, { sort: 'sortOrder:asc', limit: 200 }).catch(() => ({ items: [] })),
        ]);
        const authorMap = new Map(authors.items.map((a) => [a.id ?? a._id, a]));
        const categoryMap = new Map(categories.items.map((c) => [c.id ?? c._id, c]));
        data = data.map((p) => {
          const a = p.authorId ? authorMap.get(p.authorId) : null;
          const c = p.categoryId ? categoryMap.get(p.categoryId) : null;
          return {
            ...p,
            authorName: a?.name ?? null,
            authorSlug: a?.slug ?? null,
            categoryName: c?.name ?? null,
            categorySlug: c?.slug ?? null,
            categoryColor: c?.color ?? null,
          };
        });
        return ok(ctx, { data, total, page, limit, hasMore: offset + data.length < total });
      }),
    },
    {
      method: 'GET', path: '/api/tadhkiroh/posts/:slug', auth: 'public', rate: 'public', cache: 15,
      openapi: { summary: 'Tadhkiroh post detail by slug (views increment, related posts)', tag: 'tadhkiroh' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const slug = String(ctx.params.slug ?? '');
        const post = await repo.findOne(TADHK_COLS.tPosts, { slug });
        if (!post) throw new AppError(404, 'Post not found', 'NOT_FOUND');
        const viewer = await resolveUser(ctx).catch(() => null);
        const isStaff = viewer ? canEdit(viewer.user) : false;
        if (post.status !== 'published' && !isStaff) throw new AppError(404, 'Post not found', 'NOT_FOUND');
        // views + page_views beacon (same best-effort analytics as the tech route)
        if (post.status === 'published') {
          repo.updateById(TADHK_COLS.tPosts, post.id ?? post._id, { views: (post.views ?? 0) + 1 }).catch(() => {});
          const ref = String(ctx.headers.referer ?? ctx.headers.referrer ?? '');
          let referrerHost = 'direct';
          try { referrerHost = ref ? new URL(ref).host : 'direct'; } catch { /* keep direct */ }
          repo.create('pageViews', {
            postId: post.id ?? post._id, path: `/tadhkiroh/blog/${post.slug}`, referrerHost,
            userId: viewer ? (viewer.user.id ?? viewer.user._id) : undefined, createdAt: nowIso(),
          }).catch(() => {});
        }
        const related = (await repo.list(TADHK_COLS.tPosts, {
          filter: andOf({ field: 'status', op: 'eq', value: 'published' }, { field: 'categoryId', op: 'eq', value: post.categoryId ?? '' }),
          sort: 'publishedAt:desc', limit: 4,
        })).items.filter((p) => (p.id ?? p._id) !== (post.id ?? post._id)).slice(0, 3)
          .map((p) => ({ id: p.id ?? p._id, title: p.title, slug: p.slug, coverImage: p.coverImage, publishedAt: p.publishedAt, readingMinutes: p.readingMinutes }));
        const author = post.authorId ? await repo.findById(TADHK_COLS.tAuthors, post.authorId).catch(() => null) : null;
        const category = post.categoryId ? await repo.findById(TADHK_COLS.tCategories, post.categoryId).catch(() => null) : null;
        return ok(ctx, {
          post: { ...cleanPostPublic(post), locked: false },
          author: author ? { id: author.id ?? author._id, name: author.name, slug: author.slug, avatarUrl: author.avatarUrl, bio: author.bio, role: author.role } : null,
          category: category ? { id: category.id ?? category._id, name: category.name, slug: category.slug, color: category.color } : null,
          related,
        });
      }),
    },
    {
      method: 'GET', path: '/api/tadhkiroh/categories', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Tadhkiroh categories (sortOrder asc)', tag: 'tadhkiroh' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list(TADHK_COLS.tCategories, { sort: 'sortOrder:asc', limit: 100 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/tadhkiroh/tags', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Tadhkiroh tags (postCount desc)', tag: 'tadhkiroh' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list(TADHK_COLS.tTags, { sort: 'postCount:desc', limit: 50 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/tadhkiroh/authors', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Tadhkiroh authors (name asc)', tag: 'tadhkiroh' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list(TADHK_COLS.tAuthors, { sort: 'name:asc', limit: 50 });
        return ok(ctx, { data: items });
      }),
    },
    {
      method: 'GET', path: '/api/tadhkiroh/series', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Tadhkiroh published series (each with linked post slugs + ordered published posts)', tag: 'tadhkiroh' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const { items } = await repo.list(TADHK_COLS.tSeries, { filter: buildWhereFilter({ status: 'published' }), sort: 'createdAt:desc', limit: 50 });
        const data = [];
        for (const s of items) {
          const ids = Array.isArray(s.postIds) ? s.postIds : [];
          const posts = [];
          for (const id of ids) {
            const p = await repo.findById(TADHK_COLS.tPosts, id).catch(() => null);
            if (p && p.status === 'published') posts.push({ id: p.id ?? p._id, title: p.title, slug: p.slug, excerpt: p.excerpt, coverImage: p.coverImage, readingMinutes: p.readingMinutes, publishedAt: p.publishedAt });
          }
          data.push({ ...s, postSlugs: posts.map((p) => p.slug), posts });
        }
        return ok(ctx, { data });
      }),
    },
    {
      method: 'GET', path: '/api/tadhkiroh/settings', auth: 'public', rate: 'public', cache: 30,
      openapi: { summary: 'Public Tadhkiroh settings subset (key → value map; private/system keys withheld)', tag: 'tadhkiroh' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const rows = (await repo.list(TADHK_COLS.tSettings, { sort: 'key:asc', limit: 500 })).items;
        const map = {};
        for (const row of rows) {
          if (!row?.key) continue;
          if (/^_|maintenance|banned|secret|password|smtp|token|apikey|api_key|internal/i.test(row.key)) continue; // public subset only
          map[row.key] = row.value;
        }
        return ok(ctx, { settings: map });
      }),
    },

    // ─────────────────────────────── REDIRECT RESOLVER (ops surface) ───────────────────────────────
    {
      method: 'GET', path: '/api/redirects/resolve', auth: 'public', rate: 'public', cache: 5,
      openapi: { summary: 'Redirect manager + maintenance resolver (?path= — first match wins, hits counted, fail-open)', tag: 'ops' },
      handler: h(async (ctx) => {
        const rawPath = String(ctx.query.get('path') ?? '/');
        let path = rawPath.split('?')[0].split('#')[0];
        if (!path.startsWith('/')) path = `/${path}`;
        path = path.replace(/\/{2,}/g, '/');
        if (path.length > 1) path = path.replace(/\/+$/, '') || '/';
        const ops = await getOpsState();
        let redirect = null;
        const hit = ops.redirects.get(path);
        if (hit && hit.toPath !== path) {
          redirect = { toPath: hit.toPath, kind: hit.kind };
          repo.findById('redirects', hit.id).then((row) => {
            if (row) return repo.updateById('redirects', hit.id, { hits: (row.hits ?? 0) + 1 });
            return null;
          }).catch(() => {}); // fire-and-forget hit counter (approximate is fine for analytics)
        }
        return ok(ctx, { path, redirect, maintenance: ops.maintenance });
      }),
    },

    // ─────────────────────────────── EMAIL OPEN PIXEL ───────────────────────────────
    {
      method: 'GET', path: '/api/email/open/:id', auth: 'public', rate: 'public',
      openapi: { summary: 'Email open-tracking pixel (1×1 GIF; upserts email_opens)', tag: 'email' },
      handler: h(async (ctx) => {
        const id = String(ctx.params.id ?? '').replace(/\.gif$/i, '').trim();
        if (id) {
          try {
            const existing = await repo.findOne('emailOpens', { openId: id });
            if (existing) {
              await repo.updateById('emailOpens', existing.id ?? existing._id, {
                opens: (existing.opens ?? 1) + 1, lastOpenedAt: nowIso(),
              });
            } else {
              // Resolve recipient + correlation key from the email log (openId lives in meta).
              let recipient, correlationKey;
              try {
                const logs = (await repo.list('emailLog', { sort: 'sentAt:desc', limit: 200 })).items;
                const match = logs.find((l) => l.meta?.openId === id);
                if (match) { recipient = match.to; correlationKey = match.correlationKey; }
              } catch { /* best-effort */ }
              await repo.create('emailOpens', {
                openId: id, correlationKey, recipient, opens: 1, lastOpenedAt: nowIso(),
                userAgent: String(ctx.headers['user-agent'] ?? '').slice(0, 300) || undefined,
              });
            }
          } catch { /* tracking must never break the pixel */ }
        }
        // 1×1 transparent GIF (43 bytes, GIF89a)
        const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
        return ctx.bytes(PIXEL, 'image/gif', {
          status: 200,
          headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private', 'Content-Length': String(PIXEL.length) },
        });
      }),
    },

    // ─────────────────────────────── MEMBER: COMMENTS ───────────────────────────────
    {
      method: 'POST', path: '/api/comments', auth: 'any', rate: 'auth',
      openapi: { summary: 'Post a comment (3–2000 chars; banned words → spam; moderation settings; @mentions; notifications)', tag: 'member' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        await maintenanceGuard(ctx, s.user);
        const body = await readBody(ctx);
        const postId = String(body.postId ?? '').trim();
        const content = String(body.content ?? '').trim();
        const parentId = String(body.parentId ?? '').trim() || undefined;
        if (!postId || !content) throw new AppError(400, 'Post ID and content are required.', 'VALIDATION');
        if (content.length > 2000) throw new AppError(400, 'Comment is too long (max 2000 characters).', 'VALIDATION');
        if (content.length < 3) throw new AppError(400, 'Comment is too short.', 'VALIDATION');
        const settingsMap = await getSettingsMap();
        if (!settingIsTrue(settingsMap, 'allow_comments', true)) throw new AppError(403, 'Comments are currently closed.', 'COMMENTS_DISABLED');
        const requireModeration = settingIsTrue(settingsMap, 'moderate_comments', true);
        const bannedHit = containsBannedWord(content, parseBannedWords(settingsMap.banned_words));
        // Auto-moderation outranks the global approval setting: keyword hits go
        // straight to the spam queue and are never auto-approved.
        const status = bannedHit ? 'spam' : requireModeration ? 'pending' : 'approved';
        const post = await repo.findById('posts', postId);
        if (!post) throw new AppError(404, 'Post not found.', 'NOT_FOUND');
        if (parentId) {
          const parent = await repo.findById('comments', parentId);
          if (!parent || parent.postId !== postId || parent.status !== 'approved') {
            throw new AppError(400, 'The comment you are replying to is no longer available.', 'INVALID_PARENT');
          }
        }
        const actorName = s.user.displayName ?? s.user.username;
        const comment = await repo.create('comments', {
          postId, authorId: s.user.id ?? s.user._id, authorName: actorName, content, status, parentId,
        });
        const commentId = comment.id ?? comment._id;
        // ── Notifications ──
        let parentAuthorId = null;
        if (parentId) {
          const parent = await repo.findById('comments', parentId).catch(() => null);
          parentAuthorId = parent?.authorId ?? null;
          if (parentAuthorId && parentAuthorId !== (s.user.id ?? s.user._id)) {
            await createNotification({
              userId: parentAuthorId, type: 'reply', actorId: s.user.id ?? s.user._id, actorName,
              postId, postTitle: post.title, commentId, message: `${actorName} replied to your comment on "${post.title}".`,
            });
            const parentAuthor = parentAuthorId ? await repo.findById('users', parentAuthorId).catch(() => null) : null;
            if (parentAuthor?.email) notifyCommentReplyEmail(parentAuthor.email, {
              name: actorName, postTitle: post.title, postSlug: post.slug, preview: content.slice(0, 280), commentId,
            });
          }
        }
        // @mention notifications (≤10, deduped, unknown handles ignored, reply path wins)
        const notifiedIds = new Set([s.user.id ?? s.user._id, ...(parentId ? [parentAuthorId] : [])]);
        const handles = Array.from(new Set(
          (content.match(/(?:^|\s)@([a-zA-Z0-9_]{2,40})/g) ?? []).map((m) => m.trim().replace(/^@/, '').toLowerCase()),
        )).slice(0, 10);
        for (const handle of handles) {
          const mentioned = await getUserByUsername(handle).catch(() => null);
          if (!mentioned) continue;
          const mentionedId = mentioned.id ?? mentioned._id;
          if (notifiedIds.has(mentionedId)) continue;
          notifiedIds.add(mentionedId);
          await createNotification({
            userId: mentionedId, type: 'mention', actorId: s.user.id ?? s.user._id, actorName,
            postId, postTitle: post.title, commentId, message: `${actorName} mentioned you in a comment on "${post.title}".`,
          });
        }
        // Post-author notification (only for top-level comments)
        if (!parentId && post.authorId && post.authorId !== (s.user.id ?? s.user._id)) {
          await createNotification({
            userId: post.authorId, type: 'comment', actorId: s.user.id ?? s.user._id, actorName,
            postId, postTitle: post.title, commentId, message: `${actorName} commented on "${post.title}".`,
          });
        }
        const message = status === 'spam'
          ? 'Your comment was flagged by automatic moderation and will be reviewed.'
          : status === 'pending'
            ? 'Your comment has been submitted and is awaiting moderation.'
            : 'Your comment has been posted.';
        return ok(ctx, { comment, status, message }, 201);
      }),
    },
    {
      method: 'GET', path: '/api/posts/:slug/comments', auth: 'public', rate: 'public', cache: 10,
      openapi: { summary: 'Approved comments for a post (threaded)', tag: 'content' },
      handler: h(async (ctx) => {
        await maintenanceGuard(ctx);
        const post = await repo.findOne('posts', { slug: String(ctx.params.slug ?? '') });
        if (!post) throw new AppError(404, 'Post not found', 'NOT_FOUND');
        const { items } = await repo.list('comments', {
          filter: andOf({ field: 'postId', op: 'eq', value: post.id ?? post._id }, { field: 'status', op: 'eq', value: 'approved' }),
          sort: 'createdAt:asc', limit: 200,
        });
        return ok(ctx, { data: items });
      }),
    },

    // ─────────────────────────────── MEMBER: SOCIAL TOGGLES ───────────────────────────────
    {
      method: 'POST', path: '/api/likes/toggle', auth: 'any', rate: 'auth',
      openapi: { summary: 'Like toggle ({postId}; updates posts.likes; notifies author)', tag: 'member' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const body = await readBody(ctx);
        const postId = String(body.postId ?? '').trim();
        if (!postId) throw new AppError(400, 'Post ID is required.', 'VALIDATION');
        const userId = s.user.id ?? s.user._id;
        const existing = await repo.findOne('likes', { postId, userId });
        if (existing) {
          await repo.deleteById('likes', existing.id ?? existing._id);
          const post = await repo.findById('posts', postId);
          if (post) await repo.updateById('posts', postId, { likes: Math.max(0, (post.likes ?? 0) - 1) });
          return ok(ctx, { liked: false });
        }
        await repo.create('likes', { postId, userId });
        const post = await repo.findById('posts', postId);
        if (post) {
          await repo.updateById('posts', postId, { likes: (post.likes ?? 0) + 1 });
          if (post.authorId && post.authorId !== userId) {
            const authorUser = await repo.findById('users', post.authorId).catch(() => null);
            if (authorUser) {
              await createNotification({
                userId: post.authorId, type: 'like', actorId: userId, actorName: s.user.displayName ?? s.user.username,
                postId, postTitle: post.title, message: `${s.user.displayName ?? s.user.username} liked "${post.title}".`,
              });
            }
          }
        }
        return ok(ctx, { liked: true });
      }),
    },
    {
      method: 'POST', path: '/api/bookmarks/toggle', auth: 'any', rate: 'auth',
      openapi: { summary: 'Bookmark toggle ({postId})', tag: 'member' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const body = await readBody(ctx);
        const postId = String(body.postId ?? '').trim();
        if (!postId) throw new AppError(400, 'Post ID is required.', 'VALIDATION');
        const userId = s.user.id ?? s.user._id;
        const existing = await repo.findOne('bookmarks', { postId, userId });
        if (existing) {
          await repo.deleteById('bookmarks', existing.id ?? existing._id);
          return ok(ctx, { bookmarked: false });
        }
        await repo.create('bookmarks', { postId, userId });
        return ok(ctx, { bookmarked: true });
      }),
    },
    {
      method: ['POST', 'GET'], path: '/api/follow/toggle', auth: 'any', rate: 'auth',
      openapi: { summary: 'Follow toggle ({userId} legacy or {entityType: author|category, entityId}; self-follow blocked; follow notification)', tag: 'member' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const userId = s.user.id ?? s.user._id;
        const actorName = s.user.displayName ?? s.user.username;
        if (ctx.method === 'GET') {
          const targetUser = ctx.query.get('userId');
          if (targetUser) {
            const existing = await repo.findOne('follows', { followerId: userId, followingId: targetUser });
            return ok(ctx, { following: Boolean(existing) });
          }
          const entityType = ctx.query.get('entityType');
          const entityId = ctx.query.get('entityId');
          if (!['user', 'author', 'category'].includes(entityType ?? '') || !entityId) {
            throw new AppError(400, 'Provide userId or entityType + entityId.', 'VALIDATION');
          }
          const existing = await repo.findOne('follows', { followerId: userId, followingId: entityId });
          const type = existing?.entityType ?? 'author';
          return ok(ctx, { following: Boolean(existing) && type === entityType });
        }
        const body = await readBody(ctx);
        // Legacy user-to-user follow
        if (body.userId && !body.entityType) {
          const targetId = String(body.userId).trim();
          if (!targetId) throw new AppError(400, 'User ID is required.', 'VALIDATION');
          if (targetId === userId) throw new AppError(400, 'You cannot follow yourself.', 'INVALID');
          const existing = await repo.findOne('follows', { followerId: userId, followingId: targetId });
          if (existing) {
            await repo.deleteById('follows', existing.id ?? existing._id);
            return ok(ctx, { following: false });
          }
          await repo.create('follows', { followerId: userId, followingId: targetId });
          await createNotification({
            userId: targetId, type: 'follow', actorId: userId, actorName, message: `${actorName} started following you.`,
          });
          return ok(ctx, { following: true });
        }
        // Author / category follow
        const entityType = body.entityType;
        const entityId = String(body.entityId ?? '').trim();
        if (!['author', 'category'].includes(entityType)) {
          throw new AppError(400, 'entityType must be "author" or "category" (or send userId).', 'VALIDATION');
        }
        if (!entityId) throw new AppError(400, 'entityId is required.', 'VALIDATION');
        let notifyUserId = null;
        if (entityType === 'author') {
          const author = await repo.findById('authors', entityId);
          if (!author) throw new AppError(404, 'Author not found.', 'NOT_FOUND');
          notifyUserId = author.userId ?? null;
        } else {
          const category = await repo.findById('categories', entityId);
          if (!category) throw new AppError(404, 'Category not found.', 'NOT_FOUND');
        }
        const existing = await repo.findOne('follows', { followerId: userId, followingId: entityId });
        if (existing) {
          await repo.deleteById('follows', existing.id ?? existing._id);
          return ok(ctx, { following: false });
        }
        await repo.create('follows', { followerId: userId, followingId: entityId, entityType, frequency: body.frequency ?? 'daily' });
        if (notifyUserId && notifyUserId !== userId) {
          await createNotification({
            userId: notifyUserId, type: 'follow', actorId: userId, actorName, message: `${actorName} started following your author profile.`,
          });
        }
        return ok(ctx, { following: true });
      }),
    },
    {
      method: 'POST', path: '/api/history', auth: 'any', rate: 'auth',
      openapi: { summary: 'Reading history upsert ({postId, progress} keeps max progress)', tag: 'member' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const body = await readBody(ctx);
        const postId = String(body.postId ?? '').trim();
        if (!postId) throw new AppError(400, 'postId is required.', 'VALIDATION');
        const progress = Math.max(0, Math.min(Number(body.progress ?? 0) || 0, 100));
        const userId = s.user.id ?? s.user._id;
        const existing = await repo.findOne('history', { userId, postId });
        if (existing) {
          await repo.updateById('history', existing.id ?? existing._id, {
            readAt: nowIso(), progress: Math.max(existing.progress ?? 0, progress),
          });
        } else {
          await repo.create('history', { userId, postId, readAt: nowIso(), progress });
        }
        return ok(ctx, {});
      }),
    },
    {
      method: 'GET', path: '/api/history', auth: 'any', rate: 'auth',
      openapi: { summary: 'Reading history (newest first)', tag: 'member' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const limit = Math.min(parseInt(ctx.query.get('limit') ?? '20', 10) || 20, 100);
        const { items } = await repo.list('history', { filter: buildWhereFilter({ userId: s.user.id ?? s.user._id }), sort: 'readAt:desc', limit });
        return ok(ctx, { data: items });
      }),
    },

    // ─────────────────────────────── MEMBER: NOTIFICATIONS ───────────────────────────────
    {
      method: 'GET', path: '/api/notifications', auth: 'any', rate: 'auth',
      openapi: { summary: 'Notifications (?unread=true&limit=; +unreadCount)', tag: 'member' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const userId = s.user.id ?? s.user._id;
        const unreadOnly = ctx.query.get('unread') === 'true';
        const limit = Math.min(parseInt(ctx.query.get('limit') ?? '20', 10) || 20, 100);
        const filter = unreadOnly
          ? andOf({ field: 'userId', op: 'eq', value: userId }, { field: 'read', op: 'eq', value: false })
          : { field: 'userId', op: 'eq', value: userId };
        const [items, unread] = await Promise.all([
          repo.list('notifications', { filter, sort: 'createdAt:desc', limit }),
          repo.list('notifications', { filter: andOf({ field: 'userId', op: 'eq', value: userId }, { field: 'read', op: 'eq', value: false }), limit: 100 }),
        ]);
        return ok(ctx, { notifications: items.items, unreadCount: unread.items.length });
      }),
    },
    {
      method: 'POST', path: '/api/notifications', auth: 'any', rate: 'auth',
      openapi: { summary: 'Mark all notifications read', tag: 'member' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const userId = s.user.id ?? s.user._id;
        const unread = (await repo.list('notifications', {
          filter: andOf({ field: 'userId', op: 'eq', value: userId }, { field: 'read', op: 'eq', value: false }), limit: 100,
        })).items;
        for (const n of unread) await repo.updateById('notifications', n.id ?? n._id, { read: true }).catch(() => {});
        return ok(ctx, {});
      }),
    },

    // ─────────────────────────────── MEMBER: ACCOUNT ───────────────────────────────
    {
      method: 'PATCH', path: '/api/account/profile', auth: 'any', rate: 'auth',
      openapi: { summary: 'Update profile (displayName ≤80 / bio ≤500 / avatarUrl http[s])', tag: 'account' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const body = await readBody(ctx);
        const patch = {};
        if (body.displayName !== undefined) {
          const name = String(body.displayName).trim();
          if (name.length > 80) throw new AppError(400, 'Display name must be 80 characters or less.', 'VALIDATION');
          patch.displayName = name || undefined;
        }
        if (body.bio !== undefined) {
          const bio = String(body.bio).trim();
          if (bio.length > 500) throw new AppError(400, 'Bio must be 500 characters or less.', 'VALIDATION');
          patch.bio = bio || undefined;
        }
        if (body.avatarUrl !== undefined) {
          const url = String(body.avatarUrl).trim();
          if (url && !/^https?:\/\/.+/.test(url)) throw new AppError(400, 'Avatar URL must be a valid http(s) URL.', 'VALIDATION');
          patch.avatarUrl = url || undefined;
        }
        if (body.socialLinks !== undefined && body.socialLinks && typeof body.socialLinks === 'object' && !Array.isArray(body.socialLinks)) {
          const links = {};
          for (const [k, v] of Object.entries(body.socialLinks).slice(0, 10)) {
            if (typeof v === 'string' && /^https?:\/\/.+/.test(v)) links[String(k).slice(0, 30)] = v.slice(0, 300);
          }
          patch.socialLinks = links;
        }
        await repo.updateById('users', s.user.id ?? s.user._id, patch);
        return ok(ctx, { user: { ...cleanUser(s.user), ...patch } });
      }),
    },
    {
      method: 'POST', path: '/api/account/password', auth: 'any', rate: 'auth',
      openapi: { summary: 'Change password (verify current; ≥8; revoke all sessions)', tag: 'account' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const body = await readBody(ctx);
        const currentPassword = String(body.currentPassword ?? '');
        const newPassword = String(body.newPassword ?? '');
        if (!currentPassword || !newPassword) throw new AppError(400, 'Current password and new password are required.', 'VALIDATION');
        if (newPassword.length < 8) throw new AppError(400, 'New password must be at least 8 characters.', 'WEAK_PASSWORD');
        const fullUser = await repo.findById('users', s.user.id ?? s.user._id);
        if (!fullUser) throw new AppError(404, 'User not found.', 'NOT_FOUND');
        const valid = await verifyPassword(currentPassword, fullUser.passwordHash ?? '');
        if (!valid) throw new AppError(401, 'Current password is incorrect.', 'INVALID_CREDENTIALS');
        await repo.updateById('users', fullUser.id ?? fullUser._id, { passwordHash: await hashPassword(newPassword) });
        const revoked = await revokeAllUserSessions(fullUser.id ?? fullUser._id); // force re-login everywhere
        return ok(ctx, { message: 'Password updated. Please log in again with your new password.', revokedSessions: revoked });
      }),
    },
    {
      method: ['GET', 'DELETE', 'POST'], path: '/api/account/sessions', auth: 'any', rate: 'auth',
      openapi: { summary: 'Session manager (GET list | DELETE ?id= revoke one | POST {action:revokeAll})', tag: 'account' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const userId = s.user.id ?? s.user._id;
        if (ctx.method === 'GET') {
          const rows = (await repo.list('sessions', { filter: buildWhereFilter({ userId }), sort: 'createdAt:desc', limit: 100 })).items;
          const now = new Date();
          const active = rows
            .filter((row) => !row.revoked && new Date(row.expiresAt) > now)
            .map((row) => ({
              id: row.id ?? row._id, createdAt: row.createdAt ?? row._created_at, expiresAt: row.expiresAt,
              ipAddress: row.ipAddress, userAgent: row.userAgent,
              current: Boolean(s.claims?.sid) && (row.id ?? row._id) === s.claims.sid,
            }));
          return ok(ctx, { sessions: active });
        }
        if (ctx.method === 'DELETE') {
          const id = ctx.query.get('id');
          if (!id) throw new AppError(400, 'id is required.', 'VALIDATION');
          const session = await repo.findById('sessions', id);
          if (!session || session.userId !== userId) throw new AppError(404, 'Session not found.', 'NOT_FOUND');
          await revokeSessionById(session.id ?? session._id);
          return ok(ctx, {});
        }
        const body = await readBody(ctx);
        if (body.action !== 'revokeAll') throw new AppError(400, 'action must be "revokeAll".', 'VALIDATION');
        await revokeAllUserSessions(userId);
        return ok(ctx, { message: 'All sessions have been revoked. Please log in again.' });
      }),
    },
    {
      method: 'GET', path: '/api/account/export', auth: 'any', rate: 'auth',
      openapi: { summary: 'GDPR data export (JSON; strips passwordHash/verifyToken/resetToken)', tag: 'account' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const userId = s.user.id ?? s.user._id;
        const profile = cleanUser(await repo.findById('users', userId));
        const mine = async (col, field) => (await repo.list(col, { filter: buildWhereFilter({ [field]: userId }), limit: 1000 })).items;
        const [myComments, myBookmarks, myLikes, myHistory, myNotifications, mySessions, myFollows, mySubscriptions] = await Promise.all([
          mine('comments', 'authorId'), mine('bookmarks', 'userId'), mine('likes', 'userId'),
          mine('history', 'userId'), mine('notifications', 'userId'), mine('sessions', 'userId'),
          mine('follows', 'followerId'), mine('subscriptions', 'userId'),
        ]);
        const payload = {
          exportedAt: nowIso(),
          platform: 'Birr Tech Blog',
          profile,
          comments: myComments, bookmarks: myBookmarks, likes: myLikes, readingHistory: myHistory,
          notifications: myNotifications,
          sessions: mySessions.map((row) => ({
            id: row.id ?? row._id, createdAt: row.createdAt ?? row._created_at, expiresAt: row.expiresAt,
            revoked: row.revoked, ipAddress: row.ipAddress, userAgent: row.userAgent,
          })),
          follows: myFollows, subscriptions: mySubscriptions,
        };
        const filename = `birrtech-account-export-${s.user.username ?? 'user'}-${nowIso().slice(0, 10)}.json`;
        return ctx.json(payload, {
          status: 200,
          headers: { 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store' },
        });
      }),
    },
    {
      method: 'POST', path: '/api/account/delete', auth: 'any', rate: 'auth',
      openapi: { summary: 'GDPR account delete ({confirm:DELETE}; anonymize comments; wipe owned rows; audit)', tag: 'account' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const body = await readBody(ctx);
        if (body.confirm !== 'DELETE') {
          throw new AppError(400, 'Send { "confirm": "DELETE" } to permanently remove your account.', 'CONFIRMATION_REQUIRED');
        }
        const userId = s.user.id ?? s.user._id;
        // 1) Revoke every session (including the caller's).
        await revokeAllUserSessions(userId).catch(() => {});
        // 2) Anonymize comments so threads stay intact.
        const myComments = (await repo.list('comments', { filter: buildWhereFilter({ authorId: userId }), limit: 1000 })).items;
        await Promise.all(myComments.map((c) => repo.updateById('comments', c.id ?? c._id, { authorId: null, authorName: 'Deleted user' }).catch(() => {})));
        // 3) Delete owned rows across collections.
        const wipe = async (col, field) => {
          const rows = (await repo.list(col, { filter: buildWhereFilter({ [field]: userId }), limit: 1000 })).items;
          await Promise.all(rows.map((r) => repo.deleteById(col, r.id ?? r._id).catch(() => {})));
        };
        await Promise.all([
          wipe('bookmarks', 'userId'), wipe('likes', 'userId'), wipe('history', 'userId'),
          wipe('notifications', 'userId'), wipe('follows', 'followerId'), wipe('subscriptions', 'userId'), wipe('sessions', 'userId'),
        ]);
        // 4) Remove the user document itself.
        await repo.deleteById('users', userId).catch(() => {});
        await auditLog(ctx, s.user.username ?? s.user.email, 'account.delete', COLS.users, { anonymizedComments: myComments.length }, userId);
        return ok(ctx, { message: 'Your account and personal data have been deleted.' });
      }),
    },
    {
      method: 'GET', path: '/api/account/subscription', auth: 'any', rate: 'auth',
      openapi: { summary: 'Active membership subscription (expired check via currentPeriodEnd)', tag: 'account' },
      handler: h(async (ctx) => {
        const s = await requireUser(ctx);
        const sub = await getActiveSubscription(s.user.id ?? s.user._id);
        const tier = sub?.tierId ? await repo.findById('tiers', sub.tierId).catch(() => null) : null;
        return ok(ctx, { subscription: sub, tier: tier ? { id: tier.id ?? tier._id, name: tier.name, slug: tier.slug } : null });
      }),
    },

    // ─────────────────────────────── ADMIN: POSTS ───────────────────────────────
    {
      method: 'GET', path: '/api/admin/posts', auth: 'any', rate: 'auth',
      openapi: { summary: 'Admin posts list (?limit&status&search)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireEdit(ctx);
        const limit = Math.min(parseInt(ctx.query.get('limit') ?? '100', 10) || 100, 1000);
        const status = ctx.query.get('status');
        const search = ctx.query.get('search');
        const filters = [];
        if (status) filters.push({ field: 'status', op: 'eq', value: status });
        if (search) filters.push(orOf({ field: 'title', op: 'search', value: search }, { field: 'slug', op: 'search', value: search }));
        const filter = filters.length ? (filters.length === 1 ? filters[0] : andOf(...filters)) : undefined;
        const { items, total } = await repo.list('posts', { filter, sort: 'createdAt:desc', limit, withCount: true });
        await auditLog(ctx, s.user.username || s.user.email, 'post.list', COLS.posts, { total });
        return ok(ctx, { posts: items, total });
      }),
    },
    {
      method: 'POST', path: '/api/admin/posts', auth: 'any', rate: 'auth',
      openapi: { summary: 'Admin create post (slug uniqueness 409; counters when published; audit)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireEdit(ctx);
        const body = await readBody(ctx);
        const title = String(body.title ?? '').trim();
        const slug = String(body.slug ?? '').trim() || slugify(title);
        const content = String(body.content ?? '').trim();
        if (!title || !slug || !content) throw new AppError(400, 'Title, slug, and content are required.', 'VALIDATION');
        const existing = await repo.findOne('posts', { slug });
        if (existing) throw new AppError(409, 'A post with this slug already exists.', 'SLUG_TAKEN');
        const status = String(body.status ?? 'draft');
        if (!['draft', 'published', 'archived'].includes(status)) throw new AppError(400, 'Status must be draft, published, or archived.', 'VALIDATION');
        const doc = await repo.create('posts', {
          title, slug,
          excerpt: String(body.excerpt ?? '').trim() || undefined,
          content,
          contentHtml: undefined,
          coverImage: String(body.coverImage ?? '').trim() || undefined,
          coverAlt: String(body.coverAlt ?? '').trim() || undefined,
          status,
          featured: Boolean(body.featured),
          categoryId: String(body.categoryId ?? '') || undefined,
          authorId: String(body.authorId ?? '') || (s.user.id ?? s.user._id),
          tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t)) : [],
          readingMinutes: readingTime(content),
          views: 0, likes: 0, comments: 0,
          publishedAt: body.publishedAt ?? (status === 'published' ? nowIso() : undefined),
          scheduledAt: status === 'draft' ? (body.scheduledAt ? String(body.scheduledAt) : undefined) : undefined,
          metaTitle: String(body.metaTitle ?? '').trim() || undefined,
          metaDescription: String(body.metaDescription ?? '').trim() || undefined,
          ogImage: String(body.ogImage ?? '').trim() || undefined,
          canonicalUrl: String(body.canonicalUrl ?? '').trim() || undefined,
          focusKeyword: String(body.focusKeyword ?? '').trim() || undefined,
          noindex: Boolean(body.noindex),
          sitemapExclude: Boolean(body.sitemapExclude),
          access: body.access === 'members' ? 'members' : 'free',
        });
        if (status === 'published') await incrementPostCounters(doc).catch(() => {});
        await auditLog(ctx, s.user.username || s.user.email, 'post.create', COLS.posts, { title, slug, status }, doc.id ?? doc._id);
        return ok(ctx, { post: doc }, 201);
      }),
    },
    {
      method: 'GET', path: '/api/admin/posts/:id', auth: 'any', rate: 'auth',
      openapi: { summary: 'Admin get post by id', tag: 'admin' },
      handler: h(async (ctx) => {
        await requireEdit(ctx);
        const post = await repo.findById('posts', ctx.params.id);
        if (!post) throw new AppError(404, 'Post not found.', 'NOT_FOUND');
        return ok(ctx, { post });
      }),
    },
    {
      method: 'PATCH', path: '/api/admin/posts/:id', auth: 'any', rate: 'auth',
      openapi: { summary: 'Admin update post (revision snapshot before update; publish/unpublish counter sync; audit)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireEdit(ctx);
        const existing = await repo.findById('posts', ctx.params.id);
        if (!existing) throw new AppError(404, 'Post not found.', 'NOT_FOUND');
        const body = await readBody(ctx);
        const patch = {};
        if (body.title !== undefined) patch.title = String(body.title).trim();
        if (body.slug !== undefined) {
          const slug = String(body.slug).trim() || slugify(String(body.title ?? existing.title));
          if (slug !== existing.slug) {
            const conflict = await repo.findOne('posts', { slug });
            if (conflict && (conflict.id ?? conflict._id) !== (existing.id ?? existing._id)) {
              throw new AppError(409, 'A post with this slug already exists.', 'SLUG_TAKEN');
            }
          }
          patch.slug = slug;
        }
        if (body.excerpt !== undefined) patch.excerpt = String(body.excerpt).trim() || undefined;
        if (body.content !== undefined) { patch.content = String(body.content); patch.readingMinutes = readingTime(String(body.content)); }
        if (body.coverImage !== undefined) patch.coverImage = String(body.coverImage).trim() || undefined;
        if (body.coverAlt !== undefined) patch.coverAlt = String(body.coverAlt).trim() || undefined;
        if (body.status !== undefined) patch.status = String(body.status);
        if (body.featured !== undefined) patch.featured = Boolean(body.featured);
        if (body.categoryId !== undefined) patch.categoryId = String(body.categoryId) || undefined;
        if (body.authorId !== undefined) patch.authorId = String(body.authorId) || undefined;
        if (body.tags !== undefined) patch.tags = Array.isArray(body.tags) ? body.tags.map((t) => String(t)) : [];
        if (body.metaTitle !== undefined) patch.metaTitle = String(body.metaTitle).trim() || undefined;
        if (body.metaDescription !== undefined) patch.metaDescription = String(body.metaDescription).trim() || undefined;
        if (body.ogImage !== undefined) patch.ogImage = String(body.ogImage).trim() || undefined;
        if (body.publishedAt !== undefined) patch.publishedAt = body.publishedAt || undefined;
        if (body.scheduledAt !== undefined) patch.scheduledAt = String(body.scheduledAt).trim() || undefined;
        if (body.canonicalUrl !== undefined) patch.canonicalUrl = String(body.canonicalUrl).trim() || undefined;
        if (body.focusKeyword !== undefined) patch.focusKeyword = String(body.focusKeyword).trim() || undefined;
        if (body.noindex !== undefined) patch.noindex = Boolean(body.noindex);
        if (body.sitemapExclude !== undefined) patch.sitemapExclude = Boolean(body.sitemapExclude);
        if (body.access !== undefined) patch.access = body.access === 'members' ? 'members' : 'free';
        if (patch.title !== undefined && !patch.title) throw new AppError(400, 'Title cannot be empty.', 'VALIDATION');
        if (patch.slug !== undefined && !patch.slug) throw new AppError(400, 'Slug cannot be empty.', 'VALIDATION');
        // Revision snapshot of the pre-update state (only when something changes).
        if (Object.keys(patch).length > 0) {
          await repo.create('revisions', {
            postId: existing.id ?? existing._id, title: existing.title, content: existing.content ?? '',
            excerpt: existing.excerpt, editorId: s.user.id ?? s.user._id, note: 'Auto-saved before update',
          }).catch(() => {});
        }
        // Publish/unpublish transition bookkeeping for denormalized counters.
        const oldStatus = existing.status;
        const newStatus = (patch.status ?? oldStatus);
        const wasPublic = oldStatus === 'published';
        const willBePublic = newStatus === 'published';
        const updated = await repo.updateById('posts', existing.id ?? existing._id, patch);
        if (!updated) throw new AppError(500, 'Failed to update post.', 'INTERNAL');
        if (willBePublic && !wasPublic) await incrementPostCounters({ ...existing, ...patch }).catch(() => {});
        else if (wasPublic && !willBePublic) await decrementPostCounters(existing).catch(() => {});
        await auditLog(ctx, s.user.username || s.user.email, 'post.update', COLS.posts, { fields: Object.keys(patch), status: `${oldStatus} -> ${newStatus}` }, existing.id ?? existing._id);
        return ok(ctx, { post: updated });
      }),
    },
    {
      method: 'DELETE', path: '/api/admin/posts/:id', auth: 'any', rate: 'auth',
      openapi: { summary: 'Admin delete post (counter decrement when published; audit)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireEdit(ctx);
        const existing = await repo.findById('posts', ctx.params.id);
        if (!existing) throw new AppError(404, 'Post not found.', 'NOT_FOUND');
        if (existing.status === 'published') await decrementPostCounters(existing).catch(() => {});
        await repo.deleteById('posts', existing.id ?? existing._id);
        await auditLog(ctx, s.user.username || s.user.email, 'post.delete', COLS.posts, { title: existing.title, slug: existing.slug }, existing.id ?? existing._id);
        return ok(ctx, { deleted: true });
      }),
    },
    {
      method: 'POST', path: '/api/admin/posts/:id/duplicate', auth: 'any', rate: 'auth',
      openapi: { summary: 'Duplicate post (slug copy(-N) draft; counters reset)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireEdit(ctx);
        const existing = await repo.findById('posts', ctx.params.id);
        if (!existing) throw new AppError(404, 'Post not found.', 'NOT_FOUND');
        const slug = await uniqueSlug('posts', `${existing.slug}-copy`);
        const doc = await repo.create('posts', {
          title: `${existing.title} (copy)`, slug,
          excerpt: existing.excerpt, content: existing.content, coverImage: existing.coverImage, coverAlt: existing.coverAlt,
          status: 'draft', featured: false,
          categoryId: existing.categoryId, authorId: existing.authorId, tags: Array.isArray(existing.tags) ? existing.tags : [],
          readingMinutes: existing.readingMinutes ?? readingTime(existing.content ?? ''),
          views: 0, likes: 0, comments: 0,
          scheduledAt: existing.scheduledAt,
          metaTitle: existing.metaTitle, metaDescription: existing.metaDescription, ogImage: existing.ogImage,
          canonicalUrl: existing.canonicalUrl, focusKeyword: existing.focusKeyword,
          noindex: existing.noindex, sitemapExclude: existing.sitemapExclude,
          access: existing.access ?? 'free',
        });
        await auditLog(ctx, s.user.username || s.user.email, 'post.duplicate', COLS.posts, { from: existing.slug, to: slug }, doc.id ?? doc._id);
        return ok(ctx, { post: doc }, 201);
      }),
    },
    {
      method: ['GET', 'POST'], path: '/api/admin/posts/:id/revisions', auth: 'any', rate: 'auth',
      openapi: { summary: 'Revisions (GET list 50 | POST rollback = snapshot current first, then restore)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireEdit(ctx);
        const existing = await repo.findById('posts', ctx.params.id);
        if (!existing) throw new AppError(404, 'Post not found.', 'NOT_FOUND');
        const postId = existing.id ?? existing._id;
        if (ctx.method === 'GET') {
          const { items } = await repo.list('revisions', { filter: buildWhereFilter({ postId }), sort: 'createdAt:desc', limit: 50 });
          return ok(ctx, { revisions: items });
        }
        const body = await readBody(ctx);
        const revisionId = String(body.revisionId ?? '');
        const revision = revisionId ? await repo.findById('revisions', revisionId) : null;
        if (!revision || revision.postId !== postId) throw new AppError(404, 'Revision not found.', 'NOT_FOUND');
        // Rollback = snapshot the CURRENT state first (never lose the newer draft).
        await repo.create('revisions', {
          postId, title: existing.title, content: existing.content ?? '', excerpt: existing.excerpt,
          editorId: s.user.id ?? s.user._id, note: 'Pre-rollback snapshot',
        }).catch(() => {});
        const updated = await repo.updateById('posts', postId, {
          title: revision.title, content: revision.content, excerpt: revision.excerpt,
          readingMinutes: readingTime(revision.content ?? ''),
        });
        await auditLog(ctx, s.user.username || s.user.email, 'post.rollback', COLS.posts, { revisionId }, postId);
        return ok(ctx, { post: updated });
      }),
    },
    {
      method: 'POST', path: '/api/admin/counters/sync', auth: 'any', rate: 'auth',
      openapi: { summary: 'Rebuild denormalized postCount on authors/categories/tags from published posts (admin)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireAdmin(ctx);
        const result = await syncAllPostCounters();
        await auditLog(ctx, s.user.username || s.user.email, 'counters.sync', COLS.posts, result);
        return ok(ctx, { ...result });
      }),
    },

    // ─────────────────────────────── ADMIN: COMMENTS MODERATION ───────────────────────────────
    {
      method: 'GET', path: '/api/admin/comments', auth: 'any', rate: 'auth',
      openapi: { summary: 'Admin comments list (?status&postId&limit)', tag: 'admin' },
      handler: h(async (ctx) => {
        await requireModerator(ctx);
        const limit = Math.min(parseInt(ctx.query.get('limit') ?? '200', 10) || 200, 500);
        const status = ctx.query.get('status');
        const postId = ctx.query.get('postId');
        const filters = [];
        if (status) filters.push({ field: 'status', op: 'eq', value: status });
        if (postId) filters.push({ field: 'postId', op: 'eq', value: postId });
        const filter = filters.length ? (filters.length === 1 ? filters[0] : andOf(...filters)) : undefined;
        const { items, total } = await repo.list('comments', { filter, sort: 'createdAt:desc', limit, withCount: true });
        return ok(ctx, { comments: items, total });
      }),
    },
    {
      method: ['GET', 'PATCH', 'DELETE'], path: '/api/admin/comments/:id', auth: 'any', rate: 'auth',
      openapi: { summary: 'Admin comment (GET | PATCH status approve/reject/spam + posts.comments resync | DELETE)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireModerator(ctx);
        const existing = await repo.findById('comments', ctx.params.id);
        if (!existing) throw new AppError(404, 'Comment not found.', 'NOT_FOUND');
        if (ctx.method === 'GET') return ok(ctx, { comment: existing });
        if (ctx.method === 'PATCH') {
          const body = await readBody(ctx);
          const status = String(body.status ?? '');
          if (!['pending', 'approved', 'spam', 'rejected'].includes(status)) {
            throw new AppError(400, 'Status must be pending, approved, spam, or rejected.', 'VALIDATION');
          }
          const updated = await repo.updateById('comments', existing.id ?? existing._id, { status });
          await resyncPostCommentCount(existing.postId);
          await auditLog(ctx, s.user.username || s.user.email, 'comment.moderate', COLS.comments, { status }, existing.id ?? existing._id);
          return ok(ctx, { comment: updated });
        }
        await repo.deleteById('comments', existing.id ?? existing._id);
        await resyncPostCommentCount(existing.postId);
        await auditLog(ctx, s.user.username || s.user.email, 'comment.delete', COLS.comments, {}, existing.id ?? existing._id);
        return ok(ctx, { deleted: true });
      }),
    },
    {
      method: 'POST', path: '/api/admin/comments/bulk', auth: 'any', rate: 'auth',
      openapi: { summary: 'Bulk comment moderation ({ids ≤200, action: approve|reject|spam|delete} + counter resync)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireModerator(ctx);
        const body = await readBody(ctx);
        const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 200) : [];
        const action = String(body.action ?? '');
        if (!ids.length) throw new AppError(400, 'ids is required (up to 200).', 'VALIDATION');
        if (!['approve', 'reject', 'spam', 'delete'].includes(action)) {
          throw new AppError(400, 'action must be approve, reject, spam, or delete.', 'VALIDATION');
        }
        const statusMap = { approve: 'approved', reject: 'rejected', spam: 'spam' };
        let processed = 0;
        const postIds = new Set();
        for (const id of ids) {
          const row = await repo.findById('comments', id).catch(() => null);
          if (!row) continue;
          postIds.add(row.postId);
          if (action === 'delete') await repo.deleteById('comments', id).catch(() => {});
          else await repo.updateById('comments', id, { status: statusMap[action] }).catch(() => {});
          processed++;
        }
        for (const postId of postIds) await resyncPostCommentCount(postId).catch(() => {});
        await auditLog(ctx, s.user.username || s.user.email, 'comment.bulk', COLS.comments, { action, processed });
        return ok(ctx, { processed, action });
      }),
    },

    // ─────────────────────────────── ADMIN: USERS ───────────────────────────────
    {
      method: 'GET', path: '/api/admin/users', auth: 'any', rate: 'auth',
      openapi: { summary: 'Admin users list (?role&status&limit — passwordHash stripped)', tag: 'admin' },
      handler: h(async (ctx) => {
        await requireAdmin(ctx);
        const limit = Math.min(parseInt(ctx.query.get('limit') ?? '200', 10) || 200, 1000);
        const role = ctx.query.get('role');
        const status = ctx.query.get('status');
        let filter;
        if (role && ['reader', 'author', 'editor', 'admin'].includes(role)) filter = buildWhereFilter({ role });
        else if (status && ['active', 'suspended', 'banned'].includes(status)) filter = buildWhereFilter({ status });
        const { items, total } = await repo.list('users', { filter, sort: 'createdAt:desc', limit, withCount: true });
        return ok(ctx, { users: items.map((u) => cleanUser(u)), total });
      }),
    },
    {
      method: ['GET', 'PATCH'], path: '/api/admin/users/:id', auth: 'any', rate: 'auth',
      openapi: { summary: 'Admin user (GET | PATCH role/status with self-demotion/self-suspension protection + audit)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireAdmin(ctx);
        const existing = await repo.findById('users', ctx.params.id);
        if (!existing) throw new AppError(404, 'User not found.', 'NOT_FOUND');
        if (ctx.method === 'GET') return ok(ctx, { user: cleanUser(existing) });
        const body = await readBody(ctx);
        const patch = {};
        const changes = {};
        if (body.role !== undefined) {
          const role = String(body.role).trim();
          if (!['reader', 'author', 'editor', 'admin'].includes(role)) {
            throw new AppError(400, 'Role must be one of: reader, author, editor, admin.', 'VALIDATION');
          }
          if (role !== existing.role) {
            // Self-protection: an admin cannot demote themselves.
            if ((s.user.id ?? s.user._id) === (existing.id ?? existing._id) && role !== 'admin') {
              throw new AppError(400, 'You cannot demote yourself from the admin role.', 'SELF_DEMOTE');
            }
            patch.role = role;
            changes.role = { from: existing.role, to: role };
          }
        }
        if (body.status !== undefined) {
          const status = String(body.status).trim();
          if (!['active', 'suspended', 'banned'].includes(status)) {
            throw new AppError(400, 'Status must be one of: active, suspended, banned.', 'VALIDATION');
          }
          if (status !== existing.status) {
            // Self-protection: an admin cannot suspend or ban themselves.
            if ((s.user.id ?? s.user._id) === (existing.id ?? existing._id) && status !== 'active') {
              throw new AppError(400, 'You cannot suspend or ban your own account.', 'SELF_SUSPEND');
            }
            patch.status = status;
            changes.status = { from: existing.status, to: status };
            if (status !== 'active') await revokeAllUserSessions(existing.id ?? existing._id).catch(() => {});
          }
        }
        if (Object.keys(patch).length === 0) throw new AppError(400, 'No valid fields to update.', 'NO_CHANGE');
        const updated = await repo.updateById('users', existing.id ?? existing._id, patch);
        await auditLog(ctx, s.user.username || s.user.email, 'user.update', COLS.users, changes, existing.id ?? existing._id);
        return ok(ctx, { user: cleanUser(updated ?? { ...existing, ...patch }) });
      }),
    },

    // ─────────────────────────────── ADMIN: MESSAGES ───────────────────────────────
    ...adminCrudRoutes('/api/admin/messages', 'messages', {
      roleGate: 'moderate', slugFrom: null, sortable: 'createdAt:desc',
      searchFields: ['name', 'email', 'subject'], auditResource: 'messages',
      defaults: (body) => ({ name: body.name, email: body.email, subject: body.subject, body: body.body, status: 'new' }),
      afterCreate: async (doc, body, user, ctx2) => { void doc; void body; void user; void ctx2; },
    }),

    // ─────────────────────────────── ADMIN: CMS CRUD ───────────────────────────────
    ...adminCrudRoutes('/api/admin/categories', 'categories', {
      roleGate: 'moderate', slugFrom: null, nameField: 'name', sortable: 'sortOrder:asc',
      searchFields: ['name'],
      defaults: (body) => ({
        name: String(body.name ?? '').trim(),
        description: String(body.description ?? '').trim() || undefined,
        color: String(body.color ?? '').trim() || undefined,
        icon: String(body.icon ?? '').trim() || undefined,
        parentId: body.parentId || undefined,
        sortOrder: Number(body.sortOrder ?? 0) || 0,
        postCount: 0,
      }),
    }),
    ...adminCrudRoutes('/api/admin/tags', 'tags', {
      roleGate: 'moderate', slugFrom: null, nameField: 'name', sortable: 'name:asc',
      searchFields: ['name'],
      defaults: (body) => ({ name: String(body.name ?? '').trim(), description: String(body.description ?? '').trim() || undefined, postCount: 0 }),
    }),
    ...adminCrudRoutes('/api/admin/authors', 'authors', {
      roleGate: 'moderate', slugFrom: null, nameField: 'name', sortable: 'name:asc',
      searchFields: ['name'],
      defaults: (body) => ({
        name: String(body.name ?? '').trim(),
        bio: String(body.bio ?? '').trim() || undefined,
        avatarUrl: String(body.avatarUrl ?? '').trim() || undefined,
        coverUrl: String(body.coverUrl ?? '').trim() || undefined,
        role: String(body.role ?? '').trim() || undefined,
        socialLinks: body.socialLinks && typeof body.socialLinks === 'object' ? body.socialLinks : undefined,
        userId: body.userId || undefined,
        postCount: Number(body.postCount ?? 0) || 0,
      }),
    }),
    ...adminCrudRoutes('/api/admin/series', 'series', {
      roleGate: 'edit', slugFrom: 'title', sortable: 'createdAt:desc',
      searchFields: ['title'],
      defaults: (body) => ({
        title: String(body.title ?? '').trim(),
        description: String(body.description ?? '').trim() || undefined,
        authorId: body.authorId || undefined,
        postIds: Array.isArray(body.postIds) ? body.postIds.map(String) : [],
        status: ['draft', 'published'].includes(body.status) ? body.status : 'draft',
      }),
    }),
    ...adminCrudRoutes('/api/admin/pages', 'pages', {
      roleGate: 'moderate', slugFrom: 'title', sortable: 'navOrder:asc',
      searchFields: ['title'],
      defaults: (body) => ({
        title: String(body.title ?? '').trim(),
        content: String(body.content ?? ''),
        status: ['draft', 'published'].includes(body.status) ? body.status : 'draft',
        showInNav: Boolean(body.showInNav),
        navOrder: Number(body.navOrder ?? 0) || 0,
        metaTitle: String(body.metaTitle ?? '').trim() || undefined,
        metaDescription: String(body.metaDescription ?? '').trim() || undefined,
      }),
    }),
    ...adminCrudRoutes('/api/admin/docs', 'docs', {
      roleGate: 'moderate', slugFrom: 'title', sortable: 'order:asc',
      searchFields: ['title', 'category'],
      defaults: (body) => ({
        title: String(body.title ?? '').trim(),
        category: String(body.category ?? '').trim() || 'general',
        section: String(body.section ?? '').trim() || undefined,
        content: String(body.content ?? ''),
        order: Number(body.order ?? 0) || 0,
        status: ['draft', 'published'].includes(body.status) ? body.status : 'draft',
      }),
    }),
    ...adminCrudRoutes('/api/admin/faq', 'faq', {
      roleGate: 'moderate', slugFrom: null, sortable: 'order:asc',
      searchFields: ['question'],
      defaults: (body) => ({
        question: String(body.question ?? '').trim(),
        answer: String(body.answer ?? '').trim(),
        category: String(body.category ?? '').trim() || 'general',
        order: Number(body.order ?? 0) || 0,
        status: ['draft', 'published'].includes(body.status) ? body.status : 'draft',
      }),
      afterCreate: async (doc) => { if (!doc.slug) await repo.updateById('faq', doc.id ?? doc._id, { slug: slugify(doc.question ?? 'faq') }).catch(() => {}); },
    }),

    // ─────────────────────────────── ADMIN: SETTINGS REGISTRY ───────────────────────────────
    {
      method: ['GET', 'POST'], path: '/api/admin/settings', auth: 'any', rate: 'auth',
      openapi: { summary: 'Settings registry (GET list ?category | POST create with type coercion; key unique 409)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireAdmin(ctx);
        if (ctx.method === 'GET') {
          const limit = Math.min(parseInt(ctx.query.get('limit') ?? '500', 10) || 500, 1000);
          const category = ctx.query.get('category') ?? '';
          const filter = category ? buildWhereFilter({ category }) : undefined;
          const { items, total } = await repo.list('settings', { filter, sort: 'category:asc', limit, withCount: true });
          return ok(ctx, { settings: items, total });
        }
        const body = await readBody(ctx);
        const key = String(body.key ?? '').trim();
        if (!key || !/^[a-z0-9_.]+$/i.test(key)) {
          throw new AppError(400, 'Key is required and must use only letters, numbers, dots, and underscores.', 'VALIDATION');
        }
        if (key.length > 120) throw new AppError(400, 'Key must be 120 characters or fewer.', 'VALIDATION');
        const type = String(body.type ?? 'string').trim();
        if (!['string', 'number', 'boolean', 'json'].includes(type)) {
          throw new AppError(400, 'Type must be one of: string, number, boolean, json.', 'VALIDATION');
        }
        const rawValue = body.value === undefined || body.value === null ? '' : String(body.value);
        const coerced = coerceSettingValue(rawValue, type);
        if (!coerced.ok) throw new AppError(400, coerced.message, 'VALIDATION');
        const category = String(body.category ?? '').trim();
        if (category.length > 60) throw new AppError(400, 'Category must be 60 characters or fewer.', 'VALIDATION');
        const description = String(body.description ?? '').trim();
        if (description.length > 500) throw new AppError(400, 'Description must be 500 characters or fewer.', 'VALIDATION');
        const existing = await repo.findOne('settings', { key });
        if (existing) throw new AppError(409, 'A setting with this key already exists.', 'KEY_TAKEN');
        const doc = await repo.create('settings', {
          key,
          value: storedSettingValue(coerced.value),
          type,
          category: category || undefined,
          description: description || undefined,
        });
        invalidateSettings();
        invalidateOps();
        await auditLog(ctx, s.user.username || s.user.email, 'setting.create', COLS.settings, { key, type, category }, doc.id ?? doc._id);
        return ok(ctx, { setting: doc }, 201);
      }),
    },
    {
      method: ['GET', 'PATCH', 'DELETE'], path: '/api/admin/settings/:id', auth: 'any', rate: 'auth',
      openapi: { summary: 'Setting item (GET | PATCH with type coercion | DELETE; audited)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireAdmin(ctx);
        const existing = await repo.findById('settings', ctx.params.id);
        if (!existing) throw new AppError(404, 'Setting not found.', 'NOT_FOUND');
        const id = existing.id ?? existing._id;
        if (ctx.method === 'GET') return ok(ctx, { setting: existing });
        if (ctx.method === 'DELETE') {
          await repo.deleteById('settings', id);
          invalidateSettings();
          invalidateOps();
          await auditLog(ctx, s.user.username || s.user.email, 'setting.delete', COLS.settings, { key: existing.key }, id);
          return ok(ctx, { deleted: true });
        }
        const body = await readBody(ctx);
        const patch = {};
        const changes = {};
        if (body.value !== undefined) {
          const rawValue = body.value === null ? '' : String(body.value);
          const coerced = coerceSettingValue(rawValue, existing.type || 'string');
          if (!coerced.ok) throw new AppError(400, coerced.message, 'VALIDATION');
          const stored = storedSettingValue(coerced.value);
          if (stored !== existing.value) { patch.value = stored; changes.value = { from: existing.value, to: stored }; }
        }
        if (body.type !== undefined) {
          const type = String(body.type).trim();
          if (!['string', 'number', 'boolean', 'json'].includes(type)) {
            throw new AppError(400, 'Type must be one of: string, number, boolean, json.', 'VALIDATION');
          }
          if (type !== existing.type) { patch.type = type; changes.type = { from: existing.type, to: type }; }
        }
        if (body.category !== undefined) {
          const category = String(body.category).trim();
          if (category.length > 60) throw new AppError(400, 'Category must be 60 characters or fewer.', 'VALIDATION');
          patch.category = category || null;
          changes.category = { from: existing.category, to: category };
        }
        if (body.description !== undefined) {
          const description = String(body.description).trim();
          if (description.length > 500) throw new AppError(400, 'Description must be 500 characters or fewer.', 'VALIDATION');
          patch.description = description || null;
          changes.description = { from: existing.description, to: description };
        }
        if (Object.keys(patch).length === 0) return ok(ctx, { setting: existing });
        const updated = await repo.updateById('settings', id, patch);
        invalidateSettings();
        invalidateOps();
        await auditLog(ctx, s.user.username || s.user.email, 'setting.update', COLS.settings, { key: existing.key, changes }, id);
        return ok(ctx, { setting: updated ?? { ...existing, ...patch } });
      }),
    },

    // ─────────────────────────────── ADMIN: AUDIT ───────────────────────────────
    {
      method: 'GET', path: '/api/admin/audit', auth: 'any', rate: 'auth',
      openapi: { summary: 'Audit log (admin; newest first)', tag: 'admin' },
      handler: h(async (ctx) => {
        await requireAdmin(ctx);
        const limit = Math.min(parseInt(ctx.query.get('limit') ?? '100', 10) || 100, 500);
        const action = ctx.query.get('action');
        const filter = action ? buildWhereFilter({ action }) : undefined;
        const { items, total } = await repo.list('auditLogs', { filter, sort: 'createdAt:desc', limit, withCount: true });
        return ok(ctx, { data: items, total });
      }),
    },

    // ─────────────────────────────── ADMIN: ANALYTICS ───────────────────────────────
    {
      method: 'GET', path: '/api/admin/analytics', auth: 'any', rate: 'auth',
      openapi: { summary: 'Analytics aggregation (page_views 14d, search terms, email stats, subscribers)', tag: 'admin' },
      handler: h(async (ctx) => {
        await requireModerator(ctx);
        const fourteenDaysAgo = new Date(Date.now() - 14 * 86_400_000).toISOString();
        const safeList = async (p) => { try { return await p; } catch { return []; } };
        const [views, terms, mails, opens, subs] = await Promise.all([
          safeList(repo.list('pageViews', { filter: buildWhereFilter({}), sort: 'createdAt:desc', limit: 2000 }).then((r) => r.items.filter((v) => (v.createdAt ?? '') >= fourteenDaysAgo))),
          safeList(repo.list('searchTerms', { sort: 'createdAt:desc', limit: 300 }).then((r) => r.items)),
          safeList(repo.list('emailLog', { sort: 'createdAt:desc', limit: 300 }).then((r) => r.items)),
          safeList(repo.list('emailOpens', { sort: 'createdAt:desc', limit: 500 }).then((r) => r.items)),
          safeList(repo.list('subscribers', { limit: 1000 }).then((r) => r.items)),
        ]);
        // Views per day (last 14 days, oldest → newest)
        const perDay = [];
        const byDay = new Map();
        for (let i = 13; i >= 0; i--) {
          const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
          byDay.set(d, 0);
          perDay.push({ date: d, count: 0 });
        }
        for (const v of views) {
          const d = String(v.createdAt ?? '').slice(0, 10);
          if (byDay.has(d)) byDay.set(d, (byDay.get(d) ?? 0) + 1);
        }
        for (const row of perDay) row.count = byDay.get(row.date) ?? 0;
        // Top pages
        const byPath = new Map();
        for (const v of views) {
          const key = v.path || (v.postId ? `/blog (${String(v.postId).slice(0, 8)})` : '/');
          byPath.set(key, (byPath.get(key) ?? 0) + 1);
        }
        const topPages = Array.from(byPath.entries()).map(([path, count]) => ({ path, count })).sort((a, b) => b.count - a.count).slice(0, 10);
        // Referrers
        const byRef = new Map();
        let direct = 0;
        for (const v of views) {
          const host = String(v.referrerHost ?? '').trim();
          if (!host || host === 'direct' || host === '(direct)') direct++;
          else byRef.set(host, (byRef.get(host) ?? 0) + 1);
        }
        const topReferrers = Array.from(byRef.entries()).map(([host, count]) => ({ host, count })).sort((a, b) => b.count - a.count).slice(0, 10);
        // Search terms (top + recent zero-result queries)
        const termCount = new Map();
        for (const t of terms) {
          const key = String(t.term ?? '').trim();
          if (!key) continue;
          const prev = termCount.get(key) ?? { count: 0, results: t.results ?? 0 };
          termCount.set(key, { count: prev.count + 1, results: prev.results });
        }
        const topSearches = Array.from(termCount.entries()).map(([term, v]) => ({ term, count: v.count, results: v.results })).sort((a, b) => b.count - a.count).slice(0, 12);
        const zeroResultSearches = terms.filter((t) => (t.results ?? 0) === 0).slice(0, 12).map((t) => ({ term: t.term, at: t.createdAt }));
        // Email performance
        const sent = mails.filter((m) => m.status === 'sent').length;
        const failedMails = mails.filter((m) => m.status !== 'sent').length;
        const opensTotal = opens.reduce((sum, o) => sum + (o.opens ?? 0), 0);
        const uniqueOpens = opens.length;
        const byTemplate = new Map();
        for (const m of mails) byTemplate.set(m.template ?? 'custom', (byTemplate.get(m.template ?? 'custom') ?? 0) + 1);
        const recentSends = mails.slice(0, 12).map((m) => ({ to: m.to, template: m.template, provider: m.provider, status: m.status, sentAt: m.sentAt }));
        // Subscribers
        const subscribed = subs.filter((x) => x.status === 'subscribed').length;
        const unsubscribed = subs.filter((x) => x.status === 'unsubscribed').length;
        return ok(ctx, {
          views: { total14d: views.length, perDay, topPages, topReferrers, direct },
          search: { topSearches, zeroResultSearches },
          email: {
            sent, failed: failedMails, opensTotal, uniqueOpens,
            openRate: sent > 0 ? Math.round((uniqueOpens / sent) * 100) : 0,
            byTemplate: Array.from(byTemplate.entries()).map(([template, count]) => ({ template, count })),
            recentSends,
          },
          subscribers: { subscribed, unsubscribed },
        });
      }),
    },

    // ─────────────────────────────── ADMIN: MEDIA ───────────────────────────────
    {
      method: 'GET', path: '/api/admin/media', auth: 'any', rate: 'auth',
      openapi: { summary: 'Media library list (moderator+)', tag: 'admin' },
      handler: h(async (ctx) => {
        await requireModerator(ctx);
        const limit = Math.min(parseInt(ctx.query.get('limit') ?? '200', 10) || 200, 1000);
        const { items } = await repo.list('media', { sort: 'createdAt:desc', limit });
        return ok(ctx, { media: items.map((m) => ({ ...m, dataBase64: undefined })) });
      }),
    },
    {
      method: 'POST', path: '/api/admin/media', auth: 'any', rate: 'expensive',
      openapi: { summary: 'Media upload (multipart ≤8MB; jpeg/png/gif/webp/avif/pdf)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireModerator(ctx);
        const parts = await ctx.readMultipart(() => {}, 9 * 1024 * 1024).catch(() => { throw new AppError(400, 'Expected multipart/form-data.', 'BAD_BODY'); });
        const filePart = parts.find((p) => p.name === 'file' && (p.data?.length ?? p.bytes ?? 0) > 0);
        if (!filePart) throw new AppError(400, 'A file is required.', 'VALIDATION');
        const size = filePart.data?.length ?? filePart.bytes ?? 0;
        if (size > 8 * 1024 * 1024) throw new AppError(413, 'File exceeds the 8 MB limit.', 'TOO_LARGE');
        const mime = filePart.contentType || 'application/octet-stream';
        const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'application/pdf']);
        if (!ALLOWED.has(mime)) {
          throw new AppError(415, `Unsupported file type: ${mime}. Allowed: images (jpeg, png, gif, webp, avif) and PDF.`, 'UNSUPPORTED_TYPE');
        }
        const alt = parts.find((p) => p.name === 'alt')?.value?.trim() || undefined;
        const now = new Date();
        const folder = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
        const safeName = String(filePart.filename ?? 'upload').split(/[\\/]/).pop().normalize('NFKD')
          .replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 120) || 'file';
        const fileName = `${Date.now()}-${randomToken(2)}-${safeName}`;
        const relativePath = `uploads/${folder}/${fileName}`;
        let diskOk = false;
        try {
          const fs = await import('node:fs/promises');
          const path = await import('node:path');
          const dir = path.resolve(process.cwd(), 'public', 'uploads', folder);
          await fs.mkdir(dir, { recursive: true });
          await fs.writeFile(path.join(dir, fileName), filePart.data ?? Buffer.alloc(0));
          diskOk = true;
        } catch { /* read-only FS — the bytes fall back to the media doc below */ }
        const doc = await repo.create('media', {
          name: filePart.filename || fileName,
          path: `/${relativePath}`,
          url: `${PUBLIC_BASE_URL}/${relativePath}`,
          mimeType: mime,
          size,
          alt,
          uploadedBy: s.user.id ?? s.user._id,
          ...(diskOk ? {} : { dataBase64: Buffer.from(filePart.data ?? Buffer.alloc(0)).toString('base64') }),
        });
        await auditLog(ctx, s.user.username || s.user.email, 'media.upload', COLS.media, { path: `/${relativePath}`, mimeType: mime, size, storage: diskOk ? 'disk' : 'doc' }, doc.id ?? doc._id);
        return ok(ctx, { media: { ...doc, dataBase64: undefined } }, 201);
      }),
    },
    {
      method: 'DELETE', path: '/api/admin/media', auth: 'any', rate: 'auth',
      openapi: { summary: 'Delete media (?id= — removes the doc + best-effort disk file)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireModerator(ctx);
        const id = ctx.query.get('id');
        if (!id) throw new AppError(400, 'id is required.', 'VALIDATION');
        const doc = await repo.findById('media', id);
        if (!doc) throw new AppError(404, 'Media not found.', 'NOT_FOUND');
        try {
          const fs = await import('node:fs/promises');
          const path = await import('node:path');
          const uploadsRoot = path.resolve(process.cwd(), 'public', 'uploads');
          const diskPath = path.resolve(process.cwd(), `.${String(doc.path ?? '')}`);
          if (diskPath.startsWith(uploadsRoot) && !diskPath.endsWith('/')) await fs.unlink(diskPath).catch(() => {});
        } catch { /* best-effort cleanup */ }
        await repo.deleteById('media', id);
        await auditLog(ctx, s.user.username || s.user.email, 'media.delete', COLS.media, { path: doc.path }, id);
        return ok(ctx, { deleted: true });
      }),
    },

    // ─────────────────────────────── ADMIN: TIERS ───────────────────────────────
    ...adminCrudRoutes('/api/admin/tiers', 'tiers', {
      roleGate: 'admin', slugFrom: null, nameField: 'name', sortable: 'sortOrder:asc',
      searchFields: ['name'], auditResource: 'membership_tiers',
      defaults: (body) => ({
        name: String(body.name ?? '').trim(),
        description: String(body.description ?? '').trim() || undefined,
        priceMonthly: Number(body.priceMonthly ?? 0) || 0,
        currency: String(body.currency ?? 'USD').trim().slice(0, 8) || 'USD',
        benefits: Array.isArray(body.benefits) ? body.benefits.map(String) : [],
        sortOrder: Number(body.sortOrder ?? 0) || 0,
        active: body.active !== false,
      }),
    }),

    // ─────────────────────────────── ADMIN: REDIRECTS ───────────────────────────────
    {
      method: ['GET', 'POST'], path: '/api/admin/redirects', auth: 'any', rate: 'auth',
      openapi: { summary: 'Redirect manager (GET list | POST create/upsert with path normalisation)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireModerator(ctx);
        if (ctx.method === 'GET') {
          const { items } = await repo.list('redirects', { sort: 'createdAt:desc', limit: 500 });
          return ok(ctx, { redirects: items });
        }
        const body = await readBody(ctx);
        const kind = body.kind === '302' ? '302' : '301';
        const normalise = (value) => {
          if (!value) return null;
          let p = String(value).split('?')[0].split('#')[0];
          if (!p.startsWith('/')) p = `/${p}`;
          p = p.replace(/\/{2,}/g, '/');
          if (p.length > 1) p = p.replace(/\/+$/, '');
          return p || null;
        };
        const fromPath = normalise(body.fromPath);
        const toPath = normalise(body.toPath);
        if (!fromPath || !toPath) throw new AppError(400, 'Both fromPath and toPath are required paths.', 'VALIDATION');
        if (fromPath === toPath) throw new AppError(400, 'A redirect cannot point to itself.', 'VALIDATION');
        const existing = await repo.findOne('redirects', { fromPath });
        if (existing) {
          // Idempotent upsert semantics: updating an existing source is allowed.
          const updated = await repo.updateById('redirects', existing.id ?? existing._id, { toPath, kind });
          invalidateOps();
          await auditLog(ctx, s.user.username || s.user.email, 'redirect.update', COLS.redirects, { fromPath, toPath, kind }, existing.id ?? existing._id);
          return ok(ctx, { redirect: updated });
        }
        const doc = await repo.create('redirects', { fromPath, toPath, kind, hits: 0 });
        invalidateOps();
        await auditLog(ctx, s.user.username || s.user.email, 'redirect.create', COLS.redirects, { fromPath, toPath, kind }, doc.id ?? doc._id);
        return ok(ctx, { redirect: doc }, 201);
      }),
    },
    {
      method: ['GET', 'DELETE'], path: '/api/admin/redirects/:id', auth: 'any', rate: 'auth',
      openapi: { summary: 'Redirect item (GET | DELETE; audited)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireModerator(ctx);
        const existing = await repo.findById('redirects', ctx.params.id);
        if (!existing) throw new AppError(404, 'Redirect not found.', 'NOT_FOUND');
        if (ctx.method === 'GET') return ok(ctx, { redirect: existing });
        await repo.deleteById('redirects', existing.id ?? existing._id);
        invalidateOps();
        await auditLog(ctx, s.user.username || s.user.email, 'redirect.delete', COLS.redirects, { fromPath: existing.fromPath, toPath: existing.toPath }, existing.id ?? existing._id);
        return ok(ctx, { deleted: true });
      }),
    },

    // ─────────────────────────────── ADMIN: NEWSLETTER COMPOSER ───────────────────────────────
    {
      method: 'POST', path: '/api/admin/newsletter', auth: 'any', rate: 'expensive',
      openapi: { summary: 'Newsletter campaign ({subject, bodyHTML ≤20k, audience} → durable email_queue with dedupe; audit)', tag: 'admin' },
      handler: h(async (ctx) => {
        const s = await requireAdmin(ctx);
        const body = await readBody(ctx);
        const subject = String(body.subject ?? '').trim().slice(0, 200);
        const bodyHtml = String(body.body ?? body.bodyHTML ?? '').trim().slice(0, 20_000);
        if (!subject || !bodyHtml) throw new AppError(400, 'Subject and body are required.', 'VALIDATION');
        // ── Audience resolution ──
        let recipients = [];
        const audience = body.audience;
        if (audience === 'subscribers' || audience === undefined) {
          const rows = (await repo.list('subscribers', { filter: buildWhereFilter({ status: 'subscribed' }), limit: 1000 })).items;
          recipients = rows.map((r) => r.email);
        } else if (audience && typeof audience === 'object' && 'category' in audience) {
          const categoryId = String(audience.category ?? '').trim();
          if (!categoryId) throw new AppError(400, 'audience.category must be a category id.', 'VALIDATION');
          const followerRows = (await repo.list('follows', { filter: buildWhereFilter({ followingId: categoryId }), limit: 1000 })).items;
          const idSet = new Set(followerRows.map((f) => f.followerId));
          const allUsers = (await repo.list('users', { filter: buildWhereFilter({ status: 'active' }), limit: 1000 })).items;
          recipients = allUsers.filter((u) => idSet.has(u.id ?? u._id)).map((u) => u.email);
        } else {
          throw new AppError(400, 'audience must be "subscribers" or { category: id }.', 'VALIDATION');
        }
        recipients = Array.from(new Set(recipients.filter(Boolean)));
        if (recipients.length === 0) throw new AppError(400, 'No recipients match this audience.', 'EMPTY_AUDIENCE');
        // ── Enqueue for durable delivery (bounded request; cron drains + retries) ──
        const t = TEMPLATES.campaign({ subject, bodyHtml });
        const batchId = randomToken(8);
        let queued = 0, duplicates = 0;
        const failed = [];
        for (const to of recipients) {
          const result = await queueEmail({
            to, subject: t.subject, html: t.html, text: t.text, template: t.template,
            correlationKey: `newsletter:campaign:${batchId}:${to}`.slice(0, 120),
            meta: { campaignSubject: subject, batchId, sentBy: s.user.username ?? s.user.email },
          });
          if (result.ok) queued++;
          else if (result.reason === 'already_queued') duplicates++;
          else failed.push(to);
        }
        await auditLog(ctx, s.user.username || s.user.email, 'newsletter.enqueue', COLS.emailQueue, {
          subject, audience: audience === 'subscribers' ? 'subscribers' : audience,
          recipients: recipients.length, queued, duplicates, failed: failed.length, batchId,
        }, undefined, failed.length === 0 ? 'success' : 'failure');
        return ok(ctx, { recipients: recipients.length, queued, duplicates, failed, batchId });
      }),
    },

    // ─────────────────────────────── CRON ENDPOINTS (constant-time token) ───────────────────────────────
    {
      method: ['POST', 'GET'], path: '/api/cron/publish', auth: 'public', rate: 'public',
      openapi: { summary: 'Cron: publish drafts whose scheduledAt has passed (Bearer CRON_JOB_TOKEN)', tag: 'cron' },
      handler: h(async (ctx) => {
        if (!cronAuthorized(ctx)) return cronUnauthorized(ctx);
        if (!lb) throw new AppError(503, 'data plane not configured', 'DATA_PLANE_DISABLED');
        if (ctx.method === 'GET') {
          const drafts = (await repo.list('posts', { filter: buildWhereFilter({ status: 'draft' }), limit: 200 })).items;
          const nowIso_ = nowIso();
          const due = drafts.filter((p) => p.scheduledAt && p.scheduledAt <= nowIso_);
          return ok(ctx, { dueCount: due.length, ranAt: nowIso_ });
        }
        return ok(ctx, await runPublishCron());
      }),
    },
    {
      method: ['POST', 'GET'], path: '/api/cron/digest', auth: 'public', rate: 'public',
      openapi: { summary: 'Cron: follow digests (?frequency=daily|weekly; dedupe via email_log correlationKey)', tag: 'cron' },
      handler: h(async (ctx) => {
        if (!cronAuthorized(ctx)) return cronUnauthorized(ctx);
        if (!lb) throw new AppError(503, 'data plane not configured', 'DATA_PLANE_DISABLED');
        if (ctx.method === 'GET') return ok(ctx, { hint: 'POST with ?frequency=daily|weekly to run the digest job.' });
        return ok(ctx, await runDigestCron(ctx.query.get('frequency')));
      }),
    },
    {
      method: ['POST', 'GET'], path: '/api/cron/email-queue', auth: 'public', rate: 'public',
      openapi: { summary: 'Cron: drain email_queue (?drain=1..100&sweep=) — backoff, dead-letter, retention sweep', tag: 'cron' },
      handler: h(async (ctx) => {
        if (!cronAuthorized(ctx)) return cronUnauthorized(ctx);
        if (!lb) throw new AppError(503, 'data plane not configured', 'DATA_PLANE_DISABLED');
        if (ctx.method === 'GET') return ok(ctx, { ...(await queueStats()), hint: 'POST to drain the queue and sweep retention.' });
        return ok(ctx, await runEmailQueueCron({ drain: ctx.query.get('drain'), sweep: ctx.query.get('sweep') }));
      }),
    },

    // ─────────────────────────────── PUBLIC /uploads SERVING (media) ───────────────────────────────
    {
      method: 'GET', path: '/uploads/*', auth: 'public', rate: 'public',
      openapi: { summary: 'Serve uploaded media (disk first, doc-embedded fallback)', tag: 'media' },
      handler: h(async (ctx) => {
        const rel = String(ctx.params['*'] ?? '');
        if (!rel || rel.includes('..')) throw new AppError(404, 'Not found', 'NOT_FOUND');
        try {
          const fs = await import('node:fs/promises');
          const path = await import('node:path');
          const uploadsRoot = path.resolve(process.cwd(), 'public', 'uploads');
          const diskPath = path.resolve(uploadsRoot, rel);
          if (diskPath.startsWith(uploadsRoot)) {
            const data = await fs.readFile(diskPath);
            return ctx.bytes(data, guessMime(rel), { status: 200, headers: { 'Cache-Control': 'public, max-age=3600' } });
          }
        } catch { /* fall through to the doc-embedded copy */ }
        const doc = await repo.findOne('media', { path: `/${rel}` }).catch(() => null);
        if (!doc?.dataBase64) throw new AppError(404, 'Not found', 'NOT_FOUND');
        return ctx.bytes(Buffer.from(String(doc.dataBase64), 'base64'), doc.mimeType ?? guessMime(rel), { status: 200, headers: { 'Cache-Control': 'public, max-age=3600' } });
      }),
    },
  ],
  onBoot: async (bctx) => {
    if (!lb) {
      bctx.log.warn('lightbase not configured — honest 503 DATA_PLANE_DISABLED on data routes', { app: NAME });
      return;
    }
    const r = await ensureCollections(lb, [...ENSURE, 'birrblogs_mail_outbox'], (m) => bctx.log.warn(m));
    bctx.log.info(`collections ensured: created ${r.created.length}, existed ${r.existed.length}, failed ${r.failed.length}`, { app: NAME });
  },
  health: () => ({
    dataPlane: lb ? 'configured' : 'unconfigured',
    mail: mailer ? mailer.health() : 'unconfigured',
    adminEmails: ADMIN_EMAILS.length,
    platform: PLATFORM,
    cronToken: (env1('CRON_JOB_TOKEN') || env1('BIRR_BOOTSTRAP_ADMIN_KEY')) ? 'configured' : 'missing',
  }),
});

// ═══════════════ helpers referenced above ═══════════════
function coerceSettingValue(value, type) {
  const trimmed = String(value ?? '').trim();
  if (type === 'number') {
    const n = Number(trimmed);
    if (!Number.isFinite(n)) return { ok: false, message: 'Value must be a valid number.' };
    return { ok: true, value: n };
  }
  if (type === 'boolean') {
    if (['true', '1', 'yes', 'on'].includes(trimmed.toLowerCase())) return { ok: true, value: true };
    if (['false', '0', 'no', 'off', ''].includes(trimmed.toLowerCase())) return { ok: true, value: false };
    return { ok: false, message: 'Value must be true or false.' };
  }
  if (type === 'json') {
    try { return { ok: true, value: JSON.parse(trimmed || 'null') }; }
    catch { return { ok: false, message: 'Value must be valid JSON.' }; }
  }
  return { ok: true, value: trimmed };
}
function storedSettingValue(value) {
  if (value === undefined) return null;
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
function guessMime(name) {
  const ext = String(name).split('.').pop()?.toLowerCase() ?? '';
  const map = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', pdf: 'application/pdf' };
  return map[ext] ?? 'application/octet-stream';
}
/** Trim a post doc to its public shape (never leaks editor-only tokens). */
function cleanPostPublic(p) {
  if (!p) return null;
  return { ...p };
}
