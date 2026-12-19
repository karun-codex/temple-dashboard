// Today: what came in, per offering, per payment, per staff member.
import { state, get } from '../api.js';
import { $, esc, money, icon, ROOF, today, niceDate, niceTime, download, csv, can } from '../ui.js';
import { t } from '../i18n.js';
import { printDoc, summaryHtml, openWhatsApp } from '../print.js';

const COL = { cash: 'var(--ok)', upi: 'var(--brand)', card: 'var(--accent)', online: '#5b6fb5', pending: 'var(--line-2)' };
const LBL = { cash: 'Cash', upi: 'UPI', card: 'Card', online: 'Online', pending: 'Not paid' };
let date, basis = 'collected', root, data;

export async function render(el) {
  root = el; date = date || today();
  el.innerHTML = `<div class="page-head"><div><h1>${esc(t('Today'))}</h1><p id="sub"></p></div>
    <div class="row"><input type="date" id="d" value="${date}" aria-label="Date" style="width:auto;min-height:44px"></div></div>
    <div class="seg tabs-row" role="group" aria-label="Count by" style="max-width:420px">
      <button type="button" data-b="collected" aria-pressed="${basis === 'collected'}">${esc(t('Money collected'))}</button>
      <button type="button" data-b="puja" aria-pressed="${basis === 'puja'}">${esc(t('By puja date'))}</button></div>
    <div id="body"><div class="empty"><span class="lamp"></span></div></div>`;
  el.addEventListener('change', (e) => { if (e.target.id === 'd' && e.target.value) { date = e.target.value; load(); } });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.b) { basis = b.dataset.b; el.querySelectorAll('[data-b]').forEach(x => x.setAttribute('aria-pressed', x === b)); load(); }
    if (b.id === 'csv') exportCsv();
    if (b.id === 'prt') printDoc(summaryHtml(data), 'a4');
    if (b.id === 'wa') openWhatsApp(waSummary());
  });
  await load();
}

async function load() {
  data = await get(`/api/reports/summary?from=${date}&to=${date}&basis=${basis}`);
  const d = data, T = d.totals;
  $('#sub', root).textContent = `${niceDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}${d.only_mine ? ' · your counter' : ''}`;
  const pay = {}; d.methods.forEach(m => { const k = m.pay_status === 'pending' ? 'pending' : m.method; pay[k] = (pay[k] || 0) + m.amount; });
  const max = Math.max(1, ...d.offerings.map(o => o.qty));
  const staff = {}; d.staff.forEach(s => { const k = s.uid || 0; staff[k] ??= { name: s.name || '—', total: 0, cash: 0, n: 0 }; staff[k].total += s.amount; staff[k].n += s.n; if (s.method === 'cash') staff[k].cash += s.amount; });
  const recent = await get(`/api/receipts?date=${date}${basis === 'puja' ? '&basis=puja' : ''}`);
  $('#body', root).innerHTML = `
    <div class="stats">
      <div class="stat hero">${ROOF}<span class="k">${esc(basis === 'puja' ? 'Booked for this puja date' : t('Collected today'))}</span><span class="v">${esc(money(T.amount))}</span>
        <span class="k">${T.receipts} receipts · ${T.people} names${T.cancelled ? ` · ${T.cancelled} cancelled` : ''}</span></div>
      <div class="stat"><span class="k">${esc(t('Receipts'))}</span><span class="v">${T.receipts}</span></div>
      <div class="stat"><span class="k">${esc(t('Offerings'))}</span><span class="v">${d.offerings.reduce((a, o) => a + o.qty, 0)}</span></div>
      <div class="stat"><span class="k">${esc(t('Not paid'))}</span><span class="v" style="color:${T.pending ? 'var(--warn)' : 'inherit'}">${esc(money(T.pending))}</span></div>
      <div class="stat"><span class="k">${T.expenses !== null ? esc(t('Expenses')) : esc(t('names'))}</span><span class="v">${T.expenses !== null ? esc(money(T.expenses)) : T.people}</span></div>
    </div>
    <div class="row" style="margin-top:14px">
      <a class="btn" href="/reports?tab=priest&date=${date}" data-link>${icon('receipts')} ${esc(t('Priest list'))}</a>
      <button class="btn" type="button" id="prt">${icon('print')} Day sheet</button>
      <button class="btn" type="button" id="csv">${icon('download')} CSV</button>
      <button class="btn" type="button" id="wa">${icon('whatsapp')} ${esc(t('Share on WhatsApp'))}</button>
    </div>
    ${T.amount ? `<section class="section"><h2>${esc(t('Payment'))}</h2>
      <div class="bar" role="img" aria-label="Payment split">${Object.entries(pay).map(([k, v]) => `<i style="width:${(v / T.amount * 100).toFixed(2)}%;background:${COL[k]}"></i>`).join('')}</div>
      <div class="legend">${Object.entries(pay).map(([k, v]) => `<span><b style="background:${COL[k]}"></b>${LBL[k]} ${esc(money(v))}</span>`).join('')}</div></section>` : ''}
    <section class="section"><h2>${esc(t('By offering'))} <small>${d.offerings.length}</small></h2>
      ${d.offerings.length ? `<div class="list">${d.offerings.map(o => `<div class="li"><span class="t1">${esc(o.name_ml || o.name)}</span><span class="t2">${o.name_ml ? esc(o.name) + ' · ' : ''}${o.qty} done</span>
        <span class="r"><span>${o.qty}</span><span class="muted small">${esc(money(o.amount))}</span></span><span class="meter"><i style="width:${(o.qty / max * 100).toFixed(1)}%"></i></span></div>`).join('')}</div>`
        : `<div class="empty card"><span class="lamp"></span><p>No offerings yet for this day.</p><a class="btn primary" href="/counter" data-link style="margin-top:12px">${esc(t('Counter'))}</a></div>`}
    </section>
    ${Object.keys(staff).length ? `<section class="section"><h2>${esc(t('Staff'))} <small>cash to hand over</small></h2><div class="list">
      ${Object.values(staff).map(s => `<div class="li"><span class="t1">${esc(s.name)}</span><span class="t2">${s.n} receipts · total ${esc(money(s.total))}</span><span class="r">${esc(money(s.cash))}<span class="muted small">cash</span></span></div>`).join('')}</div></section>` : ''}
    ${recent.receipts.length ? `<section class="section"><h2>${esc(t('Recent receipts'))} <a class="small" href="/receipts" data-link>All</a></h2><div class="list">
      ${recent.receipts.slice(0, 8).map(r => `<a class="li" href="/receipts/${r.id}" data-link><span class="t1">${esc(r.names.join(', '))}</span><span class="t2">${esc(r.code)} · ${esc(niceTime(r.created_at))}${r.by ? ' · ' + esc(r.by) : ''}</span>
        <span class="r">${esc(money(r.total))}${r.status === 'cancelled' ? `<span class="pill bad">${esc(t('Cancelled'))}</span>` : r.pay_status !== 'paid' ? `<span class="pill warn">${esc(t('Not paid'))}</span>` : ''}</span></a>`).join('')}</div></section>` : ''}`;
}

function exportCsv() {
  const d = data;
  const rows = [['Offering', 'Malayalam', 'Count', 'Amount (Rs)']];
  d.offerings.forEach(o => rows.push([o.name, o.name_ml, o.qty, (o.amount / 100).toFixed(2)]));
  rows.push([], ['Total', '', d.offerings.reduce((a, o) => a + o.qty, 0), (d.totals.amount / 100).toFixed(2)]);
  download(`${state.temple.slug}-${d.from}-${d.basis}.csv`, csv(rows));
}
function waSummary() {
  const d = data;
  return [`🙏 *${state.temple.name}*`, `${niceDate(d.from, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${d.basis === 'puja' ? 'puja date' : 'collected'}`, '',
    ...d.offerings.map(o => `• ${o.name}: ${o.qty}`), '', `Receipts: ${d.totals.receipts} · Names: ${d.totals.people}`, `Total: *${money(d.totals.amount)}*`, d.totals.pending ? `Not paid: ${money(d.totals.pending)}` : ''].filter(x => x !== null).join('\n');
}
