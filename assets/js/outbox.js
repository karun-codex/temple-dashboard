// Outbox: receipts saved on this device while the internet is down. They are sent by themselves when the
// connection is back (on "online", every 20 s while any wait, and when the app opens), each with its own
// client_ref, so a resend never makes a second receipt. Kept in localStorage per temple and person; nothing
// extra is stored on the server. A receipt the server refuses (for example an offering removed meanwhile)
// stays here, marked, until someone retries or deletes it.
import { state, post } from './api.js';
import { esc, money, toast, sheet, niceDate } from './ui.js';
import { t } from './i18n.js';

const key = () => `tc-outbox:${state.temple?.slug}:${state.user?.id}`;
export const list = () => { if (!state.user) return []; try { return JSON.parse(localStorage.getItem(key())) || []; } catch (e) { return []; } };
function write(l) {
  try { l.length ? localStorage.setItem(key(), JSON.stringify(l)) : localStorage.removeItem(key()); }
  catch (e) { toast('This device is out of storage space. Please connect to the internet.', true); }
  bar();
}
export const newRef = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 24);

// body = what POST /api/receipts takes (with client_ref); info = { names, total, date } to show while waiting.
export function add(body, info) {
  const l = list();
  if (!l.some(x => x.ref === body.client_ref)) l.push({ ref: body.client_ref, at: Date.now(), body, info, err: '' });
  write(l); schedule();
}

let sending = false, timer = null;
export async function flush({ quiet = false } = {}) {
  if (sending || !state.user) return;
  sending = true; bar();
  const sent = [];
  try {
    for (const it of list()) {
      if (it.err) continue;
      try { const r = await post('/api/receipts', it.body); sent.push(r.receipt); write(list().filter(x => x.ref !== it.ref)); }
      catch (e) {
        // No internet, server busy, signed out, or the same receipt being sent from another tab: try later.
        if (e.status === 0 || e.status >= 500 || e.status === 401 || /client_ref/.test(e.message)) break;
        write(list().map(x => x.ref === it.ref ? { ...x, err: e.message || 'Could not be saved.' } : x));
      }
    }
  } finally { sending = false; bar(); schedule(); }
  if (sent.length && !quiet) {
    toast(`${sent.length} ${sent.length > 1 ? 'receipts' : 'receipt'} saved while offline ${sent.length > 1 ? 'are' : 'is'} now sent: ${sent.map(r => r.code).join(', ')}. Print or share from Receipts.`);
    window.dispatchEvent(new CustomEvent('outbox-sent', { detail: sent }));
  }
  return sent;
}
function schedule() {
  clearTimeout(timer); timer = null;
  if (list().some(x => !x.err)) timer = setTimeout(() => flush(), navigator.onLine === false ? 20000 : 8000);
}

// A small pill at the bottom: offline, how many wait, and the ones that need a look.
function bar() {
  let el = document.getElementById('obx');
  const l = list(), wait = l.filter(x => !x.err).length, bad = l.length - wait, off = navigator.onLine === false;
  if (!state.user || (!l.length && !off)) { el?.remove(); return; }
  if (!el) { el = document.createElement('button'); el.id = 'obx'; el.type = 'button'; el.className = 'outbox-pill'; el.addEventListener('click', openSheet); document.body.append(el); }
  el.classList.toggle('bad', bad > 0); el.classList.toggle('off', off);
  el.innerHTML = `<span class="dot" aria-hidden="true"></span>${off ? esc(t('No internet')) + (wait ? ' · ' : '') : ''}${wait ? `${wait} ${esc(t('waiting to send'))}` : ''}${bad ? `${off || wait ? ' · ' : ''}${bad} ${esc(t('need a look'))}` : ''}${sending ? ' …' : ''}${!off && !wait && !bad ? esc(t('Online')) : ''}`;
  el.setAttribute('aria-live', 'polite');
}

function openSheet() {
  const l = list();
  const d = sheet({
    title: t('Saved on this device'),
    body: `<p class="muted small">Receipts made while the internet was down. They are sent by themselves when the connection is back. They stay safe if you reload or close the app on this device.</p>
      ${l.length ? `<div class="list">${l.map(x => `<div class="li"><span class="t1">${esc(x.info?.names || '—')}</span>
        <span class="t2">${esc(new Date(x.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }))} · puja ${esc(niceDate(x.info?.date || x.body.puja_date))}${x.err ? ` · <b class="bad-text">${esc(x.err)}</b>` : ''}</span>
        <span class="r">${esc(money(x.info?.total || 0))}</span>
        ${x.err ? `<span class="row" style="grid-column:1/-1;margin-top:6px"><button class="btn small" type="button" data-retry="${x.ref}">Try again</button><button class="btn small danger" type="button" data-del="${x.ref}">Delete</button></span>` : ''}</div>`).join('')}</div>`
        : `<div class="empty card"><p>Nothing waiting.</p></div>`}`,
    foot: `<button class="btn primary block" type="button" id="obs">${esc(t('Send now'))}</button>`,
  });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.retry) { write(list().map(x => x.ref === b.dataset.retry ? { ...x, err: '' } : x)); }
    if (b.dataset.del) { if (!confirm('Delete this receipt from this device? It was never saved on the server.')) return; write(list().filter(x => x.ref !== b.dataset.del)); }
    if (b.dataset.retry || b.id === 'obs') { d.close(); const s = await flush(); if (!s?.length && list().some(x => !x.err)) toast('Still no connection. They will be sent by themselves.', true); }
    else if (b.dataset.del) { d.close(); openSheet(); }
  });
}

let started = false;
export function start() {
  bar();
  if (started) return; started = true;
  window.addEventListener('online', () => { bar(); flush(); });
  window.addEventListener('offline', bar);
  window.addEventListener('signed-out', bar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
  flush();
}
