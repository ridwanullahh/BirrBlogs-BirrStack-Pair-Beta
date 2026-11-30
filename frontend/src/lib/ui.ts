// BismiLLAH — client-side HTML templating helpers for hydrated list pages.
// Pure string builders (no server imports); used by the bundled <script> in
// static shells to render post cards from the fleet pair API payloads.

import { esc, timeAgo, fmtCount } from './api-fleet';

export interface PostLike {
  id?: string;
  slug?: string;
  title?: string;
  excerpt?: string;
  coverImage?: string;
  coverAlt?: string;
  coverImageUrl?: string;
  tags?: string[];
  publishedAt?: string;
  createdAt?: string;
  _created_at?: string;
  readingMinutes?: number;
  views?: number;
  likes?: number;
  featured?: boolean;
  access?: string;
  authorId?: string;
  categoryId?: string;
}

export interface CatLike { id?: string; name?: string; slug?: string; color?: string; }
export interface AuthorLike { id?: string; name?: string; slug?: string; role?: string; avatarUrl?: string; }

function cover(p: PostLike): string | undefined {
  return p.coverImage || p.coverImageUrl || undefined;
}

function gradient(c?: CatLike): string {
  return `linear-gradient(135deg, ${c?.color ?? '#05B34D'}, ${(c?.color ?? '#05B34D')}99)`;
}

// Badge chip styles matching the ui/Badge.astro variants (client-rendered).
export const badgeGold = 'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium bg-accent-soft text-accent-strong';
export const badgePrimary = 'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium bg-primary-soft text-primary';
export const badgeMuted = 'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium bg-surface-muted text-muted';
export const btnOutline = 'inline-flex h-9 items-center justify-center rounded-lg border border-border bg-surface px-3.5 text-sm font-medium text-foreground hover:bg-surface-muted transition-colors tap';

export function postCardHref(p: PostLike): string {
  return `/blog/${encodeURIComponent(String(p.slug ?? ''))}`;
}

export function postCard(p: PostLike, category?: CatLike, author?: AuthorLike, variant: 'default' | 'featured' | 'compact' = 'default'): string {
  const href = postCardHref(p);
  const img = cover(p);
  const when = timeAgo(p.publishedAt ?? p.createdAt ?? p._created_at);
  const mins = p.readingMinutes ?? 1;
  const catBadge = category?.name
    ? `<span class="${badgeGold}">${esc(category.name)}</span>`
    : '';
  const authorName = author?.name ?? 'Birr Tech Blog';

  if (variant === 'featured') {
    return `
    <article class="group relative overflow-hidden rounded-2xl border border-border bg-surface interactive">
      <a href="${href}" class="block tap" aria-label="${esc(p.title)}">
        <div class="relative aspect-[16/10] sm:aspect-[16/9] overflow-hidden">
          ${img
            ? `<img src="${esc(img)}" alt="${esc(p.coverAlt ?? p.title)}" class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />`
            : `<div class="h-full w-full" style="background:${gradient(category)};"></div>`}
          <div class="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent"></div>
          <div class="absolute bottom-0 left-0 right-0 p-4 sm:p-6 text-white">
            ${catBadge ? `<div class="mb-2">${catBadge}</div>` : ''}
            <h2 class="text-lg sm:text-2xl font-black tracking-tight text-balance clamp-2">${esc(p.title)}</h2>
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
    <a href="${href}" class="flex gap-3 group tap rounded-xl p-2 -mx-2 hover:bg-surface-muted transition-colors">
      <div class="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg">
        ${img
          ? `<img src="${esc(img)}" alt="${esc(p.coverAlt ?? p.title)}" class="h-full w-full object-cover" loading="lazy" />`
          : `<div class="h-full w-full" style="background:${gradient(category)};"></div>`}
      </div>
      <div class="min-w-0 flex-1">
        <h4 class="text-sm font-semibold leading-snug clamp-2 group-hover:text-primary transition-colors">${esc(p.title)}</h4>
        <div class="mt-1 flex items-center gap-2 text-xs text-muted">
          <span>${when}</span>
          <span aria-hidden="true">&middot;</span>
          <span>${mins} min</span>
        </div>
      </div>
    </a>`;
  }

  return `
  <article class="group overflow-hidden rounded-2xl border border-border bg-surface interactive flex flex-col">
    <a href="${href}" class="block tap flex-1">
      <div class="relative aspect-[16/10] overflow-hidden">
        ${img
          ? `<img src="${esc(img)}" alt="${esc(p.coverAlt ?? p.title)}" class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />`
          : `<div class="h-full w-full flex items-center justify-center" style="background:${gradient(category)};">
              <span class="text-3xl font-black text-white/30">${esc((category?.name ?? 'H').charAt(0))}</span>
            </div>`}
        ${catBadge ? `<div class="absolute top-3 left-3">${catBadge}</div>` : ''}
      </div>
      <div class="p-4">
        <h3 class="font-bold text-base leading-snug clamp-2 text-balance">${esc(p.title)}</h3>
        <p class="mt-1.5 text-sm text-muted clamp-2">${esc(p.excerpt)}</p>
      </div>
    </a>
    <div class="px-4 pb-4 flex items-center justify-between text-xs text-muted">
      <span class="font-medium text-foreground/70">${esc(authorName)}</span>
      <div class="flex items-center gap-2">
        <span>${when}</span>
        <span aria-hidden="true">&middot;</span>
        <span>${mins} min</span>
      </div>
    </div>
  </article>`;
}
