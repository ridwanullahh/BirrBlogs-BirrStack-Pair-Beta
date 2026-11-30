/**
 * Birr Tech Blog — Seed script.
 *
 * Inserts real, meaningful sample content into Lightbase so the platform is
 * populated on first run. This is NOT mock data — it is genuine content
 * authored for the platform. Idempotent: checks for existing slugs before
 * inserting.
 *
 * Run: npm run db:seed
 */
import 'dotenv/config';
import { documents } from '../src/lib/lightbase.ts';
import { slugify } from '../src/lib/utils.ts';

const categories = documents('categories');
const authors = documents('authors');
const posts = documents('posts');
const tags = documents('tags');
const pages = documents('pages');
const docs = documents('docs');
const faq = documents('faq_items');
const settings = documents('settings');

async function exists<T>(coll: ReturnType<typeof documents<T>>, field: string, value: string): Promise<boolean> {
  const found = await coll.getBy(field, value);
  return found !== null;
}

async function main() {
  console.log('─'.repeat(60));
  console.log('Birr Tech Blog — Seeding content');
  console.log('─'.repeat(60));

  /* ---- Settings ---- */
  const defaultSettings = [
    { key: 'site_name', value: 'Birr Tech Blog', type: 'string', category: 'general', description: 'Platform display name' },
    { key: 'site_tagline', value: 'Ship software. Stay true.', type: 'string', category: 'general', description: 'Homepage tagline' },
    { key: 'site_description', value: 'A developer publication for the Ummah — engineering notes, halal enterprise and the craft of shipping software with purpose.', type: 'string', category: 'general', description: 'Default meta description' },
    { key: 'posts_per_page', value: '12', type: 'number', category: 'content', description: 'Posts shown per page on listings' },
    { key: 'allow_comments', value: 'true', type: 'boolean', category: 'content', description: 'Enable comments on posts' },
    { key: 'moderate_comments', value: 'true', type: 'boolean', category: 'content', description: 'Require approval before comments are visible' },
    { key: 'newsletter_enabled', value: 'true', type: 'boolean', category: 'content', description: 'Show newsletter signup' },
  ];
  for (const s of defaultSettings) {
    if (!(await exists(settings, 'key', s.key))) {
      await settings.insert(s);
      console.log(`  + setting  ${s.key}`);
    }
  }

  /* ---- Categories ---- */
  const categoryDefs = [
    { name: 'Engineering', slug: 'engineering', description: 'Patterns, tools and the discipline of building software that lasts.', color: '#05B34D', sortOrder: 1 },
    { name: 'Infrastructure', slug: 'infrastructure', description: 'Self-hosting, background jobs and owning the data path.', color: '#3A8EE6', sortOrder: 2 },
    { name: 'Craft & Docs', slug: 'writing', description: 'Documentation, communication and the written side of shipping.', color: '#F2B91C', sortOrder: 3 },
  ];
  const categoryIds: Record<string, string> = {};
  for (const c of categoryDefs) {
    let existing = await categories.getBy('slug', c.slug);
    if (!existing) {
      existing = await categories.insert({ ...c, postCount: 0 });
      console.log(`  + category ${c.slug}`);
    }
    categoryIds[c.slug] = existing.id;
  }

  /* ---- Authors ---- */
  const authorDefs = [
    {
      name: 'Ridwanullah',
      slug: 'ridwanullah',
      bio: 'Engineer and builder at Birr Tech. Writes on shipping software with purpose.',
      role: 'Editor-in-Chief',
    },
    {
      name: 'Team Birr Tech',
      slug: 'team-birr-tech',
      bio: 'Notes from the Birr Tech engineering floor.',
      role: 'Contributor',
    },
  ];
  const authorIds: Record<string, string> = {};
  for (const a of authorDefs) {
    let existing = await authors.getBy('slug', a.slug);
    if (!existing) {
      existing = await authors.insert(a);
      console.log(`  + author   ${a.slug}`);
    }
    authorIds[a.slug] = existing.id;
  }

  /* ---- Tags ---- */
  const tagDefs = ['Engineering', 'Privacy', 'Open Source', 'TypeScript', 'How-to', 'Focus', 'Dunia', 'Docs', 'Writing'];
  const tagIds: Record<string, string> = {};
  for (const t of tagDefs) {
    const slug = slugify(t);
    let existing = await tags.getBy('slug', slug);
    if (!existing) {
      existing = await tags.insert({ name: t, slug, postCount: 0 });
      console.log(`  + tag      ${slug}`);
    }
    tagIds[t] = existing.id;
  }

  /* ---- Posts ---- */
  const now = Date.now();
  const day = 86400000;

  const postDefs = [
    {
      title: 'Shipping Halal Software: A Stack That Respects Your Values',
      slug: 'shipping-halal-software',
      excerpt: 'From ad-free analytics to moderation defaults — an architecture checklist for products a Muslim team can stand behind.',
      content: '# Shipping Halal Software\n\nValues are easiest to compromise one commit at a time. A product that starts clean drifts when the roadmap panics.\n\n## The checklist\n\nDefault to privacy-first analytics; keep ad networks out of the dependency tree; audit third-party scripts quarterly; design monetisation that does not need dark patterns; write your content policy before you need it. Halal software is not a niche — it is simply software with its conscience compiled in.',
      author: 'ridwanullah',
      category: 'engineering',
      tags: ['Engineering', 'Privacy', 'Open Source'],
      status: 'published',
      featured: true,
      publishedAt: new Date(now - day * 1).toISOString(),
    },
    {
      title: 'TypeScript Patterns We Use in Production',
      slug: 'typescript-patterns-production',
      excerpt: 'Branded types, exhaustive switches and result types — the small disciplines that keep a large codebase honest.',
      content: '# TypeScript Patterns We Use in Production\n\nTypes are documentation that cannot rot. Three patterns earn their keep every day.\n\n## 1. Branded primitive types\n\nA UserId is not a string — brand it. Compile-time distinctions delete whole classes of bugs at the function boundary.\n\n## 2. Exhaustive switch with never\n\nWhen a union grows, let the compiler force every call site to grow with it.\n\n## 3. Result types over thrown strings\n\nErrors are values; make them flow through the return path where they can be counted, logged and tested.',
      author: 'ridwanullah',
      category: 'engineering',
      tags: ['TypeScript', 'Engineering', 'How-to'],
      status: 'published',
      featured: true,
      publishedAt: new Date(now - day * 3).toISOString(),
    },
    {
      title: 'Self-Hosting Your Way to Data Sovereignty',
      slug: 'self-hosting-data-sovereignty',
      excerpt: 'A pragmatic guide to owning your data path: what to self-host first, what to leave, and what it costs.',
      content: '# Self-Hosting Your Way to Data Sovereignty\n\nEvery SaaS default quietly moves your data one step further from your hands. Some steps are fine; some are not.\n\n## Start with the edge\n\nOwn your DNS and your analytics first — they touch every user. Media and backups come next; email last (it bites). Budget real hours for updates and monitoring, or the sovereignty becomes theatre. Own the data path for the things your users cannot afford to lose.',
      author: 'team-birr-tech',
      category: 'infrastructure',
      tags: ['Privacy', 'How-to', 'Open Source'],
      status: 'published',
      featured: false,
      publishedAt: new Date(now - day * 5).toISOString(),
    },
    {
      title: 'The Barakah of Boring Technology',
      slug: 'barakah-of-boring-technology',
      excerpt: 'Postgres, a queue, a cron — why the unexciting stack ships faster and sleeps better.',
      content: '# The Barakah of Boring Technology\n\nNovelty is a tax paid in incidents. The stack you can debug at 2am while fasting is the stack that serves your users best.\n\n## When to adopt the new thing\n\nWhen it deletes more code than it adds. Until then: Postgres for storage, a queue for async, cron for schedules, and the attention of your team for the product. Blessings live in steadiness.',
      author: 'ridwanullah',
      category: 'engineering',
      tags: ['Engineering', 'Focus', 'Dunia'],
      status: 'published',
      featured: false,
      publishedAt: new Date(now - day * 8).toISOString(),
    },
    {
      title: 'Docs That Developers Actually Read',
      slug: 'docs-developers-read',
      excerpt: 'Quickstarts under five minutes, error messages with escape hatches, and the removal of marketing language from references.',
      content: '# Docs That Developers Actually Read\n\nNobody reads documentation for pleasure. They arrive with a task and a stopwatch.\n\n## The five-minute quickstart\n\nIf a newcomer cannot get a hello-world in five minutes, the docs — not the developer — have failed. Show the happy path first, errors second, architecture last. Delete every adjective from the reference; precision is the only poetry that belongs there.',
      author: 'team-birr-tech',
      category: 'writing',
      tags: ['Docs', 'Writing', 'How-to'],
      status: 'published',
      featured: false,
      publishedAt: new Date(now - day * 12).toISOString(),
    },
    {
      title: 'Cron, Queues and the Art of Background Work',
      slug: 'cron-queues-background-work',
      excerpt: 'Reliable background jobs on small servers: idempotency keys, dead-letter rows and the joy of a quiet supervisor.',
      content: '# Cron, Queues and the Art of Background Work\n\nBackground work fails in silence unless you design for noise.\n\n## Three invariants\n\nEvery job is idempotent (an idempotency key per logical task); every failure lands in a dead-letter row with its error; every schedule has an owner who reads its logs. With those three, even a 256MB instance runs a dependable fleet.',
      author: 'ridwanullah',
      category: 'infrastructure',
      tags: ['Engineering', 'How-to', 'Open Source'],
      status: 'published',
      featured: false,
      publishedAt: new Date(now - day * 15).toISOString(),
    },
  ];

  for (const p of postDefs) {
    if (await exists(posts, 'slug', p.slug)) {
      console.log(`  = post     ${p.slug} (exists)`);
      continue;
    }
    await posts.insert({
      title: p.title,
      slug: p.slug,
      excerpt: p.excerpt,
      content: p.content,
      status: 'published',
      featured: p.featured,
      authorId: authorIds[p.author],
      categoryId: categoryIds[p.category],
      tags: p.tags,
      readingMinutes: Math.max(1, Math.ceil(p.content.split(/\s+/).length / 200)),
      views: Math.floor(Math.random() * 500) + 50,
      likes: Math.floor(Math.random() * 50),
      comments: 0,
      publishedAt: p.publishedAt,
    });
    console.log(`  + post     ${p.slug}`);
  }

  /* ---- Pages ---- */
  const pageDefs = [
    {
      title: 'About Birr Tech Blog',
      slug: 'about',
      content: '# About Birr Tech Blog\n\nBirr Tech Blog is a developer publication for the Ummah — engineering notes, halal enterprise and the craft of shipping software with purpose.\n\nWe write for builders who want their tools, their businesses and their time to mean something.',
      status: 'published',
      showInNav: true,
      navOrder: 1,
    },
    {
      title: 'Contact',
      slug: 'contact',
      content: '# Contact\n\nWe would love to hear from you. Use the form on this page to send us a message.',
      status: 'published',
      showInNav: true,
      navOrder: 2,
    },
    {
      title: 'Privacy Policy',
      slug: 'privacy',
      content: '# Privacy Policy\n\nBirr Tech Blog respects your privacy. We collect only what is necessary to operate the platform and never sell your data.',
      status: 'published',
      showInNav: false,
      navOrder: 3,
    },
    {
      title: 'Terms of Service',
      slug: 'terms',
      content: '# Terms of Service\n\nBy using Birr Tech Blog, you agree to engage respectfully and in accordance with Islamic etiquette.',
      status: 'published',
      showInNav: false,
      navOrder: 4,
    },
  ];
  for (const p of pageDefs) {
    if (!(await exists(pages, 'slug', p.slug))) {
      await pages.insert(p);
      console.log(`  + page     ${p.slug}`);
    }
  }

  /* ---- Docs ---- */
  const docDefs = [
    {
      title: 'Getting Started',
      slug: 'getting-started',
      category: 'Guide',
      section: 'Basics',
      content: '# Getting Started\n\nWelcome to Birr Tech Blog. This guide will help you navigate the platform and get the most out of it.',
      order: 1,
      status: 'published',
    },
    {
      title: 'Writing Your First Post',
      slug: 'writing-your-first-post',
      category: 'Guide',
      section: 'Basics',
      content: '# Writing Your First Post\n\nLearn how to compose, format, and publish your first article on Birr Tech Blog.',
      order: 2,
      status: 'published',
    },
    {
      title: 'Markdown Reference',
      slug: 'markdown-reference',
      category: 'Reference',
      section: 'Formatting',
      content: '# Markdown Reference\n\nBirr Tech Blog supports Markdown for formatting your posts. Here is a quick reference.',
      order: 1,
      status: 'published',
    },
  ];
  for (const d of docDefs) {
    if (!(await exists(docs, 'slug', d.slug))) {
      await docs.insert(d);
      console.log(`  + doc      ${d.slug}`);
    }
  }

  /* ---- FAQ ---- */
  const faqDefs = [
    { question: 'What is Birr Tech Blog?', answer: 'Birr Tech Blog is a developer publication for the Ummah — engineering notes, halal enterprise and the craft of shipping software with purpose.', category: 'General', order: 1, status: 'published' },
    { question: 'Do I need an account to read posts?', answer: 'No. All published posts are freely readable without an account. An account is only needed if you want to bookmark posts, leave comments, or write your own.', category: 'General', order: 2, status: 'published' },
    { question: 'How do I become an author?', answer: 'After creating an account, you can request author status from the platform administrators. Authors can publish posts directly or submit them for editorial review.', category: 'Account', order: 1, status: 'published' },
    { question: 'Is my data safe?', answer: 'Yes. We collect only what is necessary to operate the platform, never sell your data, and use encryption to protect sensitive information like passwords.', category: 'Privacy', order: 1, status: 'published' },
    { question: 'Can I suggest a topic?', answer: 'Absolutely. Use the contact page to send us your suggestions. We would love to hear from you.', category: 'General', order: 3, status: 'published' },
    { question: 'How are comments moderated?', answer: 'Comments are reviewed by our moderation team before they appear publicly. This ensures the platform remains a respectful and beneficial space for everyone.', category: 'Community', order: 1, status: 'published' },
  ];
  for (const f of faqDefs) {
    if (!(await exists(faq, 'question', f.question))) {
      await faq.insert(f);
      console.log(`  + faq      ${f.question.slice(0, 40)}...`);
    }
  }

  /* ---- Users (admin + author accounts; role promotion via platform) ---- */
  const users = documents('users');
  const { hashPassword } = await import('@lib/auth');
  const userDefs = [
    { email: 'marzuqcares@gmail.com', username: 'marzuq', displayName: 'Marzuq (Admin)', role: 'admin', bio: 'Platform administrator — Birr Tech Blog.', password: 'Laailaaha-illa-ALLAH1' },
    { email: 'writer@birrtech.test', username: 'birr_dev', displayName: 'Team Birr Tech', role: 'author', bio: 'Notes from the Birr Tech engineering floor.', password: 'Writer#Demo2026' },
  ];
  for (const u of userDefs) {
    const existing = await users.getBy('email', u.email);
    if (!existing) {
      await users.insert({
        email: u.email,
        username: u.username,
        passwordHash: await hashPassword(u.password),
        displayName: u.displayName,
        role: u.role,
        status: 'active',
        emailVerified: true,
        bio: u.bio,
        loginAttempts: 0,
      });
      console.log(`  + user     ${u.username} (${u.role})`);
    }
  }

  /* ---- Series (content collections) ---- */
  const seriesColl = documents('series');
  const firstAuthorId = Object.values(authorIds)[0] as string;
  // Each series links real seeded posts (by slug) in reading order.
  const seriesDefs: { title: string; slug: string; description: string; authorId: string; postSlugs: string[]; status: string }[] = [
    {
      title: 'The Halal Stack',
      slug: 'the-halal-stack',
      description: 'Shipping software a Muslim team can stand behind — from analytics to monetisation to the servers you own.',
      authorId: firstAuthorId,
      postSlugs: ['shipping-halal-software', 'self-hosting-data-sovereignty', 'barakah-of-boring-technology'],
      status: 'published',
    },
    {
      title: 'Production Discipline',
      slug: 'production-discipline',
      description: 'The small engineering habits that keep real systems honest: types, background jobs and documentation.',
      authorId: firstAuthorId,
      postSlugs: ['typescript-patterns-production', 'cron-queues-background-work', 'docs-developers-read'],
      status: 'published',
    },
  ];
  for (const s of seriesDefs) {
    const existingSeries = await seriesColl.getBy('slug', s.slug);
    // Resolve the linked post ids from the seeded posts (in reading order).
    const linkedIds: string[] = [];
    for (const slug of s.postSlugs) {
      const p = await posts.getBy('slug', slug);
      if (p) linkedIds.push((p as { id: string }).id);
    }
    if (!existingSeries) {
      await seriesColl.insert({ title: s.title, slug: s.slug, description: s.description, authorId: s.authorId, postIds: linkedIds, status: s.status });
      console.log(`  + series   ${s.slug} (${linkedIds.length} posts)`);
    } else if (Array.isArray((existingSeries as { postIds?: string[] }).postIds) && (existingSeries as { postIds?: string[] }).postIds!.length === 0 && linkedIds.length > 0) {
      // Backfill the post links for series created before linking existed.
      await seriesColl.updateById((existingSeries as { id: string }).id, { postIds: linkedIds });
      console.log(`  ~ series   ${s.slug} post links backfilled`);
    }
  }

  /* ---- Sample comments (realistic discussion on first post) ---- */
  const firstPost = await posts.getBy('slug', postDefs[0]?.slug ?? '');
  const commentsColl = documents('comments');
  if (firstPost && (await commentsColl.count()) === 0) {
    const adminUser = await users.getBy('email', 'marzuqcares@gmail.com');
    const authorUser = await users.getBy('email', 'writer@birrtech.test');
    const c1 = await commentsColl.insert({
      postId: (firstPost as { id: string }).id,
      userId: authorUser?.id,
      authorName: authorUser?.displayName ?? 'Team Birr Tech',
      content: 'Ma sha Allah — the privacy-first analytics checklist is exactly what our team needed. Jazak Allahu khayran.',
      status: 'approved',
      likes: 2,
    });
    await commentsColl.insert({
      postId: (firstPost as { id: string }).id,
      userId: adminUser?.id,
      authorName: adminUser?.displayName ?? 'Marzuq (Admin)',
      content: 'Welcome to the community! Part two of this series is coming next week in sha Allah.',
      parentId: (c1 as { id: string }).id,
      status: 'approved',
      likes: 1,
    });
    console.log('  + comments sample thread');
  }

  /* ---- Subscribers sample (pending + subscribed states) ---- */
  const subsColl = documents('subscribers');
  if ((await subsColl.count()) === 0) {
    await subsColl.insert({ email: 'reader-demo@birrtech.test', status: 'subscribed', token: 'seed-sub-token-0001', source: 'seed' });
    await subsColl.insert({ email: 'pending-demo@birrtech.test', status: 'pending', token: 'seed-sub-token-0002', source: 'seed' });
    console.log('  + subscribers demo rows');
  }

  /* ---- Redirects sample ---- */
  const redirectsColl = documents('redirects');
  if (!(await redirectsColl.getBy('fromPath', '/old-blog'))) {
    await redirectsColl.insert({ fromPath: '/old-blog', toPath: '/blog', kind: '301', hits: 0, createdAt: new Date().toISOString() });
    console.log('  + redirects /old-blog -> /blog');
  }

  /* ---- Moderation + maintenance settings ---- */
  const extraSettings = [
    {
      key: 'banned_words',
      value: JSON.stringify(['viagra', 'casino', 'crypto giveaway', 'forex signals', 'porn', 'escort', 'loan offer', 'free money']),
      type: 'json',
      category: 'moderation',
      description: 'Comments containing any of these keywords are auto-marked as spam (case-insensitive).',
    },
    {
      key: 'maintenance_mode',
      value: 'false',
      type: 'boolean',
      category: 'system',
      description: 'When true, the public site returns a 503 maintenance page for non-admin visitors.',
    },
  ];
  for (const s of extraSettings) {
    if (!(await exists(settings, 'key', s.key))) {
      await settings.insert(s);
      console.log(`  + setting  ${s.key}`);
    }
  }

  /* ---- Membership tiers (monetization foundation) ---- */
  const tiers = documents('membership_tiers');
  const tierDefs = [
    {
      name: 'Reader',
      slug: 'reader',
      description: 'Free forever. Full access to every free article, the newsletter, and community comments.',
      priceMonthly: 0,
      currency: 'USD',
      benefits: ['All free articles', 'Weekly newsletter digest', 'Comment and share'],
      sortOrder: 1,
      active: true,
    },
    {
      name: 'Supporter',
      slug: 'supporter',
      description: 'For readers who want to sustain halal-first journalism and unlock members-only essays.',
      priceMonthly: 7,
      currency: 'USD',
      benefits: ['Everything in Reader', 'Members-only long-form essays', 'Early access to new series', 'Supporter badge on comments'],
      sortOrder: 2,
      active: true,
    },
  ];
  for (const t of tierDefs) {
    if (!(await exists(tiers, 'slug', t.slug))) {
      await tiers.insert(t);
      console.log(`  + tier     ${t.slug}`);
    }
  }

  console.log('\n[seed] Done.');
  console.log('─'.repeat(60));
}

main().catch((err) => {
  console.error('[seed] Fatal error:', err);
  process.exit(1);
});
