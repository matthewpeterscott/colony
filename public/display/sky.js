// The sky above the colony: follows the real sun, moon and weather.
import { W, SURFACE, rng } from '/shared/colony.js';

const RAD = Math.PI / 180;
const MIN = 60000;

export const SKY_PALETTES = {
  ember: { night: ['#06080d', '#10131b'], day: ['#3d76b3', '#a9cce4'], dusk: ['#2a2d58', '#f08a4b'], dawn: ['#3b4677', '#f4a96b'], overcastDay: ['#7d8794', '#b4b9bf'], overcastNight: ['#0d0f14', '#1a1a1e'], sun: '#fff1c9', sunLow: '#ff9a4a', moon: '#f3ecd9', cloudDay: '#f6f2ea', cloudGrey: '#a9adb3', cloudNight: '#1e2129', grassDay: '#2a2416', star: '#efe4cf' },
  moss: { night: ['#040907', '#0b1410'], day: ['#4a86a6', '#bcdccc'], dusk: ['#2b3450', '#e7a35a'], dawn: ['#384a60', '#efc07a'], overcastDay: ['#7f8a86', '#b5bcb6'], overcastNight: ['#0a0e0c', '#161a17'], sun: '#fff6d8', sunLow: '#ffb35a', moon: '#eef3e2', cloudDay: '#f3f5ee', cloudGrey: '#a7ada7', cloudNight: '#1b201d', grassDay: '#1f2a12', star: '#e3efd2' },
  frost: { night: ['#040812', '#0b1324'], day: ['#7aa6d4', '#dcebf7'], dusk: ['#383e6a', '#f0b0a0'], dawn: ['#4a5a8a', '#f6c9b5'], overcastDay: ['#8e98a6', '#c4cbd4'], overcastNight: ['#0b0e15', '#181c25'], sun: '#ffffff', sunLow: '#ffc0a0', moon: '#eef5ff', cloudDay: '#ffffff', cloudGrey: '#b3bcc8', cloudNight: '#1b2130', grassDay: '#1a2230', star: '#e4f0fb' },
  ink: { night: ['#cbc2b0', '#ddd5c6'], day: ['#f3eee4', '#ebe3d3'], dusk: ['#e6c7a8', '#f0d8bd'], dawn: ['#e9d3bb', '#f2e2cd'], overcastDay: ['#ddd6ca', '#e6e0d5'], overcastNight: ['#c6beae', '#d5cebf'], sun: '#c9572c', sunLow: '#c9572c', moon: '#5a5245', cloudDay: '#d9d0c0', cloudGrey: '#cfc5b3', cloudNight: '#bdb3a0', grassDay: '#3a332a', star: '#8a7f6c' }
};

// ---------- astronomy ----------
// Sunrise and sunset (ms) for the given day and place, using the standard sunrise equation.
export function sunTimes(date, lat, lon) {
  const noon = new Date(date); noon.setHours(12, 0, 0, 0);
  const J = noon.getTime() / 86400000 + 2440587.5;
  const n = Math.round(J - 2451545.0 + 0.0008);
  const Js = n - lon / 360;
  const M = (357.5291 + 0.98560028 * Js) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const L = (M + C + 180 + 102.9372) % 360;
  const Jt = 2451545 + Js + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * L * RAD);
  const decl = Math.asin(Math.sin(L * RAD) * Math.sin(23.44 * RAD));
  const cosw = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(decl)) / (Math.cos(lat * RAD) * Math.cos(decl));
  const toMs = (j) => (j - 2440587.5) * 86400000;
  if (cosw > 1) return { rise: toMs(Jt), set: toMs(Jt), polar: 'night' };
  if (cosw < -1) return { rise: toMs(Jt) - 12 * 3600000, set: toMs(Jt) + 12 * 3600000, polar: 'day' };
  const w = Math.acos(cosw) / RAD / 360;
  return { rise: toMs(Jt - w), set: toMs(Jt + w) };
}

// Moon age in days (0 = new, ~14.8 = full).
export function moonAge(ts) {
  const SYN = 29.530588853;
  const ref = Date.UTC(2000, 0, 6, 18, 14);
  return ((((ts - ref) / 86400000) % SYN) + SYN) % SYN;
}

// ---------- weather codes (WMO) ----------
export const PREVIEW_WEATHER = {
  clear: { cloud: 0, precip: 0, code: 0 },
  'partly cloudy': { cloud: 45, precip: 0, code: 2 },
  overcast: { cloud: 100, precip: 0, code: 3 },
  rain: { cloud: 95, precip: 2.5, code: 63 },
  snow: { cloud: 95, precip: 1.5, snowfall: 1.5, code: 73 },
  storm: { cloud: 100, precip: 6, code: 95 },
  fog: { cloud: 70, precip: 0, code: 45 }
};

function describe(wx) {
  if (!wx) return { cloud: 15, rain: 0, snow: 0, storm: false, fog: false };
  const code = Number(wx.code ?? wx.weather_code ?? 0);
  const snowCodes = [71, 73, 75, 77, 85, 86];
  const isSnow = snowCodes.includes(code) || (wx.snowfall || 0) > 0;
  const precip = Number(wx.precip ?? wx.precipitation ?? 0);
  return {
    cloud: Math.max(0, Math.min(100, Number(wx.cloud ?? wx.cloud_cover ?? 0))),
    rain: !isSnow && (precip > 0 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) ? Math.max(0.4, precip) : 0,
    snow: isSnow ? Math.max(0.4, Number(wx.snowfall || precip || 0.6)) : 0,
    storm: code >= 95,
    fog: code === 45 || code === 48
  };
}

// ---------- colour helpers ----------
function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mixc(a, b, t) { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/**
 * Work out the state of the sky at time `ts`.
 * mode: 'live' | 'night' | 'day'
 */
export function computeSky({ ts, lat, lon, wx, mode, theme, weatherOn }) {
  const P = SKY_PALETTES[theme] || SKY_PALETTES.ember;
  const today = sunTimes(new Date(ts), lat, lon);
  let rise = today.rise, set = today.set;
  let daylight, golden = 0, dawn = true;
  if (mode === 'night') daylight = 0;
  else if (mode === 'day') { daylight = 1; ts = (rise + set) / 2; }
  else {
    // ramp over 50 minutes either side of sunrise and sunset
    const span = 50 * MIN;
    const up = clamp((ts - (rise - span)) / (2 * span));
    const down = clamp(((set + span) - ts) / (2 * span));
    daylight = Math.min(up, down);
    const nearRise = 1 - clamp(Math.abs(ts - rise) / (70 * MIN));
    const nearSet = 1 - clamp(Math.abs(ts - set) / (70 * MIN));
    golden = Math.max(nearRise, nearSet);
    dawn = nearRise >= nearSet;
  }
  const w = weatherOn ? describe(wx) : { cloud: 0, rain: 0, snow: 0, storm: false, fog: false };
  const over = clamp((w.cloud - 55) / 45); // how overcast the sky looks

  const blend = (i) => {
    let c = mixc(P.night[i], P.day[i], daylight);
    const g = dawn ? P.dawn[i] : P.dusk[i];
    c = mixc(c, g, golden * (i === 1 ? 0.85 : 0.55));
    const oc = mixc(P.overcastNight[i], P.overcastDay[i], daylight);
    return mixc(c, oc, over * 0.85);
  };

  // sun: travels a low arc from left (rise) to right (set)
  let sun = null;
  if (mode !== 'night' && ts > rise - 30 * MIN && ts < set + 30 * MIN) {
    const p = clamp((ts - rise) / (set - rise), -0.05, 1.05);
    const h = Math.sin(clamp(p) * Math.PI);
    sun = { x: 70 + p * (W - 140), y: SURFACE - 6 - h * (SURFACE - 80), color: mixc(P.sunLow, P.sun, clamp(h * 2.2)), alpha: (1 - over * 0.85) };
  }
  // moon: arcs across the night
  let moon = null;
  if (mode !== 'day') {
    let nStart = set, nEnd = rise + 86400000;
    if (ts < rise) { nStart = set - 86400000; nEnd = rise; }
    if (mode === 'night' && ts >= rise && ts <= set) { nStart = ts - 4 * 3600000; nEnd = ts + 4 * 3600000; }
    const p = clamp((ts - nStart) / (nEnd - nStart), -0.05, 1.05);
    const h = Math.sin(clamp(p) * Math.PI);
    const age = moonAge(ts);
    moon = { x: 90 + p * (W - 180), y: SURFACE - 10 - h * (SURFACE - 70), age, alpha: (1 - daylight) * (1 - over * 0.9) };
  }

  return {
    daylight, golden, over, weather: w, top: blend(0), bottom: blend(1), sun, moon,
    starAlpha: (1 - daylight) * (1 - clamp(w.cloud / 85)),
    cloudColor: mixc(mixc(P.cloudNight, P.cloudDay, daylight), P.cloudGrey, over * 0.7),
    cloudGolden: golden > 0 ? mixc(P.cloudDay, dawn ? P.dawn[1] : P.dusk[1], 0.6) : null,
    grass: daylight > 0 ? mixc('#0c0907', P.grassDay, daylight) : null,
    palette: P
  };
}

// ---------- drawing ----------
export function drawSkyLayer(g, sky, extra, topY, showSunMoon, starsOn) {
  const P = sky.palette;
  const grad = g.createLinearGradient(0, topY, 0, SURFACE);
  grad.addColorStop(0, sky.top); grad.addColorStop(1, sky.bottom);
  g.fillStyle = grad; g.fillRect(-extra, topY, W + extra * 2, SURFACE - topY + 4);

  if (starsOn && sky.starAlpha > 0.02) {
    const r = rng(5);
    g.fillStyle = P.star;
    for (let i = 0; i < 70; i++) {
      const x = -extra + r() * (W + extra * 2), y = 8 + r() * (SURFACE - 40), rad = 0.4 + r() * 1.1;
      g.globalAlpha = (0.35 + r() * 0.6) * sky.starAlpha;
      g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }
  if (!showSunMoon) return;
  if (sky.moon && sky.moon.alpha > 0.03) drawMoon(g, sky.moon, P);
  if (sky.sun && sky.sun.alpha > 0.03) {
    const s = sky.sun;
    g.globalAlpha = s.alpha;
    const halo = g.createRadialGradient(s.x, s.y, 10, s.x, s.y, 90);
    halo.addColorStop(0, s.color + 'aa'); halo.addColorStop(1, s.color + '00');
    g.fillStyle = halo; g.beginPath(); g.arc(s.x, s.y, 90, 0, Math.PI * 2); g.fill();
    g.fillStyle = s.color; g.beginPath(); g.arc(s.x, s.y, 20, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
  }
}

function drawMoon(g, m, P) {
  const r = 15, SYN = 29.530588853;
  const theta = (m.age / SYN) * Math.PI * 2;
  const k = Math.cos(theta); // 1 new, -1 full
  const waxing = m.age < SYN / 2;
  g.save();
  g.globalAlpha = m.alpha;
  const halo = g.createRadialGradient(m.x, m.y, 8, m.x, m.y, 60);
  halo.addColorStop(0, P.moon + '40'); halo.addColorStop(1, P.moon + '00');
  g.fillStyle = halo; g.beginPath(); g.arc(m.x, m.y, 60, 0, Math.PI * 2); g.fill();
  g.globalAlpha = m.alpha * 0.18; g.fillStyle = P.moon; g.beginPath(); g.arc(m.x, m.y, r, 0, Math.PI * 2); g.fill(); // earthshine
  g.globalAlpha = m.alpha; g.beginPath();
  const tx = r * Math.abs(k);
  if (waxing) {
    g.arc(m.x, m.y, r, -Math.PI / 2, Math.PI / 2, false);
    g.ellipse(m.x, m.y, Math.max(0.01, tx), r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
  } else {
    g.arc(m.x, m.y, r, Math.PI / 2, Math.PI * 1.5, false);
    g.ellipse(m.x, m.y, Math.max(0.01, tx), r, 0, -Math.PI / 2, Math.PI / 2, k > 0);
  }
  g.fill();
  g.restore();
}

// Moving weather: clouds, rain, snow, fog and lightning. Keeps its own particles.
export class Weather {
  constructor() { this.clouds = []; this.drops = []; this.flash = 0; this.nextFlash = 0; this.key = ''; }

  sync(sky, extra) {
    const w = sky.weather;
    const nClouds = Math.round((w.cloud / 100) * 11);
    const r = Math.random;
    while (this.clouds.length < nClouds) {
      const puffs = []; const n = 4 + Math.floor(r() * 4); const size = 26 + r() * 30;
      for (let i = 0; i < n; i++) puffs.push({ dx: (i - n / 2) * size * 0.55 + (r() - 0.5) * 10, dy: (r() - 0.5) * size * 0.35, rx: size * (0.55 + r() * 0.5), ry: size * (0.35 + r() * 0.25) });
      this.clouds.push({ x: -extra - 150 + r() * (W + extra * 2 + 300), y: 30 + r() * 140, v: 2 + r() * 5, puffs, a: 0.55 + r() * 0.35 });
    }
    if (this.clouds.length > nClouds) this.clouds.length = nClouds;
    const n = Math.round(w.snow ? Math.min(220, 40 + w.snow * 70) : w.rain ? Math.min(260, 50 + w.rain * 45) : 0);
    while (this.drops.length < n) this.drops.push({ x: -extra + r() * (W + extra * 2), y: r() * SURFACE, s: 0.6 + r() * 0.8, p: r() * 6.28 });
    if (this.drops.length > n) this.drops.length = n;
  }

  draw(g, sky, dt, t, extra) {
    const w = sky.weather;
    // clouds drift slowly to the right and wrap around
    for (const c of this.clouds) {
      c.x += c.v * dt;
      if (c.x > W + extra + 200) c.x = -extra - 200;
      g.globalAlpha = c.a;
      g.fillStyle = sky.cloudColor;
      g.beginPath();
      for (const p of c.puffs) { g.moveTo(c.x + p.dx + p.rx, c.y + p.dy); g.ellipse(c.x + p.dx, c.y + p.dy, p.rx, p.ry, 0, 0, Math.PI * 2); }
      g.fill();
      if (sky.cloudGolden && sky.golden > 0.05) {
        g.globalAlpha = c.a * sky.golden * 0.5; g.fillStyle = sky.cloudGolden; g.fill();
      }
    }
    g.globalAlpha = 1;
    // fog: a pale band hugging the ground
    if (w.fog) {
      const grad = g.createLinearGradient(0, SURFACE - 140, 0, SURFACE + 6);
      grad.addColorStop(0, 'rgba(200,205,210,0)'); grad.addColorStop(1, `rgba(200,205,210,${0.25 + sky.daylight * 0.3})`);
      g.fillStyle = grad; g.fillRect(-extra, SURFACE - 140, W + extra * 2, 146);
    }
    // rain or snow, stopping at the grass
    if (this.drops.length) {
      if (w.snow) {
        g.fillStyle = sky.daylight > 0.5 ? '#ffffff' : '#e8eef6';
        for (const d of this.drops) {
          d.y += 18 * d.s * dt; d.x += Math.sin(t / 1200 + d.p) * 8 * dt;
          if (d.y > SURFACE) { d.y = -4; d.x = -extra + Math.random() * (W + extra * 2); }
          g.globalAlpha = 0.5 + d.s * 0.4; g.beginPath(); g.arc(d.x, d.y, 1 + d.s * 1.2, 0, Math.PI * 2); g.fill();
        }
      } else {
        g.strokeStyle = sky.daylight > 0.5 ? 'rgba(235,240,248,0.55)' : 'rgba(170,185,205,0.45)';
        g.lineWidth = 1; g.beginPath();
        for (const d of this.drops) {
          d.y += 260 * d.s * dt; d.x += 30 * d.s * dt;
          if (d.y > SURFACE) { d.y = -10 - Math.random() * 40; d.x = -extra + Math.random() * (W + extra * 2); }
          g.moveTo(d.x, d.y); g.lineTo(d.x - 2.2 * d.s, d.y - 11 * d.s);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    // lightning: rare flashes during storms
    if (w.storm) {
      if (t > this.nextFlash) { this.flash = 1; this.nextFlash = t + 6000 + Math.random() * 20000; }
      if (this.flash > 0) {
        g.globalAlpha = this.flash * 0.55; g.fillStyle = '#eef3ff'; g.fillRect(-extra, -400, W + extra * 2, SURFACE + 400);
        g.globalAlpha = 1; this.flash = Math.max(0, this.flash - dt * (this.flash > 0.6 ? 3 : 1.6));
      }
    }
  }
}
