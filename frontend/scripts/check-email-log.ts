// BismiLLAH Ar-Rahman Ar-Roheem.
// Inspect email_log rows. Run: npx tsx scripts/check-email-log.ts
import 'dotenv/config';
import { documents } from '../src/lib/lightbase';

interface LogRow { to: string; subject: string; template: string; status: string; provider: string; error?: string; sentAt: string }

const logs = await documents<LogRow>('email_log').list({ limit: 20, order: '-sentAt' });
console.log(`email_log rows: ${logs.length}`);
for (const l of logs) {
  console.log(`${l.sentAt?.slice(0, 19)} | ${l.to} | ${l.template} | ${l.status} | ${l.provider} ${l.error ? '| ' + l.error.slice(0, 80) : ''}`);
}
if (logs.length === 0) console.log('(empty)');
