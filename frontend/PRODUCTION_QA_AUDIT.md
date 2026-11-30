# Production QA Audit — Birr Tech Blog

> Comprehensive production readiness audit. Every item must be verified and
> marked complete before the platform is considered production-ready.

Legend: `[ ]` pending · `[~]` in progress · `[x]` done · `[!]` blocked

---

## 1. Security Audit

### 1.1 Authentication & Session Security
- [ ] 1.1.1 Verify password hashing uses scrypt (Node crypto) with 32-byte salt
- [ ] 1.1.2 Verify legacy pbkdf2$ hashes can still be verified (backward compat)
- [ ] 1.1.3 Verify session tokens are 32-byte cryptographically random
- [ ] 1.1.4 Verify session cookies are HttpOnly, SameSite=lax
- [ ] 1.1.5 Verify session expiry (30 days) is enforced server-side
- [ ] 1.1.6 Verify revoked sessions are rejected
- [ ] 1.1.7 Verify brute-force protection (5 attempts, 15-min lockout)
- [ ] 1.1.8 Verify timing-safe password comparison (no timing oracle)
- [ ] 1.1.9 Verify login does not reveal whether email exists (same error for invalid email vs invalid password)
- [ ] 1.1.10 Verify password reset tokens expire (1 hour)
- [ ] 1.1.11 Verify password reset revokes all existing sessions
- [ ] 1.1.12 Verify passwordHash is never returned in any API response

### 1.2 Authorization
- [ ] 1.2.1 Verify every admin page checks auth (redirect to /404 if unauthorized)
- [ ] 1.2.2 Verify every admin API checks auth (return 403 if unauthorized)
- [ ] 1.2.3 Verify role hierarchy: reader < author < editor < admin
- [ ] 1.2.4 Verify canEdit() gates post creation/editing
- [ ] 1.2.5 Verify canModerate() gates comment moderation
- [ ] 1.2.6 Verify isAdmin() gates settings, audit log, user management
- [ ] 1.2.7 Verify user can only edit their own bookmarks/likes
- [ ] 1.2.8 Verify user cannot change their own role
- [ ] 1.2.9 Verify no IDOR vulnerabilities (user A cannot access user B's data)

### 1.3 Input Validation & Injection Prevention
- [ ] 1.3.1 Verify all API endpoints validate input (required fields, types, lengths)
- [ ] 1.3.2 Verify email format validation on signup
- [ ] 1.3.3 Verify username format validation (3-30 chars, alphanumeric + underscore)
- [ ] 1.3.4 Verify password minimum length (8 chars)
- [ ] 1.3.5 Verify post content length limits
- [ ] 1.3.6 Verify comment length limits (3-2000 chars)
- [ ] 1.3.7 Verify contact form length limits
- [ ] 1.3.8 Verify markdown rendering sanitizes XSS (script tags, event handlers, javascript: URLs)
- [ ] 1.3.9 Verify no SQL injection (all queries use parameterized/Lightbase API)
- [ ] 1.3.10 Verify honeypot field on contact form blocks bots

### 1.4 HTTP Security Headers
- [ ] 1.4.1 Verify Content-Security-Policy header on all responses
- [ ] 1.4.2 Verify X-Frame-Options: DENY on all responses
- [ ] 1.4.3 Verify X-Content-Type-Options: nosniff on all responses
- [ ] 1.4.4 Verify Referrer-Policy: strict-origin-when-cross-origin
- [ ] 1.4.5 Verify Permissions-Policy restricts camera, microphone, geolocation
- [ ] 1.4.6 Verify HSTS header on HTTPS responses
- [ ] 1.4.7 Verify no sensitive headers leaked (X-Powered-By, etc.)

### 1.5 Rate Limiting
- [ ] 1.5.1 Verify login rate limit (10/min per IP)
- [ ] 1.5.2 Verify signup rate limit (5/min per IP)
- [ ] 1.5.3 Verify comment rate limit (10/min per IP)
- [ ] 1.5.4 Verify contact form rate limit (5/min per IP)
- [ ] 1.5.5 Verify 429 response includes Retry-After header
- [ ] 1.5.6 Verify rate limit resets after window expires

### 1.6 CSRF & Cookie Security
- [ ] 1.6.1 Verify SameSite=lax on session cookie prevents CSRF
- [ ] 1.6.2 Verify state-changing APIs require POST/PATCH/DELETE (not GET)
- [ ] 1.6.3 Verify API endpoints check Content-Type header (blocks form-based CSRF)

---

## 2. Functional Audit

### 2.1 Authentication Flows
- [ ] 2.1.1 Verify signup creates user with scrypt-hashed password
- [ ] 2.1.2 Verify signup auto-logs-in the user (sets session cookie)
- [ ] 2.1.3 Verify signup rejects duplicate email
- [ ] 2.1.4 Verify signup rejects duplicate username
- [ ] 2.1.5 Verify login with correct credentials succeeds
- [ ] 2.1.6 Verify login with wrong password fails (generic error)
- [ ] 2.1.7 Verify login with non-existent email fails (same generic error)
- [ ] 2.1.8 Verify logout revokes session and clears cookie
- [ ] 2.1.9 Verify forgot-password flow generates reset token
- [ ] 2.1.10 Verify password reset works with valid token
- [ ] 2.1.11 Verify password reset rejects expired tokens
- [ ] 2.1.12 Verify password reset rejects already-used tokens

### 2.2 Blog Reading
- [ ] 2.2.1 Verify home page displays featured posts
- [ ] 2.2.2 Verify home page displays latest posts
- [ ] 2.2.3 Verify home page displays categories
- [ ] 2.2.4 Verify blog listing shows all published posts
- [ ] 2.2.5 Verify blog search returns relevant results
- [ ] 2.2.6 Verify blog filter by category works
- [ ] 2.2.7 Verify blog sort (latest, popular, featured) works
- [ ] 2.2.8 Verify blog pagination works
- [ ] 2.2.9 Verify post detail page renders markdown content
- [ ] 2.2.10 Verify post detail shows author, date, reading time
- [ ] 2.2.11 Verify post detail shows related posts
- [ ] 2.2.12 Verify view counter increments on post visit
- [ ] 2.2.13 Verify draft posts are not visible publicly
- [ ] 2.2.14 Verify archived posts are not visible publicly
- [ ] 2.2.15 Verify category page shows posts in that category
- [ ] 2.2.16 Verify tag page shows posts with that tag
- [ ] 2.2.17 Verify author page shows posts by that author
- [ ] 2.2.18 Verify 404 for non-existent post slug

### 2.3 User Interactions
- [ ] 2.3.1 Verify like button toggles like (authenticated)
- [ ] 2.3.2 Verify like button redirects to login (unauthenticated)
- [ ] 2.3.3 Verify like count updates optimistically
- [ ] 2.3.4 Verify bookmark button toggles bookmark (authenticated)
- [ ] 2.3.5 Verify bookmark button redirects to login (unauthenticated)
- [ ] 2.3.6 Verify comment submission works (authenticated)
- [ ] 2.3.7 Verify comment requires authentication
- [ ] 2.3.8 Verify comments are moderated (pending status)
- [ ] 2.3.9 Verify approved comments display on post
- [ ] 2.3.10 Verify share (copy link) works
- [ ] 2.3.11 Verify share (native share API) works on mobile

### 2.4 Account Management
- [ ] 2.4.1 Verify account page shows profile info
- [ ] 2.4.2 Verify account page shows stats
- [ ] 2.4.3 Verify bookmarks page shows saved posts
- [ ] 2.4.4 Verify user can update display name
- [ ] 2.4.5 Verify user can update bio
- [ ] 2.4.6 Verify user can change password
- [ ] 2.4.7 Verify user can update email
- [ ] 2.4.8 Verify old password required for password change

### 2.5 Admin Dashboard
- [ ] 2.5.1 Verify admin dashboard shows correct stats
- [ ] 2.5.2 Verify admin can create post
- [ ] 2.5.3 Verify admin can edit post
- [ ] 2.5.4 Verify admin can delete post
- [ ] 2.5.5 Verify admin can publish/unpublish post
- [ ] 2.5.6 Verify admin can feature/unfeature post
- [ ] 2.5.7 Verify admin can manage categories (CRUD)
- [ ] 2.5.8 Verify admin can manage tags (CRUD)
- [ ] 2.5.9 Verify admin can manage authors (CRUD)
- [ ] 2.5.10 Verify admin can manage pages (CRUD)
- [ ] 2.5.11 Verify admin can manage docs (CRUD)
- [ ] 2.5.12 Verify admin can manage FAQ (CRUD)
- [ ] 2.5.13 Verify admin can manage users (role, status)
- [ ] 2.5.14 Verify admin can moderate comments (approve, reject, spam)
- [ ] 2.5.15 Verify admin can view/manage contact messages
- [ ] 2.5.16 Verify admin can edit settings
- [ ] 2.5.17 Verify admin can view audit log
- [ ] 2.5.18 Verify post editor auto-generates slug from title
- [ ] 2.5.19 Verify post editor live preview works
- [ ] 2.5.20 Verify post editor auto-saves drafts

### 2.6 CMS Pages
- [ ] 2.6.1 Verify docs listing page renders
- [ ] 2.6.2 Verify docs detail page renders markdown
- [ ] 2.6.3 Verify FAQ page renders with accordion
- [ ] 2.6.4 Verify FAQ accordion expands/collapses
- [ ] 2.6.5 Verify contact form submits successfully
- [ ] 2.6.6 Verify contact form validates required fields
- [ ] 2.6.7 Verify contact form honeypot blocks bots
- [ ] 2.6.8 Verify about page renders
- [ ] 2.6.9 Verify privacy page renders
- [ ] 2.6.10 Verify terms page renders
- [ ] 2.6.11 Verify newsletter signup works
- [ ] 2.6.12 Verify newsletter unsubscribe works

---

## 3. UI/UX Audit

### 3.1 Responsive Design
- [ ] 3.1.1 Verify mobile layout (320px) — all pages
- [ ] 3.1.2 Verify tablet layout (768px) — all pages
- [ ] 3.1.3 Verify desktop layout (1280px) — all pages
- [ ] 3.1.4 Verify bottom navigation on mobile
- [ ] 3.1.5 Verify sidebar navigation on desktop (admin)
- [ ] 3.1.6 Verify no horizontal scroll on any page
- [ ] 3.1.7 Verify touch targets >= 44px on mobile
- [ ] 3.1.8 Verify safe-area insets on mobile (notch, home indicator)

### 3.2 Theme & Branding
- [ ] 3.2.1 Verify light mode is default
- [ ] 3.2.2 Verify dark mode toggle works
- [ ] 3.2.3 Verify dark mode persists across page reloads
- [ ] 3.2.4 Verify no flash of wrong theme on load (FOUC)
- [ ] 3.2.5 Verify theme toggle in all header areas (public + admin)
- [ ] 3.2.6 Verify brand colors (#05B34D, #F2B91C, #181F25, #E9FBF1, #FFFFFF)
- [ ] 3.2.7 Verify no indigo or blue as primary colors
- [ ] 3.2.8 Verify no emojis or icon graphics used

### 3.3 Loading & Error States
- [ ] 3.3.1 Verify loading spinners on async buttons
- [ ] 3.3.2 Verify skeleton loaders on content areas (where applicable)
- [ ] 3.3.3 Verify error messages are clear and actionable
- [ ] 3.3.4 Verify empty states for no posts, no results, no bookmarks
- [ ] 3.3.5 Verify form validation errors display inline
- [ ] 3.3.6 Verify 404 page renders with branded design
- [ ] 3.3.7 Verify 500 page renders with branded design
- [ ] 3.3.8 Verify toast notifications for user actions (where applicable)

### 3.4 Sticky Footer
- [ ] 3.4.1 Verify footer sticks to bottom on short pages
- [ ] 3.4.2 Verify footer is pushed down on long pages
- [ ] 3.4.3 Verify no floating gap below footer
- [ ] 3.4.4 Verify footer does not overlap content

---

## 4. Accessibility Audit

- [ ] 4.1 Verify semantic HTML (main, header, nav, footer, article, section)
- [ ] 4.2 Verify skip-to-content link present
- [ ] 4.3 Verify all interactive elements keyboard accessible
- [ ] 4.4 Verify focus-visible outlines on all focusable elements
- [ ] 4.5 Verify ARIA labels on icon-only buttons
- [ ] 4.6 Verify form labels associated with inputs
- [ ] 4.7 Verify error messages have aria-invalid and aria-describedby
- [ ] 4.8 Verify heading hierarchy (h1 > h2 > h3, no skipped levels)
- [ ] 4.9 Verify color contrast meets WCAG AA (4.5:1 text, 3:1 large text)
- [ ] 4.10 Verify alt text on all images
- [ ] 4.11 Verify reduced-motion media query respected
- [ ] 4.12 Verify screen reader only content where needed (sr-only)

---

## 5. SEO Audit

- [ ] 5.1 Verify title tags on all pages (unique, descriptive)
- [ ] 5.2 Verify meta description on all pages
- [ ] 5.3 Verify canonical URLs
- [ ] 5.4 Verify Open Graph tags (og:title, og:description, og:image, og:url)
- [ ] 5.5 Verify Twitter card tags
- [ ] 5.6 Verify sitemap.xml is valid and includes all public pages
- [ ] 5.7 Verify robots.txt allows public, blocks admin/account/api
- [ ] 5.8 Verify noindex on admin pages
- [ ] 5.9 Verify noindex on auth pages (login, signup)
- [ ] 5.10 Verify structured data (Article schema) on blog posts

---

## 6. Performance Audit

- [ ] 6.1 Verify page load time < 3s on home page
- [ ] 6.2 Verify page load time < 3s on blog listing
- [ ] 6.3 Verify page load time < 3s on post detail
- [ ] 6.4 Verify images use lazy loading
- [ ] 6.5 Verify no render-blocking resources
- [ ] 6.6 Verify CSS is minimal and scoped (Tailwind)
- [ ] 6.7 Verify JavaScript bundles are small (React islands only)
- [ ] 6.8 Verify database queries are efficient (select only needed fields)

---

## 7. New Features to Implement

### 7.1 Password Reset Flow
- [ ] 7.1.1 Create forgot-password page (email input)
- [ ] 7.1.2 Create forgot-password API (generate reset token, store in user record)
- [ ] 7.1.3 Create reset-password page (token-verified, new password input)
- [ ] 7.1.4 Create reset-password API (verify token, update password, revoke sessions)
- [ ] 7.1.5 Add forgot-password link on login page

### 7.2 Account Settings
- [ ] 7.2.1 Create account/settings page (profile editing form)
- [ ] 7.2.2 Create profile update API (display name, bio)
- [ ] 7.2.3 Create password change API (requires old password)
- [ ] 7.2.4 Create email change API (requires password verification)
- [ ] 7.2.5 Add settings link in account page and header

### 7.3 Admin Comment Moderation Actions
- [ ] 7.3.1 Verify comments API supports PATCH status (approve/reject/spam)
- [ ] 7.3.2 Verify admin comments page has action buttons
- [ ] 7.3.3 Verify approving a comment makes it visible on the post
- [ ] 7.3.4 Verify post comment count updates on approve/reject

### 7.4 Newsletter Unsubscribe
- [ ] 7.4.1 Create unsubscribe page (token-verified)
- [ ] 7.4.2 Create unsubscribe API (update subscriber status)
- [ ] 7.4.3 Add unsubscribe link in newsletter (future email integration)

### 7.5 Reading Progress
- [ ] 7.5.1 Add reading progress bar on blog post pages
- [ ] 7.5.2 Verify progress bar tracks scroll position
- [ ] 7.5.3 Verify progress bar is accessible (aria-valuenow)

### 7.6 Admin Message Detail View
- [ ] 7.6.1 Verify admin can view full message content
- [ ] 7.6.2 Verify admin can mark message as read/replied/archived
- [ ] 7.6.3 Verify message status updates persist

### 7.7 Post Preview (Public View from Admin)
- [ ] 7.7.1 Verify "View post" link opens published post in new tab
- [ ] 7.7.2 Verify draft posts show preview option (admin only)

---

## 8. Production Deployment Readiness

- [ ] 8.1 Verify npm install works (no bun dependency)
- [ ] 8.2 Verify npm run build succeeds
- [ ] 8.3 Verify npm run db:push works (tsx)
- [ ] 8.4 Verify npm run db:seed works (tsx)
- [ ] 8.5 Verify no bun-specific APIs in code
- [ ] 8.6 Verify .env.example has all required variables
- [ ] 8.7 Verify .gitignore excludes .env
- [ ] 8.8 Verify package-lock.json is committed
- [ ] 8.9 Verify node engine requirement specified (>= 20)
- [ ] 8.10 Verify no hardcoded localhost URLs in production code
- [ ] 8.11 Verify error handling doesn't leak stack traces in production
- [ ] 8.12 Verify console.log statements removed from production code

---

_Last updated: initial audit. All items pending verification._
