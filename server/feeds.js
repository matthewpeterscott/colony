// Data feeds. Each feed fetches a public source and returns colony events.
// Events carry an externalId so re-fetching never creates duplicates.

import { addEvent, getSettings, setFeedStatus, kvSet } from './db.js';

const UA = { 'User-Agent': 'the-colony/0.1 (self-hosted art installation)' };
const MIN = 60000;

async function getJSON(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

async function getText(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.text();
}

const startTs = (s) => new Date(`${s.colony.startDate}T00:00:00`).getTime() || 0;

export const FEEDS = {
  usgs: {
    every: 5 * MIN,
    enabled: (s) => s.sources.usgs.enabled,
    async run(s) {
      const data = await getJSON('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson');
      return (data.features || [])
        .filter((f) => f.properties.mag >= s.sources.usgs.minMagnitude)
        .map((f) => ({
          ts: f.properties.time, type: 'quake', source: 'usgs', magnitude: f.properties.mag,
          label: `Quake M${f.properties.mag.toFixed(1)}`, detail: f.properties.place, externalId: `usgs:${f.id}`
        }));
    }
  },

  launches: {
    every: 60 * MIN, // the free Launch Library tier allows ~15 requests an hour
    enabled: (s) => s.sources.launches.enabled,
    async run() {
      const data = await getJSON('https://ll.thespacedevs.com/2.2.0/launch/previous/?limit=10&mode=list');
      return (data.results || [])
        .filter((l) => l.net && /success/i.test(l.status?.name || l.status?.abbrev || ''))
        .map((l) => ({
          ts: new Date(l.net).getTime(), type: 'launch', source: 'launchlibrary', label: 'Rocket launch',
          detail: l.name, externalId: `ll:${l.id}`
        }));
    }
  },

  kp: {
    every: 30 * MIN,
    enabled: (s) => s.sources.kp.enabled,
    async run(s) {
      const data = await getJSON('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json');
      const rows = Array.isArray(data[0]) ? data.slice(1).map((r) => ({ t: r[0], kp: Number(r[1]) })) : data.map((r) => ({ t: r.time_tag, kp: Number(r.Kp ?? r.kp_index ?? r.kp) }));
      const byDay = new Map();
      for (const r of rows) {
        if (!(r.kp >= s.sources.kp.minKp)) continue;
        const ts = new Date(r.t.endsWith('Z') ? r.t : r.t.replace(' ', 'T') + 'Z').getTime();
        const day = new Date(ts).toISOString().slice(0, 10);
        if (!byDay.has(day) || byDay.get(day).magnitude < r.kp) {
          byDay.set(day, { ts, type: 'solar', source: 'noaa', magnitude: r.kp, label: `Solar storm Kp${Math.round(r.kp)}`, detail: 'Geomagnetic storm', externalId: `kp:${day}` });
        }
      }
      return [...byDay.values()];
    }
  },

  weather: {
    every: 180 * MIN,
    enabled: (s) => s.sources.weather.enabled,
    async run(s) {
      const w = s.sources.weather;
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}&daily=temperature_2m_max,temperature_2m_min,snowfall_sum,sunrise,sunset&past_days=3&forecast_days=1&timezone=auto`;
      const d = (await getJSON(url)).daily;
      const today = d.time[d.time.length - 1];
      kvSet('sun', { sunrise: d.sunrise[d.time.length - 1], sunset: d.sunset[d.time.length - 1] });
      const out = [];
      d.time.forEach((day, i) => {
        if (day === today) return; // only finished days
        const ts = new Date(`${day}T07:00:00`).getTime();
        if (d.temperature_2m_min[i] < 0) out.push({ ts, type: 'frost', source: 'open-meteo', magnitude: d.temperature_2m_min[i], label: 'Frost', detail: `Low of ${d.temperature_2m_min[i]}°C`, externalId: `wx:frost:${day}` });
        if (d.snowfall_sum[i] > 0) out.push({ ts: ts + 3600000, type: 'snow', source: 'open-meteo', magnitude: d.snowfall_sum[i], label: 'Snow', detail: `${d.snowfall_sum[i]} cm of snow`, externalId: `wx:snow:${day}` });
        if (d.temperature_2m_max[i] >= w.heatC) out.push({ ts: ts + 7 * 3600000, type: 'heat', source: 'open-meteo', magnitude: d.temperature_2m_max[i], label: 'Heatwave', detail: `High of ${d.temperature_2m_max[i]}°C`, externalId: `wx:heat:${day}` });
      });
      return out;
    }
  },

  sky: {
    every: 15 * MIN, // current conditions for the sky: clouds, rain, snow, fog, storms
    enabled: (s) => s.display.skyWeather && s.sources.weather.enabled,
    async run(s) {
      const w = s.sources.weather;
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}&current=cloud_cover,precipitation,snowfall,weather_code,is_day,temperature_2m&timezone=auto`;
      const c = (await getJSON(url)).current || {};
      kvSet('wx', { cloud: c.cloud_cover, precip: c.precipitation, snowfall: c.snowfall, code: c.weather_code, isDay: c.is_day, temp: c.temperature_2m, at: Date.now() });
      return [];
    }
  },

  calendar: {
    every: 60 * MIN,
    enabled: (s) => s.sources.calendar.enabled && /^https?:\/\//.test(s.sources.calendar.url),
    async run(s) {
      const ics = await getText(s.sources.calendar.url.replace(/^webcal:/, 'https:'));
      return parseIcs(ics, startTs(s), Date.now() + 366 * 86400000);
    }
  }
};

// Minimal iCal reader: DTSTART, SUMMARY, UID and yearly repeats (birthdays, anniversaries).
export function parseIcs(text, from, to) {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out = [];
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') ev = {};
    else if (line === 'END:VEVENT' && ev) {
      if (ev.start) {
        const base = ev.start;
        const occurrences = [];
        if (/FREQ=YEARLY/.test(ev.rrule || '')) {
          for (let y = new Date(from).getFullYear(); y <= new Date(to).getFullYear(); y++) {
            const d = new Date(base); d.setFullYear(y);
            if (d.getTime() >= base.getTime()) occurrences.push(d);
          }
        } else occurrences.push(base);
        for (const d of occurrences) {
          const ts = d.getTime();
          if (ts < from || ts > to) continue;
          out.push({ ts, type: 'personal', source: 'calendar', label: (ev.summary || 'Personal').slice(0, 40), externalId: `cal:${ev.uid || ev.summary}:${d.toISOString().slice(0, 10)}` });
        }
      }
      ev = null;
    } else if (ev) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const name = line.slice(0, idx).split(';')[0];
      const val = line.slice(idx + 1);
      if (name === 'DTSTART') {
        const m = val.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
        if (m) ev.start = m[7] ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : new Date(+m[1], m[2] - 1, +m[3], m[4] ? +m[4] : 9, m[5] ? +m[5] : 0);
      } else if (name === 'SUMMARY') ev.summary = val.replace(/\\,/g, ',').replace(/\\n/g, ' ');
      else if (name === 'UID') ev.uid = val;
      else if (name === 'RRULE') ev.rrule = val;
    }
  }
  return out;
}

export async function runFeed(name, onEvent) {
  const feed = FEEDS[name];
  const s = getSettings();
  if (!feed.enabled(s)) return { skipped: true };
  try {
    const events = await feed.run(s);
    let added = 0;
    for (const e of events) {
      const stored = addEvent(e);
      if (stored) { added++; onEvent(stored); }
    }
    setFeedStatus(name, { ok: true, added });
    return { added };
  } catch (err) {
    setFeedStatus(name, { ok: false, error: String(err.message || err) });
    return { error: String(err.message || err) };
  }
}

export function startFeeds(onEvent, log) {
  for (const [name, feed] of Object.entries(FEEDS)) {
    const tick = async () => {
      const r = await runFeed(name, onEvent);
      if (r.error) log.warn(`feed ${name}: ${r.error}`);
      else if (r.added) log.info(`feed ${name}: ${r.added} new event(s)`);
    };
    setTimeout(tick, 2000 + Math.random() * 5000);
    setInterval(tick, feed.every);
  }
}
