import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getSettings, saveSettings, listEvents, addEvent, deleteEvent, replaceAll, feedStatus, kvGet } from './db.js';
import { FEEDS, runFeed, startFeeds } from './feeds.js';
import { publicSettings, SCHEMA } from '../shared/schema.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8080);
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const app = Fastify({ logger: { level: process.env.LOG_LEVEL || 'info' }, bodyLimit: 20 * 1024 * 1024 });
await app.register(fastifyWebsocket);

// ---------- admin auth (HTTP Basic) ----------
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}
function isAdminPath(req) {
  let p = req.url.split('?')[0];
  try { p = decodeURIComponent(p); } catch { return true; } // malformed: treat as protected
  p = p.replace(/\\/g, '/').replace(/\/+/g, '/').toLowerCase();
  const route = (req.routeOptions && req.routeOptions.url) || '';
  return p.startsWith('/admin') || p.startsWith('/api/admin') || route.startsWith('/api/admin') || route.startsWith('/admin');
}
app.addHook('onRequest', async (req, reply) => {
  if (!isAdminPath(req)) return;
  if (!ADMIN_PASSWORD) {
    reply.code(503).type('text/plain').send('Set ADMIN_PASSWORD in docker-compose.yml to use the admin page.');
    return reply;
  }
  const [scheme, encoded] = (req.headers.authorization || '').split(' ');
  if (scheme === 'Basic' && encoded) {
    const [user, ...rest] = Buffer.from(encoded, 'base64').toString().split(':');
    if (safeEqual(user, ADMIN_USER) && safeEqual(rest.join(':'), ADMIN_PASSWORD)) return;
  }
  reply.code(401).header('WWW-Authenticate', 'Basic realm="The Colony admin"').send('Authentication required');
  return reply;
});

// ---------- static files ----------
await app.register(fastifyStatic, { root: path.join(ROOT, 'public'), prefix: '/' });
const fontDirs = {
  oswald: '@fontsource-variable/oswald', fraunces: '@fontsource-variable/fraunces', 'space-grotesk': '@fontsource-variable/space-grotesk',
  'bebas-neue': '@fontsource/bebas-neue', 'ibm-plex-mono': '@fontsource/ibm-plex-mono'
};
for (const [name, pkg] of Object.entries(fontDirs)) {
  await app.register(fastifyStatic, { root: path.join(ROOT, 'node_modules', pkg), prefix: `/fonts/${name}/`, decorateReply: false, maxAge: '30d' });
}
await app.register(fastifyStatic, { root: path.join(ROOT, 'shared'), prefix: '/shared/', decorateReply: false });

app.get('/', (req, reply) => reply.redirect('/display/'));
app.get('/healthz', () => ({ ok: true }));

// ---------- live updates to displays ----------
const clients = new Set();
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const ws of clients) { try { ws.send(data); } catch { /* ignore */ } }
}
app.get('/ws', { websocket: true }, (socket) => {
  clients.add(socket);
  socket.on('close', () => clients.delete(socket));
  socket.on('message', () => {}); // displays only listen
});
// keep connections alive through proxies
setInterval(() => broadcast({ type: 'ping', t: Date.now() }), 30000);

// ---------- public API (display) ----------
app.get('/api/state', () => {
  const s = getSettings();
  const wx = kvGet('wx');
  return {
    settings: publicSettings(s),
    events: listEvents(),
    // weather older than 2 hours is ignored so a stalled feed never leaves it raining forever
    wx: wx && Date.now() - wx.at < 2 * 3600000 ? wx : null,
    location: { lat: s.sources.weather.lat, lon: s.sources.weather.lon },
    serverTime: Date.now()
  };
});

// ---------- admin API ----------
app.get('/api/admin/settings', () => getSettings());
app.put('/api/admin/settings', (req) => {
  const current = getSettings();
  const incoming = req.body || {};
  // keep the stored calendar URL if the admin sent back the masked value
  if (incoming.sources?.calendar?.url === '••••') incoming.sources.calendar.url = current.sources.calendar.url;
  const saved = saveSettings(incoming);
  broadcast({ type: 'settings', settings: publicSettings(saved) });
  return saved;
});
app.get('/api/admin/schema', () => SCHEMA);
app.get('/api/admin/events', () => listEvents(2000).reverse());
app.post('/api/admin/events', (req, reply) => {
  const b = req.body || {};
  const e = addEvent({ ts: b.ts || Date.now(), type: b.type, source: 'admin', magnitude: b.magnitude, label: b.label, detail: b.detail });
  if (!e) return reply.code(409).send({ error: 'duplicate' });
  broadcast({ type: 'event', event: e, live: Math.abs(Date.now() - e.ts) < 10 * 60000 });
  return e;
});
app.delete('/api/admin/events/:id', (req) => {
  const ok = deleteEvent(req.params.id);
  if (ok) broadcast({ type: 'events-changed' });
  return { ok };
});
app.post('/api/admin/reload', () => { broadcast({ type: 'reload' }); return { ok: true, displays: clients.size }; });
app.get('/api/admin/status', () => ({
  displays: clients.size,
  feeds: Object.keys(FEEDS).map((name) => ({ name, every: FEEDS[name].every, ...(feedStatus().find((f) => f.name === name) || {}) })),
  events: listEvents(100000).length,
  uptime: process.uptime()
}));
app.post('/api/admin/feeds/:name/run', async (req, reply) => {
  if (!FEEDS[req.params.name]) return reply.code(404).send({ error: 'unknown feed' });
  return runFeed(req.params.name, (e) => broadcast({ type: 'event', event: e, live: Math.abs(Date.now() - e.ts) < 10 * 60000 }));
});
app.get('/api/admin/backup', (req, reply) => {
  const stamp = new Date().toISOString().slice(0, 10);
  reply.header('Content-Disposition', `attachment; filename="colony-backup-${stamp}.json"`);
  return { version: 1, exportedAt: new Date().toISOString(), settings: getSettings(), events: listEvents(1000000) };
});
app.post('/api/admin/restore', (req, reply) => {
  const b = req.body;
  if (!b || typeof b !== 'object' || !b.settings) return reply.code(400).send({ error: 'Not a colony backup file' });
  replaceAll({ settings: b.settings, events: b.events });
  broadcast({ type: 'reload' });
  return { ok: true };
});

startFeeds((e) => broadcast({ type: 'event', event: e, live: Math.abs(Date.now() - e.ts) < 10 * 60000 }), app.log);

await app.listen({ port: PORT, host: '0.0.0.0' });
if (!ADMIN_PASSWORD) app.log.warn('ADMIN_PASSWORD is not set: the admin page is disabled.');
