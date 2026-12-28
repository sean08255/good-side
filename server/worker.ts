import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './app.ts';
import { fromD1 } from './db.ts';

// Cloudflare serves the built pages itself and only sends /api requests here.
export default {
  fetch: (request: Request, env: { DB: D1Database; SETUP_CODE?: string }) =>
    createApp({ db: fromD1(env.DB), setupCode: env.SETUP_CODE, visitor: (c) => c.req.header('cf-connecting-ip') ?? '' }).fetch(request),
};
