import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { defaults, sanitize } from '../shared/schema.js';

const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new Database(path.join(DATA_DIR, 'colony.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    type TEXT NOT NULL,
    source TEXT NOT NULL,
    magnitude REAL,
    label TEXT,
    detail TEXT,
    external_id TEXT UNIQUE,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
  CREATE TABLE IF NOT EXISTS feed_status (
    name TEXT PRIMARY KEY, last_run INTEGER, last_ok INTEGER, last_error TEXT, added INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, json TEXT NOT NULL);
`);

// ---------- settings ----------
export function getSettings() {
  const row = db.prepare('SELECT json FROM settings WHERE id = 1').get();
  if (row) return sanitize(JSON.parse(row.json));
  const s = defaults();
  s.colony.startDate = new Date().toISOString().slice(0, 10);
  saveSettings(s);
  return s;
}

export function saveSettings(input) {
  const clean = sanitize(input);
  db.prepare('INSERT INTO settings (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json').run(JSON.stringify(clean));
  return clean;
}

// ---------- events ----------
const rowToEvent = (r) => ({ id: r.id, ts: r.ts, type: r.type, source: r.source, magnitude: r.magnitude, label: r.label, detail: r.detail, externalId: r.external_id });

export function listEvents(limit = 5000) {
  return db.prepare('SELECT * FROM events ORDER BY ts DESC LIMIT ?').all(limit).map(rowToEvent).reverse();
}

const insertStmt = db.prepare(`INSERT OR IGNORE INTO events (ts, type, source, magnitude, label, detail, external_id, created_at)
  VALUES (@ts, @type, @source, @magnitude, @label, @detail, @externalId, @createdAt)`);

/** Insert an event; returns the stored event, or null if it was a duplicate. */
export function addEvent(e) {
  const info = insertStmt.run({
    ts: Math.round(Number(e.ts) || Date.now()),
    type: String(e.type || 'test').slice(0, 32),
    source: String(e.source || 'manual').slice(0, 32),
    magnitude: e.magnitude == null || e.magnitude === '' ? null : Number(e.magnitude),
    label: e.label ? String(e.label).slice(0, 80) : null,
    detail: e.detail ? String(e.detail).slice(0, 300) : null,
    externalId: e.externalId ? String(e.externalId).slice(0, 200) : null,
    createdAt: Date.now()
  });
  if (!info.changes) return null;
  return rowToEvent(db.prepare('SELECT * FROM events WHERE id = ?').get(info.lastInsertRowid));
}

export function deleteEvent(id) {
  return db.prepare('DELETE FROM events WHERE id = ?').run(Number(id)).changes > 0;
}

export function replaceAll({ settings, events }) {
  const tx = db.transaction(() => {
    if (settings) saveSettings(settings);
    if (Array.isArray(events)) {
      db.prepare('DELETE FROM events').run();
      for (const e of events) addEvent(e);
    }
  });
  tx();
}

// ---------- feed status + small key/value cache ----------
export function setFeedStatus(name, { ok, error, added }) {
  const now = Date.now();
  db.prepare(`INSERT INTO feed_status (name, last_run, last_ok, last_error, added) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET last_run = excluded.last_run,
      last_ok = COALESCE(excluded.last_ok, feed_status.last_ok),
      last_error = excluded.last_error,
      added = feed_status.added + excluded.added`)
    .run(name, now, ok ? now : null, error || null, added || 0);
}

export function feedStatus() {
  return db.prepare('SELECT * FROM feed_status ORDER BY name').all();
}

export function kvGet(key, fallback = null) {
  const row = db.prepare('SELECT json FROM kv WHERE key = ?').get(key);
  return row ? JSON.parse(row.json) : fallback;
}

export function kvSet(key, value) {
  db.prepare('INSERT INTO kv (key, json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json').run(key, JSON.stringify(value));
}
