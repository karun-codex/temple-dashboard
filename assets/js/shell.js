// App shell: boot, sign-in, navigation, router.
import { state, api, post, useDemo, useSb, sbBoot } from './api.js';
import { $, esc, icon, ROOF, toast, busy, can, initials, sheet, curPath, setUrl, money, niceDate } from './ui.js';
import { STARS } from './i18n.js';
import { t } from './i18n.js';

const VIEWS = {
  counter: () => import('./views/counter.js'),
  today: () => import('./views/today.js'),
  receipts: () => import('./views/receipts.js'),
  reports: () => import('./views/reports.js'),
  offerings: () => import('./views/offerings.js'),
  expenses: () => import('./views/expenses.js'),
  team: () => import('./views/team.js'),
  settings: () => import('./views/settings.js'),
  more: () => import('./views/more.js'),
};
export const NAV = [
  { id: 'counter', icon: 'counter', label: 'Counter' },
  { id: 'today', icon: 'today', label: 'Today' },
  { id: 'receipts', icon: 'receipts', label: 'Receipts' },
  { id: 'reports', icon: 'reports', label: 'Reports', extra: true },
  { id: 'offerings', icon: 'offerings', label: 'Offerings', min: 'manager', extra: true },
  { id: 'expenses', icon: 'expenses', label: 'Expenses', min: 'manager', extra: true },
  { id: 'team', icon: 'team', label: 'Team', min: 'custodian', extra: true },
  { id: 'settings', icon: 'settings', label: 'Settings', min: 'manager', extra: true },
];

let current = null;

export async function boot() {
  const el = document.getElementById('boot');
  let b = el ? JSON.parse(el.textContent) : null;
  if (b && b.sb) { const m = location.pathname.match(/^\/t\/([a-z0-9-]+)/); b = await useSb(b.sb, m ? m[1] : null) || { temple: null, sb: true, host: m[1], themes: {} }; }
  else if (!b || b.demo) b = await useDemo();
  Object.assign(state, b);
  applyTheme();
  if ('serviceWorker' in navigator && !state.demo && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (state.offline) toast('No internet. The counter still works: receipts are kept on this device and sent when the connection is back.', true);
  // Demo addresses live in the hash; a hash change fires both events, so listen to only one.
  window.addEventListener(state.demo ? 'hashchange' : 'popstate', route);
  window.addEventListener('signed-out', () => { toast('Please sign in again.', true); route(); });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-link]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); go(a.getAttribute('href'));
  });
  import('./manglish.js').then(m => m.attach()).catch(() => {});
  route();
}

export function applyTheme() {
  if (!state.temple) return;
  const th = state.temple.settings.theme;
  const r = document.documentElement.style;
  r.setProperty('--brand', th.primary); r.setProperty('--accent', th.accent);
  // Readable text on the temple colour.
  const c = th.primary.replace('#', ''); const [R, G, B] = [0, 2, 4].map(i => parseInt(c.substr(i, 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  r.setProperty('--brand-ink', (0.2126 * R + 0.7152 * G + 0.0722 * B) > 0.45 ? '#1b130c' : '#fff');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', th.primary);
  document.documentElement.lang = state.temple.settings.ui_lang === 'en' ? 'en' : 'ml';
  document.title = state.temple.name;
}

export function go(path, replace = false) {
  setUrl(path, replace);
  route();
}

let routeSeq = 0;
async function route() {
  const seq = ++routeSeq; // a newer navigation wins; slower pages that finish later are dropped
  const { path: p0, search, host } = curPath();
  const path = p0.replace(/\/+$/, '') || '/';
  if (state.demo) {
    // Preview only: the links map and the platform console live outside any temple.
    if (!host) { if (current?.destroy) current.destroy(); current = null; state.outside = true; const m = await import('./views/outside.js'); if (seq !== routeSeq) return; return m.render($('#app'), { path, go }); }
    if (host !== state.host || state.outside) {
      const d = await import('./demo.js');
      if (seq !== routeSeq) return;
      state.outside = false;
      if (!d.setHost(host)) { location.hash = '#/'; return; }
      Object.assign(state, d.boot(), { offerings: null, deities: null }); $('#app').innerHTML = '';
    }
    applyTheme();
  }
  if (state.sb) {
    // Live: /platform is the console, /t/{slug}/… a temple.
    if (!host) { if (current?.destroy) current.destroy(); current = null; state.outside = true; const m = await import('./views/outside.js'); if (seq !== routeSeq) return; return m.render($('#app'), { path, go }); }
    if (host !== state.host || state.outside || !state.temple) {
      let b = null;
      try { b = await sbBoot(host); } catch (e) { if (seq !== routeSeq) return; $('#app').innerHTML = `<main class="plain-card"><h1>Could not open</h1><p class="muted">${esc(e.message)}</p><a class="btn" href="${esc(location.pathname)}">Try again</a></main>`; return; }
      if (seq !== routeSeq) return;
      state.outside = false;
      if (!b) { state.host = host; state.temple = null; $('#app').innerHTML = '<main class="plain-card"><span class="lamp" aria-hidden="true"></span><h1>Temple not found</h1><p class="muted">Please check the address.</p></main>'; return; }
      Object.assign(state, b, { offerings: null, deities: null }); $('#app').innerHTML = '';
    }
    applyTheme();
  }
  const inv = path.match(/^\/invite\/([A-Za-z0-9_-]+)$/);
  if (inv) return renderInvite(inv[1]);
  const pub = (state.demo || state.sb) && path.match(/^\/r\/([A-Za-z0-9_-]+)$/);
  if (pub) return renderDemoReceipt(pub[1]);
  if (state.temple.status !== 'active' && !state.user?.support) return renderPaused();
  if (!state.user) return renderLogin();
  let id = path.split('/')[1] || 'counter';
  if (!VIEWS[id]) id = 'counter';
  const navItem = NAV.find(n => n.id === id);
  if (navItem?.min && !can(navItem.min)) id = 'counter';
  if (path === '/' || path !== '/' + id && !path.startsWith('/' + id + '/')) setUrl('/' + id);
  if (!$('.frame')) renderFrame();
  markNav(id);
  if (current?.destroy) current.destroy();
  // A fresh element per page, so listeners from the last page never pile up.
  const old = $('#view'); const view = old.cloneNode(false); old.replaceWith(view);
  const mod = await VIEWS[id]();
  if (seq !== routeSeq) return;
  current = mod;
  try { await mod.render(view, { go, path, search }); }
  catch (e) { view.innerHTML = `<div class="empty"><p>${esc(e.message || 'Could not load this page.')}</p><a class="btn" href="${esc(location.pathname)}">Try again</a></div>`; }
  if (document.activeElement === document.body || !view.contains(document.activeElement)) { if (id !== 'counter') view.focus({ preventScroll: true }); }
  window.scrollTo({ top: 0 });
}

function logo(cls = '') {
  const s = state.temple.settings;
  return s.logo ? `<img src="${esc(s.logo)}" alt="" width="36" height="36" class="${cls}">` : `<span class="mono-logo ${cls}" aria-hidden="true">${esc(initials(state.temple.name).slice(0, 1))}</span>`;
}

export function renderFrame() {
  if (state.sb) import('./outbox.js').then(m => m.start()).catch(() => {});
  const s = state.temple.settings;
  const items = NAV.filter(n => !n.min || can(n.min));
  $('#app').innerHTML = `${state.user.support ? `<div class="support-bar" role="status"><span><b>Support view</b> · signed in to ${esc(state.temple.name)} as Platform support. Everything you do here is recorded${state.temple.status !== 'active' ? ' · this temple is paused for its staff' : ''}.</span><button class="btn small" type="button" id="endsup">End support</button></div>` : ''}<div class="frame${state.user.support ? ' has-support' : ''}">
    <header class="topbar">
      <a class="brandmark" href="/counter" data-link>${logo()}<span class="t"><strong>${esc(s.short || state.temple.name)}</strong><span lang="ml">${esc(s.name_ml || s.caption || '')}</span></span></a>
      <div class="top-actions">
        ${state.demo ? `<a class="pill brand demo-addr" href="#/" title="Preview: all links">Demo<span class="hide-sm"> · ${esc(state.address)}</span></a>` : ''}
        <button class="who" type="button" id="who" aria-label="Your account: ${esc(state.user.name)}">${esc(initials(state.user.name))}</button>
      </div>
    </header>
    <nav class="nav" aria-label="Main">
      ${items.map(n => `<a href="/${n.id}" data-link data-nav="${n.id}" class="${n.extra ? 'nav-extra' : ''}">${icon(n.icon)}<span>${esc(t(n.label))}</span></a>`).join('')}
      <a href="/more" data-link data-nav="more" class="nav-more-phone">${icon('more')}<span>${esc(t('More'))}</span></a>
    </nav>
    <main id="view" tabindex="-1"></main>
  </div>`;
  $('#who').addEventListener('click', accountSheet);
  $('#endsup')?.addEventListener('click', endSupport);
}
function markNav(id) {
  const extra = NAV.find(n => n.id === id)?.extra || id === 'more';
  document.querySelectorAll('[data-nav]').forEach(a => {
    const on = a.dataset.nav === id || (a.dataset.nav === 'more' && extra);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

async function endSupport() {
  try { await post('/api/logout'); } catch (e) {}
  state.user = null; state.csrf = null; state.offerings = null;
  if (state.demo) { location.hash = '#/platform/t/' + state.host; return; }
  if (state.sb) { location.href = '/platform/t/' + state.host; return; }
  $('#app').innerHTML = '<main class="plain-card"><span class="lamp" aria-hidden="true"></span><h1>Support session ended</h1><p class="muted">You can close this tab.</p></main>';
}
function accountSheet() {
  const u = state.user;
  if (u.support) {
    const d = sheet({ title: 'Platform support', body: '<p class="muted">You opened this temple from the platform console. The session ends by itself after 2 hours.</p>', foot: '<button class="btn danger" type="button" id="so">End support</button>' });
    d.querySelector('#so').addEventListener('click', () => { d.close(); endSupport(); });
    return;
  }
  const role = { custodian: 'Custodian', manager: 'Manager', counter: 'Counter staff' }[u.role];
  const d = sheet({
    title: u.name,
    body: `<div class="stack"><p class="muted">${esc(role)} · ${esc(u.phone)}</p>
      ${state.sb ? `<form class="stack" id="ctf"><p><strong>My phone number and email</strong></p>
        <p class="muted small">You sign in with this phone number, or with the email. The email also gets your “Forgot password” links.</p>
        <label>Mobile number<input name="phone" type="tel" inputmode="numeric" maxlength="14" required value="${esc(u.phone)}"></label>
        <label>Email <span class="hint">optional</span><input name="email" type="email" autocapitalize="off" spellcheck="false" value="${esc(u.email || '')}" placeholder="name@example.com"></label>
        <label>Current password<input type="password" name="current" autocomplete="current-password" required></label>
        <button class="btn">Save phone and email</button></form>` : ''}
      <form class="stack" id="pwf"><p><strong>Change password</strong></p>
        <label>Current password<input type="password" name="current" autocomplete="current-password" required></label>
        <label>New password <span class="hint">8 or more characters</span><input type="password" name="password" autocomplete="new-password" minlength="8" required></label>
        <button class="btn">Change password</button></form></div>`,
    foot: `<button class="btn danger" type="button" id="so">${esc(t('Sign out'))}</button>`,
  });
  d.querySelector('#pwf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const b = f.querySelector('button');
    busy(b, true);
    try { await post('/api/me/password', { current: f.current.value, password: f.password.value }); toast('Password changed.'); d.close(); }
    catch (err) { toast(err.message, true); } finally { busy(b, false); }
  });
  d.querySelector('#ctf')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const b = f.querySelector('button');
    busy(b, true);
    try { const r = await post('/api/me/contact', { current: f.current.value, phone: f.phone.value, email: f.email.value }); state.user = r.user; toast('Saved. Use the new number from your next sign-in.'); d.close(); }
    catch (err) { toast(err.message, true); } finally { busy(b, false); }
  });
  d.querySelector('#so').addEventListener('click', async () => {
    const waiting = state.sb ? (await import('./outbox.js')).list().length : 0;
    if (waiting && !confirm(`${waiting} receipt${waiting > 1 ? 's are' : ' is'} saved on this device and not sent yet (no internet). They stay here and are sent when you sign in again on this device. Sign out anyway?`)) return;
    try { await post('/api/logout'); } catch (e) {}
    state.user = null; state.csrf = null; state.offerings = null; d.close(); go('/', true);
  });
}

function forgotSheet(who = '') {
  const d = sheet({ title: t('Forgot password?'), body: `<form class="stack" id="fpf">
      <p class="muted">If an email is saved for your login, we will email you a link to set a new password (valid 2 hours).</p>
      <label>${esc(t('Phone number or email'))}<input name="who" type="text" inputmode="email" autocapitalize="off" spellcheck="false" required value="${esc(who)}"></label>
      <div class="note small"><strong>No email saved?</strong> Staff: ask your temple custodian for a new password link (Team → your name). Custodian: ask the platform owner for a new link.</div>
      <p class="note ok hidden" id="fpok" role="status"></p></form>`,
    foot: '<button class="btn primary block" type="button" id="fps">Send the link</button>' });
  const f = d.querySelector('#fpf'), b = d.querySelector('#fps');
  const send = async () => {
    if (!f.reportValidity()) return; busy(b, true);
    try {
      if (state.demo) throw new Error('In the demo no email is sent.');
      const r = await post('/api/forgot', { who: f.who.value });
      const ok = d.querySelector('#fpok'); ok.classList.remove('hidden');
      ok.textContent = r.mail_ready ? 'If an email is saved for this login, the link is on its way. Please check the inbox and the spam folder.' : 'Email is not switched on for this app yet. Please ask your custodian or the platform owner for a new link.';
      b.remove();
    } catch (e) { toast(e.message, true); busy(b, false); }
  };
  b.addEventListener('click', send); f.addEventListener('submit', (e) => { e.preventDefault(); send(); });
}

function loginHero() {
  const s = state.temple.settings;
  return `<div class="login-hero">${s.hero ? `<img class="bg" src="${esc(s.hero)}" alt="">` : ''}${ROOF}
    <div>${s.logo ? `<img class="login-logo" src="${esc(s.logo)}" alt="">` : '<span class="lamp" aria-hidden="true"></span>'}
      ${s.name_ml ? `<p class="ml" lang="ml">${esc(s.name_ml)}</p>` : ''}
      <h1>${esc(state.temple.name)}</h1>
      ${s.caption || s.caption_ml ? `<p class="cap">${esc(s.caption_ml || s.caption)}</p>` : ''}</div></div>`;
}

function demoBar() {
  return state.demo ? `<div class="demo-bar"><span>Preview · you are on <b class="mono">${esc(state.address)}</b></span><a href="#/">All links</a></div>` : '';
}
function renderLogin() {
  document.querySelector('.frame') && ($('#app').innerHTML = '');
  $('#app').innerHTML = `${demoBar()}<div class="login">${loginHero()}
    <form class="login-form" id="lf" novalidate>
      <h2>${esc(t('Sign in'))}</h2>
      <p class="muted small">Staff of this temple only. Your custodian adds you to the team.</p>
      <label>${esc(t(state.sb ? 'Phone number or email' : 'Phone number'))}<input name="phone" ${state.sb ? 'type="text" inputmode="email" autocapitalize="off" spellcheck="false" maxlength="254"' : 'type="tel" inputmode="numeric" maxlength="14"'} autocomplete="username" required placeholder="98xxxxxxxx"></label>
      <label>${esc(t('Password'))}<span class="pw-wrap"><input name="password" type="password" autocomplete="current-password" required><button class="icon-btn" type="button" id="pwt" aria-label="Show password">${icon('eye')}</button></span></label>
      <p class="note bad hidden" id="lerr" role="alert"></p>
      <button class="btn primary big block">${esc(t('Sign in'))}</button>
      <button class="btn ghost block" type="button" id="fpw">${esc(t('Forgot password?'))}</button>
      ${state.demo ? `<p class="note small"><strong>Demo logins for this temple</strong> (password <b>temple123</b>): ${state.demo_logins.map(l => `<b>${esc(l.phone)}</b> ${esc({ custodian: 'custodian', manager: 'manager', counter: 'counter staff' }[l.role])}`).join(' · ') || 'none yet: open the invite link from the platform console'}. Staff of other temples cannot sign in here.</p>` : ''}
      <p class="login-foot">${esc(state.temple.settings.phone ? 'Temple office: ' + state.temple.settings.phone : '')}</p>
    </form></div>`;
  const f = $('#lf');
  $('#pwt').addEventListener('click', () => { const i = f.password; i.type = i.type === 'password' ? 'text' : 'password'; });
  $('#fpw').addEventListener('click', () => forgotSheet(f.phone.value));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#lerr'); err.classList.add('hidden');
    if (!f.phone.value.trim() || !f.password.value) { err.textContent = 'Please enter your phone number and password.'; err.classList.remove('hidden'); return; }
    const b = f.querySelector('button.primary'); busy(b, true);
    try {
      const r = await post('/api/login', { phone: f.phone.value, password: f.password.value });
      state.user = r.user; state.csrf = r.csrf;
      go('/counter', true);
    } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); busy(b, false); f.password.select(); }
  });
  if (!matchMedia('(hover: none)').matches) f.phone.focus();
}

async function renderInvite(token) {
  $('#app').innerHTML = `${demoBar()}<div class="login">${loginHero()}<div class="login-form" id="iv"><p class="muted">Checking your link…</p></div></div>`;
  const box = $('#iv');
  let info;
  try { info = await api('GET', '/api/invite/' + token); }
  catch (e) { if (!box.isConnected) return; box.innerHTML = `<h2>Link not valid</h2><p class="note bad">${esc(e.message)}</p><a class="btn" href="/" data-link>Go to sign in</a>`; return; }
  if (!box.isConnected) return; // a newer page replaced this one while the link was checked
  box.outerHTML = `<form class="login-form" id="ivf"><h2>Namaskaram, ${esc(info.name)}</h2>
    <p class="muted">Set a password for your temple login. You will sign in with <b>${esc(info.phone)}</b> and this password.</p>
    <label>New password <span class="hint">8 or more characters</span><input name="password" type="password" minlength="8" autocomplete="new-password" required></label>
    <label>Type it again<input name="again" type="password" autocomplete="new-password" required></label>
    <p class="note bad hidden" id="ierr" role="alert"></p>
    <button class="btn primary big block">Set password and open</button></form>`;
  const f = $('#ivf');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const err = $('#ierr');
    if (f.password.value !== f.again.value) { err.textContent = 'The two passwords are not the same.'; err.classList.remove('hidden'); return; }
    const b = f.querySelector('button'); busy(b, true);
    try { const r = await post('/api/invite', { token, password: f.password.value }); state.user = r.user; state.csrf = r.csrf; go('/counter', true); }
    catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); busy(b, false); }
  });
}
// A wrong name or star is not edited on the receipt: the devotee asks the temple office, who correct it.
function fixBox(r, s) {
  const ph = String(s.phone || ''), d = ph.replace(/\D/g, ''), mob = d.length === 10 && /^[6-9]/.test(d) ? '91' + d : d.length === 12 && d.startsWith('91') ? d : '';
  const msg = `Correction for receipt ${r.code} (puja ${r.puja_date}): `;
  return `<div class="rp-fix"><p class="small"><b>Need a correction?</b> Contact the temple office with the receipt number.</p>
    ${ph ? `<div class="row">${mob ? `<a class="btn small" href="https://wa.me/${mob}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">WhatsApp the office</a>` : ''}<a class="btn small" href="tel:${esc(ph.replace(/[^\d+]/g, ''))}">Call ${esc(ph)}</a></div>` : '<p class="muted small">Please tell the counter staff at the temple.</p>'}</div>`;
}
// Demo only: what the devotee sees when they open the WhatsApp link.
async function renderDemoReceipt(token) {
  let d;
  try { d = await api('POST', `/api/r/${token}/view`); } catch (e) { $('#app').innerHTML = `<main class="plain-card"><span class="lamp" aria-hidden="true"></span><h1>This link is not valid</h1>${state.sb ? `<p class="muted">The receipt may be older than 3 months. Please contact the temple office${state.temple?.settings?.phone ? ': ' + esc(state.temple.settings.phone) : ''}.</p>` : ''}</main>`; return; }
  const r = d.receipt, s = state.temple.settings;
  $('#app').innerHTML = `<main class="rp">${state.demo ? '<p class="note small">Demo: this is the page the devotee sees on the temple\'s own address. <a href="/receipts" data-link>Back to the app</a></p>' : ''}
    <header class="rp-head">${s.logo ? `<img class="rp-logo" src="${esc(s.logo)}" alt="">` : '<span class="lamp" aria-hidden="true"></span>'}${s.name_ml ? `<p class="rp-ml" lang="ml">${esc(s.name_ml)}</p>` : ''}<h1>${esc(state.temple.name)}</h1><p class="muted">${esc(s.place)}</p></header>
    <section class="rp-card"><div class="rp-top"><div><p class="eyebrow">Receipt</p><p class="rp-code">${esc(r.code)}</p></div><div class="rp-pills">${r.status === 'cancelled' ? '<span class="pill bad">Cancelled</span>' : `<span class="pill ${r.pay_status === 'paid' ? 'ok' : 'warn'}">${r.pay_status === 'paid' ? 'Paid' : 'Not paid yet'}</span>`}${r.verified_at ? '<span class="pill ok">Confirmed</span>' : ''}</div></div>
      <dl class="rp-meta"><div><dt>Puja date</dt><dd>${esc(niceDate(r.puja_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</dd></div><div><dt>Booked</dt><dd>${esc(niceDate(r.created_at))}</dd></div></dl>
      <ol class="rp-people">${r.people.map(p => `<li><p class="rp-name">${esc(p.name)}${p.star ? ` <span class="rp-star" lang="ml">${esc(STARS[p.star][0])} · ${esc(STARS[p.star][1])}</span>` : ''}</p><ul>${p.items.map(i => `<li><span>${esc(i.name_ml ? i.name_ml + ' · ' + i.name : i.name)}${i.qty > 1 ? ' × ' + i.qty : ''}</span><span>${esc(money(i.amount))}</span></li>`).join('')}</ul></li>`).join('')}</ol>
      ${r.adjust ? `<p class="rp-adj"><span>Adjustment${r.adjust_note ? ' (' + esc(r.adjust_note) + ')' : ''}</span><span>${r.adjust > 0 ? '+' : '−'} ${esc(money(Math.abs(r.adjust)))}</span></p>` : ''}
      <p class="rp-total"><span>Total</span><strong>${esc(money(r.total))}</strong></p>
      <div class="rp-actions">${r.pay_status === 'paid' || r.status === 'cancelled' ? '' : r.verified_at ? '<p class="rp-done">✓ You confirmed these details.</p>' : '<p class="muted small">Please check the names, stars and offerings before you pay.</p><button class="btn primary block" id="dv" type="button">Details are correct</button>'}
      ${r.pay_status !== 'paid' && s.payments.upi_vpa ? `<div class="rp-pay"><h2>Pay ${esc(money(r.total))}</h2><p class="muted small">${state.sb ? `Pay by UPI to <b>${esc(s.payments.upi_vpa)}</b>${s.payments.upi_name ? ' (' + esc(s.payments.upi_name) + ')' : ''}, or at the temple counter.` : 'On the live site this shows the UPI QR and the Razorpay button.'}</p></div>` : ''}${fixBox(r, s)}</div></section></main>`;
  $('#dv')?.addEventListener('click', async () => { await api('POST', `/api/r/${token}/verify`); renderDemoReceipt(token); });
}

function renderPaused() {
  $('#app').innerHTML = `${demoBar()}<main class="plain-card"><span class="lamp" aria-hidden="true"></span><h1>This temple account is paused</h1><p class="muted">Staff cannot sign in or book until it is switched on again. Please contact support.</p></main>`;
}

export async function loadOfferings(force = false) {
  if (!state.offerings || force) {
    const [o, d] = await Promise.all([api('GET', '/api/offerings'), api('GET', '/api/deities')]);
    state.offerings = o.offerings; state.deities = d.deities;
  }
  return state.offerings;
}


