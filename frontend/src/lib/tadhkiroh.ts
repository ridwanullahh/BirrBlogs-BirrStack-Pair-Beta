// BismiLLAH — Tadhkiroh client data layer (pair frontend, two-blog architecture).
// The Tadhkiroh blog renders REALTIME from the fleet API's additive public read
// surface under `${API_BASE}/api/tadhkiroh/*` (same BirrStack mount as the tech
// API, same ok() envelopes). ZERO baking: every helper fetches at runtime from
// the browser; loading/empty/error states are the caller's contract.
//
// The tadhkiroh posts rows already carry denormalized directory names
// (authorName/authorSlug/categoryName/categorySlug/categoryColor) from the API,
// so cards never need a second lookup.

import {
  apiGet, esc, timeAgo, fmtCount, fmtDate, ApiError,
  skeletonCards, emptyState, errorState,
} from './api-fleet';

export { esc, timeAgo, fmtCount, fmtDate, ApiError, skeletonCards, emptyState, errorState };

// ── identity (deep green + gold, per the fleet two-blog identity) ──
export const TK_THEME = {
  deep: '#0B3D2E',
  primary: '#0B6B3C',
  primaryStrong: '#08522E',
  gold: '#C9A227',
  goldStrong: '#A8851B',
  cream: '#F7F4EA',
} as const;

export interface TkPost {
  id?: string;
  slug?: string;
  title?: string;
  excerpt?: string;
  content?: string;
  status?: string;
  featured?: boolean;
  authorId?: string;
  categoryId?: string;
  tags?: string[];
  readingMinutes?: number;
  views?: number;
  likes?: number;
  publishedAt?: string;
  createdAt?: string;
  _created_at?: string;
  coverImage?: string;
  coverAlt?: string;
  authorName?: string | null;
  authorSlug?: string | null;
  categoryName?: string | null;
  categorySlug?: string | null;
  categoryColor?: string | null;
}

export interface TkCategory { id?: string; name?: string; slug?: string; description?: string; color?: string; sortOrder?: number; postCount?: number; }
export interface TkTag { id?: string; name?: string; slug?: string; postCount?: number; }
export interface TkAuthor { id?: string; name?: string; slug?: string; bio?: string; role?: string; postCount?: number; }
export interface TkSeries { id?: string; title?: string; slug?: string; description?: string; authorId?: string; postIds?: string[]; postSlugs?: string[]; posts?: TkPost[]; status?: string; }

// ── realtime fetchers (public read surface; no auth gates) ──
export async function tkPosts(params: Record<string, string | number | undefined> = {}): Promise<{ data: TkPost[]; total: number; page: number; limit: number; hasMore: boolean }> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '') continue;
    qs.set(k, String(v));
  }
  const res = await apiGet<{ data?: TkPost[]; total?: number; page?: number; limit?: number; hasMore?: boolean }>('/api/tadhkiroh/posts' + (qs.toString() ? `?${qs.toString()}` : ''));
  return { data: res?.data ?? [], total: Number(res?.total ?? res?.data?.length ?? 0), page: Number(res?.page ?? 1), limit: Number(res?.limit ?? 10), hasMore: Boolean(res?.hasMore) };
}

export async function tkPost(slug: string): Promise<{ post: TkPost; author: TkAuthor | null; category: TkCategory | null; related: TkPost[] }> {
  const res = await apiGet<{ post?: TkPost; author?: TkAuthor | null; category?: TkCategory | null; related?: TkPost[] }>(`/api/tadhkiroh/posts/${encodeURIComponent(slug)}`);
  return { post: res?.post ?? null as any, author: res?.author ?? null, category: res?.category ?? null, related: res?.related ?? [] };
}

export async function tkCategories(): Promise<TkCategory[]> {
  const res = await apiGet<{ data?: TkCategory[] }>('/api/tadhkiroh/categories');
  return res?.data ?? [];
}

export async function tkTags(): Promise<TkTag[]> {
  const res = await apiGet<{ data?: TkTag[] }>('/api/tadhkiroh/tags');
  return res?.data ?? [];
}

export async function tkAuthors(): Promise<TkAuthor[]> {
  const res = await apiGet<{ data?: TkAuthor[] }>('/api/tadhkiroh/authors');
  return res?.data ?? [];
}

export async function tkSeries(): Promise<TkSeries[]> {
  const res = await apiGet<{ data?: TkSeries[] }>('/api/tadhkiroh/series');
  return res?.data ?? [];
}

export async function tkSettings(): Promise<Record<string, string>> {
  const res = await apiGet<{ settings?: Record<string, string> }>('/api/tadhkiroh/settings');
  return res?.settings ?? {};
}

// ── slug resolution for static view shells (mirror of the tech pattern) ──
export function tkSlugFromPath(pattern: RegExp): string {
  const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('slug') : null;
  if (q) return decodeURIComponent(q);
  const m = typeof window !== 'undefined' ? window.location.pathname.match(pattern) : null;
  return m && m[1] ? decodeURIComponent(m[1]) : '';
}

// ── client-rendered cards (Tadhkiroh visual identity: serif, hairline rules,
//    deep green + gold; links to /tadhkiroh/blog/<slug>) ──
const tkGradient = (c?: string | null) => `linear-gradient(135deg, ${c ?? TK_THEME.primary}, ${c ?? TK_THEME.primary}99)`;
const tkBadge = 'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold';
const tkBadgeGold = `${tkBadge} bg-[#F3EAD0] text-[#A8851B]`;
const tkBadgeMuted = `${tkBadge} bg-[var(--color-surface-muted)] text-[var(--color-muted)]`;

export function tkPostHref(p: TkPost): string {
  return `/tadhkiroh/blog/${encodeURIComponent(String(p.slug ?? ''))}`;
}

export function tkPostCard(p: TkPost, variant: 'default' | 'featured' | 'compact' = 'default'): string {
  const href = tkPostHref(p);
  const img = p.coverImage || (p as any).coverImageUrl || undefined;
  const when = timeAgo(p.publishedAt ?? p.createdAt ?? p._created_at);
  const mins = p.readingMinutes ?? 1;
  const catBadge = p.categoryName ? `<span class="${tkBadgeGold}">${esc(p.categoryName)}</span>` : '';
  const authorName = p.authorName ?? 'Tadhkiroh';

  if (variant === 'featured') {
    return `
    <article class="tk-card group relative overflow-hidden interactive">
      <a href="${href}" class="block tap" aria-label="${esc(p.title)}">
        <div class="relative aspect-[16/10] sm:aspect-[16/9] overflow-hidden">
          ${img
            ? `<img src="${esc(img)}" alt="${esc(p.coverAlt ?? p.title)}" class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />`
            : `<div class="h-full w-full" style="background:${tkGradient(p.categoryColor)};"></div>`}
          <div class="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent"></div>
          <div class="absolute bottom-0 left-0 right-0 p-4 sm:p-6 text-white">
            ${catBadge ? `<div class="mb-2">${catBadge}</div>` : ''}
            <h2 class="text-lg sm:text-2xl font-bold tracking-tight text-balance clamp-2">${esc(p.title)}</h2>
            <p class="mt-1.5 text-sm text-white/80 clamp-2 hidden sm:block">${esc(p.excerpt)}</p>
            <div class="mt-3 flex items-center gap-3 text-xs text-white/70">
              <span class="font-medium text-white/90">${esc(authorName)}</span>
              <span>${when}</span>
              <span>${mins} min read</span>
              ${(p.views ?? 0) > 0 ? `<span>${fmtCount(p.views)} views</span>` : ''}
            </div>
          </div>
        </div>
      </a>
    </article>`;
  }

  if (variant === 'compact') {
    return `
    <a href="${href}" class="flex gap-3 group tap rounded-md p-2 -mx-2 hover:bg-[var(--color-surface-muted)] transition-colors">
      <div class="relative h-16 w-16 shrink-0 overflow-hidden rounded-md">
        ${img
          ? `<img src="${esc(img)}" alt="${esc(p.coverAlt ?? p.title)}" class="h-full w-full object-cover" loading="lazy" />`
          : `<div class="h-full w-full" style="background:${tkGradient(p.categoryColor)};"></div>`}
      </div>
      <div class="min-w-0 flex-1">
        <h4 class="text-sm font-semibold leading-snug clamp-2 group-hover:text-[var(--color-primary-strong)] transition-colors">${esc(p.title)}</h4>
        <div class="mt-1 flex items-center gap-2 text-xs text-[var(--color-muted)]">
          <span>${when}</span>
          <span aria-hidden="true">&middot;</span>
          <span>${mins} min</span>
        </div>
      </div>
    </a>`;
  }

  return `
  <article class="tk-card interactive flex flex-col">
    <a href="${href}" class="block tap flex-1">
      <div class="relative aspect-[16/10] overflow-hidden">
        ${img
          ? `<img src="${esc(img)}" alt="${esc(p.coverAlt ?? p.title)}" class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />`
          : `<div class="h-full w-full flex items-center justify-center" style="background:${tkGradient(p.categoryColor)};">
              <span class="text-3xl font-bold text-white/30">${esc((p.categoryName ?? 'T').charAt(0))}</span>
            </div>`}
        ${catBadge ? `<div class="absolute top-3 left-3">${catBadge}</div>` : ''}
      </div>
      <div class="p-4">
        <h3 class="font-bold text-base leading-snug clamp-2 text-balance">${esc(p.title)}</h3>
        <p class="mt-1.5 text-sm text-[var(--color-muted)] clamp-2">${esc(p.excerpt)}</p>
      </div>
    </a>
    <div class="px-4 pb-4 flex items-center justify-between text-xs text-[var(--color-muted)]">
      <span class="font-semibold text-[var(--color-foreground)]/70">${esc(authorName)}</span>
      <div class="flex items-center gap-2">
        <span>${when}</span>
        <span aria-hidden="true">&middot;</span>
        <span>${mins} min</span>
      </div>
    </div>
  </article>`;
}

/** Category chip row (rounded pills, Tadhkiroh colors). */
export function tkCategoryChip(cat: TkCategory, active: boolean, href: string): string {
  return `
  <a href="${esc(href)}" class="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors tap ${active ? 'border-transparent text-white' : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:text-[var(--color-foreground)]'}" ${active ? `style="background:${esc(cat.color ?? TK_THEME.primary)};"` : ''}>
    <span class="h-1.5 w-1.5 rounded-full" style="background:${esc(cat.color ?? TK_THEME.gold)};"></span>
    ${esc(cat.name)}
    ${Number(cat.postCount ?? 0) > 0 ? `<span class="text-xs opacity-70">${fmtCount(cat.postCount)}</span>` : ''}
  </a>`;
}
