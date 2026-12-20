// Small UI helpers: escaping, money, dates, icons, sheets, toasts.
import { state } from './api.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const html = (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? (vals[i]?.__raw ?? esc(vals[i])) : ''), '');
export const raw = (s) => ({ __raw: s ?? '' });

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const money = (paise) => '₹' + inr.format((paise || 0) / 100);
export const rupees = (paise) => ((paise || 0) / 100).toFixed(2).replace(/\.00$/, '');
export const can = (min) => ({ custodian: 3, manager: 2, counter: 1 }[state.user?.role] || 0) >= ({ custodian: 3, manager: 2, counter: 1 }[min]);

export function isoDate(d = new Date()) { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); }
export function addDays(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDate(d); }
export function niceDate(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) { if (!iso) return ''; return new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-IN', opts); }
export function niceTime(dt) { if (!dt) return ''; return new Date(dt.replace(' ', 'T')).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); }
export function today() { return state.today || isoDate(); }

const ICONS = {
  counter: '<path d="M4 10h16v10H4z"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/><path d="M9 15h6"/>',
  today: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h3"/>',
  receipts: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  reports: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  offerings: '<path d="M12 3c2 3 5 4.5 5 8a5 5 0 0 1-10 0c0-3.5 3-5 5-8z"/><path d="M5 21h14"/>',
  expenses: '<path d="M4 7h16v12H4z"/><path d="M4 11h16"/><path d="M8 3h8l2 4H6z"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.5c2.4.2 4 1.8 4.5 4.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  print: '<path d="M7 8V3h10v5"/><rect x="3" y="8" width="18" height="9" rx="2"/><path d="M7 14h10v7H7z"/>',
  whatsapp: '<path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.5L3.5 20.5l1.4-4.2a8.5 8.5 0 1 1 15.6-4.7z"/><path d="M9 8.5c0 3.5 2.8 6.5 6.5 6.5l1-1.6-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  check: '<path d="M5 12.5 10 17l9-10"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6 8-6s7 2 8 6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  upi: '<path d="M7 4l6 8-6 8M12 4l6 8-6 8"/>',
};
export const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
// Kerala temple roof (gable + tiers), used as a quiet watermark.
export const ROOF = '<svg class="roof" viewBox="0 0 300 200" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M150 14 40 92h220z"/><path d="M150 14v-10"/><circle cx="150" cy="4" r="3" fill="currentColor"/><path d="M20 106 150 40l130 66"/><path d="M60 92v20M240 92v20M70 120h160v62H70z"/><path d="M120 182v-38a30 30 0 0 1 60 0v38"/><path d="M30 182h240"/><path d="M100 72h100"/></svg>';

let toastTimer;
export function toast(msg, bad = false) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast' + (bad ? ' bad' : '');
  el.setAttribute('role', bad ? 'alert' : 'status');
  el.textContent = msg;
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), bad ? 4500 : 2600);
}

// Bottom sheet on phones, centred window on bigger screens. Returns the dialog.
export function sheet({ title, body, foot = '', wide = false, onClose } = {}) {
  const d = document.createElement('dialog');
  d.className = 'sheet' + (wide ? ' wide' : '');
  d.setAttribute('aria-label', title || 'Window');
  d.innerHTML = `<div class="sheet-head"><h2>${esc(title || '')}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${icon('close')}</button></div>
    <div class="sheet-body">${body || ''}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ''}`;
  document.body.append(d);
  const opener = document.activeElement;
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('close', () => { onClose?.(); d.remove(); if (opener && document.contains(opener)) opener.focus({ preventScroll: true }); });
  d.showModal();
  return d;
}
export function confirmSheet({ title, message, ok = 'OK', danger = false, input = null }) {
  return new Promise((resolve) => {
    let done = false;
    const d = sheet({
      title,
      body: `<p style="white-space:pre-line">${esc(message)}</p>${input ? `<label style="margin-top:14px">${esc(input)}<input data-in required maxlength="200"></label>` : ''}`,
      foot: `<button class="btn" data-close type="button">Go back</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok type="button">${esc(ok)}</button>`,
      onClose: () => { if (!done) resolve(null); },
    });
    const inp = d.querySelector('[data-in]');
    d.querySelector('[data-ok]').addEventListener('click', () => {
      if (inp && !inp.value.trim()) { inp.focus(); return; }
      done = true; resolve(inp ? inp.value.trim() : true); d.close();
    });
    (inp || d.querySelector('[data-close]')).focus();
  });
}
export function busy(btn, on) {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  else { btn.disabled = false; btn.removeAttribute('aria-busy'); if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}
export function download(name, text, type = 'text/csv;charset=utf-8') {
  if (state.demo) {
    const d = sheet({ title: name, body: `<p class="note small" style="margin-bottom:12px">On the live site this downloads as a file that opens in Excel or Google Sheets.</p><pre style="white-space:pre;overflow:auto;font-size:.8rem;background:var(--paper);padding:12px;border-radius:12px;margin:0;max-height:50svh">${esc(text)}</pre>`, foot: '<button class="btn primary" type="button" data-cp>Copy</button>' });
    d.querySelector('[data-cp]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch (e) { toast('Copy is blocked here.', true); } });
    return;
  }
  const blob = new Blob(['\ufeff' + text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function csv(rows) {
  return rows.map(r => r.map(v => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\n');
}
// Address handling: real paths on the server, #/paths in the demo (served from one file).
// Demo addresses: #/t/{temple}/{page} stands for {temple}.<product-domain>/{page}; #/ and #/platform are outside any temple.
export function curPath() { if (state.sb) { const m = location.pathname.match(/^\/t\/([a-z0-9-]+)(\/.*)?$/); return { path: m ? (m[2] || '/') : location.pathname, search: location.search, host: m ? m[1] : null }; } if (state.demo) { const h = location.hash.slice(1) || '/'; const [p, q = ''] = h.split('?'); const m = p.match(/^\/t\/([a-z0-9-]+)(\/.*)?$/); return { path: m ? (m[2] || '/') : p, search: q ? '?' + q : '', host: m ? m[1] : null }; } return { path: location.pathname, search: location.search, host: location.host }; }
export function setUrl(path, replace = true) { const u = state.sb ? (state.host && !path.startsWith('/platform') ? `/t/${state.host}` : '') + path : state.demo ? '#' + (state.host && !path.startsWith('/platform') ? `/t/${state.host}` : '') + path : path; if (replace) history.replaceState({}, '', u); else history.pushState({}, '', u); }
export const isTouch = () => matchMedia('(hover: none)').matches;
export function initials(name) { return (name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase(); }
