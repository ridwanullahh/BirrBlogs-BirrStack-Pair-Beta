# TASKS — Birr Tech Blog Platform Build

> Tracking file for the full build. Mark items `[x]` when done, `[~]` when
> in progress, `[!]` when blocked. Commit and push after every sub-sub-task.

Legend: `[ ]` pending · `[~]` in progress · `[x]` done · `[!]` blocked

---

## Phase 1 — Foundation

### 1.1 Environment & repository
- [x] 1.1.1 Clean scaffolded Next.js project; preserve sandbox infra (Caddyfile, .zscripts, skills)
- [x] 1.1.2 Clone Birr Tech BlogStarter repo; set up git on `main` tracking `origin/main`
- [x] 1.1.3 Read and analyse Lightbase API docs; verify live API connectivity
- [x] 1.1.4 Verify CRUD flow (collection create, document insert/query) against live Lightbase

### 1.2 Astro project setup
- [x] 1.2.1 Create package.json with Astro + React + Tailwind v4 + Node adapter
- [x] 1.2.2 Create astro.config.mjs (SSR, port 3000, host 0.0.0.0)
- [x] 1.2.3 Create tsconfig.json with path aliases
- [x] 1.2.4 Create .env / .env.example with Lightbase credentials
- [x] 1.2.5 Update .gitignore (exclude sandbox infra + secrets)
- [x] 1.2.6 Install dependencies (`bun install`)

### 1.3 Data layer
- [x] 1.3.1 Create `src/lib/lightbase.ts` — typed client (collections, documents, sql, query builder)
- [x] 1.3.2 Create `scripts/setup-collections.ts` — idempotent schema setup (db:push)
- [x] 1.3.3 Run collection setup; verify all 16 collections exist
- [x] 1.3.4 Create `src/lib/utils.ts` — cn, date, slug, excerpt, security helpers

### 1.4 Design system
- [x] 1.4.1 Create `src/styles/global.css` — brand palette, dark mode, base styles, utilities, animations
- [x] 1.4.2 Define semantic tokens (background, surface, foreground, muted, border, ring)
- [x] 1.4.3 Mobile-native utilities (safe-area, glass, tap feedback, no-scrollbar)
- [x] 1.4.4 Skeleton/shimmer loading primitives

### 1.5 Protocol & tracking
- [x] 1.5.1 Create `Core_Working_Protocol.md` — binding protocol for all agents
- [x] 1.5.2 Create `TASKS.md` — this file
- [x] 1.5.3 Create `worklog.md` — shared worklog

---

## Phase 2 — Core Layout & Navigation

### 2.1 App shell
- [ ] 2.1.1 Create `BaseLayout.astro` — html shell, meta, global css, theme init script
- [ ] 2.1.2 Create theme system (light default, dark toggle, localStorage persistence, no-flash)
- [ ] 2.1.3 Create `Header.astro` — logo, nav, theme toggle, auth state
- [ ] 2.1.4 Create `BottomNav.astro` — mobile bottom navigation (Home, Explore, Bookmarks, Profile)
- [ ] 2.1.5 Create `Footer.astro` — sticky footer, links, newsletter
- [ ] 2.1.6 Create `AppLayout.astro` — composes header + slot + bottom-nav + footer

### 2.2 Shared components
- [ ] 2.2.1 Button (variants: primary, gold, ghost, outline, danger; sizes; loading)
- [ ] 2.2.2 Card / Surface
- [ ] 2.2.3 Input / Textarea / Select / Checkbox (Astro + React hybrid)
- [ ] 2.2.4 Badge / Pill / Tag
- [ ] 2.2.5 Avatar (initials fallback)
- [ ] 2.2.6 Skeleton loaders (post-card, list, detail)
- [ ] 2.2.7 Empty state component
- [ ] 2.2.8 Toast/notification system (React island)
- [ ] 2.2.9 Modal / Sheet (bottom-sheet on mobile, dialog on desktop)
- [ ] 2.2.10 Pagination / infinite-scroll sentinel

### 2.3 Home page
- [ ] 2.3.1 Hero section (brand, tagline, primary CTA)
- [ ] 2.3.2 Featured posts carousel
- [ ] 2.3.3 Latest posts feed
- [ ] 2.3.4 Category chips (horizontal scroll)
- [ ] 2.3.5 Popular authors strip
- [ ] 2.3.6 Newsletter signup widget

---

## Phase 3 — Blog (Public)

### 3.1 Post listing
- [ ] 3.1.1 `blog/index.astro` — paginated post grid (mobile: single column; desktop: multi)
- [ ] 3.1.2 Filter by category, tag, author
- [ ] 3.1.3 Sort by latest, popular, featured
- [ ] 3.1.4 Search bar (full-text via Lightbase search endpoint)
- [ ] 3.1.5 Post card component (cover, title, excerpt, author, date, reading time, views)

### 3.2 Post reading
- [ ] 3.2.1 `blog/[slug].astro` — full article render
- [ ] 3.2.2 Article header (title, author, date, reading time, category, tags)
- [ ] 3.2.3 Cover image with alt
- [ ] 3.2.4 Content renderer (markdown/HTML → styled, code blocks, blockquotes, images)
- [ ] 3.2.5 Table of contents (sticky on desktop)
- [ ] 3.2.6 Reading progress bar
- [ ] 3.2.7 Author bio card
- [ ] 3.2.8 Related posts
- [ ] 3.2.9 Share actions (copy link, native share API)
- [ ] 3.2.10 View counter increment (server-side, idempotent per session)

### 3.3 Categories & tags
- [ ] 3.3.1 `category/[slug].astro` — posts by category
- [ ] 3.3.2 `tag/[slug].astro` — posts by tag
- [ ] 3.3.3 `authors/[slug].astro` — author profile + their posts

---

## Phase 4 — Authentication

### 4.1 Server-side auth
- [ ] 4.1.1 Create `src/lib/auth.ts` — password hashing (argon2/bcrypt), session management
- [ ] 4.1.2 Create `src/lib/session.ts` — cookie-based sessions, expiry, refresh
- [ ] 4.1.3 Create `src/lib/middleware.ts` — Astro middleware for auth context + route protection
- [ ] 4.1.4 Rate limiter (in-memory, per-IP for auth endpoints)

### 4.2 Auth pages
- [ ] 4.2.1 `auth/login.astro` — login form (email + password)
- [ ] 4.2.2 `auth/signup.astro` — signup form (username, email, password, confirm)
- [ ] 4.2.3 `auth/forgot.astro` — password reset request
- [ ] 4.2.4 `auth/reset.astro` — password reset form (token-verified)
- [ ] 4.2.5 `auth/verify.astro` — email verification landing

### 4.3 Auth API
- [ ] 4.3.1 `POST /api/auth/signup` — create user, hash password, send verification
- [ ] 4.3.2 `POST /api/auth/login` — verify credentials, create session, set cookie
- [ ] 4.3.3 `POST /api/auth/logout` — revoke session, clear cookie
- [ ] 4.3.4 `POST /api/auth/forgot` — generate reset token
- [ ] 4.3.5 `POST /api/auth/reset` — verify token, update password
- [ ] 4.3.6 `GET /api/auth/me` — current user from session
- [ ] 4.3.7 CSRF token endpoint + enforcement

---

## Phase 5 — User Features

### 5.1 Profile
- [ ] 5.1.1 `account/index.astro` — profile overview (stats, recent activity)
- [ ] 5.1.2 `account/profile.astro` — edit display name, bio, avatar
- [ ] 5.1.3 `account/settings.astro` — email, password change, preferences
- [ ] 5.1.4 Avatar upload (via Lightbase storage)

### 5.2 Bookmarks & likes
- [ ] 5.2.1 `account/bookmarks.astro` — saved posts
- [ ] 5.2.2 `POST /api/bookmarks/toggle` — toggle bookmark
- [ ] 5.2.3 `POST /api/likes/toggle` — toggle like
- [ ] 5.2.4 Like/bookmark button component (optimistic, React island)

### 5.3 Comments
- [ ] 5.3.1 Comments list component (threaded, pagination)
- [ ] 5.3.2 Comment form (authenticated, rate-limited)
- [ ] 5.3.3 `POST /api/comments` — create comment
- [ ] 5.3.4 Comment moderation status (pending → approved)

---

## Phase 6 — Admin Dashboard

### 6.1 Admin shell
- [ ] 6.1.1 `admin/_layout.astro` — admin nav (sidebar on desktop, bottom on mobile)
- [ ] 6.1.2 Admin auth guard (role: admin/editor)
- [ ] 6.1.3 Admin header (search, notifications, user menu)

### 6.2 Dashboard
- [ ] 6.2.1 `admin/index.astro` — overview stats (posts, views, users, comments)
- [ ] 6.2.2 Recent activity feed
- [ ] 6.2.3 Quick actions panel

### 6.3 Posts management
- [ ] 6.3.1 `admin/posts/index.astro` — posts table (search, filter, sort, paginate)
- [ ] 6.3.2 `admin/posts/new.astro` — post editor (title, slug, excerpt, content, cover, status)
- [ ] 6.3.3 `admin/posts/[id]/edit.astro` — edit existing post
- [ ] 6.3.4 Rich text editor (React island — contenteditable-based, no external emoji deps)
- [ ] 6.3.5 Auto-save drafts
- [ ] 6.3.6 Publish/unpublish/archive actions
- [ ] 6.3.7 Bulk actions (delete, publish, feature)

### 6.4 Content CMS
- [ ] 6.4.1 `admin/categories.astro` — CRUD categories
- [ ] 6.4.2 `admin/tags.astro` — CRUD tags
- [ ] 6.4.3 `admin/authors.astro` — CRUD author profiles
- [ ] 6.4.4 `admin/pages.astro` — CMS pages CRUD
- [ ] 6.4.5 `admin/docs.astro` — documentation CRUD
- [ ] 6.4.6 `admin/faq.astro` — FAQ items CRUD
- [ ] 6.4.7 `admin/media.astro` — media library (upload, browse, delete)

### 6.5 User management
- [ ] 6.5.1 `admin/users.astro` — users table (role, status, search)
- [ ] 6.5.2 Role assignment (promote/demote)
- [ ] 6.5.3 Suspend/ban/activate
- [ ] 6.5.4 `admin/comments.astro` — comment moderation queue

### 6.6 Platform settings
- [ ] 6.6.1 `admin/settings.astro` — general settings (site name, description, logo)
- [ ] 6.6.2 `admin/settings/appearance.astro` — theme defaults, branding
- [ ] 6.6.3 `admin/settings/security.astro` — rate limits, session config
- [ ] 6.6.4 `admin/audit.astro` — audit log viewer
- [ ] 6.6.5 `admin/messages.astro` — contact message inbox

---

## Phase 7 — CMS Public Pages

- [ ] 7.1 `docs/index.astro` + `docs/[slug].astro` — documentation reader
- [ ] 7.2 `faq.astro` — FAQ accordion (category-grouped, searchable)
- [ ] 7.3 `about.astro` — about page (CMS-driven)
- [ ] 7.4 `contact.astro` — contact form (POST to messages collection)
- [ ] 7.5 `privacy.astro`, `terms.astro` — legal pages (CMS-driven)
- [ ] 7.6 Dynamic page renderer `[slug].astro` for CMS pages

---

## Phase 8 — Security Hardening

- [ ] 8.1 CSP header (script-src, style-src, img-src, connect-src)
- [ ] 8.2 HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy
- [ ] 8.3 CSRF tokens on all state-changing forms/APIs
- [ ] 8.4 Rate limiting (auth endpoints, comments, search)
- [ ] 8.5 Input sanitisation (XSS prevention on all user content)
- [ ] 8.6 Argon2id password hashing
- [ ] 8.7 Session expiry + idle timeout + concurrent session limit
- [ ] 8.8 Role-based access control on every admin route + API
- [ ] 8.9 Audit logging for all admin actions
- [ ] 8.10 Bot protection on signup (honeypot + timing)

---

## Phase 9 — Battle Testing & QA

- [ ] 9.1 Agent Browser: verify home page renders, theme toggle works
- [ ] 9.2 Agent Browser: verify blog listing → post reading flow
- [ ] 9.3 Agent Browser: verify signup → login → logout flow
- [ ] 9.4 Agent Browser: verify bookmark/like/comment flows
- [ ] 9.5 Agent Browser: verify admin login → post CRUD
- [ ] 9.6 Agent Browser: verify CMS pages render
- [ ] 9.7 Agent Browser: verify mobile layout (bottom nav, safe areas)
- [ ] 9.8 Agent Browser: verify dark mode across all pages
- [ ] 9.9 Verify sticky footer on short + long pages
- [ ] 9.10 Verify security headers present
- [ ] 9.11 Verify rate limiting triggers on brute-force
- [ ] 9.12 Verify XSS payloads are neutralised

---

## Phase 10 — Production Polish

- [ ] 10.1 SEO: meta tags, Open Graph, Twitter cards, sitemap, robots.txt
- [ ] 10.2 Performance: image optimisation, lazy loading, prefetch
- [ ] 10.3 Accessibility audit (keyboard, screen reader, contrast)
- [ ] 10.4 Error pages (404, 500) with on-brand design
- [ ] 10.5 Loading states (skeletons, spinners) everywhere
- [ ] 10.6 Empty states (no posts, no results, no bookmarks)
- [ ] 10.7 Offline / network-error handling
- [ ] 10.8 Final commit + push + hash verification

---

_Last updated: Phase 1 complete. Proceeding to Phase 2._
