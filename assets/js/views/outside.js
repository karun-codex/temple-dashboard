// Preview only: the page that lists every level and link, and a working copy of the platform console.
// On the live product the platform console is app/platform.php at the platform address (for example templecounter.in/platform).
import { state, api, post } from '../api.js';
import { $, esc, money, toast, busy, niceDate, niceTime, sheet } from '../ui.js';
import { shareSheet } from '../print.js';

const B = 'templecounter.in'; // example product domain, demo text only
let demo = null; // the preview store, loaded only for the links map
// Live (Supabase) console uses real addresses; the preview uses #/ addresses.
const L = (p) => state.sb ? p : '#' + p;
const DL = () => state.sb ? ' data-link' : '';
let goTo = null;
const nav = (p) => { if (state.sb) goTo(p); else location.hash = '#' + p; };
const ROLE = { custodian: 'Custodian', manager: 'Manager', counter: 'Counter staff' };

function neutral(title) {
  const r = document.documentElement.style;
  r.setProperty('--brand', '#5b2a1c'); r.setProperty('--accent', '#b8892b'); r.setProperty('--brand-ink', '#fff');
  document.title = title; document.documentElement.lang = 'en';
}
function head(sub, right = '') {
  return `<header class="pf-head"><a class="pf-logo" href="${state.sb ? '/platform' : '#/'}"${DL()}><span class="lamp sm" aria-hidden="true"></span><span><strong>Temple Counter</strong><small>${esc(sub)}</small></span></a><div class="row">${right}</div></header>`;
}

export async function render(app, { path, go }) {
  if (go) goTo = go;
  window.scrollTo({ top: 0 });
  if (state.sb && !path.startsWith('/platform')) return goTo('/platform', true);
  if (path.startsWith('/platform')) return platform(app, path);
  return map(app);
}

/* ---------- 1. The links map ---------- */
async function map(app) {
  demo = await import('../demo.js');
  neutral('Temple Counter · all links');
  const ts = demo.temples();
  app.innerHTML = `${head('Preview · all links', '<button class="btn small" type="button" id="rst">Reset demo</button>')}
  <main class="pf map">
    <section class="map-intro">
      <p class="eyebrow">How the product is arranged</p>
      <h1>Three levels, each with its own address</h1>
      <p class="muted">You (the builder) control every temple from the <b>platform console</b>. Each temple has its <b>own address and its own team</b>. Inside a temple, the <b>role</b> decides what a person can see. Devotees only ever see the receipt page, on the temple’s address.</p>
      <p class="muted small" lang="ml">പ്ലാറ്റ്ഫോം കൺസോൾ നിങ്ങൾക്ക് മാത്രം. ഓരോ ക്ഷേത്രത്തിനും സ്വന്തം വിലാസവും സ്വന്തം സ്റ്റാഫും. ഒരു ക്ഷേത്രത്തിന്റെ login മറ്റൊന്നിൽ പ്രവർത്തിക്കില്ല.</p>
    </section>

    <ol class="levels">
      <li class="lv">
        <div class="lv-n">1</div>
        <div class="lv-b">
          <p class="eyebrow">Platform admin · only you</p>
          <h2>Platform console</h2>
          <p class="addr"><span class="mono">${esc(B)}/platform</span> <span class="hint">example address</span></p>
          <p class="muted">Add a temple, give it a sub-address and its own domain, send the custodian’s invite link, pause or switch on a temple, see each temple’s activity, and <b>open any temple’s dashboard as support</b> when they report a problem (every visit is recorded and shown to the custodian).</p>
          <p class="cred">Demo login: <b>admin@example.com</b> · <b>platform123</b></p>
          <a class="btn primary" href="#/platform">Open the platform console</a>
        </div>
      </li>

      <li class="lv">
        <div class="lv-n">2</div>
        <div class="lv-b">
          <p class="eyebrow">Temples · one address each</p>
          <h2>Temple apps</h2>
          <p class="muted">Every temple always gets <span class="mono">name.${esc(B)}</span>, and can also have its own domain. Logins, offerings, receipts and money are kept apart per temple.</p>
          <div class="t-cards">${ts.map(t => `
            <article class="t-card" style="--tb:${esc(t.theme?.primary || '#8c1c13')}">
              <div class="t-top"><span class="t-dot" aria-hidden="true"></span><div><h3>${esc(t.name)}</h3>${t.name_ml ? `<p lang="ml" class="muted small">${esc(t.name_ml)}</p>` : ''}</div>
                <span class="pill ${t.status === 'active' ? 'ok' : 'warn'}">${t.status === 'active' ? 'Active' : 'Paused'}</span></div>
              <ul class="plain-list addr-list"><li><span class="mono">${esc(t.address)}</span></li>${t.domains.map(d => `<li><span class="mono">${esc(d)}</span> <span class="hint">own domain</span></li>`).join('')}</ul>
              <table class="mini"><tbody>${t.staff.map(s => `<tr><td>${esc(ROLE[s.role])}</td><td class="mono">${esc(s.phone)}</td><td>${s.ready ? '' : '<span class="hint">invite not used</span>'}</td></tr>`).join('') || '<tr><td class="muted">No staff yet</td></tr>'}</tbody></table>
              <a class="btn block" href="#/t/${esc(t.slug)}/">Open ${esc(t.address)}</a>
            </article>`).join('')}
          </div>
          <p class="note small">Try it: sign in to Mahadeva with <b>9000000001</b>, then open the Bhagavathi temple and use the same number. It is refused, because that person is not on Bhagavathi’s team.</p>
        </div>
      </li>

      <li class="lv">
        <div class="lv-n">3</div>
        <div class="lv-b">
          <p class="eyebrow">Inside a temple · same address, different menus</p>
          <h2>Roles</h2>
          <div class="table-wrap"><table class="table roles">
            <thead><tr><th>Role</th><th>Who adds them</th><th>Can do</th></tr></thead>
            <tbody>
              <tr><td><b>Custodian</b><br><span class="hint">the temple that bought it</span></td><td data-l="Added by">You, from the platform console</td><td data-l="Can do">Everything below, plus the team (add staff, roles, switch off a login) and payment accounts (UPI, Razorpay)</td></tr>
              <tr><td><b>Manager</b></td><td data-l="Added by">Custodian</td><td data-l="Can do">Offerings and prices, expenses, monthly accounts, look and slip settings, cancel receipts</td></tr>
              <tr><td><b>Counter staff</b></td><td data-l="Added by">Custodian</td><td data-l="Can do">Counter, today’s list, receipts, reprint, WhatsApp; sees only their own cash total</td></tr>
            </tbody></table></div>
        </div>
      </li>

      <li class="lv">
        <div class="lv-n">4</div>
        <div class="lv-b">
          <p class="eyebrow">Devotees · no login</p>
          <h2>Receipt and payment page</h2>
          <p class="addr"><span class="mono">mahadevatemple.com/r/…</span> <span class="hint">always on the temple’s own address</span></p>
          <p class="muted">Sent on WhatsApp from the counter. The devotee checks the names and stars, taps “Details are correct”, and can pay by UPI or Razorpay if not paid yet.</p>
        </div>
      </li>
    </ol>

    <section class="card stack">
      <h2>Sample data</h2>
      <p>The bookings, offerings and names you see in <b>Sree Mahadeva Temple</b> are demo data, made only for this preview. <b>A new temple starts empty</b>: only its name, the default colours and its custodian. No offerings, no receipts, no expenses.</p>
      <p class="muted">See it yourself: open the platform console, add a temple, open the invite link, and the new temple’s counter will be empty and ask you to add offerings.</p>
    </section>
  </main>`;
  $('#rst').addEventListener('click', () => { demo.resetDemo(); state.host = null; toast('Demo reset.'); map(app); });
}

/* ---------- 2. Platform console ---------- */
async function platform(app, path) {
  neutral('Platform console · Temple Counter');
  const { admin } = await api('GET', '/api/platform/me');
  if (!admin) return pLogin(app);
  const right = `<span class="muted small hide-sm">${esc(admin.email)}</span><button class="btn small" type="button" id="pout">Sign out</button>`;
  const m = path.match(/^\/platform\/t\/([a-z0-9-]+)$/);
  app.innerHTML = `${head('Platform console', right)}<main class="pf" id="pf"></main>`;
  $('#pout').addEventListener('click', async () => { await post('/api/platform/logout'); nav('/platform'); });
  const box = $('#pf');
  try { if (m) await pTemple(box, m[1]); else await pHome(box); }
  catch (e) { box.innerHTML = `<p class="note bad">${esc(e.message)}</p><a class="btn" href="${L('/platform')}"${DL()}>Back</a>`; }
}

function pLogin(app) {
  app.innerHTML = `${head('Platform console')}<main class="pf narrow">
    <form class="card stack" id="pl"><p class="eyebrow">Only for the platform owner</p><h1>Sign in</h1>
      <label>Email<input name="email" type="email" autocomplete="username" required></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
      <p class="note bad hidden" id="perr" role="alert"></p>
      <button class="btn primary big block">Sign in</button>
      ${state.sb ? '<p class="muted small">Temple staff cannot sign in here, and you do not use a temple login to come here.</p>' : `<p class="note small"><strong>Demo:</strong> admin@example.com · platform123</p>
      <p class="muted small">On the live product this is at <span class="mono">${esc(B)}/platform</span>. Temple staff cannot sign in here, and you do not use a temple login to come here.</p>`}
    </form></main>`;
  const f = $('#pl');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const b = f.querySelector('button'); busy(b, true);
    try { await post('/api/platform/login', { email: f.email.value, password: f.password.value }); if (state.sb) goTo('/platform', true); else { location.hash = '#/platform'; render(app, { path: '/platform' }); } }
    catch (ex) { const er = $('#perr'); er.textContent = ex.message; er.classList.remove('hidden'); busy(b, false); }
  });
}

const ago = (dt) => dt ? `${niceDate(dt.slice(0, 10))} ${niceTime(dt)}` : 'Not used yet';

let lastInvite = null; // shown once on the new temple's page
async function pHome(box) {
  lastInvite = null;
  const { temples } = await api('GET', '/api/platform/temples');
  const act = temples.filter(t => t.status === 'active').length;
  const tn = temples.reduce((s, t) => s + t.today_n, 0), ta = temples.reduce((s, t) => s + t.today_amt, 0);
  box.innerHTML = `
    <div class="pf-title"><div><p class="eyebrow">Platform console</p><h1>Temples</h1></div><button class="btn primary" type="button" id="addt">+ Add a temple</button></div>
    <div class="kpis">
      <div class="kpi"><span>Temples</span><strong>${temples.length}</strong></div>
      <div class="kpi"><span>Active</span><strong>${act}</strong></div>
      <div class="kpi"><span>Receipts today</span><strong>${tn}</strong></div>
      <div class="kpi"><span>Booked today</span><strong>${esc(money(ta))}</strong></div>
    </div>
    <ul class="pt-list">${temples.map(t => `
      <li><a class="pt" href="${L('/platform/t/' + t.slug)}"${DL()} style="--tb:${esc(t.theme?.primary || '#8c1c13')}">
        <span class="t-dot" aria-hidden="true"></span>
        <span class="pt-main"><strong>${esc(t.name)}</strong><span class="mono small">${esc(t.domains[0] || (state.sb ? location.host + t.address : t.address))}</span></span>
        <span class="pt-stats"><span><b>${t.today_n}</b> today</span><span><b>${t.staff}</b> staff</span><span><b>${t.offerings}</b> offerings</span></span>
        <span class="pt-end"><span class="pill ${t.status === 'active' ? 'ok' : 'warn'}">${t.status === 'active' ? 'Active' : 'Paused'}</span><span class="hint">${esc(ago(t.last_active))}</span></span>
      </a></li>`).join('')}</ul>
    <p class="muted small">What you control here: which temples exist, their addresses, who the custodian is, and whether a temple can work. Offerings, staff and money are managed by each temple inside its own app.</p>`;
  $('#addt').addEventListener('click', addTemple);
}

function addTemple() {
  const d = sheet({ title: 'Add a temple', body: `<form class="stack" id="at">
      <label>Temple name<input name="name" required placeholder="Sree Krishna Temple"></label>
      <label>Sub-address <span class="hint">small letters, numbers, dashes</span><span class="row nowrap"><input name="slug" required placeholder="krishna" autocapitalize="off" spellcheck="false">${state.sb ? '' : `<span class="muted">.${esc(B)}</span>`}</span></label>
      <label>Custodian’s name<input name="custodian" required></label>
      <label>Custodian’s mobile<input name="phone" type="tel" inputmode="numeric" required maxlength="14" placeholder="98xxxxxxxx"></label>
      ${state.sb ? '<label>Custodian’s email <span class="hint">optional · the invite is also emailed, and “Forgot password” works</span><input name="email" type="email" autocapitalize="off" spellcheck="false"></label>' : ''}
      <p class="muted small">The temple starts empty. The custodian gets a one-time link to set a password, then adds offerings and staff.</p>
      <button class="btn primary big block">Create temple and invite link</button></form>` });
  const f = d.querySelector('#at');
  f.name.addEventListener('input', () => { if (!f.slug.dataset.touched) f.slug.value = f.name.value.toLowerCase().replace(/\b(sree|sri|shri|temple|kshethram|devaswom)\b/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); });
  f.slug.addEventListener('input', () => { f.slug.dataset.touched = 1; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const b = f.querySelector('button'); busy(b, true);
    try {
      const r = await post('/api/platform/temples', { name: f.name.value, slug: f.slug.value, custodian: f.custodian.value, phone: f.phone.value, email: f.email?.value || '' });
      lastInvite = r; d.close(); nav(`/platform/t/${r.temple.slug}`);
    } catch (ex) { toast(ex.message, true); busy(b, false); }
  });
}

function inviteBox(t, r) {
  const msg = `Namaskaram ${r.custodian.name}, your temple counter for ${t.name} is ready. Open this link to set your password (valid 72 hours, one use): ${r.invite_url}`;
  return `<div class="note ok stack invite-box" data-msg="${esc(msg)}" data-ph="${esc(r.custodian.phone)}">
    <p><strong>Invite link for ${esc(r.custodian.name)}</strong> · valid 72 hours, one use</p>
    <p class="mono break small">${esc(r.invite_url)}</p>${r.emailed ? `<p class="small">Also emailed to <b>${esc(r.email)}</b>.</p>` : ''}
    <div class="row"><button class="btn" type="button" data-wa>Send on WhatsApp</button><button class="btn" type="button" data-cp>Copy link</button>${state.sb ? '' : `<a class="btn" href="${esc(r.invite_url.slice(r.invite_url.indexOf('#')))}">Open the link (demo)</a>`}</div></div>`;
}

async function pTemple(box, slug) {
  const { temple: t } = await api('GET', '/api/platform/temples/' + slug);
  const pending = lastInvite;
  const draw = (t, inv) => {
    box.innerHTML = `<p><a href="${L('/platform')}"${DL()}>← All temples</a></p>
    ${inv ? inviteBox(t, inv) : ''}
    <div class="pf-title"><div><p class="eyebrow">Temple</p><h1>${esc(t.name)}</h1><p class="muted small">Added ${esc(niceDate(t.created_at.slice(0, 10)))} · ${t.total_n} receipts · last active ${esc(ago(t.last_active))}</p></div>
      <a class="btn" href="${state.sb ? '/t/' + esc(t.slug) + '/' : '#/t/' + esc(t.slug) + '/'}">Open temple app ↗</a></div>
    <div class="kpis"><div class="kpi"><span>Receipts today</span><strong>${t.today_n}</strong></div><div class="kpi"><span>Booked today</span><strong>${esc(money(t.today_amt))}</strong></div><div class="kpi"><span>Staff</span><strong>${t.staff}</strong></div><div class="kpi"><span>Offerings</span><strong>${t.offerings}</strong></div></div>
    <section class="card stack support-card"><h2>Support access</h2>
      <p class="muted">Opens this temple’s app exactly as its custodian sees it, to check a problem they report. You are signed in as “Platform support” for 2 hours. Receipts you make show that name, and the custodian sees every visit in Team.</p>
      <button class="btn primary" type="button" id="sup">Open their dashboard</button>
      ${t.support_visits.length ? `<p class="muted small">Recent visits: ${t.support_visits.map(v => esc(niceDate(v.slice(0, 10)) + ' ' + v.slice(11, 16))).join(', ')}</p>` : ''}</section>
    <form class="card stack" id="ts"><h2>Temple</h2>
      <label>Name<input name="name" value="${esc(t.name)}" required></label>
      <fieldset class="pf-status"><legend>Status</legend>
        <label><input type="radio" name="status" value="active" ${t.status === 'active' ? 'checked' : ''}> Active</label>
        <label><input type="radio" name="status" value="paused" ${t.status !== 'active' ? 'checked' : ''}> Paused <span class="hint">staff cannot sign in or book; data is kept</span></label></fieldset>
      <button class="btn primary">Save</button></form>
    <section class="card stack"><h2>Addresses</h2>
      <p>Always works: <span class="mono">${esc(state.sb ? location.host + t.address : t.address)}</span></p>
      <ul class="plain-list">${t.domains.map(d => `<li><span class="mono">${esc(d)}</span> <span class="hint">own domain</span> <button class="btn small" type="button" data-rm="${esc(d)}">Remove</button></li>`).join('')}</ul>
      <form class="row" id="dm"><input name="host" placeholder="templea1.com" aria-label="Temple's own domain" required><button class="btn">Add domain</button></form>
      <p class="muted small">After adding, the temple’s domain must point to the hosting (DNS). Receipt and payment links then use this domain.</p></section>
    <section class="card stack"><h2>Custodians</h2>
      <ul class="plain-list">${t.custodians.map(u => `<li><b>${esc(u.name)}</b> <span class="mono">${esc(u.phone)}</span>${u.email ? ` <span class="small">${esc(u.email)}</span>` : ''} ${u.ready ? '<span class="pill ok">Active</span>' : '<span class="pill warn">Invite not used</span>'} <button class="btn small" type="button" data-inv="${u.id}">${u.ready ? 'Password reset link' : 'New invite link'}</button>${state.sb ? ` <button class="btn small" type="button" data-ced="${u.id}">Edit</button> <button class="btn small danger" type="button" data-crm="${u.id}">Remove</button>` : ''}</li>`).join('') || '<li class="muted">No custodian. Add one below.</li>'}</ul>
      <form class="row" id="ca"><input name="name" placeholder="Name" aria-label="New custodian name" required><input name="phone" type="tel" inputmode="numeric" placeholder="Mobile" aria-label="New custodian mobile" required>${state.sb ? '<input name="email" type="email" placeholder="Email (optional)" aria-label="New custodian email">' : ''}<button class="btn">Add custodian</button></form>
      <p class="muted small">Custodians add managers and counter staff themselves, inside the temple app (Team). A new invite link also works when a custodian forgets their password.</p></section>
    ${state.sb ? `<section class="card stack danger-zone"><h2>Delete this temple</h2>
      <p class="muted">Removes the temple, all its offerings, receipts, expenses and logins for good. This cannot be undone. Use it for test temples, or when a temple leaves.</p>
      <form class="row" id="del"><input name="confirm" placeholder="Type ${esc(t.slug)} to confirm" aria-label="Type the sub-address to confirm" autocapitalize="off" spellcheck="false" required><button class="btn danger">Delete temple</button></form></section>` : ''}`;
    const call = async (bodyIn, btn) => { busy(btn, true); try { const r = await post('/api/platform/temples/' + t.slug, bodyIn); lastInvite = r.invite_url ? r : null; draw(r.temple, r.invite_url ? r : null); if (!r.invite_url) toast('Saved.'); } catch (e) { toast(e.message, true); busy(btn, false); } };
    box.querySelector('#ts').addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; call({ act: 'save', name: f.name.value, status: f.status.value }, f.querySelector('button')); });
    box.querySelector('#dm').addEventListener('submit', (e) => { e.preventDefault(); call({ act: 'domain_add', host: e.target.host.value }, e.target.querySelector('button')); });
    box.querySelector('#ca').addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; call({ act: 'custodian_add', name: f.name.value, phone: f.phone.value, email: f.email?.value || '' }, f.querySelector('button')); });
    box.querySelectorAll('[data-crm]').forEach(b => b.addEventListener('click', () => {
      const u = t.custodians.find(x => String(x.id) === b.dataset.crm);
      if (confirm(`Remove ${u.name} (${u.phone}) as custodian of ${t.name}? Their login stops at once. Their name stays on old receipts.`)) call({ act: 'custodian_remove', uid: u.id }, b);
    }));
    box.querySelectorAll('[data-ced]').forEach(b => b.addEventListener('click', () => {
      const u = t.custodians.find(x => String(x.id) === b.dataset.ced);
      const d = sheet({ title: 'Edit custodian', body: `<form class="stack" id="cef"><label>Name<input name="name" required value="${esc(u.name)}"></label>
        <label>Mobile number <span class="hint">their login</span><input name="phone" type="tel" inputmode="numeric" maxlength="14" required value="${esc(u.phone)}"></label>
        <label>Email <span class="hint">optional</span><input name="email" type="email" autocapitalize="off" spellcheck="false" value="${esc(u.email || '')}"></label>
        <p class="muted small">A new number is their new login. The password stays the same.</p></form>`, foot: '<button class="btn primary block" type="button" id="ces">Save</button>' });
      d.querySelector('#ces').addEventListener('click', async (e) => { const f = d.querySelector('#cef'); if (!f.reportValidity()) return; d.close(); await call({ act: 'custodian_edit', uid: u.id, name: f.name.value, phone: f.phone.value, email: f.email.value }, b); });
    }));
    box.querySelector('#del')?.addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target, btn = f.querySelector('button');
      if (f.confirm.value.trim().toLowerCase() !== t.slug) { toast(`Type ${t.slug} to confirm.`, true); return; }
      if (!confirm(`Delete ${t.name} and everything in it, for good?`)) return;
      busy(btn, true);
      try { await post('/api/platform/temples/' + t.slug, { act: 'temple_delete', confirm: f.confirm.value }); toast('Temple deleted.'); nav('/platform'); }
      catch (ex) { toast(ex.message, true); busy(btn, false); }
    });
    box.querySelector('#sup').addEventListener('click', async (e) => { busy(e.target, true); try { const r = await post('/api/platform/temples/' + t.slug, { act: 'support' }); if (state.sb) location.href = r.open; else location.hash = r.open; } catch (ex) { toast(ex.message, true); busy(e.target, false); } });
    box.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => call({ act: 'domain_remove', host: b.dataset.rm }, b)));
    box.querySelectorAll('[data-inv]').forEach(b => b.addEventListener('click', () => call({ act: 'invite', uid: b.dataset.inv }, b)));
    const ib = box.querySelector('.invite-box');
    if (ib) {
      ib.querySelector('[data-wa]').addEventListener('click', () => shareSheet(ib.dataset.msg, ib.dataset.ph));
      ib.querySelector('[data-cp]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(ib.querySelector('.mono').textContent); toast('Link copied.'); } catch (e) { toast('Copy is blocked here. Select the link instead.', true); } });
    }
  };
  draw(t, pending && pending.temple.slug === slug ? pending : null);
}
