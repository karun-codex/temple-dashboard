// Receipts: search by name, phone or number; open, reprint, share, mark paid, cancel.
import { state, get, post } from '../api.js';
import { $, esc, money, icon, sheet, toast, busy, can, today, niceDate, niceTime, confirmSheet, setUrl, curPath } from '../ui.js';
import { t, STARS, offName, lang } from '../i18n.js';
import { printReceipt, slipCount, receiptText, openWhatsApp, qrSvg, upiLink, adjText, adjAmount } from '../print.js';

let root, date, qtext = '', page = 1, filter = '', timer, goFn;

export async function render(el, { go, path }) {
  root = el; goFn = go; date = date || today();
  el.innerHTML = `<div class="page-head"><div><h1>${esc(t('Receipts'))}</h1><p>Search by name, phone or receipt number.</p></div></div>
    <div class="toolbar"><div class="search">${icon('search')}<input type="search" id="q" placeholder="${esc(t('Search'))}…" value="${esc(qtext)}" autocomplete="off"></div>
      <input type="date" id="d" value="${date}" aria-label="Date"></div>
    <div class="seg tabs-row" role="group" aria-label="Show" style="max-width:340px"><button type="button" data-f="" aria-pressed="${!filter}">All</button><button type="button" data-f="pending" aria-pressed="${filter === 'pending'}">${esc(t('Not paid'))}</button></div>
    <div id="list"></div>`;
  el.addEventListener('input', (e) => { if (e.target.id === 'q') { qtext = e.target.value; clearTimeout(timer); timer = setTimeout(() => { page = 1; load(); }, 300); } });
  el.addEventListener('change', (e) => { if (e.target.id === 'd' && e.target.value) { date = e.target.value; page = 1; load(); } });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f !== undefined) { filter = b.dataset.f; el.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); page = 1; load(); }
    if (b.dataset.open) openReceipt(+b.dataset.open);
    if (b.id === 'more') { page++; load(true); }
  });
  await load();
  const m = path.match(/^\/receipts\/(\d+)/);
  if (m) openReceipt(+m[1], true);
}

async function load(append = false) {
  const p = new URLSearchParams({ page });
  if (qtext.trim()) p.set('q', qtext.trim()); else p.set('date', date);
  if (filter) p.set('status', filter);
  const r = await get('/api/receipts?' + p);
  const rows = r.receipts.map(x => `<button class="li" type="button" data-open="${x.id}"><span class="t1">${esc(x.names.join(', ') || '—')}</span>
    <span class="t2">${esc(x.code)} · ${esc(niceDate(x.created_at))} ${esc(niceTime(x.created_at))}${x.puja_date !== x.created_at.slice(0, 10) ? ' · puja ' + esc(niceDate(x.puja_date)) : ''}${x.by ? ' · ' + esc(x.by) : ''}</span>
    <span class="r">${esc(money(x.total))}<span>${x.status === 'cancelled' ? `<span class="pill bad">${esc(t('Cancelled'))}</span>` : x.pay_status !== 'paid' ? `<span class="pill warn">${esc(t('Not paid'))}</span>` : ''}${x.verified_at ? ` <span class="pill ok">${esc(t('Verified'))}</span>` : ''}</span></span></button>`).join('');
  const box = $('#list', root);
  if (!append) box.innerHTML = r.receipts.length ? `<div class="list" id="rl">${rows}</div>` : `<div class="empty card"><span class="lamp"></span><p>${qtext ? 'No receipts match.' : 'No receipts on this day.'}</p></div>`;
  else $('#rl', root).insertAdjacentHTML('beforeend', rows);
  $('#more', root)?.remove();
  if (r.more) box.insertAdjacentHTML('beforeend', '<button class="btn block" id="more" type="button" style="margin-top:12px">Show more</button>');
}

export async function openReceipt(id, fromUrl = false) {
  let r;
  try { r = (await get('/api/receipts/' + id)).receipt; } catch (e) { toast(e.message, true); return; }
  if (!fromUrl) setUrl('/receipts/' + id);
  let mode = 'smart';
  const d = sheet({
    title: `${t('Receipt')} ${r.code}`,
    body: `<div class="stack" style="gap:12px">
      <div class="row">${r.status === 'cancelled' ? `<span class="pill bad">${esc(t('Cancelled'))}</span>` : `<span class="pill ${r.pay_status === 'paid' ? 'ok' : 'warn'}">${esc(r.pay_status === 'paid' ? t('Paid') + ' · ' + r.method.toUpperCase() : t('Not paid'))}</span>`}
        ${r.verified_at ? `<span class="pill ok">${esc(t('Verified'))} ${esc(niceDate(r.verified_at))}</span>` : ''}</div>
      <p class="muted small">Puja ${esc(niceDate(r.puja_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))} · booked ${esc(niceDate(r.created_at))} ${esc(niceTime(r.created_at))}${r.by ? ' by ' + esc(r.by) : ''}${r.phone ? ' · ' + esc(r.phone) : ''}</p>
      ${r.status === 'cancelled' ? `<p class="note bad">Cancelled: ${esc(r.cancel_reason)}</p>` : ''}
      <div class="co-sum">${r.people.map(p => `<div class="co-person"><p>${esc(p.name)}${p.star ? ` <span class="muted small" lang="ml">· ${esc(STARS[p.star][lang() === 'ml' ? 0 : 1])}</span>` : ''}</p>
        <ul>${p.items.map(i => `<li><span>${esc(offName(i))}${i.qty > 1 ? ' × ' + i.qty : ''}${i.print_mode === 'separate' ? ' <span class="pill" style="font-size:.7rem">' + esc(t('Own slip')) + '</span>' : ''}</span><span class="num">${esc(money(i.amount))}</span></li>`).join('')}</ul></div>`).join('')}</div>
      ${r.adjust ? `<p class="co-adjline"><span>${esc(adjText(r))}</span><span class="num">${esc(adjAmount(r))}</span></p>` : ''}
      <p class="co-total"><span>${esc(t('Total'))}</span><strong>${esc(money(r.total))}</strong></p>
      ${r.status === 'active' ? `<div class="seg" role="group" aria-label="${esc(t('How to print'))}">${['smart', 'one', 'person'].map(m => `<button type="button" data-pm="${m}" aria-pressed="${m === mode}">${esc(t({ smart: 'Smart', one: 'One slip', person: 'Per name' }[m]))} <span class="muted small">${slipCount(r, m)}</span></button>`).join('')}</div>` : ''}
      <div class="actions-grid">
        <button class="btn" type="button" data-a="print">${icon('print')} ${esc(t('Reprint'))}</button>
        <button class="btn" type="button" data-a="wa">${icon('whatsapp')} WhatsApp</button>
        <button class="btn" type="button" data-a="verify">${icon('check')} ${esc(t('Send to verify'))}</button>
        <button class="btn" type="button" data-a="copy">${icon('link')} Copy link</button>
      </div>
      <div id="payx"></div>
    </div>`,
    foot: r.status === 'active' ? `${r.pay_status !== 'paid' ? `<button class="btn primary" type="button" data-a="paid">${icon('check')} ${esc(t('Mark paid'))}</button>` : ''}${can('manager') ? `<button class="btn danger" type="button" data-a="cancel">${esc(t('Cancel receipt'))}</button>` : ''}` : '',
    onClose: () => { if (curPath().path.startsWith('/receipts/')) setUrl('/receipts'); },
  });
  if (r.status === 'active' && r.pay_status !== 'paid' && state.temple.settings.payments.upi_vpa) {
    d.querySelector('#payx').innerHTML = `<details><summary class="btn small" style="display:inline-flex">Show UPI QR</summary><div class="upi-box" style="margin-top:8px">${qrSvg(upiLink(r.total, 'Receipt ' + r.code), 'UPI QR')}<p><strong>${esc(money(r.total))}</strong></p></div></details>`;
  }
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pm) { mode = b.dataset.pm; d.querySelectorAll('[data-pm]').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
    const a = b.dataset.a; if (!a) return;
    if (a === 'print') printReceipt(r, mode);
    if (a === 'wa') openWhatsApp(receiptText(r), r.phone);
    if (a === 'verify') openWhatsApp(receiptText(r, { verify: true }), r.phone);
    if (a === 'copy') { try { await navigator.clipboard.writeText(r.url); toast('Link copied.'); } catch (x) { prompt('Copy this link', r.url); } }
    if (a === 'paid') {
      busy(b, true);
      try { await post(`/api/receipts/${r.id}/paid`, { method: r.method === 'online' ? 'upi' : r.method }); toast('Marked as paid.'); d.close(); if (root.isConnected) load(); }
      catch (x) { toast(x.message, true); busy(b, false); }
    }
    if (a === 'cancel') {
      const reason = await confirmSheet({ title: t('Cancel receipt'), message: `Receipt ${r.code} (${money(r.total)}) will be marked cancelled. It stays in the records but is left out of totals and the priest list.`, ok: 'Cancel receipt', danger: true, input: 'Reason' });
      if (!reason) return;
      try { await post(`/api/receipts/${r.id}/cancel`, { reason }); toast('Receipt cancelled.'); d.close(); if (root.isConnected) load(); }
      catch (x) { toast(x.message, true); }
    }
  });
}
