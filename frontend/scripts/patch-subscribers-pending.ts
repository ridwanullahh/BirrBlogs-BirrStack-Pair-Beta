// BismiLLAH Ar-Rahman Ar-Roheem.
// Patch subscribers schema for double opt-in: delete + recreate with 'pending' enum.
// Run: npx tsx scripts/patch-subscribers-pending.ts
import 'dotenv/config';
import { collections, documents } from '../src/lib/lightbase';

async function main() {
  // 1) Save existing subscriber rows (there should be at most one demo row).
  const existing = await documents<Record<string, unknown>>('subscribers').list({ limit: 100 });
  console.log(`[patch] existing subscribers: ${existing.length}`);

  // 2) Delete the collection (schema change is not supported in place).
  await collections.delete('subscribers');
  console.log('[patch] deleted subscribers collection');

  // 3) Recreate with 'pending' in the enum.
  await collections.create(
    'subscribers',
    [
      { name: 'email', type: 'email', required: true, unique: true, indexed: true },
      { name: 'status', type: 'string', enum: ['pending', 'subscribed', 'unsubscribed', 'bounced'], default: 'pending', indexed: true },
      { name: 'token', type: 'string', unique: true, indexed: true },
      { name: 'source', type: 'string', maxLength: 60 },
      { name: 'confirmedAt', type: 'datetime' },
      { name: 'unsubscribedAt', type: 'datetime' },
    ],
    [{ name: 'subscribers_email_idx', fields: ['email'], unique: true }],
  );
  console.log('[patch] recreated subscribers collection with double opt-in states');

  // 4) Restore prior rows (mapped to new states).
  for (const row of existing) {
    await documents('subscribers').insert({ ...row });
  }
  console.log(`[patch] restored ${existing.length} rows`);
}

main().catch((e) => {
  console.error('[patch] failed:', e);
  process.exit(1);
});
