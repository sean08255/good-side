// Runs the whole shop on one computer: node server/node.ts
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { createApp } from './app.ts';
import { openSqlite } from './db-node.ts';

const port = Number(process.env.PORT ?? 8787), db = openSqlite(process.env.DB_FILE ?? 'shop.sqlite');
if (!await db.first("SELECT name FROM sqlite_master WHERE name = 'shop'")) db.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
const setupCode = process.env.SETUP_CODE ?? String(randomInt(1e7, 1e8));

const site = new Hono(), api = createApp({ db, setupCode });
site.all('/api/*', (c) => api.fetch(c.req.raw));
site.use('/*', serveStatic({ root: './dist' }));
serve({ fetch: site.fetch, port }, () => console.log(`Shop open at http://localhost:${port}`));
if (!await db.first('SELECT id FROM shop')) console.log(`Setup code for the owner: ${setupCode}`);
