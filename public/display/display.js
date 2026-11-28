import { buildColony, antCount, point, rng, W, H, SURFACE, ENTRANCE } from '/shared/colony.js';
import { Clock } from '/display/clock.js';
import { computeSky, drawSkyLayer, sunTimes, Weather, PREVIEW_WEATHER } from '/display/sky.js';

const PREVIEW = new URLSearchParams(location.search).has('preview');

const THEMES = {
  ember: { sky: '#0a0c11', strata: ['#2a1c13', '#23170f', '#1c130c', '#160f0a'], glow1: '#d8862f', glow2: '#e39a48', cavity: '#0d0806', event: '#4a2a11', queen: '#6a3a12', floor: '#f2b25c', ant: '#f0a54a', label: '#f0b46a', labelDim: '#a08b6c', text: '#f0dcbc', sub: '#b9a68a', grass: '#0c0907', mound: '#2e1f14', pebble: '#3b2b1f', star: '#efe4cf', alert: '#e2563b', panel: 'rgba(10,7,5,0.8)', panelBorder: 'rgba(232,170,100,0.2)' },
  moss: { sky: '#070d0b', strata: ['#1d2316', '#181d12', '#13170e', '#0f120b'], glow1: '#7fb069', glow2: '#9cc77f', cavity: '#070a05', event: '#24361a', queen: '#35501f', floor: '#c7e59a', ant: '#b9e07a', label: '#c7e59a', labelDim: '#8aa475', text: '#e3efd2', sub: '#a3b48f', grass: '#050805', mound: '#1c2414', pebble: '#2a3320', star: '#e3efd2', alert: '#e2763b', panel: 'rgba(5,9,4,0.8)', panelBorder: 'rgba(160,210,120,0.2)' },
  frost: { sky: '#070b14', strata: ['#1b2433', '#161e2b', '#121824', '#0e131d'], glow1: '#6fa8dc', glow2: '#9cc9f0', cavity: '#05080d', event: '#1d3550', queen: '#284a70', floor: '#cfe7ff', ant: '#bfe1ff', label: '#bfe1ff', labelDim: '#8aa0ba', text: '#e4f0fb', sub: '#9fb2c7', grass: '#04070c', mound: '#19212e', pebble: '#273246', star: '#e4f0fb', alert: '#ff7a6b', panel: 'rgba(4,7,12,0.8)', panelBorder: 'rgba(150,200,240,0.2)' },
  ink: { sky: '#f1ece2', strata: ['#e6dccb', '#ddd1bc', '#d3c5ae', '#c9b9a0'], glow1: '#3a3226', glow2: '#3a3226', cavity: '#fbf7ef', event: '#efdcb4', queen: '#e6c78f', floor: '#2a241c', ant: '#1d1a15', label: '#2a241c', labelDim: '#6b6152', text: '#1e1b16', sub: '#4f473b', grass: '#3a332a', mound: '#cbbca3', pebble: '#b8a88e', star: '#8a7f6c', alert: '#b8321f', panel: 'rgba(250,246,238,0.85)', panelBorder: 'rgba(40,30,20,0.2)' }
};

// ---------------- state ----------------
let settings = null;
let events = [];
let wx = null;            // current weather from the server
let loc = { lat: 51.5072, lon: -0.1276 };
let previewHour = null;   // admin preview: time of day override (hours)
let previewWx = null;     // admin preview: weather override
let sky = null;
let skyLayer = null;
const weather = new Weather();
const DAY_TEXT = { text: '#16202b', sub: '#2a3846', labelDim: '#3a4957' };
let serverOffset = 0;
let previewDays = null;
let colony = null;
let theme = THEMES.ember;
let staticLayer = null;
let lastBuild = 0;
let ants = [];
let effects = []; // live animations: rings, winged queens
const clock = new Clock(document.getElementById('clock'));

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
let view = { scale: 1, ox: 0, oy: 0, dpr: 1 };

const now = () => {
  if (previewDays != null && settings) return startTs() + previewDays * 86400000;
  return Date.now() + serverOffset;
};
const startTs = () => new Date(`${settings.colony.startDate || new Date().toISOString().slice(0, 10)}T00:00:00`).getTime();

// ---------------- data ----------------
async function loadState() {
  const res = await fetch('/api/state', { cache: 'no-store' });
  const data = await res.json();
  serverOffset = data.serverTime - Date.now();
  events = data.events;
  wx = data.wx;
  if (data.location) loc = data.location;
  if (!PREVIEW || !settings) applySettings(data.settings);
  rebuild(true);
}

function applySettings(s) {
  settings = s;
  theme = THEMES[s.display.theme] || THEMES.ember;
  const root = document.documentElement.style;
  for (const k of ['labelDim', 'text', 'sub', 'panel', 'panelBorder']) root.setProperty(`--${k}`, theme[k]);
  root.setProperty('--dot', theme.ant);
  document.body.style.background = theme.sky;
  clock.apply(s.clock);
  layoutOverlays();
  rebuild(true);
}

function rebuild(force) {
  if (!settings) return;
  const t = now();
  if (!force && t - lastBuild < 60000) return;
  lastBuild = t;
  colony = buildColony({
    seed: settings.colony.seed, startTs: startTs(), now: t, growthRate: settings.colony.growthRate,
    events, rules: settings.rules, caveInHours: settings.colony.caveInHours
  });
  updateSky();
  syncAnts();
  updateOverlays();
}

// ---------------- sky ----------------
function skyTime() {
  if (previewHour == null) return now();
  const d = new Date(now()); d.setHours(0, 0, 0, 0);
  return d.getTime() + previewHour * 3600000;
}

function updateSky() {
  if (!settings) return;
  const d = settings.display;
  sky = computeSky({
    ts: skyTime(), lat: loc.lat, lon: loc.lon,
    wx: previewWx ? PREVIEW_WEATHER[previewWx] : wx,
    mode: d.sky, theme: d.theme, weatherOn: d.skyWeather || !!previewWx
  });
  const { dpr, scale, ox, oy } = view;
  if (!skyLayer) skyLayer = document.createElement('canvas');
  skyLayer.width = canvas.width; skyLayer.height = canvas.height;
  const g = skyLayer.getContext('2d');
  g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  const extra = ox / scale + 2;
  drawSkyLayer(g, sky, extra, -oy / scale - 2, d.sunMoon, d.showStars);
  weather.sync(sky, extra);
  // text over the sky turns dark when the sky is bright
  const bright = sky.daylight > 0.55 && settings.display.theme !== 'ink';
  const root = document.documentElement.style;
  root.setProperty('--statText', bright ? DAY_TEXT.text : theme.text);
  root.setProperty('--statSub', bright ? DAY_TEXT.sub : theme.sub);
  root.setProperty('--statDim', bright ? DAY_TEXT.labelDim : theme.labelDim);
  root.setProperty('--statShadow', bright ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.65)');
  clock.setDaylight(sky.daylight);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sky.top);
  drawStatic();
}

// ---------------- layout ----------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  view = { dpr, scale, ox: (window.innerWidth - W * scale) / 2, oy: (window.innerHeight - H * scale) / 2 };
  layoutOverlays();
  updateSky();
}

function layoutOverlays() {
  if (!settings) return;
  const k = Math.min(window.innerWidth / W, window.innerHeight / H);
  document.documentElement.style.setProperty('--k', k);
  const stats = document.getElementById('stats');
  const ticker = document.getElementById('ticker');
  const pad = `${Math.max(20, 56 * k)}px`;
  const clockTopRight = settings.clock.enabled && settings.clock.position === 'top-right';
  stats.classList.toggle('left', clockTopRight);
  stats.style.top = `${Math.max(16, 52 * k)}px`;
  stats.style.right = clockTopRight ? 'auto' : pad;
  stats.style.left = clockTopRight ? pad : 'auto';
  ticker.style.left = pad;
  ticker.style.bottom = `${Math.max(16, 30 * k)}px`;
}

function updateOverlays() {
  if (!colony) return;
  const d = settings.display;
  const stats = document.getElementById('stats');
  stats.hidden = !d.showStats;
  stats.style.display = d.showStats ? '' : 'none';
  document.getElementById('stats-name').textContent = settings.colony.name;
  document.getElementById('stats-day').textContent = `Day ${colony.dayNumber}`;
  document.getElementById('stats-line').textContent = `${colony.stats.ants.toLocaleString('en-GB')} ants · ${colony.stats.chambers} chambers · ${colony.stats.metres} m dug`;

  const ticker = document.getElementById('ticker');
  const latest = colony.events[colony.events.length - 1];
  if (!d.showTicker || !latest) { ticker.hidden = true; return; }
  ticker.hidden = false;
  const when = new Date(latest.ts);
  const age = now() - latest.ts;
  const time = when.toLocaleTimeString('en-GB', settings.clock.format === '12h' ? { hour: 'numeric', minute: '2-digit', hour12: true } : { hour: '2-digit', minute: '2-digit' }).toUpperCase();
  const dayWord = age < 86400000 && when.getDate() === new Date(now()).getDate() ? 'Today' : age < 2 * 86400000 ? 'Yesterday' : when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  document.getElementById('ticker-label').textContent = `${dayWord} · ${time}`;
  const rule = settings.rules[latest.type];
  const reaction = { 'cave-in': 'A tunnel caved in and the ants are digging round it.', 'winged-queen': 'A winged queen flew out of the nest.', frost: 'The colony moved the brood deeper.', chamber: 'The colony dug a new chamber to remember it.' }[rule] || '';
  const lbl = colony.labels.find((l) => l.id === latest.id);
  document.getElementById('ticker-text').textContent = `${lbl ? lbl.text : latest.label || latest.type}${latest.detail ? ` — ${latest.detail}` : ''}. ${reaction}`;
  document.querySelector('.ticker-dot').style.background = rule === 'cave-in' ? theme.alert : theme.ant;
}

// ---------------- static drawing ----------------
function quadPart(s, t) {
  // first part of a quadratic curve up to t (for the tunnel being dug)
  const cx = s.x0 + (s.cx - s.x0) * t, cy = s.y0 + (s.cy - s.y0) * t;
  const p = point(s, t);
  return { x0: s.x0, y0: s.y0, cx, cy, x1: p.x, y1: p.y };
}

function tunnelPath(c, skip) {
  const p = new Path2D();
  for (let k = 0; k < c.count; k++) {
    if (skip && skip.has(k)) continue;
    const s = c.segs[k];
    p.moveTo(s.x0, s.y0); p.quadraticCurveTo(s.cx, s.cy, s.x1, s.y1);
  }
  if (c.digging && c.digging.frac > 0.02) {
    const s = quadPart(c.segs[c.digging.seg], c.digging.frac);
    p.moveTo(s.x0, s.y0); p.quadraticCurveTo(s.cx, s.cy, s.x1, s.y1);
  }
  return p;
}

function ellipsePath(list, shrinkX = 0, shrinkY = 0) {
  const p = new Path2D();
  for (const e of list) {
    p.moveTo(e.x + Math.max(4, e.rx - shrinkX), e.y);
    p.ellipse(e.x, e.y, Math.max(4, e.rx - shrinkX), Math.max(3, e.ry - shrinkY), 0, 0, Math.PI * 2);
  }
  return p;
}

function drawStatic() {
  if (!colony || !settings) return;
  const { dpr, scale, ox, oy } = view;
  if (!staticLayer) staticLayer = document.createElement('canvas');
  staticLayer.width = canvas.width; staticLayer.height = canvas.height;
  const g = staticLayer.getContext('2d');
  const T = theme;
  g.setTransform(1, 0, 0, 1, 0, 0);
  // the sky is its own layer; only fill the letterbox below the world with deep soil
  g.clearRect(0, 0, staticLayer.width, staticLayer.height);
  g.fillStyle = T.strata[3]; g.fillRect(0, (oy + SURFACE * scale) * dpr, staticLayer.width, staticLayer.height);
  g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  // extend strata sideways if the screen is wider than the world
  const extra = ox / scale + 2;

  const r = rng(6);
  const tops = [SURFACE, 370, 530, 690];
  tops.forEach((top, i) => {
    g.fillStyle = T.strata[i];
    g.beginPath(); g.moveTo(-extra, H + 400);
    for (let x = -extra; x <= W + extra; x += 20) g.lineTo(x, top + (i ? Math.sin(x / 90 + i) * 5 + Math.sin(x / 37 + i * 2) * 2 : Math.sin(x / 50) * 0.8));
    g.lineTo(W + extra, H + 400); g.closePath(); g.fill();
  });
  g.fillStyle = T.pebble; g.globalAlpha = 0.55;
  for (let i = 0; i < 80; i++) { g.beginPath(); g.ellipse(-extra + r() * (W + extra * 2), 250 + r() * 560, 1.5 + r() * 4, 1.2 + r() * 2.6, 0, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
  g.fillStyle = (sky && sky.grass) || T.grass; g.beginPath(); g.moveTo(-extra, SURFACE);
  for (let x = -extra; x <= W + extra; x += 5) { const h = 3 + r() * 11; g.lineTo(x, SURFACE); g.lineTo(x + 2, SURFACE - h); g.lineTo(x + 4, SURFACE); }
  g.lineTo(W + extra, SURFACE + 5); g.lineTo(-extra, SURFACE + 5); g.closePath(); g.fill();
  // lying snow: while it's snowing, or for two days after a snow event
  const recentSnow = colony.events.some((e) => e.type === 'snow' && now() - e.ts < 2 * 86400000);
  if ((sky && sky.weather.snow) || recentSnow) {
    g.fillStyle = '#eef3f8'; g.globalAlpha = 0.92; g.beginPath(); g.moveTo(-extra, SURFACE + 2);
    for (let x = -extra; x <= W + extra; x += 12) g.lineTo(x, SURFACE - 3 - Math.abs(Math.sin(x / 23)) * 3);
    g.lineTo(W + extra, SURFACE + 3); g.closePath(); g.fill(); g.globalAlpha = 1;
  }
  g.fillStyle = T.mound; g.beginPath(); g.ellipse(ENTRANCE.x, ENTRANCE.y, 52, 11, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = T.glow2; g.globalAlpha = 0.3; g.beginPath(); g.ellipse(ENTRANCE.x, ENTRANCE.y + 1, 14, 6, 0, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 1; g.fillStyle = T.cavity; g.beginPath(); g.ellipse(ENTRANCE.x, ENTRANCE.y + 1, 9, 4, 0, 0, Math.PI * 2); g.fill();

  // tunnels + chambers in glow layers
  const c = colony;
  const tunnels = tunnelPath(c);
  const chList = [...c.chambers.entries()].map(([ni, ch]) => ({ x: c.nodes[ni].x, y: c.nodes[ni].y, rx: ch.rx, ry: ch.ry, ch }));
  const chambers = ellipsePath(chList);
  g.lineCap = 'round';
  const layer = (color, width, alpha) => {
    g.globalAlpha = alpha; g.strokeStyle = color; g.fillStyle = color; g.lineWidth = width;
    g.stroke(tunnels); g.fill(chambers); g.stroke(chambers);
  };
  layer(T.glow1, 28, 0.08);
  layer(T.glow2, 16, 0.22);
  layer(T.cavity, 11, 1);
  g.globalAlpha = 0.85; g.fillStyle = T.event; g.fill(ellipsePath(chList.filter((e) => e.ch.event), 4, 3));
  g.fillStyle = T.queen; g.fill(ellipsePath(chList.filter((e) => e.ch.queen), 6, 5));
  g.globalAlpha = 0.28; g.strokeStyle = T.floor; g.lineWidth = 1.2; g.stroke(tunnels);
  g.globalAlpha = 1;

  // cave-ins: red glow fading as the ants repair it, rubble shrinking
  for (const ci of c.caveIns) {
    const s = c.segs[ci.seg];
    const p = new Path2D(); p.moveTo(s.x0, s.y0); p.quadraticCurveTo(s.cx, s.cy, s.x1, s.y1);
    g.globalAlpha = 0.25 * (1 - ci.repair); g.strokeStyle = T.alert; g.lineWidth = 24; g.stroke(p);
    g.globalAlpha = 1; g.strokeStyle = T.pebble; g.lineWidth = 11; g.setLineDash([7, 4]); g.lineDashOffset = 0;
    // only the unrepaired part stays blocked
    const blocked = new Path2D(); const part = quadPart({ x0: s.x1, y0: s.y1, cx: s.cx, cy: s.cy, x1: s.x0, y1: s.y0 }, 1 - ci.repair);
    blocked.moveTo(part.x0, part.y0); blocked.quadraticCurveTo(part.cx, part.cy, part.x1, part.y1);
    g.stroke(blocked); g.setLineDash([]);
    const rr = rng(ci.event.id || 7); g.fillStyle = '#6b4a33';
    for (let m = 0; m < 22 * (1 - ci.repair); m++) { const pt = point(s, 0.2 + rr() * 0.75); g.beginPath(); g.ellipse(pt.x + (rr() - 0.5) * 12, pt.y + (rr() - 0.5) * 10, 1.5 + rr() * 2.5, 1.2 + rr() * 2, 0, 0, Math.PI * 2); g.fill(); }
  }
  // frost: crystals in the topsoil
  for (const f of c.frosts) {
    const fr = rng(f.event.id || 3); g.fillStyle = '#dfefff';
    for (let i = 0; i < 140; i++) { g.globalAlpha = f.strength * (0.2 + fr() * 0.6); g.fillRect(-extra + fr() * (W + extra * 2), SURFACE - 4 + fr() * 40 * fr(), 1.4, 1.4); }
    g.globalAlpha = 1;
  }

  // labels
  const mode = settings.display.labels;
  if (mode !== 'none') {
    let labels = [...c.labels].sort((a, b) => b.ts - a.ts);
    if (mode === 'recent') labels = labels.slice(0, settings.display.maxLabels);
    g.font = '500 10.5px "IBM Plex Mono", monospace';
    g.textBaseline = 'middle';
    g.letterSpacing = '0.8px';
    const placed = [];
    for (const l of labels) {
      const right = l.x > 930;
      const text = l.text.toUpperCase();
      const day = ` · ${new Date(l.ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase()}`;
      const w1 = g.measureText(text).width + g.measureText(day).width;
      const x = right ? l.x - l.rx - 10 - w1 : l.x + l.rx + 10;
      const box = { x, y: l.y - 8, w: w1, h: 16 };
      if (placed.some((p) => box.x < p.x + p.w + 6 && box.x + box.w + 6 > p.x && box.y < p.y + p.h && box.y + box.h > p.y)) continue; // skip overlaps
      placed.push(box);
      g.fillStyle = T.label; g.fillText(text, x, l.y);
      g.fillStyle = T.labelDim; g.fillText(day, x + g.measureText(text).width, l.y);
    }
  }
}

// ---------------- ants ----------------
function walkable(k) {
  if (k >= colony.count && !(colony.digging && k === colony.digging.seg)) return false;
  return !colony.caveIns.some((ci) => ci.seg === k && ci.repair < 0.98);
}
function segLimit(k) { return colony.digging && k === colony.digging.seg ? colony.digging.frac : 1; }

function newAnt(r) {
  const k = Math.floor(r() * colony.count);
  return { seg: k, t: r() * segLimit(k), dir: r() < 0.5 ? 1 : -1, speed: 9 + r() * 10, rest: 0, rx: 0, ry: 0, ang: 0 };
}

function syncAnts() {
  const target = antCount(colony.days, settings.display.antDensity);
  const r = Math.random;
  while (ants.length < target) ants.push(newAnt(r));
  if (ants.length > target) ants.length = target;
  for (const a of ants) if (!walkable(a.seg)) Object.assign(a, newAnt(r));
}

function isNightActivity() {
  if (!settings.display.dayNight) return false;
  const d = new Date(now());
  const mins = d.getHours() * 60 + d.getMinutes();
  const st = sunTimes(d, loc.lat, loc.lon);
  const s1 = new Date(st.rise), s2 = new Date(st.set);
  return mins < s1.getHours() * 60 + s1.getMinutes() || mins > s2.getHours() * 60 + s2.getMinutes();
}

function arrive(a, node) {
  const c = colony;
  const n = c.nodes[node];
  const ch = c.chambers.get(node);
  const night = isNightActivity();
  if (ch && Math.random() < (night ? 0.7 : 0.3)) {
    a.rest = (night ? 8 : 2) + Math.random() * (night ? 40 : 12);
    const ang = Math.random() * Math.PI * 2, d = Math.random() * 0.6;
    a.rx = Math.cos(ang) * ch.rx * d; a.ry = Math.sin(ang) * ch.ry * d; a.ang = Math.random() * Math.PI * 2;
    a.restNode = node;
  }
  const options = n.segs.filter((k) => k !== a.seg && walkable(k));
  const next = options.length ? options[Math.floor(Math.random() * options.length)] : a.seg;
  const s = c.segs[next];
  a.seg = next;
  if (s.a === node) { a.t = 0; a.dir = 1; } else { a.t = Math.min(1, segLimit(next)); a.dir = -1; }
}

function stepAnts(dt) {
  const speedMul = settings.display.antSpeed * (isNightActivity() ? 0.45 : 1);
  for (const a of ants) {
    if (a.rest > 0) { a.rest -= dt; continue; }
    const s = colony.segs[a.seg];
    if (!walkable(a.seg)) { Object.assign(a, newAnt(Math.random)); continue; }
    a.t += (a.dir * a.speed * speedMul * dt) / (s.len || 60);
    const lim = segLimit(a.seg);
    if (a.t >= lim) {
      if (lim < 1) { a.t = lim; a.dir = -1; a.rest = 1 + Math.random() * 3; a.restNode = null; } // digging at the tip
      else arrive(a, s.b);
    } else if (a.t <= 0) {
      if (s.a === 0) { a.t = 0; a.dir = 1; } else arrive(a, s.a);
    }
  }
}

function drawAnt(g, x, y, ang, size) {
  const c = Math.cos(ang), s = Math.sin(ang), k = 1.15 * size;
  g.beginPath(); g.ellipse(x - 3.6 * k * c, y - 3.6 * k * s, 2.6 * k, 1.8 * k, ang, 0, Math.PI * 2);
  g.ellipse(x, y, 1.4 * k, 1.1 * k, ang, 0, Math.PI * 2);
  g.ellipse(x + 2.8 * k * c, y + 2.8 * k * s, 1.5 * k, 1.4 * k, ang, 0, Math.PI * 2);
  g.fill();
}

function drawDynamic(dt, t) {
  const { dpr, scale, ox, oy } = view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = theme.strata[3]; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (skyLayer) ctx.drawImage(skyLayer, 0, 0);
  if (sky) {
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    weather.draw(ctx, sky, dt, t, ox / scale + 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  if (staticLayer) ctx.drawImage(staticLayer, 0, 0);
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  ctx.fillStyle = theme.ant;
  for (const a of ants) {
    if (a.rest > 0 && a.restNode != null) {
      const n = colony.nodes[a.restNode];
      drawAnt(ctx, n.x + a.rx, n.y + a.ry, a.ang + Math.sin(t / 900 + a.rx) * 0.3, 1);
    } else {
      const p = point(colony.segs[a.seg], Math.max(0, Math.min(1, a.t)));
      drawAnt(ctx, p.x, p.y, p.a + (a.dir < 0 ? Math.PI : 0), 1);
    }
  }
  // the queen, gently breathing
  const q = colony.nodes[1];
  drawAnt(ctx, q.x, q.y + Math.sin(t / 1400) * 0.6, Math.PI * 0.05, 2.1);
  // diggers clustered at cave-ins
  for (const ci of colony.caveIns) {
    const s = colony.segs[ci.seg]; const rr = rng((ci.event.id || 1) * 31);
    const head = point(s, Math.max(0.05, 1 - ci.repair) * 0.9);
    for (let i = 0; i < 12; i++) drawAnt(ctx, head.x + (rr() - 0.5) * 30 + Math.sin(t / 300 + i) * 1.5, head.y + (rr() - 0.5) * 16, rr() * 6.28 + Math.sin(t / 500 + i) * 0.4, 1);
  }
  // live effects
  effects = effects.filter((e) => t - e.start < e.dur);
  for (const e of effects) {
    const p = (t - e.start) / e.dur;
    if (e.kind === 'rings') {
      ctx.strokeStyle = theme.alert;
      for (let i = 0; i < 3; i++) {
        const q2 = (p * 3 + i / 3) % 1;
        ctx.globalAlpha = (1 - q2) * 0.6 * (1 - p);
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(e.x, e.y, 20 + q2 * 120, 8 + q2 * 48, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (e.kind === 'queen') {
      // rises out of the entrance and drifts up off the top of the screen
      const x = ENTRANCE.x + Math.sin(p * 9) * 30 + p * 160, y = ENTRANCE.y - p * (ENTRANCE.y + 60);
      ctx.fillStyle = theme.ant; drawAnt(ctx, x, y, -Math.PI / 2 + Math.sin(p * 9) * 0.3, 1.8);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      const flap = Math.abs(Math.sin(t / 40)) * 0.8 + 0.2;
      ctx.beginPath(); ctx.ellipse(x - 5, y - 2, 9, 3.5 * flap, -0.5, 0, Math.PI * 2); ctx.ellipse(x + 5, y - 2, 9, 3.5 * flap, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = theme.ant;
    }
  }
}

let lastFrame = performance.now();
let frameAcc = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (t - lastFrame) / 1000);
  frameAcc += dt; lastFrame = t;
  if (frameAcc < 1 / 30) return; // ~30 fps is plenty and kinder to the battery
  const step = frameAcc; frameAcc = 0;
  if (!colony || document.hidden) return;
  stepAnts(step);
  drawDynamic(step, t);
}

// ---------------- night mode ----------------
function minutes(hhmm) { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : null; }
function updateNight() {
  if (!settings) return;
  const d = settings.display;
  const a = minutes(d.nightStart), b = minutes(d.nightEnd);
  const dt = new Date(now()); const m = dt.getHours() * 60 + dt.getMinutes();
  const night = a != null && b != null && (a < b ? m >= a && m < b : m >= a || m < b);
  document.getElementById('night').style.opacity = night ? d.nightDim : 0;
  document.getElementById('clock').classList.toggle('above-night', night && d.nightKeepClock);
}

// ---------------- live updates ----------------
function onEvent(e, live) {
  events.push(e);
  rebuild(true);
  if (!live) return;
  const rule = settings.rules[e.type];
  const lab = colony.labels.find((l) => l.id === e.id);
  if (rule === 'cave-in') {
    const w = document.getElementById('world');
    w.classList.remove('shake'); void w.offsetWidth; w.classList.add('shake');
    if (lab) effects.push({ kind: 'rings', x: lab.x, y: lab.y, start: performance.now(), dur: 12000 });
  }
  if (rule === 'winged-queen') effects.push({ kind: 'queen', start: performance.now(), dur: 14000 });
}

let ws, retry = 1000;
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { retry = 1000; document.getElementById('offline').hidden = true; loadState().catch(() => {}); };
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.type === 'event') onEvent(msg.event, msg.live);
    else if (msg.type === 'settings' && !PREVIEW) applySettings(msg.settings);
    else if (msg.type === 'events-changed') loadState();
    else if (msg.type === 'reload' && !PREVIEW) location.reload();
  };
  ws.onclose = () => {
    document.getElementById('offline').hidden = false;
    setTimeout(connect, retry); retry = Math.min(retry * 2, 60000);
  };
}

// ---------------- preview mode (inside the admin page) ----------------
if (PREVIEW) {
  window.addEventListener('message', (m) => {
    if (m.origin !== location.origin) return;
    const msg = m.data || {};
    if (msg.type === 'preview-settings') applySettings(msg.settings);
    if (msg.type === 'preview-days') { previewDays = msg.days; rebuild(true); }
    if (msg.type === 'preview-hour') { previewHour = msg.hour; updateSky(); }
    if (msg.type === 'preview-weather') { previewWx = msg.weather || null; updateSky(); }
    if (msg.type === 'preview-event') onEvent({ ...msg.event, id: Date.now(), ts: now() }, true);
  });
  clock.enableDrag((x, y) => parent.postMessage({ type: 'clock-moved', x, y }, location.origin));
}

// ---------------- keep the screen awake ----------------
async function wake() {
  try { if ('wakeLock' in navigator && !document.hidden) await navigator.wakeLock.request('screen'); } catch { /* needs a tap on some devices */ }
}
document.addEventListener('visibilitychange', wake);
document.addEventListener('pointerdown', wake, { once: true });

// ---------------- start ----------------
window.addEventListener('resize', resize);
resize();
await document.fonts.load('500 10.5px "IBM Plex Mono"').catch(() => {});
await loadState();
connect();
requestAnimationFrame(frame);
wake();
setInterval(() => { rebuild(false); updateSky(); updateNight(); }, 60000);
setInterval(() => { loadState().catch(() => {}); }, 10 * 60000); // fresh weather
updateNight();
// a fresh page once a day keeps a months-long session healthy
setInterval(() => { const d = new Date(); if (!PREVIEW && d.getHours() === 4 && d.getMinutes() === 0) location.reload(); }, 60000);
if (PREVIEW) parent.postMessage({ type: 'preview-ready' }, location.origin);
