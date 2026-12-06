// BismiLLAH — client-side API layer (BirrBlogs CF Pages static frontend).
// The browser talks ONLY to the BirrStack Server pair backend (API_BASE from
// app-config.js, injected at build from the CF Pages settings env contract).
// Auth: fleet JWT persisted client-side (cross-origin Set-Cookie never lands
// first-party on pages.dev). ONE global re-auth path: onUnauthorized().

declare global {
  interface Window {
    __APP_CONFIG__?: { API_BASE?: string; SITE_BASE?: string };
  }
}

const cfg = typeof window !== 'undefined' ? window.__APP_CONFIG__ ?? {} : {};
export const API_BASE = (cfg.API_BASE ?? (import.meta.env?.API_BASE as string) ?? '').replace(/\/+$/, '');
export const SITE_BASE = (cfg.SITE_BASE ?? '').replace(/\/+$/, '');
const TOKEN_KEY = 'birrblogs_token';

export function getToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* private mode */ }
}

let unauthorizedHandler: (() => void) | null = null;
export function onUnauthorized(fn: () => void) { unauthorizedHandler = fn; }

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = 'ERROR') { super(message); }
}

async function handle(res: Response) {
  let body: any = null;
  try { body = await res.json(); } catch { body = null; }
  if (res.status === 401 && unauthorizedHandler) {
    setToken(null);
    unauthorizedHandler();
  }
  if (!res.ok) {
    const msg = body?.error ?? body?.message ?? body?.error?.message ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, String(msg), body?.code ?? 'ERROR');
  }
  return body;
}

export async function apiGet<T = any>(path: string): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return handle(await fetch(`${API_BASE}${path}`, { headers }));
}

export async function apiPost<T = any>(path: string, body?: unknown, opts: { auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.auth !== false) {
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  return handle(await fetch(`${API_BASE}${path}`, { method: 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) }));
}

export async function apiPatch<T = any>(path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return handle(await fetch(`${API_BASE}${path}`, { method: 'PATCH', headers, body: body === undefined ? undefined : JSON.stringify(body) }));
}

export async function apiDelete<T = any>(path: string): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return handle(await fetch(`${API_BASE}${path}`, { method: 'DELETE', headers }));
}

export async function apiUpload<T = any>(path: string, formData: FormData): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return handle(await fetch(`${API_BASE}${path}`, { method: 'POST', headers, body: formData }));
}

// ── render helpers (shared by hydrated pages) ──
export function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
export function skeletonCards(n = 6, cls = ''): string {
  let out = '';
  for (let i = 0; i < n; i++) out += `<div class="rounded-2xl border border-border bg-surface animate-pulse ${cls}" style="min-height:180px"><div class="h-4 bg-gray-200 rounded w-3/4 mb-3 m-4"></div><div class="h-3 bg-gray-200 rounded w-full mb-2 mx-4"></div><div class="h-3 bg-gray-200 rounded w-5/6 mx-4 mb-4"></div></div>`;
  return out;
}
export function emptyState(msg: string): string {
  return `<div class="rounded-2xl border border-border bg-surface p-12 text-center text-sm" style="color: var(--color-muted);">${esc(msg)}</div>`;
}
export function errorState(err: unknown): string {
  const msg = err instanceof ApiError && err.status >= 500 ? 'Service temporarily unavailable — please try again shortly.' : (err instanceof ApiError ? err.message : 'Something went wrong loading this content.');
  return `<div class="rounded-2xl border border-border bg-surface p-8 text-center text-sm" role="alert"><p style="color:#b91c1c;font-weight:600">${esc(msg)}</p></div>`;
}

// Markdown rendering is done CLIENT-side via the pure marked+sanitize helper
// (src/lib/markdown.ts). The fleet pair backend has no /api/render-markdown
// route, so we never depend on one — content is admin-authored and sanitized
// (script tags / event handlers / javascript: URLs stripped) after parse.
export async function renderMd(markdown: string): Promise<string> {
  const { renderMarkdown } = await import('./markdown');
  return renderMarkdown(String(markdown ?? ''));
}

// Read a slug from the current static URL path: /blog/<slug> → <slug>
export function slugFromPath(prefixRegex: RegExp): string {
  const m = window.location.pathname.match(prefixRegex);
  return m && m[1] ? decodeURIComponent(m[1]) : '';
}

// ── member session helpers ──
export interface MemberUser {
  id?: string;
  email?: string;
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  bio?: string;
  role?: string;
}

// Fetch the signed-in member (or null). Honest client-side session probe.
export async function getMe(): Promise<MemberUser | null> {
  if (!getToken()) return null;
  try {
    const res = await apiGet<{ success: boolean; user?: MemberUser | null }>('/api/auth/me');
    return res?.user ?? null;
  } catch {
    return null;
  }
}

// Role gates mirroring the pair backend (user.role: reader|author|editor|admin).
export function canEdit(user: MemberUser | null): boolean {
  return ['author', 'editor', 'admin'].includes(String(user?.role ?? ''));
}
export function canModerate(user: MemberUser | null): boolean {
  return ['editor', 'admin'].includes(String(user?.role ?? ''));
}
export function isAdmin(user: MemberUser | null): boolean {
  return String(user?.role ?? '') === 'admin';
}

// Redirect to login preserving the current path (member gate helper).
export function loginRedirect(): void {
  window.location.href = '/tech/auth/login?redirect=' + encodeURIComponent(window.location.pathname + window.location.search);
}

// Formatting helpers shared by hydrated pages.
export function fmtDate(input?: string | null, opts?: Intl.DateTimeFormatOptions): string {
  if (!input) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', ...opts }).format(new Date(input));
  } catch { return ''; }
}
export function timeAgo(input?: string | null): string {
  if (!input) return '';
  const seconds = Math.floor((Date.now() - new Date(input).getTime()) / 1000);
  const intervals: [number, string][] = [[31536000, 'y'], [2592000, 'mo'], [86400, 'd'], [3600, 'h'], [60, 'm']];
  for (const [secs, label] of intervals) {
    const count = Math.floor(seconds / secs);
    if (count >= 1) return `${count}${label} ago`;
  }
  return 'just now';
}
export function fmtCount(n?: number | null): string {
  const v = Number(n ?? 0);
  if (v < 1000) return String(v);
  if (v < 1000000) return (v / 1000).toFixed(v % 1000 === 0 ? 0 : 1) + 'k';
  return (v / 1000000).toFixed(1) + 'm';
}
