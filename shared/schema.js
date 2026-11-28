// Settings schema shared by the server (validation/defaults) and the admin UI (form generation).
// Each field: key (dotted path), label, type, default, plus options/min/max/step.
// `showIf` hides a field in the admin unless another field has a given value.

export const FONTS = {
  'Oswald': { family: "'Oswald Variable', 'Oswald', sans-serif", weights: [300, 400, 500, 600, 700] },
  'Bebas Neue': { family: "'Bebas Neue', sans-serif", weights: [400] },
  'Fraunces': { family: "'Fraunces Variable', 'Fraunces', serif", weights: [300, 400, 500, 700] },
  'IBM Plex Mono': { family: "'IBM Plex Mono', monospace", weights: [300, 400, 500, 600] },
  'Space Grotesk': { family: "'Space Grotesk Variable', 'Space Grotesk', sans-serif", weights: [300, 400, 500, 700] },
  'System': { family: "-apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif", weights: [200, 300, 400, 600, 700] }
};

const POSITIONS = ['top-left', 'top-center', 'top-right', 'middle-left', 'center', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right', 'custom'];
const EVENT_TYPES = ['quake', 'launch', 'solar', 'frost', 'snow', 'heat', 'personal', 'test'];

export const GROUPS = [
  { id: 'clock', label: 'Clock' },
  { id: 'display', label: 'Display' },
  { id: 'colony', label: 'Colony' },
  { id: 'rules', label: 'Event rules' },
  { id: 'sources', label: 'Data sources' }
];

export const SCHEMA = [
  // ---------- Clock: content ----------
  { group: 'clock', section: 'Content', key: 'clock.enabled', label: 'Show clock', type: 'toggle', default: true },
  { group: 'clock', section: 'Content', key: 'clock.style', label: 'Style', type: 'select', options: ['flip', 'digital', 'serif', 'minimal'], default: 'flip' },
  { group: 'clock', section: 'Content', key: 'clock.format', label: 'Hours', type: 'select', options: ['12h', '24h'], default: '12h' },
  { group: 'clock', section: 'Content', key: 'clock.ampm', label: 'AM/PM indicator', type: 'select', options: ['stacked', 'inline', 'hidden'], default: 'stacked', showIf: ['clock.format', '12h'] },
  { group: 'clock', section: 'Content', key: 'clock.leadingZero', label: 'Leading zero on hours', type: 'toggle', default: false },
  { group: 'clock', section: 'Content', key: 'clock.showSeconds', label: 'Show seconds', type: 'toggle', default: false },
  { group: 'clock', section: 'Content', key: 'clock.showDate', label: 'Show date', type: 'toggle', default: true },
  { group: 'clock', section: 'Content', key: 'clock.dateFormat', label: 'Date format', type: 'select', options: ['long', 'short', 'numeric', 'weekday'], default: 'long', showIf: ['clock.showDate', true] },
  { group: 'clock', section: 'Content', key: 'clock.dateAlign', label: 'Date alignment', type: 'select', options: ['left', 'center', 'right'], default: 'left', showIf: ['clock.showDate', true] },

  // ---------- Clock: position ----------
  { group: 'clock', section: 'Position & size', key: 'clock.position', label: 'Position', type: 'select', options: POSITIONS, default: 'top-left', hint: 'Or drag the clock in the preview' },
  { group: 'clock', section: 'Position & size', key: 'clock.x', label: 'Horizontal (%)', type: 'range', min: 0, max: 100, step: 0.5, default: 50, showIf: ['clock.position', 'custom'] },
  { group: 'clock', section: 'Position & size', key: 'clock.y', label: 'Vertical (%)', type: 'range', min: 0, max: 100, step: 0.5, default: 15, showIf: ['clock.position', 'custom'] },
  { group: 'clock', section: 'Position & size', key: 'clock.margin', label: 'Edge margin (px)', type: 'range', min: 0, max: 160, step: 2, default: 40 },
  { group: 'clock', section: 'Position & size', key: 'clock.scale', label: 'Size', type: 'range', min: 0.3, max: 3, step: 0.05, default: 1 },
  { group: 'clock', section: 'Position & size', key: 'clock.opacity', label: 'Opacity', type: 'range', min: 0.1, max: 1, step: 0.05, default: 1 },

  // ---------- Clock: look ----------
  { group: 'clock', section: 'Look', key: 'clock.font', label: 'Font', type: 'select', options: Object.keys(FONTS), default: 'Oswald' },
  { group: 'clock', section: 'Look', key: 'clock.weight', label: 'Weight', type: 'select', options: ['200', '300', '400', '500', '600', '700'], default: '500' },
  { group: 'clock', section: 'Look', key: 'clock.digitColor', label: 'Digit colour', type: 'color', default: '#f4e6cc' },
  { group: 'clock', section: 'Look', key: 'clock.cardColor', label: 'Card colour', type: 'color', default: '#1b130d' },
  { group: 'clock', section: 'Look', key: 'clock.accentColor', label: 'Accent colour', type: 'color', default: '#f0a54a' },
  { group: 'clock', section: 'Look', key: 'clock.dateColor', label: 'Date colour', type: 'color', default: '#b9a68a' },
  { group: 'clock', section: 'Look', key: 'clock.cardRadius', label: 'Card corner radius', type: 'range', min: 0, max: 48, step: 1, default: 14, showIf: ['clock.style', 'flip'] },
  { group: 'clock', section: 'Look', key: 'clock.cardGap', label: 'Gap between cards', type: 'range', min: 0, max: 60, step: 1, default: 14, showIf: ['clock.style', 'flip'] },
  { group: 'clock', section: 'Look', key: 'clock.splitLine', label: 'Split line on cards', type: 'toggle', default: true, showIf: ['clock.style', 'flip'] },
  { group: 'clock', section: 'Look', key: 'clock.flipAnimation', label: 'Flip animation', type: 'toggle', default: true, showIf: ['clock.style', 'flip'] },
  { group: 'clock', section: 'Look', key: 'clock.colonBlink', label: 'Blinking colon', type: 'toggle', default: true, showIf: ['clock.style', 'digital'] },
  { group: 'clock', section: 'Look', key: 'clock.letterSpacing', label: 'Letter spacing (em)', type: 'range', min: -0.1, max: 0.3, step: 0.01, default: -0.02 },
  { group: 'clock', section: 'Look', key: 'clock.shadow', label: 'Drop shadow', type: 'toggle', default: true },
  { group: 'clock', section: 'Look', key: 'clock.glow', label: 'Glow strength', type: 'range', min: 0, max: 1, step: 0.05, default: 0 },
  { group: 'clock', section: 'Daytime', key: 'clock.adaptToDay', label: 'Switch colours when the sky is bright', type: 'toggle', default: true },
  { group: 'clock', section: 'Daytime', key: 'clock.dayDateColor', label: 'Date colour in daylight', type: 'color', default: '#24323f', showIf: ['clock.adaptToDay', true] },
  { group: 'clock', section: 'Daytime', key: 'clock.dayDigitColor', label: 'Digit colour in daylight (digital, serif, minimal)', type: 'color', default: '#1b2631', showIf: ['clock.adaptToDay', true] },
  { group: 'clock', section: 'Look', key: 'clock.backdrop', label: 'Backdrop', type: 'select', options: ['none', 'blur', 'solid'], default: 'none' },

  // ---------- Display ----------
  { group: 'display', section: 'Colony look', key: 'display.theme', label: 'Theme', type: 'select', options: ['ember', 'moss', 'frost', 'ink'], default: 'ember' },
  { group: 'display', section: 'Sky', key: 'display.sky', label: 'Sky', type: 'select', options: ['live', 'night', 'day'], default: 'live', hint: 'Live follows the real sunrise, sunset and moon' },
  { group: 'display', section: 'Sky', key: 'display.skyWeather', label: 'Live weather (clouds, rain, snow, fog, storms)', type: 'toggle', default: true },
  { group: 'display', section: 'Sky', key: 'display.sunMoon', label: 'Sun and moon', type: 'toggle', default: true },
  { group: 'display', section: 'Sky', key: 'display.showStars', label: 'Stars at night', type: 'toggle', default: true },
  { group: 'display', section: 'Colony look', key: 'display.labels', label: 'Event labels', type: 'select', options: ['recent', 'all', 'none'], default: 'recent' },
  { group: 'display', section: 'Colony look', key: 'display.maxLabels', label: 'Max labels shown', type: 'range', min: 1, max: 40, step: 1, default: 10, showIf: ['display.labels', 'recent'] },
  { group: 'display', section: 'Colony look', key: 'display.showStats', label: 'Show colony stats', type: 'toggle', default: true },
  { group: 'display', section: 'Colony look', key: 'display.showTicker', label: 'Show latest-event strip', type: 'toggle', default: true },
  { group: 'display', section: 'Ants', key: 'display.antSpeed', label: 'Ant walking speed', type: 'range', min: 0.05, max: 2, step: 0.05, default: 0.4 },
  { group: 'display', section: 'Ants', key: 'display.antDensity', label: 'Number of ants', type: 'range', min: 0.25, max: 2, step: 0.05, default: 1 },
  { group: 'display', section: 'Ants', key: 'display.dayNight', label: 'Quieter at night', type: 'toggle', default: true },
  { group: 'display', section: 'Night mode', key: 'display.nightStart', label: 'Dim from (HH:MM)', type: 'text', default: '23:00' },
  { group: 'display', section: 'Night mode', key: 'display.nightEnd', label: 'Dim until (HH:MM)', type: 'text', default: '06:30' },
  { group: 'display', section: 'Night mode', key: 'display.nightDim', label: 'Dim amount', type: 'range', min: 0, max: 0.95, step: 0.05, default: 0.6 },
  { group: 'display', section: 'Night mode', key: 'display.nightKeepClock', label: 'Keep clock bright at night', type: 'toggle', default: true },

  // ---------- Colony ----------
  { group: 'colony', section: 'Colony', key: 'colony.name', label: 'Name', type: 'text', default: 'The Colony' },
  { group: 'colony', section: 'Colony', key: 'colony.startDate', label: 'Founded (YYYY-MM-DD)', type: 'text', default: '' },
  { group: 'colony', section: 'Colony', key: 'colony.seed', label: 'Seed (changes the whole layout)', type: 'number', min: 1, max: 999999, default: 1337 },
  { group: 'colony', section: 'Colony', key: 'colony.growthRate', label: 'Growth speed', type: 'range', min: 0.25, max: 4, step: 0.05, default: 1 },
  { group: 'colony', section: 'Colony', key: 'colony.caveInHours', label: 'Hours to repair a cave-in', type: 'range', min: 1, max: 96, step: 1, default: 36 },

  // ---------- Rules ----------
  ...EVENT_TYPES.map((t) => ({
    group: 'rules', section: 'What each event does', key: `rules.${t}`, label: t[0].toUpperCase() + t.slice(1), type: 'select',
    options: ['chamber', 'cave-in', 'winged-queen', 'frost', 'ignore'],
    default: { quake: 'cave-in', launch: 'winged-queen', frost: 'frost', snow: 'frost' }[t] || 'chamber'
  })),

  // ---------- Sources ----------
  { group: 'sources', section: 'Earthquakes (USGS)', key: 'sources.usgs.enabled', label: 'Enabled', type: 'toggle', default: true },
  { group: 'sources', section: 'Earthquakes (USGS)', key: 'sources.usgs.minMagnitude', label: 'Minimum magnitude', type: 'range', min: 4.5, max: 8.5, step: 0.1, default: 6 },
  { group: 'sources', section: 'Rocket launches (Launch Library 2)', key: 'sources.launches.enabled', label: 'Enabled', type: 'toggle', default: true },
  { group: 'sources', section: 'Solar storms (NOAA Kp)', key: 'sources.kp.enabled', label: 'Enabled', type: 'toggle', default: true },
  { group: 'sources', section: 'Solar storms (NOAA Kp)', key: 'sources.kp.minKp', label: 'Minimum Kp', type: 'range', min: 4, max: 9, step: 1, default: 7 },
  { group: 'sources', section: 'Weather (Open-Meteo)', key: 'sources.weather.enabled', label: 'Enabled', type: 'toggle', default: true },
  { group: 'sources', section: 'Weather (Open-Meteo)', key: 'sources.weather.lat', label: 'Latitude', type: 'number', min: -90, max: 90, default: 51.5072 },
  { group: 'sources', section: 'Weather (Open-Meteo)', key: 'sources.weather.lon', label: 'Longitude', type: 'number', min: -180, max: 180, default: -0.1276 },
  { group: 'sources', section: 'Weather (Open-Meteo)', key: 'sources.weather.heatC', label: 'Heatwave threshold (°C)', type: 'range', min: 20, max: 40, step: 1, default: 28 },
  { group: 'sources', section: 'Personal calendar (iCal link)', key: 'sources.calendar.enabled', label: 'Enabled', type: 'toggle', default: false },
  { group: 'sources', section: 'Personal calendar (iCal link)', key: 'sources.calendar.url', label: 'Calendar .ics URL', type: 'text', default: '', secret: true }
];

// Ready-made clock looks, applied from the admin.
export const CLOCK_PRESETS = {
  'Warm flip': { 'clock.style': 'flip', 'clock.font': 'Oswald', 'clock.weight': '500', 'clock.digitColor': '#f4e6cc', 'clock.cardColor': '#1b130d', 'clock.accentColor': '#f0a54a', 'clock.dateColor': '#b9a68a', 'clock.cardRadius': 14, 'clock.letterSpacing': -0.02, 'clock.glow': 0, 'clock.backdrop': 'none' },
  'Station board': { 'clock.style': 'flip', 'clock.font': 'Bebas Neue', 'clock.weight': '400', 'clock.digitColor': '#ffffff', 'clock.cardColor': '#111111', 'clock.accentColor': '#ffcc00', 'clock.dateColor': '#d0d0d0', 'clock.cardRadius': 4, 'clock.letterSpacing': 0.02, 'clock.glow': 0, 'clock.backdrop': 'none' },
  'Big serif': { 'clock.style': 'serif', 'clock.font': 'Fraunces', 'clock.weight': '300', 'clock.digitColor': '#f4e6cc', 'clock.accentColor': '#f0a54a', 'clock.dateColor': '#b9a68a', 'clock.letterSpacing': -0.03, 'clock.glow': 0.2, 'clock.backdrop': 'none' },
  'Retro LED': { 'clock.style': 'digital', 'clock.font': 'IBM Plex Mono', 'clock.weight': '500', 'clock.digitColor': '#ff9d3c', 'clock.accentColor': '#ff9d3c', 'clock.dateColor': '#b8733a', 'clock.letterSpacing': 0, 'clock.glow': 0.8, 'clock.backdrop': 'solid', 'clock.cardColor': '#120a05' },
  'Quiet corner': { 'clock.style': 'minimal', 'clock.font': 'Space Grotesk', 'clock.weight': '300', 'clock.digitColor': '#e8e2d6', 'clock.dateColor': '#9a9284', 'clock.accentColor': '#e8e2d6', 'clock.scale': 0.6, 'clock.position': 'bottom-right', 'clock.letterSpacing': 0.04, 'clock.glow': 0, 'clock.backdrop': 'none' }
};

export function defaults() {
  const out = {};
  for (const f of SCHEMA) setPath(out, f.key, f.default);
  return out;
}

export function getPath(obj, key) {
  return key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function setPath(obj, key, value) {
  const parts = key.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) o[parts[i]] = {};
    o = o[parts[i]];
  }
  o[parts[parts.length - 1]] = value;
}

// Coerce and clamp every known field; unknown keys are dropped.
export function sanitize(input) {
  const out = {};
  for (const f of SCHEMA) {
    let v = getPath(input || {}, f.key);
    if (v === undefined) v = f.default;
    switch (f.type) {
      case 'toggle': v = v === true || v === 'true'; break;
      case 'range':
      case 'number': {
        v = Number(v);
        if (!Number.isFinite(v)) v = f.default;
        if (f.min !== undefined) v = Math.max(f.min, v);
        if (f.max !== undefined) v = Math.min(f.max, v);
        break;
      }
      case 'select': v = f.options.includes(String(v)) ? String(v) : f.default; break;
      case 'color': v = /^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : f.default; break;
      default: v = String(v ?? '').slice(0, 2000);
    }
    setPath(out, f.key, v);
  }
  return out;
}

// Settings safe to send to the display (no secrets).
export function publicSettings(settings) {
  const copy = JSON.parse(JSON.stringify(settings));
  for (const f of SCHEMA) if (f.secret) setPath(copy, f.key, getPath(copy, f.key) ? '••••' : '');
  delete copy.sources;
  return copy;
}
