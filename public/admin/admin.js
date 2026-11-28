import { SCHEMA, GROUPS, CLOCK_PRESETS, getPath, setPath, publicSettings } from '/shared/schema.js';

const TABS = [{ id: 'dashboard', label: 'Dashboard' }, ...GROUPS, { id: 'events', label: 'Events' }];
const EVENT_TYPES = ['quake', 'launch', 'solar', 'frost', 'snow', 'heat', 'personal', 'test'];

let saved = null;   // settings as stored on the server
let draft = null;   // settings being edited
let tab = location.hash.slice(1) || 'clock';
let previewReady = false;
let previewDays = null;
let previewHour = null;
let previewWeather = '';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const preview = $('#preview');

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  if (!res.ok) throw new Error((await res.text()) || res.statusText);
  return res.json();
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2400);
}

function post(msg) { if (previewReady) preview.contentWindow.postMessage(msg, location.origin); }
function pushPreview() { post({ type: 'preview-settings', settings: publicSettings(draft) }); }

function markDirty() {
  $('#savebar').hidden = JSON.stringify(draft) === JSON.stringify(saved);
  pushPreview();
}

window.addEventListener('message', (m) => {
  if (m.origin !== location.origin) return;
  if (m.data?.type === 'preview-ready') { previewReady = true; pushPreview(); if (previewDays != null) post({ type: 'preview-days', days: previewDays }); if (previewHour != null) post({ type: 'preview-hour', hour: previewHour }); if (previewWeather) post({ type: 'preview-weather', weather: previewWeather }); }
  if (m.data?.type === 'clock-moved') {
    setPath(draft, 'clock.position', 'custom');
    setPath(draft, 'clock.x', m.data.x);
    setPath(draft, 'clock.y', m.data.y);
    markDirty();
    if (tab === 'clock') renderPanel();
  }
});

// ---------------- tabs ----------------
function renderTabs() {
  $('#tabs').innerHTML = TABS.map((t) => `<button type="button" data-tab="${t.id}" ${t.id === tab ? 'aria-current="page"' : ''}>${t.label}</button>`).join('');
  $('#tabs').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; location.hash = tab; renderTabs(); renderPanel(); }));
}

// ---------------- schema-driven forms ----------------
function visible(f) {
  if (!f.showIf) return true;
  return getPath(draft, f.showIf[0]) === f.showIf[1];
}

function fieldHtml(f) {
  const v = getPath(draft, f.key);
  const id = `f-${f.key.replace(/\./g, '-')}`;
  let ctl = '';
  switch (f.type) {
    case 'toggle': ctl = `<span class="switch"><input type="checkbox" id="${id}" data-key="${f.key}" ${v ? 'checked' : ''}><span></span></span>`; break;
    case 'select': ctl = `<select id="${id}" data-key="${f.key}">${f.options.map((o) => `<option value="${esc(o)}" ${String(v) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`; break;
    case 'range': ctl = `<input type="range" id="${id}" data-key="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}"><span class="val" data-val="${f.key}">${v}</span>`; break;
    case 'color': ctl = `<input type="color" id="${id}" data-key="${f.key}" value="${v}"><input type="text" class="hex" data-key="${f.key}" value="${v}" aria-label="${esc(f.label)} hex value">`; break;
    case 'number': ctl = `<input type="number" id="${id}" data-key="${f.key}" value="${v}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} step="any">`; break;
    default: ctl = `<input type="text" id="${id}" data-key="${f.key}" value="${esc(v)}" ${f.secret ? 'autocomplete="off"' : ''}>`;
  }
  return `<div class="field" data-field="${f.key}" ${visible(f) ? '' : 'hidden'}>
    <label for="${id}">${esc(f.label)}${f.hint ? `<span class="sub">${esc(f.hint)}</span>` : ''}</label><div class="ctl">${ctl}</div></div>`;
}

function formHtml(group) {
  const fields = SCHEMA.filter((f) => f.group === group);
  const sections = [...new Set(fields.map((f) => f.section))];
  return sections.map((s) => `<h3>${esc(s)}</h3><div class="card">${fields.filter((f) => f.section === s).map(fieldHtml).join('')}</div>`).join('');
}

function bindForm(root) {
  root.querySelectorAll('[data-key]').forEach((el) => {
    const f = SCHEMA.find((x) => x.key === el.dataset.key);
    const handler = () => {
      let v;
      if (f.type === 'toggle') v = el.checked;
      else if (f.type === 'range' || f.type === 'number') v = Number(el.value);
      else v = el.value;
      if (f.type === 'color' && !/^#[0-9a-fA-F]{6}$/.test(v)) return;
      setPath(draft, f.key, v);
      if (f.type === 'range') root.querySelector(`[data-val="${f.key}"]`).textContent = v;
      if (f.type === 'color') root.querySelectorAll(`[data-key="${f.key}"]`).forEach((o) => { if (o !== el) o.value = v; });
      // re-evaluate conditional fields
      root.querySelectorAll('[data-field]').forEach((row) => { row.hidden = !visible(SCHEMA.find((x) => x.key === row.dataset.field)); });
      markDirty();
    };
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  });
}

// ---------------- panels ----------------
async function renderPanel() {
  const p = $('#panel');
  if (tab === 'dashboard') return renderDashboard(p);
  if (tab === 'events') return renderEvents(p);
  const group = GROUPS.find((g) => g.id === tab);
  let intro = '';
  if (tab === 'clock') {
    intro = `<h2>Clock</h2><p class="lead">Drag the clock in the preview to place it anywhere, or pick a preset look to start from.</p>
      <h3>Presets</h3><div class="presets">${Object.keys(CLOCK_PRESETS).map((n) => `<button type="button" class="btn" data-preset="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
  } else if (tab === 'colony') {
    intro = `<h2>Colony</h2><p class="lead">Changing the seed or growth speed redraws the whole nest. Use the time slider to see how it will look later; it only affects the preview.</p>
      <h3>Preview the future</h3><div class="card"><div class="field"><label for="days">Show the colony at day<span class="sub">Preview only, not saved</span></label>
      <div class="ctl"><input type="range" id="days" min="1" max="1095" step="1" value="${previewDays ?? 1}"><span class="val" id="days-val">${previewDays ?? 'now'}</span>
      <button type="button" class="btn small" id="days-now">Now</button></div></div></div>`;
  } else if (tab === 'display') {
    const wxOpts = ['', 'clear', 'partly cloudy', 'overcast', 'rain', 'snow', 'storm', 'fog'];
    intro = `<h2>Display</h2><p class="lead">Try the sky at any time of day or in any weather. These two controls only change the preview.</p>
      <h3>Preview the sky</h3><div class="card">
      <div class="field"><label for="hour">Time of day<span class="sub">Preview only, not saved</span></label>
      <div class="ctl"><input type="range" id="hour" min="0" max="24" step="0.25" value="${previewHour ?? new Date().getHours()}"><span class="val" id="hour-val">${previewHour == null ? 'now' : fmtHour(previewHour)}</span>
      <button type="button" class="btn small" id="hour-now">Now</button></div></div>
      <div class="field"><label for="pwx">Weather<span class="sub">Preview only, not saved</span></label>
      <div class="ctl"><select id="pwx">${wxOpts.map((o) => `<option value="${o}" ${o === previewWeather ? 'selected' : ''}>${o || 'live weather'}</option>`).join('')}</select></div></div></div>`;
  } else intro = `<h2>${esc(group.label)}</h2>`;
  p.innerHTML = intro + formHtml(tab);
  bindForm(p);
  p.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    for (const [k, v] of Object.entries(CLOCK_PRESETS[b.dataset.preset])) setPath(draft, k, v);
    markDirty(); renderPanel();
  }));
  const hour = $('#hour', p);
  if (hour) {
    hour.addEventListener('input', () => { previewHour = Number(hour.value); $('#hour-val').textContent = fmtHour(previewHour); post({ type: 'preview-hour', hour: previewHour }); });
    $('#hour-now', p).addEventListener('click', () => { previewHour = null; $('#hour-val').textContent = 'now'; post({ type: 'preview-hour', hour: null }); });
    $('#pwx', p).addEventListener('change', (e) => { previewWeather = e.target.value; post({ type: 'preview-weather', weather: previewWeather || null }); });
  }
  const days = $('#days', p);
  if (days) {
    days.addEventListener('input', () => { previewDays = Number(days.value); $('#days-val').textContent = previewDays; post({ type: 'preview-days', days: previewDays }); });
    $('#days-now', p).addEventListener('click', () => { previewDays = null; $('#days-val').textContent = 'now'; post({ type: 'preview-days', days: null }); });
  }
}

const fmtHour = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

const fmtAgo = (ts) => {
  if (!ts) return '—';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
};

async function renderDashboard(p) {
  p.innerHTML = '<h2>Dashboard</h2><p class="lead">Loading…</p>';
  const st = await api('/api/admin/status');
  p.innerHTML = `<h2>Dashboard</h2><p class="lead">How the colony and its feeds are doing.</p>
    <div class="stats">
      <div class="stat"><b>${st.displays}</b><span>screens connected</span></div>
      <div class="stat"><b>${st.events}</b><span>events recorded</span></div>
      <div class="stat"><b>${Math.floor(st.uptime / 3600)}h</b><span>server uptime</span></div>
    </div>
    <h3>Data feeds</h3>
    <div class="card table-wrap"><table><thead><tr><th>Feed</th><th>Last check</th><th>Status</th><th>Added</th><th></th></tr></thead><tbody>
      ${st.feeds.map((f) => `<tr><td>${esc(f.name)}<br><span class="tag">every ${Math.round(f.every / 60000)} min</span></td><td>${fmtAgo(f.last_run)}</td>
        <td>${f.last_error ? `<span class="err">${esc(f.last_error)}</span>` : f.last_ok ? '<span class="ok">OK</span>' : '—'}</td><td>${f.added || 0}</td>
        <td><button type="button" class="btn small" data-run="${esc(f.name)}">Run now</button></td></tr>`).join('')}
    </tbody></table></div>
    <h3>Screens</h3>
    <div class="row"><button type="button" class="btn" id="reload">Reload all screens</button></div>
    <h3>Backup</h3>
    <div class="row"><a class="btn" href="/api/admin/backup" download>Download backup</a>
      <label class="btn">Restore from file<input type="file" id="restore" accept="application/json" hidden></label></div>
    <p class="hint">A backup holds every setting and event, so it recreates the colony exactly.</p>`;
  p.querySelectorAll('[data-run]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = 'Running…';
    const r = await api(`/api/admin/feeds/${b.dataset.run}/run`, { method: 'POST' });
    toast(r.error ? `Error: ${r.error}` : r.skipped ? 'Feed is turned off' : `${r.added} new event(s)`);
    renderDashboard(p);
  }));
  $('#reload', p).addEventListener('click', async () => { const r = await api('/api/admin/reload', { method: 'POST' }); toast(`Reloaded ${r.displays} screen(s)`); });
  $('#restore', p).addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    if (!confirm('Replace all settings and events with this backup?')) return;
    try { await api('/api/admin/restore', { method: 'POST', body: await file.text() }); toast('Restored'); await load(); } catch (err) { toast(`Restore failed: ${err.message}`); }
  });
}

async function renderEvents(p) {
  const list = await api('/api/admin/events');
  const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  p.innerHTML = `<h2>Events</h2><p class="lead">Everything that has shaped the colony. Add your own moments, or try a reaction in the preview first.</p>
    <h3>Add an event</h3>
    <form class="card" id="add">
      <div class="field"><label for="e-type">Type</label><div class="ctl"><select id="e-type">${EVENT_TYPES.map((t) => `<option ${t === 'personal' ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
      <div class="field"><label for="e-label">Label on the chamber</label><div class="ctl"><input type="text" id="e-label" maxlength="40" placeholder="e.g. Moved in"></div></div>
      <div class="field"><label for="e-detail">Detail<span class="sub">Shown in the strip at the bottom</span></label><div class="ctl"><input type="text" id="e-detail" maxlength="120"></div></div>
      <div class="field"><label for="e-mag">Magnitude<span class="sub">Optional, e.g. quake size</span></label><div class="ctl"><input type="number" id="e-mag" step="any"></div></div>
      <div class="field"><label for="e-when">When<span class="sub">Future dates appear when the day comes</span></label><div class="ctl"><input type="datetime-local" id="e-when" value="${local}"></div></div>
      <div class="field"><div class="row"><button type="button" class="btn" id="try">Try in preview</button><button type="submit" class="btn primary">Add event</button></div></div>
    </form>
    <h3>History (${list.length})</h3>
    <div class="card table-wrap"><table><thead><tr><th>When</th><th>Event</th><th>Source</th><th></th></tr></thead><tbody>
      ${list.slice(0, 300).map((e) => `<tr><td>${new Date(e.ts).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</td>
        <td><b>${esc(e.label || e.type)}</b> <span class="tag">${esc(e.type)}</span><br><span class="muted">${esc(e.detail || '')}</span></td>
        <td><span class="tag">${esc(e.source)}</span></td><td><button type="button" class="btn small danger" data-del="${e.id}" aria-label="Delete ${esc(e.label || e.type)}">Delete</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No events yet. The feeds check in every few minutes.</td></tr>'}
    </tbody></table></div>`;
  const read = () => ({ type: $('#e-type').value, label: $('#e-label').value.trim() || undefined, detail: $('#e-detail').value.trim() || undefined, magnitude: $('#e-mag').value || undefined, ts: new Date($('#e-when').value).getTime() || Date.now() });
  $('#try', p).addEventListener('click', () => { post({ type: 'preview-event', event: read() }); toast('Playing in the preview'); });
  $('#add', p).addEventListener('submit', async (e) => { e.preventDefault(); await api('/api/admin/events', { method: 'POST', body: JSON.stringify(read()) }); toast('Event added'); renderEvents(p); });
  p.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this event? Its chamber will disappear from the colony.')) return;
    await api(`/api/admin/events/${b.dataset.del}`, { method: 'DELETE' }); renderEvents(p);
  }));
}

// ---------------- save ----------------
$('#save').addEventListener('click', async () => {
  try { saved = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(draft) }); draft = clone(saved); markDirty(); toast('Saved. The display has updated.'); }
  catch (err) { toast(`Save failed: ${err.message}`); }
});
$('#discard').addEventListener('click', () => { draft = clone(saved); markDirty(); renderPanel(); });
window.addEventListener('beforeunload', (e) => { if (JSON.stringify(draft) !== JSON.stringify(saved)) e.preventDefault(); });

async function load() {
  saved = await api('/api/admin/settings');
  draft = clone(saved);
  renderTabs(); renderPanel(); markDirty();
}
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (t && t !== tab && TABS.some((x) => x.id === t)) { tab = t; renderTabs(); renderPanel(); } });
load();
