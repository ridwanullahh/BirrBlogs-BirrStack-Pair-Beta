// BirrBlogs (Birr Tech Blog) API — standalone BirrStack Server entry. BismiLLAH.
import { createBirrServer } from 'birrstack-server';
import { birrblogsApp } from './app.mjs';

const jwtSecret = process.env.BIRRBLOGS_JWT_SECRET ?? process.env.BIRR_JWT_SECRET ?? undefined;

const server = createBirrServer(
  {
    port: Number(process.env.PORT ?? 8803),
    host: process.env.HOST ?? '0.0.0.0',
    title: 'BirrBlogs API',
    trustProxy: true,
    behindHttps: true,
    cors: {
      origins: (process.env.CORS_ORIGINS ?? process.env.FLEET_CORS_ORIGINS ?? '*')
        .split(',').map((s) => s.trim()).filter(Boolean),
      maxAgeSec: 600,
    },
    ...(jwtSecret ? { jwtKeys: { keys: new Map([['k1', Buffer.from(jwtSecret, 'utf8').toString('base64')]]), activeKid: 'k1' } } : {}),
  },
  [birrblogsApp],
);

const bootstrapKey = process.env.BIRR_BOOTSTRAP_ADMIN_KEY;
if (bootstrapKey && bootstrapKey.length >= 24) {
  const record = server.apiKeys.registerToken(bootstrapKey, 'bootstrap-admin', ['admin'], ['*']);
  if (record) server.log.info('bootstrap admin key registered', { id: record.id });
}

await server.listen();

const shutdown = async (signal) => {
  server.log.info('draining', { signal });
  try { await server.close(); } finally { process.exit(0); }
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
