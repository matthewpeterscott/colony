// The colony engine. Deterministic: the same seed, founding date, growth rate and event log
// always produce the same nest, so the server only stores events, never the nest itself.
// Used by the display (to draw) and could be used server-side (snapshots, time-lapse).

export const W = 1180;
export const H = 820;
export const SURFACE = 236;
export const ENTRANCE = { x: 760, y: SURFACE + 2 };
const DAY = 86400000;
const MAX_SEGS = 260;
const BASE_SEGS = 5;
const SEGS_PER_DAY = 0.17;

export function rng(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The full growth plan for a seed: every tunnel the colony will ever dig, in order.
const planCache = new Map();
export function plan(seed) {
  if (planCache.has(seed)) return planCache.get(seed);
  const r = rng(seed);
  const nodes = [
    { x: ENTRANCE.x, y: ENTRANCE.y, segs: [], chamber: null },
    { x: 742, y: 322, segs: [], chamber: { rx: 46, ry: 20, queen: true } }
  ];
  const segs = [{ a: 0, b: 1, x0: ENTRANCE.x, y0: ENTRANCE.y, cx: 772, cy: 282, x1: 742, y1: 322 }];
  nodes[0].segs.push(0); nodes[1].segs.push(0);
  let guard = 0;
  while (segs.length < MAX_SEGS && guard < MAX_SEGS * 60) {
    guard++;
    const pi = 1 + Math.floor(Math.pow(r(), 0.65) * (nodes.length - 1));
    const p = nodes[pi];
    const ang = Math.PI / 2 + (r() * 2 - 1) * 1.55;
    const len = 55 + r() * 75;
    const x = p.x + Math.cos(ang) * len;
    const y = p.y + Math.sin(ang) * len * 0.75;
    if (x < 50 || x > W - 50 || y < 300 || y > H - 30) continue;
    let ok = true;
    for (const n of nodes) { const dx = n.x - x, dy = n.y - y; if (dx * dx + dy * dy < 1600) { ok = false; break; } }
    if (!ok) continue;
    const L = Math.hypot(x - p.x, y - p.y);
    const b = (r() * 2 - 1) * L * 0.35;
    const si = segs.length;
    segs.push({ a: pi, b: nodes.length, x0: p.x, y0: p.y, cx: (p.x + x) / 2 - ((y - p.y) / L) * b, cy: (p.y + y) / 2 + ((x - p.x) / L) * b, x1: x, y1: y, len: L });
    const chamber = r() < 0.34 ? { rx: 18 + r() * 22, ry: 9 + r() * 7 } : null;
    nodes.push({ x, y, segs: [si], chamber, spareRx: 16 + r() * 18, spareRy: 9 + r() * 6 });
    p.segs.push(si);
  }
  segs[0].len = Math.hypot(segs[0].x1 - segs[0].x0, segs[0].y1 - segs[0].y0);
  const out = { nodes, segs };
  planCache.set(seed, out);
  return out;
}

export function point(s, t) {
  const u = 1 - t;
  return {
    x: u * u * s.x0 + 2 * u * t * s.cx + t * t * s.x1,
    y: u * u * s.y0 + 2 * u * t * s.cy + t * t * s.y1,
    a: Math.atan2(2 * u * (s.cy - s.y0) + 2 * t * (s.y1 - s.cy), 2 * u * (s.cx - s.x0) + 2 * t * (s.x1 - s.cx))
  };
}

const DEFAULT_LABELS = {
  quake: (e) => e.label || `Quake M${Number(e.magnitude || 0).toFixed(1)}`,
  launch: (e) => e.label || 'Rocket launch',
  solar: (e) => e.label || 'Solar storm',
  frost: (e) => e.label || 'Frost',
  snow: (e) => e.label || 'Snow',
  heat: (e) => e.label || 'Heatwave',
  personal: (e) => e.label || 'Personal',
  test: (e) => e.label || 'Test event'
};

/**
 * Build the colony as it stands at `now`.
 * @param {object} o
 * @param {number} o.seed
 * @param {number} o.startTs  founding time (ms)
 * @param {number} o.now      time to build for (ms)
 * @param {number} o.growthRate
 * @param {Array}  o.events   [{id, ts, type, magnitude, label}]
 * @param {object} o.rules    {quake:'cave-in', ...}
 * @param {number} o.caveInHours
 */
export function buildColony(o) {
  const { nodes, segs } = plan(o.seed);
  const days = Math.max(0, (o.now - o.startTs) / DAY);
  const g = o.growthRate || 1;
  const progress = BASE_SEGS + days * SEGS_PER_DAY * g;
  const count = Math.min(segs.length, Math.floor(progress));
  const digging = count < segs.length ? { seg: count, frac: progress - Math.floor(progress) } : null;
  const segTime = (k) => (k < BASE_SEGS ? o.startTs : o.startTs + ((k - BASE_SEGS) / (SEGS_PER_DAY * g)) * DAY);

  // Which nodes exist so far: node 0 and 1 always; node k+1 exists once seg k is dug.
  const nodeAlive = (ni) => ni <= 1 || nodes[ni].segs[0] < count;

  const chambers = new Map(); // node index -> {rx, ry, queen, event}
  for (let i = 0; i < nodes.length; i++) if (nodes[i].chamber && nodeAlive(i)) chambers.set(i, { ...nodes[i].chamber });

  // Events, oldest first. Each kept event claims the newest node dug at or after its time.
  const rules = o.rules || {};
  const evs = (o.events || [])
    .filter((e) => e.ts >= o.startTs && e.ts <= o.now && (rules[e.type] || 'chamber') !== 'ignore')
    .sort((a, b) => a.ts - b.ts);
  const claimed = new Set([1]);
  const labels = [];
  const caveIns = [];
  const frosts = [];
  for (const e of evs) {
    let k = 0;
    while (k < count && segTime(k) < e.ts) k++;
    let ni = Math.min(count, Math.max(1, k)) ; // node index = seg index + 1 (seg k ends at node k+1)
    ni = Math.min(ni, count); // newest existing node is `count`
    while (ni > 1 && claimed.has(ni)) ni--;
    if (ni <= 1 || claimed.has(ni)) continue;
    claimed.add(ni);
    const n = nodes[ni];
    const ch = chambers.get(ni) || { rx: n.spareRx, ry: n.spareRy };
    ch.event = e;
    chambers.set(ni, ch);
    const label = (DEFAULT_LABELS[e.type] || ((x) => x.label || x.type))(e);
    labels.push({ node: ni, x: n.x, y: n.y, rx: ch.rx, text: label, ts: e.ts, type: e.type, id: e.id });
    const rule = rules[e.type] || 'chamber';
    if (rule === 'cave-in') {
      const hours = (o.now - e.ts) / 3600000;
      const total = o.caveInHours || 36;
      if (hours < total) caveIns.push({ seg: n.segs[0], repair: hours / total, event: e });
    }
    if (rule === 'frost') {
      const hours = (o.now - e.ts) / 3600000;
      if (hours < 24) frosts.push({ strength: 1 - hours / 24, event: e });
    }
  }

  let metres = 0;
  for (let k = 0; k < count; k++) metres += (segs[k].len || 0) * 0.0035;

  return {
    days,
    dayNumber: Math.floor(days) + 1,
    nodes,
    segs,
    count,
    digging,
    chambers,
    labels,
    caveIns,
    frosts,
    events: evs,
    stats: {
      ants: Math.round(30 + days * 20 + days * days * 0.01),
      chambers: chambers.size,
      metres: metres.toFixed(1)
    }
  };
}

export function antCount(days, density) {
  return Math.round(Math.min(420, 18 + days * 0.55) * (density || 1));
}
