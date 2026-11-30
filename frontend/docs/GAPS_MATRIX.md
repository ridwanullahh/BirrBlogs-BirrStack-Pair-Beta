Bismillah Ar-Rahman Ar-Raheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu lasharikalaHu, wa ash-hadu anna Muhammadan Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

---

# HalalBlogStarter — Feature Gaps Matrix (Task HB-AUDIT)

Line-by-line audit of the current codebase against every capability bullet in `More Features.md` (sections 1.1–1.14 admin/content, 2.1–2.8 reader UX, section 3 cross-cutting). Research-only task: no source code was modified.

**Totals: 157 capability bullets audited → 9 DONE · 50 PARTIAL · 97 MISSING · 1 OUT-OF-SCOPE (native mobile).**

Legend: **DONE** = implemented (file cited) · **PARTIAL** = some implementation, gap noted · **MISSING** = not implemented · **OUT-OF-SCOPE** = native mobile apps only.

Key codebase surfaces referenced below:
- Libs: `src/lib/lightbase.ts` (LB REST client), `auth.ts` (scrypt sessions), `session.ts`, `data.ts` (domain queries), `social.ts` (follows/notifications/history/trending), `markdown.ts` (marked + regex sanitizer), `security-headers.ts` + `headers.ts`, `audit.ts`, `utils.ts`
- Middleware: `src/middleware.ts` (session resolve, route guards, in-memory rate limit)
- Pages: `src/pages/**` (public blog, auth, account, docs/faq/contact, dynamic `[slug]`, admin 13 sections, ~30 API routes)
- Schema: `scripts/setup-collections.ts` (21 collections), seed: `scripts/seed.ts` (8 collections filled)

---

## 1. Admin & Content Management

### 1.1 Content Types & Authoring

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.1.1 | Multiple content types (posts, articles, pages, newsletters, podcasts, video, galleries, link posts, notes) | PARTIAL | Posts + CMS pages + docs + FAQ exist (`scripts/setup-collections.ts` posts/pages/docs/faq_items; `src/lib/data.ts`). No newsletter, podcast/audio, video, gallery, link-post, or microblog/notes types. |
| 1.1.2 | Rich block-based editor | MISSING | `src/components/PostEditor.tsx` is a plain Markdown `<textarea>` with Write/Preview tabs; no block model, no galleries/tables/callouts/buttons. |
| 1.1.3 | Markdown support + raw-HTML block option | PARTIAL | Markdown DONE server-side (`src/lib/markdown.ts`, marked + sanitizer). Raw-HTML block NOT available: `sanitizeHtml()` strips script/iframe/svg/etc., and there is no opt-in trusted-HTML block for power users. |
| 1.1.4 | Reusable content blocks/snippets | MISSING | No snippets collection, no UI. |
| 1.1.5 | Post templates for recurring formats | MISSING | No template entity; "new post" starts blank (`src/pages/admin/posts/new.astro`). |
| 1.1.6 | Draft/scheduled/published/archived states with visual indicators | PARTIAL | Draft/published/archived enum + status badges exist (posts schema; `PostEditor.tsx` select; `admin/posts/index.astro` filters). **Scheduled** state does not exist (no scheduledAt field, no future-publish mechanism). |
| 1.1.7 | Autosave + revision history with diff view and rollback | MISSING | `PostEditor.tsx` saves only on button click (no autosave); no revisions collection, no diff/rollback anywhere. |
| 1.1.8 | Co-authoring / multi-author posts with per-author byline | MISSING | `posts.authorId` is a single reference (`setup-collections.ts`); authors collection is a profile table, no post_authors join. |
| 1.1.9 | Internal editorial notes/comments on drafts (staff-only) | MISSING | No notes field/entity; admin edit page has none. |
| 1.1.10 | Content series/collections grouping with auto-linked navigation | PARTIAL | `series` collection IS defined (`setup-collections.ts`: title/slug/description/authorId/postIds/status) but is used by **zero** pages, zero lib wrappers, zero admin CRUD, and is not seeded — schema only. |
| 1.1.11 | Featured image, gallery, media-per-post with alt-text enforcement prompts | PARTIAL | Single `coverImage` + `coverAlt` fields and editor inputs (`PostEditor.tsx`); alt text is optional (no enforcement prompt); no galleries or per-post media picker. |
| 1.1.12 | Embeds support (video, social, maps, widgets) | MISSING | No embed handling; sanitizer strips iframe/object/embed (`src/lib/markdown.ts` DANGEROUS_TAGS). |
| 1.1.13 | Table of contents auto-generation from headings | MISSING | No TOC on `src/pages/blog/[slug].astro` (renders sanitized HTML directly). |
| 1.1.14 | Reading time auto-calculation | DONE | `readingTime()` in `src/lib/utils.ts`; applied at create (`src/pages/api/admin/posts.ts` line 48) and seed. |
| 1.1.15 | Content duplication/cloning | MISSING | No duplicate action in `admin/posts/index.astro` or posts API. |
| 1.1.16 | AI-assisted writing tools (outline, titles, meta, grammar, translation, alt-text) | MISSING | Nothing anywhere in src/. |
| 1.1.17 | Version comparison / compare-to-published preview | MISSING | No revision storage to compare. |

### 1.2 Taxonomy & Organization

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.2.1 | Hierarchical categories + flat tags | PARTIAL | Both exist with full CRUD (`api/admin/categories.ts`, `api/admin/tags.ts`) and public pages. `categories.parentId` field exists (`setup-collections.ts`) but nesting is never rendered or queried (flat in practice). |
| 1.2.2 | Custom taxonomies (topic/industry/format) | MISSING | Only categories + tags; no taxonomy entity. |
| 1.2.3 | Bulk re-categorization and tag-merge tools | MISSING | CRUD is per-item only (`src/components/CrudManager.tsx`). |
| 1.2.4 | Related-posts config (manual override + auto suggestion) | PARTIAL | Auto suggestion only — same categoryId, `getRelatedPosts()` in `src/lib/data.ts`. No manual override field. |
| 1.2.5 | Content pillars/hub pages that auto-aggregate | MISSING | No pillar concept. |
| 1.2.6 | Custom slug editor + redirect management on slug change | PARTIAL | Slug editor DONE (`PostEditor.tsx`, uniqueness check `api/admin/posts.ts`). Redirect management MISSING — changing a slug breaks old URLs. |
| 1.2.7 | Archive pages (category, tag, author, date) with customizable layout | PARTIAL | `category/[slug].astro`, `tag/[slug].astro`, `authors/[slug].astro` exist. Date archive MISSING; no layout options (tag page caps at 50, no pagination). |

### 1.3 Editorial Workflow

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.3.1 | Role-based permissions (Owner/Admin, Editor, Author, Contributor, Guest, Reviewer, Moderator) | PARTIAL | 4 roles implemented: reader/author/editor/admin; `canEdit/canModerate/isAdmin` in `src/lib/auth.ts`, guards in `src/middleware.ts` + every admin API. Contributor/Reviewer/Guest roles missing. |
| 1.3.2 | Editorial calendar (drag-and-drop scheduling view) | MISSING | No calendar; admin posts list is a table. |
| 1.3.3 | Submission → review → approve/reject workflow with comments | PARTIAL | Draft→published status flow + role gating exist, but no submit-for-review handoff, no reviewer comments, no reject state for content. |
| 1.3.4 | Scheduled publishing and scheduled unpublishing/expiry | MISSING | `publishedAt` set only at publish time (`api/admin/posts.ts`); no scheduler/cron in repo. |
| 1.3.5 | Content status pipeline customization | MISSING | Fixed enum `draft|published|archived` in schema. |
| 1.3.6 | Assignment and task tracking per post (writer/editor/designer, due dates) | MISSING | No assignment fields. |
| 1.3.7 | Notification triggers on status changes | MISSING | Notifications only exist for comments and follows (`src/lib/social.ts` types + `api/comments/index.ts`, `api/follow/toggle.ts`). No publish/approve notifications. |
| 1.3.8 | Style-guide/checklist enforcement before publish | MISSING | Publish works with empty excerpt/category/cover (no required-field gate). |

### 1.4 Media Library & Asset Management

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.4.1 | Centralized media library with folder/tag organization | PARTIAL | `media` collection defined (`setup-collections.ts`: name/path/url/mimeType/size/dimensions/alt/uploadedBy) but there is NO admin/media page and NO media API — while `src/layouts/AdminLayout.astro` links to `/admin/media`, a dead link. |
| 1.4.2 | Image editing tools (crop/resize/compress/alt/captions) | MISSING | No image processing anywhere (package.json has no sharp/etc.). |
| 1.4.3 | Bulk upload, bulk tagging, bulk alt-text editing | MISSING | |
| 1.4.4 | Automatic image optimization on upload | MISSING | |
| 1.4.5 | Video/audio hosting with transcript attachment | MISSING | |
| 1.4.6 | File/document library for downloadable resources | MISSING | `docs` collection is documentation content, not file downloads. |
| 1.4.7 | Stock image/AI image search inside editor | MISSING | Cover image is a raw URL input (`PostEditor.tsx`). |
| 1.4.8 | Usage tracker before media deletion | MISSING | |

### 1.5 SEO & Discoverability Tools

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.5.1 | Per-post SEO fields (meta title, description, canonical, focus keyword) | PARTIAL | `metaTitle`/`metaDescription` in schema + PostEditor SEO panel. Note: blog page uses metaTitle only as fallback (`blog/[slug].astro` passes `post.excerpt ?? post.metaDescription`); per-post canonical and focus keyword MISSING. |
| 1.5.2 | Real-time SEO scoring/checklist while writing | MISSING | |
| 1.5.3 | Auto XML sitemap with per-post inclusion/exclusion toggle | PARTIAL | `src/pages/sitemap.xml.ts` includes posts/categories/authors/pages/docs with lastmod. No per-post include/exclude flag. |
| 1.5.4 | Schema markup per content type (Article, FAQ, Review, HowTo, Recipe, Video) | PARTIAL | Article JSON-LD on `blog/[slug].astro` (lines 72-83). No FAQ schema on `/faq`, no other types. |
| 1.5.5 | OG/Twitter preview + custom social-share image per post | PARTIAL | OG/Twitter meta in `src/layouts/AppLayout.astro` + per-post `ogImage`/coverImage. No in-admin preview tool. |
| 1.5.6 | Redirect manager (301/302) with broken-link detection | MISSING | |
| 1.5.7 | Robots.txt and per-post noindex/nofollow controls | PARTIAL | `public/robots.txt` (blocks /admin /account /api /auth) + `noindex` prop on auth pages via `AppLayout`.astro. No per-post noindex control. |
| 1.5.8 | Internal linking suggestions while writing | MISSING | |
| 1.5.9 | Breadcrumb navigation configuration | MISSING | |
| 1.5.10 | Cornerstone/pillar content flagging | MISSING | (`featured` flag is editorial, not an SEO structure flag.) |

### 1.6 Comments & Community Moderation

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.6.1 | Native commenting with threaded replies | PARTIAL | Comments CRUD + approval flow exist (`api/comments/index.ts`, flat list on `blog/[slug].astro`). Schema has `parentId` and API accepts it, but the UI renders a FLAT list with no reply button/threading. |
| 1.6.2 | Moderation queue + keyword auto-moderation + spam filtering | PARTIAL | Queue DONE: `admin/comments/index.astro` + `api/admin/comments/[id].ts` (approve/reject/spam, audit-logged). Keyword auto-moderation and spam filtering MISSING; seeded `allow_comments`/`moderate_comments` settings are NOT enforced by the comments API. |
| 1.6.3 | Comment voting/reactions configuration | PARTIAL | `comments.likes` integer field exists in schema; no UI/API ever touches it. |
| 1.6.4 | Feature/pin top comments | MISSING | |
| 1.6.5 | Guest vs registered-member-only commenting toggle | PARTIAL | Member-only is hardcoded (`api/comments/index.ts` 401 without user); no guest mode, no toggle (settings key unused). |
| 1.6.6 | Comment reporting/flagging workflow | MISSING | |
| 1.6.7 | Bulk comment management (bulk approve/delete/spam) | MISSING | Actions are per-comment-card only. |

### 1.7 Monetization & Membership (Admin Side)

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.7.1 | Paywall/metered-access configuration | MISSING | No paywall concept anywhere. |
| 1.7.2 | Membership tiers with per-tier visibility | MISSING | |
| 1.7.3 | Paid newsletter tier management | MISSING | |
| 1.7.4 | Ad-slot management | MISSING | |
| 1.7.5 | Sponsored-post labeling/disclosure tools | MISSING | |
| 1.7.6 | Affiliate link management + click tracking | MISSING | |
| 1.7.7 | Tip jar / one-time donation button | MISSING | |
| 1.7.8 | Digital product/download sales on posts | MISSING | |
| 1.7.9 | Paywalled preview control (first N paragraphs) | MISSING | |

### 1.8 Newsletter & Email Publishing

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.8.1 | Newsletter composer synced from blog posts | MISSING | |
| 1.8.2 | Subscriber list management, segmentation, tagging | PARTIAL | `subscribers` collection + subscribe API (`api/subscribers.ts`) + token unsubscribe (page + API) + dashboard count in `admin/index.astro`. No admin subscriber list page, no segmentation/tagging. |
| 1.8.3 | Email campaign scheduling and automation sequences | MISSING | No email sending exists at all (see Email System section below). |
| 1.8.4 | Open/click analytics per campaign | MISSING | |
| 1.8.5 | Double opt-in and unsubscribe compliance | PARTIAL | Unsubscribe DONE (token-verified `unsubscribe.astro` + `api/subscribers/unsubscribe.ts`). Double opt-in MISSING (no confirmation email possible without an email system). |
| 1.8.6 | RSS-to-email automatic digest | MISSING | |

### 1.9 Design, Layout & Site Structure

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.9.1 | Theme/template customization (colors, fonts, layout) without code | PARTIAL | Key-value `settings` CRUD exists (`admin/settings/index.astro` + API) but only content strings (site_name, tagline…); colors/fonts are hard-coded in `src/styles/global.css`. |
| 1.9.2 | Homepage layout builder | MISSING | `index.astro` sections are hard-coded (hero, featured, trending, categories, latest, authors, newsletter). |
| 1.9.3 | Custom landing page builder for non-blog pages | PARTIAL | CMS pages CRUD (`admin/pages`) + dynamic renderer `[slug].astro` with showInNav/navOrder/meta fields — page content is Markdown, not a layout builder. |
| 1.9.4 | Navigation menu builder (multi-level, mega-menu) | PARTIAL | `pages.showInNav`/`navOrder` fields exist, but `Header.astro` navLinks and `Footer.astro` columns are HARD-CODED (footer "Categories/Authors/Search" all point to `/blog`); pages collection never drives either. |
| 1.9.5 | Widget/sidebar area management | MISSING | |
| 1.9.6 | Custom post-layout variants (magazine grid, list, gallery) | MISSING | `PostCard.astro` has featured/default only. |
| 1.9.7 | Dark mode theme toggle configuration | DONE | `ThemeToggle.tsx` island + no-flash init script in `BaseLayout.astro`/`AppLayout.astro` + `dark` tokens in `global.css`. |
| 1.9.8 | Custom 404 and maintenance-mode pages | PARTIAL | Branded `404.astro` + `500.astro` exist. Maintenance mode MISSING. |

### 1.10 Analytics & Reporting

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.10.1 | Built-in traffic dashboard (views, visitors, referrals, top posts) | PARTIAL | `admin/index.astro` shows counts (posts, users, comments, messages, subscribers, total views aggregation is limited); no unique visitors, no referral sources, no top-posts ranking view. |
| 1.10.2 | Content performance analytics (scroll depth, read time, bounce) | MISSING | `reading_history.progress` is captured (`social.ts`) but never reported. |
| 1.10.3 | Author performance dashboard | MISSING | |
| 1.10.4 | Search-term analytics | MISSING | Queries are not logged anywhere. |
| 1.10.5 | Newsletter/subscriber growth analytics | MISSING | |
| 1.10.6 | Conversion tracking | MISSING | |
| 1.10.7 | Custom report builder + scheduled export | MISSING | |
| 1.10.8 | A/B testing (headlines, images, CTAs) | MISSING | |

### 1.11 Search (Admin-Configured)

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.11.1 | Site search with weighting rules (title/body/tags) | MISSING | `searchPosts()` in `data.ts` fetches 200 posts and substring-filters title/excerpt/content in memory; no weighting, no index use. |
| 1.11.2 | Search synonym/redirect rules | MISSING | |
| 1.11.3 | "No results" page customization with suggested content | PARTIAL | `EmptyState` with "Clear filters" on `/blog`; no admin customization and no suggested-content rail. |

### 1.12 Security, Compliance & Backup

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.12.1 | 2FA for staff accounts | MISSING | No TOTP/MFA anywhere. |
| 1.12.2 | Full audit log of content and settings changes | DONE | `src/lib/audit.ts` writes `audit_logs` (actor/action/resource/details/ip/status); admin viewer `admin/audit/index.astro`; admin APIs call `recordAudit`. |
| 1.12.3 | Automated backups with restore points | MISSING | |
| 1.12.4 | GDPR tools: cookie consent config, data export/delete handling | MISSING | No cookie banner, no account data export, no delete-account endpoint (only profile/password APIs). |
| 1.12.5 | Content licensing/copyright notice per post | MISSING | Global terms page only. |
| 1.12.6 | Plagiarism/duplicate-content checking | MISSING | |
| 1.12.7 | Legal page templates with versioning | PARTIAL | Privacy/Terms/About seeded as CMS pages (`seed.ts`) and editable; no versioning, no disclosure template. |

### 1.13 Multi-language & Syndication

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.13.1 | Multi-language content management + language switcher | MISSING | |
| 1.13.2 | RSS/Atom feeds (site-wide, per-category, per-author) | MISSING | No feed endpoint exists — `sitemap.xml.ts` is the only XML output. |
| 1.13.3 | Auto-share to social platforms on publish | MISSING | |
| 1.13.4 | Canonical cross-posting support | MISSING | |

### 1.14 Extensibility

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 1.14.1 | Plugin/extension marketplace | MISSING | |
| 1.14.2 | Custom field/meta-field builder per content type | MISSING | Schema changes require editing `setup-collections.ts`. |
| 1.14.3 | Webhook/automation triggers on publish/comment/subscribe | MISSING | |
| 1.14.4 | Public API access toggle (API keys for owner integrations) | MISSING | All APIs are session-cookie guarded; no API keys. |

---

## 2. Reader / User Experience

### 2.1 Reading Experience

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 2.1.1 | Distraction-free reading + adjustable font size + dark/light | PARTIAL | Narrow `maxWidth="narrow"` article layout + dark/light toggle DONE. Adjustable font size/line-height MISSING. |
| 2.1.2 | Estimated reading time + scroll progress indicator | DONE | `readingMinutes` displayed and `#reading-progress` scroll bar with script in `blog/[slug].astro` (lines 86-88, 420-441). |
| 2.1.3 | TOC with jump-to-section on long articles | MISSING | |
| 2.1.4 | In-article highlighting and personal notes (members) | MISSING | |
| 2.1.5 | Text-to-speech / listen-to-article | MISSING | |
| 2.1.6 | Print-friendly / save-as-PDF view | MISSING | No print stylesheet. |
| 2.1.7 | Related-posts / "read next" at article end | DONE | `getRelatedPosts()` (`data.ts`) + Related articles grid in `blog/[slug].astro`. |
| 2.1.8 | Inline glossary/tooltip definitions | MISSING | |

### 2.2 Discovery & Navigation

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 2.2.1 | Full-site search with instant/live results and filters | PARTIAL | Server-rendered search on `/blog?q=` (`blog/index.astro` + `searchPosts`) with category filter and sort; full page reload (not instant/live), no tag/date/author filters. |
| 2.2.2 | Category and tag browsing pages sortable/filterable | PARTIAL | `category/[slug].astro` + `tag/[slug].astro` exist; no sort/filter/pagination on them (fixed limits 12/50). |
| 2.2.3 | Trending / most-popular posts widget | DONE | `getTrendingPosts()` in `social.ts` (7-day views+likes*3+comments*2 score) rendered as "Trending now" on `index.astro`; "Popular" sort on `/blog`. |
| 2.2.4 | "Editor's picks" / curated collections | PARTIAL | Featured flag + Featured section on home; curated collections would need the unused `series` collection. |
| 2.2.5 | Personalized "for you" feed from reading history | PARTIAL | Reading history IS recorded (`social.ts recordReading` on `blog/[slug].astro`) and shown in `/account/history`; no personalized recommendations/feed built from it. |
| 2.2.6 | Archive browsing by date/month/year | MISSING | |
| 2.2.7 | Author profile pages with bio and social links | PARTIAL | `authors/[slug].astro`: bio, role, post/follower counts, FollowButton DONE. `authors.socialLinks` field exists but is NOT rendered on the page. |

### 2.3 Engagement & Social Features

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 2.3.1 | Threaded comments with replies, reactions, @mention notifications | PARTIAL | Comment posting + approval + author notification DONE (`api/comments/index.ts` → `createNotification`). No reply/thread UI, no reactions UI, no @mention parsing (Notification type has `reply`/`mention` variants, never created). |
| 2.3.2 | Social sharing buttons (native sheet + platform-specific) | PARTIAL | Copy-link + `navigator.share` native sheet in `blog/[slug].astro` script; no platform-specific buttons (X/WhatsApp/Facebook). |
| 2.3.3 | Bookmark/"save for later" persistent reading list | DONE | `bookmarks` collection (unique user+post index), `api/bookmarks/toggle.ts`, optimistic `LikeBookmarkButtons.tsx`, `/account/bookmarks` page. |
| 2.3.4 | Follow-an-author / follow-a-category | PARTIAL | Follow author DONE (`follows` collection, `api/follow/toggle.ts` + notification + `FollowButton.tsx`). Follow category/tag MISSING. |
| 2.3.5 | Post reactions (emoji/like) beyond comments | PARTIAL | Like system DONE (toggle + counter). No emoji reaction set. |
| 2.3.6 | Highlight-and-share (quote sharing with attribution) | MISSING | |
| 2.3.7 | User-generated content submission (guest post pitch form) | MISSING | Generic contact form only (`contact.astro` + `api/contact.ts` with honeypot). |

### 2.4 Membership & Subscription Experience

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 2.4.1 | Free vs paid labeling with paywall preview | MISSING | |
| 2.4.2 | Self-service subscription management (upgrade/cancel, billing history) | MISSING | `/account/history` shows reading history, not billing. |
| 2.4.3 | Member-only content library/dashboard | PARTIAL | `/account` area exists (profile, bookmarks, history, stats) but no member-only CONTENT gating. |
| 2.4.4 | Gifting a subscription | MISSING | |
| 2.4.5 | Referral rewards | MISSING | |
| 2.4.6 | Newsletter preference center (topics/frequency) | MISSING | Only global subscribe/unsubscribe. |

### 2.5 Notifications & Re-engagement

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 2.5.1 | Email digest options (instant/daily/weekly per follow) | MISSING | Requires the (absent) email system. |
| 2.5.2 | Push notifications (web/mobile) | MISSING | No service worker. |
| 2.5.3 | Comment-reply and mention notifications | PARTIAL | In-app bell DONE (`NotificationBell.tsx`, `notifications.astro`, `api/notifications/index.ts` POST = mark-all-read, GET list). Comment-on-your-post notification DONE; reply/mention notifications MISSING; like events create NO notification (`api/likes/toggle.ts` does not call `createNotification`). |
| 2.5.4 | "You haven't finished reading" reminder | MISSING | progress is stored but never surfaced as a reminder. |

### 2.6 Mobile & Offline

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 2.6.1 | Fully responsive reading experience | DONE | Responsive Tailwind layouts, mobile `BottomNav.astro`, safe-area utilities (`global.css`: pt-safe, pb-safe-nav, tap). |
| 2.6.2 | PWA / installable app-like experience | MISSING | No `manifest.webmanifest`, no service worker, no PWA icons in `public/` (only `favicon.svg` + `robots.txt`). |
| 2.6.3 | Offline reading of saved articles | MISSING | |
| 2.6.4 | Native mobile app support (push, offline sync) | OUT-OF-SCOPE | Native mobile apps are out of scope for this audit per brief. |

### 2.7 Accessibility & Personalization

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 2.7.1 | Screen-reader friendly structure + keyboard navigation | PARTIAL | Skip link, semantic landmarks, aria-labels/current, focus styles in `global.css` (`src/layouts/BaseLayout.astro`). No formal WCAG audit; some icon-only controls unlabelled. |
| 2.7.2 | Adjustable contrast, font size, dyslexia-friendly font | MISSING | |
| 2.7.3 | Multi-language reading (auto-translate on demand) | MISSING | |
| 2.7.4 | Personal reading history + "continue where you left off" | PARTIAL | `/account/history` lists read posts (`api/history/index.ts` + `social.ts`); progress always recorded as 0 on view and there is no resume-position UI. |

### 2.8 Account & Support

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 2.8.1 | Simple registration/login including social login options | PARTIAL | Email/password auth complete: signup/login/logout/forgot/reset (`api/auth/*`, `auth.ts` scrypt + lockout + timing-safe compare). Social/OAuth login MISSING. |
| 2.8.2 | Profile management (avatar, bio, notification prefs, saved articles) | PARTIAL | Display name, bio, avatar URL (`api/account/profile.ts`), password change (`api/account/password.ts`), bookmarks page. Notification preferences MISSING; avatar is URL-paste only (no upload). |
| 2.8.3 | Self-service data export / delete request (privacy) | MISSING | |
| 2.8.4 | In-app help/FAQ and contact/support form | DONE | `/docs` + `/docs/[slug]`, `/faq` (accordion), `/contact` form → `messages` collection → `admin/messages` inbox with status workflow. |

---

## 3. Cross-Cutting Comprehensiveness

| # | Capability | Status | Evidence/Notes |
|---|---|---|---|
| 3.1 | SEO-by-default: structured metadata, sitemap inclusion, schema per content type | PARTIAL | Canonical/OG/Twitter in layouts, sitemap.xml, Article JSON-LD; missing per-post canonical/keyword, FAQ/other schema types, per-post sitemap toggles. |
| 3.2 | Performance-facing controls (image optimization, lazy-loading, caching toggles for admins) | PARTIAL | Some `loading="lazy"` images and `Cache-Control` on sitemap; no admin-facing toggles, no image pipeline, views increment is read-then-write (`data.ts incrementPostViews`). |
| 3.3 | Accessibility: WCAG-aligned templates, enforced alt-text prompts, keyboard-navigable UI | PARTIAL | Good semantic base + aria usage; alt text inputs exist but are NOT enforced (coverAlt optional in `PostEditor.tsx`), no audit. |
| 3.4 | Monetization flexibility (ads, memberships, paywalls, products, tips, affiliate) | MISSING | Nothing implemented (see 1.7). |
| 3.5 | AI Layer (writing assistance, personalized recommendations, auto-translation) | MISSING | |
| 3.6 | Trust & Safety: moderation tooling, spam prevention, sponsorship disclosure | PARTIAL | Comment moderation queue + audit log + contact honeypot + rate limiting DONE; no keyword spam filter, no disclosure tooling. |
| 3.7 | Analytics depth: traffic + content-quality (scroll depth, read time) reporting | MISSING | Only per-post `views` counter + dashboard counts; reading_history.progress data unused. |

---

## Email Sending System — VERIFICATION RESULT

**NO email sending system exists.**

- `package.json`: no `nodemailer`, no SMTP/Gmail/Resend/mail library. Dependencies are Astro/React/Tailwind/marked/clsx/cva/tailwind-merge only.
- `src/**`: zero matches for nodemailer/smtp/sendEmail/gmail/resend/postmark/mailgun. The only "email" code paths are:
  - `src/pages/api/auth/forgot.ts` — generates a reset token and returns it as `devToken` in the JSON response **in dev only**; comment on line 20: "In production, send the reset link via email here." → password reset is effectively unusable in production.
  - `src/pages/api/subscribers.ts` — stores subscriber emails in the `subscribers` collection; nothing is ever sent.
- `.env.example`: no SMTP_* / EMAIL_* variables (LIGHTBASE_*, APP_*, SESSION_SECRET only).
- Contrast: the Lightbase platform itself HAS an email system (Gmail API + templates, per the shared worklog / Lightbase API Doc sections 53) and the sibling Academy-LMS-Starter uses SMTP — HalalBlogStarter simply does not integrate any of it.
- Consequence: welcome emails, email verification (a `verifyToken` IS generated in `auth.ts createUser` but there is no verify page/endpoint), password-reset delivery, newsletters, digests, and double opt-in are all blocked on this one gap.

## Collections vs Seeds — VERIFICATION RESULT

`scripts/setup-collections.ts` defines **21 collections**:
`users, sessions, authors, categories, posts, tags, comments, likes, bookmarks, pages, docs, faq_items, settings, media, subscribers, audit_logs, messages, follows, reading_history, notifications, series`

`scripts/seed.ts` fills **8** of them:
`settings` (7 keys), `categories` (6), `authors` (2), `tags` (10), `posts` (6 real articles), `pages` (4: about/contact/privacy/terms), `docs` (3), `faq_items` (6).

**Not seeded (13):** `users` (notably: NO admin/author user is seeded — role promotion must be done by hand in Lightbase), `comments` (no sample discussion), `subscribers`, `media`, `series` (unused collection), `follows`, `likes`, `bookmarks`, `reading_history`, `notifications`, `sessions`, `audit_logs`, `messages` (the latter six are legitimately runtime-only). Materially missing seeds: **users (admin), comments, media, series**.

Also: denormalized counters `categories.postCount`, `tags.postCount`, `authors.postCount` are seeded as 0 and are NEVER updated by the post create/update APIs (`api/admin/posts.ts`), so counts shown on home/category chips stay 0 for new content.

## Repo Hygiene Issues (documented only — NOT removed, per brief)

1. **Both lockfiles committed:** `bun.lock` (143,663 bytes) AND `package-lock.json` (224,286 bytes) are present in the repo root. Project rules (shared worklog: "zero lockfiles" on other repos) require lockfiles removed — `bun.lock` especially is a leftover of the bun→npm migration recorded in `HalalBlogStarter/worklog.md`. `.gitignore` excludes neither. ACTION (for a later task, not this one): `git rm --cached bun.lock package-lock.json` + gitignore both, keep `npm install && npm run build` as the documented path.
2. **Dead admin nav link:** `src/layouts/AdminLayout.astro` links to `/admin/media`, but no `admin/media` page or API exists.
3. **Footer placeholders:** `Footer.astro` "Categories", "Authors", "Search" links all point to `/blog`; the promised newsletter footer form (TASKS 2.1.5) is absent.
4. **Unused settings:** seeded `allow_comments` / `moderate_comments` keys are never read by `api/comments/index.ts`.
5. **Unused env:** `SESSION_SECRET` and `LIGHTBASE_TENANT` in `.env.example` are referenced nowhere in code.
6. **Cookie hardening gap:** `session.ts` hardcodes `secure: false` (comment says "set true in production" but production sets nothing); rate limiter in `middleware.ts` is in-memory (lost on restart; no durable store).
7. **PRODUCTION_QA_AUDIT.md / TASKS.md** are all-unchecked checklists; the repo worklog claims phases complete — treat those checkboxes as unverified rather than claimed-complete features (this matrix is the authoritative audit).

---

## TOP PRIORITY GAPS (ordered: reader value first, then admin value; sketch references real collections/services)

1. **Email sending service (blocks ~10 other features).** Create `src/lib/email.ts` (nodemailer + `SMTP_HOST/PORT/USER/PASS/FROM` env, or Lightbase email API per doc section 53); wire into `api/auth/forgot.ts` (replace `devToken` path), `api/auth/signup.ts` (send verification), and a future newsletter sender reading the `subscribers` collection.
2. **Email verification flow.** `verifyToken` is already stored on signup (`auth.ts createUser`) — add `GET /auth/verify?token=` page + `api/auth/verify.ts` that flips `users.emailVerified`, and gate admin-authoring on it.
3. **RSS/Atom feeds.** Add `src/pages/rss.xml.ts` (+ `rss.xml?category=slug`, `?author=slug` params) reusing `getPublishedPosts/getPostsByCategory` from `src/lib/data.ts`; link it in `Header.astro` and `robots.txt`.
4. **PWA (manifest + service worker + icons).** Add `public/manifest.webmanifest`, minimal SW with cache-first for static assets, link in `BaseLayout.astro`; enables later offline bookmarks + push.
5. **Comment threading UI.** Schema/API already carry `parentId` — render nested replies in `blog/[slug].astro` (group by parentId, 2 levels) and add a per-comment "Reply" button that sets `parentId` on submit.
6. **Auto table of contents.** Parse `renderMarkdown(post.content)` output H2/H3 in `blog/[slug].astro`, inject ids + sticky "On this page" rail (desktop) / details block (mobile).
7. **Fix /admin/media: real media library.** Build `admin/media/index.astro` + `api/admin/media.ts` (list/upload/delete against the existing `media` collection, Alt + mime + size fields already defined) — kills the dead AdminLayout link and unblocks cover-image picking.
8. **Newsletter compose + send.** Admin page listing `subscribers` (status=subscribed) + "send post as email" reusing item 1's `sendEmail()`; log sends into a new `email_log` collection for compliance.
9. **Scheduled publishing.** Add `scheduledAt` to posts schema; a `src/pages/api/cron/publish.ts` (token-guarded, like the sibling LMS jobs) flips `status draft→published` when due; render-time guard also hides `publishedAt > now`.
10. **Adjustable reader typography.** Font-size/line-height control (A−/A+/serif toggle) persisted to `localStorage` and applied via a `data-reading` class in `blog/[slug].astro`.
11. **Tag/author/date filters + instant search on /blog.** Extend `blog/index.astro` params (`tag=`, `author=`, `from/to=`) and a debounced fetch to `api/search.ts` wrapping `searchPosts()`.
12. **Keyword auto-moderation + settings enforcement for comments.** Read `allow_comments`/`moderate_comments` settings in `api/comments/index.ts`; add a `banned_words` setting checked before insert (auto-`spam`).
13. **Like/mention notifications.** Call `createNotification` in `api/likes/toggle.ts` (type `like`); parse `@username` in comment content, resolve via `getUserByUsername`, insert `mention` notification (types already exist in `social.ts`).
14. **Bulk comment actions + guest-comment toggle.** Checkbox multi-select in `admin/comments/index.astro` posting an `action: bulk` payload to `api/admin/comments.ts`; honor a `guest_comments` setting when true by allowing name+email comments with `pending` status.
15. **Post duplication + revision snapshots.** "Duplicate" button in `admin/posts/index.astro` → POST copy with `slug + '-copy'`; new `post_revisions` collection written on each save with diff/rollback in the editor.
16. **Author page social links + counter maintenance.** Render `authors.socialLinks` icons in `authors/[slug].astro`; update `categories/tags/authors.postCount` inside `api/admin/posts.ts` on create/update/delete.
17. **Series/collections activation.** Admin CRUD + `series` field on posts + `/series/[slug].astro` with prev/next navigation (collection already provisioned).
18. **Date archives.** `/archive/[year]/[month].astro` + an archive index page driven by `publishedAt` groupings from `getPublishedPosts`.
19. **Breadcrumbs + BreadcrumbList/FAQ JSON-LD.** Breadcrumb component on post/category/tag/author pages; FAQPage schema on `faq.astro`; WebSite schema on home.
20. **Per-post SEO completion.** `canonicalUrl`, `focusKeyword`, `sitemapExclude`, `noindex` fields on posts + inputs in the PostEditor SEO panel; respect them in `AppLayout` and `sitemap.xml.ts`.
21. **Redirect manager.** New `redirects` collection (from/to/status); middleware checks it before routing with 301; auto-insert a redirect when a slug changes in `api/admin/posts/[id].ts`.
22. **Search analytics.** New `search_terms` collection written by the search endpoint; admin card showing top queries + zero-result queries.
23. **Analytics depth on the dashboard.** Views-over-time chart (aggregate posts.views by publishedAt), top posts table, referrer capture (`document.referrer` → new `page_views` collection), scroll-depth reporting from `reading_history.progress`.
24. **Account data export + delete (GDPR).** `api/account/export.ts` (JSON of user + comments + bookmarks + history) and `api/account/delete.ts` (soft-delete + revoke sessions via existing `revokeAllUserSessions`).
25. **Session management UI.** `/account/sessions` listing the `sessions` collection with per-row revoke (revoke helpers already exist in `auth.ts`).
26. **2FA (TOTP) for staff.** `totpSecret` on users (Lightbase `encrypted` field), enable/verify pages, required at login for editor/admin roles.
27. **Maintenance mode.** `maintenance_mode` setting checked in `middleware.ts` → 503 page for non-admins, using the existing settings service.
28. **Follow categories/tags + notification digests.** Generalize `follows` with an `entityType` field (author|category|tag); cron job builds daily/weekly digest emails from follows + new posts (needs item 1).
29. **Editorial calendar.** Month-grid admin view of posts by `publishedAt`/`scheduledAt` (once item 9 lands) with drag-to-reschedule via PATCH.
30. **Monetization foundation.** `membership_tiers` + `subscriptions` collections, per-post `tier` field, first-N-paragraph teaser with blur on `blog/[slug].astro`, checkout stub prepared for a BirrPay-style provider (pattern exists in the sibling platform).
31. **Multi-language scaffolding.** `locale` + `translationOf` fields on posts/pages, language switcher in `Header.astro`, `alternate` hreflang tags in `AppLayout`.
32. **Webhooks on publish/subscribe.** `webhooks` collection + HMAC-signed POST dispatcher called from the posts and subscribers APIs (audit-logged).

---

*Alhamdulillah — audit complete. No source code was modified; the only artifacts are this document and the shared worklog entry (Task HB-AUDIT).*

Bismillah Ar-Rahman Ar-Raheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu lasharikalaHu, wa ash-hadu anna Muhammadan Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
