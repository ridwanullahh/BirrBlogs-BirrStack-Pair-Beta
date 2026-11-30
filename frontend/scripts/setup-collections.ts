/**
 * HalalBlog — Lightbase collection setup.
 *
 * This script is the Lightbase equivalent of `prisma db push`. It creates or
 * updates every collection the platform needs, idempotently. It is invoked by
 * the sandbox's dev.sh as `npm run db:push` before starting the dev server.
 *
 * Run manually:  npm run db:push
 */
import 'dotenv/config';
import {
  collections,
  type FieldDefinition,
  type IndexDefinition,
  ping,
} from '../src/lib/lightbase.ts';

type SchemaSpec = {
  name: string;
  fields: FieldDefinition[];
  indexes: IndexDefinition[];
};

/* ============================================================
   Collection definitions
   ============================================================ */

const SCHEMAS: SchemaSpec[] = [
  /* ---- Users (authentication + profiles) ---- */
  {
    name: 'users',
    fields: [
      { name: 'email', type: 'email', required: true, unique: true, indexed: true },
      { name: 'username', type: 'string', required: true, unique: true, indexed: true, maxLength: 40 },
      { name: 'passwordHash', type: 'string', required: true, encrypted: true },
      { name: 'displayName', type: 'string', maxLength: 80 },
      { name: 'bio', type: 'text' },
      { name: 'avatarUrl', type: 'url' },
      { name: 'role', type: 'string', enum: ['reader', 'author', 'editor', 'admin'], default: 'reader', indexed: true },
      { name: 'status', type: 'string', enum: ['active', 'suspended', 'banned'], default: 'active', indexed: true },
      { name: 'emailVerified', type: 'boolean', default: false },
      { name: 'verifyToken', type: 'string', encrypted: true },
      { name: 'resetToken', type: 'string', encrypted: true },
      { name: 'resetExpires', type: 'datetime' },
      { name: 'lastLoginAt', type: 'datetime' },
      { name: 'loginAttempts', type: 'integer', default: 0 },
      { name: 'lockedUntil', type: 'datetime' },
      { name: 'socialLinks', type: 'json' },
    ],
    indexes: [
      { name: 'users_email_idx', fields: ['email'], unique: true },
      { name: 'users_username_idx', fields: ['username'], unique: true },
      { name: 'users_role_idx', fields: ['role'] },
    ],
  },

  /* ---- Sessions (auth sessions) ---- */
  {
    name: 'sessions',
    fields: [
      { name: 'token', type: 'string', required: true, unique: true, indexed: true },
      { name: 'userId', type: 'string', required: true, indexed: true },
      { name: 'expiresAt', type: 'datetime', required: true, indexed: true },
      { name: 'ipAddress', type: 'string' },
      { name: 'userAgent', type: 'text' },
      { name: 'revoked', type: 'boolean', default: false },
    ],
    indexes: [
      { name: 'sessions_token_idx', fields: ['token'], unique: true },
      { name: 'sessions_user_idx', fields: ['userId'] },
      { name: 'sessions_expires_idx', fields: ['expiresAt'] },
    ],
  },

  /* ---- Authors (blog author profiles) ---- */
  {
    name: 'authors',
    fields: [
      { name: 'name', type: 'string', required: true, maxLength: 80 },
      { name: 'slug', type: 'string', required: true, unique: true, indexed: true },
      { name: 'bio', type: 'text' },
      { name: 'avatarUrl', type: 'url' },
      { name: 'coverUrl', type: 'url' },
      { name: 'role', type: 'string', maxLength: 60 },
      { name: 'socialLinks', type: 'json' },
      { name: 'userId', type: 'string', indexed: true },
      { name: 'postCount', type: 'integer', default: 0 },
    ],
    indexes: [
      { name: 'authors_slug_idx', fields: ['slug'], unique: true },
    ],
  },

  /* ---- Categories ---- */
  {
    name: 'categories',
    fields: [
      { name: 'name', type: 'string', required: true, maxLength: 60 },
      { name: 'slug', type: 'string', required: true, unique: true, indexed: true },
      { name: 'description', type: 'text' },
      { name: 'color', type: 'color' },
      { name: 'icon', type: 'string' },
      { name: 'parentId', type: 'string', indexed: true },
      { name: 'sortOrder', type: 'integer', default: 0 },
      { name: 'postCount', type: 'integer', default: 0 },
    ],
    indexes: [
      { name: 'categories_slug_idx', fields: ['slug'], unique: true },
    ],
  },

  /* ---- Posts (the core blog content) ---- */
  {
    name: 'posts',
    fields: [
      { name: 'title', type: 'string', required: true, maxLength: 200, indexed: true },
      { name: 'slug', type: 'string', required: true, unique: true, indexed: true },
      { name: 'excerpt', type: 'text', searchable: true },
      { name: 'content', type: 'text', required: true, searchable: true },
      { name: 'contentHtml', type: 'text' },
      { name: 'coverImage', type: 'url' },
      { name: 'coverAlt', type: 'string', maxLength: 200 },
      { name: 'status', type: 'string', enum: ['draft', 'published', 'archived'], default: 'draft', indexed: true },
      { name: 'featured', type: 'boolean', default: false, indexed: true },
      { name: 'authorId', type: 'string', indexed: true },
      { name: 'categoryId', type: 'string', indexed: true },
      { name: 'tags', type: 'array', of: 'string' },
      { name: 'readingMinutes', type: 'integer', default: 1 },
      { name: 'views', type: 'integer', default: 0 },
      { name: 'likes', type: 'integer', default: 0 },
      { name: 'comments', type: 'integer', default: 0 },
      { name: 'publishedAt', type: 'datetime', indexed: true },
      { name: 'scheduledAt', type: 'datetime', indexed: true },
      { name: 'metaTitle', type: 'string', maxLength: 200 },
      { name: 'metaDescription', type: 'text' },
      { name: 'ogImage', type: 'url' },
      { name: 'canonicalUrl', type: 'url' },
      { name: 'focusKeyword', type: 'string', maxLength: 120 },
      { name: 'noindex', type: 'boolean', default: false },
      { name: 'sitemapExclude', type: 'boolean', default: false },
      { name: 'access', type: 'string', enum: ['free', 'members'], default: 'free', indexed: true },
    ],
    indexes: [
      { name: 'posts_slug_idx', fields: ['slug'], unique: true },
      { name: 'posts_status_idx', fields: ['status'] },
      { name: 'posts_published_idx', fields: ['publishedAt'] },
      { name: 'posts_author_idx', fields: ['authorId'] },
      { name: 'posts_category_idx', fields: ['categoryId'] },
      { name: 'posts_featured_idx', fields: ['featured'] },
    ],
  },

  /* ---- Tags ---- */
  {
    name: 'tags',
    fields: [
      { name: 'name', type: 'string', required: true, maxLength: 40 },
      { name: 'slug', type: 'string', required: true, unique: true, indexed: true },
      { name: 'description', type: 'text' },
      { name: 'postCount', type: 'integer', default: 0 },
    ],
    indexes: [
      { name: 'tags_slug_idx', fields: ['slug'], unique: true },
    ],
  },

  /* ---- Comments ---- */
  {
    name: 'comments',
    fields: [
      { name: 'postId', type: 'string', required: true, indexed: true },
      { name: 'authorName', type: 'string', maxLength: 80 },
      { name: 'authorId', type: 'string', indexed: true },
      { name: 'content', type: 'text', required: true },
      { name: 'status', type: 'string', enum: ['pending', 'approved', 'spam', 'rejected'], default: 'pending', indexed: true },
      { name: 'parentId', type: 'string', indexed: true },
      { name: 'likes', type: 'integer', default: 0 },
    ],
    indexes: [
      { name: 'comments_post_idx', fields: ['postId'] },
      { name: 'comments_status_idx', fields: ['status'] },
    ],
  },

  /* ---- Likes (post likes by users) ---- */
  {
    name: 'likes',
    fields: [
      { name: 'postId', type: 'string', required: true, indexed: true },
      { name: 'userId', type: 'string', required: true, indexed: true },
    ],
    indexes: [
      { name: 'likes_post_user_idx', fields: ['postId', 'userId'], unique: true },
    ],
  },

  /* ---- Bookmarks ---- */
  {
    name: 'bookmarks',
    fields: [
      { name: 'userId', type: 'string', required: true, indexed: true },
      { name: 'postId', type: 'string', required: true, indexed: true },
    ],
    indexes: [
      { name: 'bookmarks_user_post_idx', fields: ['userId', 'postId'], unique: true },
    ],
  },

  /* ---- Pages (CMS static pages) ---- */
  {
    name: 'pages',
    fields: [
      { name: 'title', type: 'string', required: true, maxLength: 200 },
      { name: 'slug', type: 'string', required: true, unique: true, indexed: true },
      { name: 'content', type: 'text', searchable: true },
      { name: 'contentHtml', type: 'text' },
      { name: 'status', type: 'string', enum: ['draft', 'published'], default: 'draft', indexed: true },
      { name: 'showInNav', type: 'boolean', default: false },
      { name: 'navOrder', type: 'integer', default: 0 },
      { name: 'metaTitle', type: 'string', maxLength: 200 },
      { name: 'metaDescription', type: 'text' },
    ],
    indexes: [
      { name: 'pages_slug_idx', fields: ['slug'], unique: true },
    ],
  },

  /* ---- Docs (documentation CMS) ---- */
  {
    name: 'docs',
    fields: [
      { name: 'title', type: 'string', required: true, maxLength: 200 },
      { name: 'slug', type: 'string', required: true, unique: true, indexed: true },
      { name: 'category', type: 'string', indexed: true, maxLength: 60 },
      { name: 'section', type: 'string', maxLength: 60 },
      { name: 'content', type: 'text', required: true, searchable: true },
      { name: 'contentHtml', type: 'text' },
      { name: 'order', type: 'integer', default: 0 },
      { name: 'status', type: 'string', enum: ['draft', 'published'], default: 'draft', indexed: true },
    ],
    indexes: [
      { name: 'docs_slug_idx', fields: ['slug'], unique: true },
      { name: 'docs_category_idx', fields: ['category'] },
    ],
  },

  /* ---- FAQ items ---- */
  {
    name: 'faq_items',
    fields: [
      { name: 'question', type: 'string', required: true, maxLength: 300, searchable: true },
      { name: 'answer', type: 'text', required: true, searchable: true },
      { name: 'answerHtml', type: 'text' },
      { name: 'category', type: 'string', indexed: true, maxLength: 60 },
      { name: 'order', type: 'integer', default: 0 },
      { name: 'status', type: 'string', enum: ['draft', 'published'], default: 'draft', indexed: true },
    ],
    indexes: [
      { name: 'faq_category_idx', fields: ['category'] },
    ],
  },

  /* ---- Settings (platform key-value config) ---- */
  {
    name: 'settings',
    fields: [
      { name: 'key', type: 'string', required: true, unique: true, indexed: true },
      { name: 'value', type: 'text' },
      { name: 'type', type: 'string', enum: ['string', 'number', 'boolean', 'json'], default: 'string' },
      { name: 'category', type: 'string', indexed: true },
      { name: 'description', type: 'text' },
    ],
    indexes: [
      { name: 'settings_key_idx', fields: ['key'], unique: true },
    ],
  },

  /* ---- Media library ---- */
  {
    name: 'media',
    fields: [
      { name: 'name', type: 'string', required: true, maxLength: 200 },
      { name: 'path', type: 'string', required: true, indexed: true },
      { name: 'url', type: 'url' },
      { name: 'mimeType', type: 'string', indexed: true },
      { name: 'size', type: 'integer' },
      { name: 'width', type: 'integer' },
      { name: 'height', type: 'integer' },
      { name: 'alt', type: 'string', maxLength: 300 },
      { name: 'uploadedBy', type: 'string', indexed: true },
    ],
    indexes: [
      { name: 'media_path_idx', fields: ['path'] },
    ],
  },

  /* ---- Newsletter subscribers ---- */
  {
    name: 'subscribers',
    fields: [
      { name: 'email', type: 'email', required: true, unique: true, indexed: true },
      { name: 'status', type: 'string', enum: ['pending', 'subscribed', 'unsubscribed', 'bounced'], default: 'pending', indexed: true },
      { name: 'token', type: 'string', unique: true, indexed: true },
      { name: 'source', type: 'string', maxLength: 60 },
    ],
    indexes: [
      { name: 'subscribers_email_idx', fields: ['email'], unique: true },
    ],
  },

  /* ---- Audit logs (admin activity trail) ---- */
  {
    name: 'audit_logs',
    fields: [
      { name: 'actor', type: 'string', indexed: true },
      { name: 'action', type: 'string', required: true, indexed: true },
      { name: 'resource', type: 'string', indexed: true },
      { name: 'resourceId', type: 'string' },
      { name: 'details', type: 'json' },
      { name: 'ipAddress', type: 'string' },
      { name: 'status', type: 'string', enum: ['success', 'failure'], default: 'success' },
    ],
    indexes: [
      { name: 'audit_actor_idx', fields: ['actor'] },
      { name: 'audit_action_idx', fields: ['action'] },
      { name: 'audit_resource_idx', fields: ['resource'] },
    ],
  },

  /* ---- Email audit log (comprehensive email system) ---- */
  {
    name: 'email_log',
    fields: [
      { name: 'to', type: 'email', required: true, indexed: true },
      { name: 'subject', type: 'string', maxLength: 300 },
      { name: 'template', type: 'string', maxLength: 60, indexed: true },
      { name: 'provider', type: 'string', enum: ['smtp', 'lightbase', 'none'], default: 'smtp' },
      { name: 'status', type: 'string', enum: ['sent', 'failed'], default: 'sent', indexed: true },
      { name: 'error', type: 'text' },
      { name: 'correlationKey', type: 'string', maxLength: 120, indexed: true },
      { name: 'meta', type: 'json' },
      { name: 'sentAt', type: 'datetime', required: true, indexed: true },
    ],
    indexes: [
      { name: 'email_log_to_idx', fields: ['to'] },
      { name: 'email_log_sent_idx', fields: ['sentAt'] },
      { name: 'email_log_template_idx', fields: ['template'] },
    ],
  },

  /* ---- Post revisions (history + rollback) ---- */
  {
    name: 'post_revisions',
    fields: [
      { name: 'postId', type: 'string', required: true, indexed: true },
      { name: 'title', type: 'string', required: true, maxLength: 220 },
      { name: 'content', type: 'text' },
      { name: 'excerpt', type: 'text' },
      { name: 'editorId', type: 'string', indexed: true },
      { name: 'note', type: 'string', maxLength: 200 },
      { name: 'createdAt', type: 'datetime', required: true, indexed: true },
    ],
    indexes: [
      { name: 'revisions_post_idx', fields: ['postId'] },
      { name: 'revisions_created_idx', fields: ['createdAt'] },
    ],
  },

  /* ---- Redirect manager (301/302 + slug change capture) ---- */
  {
    name: 'redirects',
    fields: [
      { name: 'fromPath', type: 'string', required: true, indexed: true },
      { name: 'toPath', type: 'string', required: true },
      { name: 'kind', type: 'string', enum: ['301', '302'], default: '301' },
      { name: 'hits', type: 'integer', default: 0 },
      { name: 'createdAt', type: 'datetime', required: true },
    ],
    indexes: [
      { name: 'redirects_from_idx', fields: ['fromPath'], unique: true },
    ],
  },

  /* ---- Contact messages ---- */
  {
    name: 'messages',
    fields: [
      { name: 'name', type: 'string', required: true, maxLength: 120 },
      { name: 'email', type: 'email', required: true, indexed: true },
      { name: 'subject', type: 'string', maxLength: 200 },
      { name: 'body', type: 'text', required: true },
      { name: 'status', type: 'string', enum: ['new', 'read', 'replied', 'archived'], default: 'new', indexed: true },
    ],
    indexes: [
      { name: 'messages_status_idx', fields: ['status'] },
    ],
  },

  /* ---- Follows (user follows user/author/category) ---- */
  {
    name: 'follows',
    fields: [
      { name: 'followerId', type: 'string', required: true, indexed: true },
      { name: 'followingId', type: 'string', required: true, indexed: true },
      { name: 'entityType', type: 'string', enum: ['user', 'author', 'category'], default: 'user', indexed: true },
      { name: 'frequency', type: 'string', enum: ['instant', 'daily', 'weekly'], default: 'daily' },
    ],
    indexes: [
      { name: 'follows_pair_idx', fields: ['followerId', 'followingId'], unique: true },
      { name: 'follows_entity_idx', fields: ['entityType', 'followingId'] },
    ],
  },

  /* ---- Search term analytics ---- */
  {
    name: 'search_terms',
    fields: [
      { name: 'term', type: 'string', required: true, indexed: true, maxLength: 200 },
      { name: 'results', type: 'integer', default: 0 },
      { name: 'userId', type: 'string', indexed: true },
      { name: 'createdAt', type: 'datetime', required: true, indexed: true },
    ],
    indexes: [
      { name: 'search_terms_term_idx', fields: ['term'] },
      { name: 'search_terms_created_idx', fields: ['createdAt'] },
    ],
  },

  /* ---- Email open tracking (newsletter pixel) ---- */
  {
    name: 'email_opens',
    fields: [
      { name: 'openId', type: 'string', required: true, indexed: true },
      { name: 'emailLogId', type: 'string', indexed: true },
      { name: 'correlationKey', type: 'string', maxLength: 120, indexed: true },
      { name: 'recipient', type: 'email' },
      { name: 'opens', type: 'integer', default: 1 },
      { name: 'lastOpenedAt', type: 'datetime', required: true },
      { name: 'userAgent', type: 'string', maxLength: 300 },
    ],
    indexes: [
      { name: 'email_opens_open_idx', fields: ['openId'], unique: true },
      { name: 'email_opens_corr_idx', fields: ['correlationKey'] },
    ],
  },

  /* ---- Page view captures (referrer analytics) ---- */
  {
    name: 'page_views',
    fields: [
      { name: 'postId', type: 'string', indexed: true },
      { name: 'path', type: 'string', maxLength: 300 },
      { name: 'referrerHost', type: 'string', maxLength: 200, indexed: true },
      { name: 'userId', type: 'string', indexed: true },
      { name: 'createdAt', type: 'datetime', required: true, indexed: true },
    ],
    indexes: [
      { name: 'page_views_post_idx', fields: ['postId'] },
      { name: 'page_views_created_idx', fields: ['createdAt'] },
    ],
  },

  /* ---- Membership tiers (monetization) ---- */
  {
    name: 'membership_tiers',
    fields: [
      { name: 'name', type: 'string', required: true, maxLength: 80 },
      { name: 'slug', type: 'string', required: true, unique: true, indexed: true },
      { name: 'description', type: 'text' },
      { name: 'priceMonthly', type: 'number', default: 0 },
      { name: 'currency', type: 'string', default: 'USD', maxLength: 8 },
      { name: 'benefits', type: 'array', of: 'string' },
      { name: 'sortOrder', type: 'integer', default: 0 },
      { name: 'active', type: 'boolean', default: true, indexed: true },
    ],
    indexes: [
      { name: 'tiers_slug_idx', fields: ['slug'], unique: true },
    ],
  },

  /* ---- Subscriptions (user membership state) ---- */
  {
    name: 'subscriptions',
    fields: [
      { name: 'userId', type: 'string', required: true, indexed: true },
      { name: 'tierId', type: 'string', required: true, indexed: true },
      { name: 'status', type: 'string', enum: ['active', 'cancelled', 'expired'], default: 'active', indexed: true },
      { name: 'startedAt', type: 'datetime', required: true },
      { name: 'currentPeriodEnd', type: 'datetime', indexed: true },
      { name: 'cancelledAt', type: 'datetime' },
    ],
    indexes: [
      { name: 'subs_user_idx', fields: ['userId'] },
      { name: 'subs_status_idx', fields: ['status'] },
    ],
  },

  /* ---- Reading history ---- */
  {
    name: 'reading_history',
    fields: [
      { name: 'userId', type: 'string', required: true, indexed: true },
      { name: 'postId', type: 'string', required: true, indexed: true },
      { name: 'readAt', type: 'datetime', required: true, indexed: true },
      { name: 'progress', type: 'integer', default: 0 },
    ],
    indexes: [
      { name: 'history_user_post_idx', fields: ['userId', 'postId'], unique: true },
      { name: 'history_user_read_idx', fields: ['userId', 'readAt'] },
    ],
  },

  /* ---- Notifications ---- */
  {
    name: 'notifications',
    fields: [
      { name: 'userId', type: 'string', required: true, indexed: true },
      { name: 'type', type: 'string', required: true, indexed: true },
      { name: 'actorId', type: 'string', indexed: true },
      { name: 'actorName', type: 'string', maxLength: 80 },
      { name: 'postId', type: 'string', indexed: true },
      { name: 'postTitle', type: 'string', maxLength: 200 },
      { name: 'commentId', type: 'string' },
      { name: 'message', type: 'text' },
      { name: 'read', type: 'boolean', default: false, indexed: true },
    ],
    indexes: [
      { name: 'notifications_user_idx', fields: ['userId'] },
      { name: 'notifications_read_idx', fields: ['read'] },
    ],
  },

  /* ---- Post series (collections of posts) ---- */
  {
    name: 'series',
    fields: [
      { name: 'title', type: 'string', required: true, maxLength: 200 },
      { name: 'slug', type: 'string', required: true, unique: true, indexed: true },
      { name: 'description', type: 'text' },
      { name: 'authorId', type: 'string', required: true, indexed: true },
      { name: 'postIds', type: 'array', of: 'string' },
      { name: 'status', type: 'string', enum: ['draft', 'published'], default: 'draft', indexed: true },
    ],
    indexes: [
      { name: 'series_slug_idx', fields: ['slug'], unique: true },
      { name: 'series_author_idx', fields: ['authorId'] },
    ],
  },
];

/* ============================================================
   Runner
   ============================================================ */

async function ensureSchema(spec: SchemaSpec): Promise<'created' | 'exists' | 'migrated'> {
  try {
    const existing = await collections.get(spec.name);
    // Collection exists — check for missing fields/indexes and merge them in.
    // This Lightbase instance supports in-place schema updates via PUT as long
    // as the full payload (name + fields + indexes) is provided.
    const existingFields = new Set((existing.fields ?? []).map((f) => f.name));
    const missingFields = spec.fields.filter((f) => !existingFields.has(f.name));
    const existingIdx = new Set((existing.indexes ?? []).map((i) => i.name));
    const missingIdx = spec.indexes.filter((i) => !existingIdx.has(i.name));

    if (missingFields.length === 0 && missingIdx.length === 0) return 'exists';

    // Merge: existing field definitions win (preserves any live tweaks);
    // new fields are appended. Existing indexes win; new indexes appended.
    const mergedFields = [...(existing.fields ?? []), ...missingFields];
    const mergedIndexes = [...(existing.indexes ?? []), ...missingIdx];
    await collections.update(spec.name, mergedFields, mergedIndexes);
    return 'migrated';
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'status' in err && err.status === 404) {
      await collections.create(spec.name, spec.fields, spec.indexes);
      return 'created';
    }
    throw err;
  }
}

async function main() {
  console.log('─'.repeat(60));
  console.log('HalalBlog — Lightbase collection setup');
  console.log('─'.repeat(60));

  const ok = await ping();
  if (!ok) {
    console.warn('[setup] Could not reach Lightbase. Skipping collection setup.');
    console.warn('[setup] The dev server will still start. Data features will fail until Lightbase is reachable.');
    return;
  }

  console.log('[setup] Connected to Lightbase. Synchronising collections...\n');

  let created = 0;
  let exists = 0;
  let migrated = 0;
  let failed = 0;

  for (const spec of SCHEMAS) {
    try {
      const result = await ensureSchema(spec);
      if (result === 'created') {
        created++;
        console.log(`  + created  ${spec.name}`);
      } else if (result === 'migrated') {
        migrated++;
        console.log(`  ~ migrated ${spec.name}`);
      } else {
        exists++;
        console.log(`  = exists   ${spec.name}`);
      }
    } catch (err: unknown) {
      failed++;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  ! failed   ${spec.name}: ${msg}`);
    }
  }

  console.log(`\n[setup] Done. ${created} created, ${migrated} migrated, ${exists} exist, ${failed} failed.`);
  console.log('─'.repeat(60));
}

main().catch((err) => {
  console.error('[setup] Fatal error:', err);
  // Exit 0 so the sandbox dev server can still start.
  process.exit(0);
});
