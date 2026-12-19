// Team: only the custodian adds people. Each person gets a WhatsApp invite link to set a password.
import { state, get, post, put } from '../api.js';
import { $, esc, icon, sheet, toast, busy, niceDate, initials } from '../ui.js';
import { t } from '../i18n.js';
import { openWhatsApp } from '../print.js';

const ROLE = { custodian: ['Custodian', 'Everything, including team and payments'], manager: ['Manager', 'Offerings, expenses, reports, cancel receipts, temple look'], counter: ['Counter staff', 'Counter, receipts, own collection'] };
let root, team = [];

export async function render(el) {
  root = el;
  el.innerHTML = `<div class="page-head"><div><h1>${esc(t('Team'))}</h1><p>People who can sign in at this temple's address. Nobody else can.</p></div>
    <button class="btn primary" type="button" id="add">${icon('plus')} ${esc(t('Add person'))}</button></div>
    <div id="list"></div>
    <section class="section"><h2>${esc(t('Who does what'))}</h2><div class="list">${Object.values(ROLE).map(([a, b]) => `<div class="li"><span class="t1">${a}</span><span class="t2" style="white-space:normal">${b}</span></div>`).join('')}</div></section>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'add') add();
    if (b.dataset.u) edit(team.find(u => String(u.id) === b.dataset.u));
  });
  const r = await get('/api/team'); team = r.team;
  draw();
  if (r.support_visits?.length) $('#list', root).insertAdjacentHTML('afterend', `<p class="note small" style="margin-top:12px"><strong>Platform support</strong> opened this app to help: ${r.support_visits.map(v => esc(niceDate(v.at.slice(0, 10)) + ' ' + v.at.slice(11, 16))).join(', ')}.</p>`);
}
function draw() {
  $('#list', root).innerHTML = `<div class="list">${team.map(u => `<button class="li" type="button" data-u="${u.id}" style="grid-template-columns:auto 1fr auto">
    <span class="who" style="grid-row:1/span 2;${u.active ? '' : 'background:var(--line-2)'}" aria-hidden="true">${esc(initials(u.name))}</span>
    <span class="t1" style="grid-column:2">${esc(u.name)}${u.id === state.user.id ? ' <span class="muted small">(you)</span>' : ''}</span>
    <span class="t2" style="grid-column:2">${esc(u.phone)}${u.email ? ' · ' + esc(u.email) : ''} · ${ROLE[u.role][0]}${u.last_login ? ' · last in ' + esc(niceDate(u.last_login)) : ''}</span>
    <span class="r" style="grid-column:3">${!u.active ? '<span class="pill bad">Switched off</span>' : u.invited ? '<span class="pill warn">Invite not used</span>' : '<span class="pill ok">Active</span>'}</span></button>`).join('')}</div>`;
}

function inviteBox(r) {
  const msg = `Namaskaram ${r.user.name}, you have been added to ${state.temple.name}'s temple counter as ${ROLE[r.user.role][0]}. Open this link to set your password (valid until ${r.invite_expires}):\n${r.invite_url}`;
  return { html: `<div class="note ok stack" style="gap:8px"><p><strong>Invite link for ${esc(r.user.name)}</strong></p><p class="mono break small">${esc(r.invite_url)}</p><p class="small muted">One use, valid 72 hours. After that they sign in with their phone number and password.${r.emailed ? ` Also emailed to <b>${esc(r.email)}</b>.` : ''}</p>
    <div class="row"><button class="btn primary" type="button" data-wa>${icon('whatsapp')} Send on WhatsApp</button><button class="btn" type="button" data-copy>${icon('link')} Copy</button></div></div>`, msg };
}
function wireInvite(d, r, msg) {
  d.querySelector('[data-wa]')?.addEventListener('click', () => openWhatsApp(msg, r.user.phone));
  d.querySelector('[data-copy]')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(r.invite_url); toast('Link copied.'); } catch (e) { prompt('Copy this link', r.invite_url); } });
}

function roleSeg(cur) {
  return `<div class="stack" style="gap:6px"><p style="font-weight:600;color:var(--ink-2);font-size:.9rem">Role</p>${Object.entries(ROLE).map(([k, [a, b]]) => `<label class="check card" style="padding:12px"><input type="radio" name="role" value="${k}" ${k === cur ? 'checked' : ''}><span><strong>${a}</strong><br><span class="muted small">${b}</span></span></label>`).join('')}</div>`;
}
function add() {
  const d = sheet({
    title: t('Add person'),
    body: `<form class="stack" id="tf"><label>Name<input name="name" required maxlength="120" autocomplete="off"></label>
      <label>Mobile number <span class="hint">they sign in with this</span><input name="phone" type="tel" inputmode="numeric" required maxlength="14" placeholder="98xxxxxxxx"></label>
      <label>Email <span class="hint">optional · for “Forgot password” and email sign-in</span><input name="email" type="email" autocapitalize="off" spellcheck="false" maxlength="254" placeholder="name@example.com"></label>
      ${roleSeg('counter')}<div id="inv"></div></form>`,
    foot: `<button class="btn primary block" type="button" id="sv">Add and get invite link</button>`,
  });
  const f = d.querySelector('#tf'); f.name.focus();
  const save = async () => {
    if (!f.reportValidity()) return;
    const b = d.querySelector('#sv'); busy(b, true);
    try {
      const r = await post('/api/team', { name: f.name.value, phone: f.phone.value, email: f.email.value, role: f.role.value });
      team.push(r.user); draw();
      const { html, msg } = inviteBox(r);
      d.querySelector('.sheet-body').innerHTML = html;
      d.querySelector('.sheet-foot').innerHTML = '<button class="btn block" type="button" data-close>Done</button>';
      wireInvite(d, r, msg);
    } catch (e) { toast(e.message, true); busy(b, false); }
  };
  d.querySelector('#sv').addEventListener('click', save);
  f.addEventListener('submit', (e) => { e.preventDefault(); save(); });
}
function edit(u) {
  const me = u.id === state.user.id;
  const d = sheet({
    title: u.name,
    body: `<form class="stack" id="tf"><label>Name<input name="name" required value="${esc(u.name)}"></label>
      <div class="grid2"><label>Mobile number <span class="hint">their login</span><input name="phone" type="tel" inputmode="numeric" maxlength="14" required value="${esc(u.phone)}"></label>
      <label>Email <span class="hint">optional</span><input name="email" type="email" autocapitalize="off" spellcheck="false" maxlength="254" value="${esc(u.email || '')}"></label></div>${roleSeg(u.role)}
      ${!me ? `<label class="check"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> <span>Can sign in</span></label>` : ''}
      <div id="inv"></div></form>`,
    foot: `<button class="btn" type="button" id="inv-b">${icon('link')} ${u.invited ? 'New invite link' : 'Password reset link'}</button><button class="btn primary" type="button" id="sv">${esc(t('Save'))}</button>`,
  });
  const f = d.querySelector('#tf');
  d.querySelector('#sv').addEventListener('click', async () => {
    try { const changed = f.phone.value.replace(/\D/g, '').slice(-10) !== u.phone || f.email.value.trim().toLowerCase() !== (u.email || '');
      const r = await put('/api/team/' + u.id, { name: f.name.value, role: f.role.value, active: me ? true : f.active.checked, ...(changed ? { phone: f.phone.value, email: f.email.value } : {}) }); team = r.team; draw(); d.close(); toast(t('Saved')); }
    catch (e) { toast(e.message, true); }
  });
  d.querySelector('#inv-b').addEventListener('click', async () => {
    try { const r = await post(`/api/team/${u.id}/invite`); const { html, msg } = inviteBox(r); d.querySelector('#inv').innerHTML = html; wireInvite(d, r, msg); }
    catch (e) { toast(e.message, true); }
  });
}
