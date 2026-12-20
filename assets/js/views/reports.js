// Reports: offering summary for any period, priest list for a puja date, month income vs expenses.
import { state, get } from '../api.js';
import { $, esc, money, icon, today, addDays, niceDate, download, csv, can, setUrl } from '../ui.js';
import { t, STARS } from '../i18n.js';
import { printDoc, priestListHtml, summaryHtml } from '../print.js';

let root, tab = 'summary', from, to, pdate, month, basis = 'collected', data, staff = null;

export async function render(el, { search = '' } = {}) {
  root = el;
  const sp = new URLSearchParams(search);
  tab = sp.get('tab') || tab;
  from = from || today(); to = to || today(); pdate = sp.get('date') || pdate || today(); month = month || today().slice(0, 7);
  if (tab === 'month' && !can('manager')) tab = 'summary';
  el.innerHTML = `<div class="page-head"><div><h1>${esc(t('Reports'))}</h1><p>Print, download or share any list.</p></div></div>
    <div class="seg tabs-row" role="tablist" aria-label="Reports" style="max-width:520px">
      <button type="button" role="tab" data-tab="summary" aria-pressed="${tab === 'summary'}">${esc(t('Summary'))}</button>
      <button type="button" role="tab" data-tab="priest" aria-pressed="${tab === 'priest'}">${esc(t('Priest list'))}</button>
      ${can('manager') ? `<button type="button" role="tab" data-tab="month" aria-pressed="${tab === 'month'}">${esc(t('Month'))}</button>` : ''}</div>
    <div id="tb"></div>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; el.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-pressed', x === b)); setUrl('/reports?tab=' + tab); draw(); }
    if (b.dataset.range) { const n = +b.dataset.range; to = today(); from = n === 0 ? today() : n === -1 ? today().slice(0, 8) + '01' : addDays(today(), -n + 1); draw(); }
    if (b.dataset.b) { basis = b.dataset.b; draw(); }
    if (b.dataset.act) act(b.dataset.act);
  });
  el.addEventListener('change', (e) => {
    const id = e.target.id; const v = e.target.value; if (!v) return;
    if (id === 'from') from = v; if (id === 'to') to = v; if (id === 'pd') pdate = v; if (id === 'mo') month = v;
    draw();
  });
  await draw();
}

const tools = (extra = '') => `<div class="row" style="margin:12px 0">${extra}
  <button class="btn" type="button" data-act="print">${icon('print')} ${esc(t('Print'))}</button>
  <button class="btn" type="button" data-act="csv">${icon('download')} CSV</button></div>`;

async function draw() {
  const tb = $('#tb', root);
  if (tab === 'summary') {
    data = await get(`/api/reports/summary?from=${from}&to=${to}&basis=${basis}`);
    staff = can('manager') ? await get(`/api/reports/staff?from=${from}&to=${to}`).then(r => r.staff).catch(() => null) : null;
    const d = data, max = Math.max(1, ...d.offerings.map(o => o.qty));
    tb.innerHTML = `<div class="toolbar"><div class="range"><input type="date" id="from" value="${from}" aria-label="From"><span class="muted">–</span><input type="date" id="to" value="${to}" aria-label="To"></div>
      <div class="row"><button class="chip" type="button" data-range="0">Today</button><button class="chip" type="button" data-range="7">7 days</button><button class="chip" type="button" data-range="-1">This month</button></div></div>
      <div class="seg" role="group" aria-label="Count by" style="max-width:420px"><button type="button" data-b="collected" aria-pressed="${basis === 'collected'}">${esc(t('Money collected'))}</button><button type="button" data-b="puja" aria-pressed="${basis === 'puja'}">${esc(t('By puja date'))}</button></div>
      ${tools()}
      <div class="stats"><div class="stat"><span class="k">${esc(t('Total'))}</span><span class="v">${esc(money(d.totals.amount))}</span></div>
        <div class="stat"><span class="k">${esc(t('Receipts'))}</span><span class="v">${d.totals.receipts}</span></div>
        <div class="stat"><span class="k">${esc(t('names'))}</span><span class="v">${d.totals.people}</span></div>
        <div class="stat"><span class="k">${esc(t('Not paid'))}</span><span class="v">${esc(money(d.totals.pending))}</span></div></div>
      <section class="section"><h2>${esc(t('By offering'))} <small>${d.offerings.length} kinds</small></h2>
      ${d.offerings.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Offering</th><th class="n">Count</th><th class="n">Amount</th></tr></thead><tbody>
        ${d.offerings.map(o => `<tr><td><strong>${esc(o.name_ml || o.name)}</strong>${o.name_ml ? `<br><span class="muted small">${esc(o.name)}</span>` : ''}<div class="bar" style="height:4px;margin-top:6px"><i style="width:${(o.qty / max * 100).toFixed(1)}%;background:var(--accent)"></i></div></td><td class="n">${o.qty}</td><td class="n">${esc(money(o.amount))}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty card"><p>Nothing in this period.</p></div>'}</section>
      ${staffHtml()}`;
  } else if (tab === 'priest') {
    data = await get(`/api/reports/priest?date=${pdate}`);
    const n = data.groups.reduce((a, g) => a + g.entries.length, 0);
    tb.innerHTML = `<div class="toolbar"><label class="row" style="font-weight:600">${esc(t('Puja date'))} <input type="date" id="pd" value="${pdate}"></label>
      <div class="row"><button class="chip" type="button" data-act="pd-0">Today</button><button class="chip" type="button" data-act="pd-1">Tomorrow</button></div></div>
      ${tools(`<button class="btn" type="button" data-act="print80">${icon('print')} Thermal</button>`)}
      <p class="muted">${n} names · ${data.groups.length} offerings · ${esc(niceDate(pdate, { weekday: 'long', day: 'numeric', month: 'long' }))}</p>
      ${data.groups.length ? `<div class="list" style="margin-top:10px">${data.groups.map(g => `<div class="priest-group"><h3><span>${esc(g.name_ml || g.name)}${g.name_ml ? ` <span class="muted small">${esc(g.name)}</span>` : ''}</span><span class="pill brand">${g.qty}</span></h3>
        <ol>${g.entries.map(e => `<li><strong>${esc(e.person)}</strong>${e.star ? ` · <span lang="ml">${esc(STARS[e.star][0])}</span> <span class="muted small">${esc(STARS[e.star][1])}</span>` : ''}${e.qty > 1 ? ` ×${e.qty}` : ''}</li>`).join('')}</ol></div>`).join('')}</div>`
        : '<div class="empty card"><span class="lamp"></span><p>No offerings booked for this puja date.</p></div>'}`;
  } else {
    data = await get(`/api/reports/month?month=${month}`);
    const inc = data.income.reduce((a, r) => a + r.amount, 0), exp = data.expenses.reduce((a, r) => a + r.amount, 0);
    const days = {}; data.income.forEach(r => (days[r.d] ??= { i: 0, e: 0 }).i = r.amount); data.expenses.forEach(r => (days[r.d] ??= { i: 0, e: 0 }).e = r.amount);
    const max = Math.max(1, ...Object.values(days).map(v => Math.max(v.i, v.e)));
    tb.innerHTML = `<div class="toolbar"><input type="month" id="mo" value="${month}" aria-label="${esc(t('Month'))}"></div>${tools()}
      <div class="stats"><div class="stat"><span class="k">${esc(t('Income'))}</span><span class="v" style="color:var(--ok)">${esc(money(inc))}</span></div>
        <div class="stat"><span class="k">${esc(t('Expenses'))}</span><span class="v" style="color:var(--bad)">${esc(money(exp))}</span></div>
        <div class="stat"><span class="k">${esc(t('Balance'))}</span><span class="v">${esc(money(inc - exp))}</span></div>
        <div class="stat"><span class="k">Days open</span><span class="v">${data.income.length}</span></div></div>
      ${Object.keys(days).length ? `<section class="section"><h2>By day <small><span style="color:var(--ok)">■</span> income <span style="color:var(--bad)">■</span> expenses</small></h2>
        <div class="card" style="display:flex;align-items:flex-end;gap:3px;height:160px;overflow-x:auto" role="img" aria-label="Income and expenses by day">
        ${Object.keys(days).sort().map(k => `<div style="flex:1 0 10px;display:flex;gap:1px;align-items:flex-end;height:100%" title="${esc(niceDate(k))}: ${esc(money(days[k].i))} in, ${esc(money(days[k].e))} out"><i style="flex:1;background:var(--ok);height:${(days[k].i / max * 100).toFixed(1)}%;border-radius:3px 3px 0 0"></i><i style="flex:1;background:var(--bad);opacity:.7;height:${(days[k].e / max * 100).toFixed(1)}%;border-radius:3px 3px 0 0"></i></div>`).join('')}</div></section>` : ''}
      <section class="section"><h2>${esc(t('Expenses'))} by category</h2>${data.categories.length ? `<div class="list">${data.categories.map(c => `<div class="li"><span class="t1">${esc(c.category)}</span><span class="t2">${c.n} entries</span><span class="r">${esc(money(c.amount))}</span><span class="meter"><i style="width:${(c.amount / Math.max(1, exp) * 100).toFixed(1)}%;background:var(--bad)"></i></span></div>`).join('')}</div>` : '<div class="empty card"><p>No expenses this month.</p></div>'}</section>`;
  }
}

// Custodian / manager: who made how many receipts and how much they collected (by day collected).
function staffHtml() {
  if (!staff) return '';
  const tot = staff.reduce((a, s) => ({ n: a.n + s.n, amount: a.amount + s.amount, cash: a.cash + s.cash, upi: a.upi + s.upi + s.online, pending: a.pending + s.pending, cancelled: a.cancelled + s.cancelled, adjust: a.adjust + (s.adjust || 0) }), { n: 0, amount: 0, cash: 0, upi: 0, pending: 0, cancelled: 0, adjust: 0 });
  return `<section class="section"><h2>${esc(t('By staff'))} <small>by the day the money was collected</small></h2>
    ${staff.length ? `<div class="table-wrap"><table class="table staff-table"><thead><tr><th>Staff</th><th class="n">Receipts</th><th class="n">Total</th><th class="n">Cash</th><th class="n">UPI / online</th><th class="n">${esc(t('Adjustments'))}</th><th class="n">Not paid</th><th class="n">Cancelled</th></tr></thead><tbody>
      ${staff.map(s => `<tr><td><strong>${esc(s.name)}</strong>${s.role ? `<br><span class="muted small">${esc({ custodian: 'Custodian', manager: 'Manager', counter: 'Counter staff' }[s.role] || '')}${s.active ? '' : ' · removed'}</span>` : ''}</td>
        <td class="n" data-l="Receipts">${s.n}</td><td class="n" data-l="Total"><strong>${esc(money(s.amount))}</strong></td><td class="n" data-l="Cash">${esc(money(s.cash))}</td><td class="n" data-l="UPI / online">${esc(money(s.upi + s.online))}</td>
        <td class="n" data-l="${esc(t('Adjustments'))}">${s.adjust ? `${s.adjust > 0 ? '+' : '−'} ${esc(money(Math.abs(s.adjust)))}<br><span class="muted small">${s.adjust_n} receipts</span>` : '—'}</td>
        <td class="n" data-l="Not paid">${s.pending ? `<span class="pill warn">${esc(money(s.pending))}</span><br><span class="muted small">${s.pending_n} receipts</span>` : '—'}</td>
        <td class="n" data-l="Cancelled">${s.cancelled ? `${s.cancelled}<br><span class="muted small">${esc(money(s.cancelled_amount))}</span>` : '—'}</td></tr>`).join('')}
      </tbody><tfoot><tr><th>All staff</th><th class="n" data-l="Receipts">${tot.n}</th><th class="n" data-l="Total">${esc(money(tot.amount))}</th><th class="n" data-l="Cash">${esc(money(tot.cash))}</th><th class="n" data-l="UPI / online">${esc(money(tot.upi))}</th><th class="n" data-l="${esc(t('Adjustments'))}">${tot.adjust ? `${tot.adjust > 0 ? '+' : '−'} ${esc(money(Math.abs(tot.adjust)))}` : '—'}</th><th class="n" data-l="Not paid">${tot.pending ? esc(money(tot.pending)) : '—'}</th><th class="n" data-l="Cancelled">${tot.cancelled || '—'}</th></tr></tfoot></table></div>
      <p class="muted small">Total counts receipts still active, with adjustments. Cash is what each person should hand over. Cancelled receipts are not in the total.</p>`
    : '<div class="empty card"><p>No receipts in this period.</p></div>'}</section>`;
}

function act(a) {
  if (a === 'pd-0' || a === 'pd-1') { pdate = a === 'pd-0' ? today() : addDays(today(), 1); return draw(); }
  if (tab === 'summary') {
    if (a === 'print') printDoc(summaryHtml(data), 'a4');
    if (a === 'csv') { const rows = [['Offering', 'Malayalam', 'Count', 'Amount (Rs)']]; data.offerings.forEach(o => rows.push([o.name, o.name_ml, o.qty, (o.amount / 100).toFixed(2)]));
      if (staff?.length) { rows.push([], ['Staff', 'Receipts', 'Total (Rs)', 'Cash (Rs)', 'UPI / online (Rs)', 'Adjustments (Rs)', 'Not paid (Rs)', 'Cancelled']); staff.forEach(s => rows.push([s.name, s.n, (s.amount / 100).toFixed(2), (s.cash / 100).toFixed(2), ((s.upi + s.online) / 100).toFixed(2), ((s.adjust || 0) / 100).toFixed(2), (s.pending / 100).toFixed(2), s.cancelled])); }
      download(`${state.temple.slug}-offerings-${from}-to-${to}.csv`, csv(rows)); }
  } else if (tab === 'priest') {
    if (a === 'print' || a === 'print80') printDoc(priestListHtml(data, a === 'print80' ? state.temple.settings.receipt.paper === '58' ? '58' : '80' : 'a4'), a === 'print80' ? (state.temple.settings.receipt.paper === '58' ? '58' : '80') : 'a4');
    if (a === 'csv') { const rows = [['Offering', 'Name', 'Star', 'Star (ml)', 'Qty', 'Receipt']]; data.groups.forEach(g => g.entries.forEach(e => rows.push([g.name, e.person, e.star ? STARS[e.star][1] : '', e.star ? STARS[e.star][0] : '', e.qty, e.no]))); download(`${state.temple.slug}-priest-list-${pdate}.csv`, csv(rows)); }
  } else {
    if (a === 'csv') { const rows = [['Date', 'Income (Rs)', 'Expenses (Rs)']]; const days = {}; data.income.forEach(r => (days[r.d] ??= [0, 0])[0] = r.amount); data.expenses.forEach(r => (days[r.d] ??= [0, 0])[1] = r.amount); Object.keys(days).sort().forEach(k => rows.push([k, (days[k][0] / 100).toFixed(2), (days[k][1] / 100).toFixed(2)])); download(`${state.temple.slug}-month-${month}.csv`, csv(rows)); }
    if (a === 'print') printDoc(`<div class="plist"><h1>${esc(state.temple.name)}</h1><p>Month ${esc(month)}</p><table><thead><tr><th>Category</th><th class="n">Amount</th></tr></thead><tbody>${data.categories.map(c => `<tr><td>${esc(c.category)}</td><td class="n">${esc(money(c.amount))}</td></tr>`).join('')}</tbody></table>
      <table><tr><th>Income</th><td class="n">${esc(money(data.income.reduce((a, r) => a + r.amount, 0)))}</td></tr><tr><th>Expenses</th><td class="n">${esc(money(data.expenses.reduce((a, r) => a + r.amount, 0)))}</td></tr></table></div>`, 'a4');
  }
}
