import { FONTS } from '/shared/schema.js';

// Base font size (px) per style at size 1 on a 1180px-wide screen.
const BASE = { flip: 128, digital: 140, serif: 156, minimal: 64 };
const DESIGN_W = 1180;

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function mix(hex, other, amount) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(other.slice(1), 16);
  const ch = (s) => Math.round(((a >> s) & 255) * (1 - amount) + ((b >> s) & 255) * amount);
  return '#' + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('');
}

export class Clock {
  constructor(el) {
    this.el = el;
    this.s = null;
    this.prev = {};
    this.drag = null;
    this.onMove = null;
    this.timer = setInterval(() => this.update(), 250);
    window.addEventListener('resize', () => this.layout());
  }

  apply(cs) {
    const changed = JSON.stringify(cs) !== JSON.stringify(this.s);
    this.s = { ...cs };
    if (changed) { this.render(); this.layout(); this.update(true); if (this.daylight != null) this.setDaylight(this.daylight); }
  }

  parts(now = new Date()) {
    const s = this.s;
    let h = now.getHours();
    const pm = h >= 12;
    if (s.format === '12h') h = h % 12 || 12;
    const hs = s.leadingZero ? String(h).padStart(2, '0') : String(h);
    return { h: hs, m: String(now.getMinutes()).padStart(2, '0'), s: String(now.getSeconds()).padStart(2, '0'), pm, date: this.formatDate(now) };
  }

  formatDate(d) {
    const f = this.s.dateFormat;
    if (f === 'short') return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    if (f === 'numeric') return d.toLocaleDateString('en-GB');
    if (f === 'weekday') return d.toLocaleDateString('en-GB', { weekday: 'long' });
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  render() {
    const s = this.s;
    this.el.hidden = !s.enabled;
    const font = FONTS[s.font] || FONTS.Oswald;
    const st = this.el.style;
    st.setProperty('--ck-digit', s.digitColor);
    st.setProperty('--ck-card', s.cardColor);
    st.setProperty('--ck-card-top', mix(s.cardColor, '#ffffff', 0.05));
    st.setProperty('--ck-hinge', mix(s.cardColor, s.accentColor, 0.35));
    st.setProperty('--ck-accent', s.accentColor);
    st.setProperty('--ck-ontext', luminance(s.accentColor) > 0.35 ? '#140c06' : '#ffffff');
    st.setProperty('--ck-off', mix(s.cardColor, '#000000', 0.15));
    st.setProperty('--ck-offtext', mix(s.digitColor, s.cardColor, 0.6));
    st.setProperty('--ck-date', s.dateColor);
    st.setProperty('--ck-date-day', s.dayDateColor);
    st.setProperty('--ck-digit-day', s.dayDigitColor);
    st.setProperty('--ck-font', font.family);
    st.setProperty('--ck-weight', s.weight);
    st.setProperty('--ck-radius', `${s.cardRadius / 128}em`);
    st.setProperty('--ck-gap', `${s.cardGap / 128}em`);
    st.setProperty('--ck-ls', `${s.letterSpacing}em`);
    st.setProperty('--ck-glow', s.glow > 0 ? `0 0 ${0.04 + s.glow * 0.2}em ${s.accentColor}${Math.round(40 + s.glow * 150).toString(16).padStart(2, '0')}` : 'none');
    st.opacity = s.opacity;

    const classes = ['ck', `ck-${s.style}`, `align-${s.dateAlign}`, `backdrop-${s.backdrop}`];
    if (s.shadow) classes.push('shadow');
    if (s.style === 'digital' && s.colonBlink) classes.push('blink');
    if (this.onMove) classes.push('draggable');
    const ampm = s.format === '12h' ? s.ampm : 'hidden';

    const card = (k, small) => `<div class="ck-card${small ? ' small' : ''}" data-k="${k}"><span class="sizer"></span>
      <div class="half top"><span></span></div><div class="half bot"><span></span></div>
      ${s.splitLine ? '<div class="split"></div><div class="hinge l"></div><div class="hinge r"></div>' : ''}</div>`;

    let row;
    if (s.style === 'flip') {
      row = card('h') + card('m') + (s.showSeconds ? card('s', true) : '') +
        (ampm === 'stacked' ? '<div class="ck-ampm-stack"><div data-am>AM</div><div data-pm>PM</div></div>' : '') +
        (ampm === 'inline' ? '<div class="ck-ampm-pill" data-ampm></div>' : '');
    } else {
      row = `<span class="ck-text"><span data-t="h"></span><span class="ck-colon">:</span><span data-t="m"></span></span>` +
        (s.showSeconds ? '<span class="ck-text ck-secs" data-t="s"></span>' : '') +
        (ampm !== 'hidden' ? '<span class="ck-ampm-inline" data-ampm></span>' : '');
    }
    this.el.innerHTML = `<div class="${classes.join(' ')}"><div class="ck-row">${row}</div>${s.showDate ? '<div class="ck-date" data-date></div>' : ''}</div>`;
    this.prev = {};
    if (this.onMove) this.bindDrag();
  }

  layout() {
    const s = this.s;
    if (!s) return;
    const k = Math.min(window.innerWidth / DESIGN_W, window.innerHeight / 820);
    const st = this.el.style;
    st.fontSize = `${BASE[s.style] * s.scale * k}px`;
    const m = `${s.margin * k}px`;
    st.left = st.right = st.top = st.bottom = 'auto';
    let tx = '0', ty = '0';
    const p = s.position;
    if (p === 'custom') {
      st.left = `${s.x}%`; st.top = `${s.y}%`; tx = `-${s.x}%`; ty = `-${s.y}%`;
    } else {
      const [v, h] = p === 'center' ? ['middle', 'center'] : p.split('-');
      if (v === 'top') st.top = m; else if (v === 'bottom') st.bottom = m; else { st.top = '50%'; ty = '-50%'; }
      if (h === 'left') st.left = m; else if (h === 'right') st.right = m; else { st.left = '50%'; tx = '-50%'; }
    }
    st.transform = `translate(${tx}, ${ty})`;
  }

  update(force) {
    if (!this.s || !this.s.enabled) return;
    const p = this.parts();
    const root = this.el.firstElementChild;
    if (!root) return;
    for (const key of ['h', 'm', 's']) {
      if (!force && this.prev[key] === p[key]) continue;
      const old = this.prev[key];
      this.prev[key] = p[key];
      const cardEl = root.querySelector(`.ck-card[data-k="${key}"]`);
      if (cardEl) this.setCard(cardEl, p[key], force ? null : old);
      const t = root.querySelector(`[data-t="${key}"]`);
      if (t) t.textContent = p[key];
    }
    const am = root.querySelector('[data-am]'), pmEl = root.querySelector('[data-pm]');
    if (am) { am.classList.toggle('on', !p.pm); pmEl.classList.toggle('on', p.pm); }
    const pill = root.querySelector('[data-ampm]');
    if (pill) pill.textContent = p.pm ? 'PM' : 'AM';
    const d = root.querySelector('[data-date]');
    if (d && d.textContent !== p.date) d.textContent = p.date;
  }

  setCard(cardEl, value, old) {
    const sizer = cardEl.querySelector('.sizer');
    const top = cardEl.querySelector('.top span');
    const bot = cardEl.querySelector('.bot span');
    // sizer reserves width for the widest value so cards don't jitter
    sizer.textContent = value.replace(/\d/g, '0');
    if (old == null || !this.s.flipAnimation || document.hidden) {
      top.textContent = bot.textContent = value;
      return;
    }
    top.textContent = value;
    cardEl.querySelectorAll('.flap-top, .flap-bot').forEach((n) => n.remove());
    const ft = document.createElement('div');
    ft.className = 'half top flap-top';
    ft.innerHTML = `<span>${old}</span>`;
    const fb = document.createElement('div');
    fb.className = 'half bot flap-bot';
    fb.innerHTML = `<span>${value}</span>`;
    cardEl.append(ft, fb);
    setTimeout(() => { bot.textContent = value; ft.remove(); fb.remove(); }, 600);
  }

  // Called by the sky: switches to daytime colours when the sky is bright.
  setDaylight(d) {
    this.daylight = d;
    this.el.classList.toggle('is-day', !!(this.s && this.s.adaptToDay && d > 0.55));
  }

  // Preview mode: drag the clock to place it. Calls onMove(x%, y%).
  enableDrag(onMove) {
    this.onMove = onMove;
    if (this.s) this.render(), this.layout(), this.update(true);
  }

  bindDrag() {
    const box = this.el.firstElementChild;
    box.addEventListener('pointerdown', (e) => {
      const r = this.el.getBoundingClientRect();
      this.drag = { sx: e.clientX, sy: e.clientY, left: r.left, top: r.top, w: r.width, h: r.height };
      box.setPointerCapture(e.pointerId);
      box.classList.add('dragging');
    });
    box.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const d = this.drag;
      const vw = window.innerWidth, vh = window.innerHeight;
      const left = Math.min(Math.max(0, d.left + e.clientX - d.sx), vw - d.w);
      const top = Math.min(Math.max(0, d.top + e.clientY - d.sy), vh - d.h);
      const x = vw > d.w ? (left / (vw - d.w)) * 100 : 50;
      const y = vh > d.h ? (top / (vh - d.h)) * 100 : 50;
      this.s.position = 'custom';
      this.s.x = Math.round(x * 2) / 2;
      this.s.y = Math.round(y * 2) / 2;
      this.layout();
    });
    const end = () => {
      if (!this.drag) return;
      this.drag = null;
      box.classList.remove('dragging');
      this.onMove && this.onMove(this.s.x, this.s.y);
    };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
  }
}
