// BirrBlogs Lightbase seeder — idempotent, honest (--dry-run supported). BismiLLAH.
// Ensures all 31 collections (30 domain + the durable mail outbox), then seeds:
// settings defaults, 4 categories, 2 authors (linked to the admin user), 4 tags,
// 6 REAL posts (2 members-access), 2 pages, 2 docs, 4 FAQ items, 2 membership
// tiers, the admin + editor users (BirrStack scrypt hashes), and a subscribers row.
import { randomUUID, randomBytes } from 'node:crypto';
import { hashPassword } from 'birrstack-server/dist/auth/password.js';
import { Lightbase } from 'birrstack-server';

const PREFIX = 'BIRRBLOGS';
const baseUrl = process.env[`${PREFIX}_LIGHTBASE_BASE_URL`] ?? process.env.FLEET_LIGHTBASE_BASE_URL
  ?? 'https://beta--lightbase-serve-betalight--skbggd426pg6.code.run';
const projectId = process.env[`${PREFIX}_LIGHTBASE_PROJECT_ID`] ?? 'birrblogs-beta';
const apiKey = process.env[`${PREFIX}_LIGHTBASE_API_KEY`] ?? '';

const DRY = process.argv.includes('--dry-run');
if (!apiKey && !DRY) {
  console.error('BIRRBLOGS_LIGHTBASE_API_KEY is required (no values printed).');
  process.exit(1);
}
const lb = DRY ? null : new Lightbase({ baseUrl, projectId, apiKey, allowPrivate: false });

const nowIso = () => new Date().toISOString();
const uid = () => randomUUID();
const token = (bytes = 32) => randomBytes(bytes).toString('hex');
const slug = (s) => String(s).toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 90);
const readingTime = (text) => Math.max(1, Math.ceil(String(text ?? '').trim().split(/\s+/).filter(Boolean).length / 200));

// ── the 31 collections (30 domain + durable mail outbox used by the kit mailer) ──
const SCHEMAS = [
  ['users', { email: 'email', username: 'string', passwordHash: 'string', displayName: 'string', role: 'string', status: 'string', emailVerified: 'boolean' }],
  ['sessions', { token: 'string', userId: 'string', expiresAt: 'datetime', revoked: 'boolean' }],
  ['authors', { name: 'string', slug: 'string', bio: 'string', postCount: 'number', userId: 'string' }],
  ['categories', { name: 'string', slug: 'string', description: 'string', color: 'string', sortOrder: 'number', postCount: 'number' }],
  ['posts', { title: 'string', slug: 'string', excerpt: 'string', content: 'text', status: 'string', featured: 'boolean', authorId: 'string', categoryId: 'string', tags: 'json', readingMinutes: 'number', views: 'number', likes: 'number', comments: 'number', publishedAt: 'datetime', access: 'string' }],
  ['tags', { name: 'string', slug: 'string', postCount: 'number' }],
  ['comments', { postId: 'string', authorName: 'string', authorId: 'string', content: 'text', status: 'string', parentId: 'string', likes: 'number' }],
  ['likes', { postId: 'string', userId: 'string' }],
  ['bookmarks', { userId: 'string', postId: 'string' }],
  ['pages', { title: 'string', slug: 'string', content: 'text', status: 'string', showInNav: 'boolean', navOrder: 'number' }],
  ['docs', { title: 'string', slug: 'string', category: 'string', section: 'string', content: 'text', order: 'number', status: 'string' }],
  ['faq_items', { question: 'string', answer: 'text', category: 'string', order: 'number', status: 'string' }],
  ['settings', { key: 'string', value: 'string', type: 'string', category: 'string', description: 'string' }],
  ['media', { name: 'string', path: 'string', url: 'string', mimeType: 'string', size: 'number', alt: 'string', uploadedBy: 'string' }],
  ['subscribers', { email: 'email', status: 'string', token: 'string', source: 'string' }],
  ['audit_logs', { actor: 'string', action: 'string', resource: 'string', resourceId: 'string', status: 'string' }],
  ['email_log', { to: 'email', subject: 'string', template: 'string', provider: 'string', status: 'string', correlationKey: 'string', sentAt: 'datetime' }],
  ['post_revisions', { postId: 'string', title: 'string', content: 'text', excerpt: 'string', editorId: 'string', note: 'string' }],
  ['redirects', { fromPath: 'string', toPath: 'string', kind: 'string', hits: 'number' }],
  ['messages', { name: 'string', email: 'email', subject: 'string', body: 'text', status: 'string' }],
  ['follows', { followerId: 'string', followingId: 'string', entityType: 'string', frequency: 'string' }],
  ['search_terms', { term: 'string', results: 'number', userId: 'string' }],
  ['email_opens', { openId: 'string', emailLogId: 'string', correlationKey: 'string', recipient: 'email', opens: 'number', lastOpenedAt: 'datetime' }],
  ['page_views', { postId: 'string', path: 'string', referrerHost: 'string', userId: 'string' }],
  ['membership_tiers', { name: 'string', slug: 'string', priceMonthly: 'number', currency: 'string', benefits: 'json', sortOrder: 'number', active: 'boolean' }],
  ['subscriptions', { userId: 'string', tierId: 'string', status: 'string', startedAt: 'datetime', currentPeriodEnd: 'datetime' }],
  ['reading_history', { userId: 'string', postId: 'string', readAt: 'datetime', progress: 'number' }],
  ['notifications', { userId: 'string', type: 'string', actorId: 'string', actorName: 'string', postId: 'string', postTitle: 'string', message: 'string', read: 'boolean' }],
  ['series', { title: 'string', slug: 'string', description: 'string', authorId: 'string', postIds: 'json', status: 'string' }],
  ['email_queue', { to: 'email', subject: 'string', html: 'text', text: 'text', template: 'string', correlationKey: 'string', status: 'string', attempts: 'number', nextAttemptAt: 'datetime' }],
  ['birrblogs_mail_outbox', { to: 'email', subject: 'string', html: 'text', text: 'text', app: 'string', status: 'string', attempts: 'number' }],
];

const seedDoc = (col, doc) => ({ col, doc: { uid: uid(), createdAt: nowIso(), updatedAt: nowIso(), ...doc } });

const daysAgoIso = (days, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000).toISOString();

function buildSeed(hashes) {
  const docs = [];
  const d = (col, doc) => docs.push(seedDoc(col, doc));

  // ── users (admin = owner directive; editor; both BirrStack scrypt hashes) ──
  d('users', {
    email: 'withridwanullah@gmail.com', username: 'withridwanullah',
    passwordHash: hashes.admin, displayName: 'Withridwanullah',
    bio: 'Founder and lead writer at Birr Tech Blog.',
    role: 'admin', status: 'active', emailVerified: true, loginAttempts: 0,
    socialLinks: {},
  });
  d('users', {
    email: 'editor@example.com', username: 'editor',
    passwordHash: hashes.editor, displayName: 'Blog Editor',
    bio: 'Editorial desk — reviews, tutorials, and news.',
    role: 'editor', status: 'active', emailVerified: true, loginAttempts: 0,
    socialLinks: {},
  });

  // ── settings defaults (original settings registry contract: value stored as string) ──
  const settings = [
    ['site_name', 'Birr Tech Blog', 'string', 'general', 'Public site name.'],
    ['site_tagline', 'Technology, faithfully.', 'string', 'general', 'Tagline shown in the header.'],
    ['site_description', 'Thoughtful, halal-first technology writing — tutorials, reviews, and news for builders who value barakah in their craft.', 'string', 'general', 'Site description for SEO and meta tags.'],
    ['posts_per_page', '10', 'number', 'general', 'Posts per page on listing surfaces.'],
    ['allow_comments', 'true', 'boolean', 'comments', 'Master switch for the comment pipeline.'],
    ['moderate_comments', 'true', 'boolean', 'comments', 'Hold new comments for moderation before they appear.'],
    ['banned_words', '', 'string', 'comments', 'Banned words (comma/newline separated or JSON array) — hits go straight to spam.'],
    ['newsletter_enabled', 'true', 'boolean', 'newsletter', 'Double opt-in newsletter state machine.'],
    ['maintenance_mode', 'false', 'boolean', 'ops', 'When true, non-exempt surfaces answer 503 (admins bypass).'],
  ];
  for (const [key, value, type, category, description] of settings) {
    d('settings', { key, value, type, category, description });
  }

  // ── categories (postCounts mirror the seeded published posts) ──
  const categories = [
    ['Tutorials', 'Step-by-step guides for builders — from first boot to production.', '#05B34D', 1, 2],
    ['Islamic Tech', 'Technology in service of deen — apps, tools, and digital adab.', '#046B3C', 2, 2],
    ['Reviews', 'Honest hardware and software reviews with a stewardship lens.', '#0F766E', 3, 1],
    ['News', 'Signals worth your attention — concise, sourced, no doom-scrolling.', '#1D4ED8', 4, 1],
  ];
  for (const [name, description, color, sortOrder, postCount] of categories) {
    d('categories', { name, slug: slug(name), description, color, icon: undefined, sortOrder, postCount });
  }

  // ── tags (postCounts mirror the seeded published posts) ──
  const tags = [
    ['linux', 'Linux', 2],
    ['privacy', 'Privacy', 2],
    ['productivity', 'Productivity', 1],
    ['open-source', 'Open Source', 1],
  ];
  for (const [slugValue, name, postCount] of tags) {
    d('tags', { name, slug: slugValue, postCount });
  }

  // ── pages ──
  d('pages', {
    slug: 'about', title: 'About Birr Tech Blog',
    content: '# About Birr Tech Blog\n\nBirr Tech Blog is thoughtful, halal-first technology writing — tutorials, reviews, and news for builders who value barakah in their craft.\n\nWe believe technology is an amanah: tools should serve people, protect their dignity and privacy, and leave them better than they found them. Every article is written with that standard in mind.\n\n## What we cover\n\n- **Tutorials** — step-by-step guides, from first boot to production.\n- **Islamic Tech** — tools and practices in service of deen.\n- **Reviews** — honest assessments with a stewardship lens.\n- **News** — concise, sourced signals worth your attention.\n\nAs-salamu alaykum wa rahmatullah — welcome, and may it bring you benefit.',
    status: 'published', showInNav: true, navOrder: 1,
    metaTitle: 'About — Birr Tech Blog', metaDescription: 'Thoughtful, halal-first technology writing.',
  });
  d('pages', {
    slug: 'contact', title: 'Contact',
    content: '# Contact\n\nHave a question, correction, or a tool you think we should cover? We read every message.\n\n- **General** — use the contact form and we will reply within a few days, in sha Allah.\n- **Corrections** — factual accuracy matters; tell us what we got wrong.\n- **Sponsorships** — we only partner with tools we actually use and can recommend honestly.',
    status: 'published', showInNav: true, navOrder: 2,
    metaTitle: 'Contact — Birr Tech Blog', metaDescription: 'Get in touch with Birr Tech Blog.',
  });

  // ── docs ──
  d('docs', {
    slug: 'getting-started', title: 'Getting Started', category: 'guides', section: 'Basics',
    content: '# Getting Started\n\nCreate an account, verify your email, and you are ready to read, comment, like, bookmark, and follow authors.\n\n## Membership\n\nFree members can read everything marked **free**. Supporter members unlock **members-only** articles and keep the lights on.\n\n## Newsletter\n\nSubscribe with your email, confirm the double opt-in link, and receive new articles and digests. Unsubscribe any time with one click.',
    order: 1, status: 'published',
  });
  d('docs', {
    slug: 'content-guidelines', title: 'Content Guidelines', category: 'policies', section: 'Editorial',
    content: '# Content Guidelines\n\n- **Adab first** — no harassment, no backbiting, no clickbait.\n- **Sources or silence** — claims need links or first-hand evidence.\n- **Comments** — be brief, be kind, stay on topic; moderators hold new comments for review.',
    order: 2, status: 'published',
  });

  // ── FAQ ──
  const faq = [
    ['Is Birr Tech Blog free?', 'Yes — every free article is free forever. Optional supporter memberships unlock members-only deep dives and keep the site ad-free.', 'membership', 1],
    ['How do comments work?', 'Sign in, comment, and your comment appears after moderation. Banned words are auto-flagged to the spam queue. You can @mention other members.', 'community', 2],
    ['Can I unsubscribe from the newsletter?', 'Any time, one click — every email carries an unsubscribe link. Re-subscribing re-runs the double opt-in.', 'newsletter', 3],
    ['Do you track readers?', 'Minimally. We count post views and aggregate search terms to improve the site. No ad networks, no cross-site trackers.', 'privacy', 4],
  ];
  for (const [question, answer, category, order] of faq) {
    d('faq_items', { question, answer, category, order, status: 'published', slug: slug(question) });
  }

  // ── membership tiers ──
  d('membership_tiers', {
    name: 'Free', slug: 'free', priceMonthly: 0, currency: 'USD',
    description: 'Read every free article, join the comments, and follow authors.',
    benefits: ['All free articles', 'Comments and community', 'Weekly digest option'],
    sortOrder: 1, active: true,
  });
  d('membership_tiers', {
    name: 'Supporter', slug: 'supporter', priceMonthly: 5, currency: 'USD',
    description: 'Everything in Free, plus members-only deep dives — and you keep the blog independent and ad-free.',
    benefits: ['Everything in Free', 'Members-only deep dives', 'Early access to series', 'Keeps the site ad-free'],
    sortOrder: 2, active: true,
  });

  // ── subscribers row ──
  d('subscribers', {
    email: 'reader@birrtech.blog', status: 'subscribed', token: token(32), source: 'seed',
  });

  return docs;
}

// ── REAL posts (content authored as markdown; 2 of 6 are members-access) ──
function buildPosts() {
  const posts = [
    {
      title: 'Self-Hosting 101: Your First Homelab on Linux',
      slug: 'self-hosting-101-first-homelab-linux',
      categorySlug: 'tutorials', authorIndex: 0, tags: ['linux', 'open-source'],
      featured: true, views: 412, likes: 27, commentsCount: 0, publishedDaysAgo: 1,
      excerpt: 'Everything you need to stand up a quiet, reliable homelab: hardware picks, a minimal Linux base, backups, and the three services worth running first.',
      content: `Self-hosting is the quiet act of owning your data. You do not need a rack or a budget — a repurposed mini PC, a stable Linux base, and three well-chosen services are enough to begin.

## Start with the base

Install a minimal Debian or Ubuntu Server image. Enable unattended upgrades, add a non-root user with SSH keys, and turn password authentication off. This base should be *boring*: it exists to run services, not to tinker.

## The first three services

1. **Reverse proxy** — a single entry point with TLS for everything behind it.
2. **Backups** — automated, versioned, and *tested* restores. An untested backup is a rumor.
3. **One real service** — a notes app, a photo library, or a RSS reader. Pick the thing you will actually use daily.

## Security posture that scales

Keep the attack surface small: no port-forwarded admin panels, firewall defaults deny, and fail2ban on SSH. Update weekly, snapshot before changes, and write down what you did — future-you is the most important user of your homelab.

BarakALLAHU feekum — build something that serves your household for years.`,
    },
    {
      title: 'A Privacy-First Browser Setup That Survives Daily Use',
      slug: 'privacy-first-browser-setup-daily-use',
      categorySlug: 'tutorials', authorIndex: 0, tags: ['privacy', 'productivity'],
      featured: false, views: 288, likes: 19, commentsCount: 0, publishedDaysAgo: 2,
      excerpt: 'Hardened without hostile: the extensions, settings, and habits that cut trackers to near-zero without breaking the web you rely on.',
      content: `Most privacy guides read like they were written for people who never need to log in to anything. This one is for working adults who still have jobs, classes, and family group chats.

## The three-layer setup

**Layer one — the browser.** Firefox with resistFingerprinting enabled, or a Chromium fork with per-site shims. Disable third-party cookies globally; keep first-party sessions intact.

**Layer two — the extensions.** A content blocker with well-maintained filter lists, and that is genuinely it. Ten extensions each with broad permissions make you *more* trackable, not less.

**Layer three — the habits.** Separate identities for separate contexts: one profile for work, one for personal, one for shopping. Containers make this cheap.

## What you give up

Some checkout flows will fight you. Accept it, use a private window for the two sites that demand it, and close it afterwards. Privacy is a practice, not a purity test — aim for a setup you can sustain for years.`,
    },
    {
      title: 'Digital Adab: Building a Distraction-Free Phone for Fajr Focus',
      slug: 'digital-adab-distraction-free-phone-fajr-focus',
      categorySlug: 'islamic-tech', authorIndex: 1, tags: ['productivity'],
      featured: false, views: 195, likes: 22, commentsCount: 0, publishedDaysAgo: 3,
      excerpt: 'A practical setup for the hours that matter most: notification monasticism, a Fajr-first home screen, and apps that guard your attention instead of farming it.',
      content: `The first hour of your day sets its tone. If the first thing your eyes meet is a feed, you have handed your morning to strangers. Digital adab begins with guarding the gate.

## Notification monasticism

Turn off *every* notification that is not from a human who knows you personally: family, close friends, your masjid group. Everything else — promotions, news, social — can wait for a scheduled check-in. The world has survived longer silences.

## A Fajr-first home screen

Put the adhan app, a mushaf, and the weather on the first screen. Put everything distracting inside a folder on the second page, ideally behind two taps. Distance is a feature: friction you add to temptation is worship in disguise.

## Tools that guard, not farm

Choose apps with honest business models — paid tools, open source, or free with no engagement metrics. If an app is free *and* shows you an algorithmic feed, you are the product being sold to someone else's KPIs.

May ALLAH put barakah in your mornings and your attention.`,
    },
    {
      title: 'Sadaqah Automation: Open-Source Tools for Consistent Giving',
      slug: 'sadaqah-automation-open-source-tools-consistent-giving',
      categorySlug: 'islamic-tech', authorIndex: 1, tags: ['open-source', 'privacy'],
      featured: false, views: 141, likes: 15, commentsCount: 0, publishedDaysAgo: 4,
      excerpt: 'Consistency beats magnitude in sadaqah. Here is a self-hosted stack for scheduled giving, receipt tracking, and year-end zakat math — without handing your data to another tracker.',
      content: `The Prophet ﷺ said the most beloved deeds to ALLAH are those done consistently, even if small. Automation is simply a tool for consistency — and you can build it without shipping your financial life to another ad-tech company.

## The minimal stack

- **Scheduled transfers** — your bank's own recurring transfer feature beats every fintech signup; keep the money movement at the source.
- **A ledger you own** — a plain-text accounting file or a self-hosted ledger app. Monthly totals, categories, and nothing else leaves your machine.
- **Year-end zakat calculators** — prefer offline tools or spreadsheets you can audit cell by cell.

## Privacy as part of the intention

Giving is between you and ALLAH. Every third-party service that ingests your giving history dilutes that privacy a little. Self-hosting the bookkeeping keeps the niyyah clean and the data yours.

Start small: one recurring transfer, one honest ledger line. Consistency will carry the rest.`,
    },
    {
      title: 'Members Deep Dive: Auditing Your Laptop Firmware Like a Pro',
      slug: 'auditing-your-laptop-firmware-like-a-pro',
      categorySlug: 'reviews', authorIndex: 0, tags: ['privacy', 'linux'], access: 'members',
      featured: false, views: 96, likes: 11, commentsCount: 0, publishedDaysAgo: 2,
      excerpt: "Members-only walkthrough: reading your machine's boot chain, checking ME/AME state, applying firmware updates safely, and deciding what threat level actually applies to you.",
      content: `Firmware is the layer of your machine almost nobody audits — and the layer an attacker trusts you to ignore. This members-only walkthrough makes it practical.

## Reading your boot chain

Start by listing what actually loads: bootloader, firmware interface, any management engines. On x86 laptops, check whether Intel ME or AMD PSP is enabled and whether your vendor ships a disable or minimal-mode. Document what you find; an inventory you cannot see is an attack surface you cannot reason about.

## Applying updates without bricking anything

Firmware updates deserve more ceremony than package updates: on AC power, on a stable filesystem, with a verified checksum and a restore path. Never update firmware mid-travel. If your vendor offers a Linux update path, prefer it over the Windows-only tool with a VM wrapper.

## Calibrate the threat to your life

A journalist and a student have different threat models. For most readers: enable secure boot, keep firmware current, disable what you do not use, and move on with your day. Paranoia that consumes your productivity is its own vulnerability.

This deep dive is part of the Supporter tier — thank you for keeping Birr Tech Blog independent and ad-free.`,
    },
    {
      title: 'Open-Source Note-Taking in 2026: Four Tools, One Honest Pick',
      slug: 'open-source-note-taking-2026-four-tools-one-honest-pick',
      categorySlug: 'news', authorIndex: 1, tags: ['open-source', 'productivity'], access: 'members',
      featured: false, views: 87, likes: 9, commentsCount: 0, publishedDaysAgo: 5,
      excerpt: 'Members-only review round: sync quality, export paths, and longevity for four open-source note apps — and the one we actually moved our notes into.',
      content: `We spent six weeks moving real notes — not demo notes — through four open-source tools. This is the members-only verdict.

## The contenders

**Plain markdown + git** remains the baseline everything must beat: portable forever, sync via any provider, diffable history. The cost is interface — you live in an editor.

**The block editors** bring delightful capture and painful export. If your knowledge cannot leave in five years, it is not yours; weigh export fidelity heavier than polish.

**The local-first sync apps** are the sweet spot for most readers: files on disk, background sync, mobile apps that respect offline. Two of our four contenders nailed it; two lost months of edits in sync conflicts we could reproduce on demand.

## The pick

We moved the blog's internal notes to a local-first markdown app with plain-file storage and a mature sync engine. The deciding factors: our notes outlive any company, and grep remains the fastest search interface ever written.

The full scoring table — sync conflicts per week, export fidelity, mobile parity — is below for supporters.`,
    },
  ];
  return posts;
}

async function main() {
  const adminPassword = process.env.ADMIN_PASSWORD ?? 'Laailaaha-illa-ALLAH1';
  const editorPassword = process.env.ADMIN_EDITOR_PASSWORD ?? adminPassword;
  const hashes = { admin: '__SCRYPT_ADMIN__', editor: '__SCRYPT_EDITOR__' };
  const docs = buildSeed(hashes);
  const posts = buildPosts();

  if (DRY) {
    console.log(`[dry-run] would ensure ${SCHEMAS.length} collections and seed ${docs.length} documents + ${posts.length} posts on ${projectId}:`);
    for (const [col] of SCHEMAS) console.log(`  collection: ${col}`);
    for (const { col, doc } of docs.slice(0, 14)) console.log(`  ${col}: ${doc.slug ?? doc.email ?? doc.key ?? doc.name ?? doc.title ?? doc.question ?? '(doc)'}`);
    console.log(`  ... and ${Math.max(docs.length - 14, 0)} more`);
    for (const p of posts) console.log(`  posts: ${p.slug}${p.access === 'members' ? ' (members-access)' : ''}`);
    return;
  }

  console.log(`Ensuring ${SCHEMAS.length} collections on ${projectId} ...`);
  let ensureFailed = 0;
  for (const [name, fields] of SCHEMAS) {
    try { await lb.ensureCollection(name, fields); console.log(`  ok: ${name}`); }
    catch (e) { ensureFailed++; console.error(`  FAILED: ${name}: ${String(e?.message ?? e).slice(0, 120)}`); }
  }

  // password hashes (BirrStack scrypt)
  hashes.admin = await hashPassword(adminPassword);
  hashes.editor = await hashPassword(editorPassword);

  console.log(`Seeding ${docs.length} documents (idempotent by email/slug/key) ...`);
  let created = 0, skipped = 0, failed = 0;
  const ids = { admin: null, editor: null, authors: [], categories: {}, tags: {} };

  const findExisting = async (col, field, value) => {
    const res = await lb.query(col, { filter: { field, op: 'eq', value }, limit: 1 });
    return res.data?.[0] ?? null;
  };

  for (const { col, doc } of docs) {
    const identityField = doc.email ? 'email' : (doc.slug ? 'slug' : (doc.key ? 'key' : (doc.name ? 'name' : (doc.question ? 'question' : (doc.fromPath ? 'fromPath' : null)))));
    const identity = identityField ? doc[identityField] : null;
    try {
      if (identity) {
        const existing = await findExisting(col, identityField, identity);
        if (existing) {
          skipped++;
          if (col === 'users') {
            if (doc.role === 'admin') ids.admin = existing.id ?? existing._id;
            if (doc.role === 'editor') ids.editor = existing.id ?? existing._id;
          }
          if (col === 'authors') ids.authors.push(existing.id ?? existing._id);
          if (col === 'categories') ids.categories[doc.slug] = existing.id ?? existing._id;
          if (col === 'tags') ids.tags[doc.slug] = existing.id ?? existing._id;
          continue;
        }
      }
      const inserted = await lb.insert(col, doc);
      const id = inserted?.document?.id ?? inserted?.id ?? inserted?.document?._id ?? inserted?._id;
      created++;
      if (col === 'users') {
        if (doc.role === 'admin') ids.admin = id;
        if (doc.role === 'editor') ids.editor = id;
      }
      if (col === 'authors') ids.authors.push(id);
      if (col === 'categories') ids.categories[doc.slug] = id;
      if (col === 'tags') ids.tags[doc.slug] = id;
    } catch (e) {
      failed++;
      console.error(`  FAILED ${col}/${identity ?? '(doc)'}: ${String(e?.message ?? e).slice(0, 140)}`);
    }
  }

  // ── authors (linked to the admin user) — need ids.admin resolved first ──
  const authorSeeds = [
    {
      name: 'Withridwanullah', slug: 'withridwanullah',
      bio: 'Founder and lead writer at Birr Tech Blog. Tutorials, homelabs, and honest reviews.',
      role: 'Founder & Lead Writer', userId: ids.admin, postCount: 3,
    },
    {
      name: 'Birr Editorial', slug: 'birr-editorial',
      bio: 'The editorial desk — Islamic tech, news analysis, and members deep dives.',
      role: 'Editorial', userId: ids.admin, postCount: 3,
    },
  ];
  for (const a of authorSeeds) {
    try {
      const existing = await findExisting('authors', 'slug', a.slug);
      if (existing) { skipped++; ids.authors.push(existing.id ?? existing._id); continue; }
      const inserted = await lb.insert('authors', { uid: uid(), createdAt: nowIso(), updatedAt: nowIso(), ...a, avatarUrl: undefined, coverUrl: undefined, socialLinks: {} });
      ids.authors.push(inserted?.document?.id ?? inserted?.id ?? inserted?.document?._id ?? inserted?._id);
      created++;
    } catch (e) { failed++; console.error(`  FAILED authors/${a.slug}: ${String(e?.message ?? e).slice(0, 140)}`); }
  }

  // ── the 6 REAL posts (2 members-access) ──
  let postCreated = 0, postSkipped = 0, postFailed = 0;
  for (const p of posts) {
    try {
      const existing = await findExisting('posts', 'slug', p.slug);
      if (existing) { postSkipped++; continue; }
      const content = p.content;
      const doc = {
        uid: uid(), createdAt: nowIso(), updatedAt: nowIso(),
        title: p.title, slug: p.slug,
        excerpt: p.excerpt, content,
        coverImage: undefined, coverAlt: undefined,
        status: 'published', featured: Boolean(p.featured),
        authorId: ids.authors[p.authorIndex] ?? ids.authors[0],
        categoryId: ids.categories[p.categorySlug],
        tags: p.tags,
        readingMinutes: readingTime(content),
        views: p.views, likes: p.likes, comments: p.commentsCount,
        publishedAt: daysAgoIso(p.publishedDaysAgo),
        metaTitle: p.title, metaDescription: p.excerpt,
        noindex: false, sitemapExclude: false,
        access: p.access === 'members' ? 'members' : 'free',
      };
      await lb.insert('posts', doc);
      postCreated++;
    } catch (e) { postFailed++; console.error(`  FAILED posts/${p.slug}: ${String(e?.message ?? e).slice(0, 140)}`); }
  }

  const failedTotal = failed + postFailed + ensureFailed;
  console.log(`Collections: ensured=${SCHEMAS.length - ensureFailed} failed=${ensureFailed}`);
  console.log(`Base seed: created=${created} skipped(existing)=${skipped} failed=${failed}`);
  console.log(`Posts: created=${postCreated} skipped(existing)=${postSkipped} failed=${postFailed}`);
  console.log(`Seed complete: total failed=${failedTotal}`);
}

main().catch((e) => { console.error(String(e?.stack ?? e)); process.exit(1); });
