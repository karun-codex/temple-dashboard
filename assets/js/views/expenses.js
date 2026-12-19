// Monthly temple expenses by category.
import { state, get, post, put, del } from '../api.js';
import { $, esc, money, rupees, icon, sheet, toast, busy, today, niceDate, confirmSheet, download, csv } from '../ui.js';
import { t } from '../i18n.js';

let root, month, rows = [];
const MLBL = { cash: 'Cash', bank: 'Bank', upi: 'UPI', cheque: 'Cheque' };

export async function render(el) {
  root = el; month = month || today().slice(0, 7);
  el.innerHTML = `<div class="page-head"><div><h1>${esc(t('Expenses'))}</h1><p>Salaries, pooja materials, electricity, festival…</p></div>
    <button class="btn primary" type="button" id="add">${icon('plus')} ${esc(t('Add expense'))}</button></div>
    <div class="toolbar"><input type="month" id="mo" value="${month}" aria-label="${esc(t('Month'))}"><button class="btn" type="button" id="csv">${icon('download')} CSV</button></div>
    <div id="body"></div>`;
  el.addEventListener('change', (e) => { if (e.target.id === 'mo' && e.target.value) { month = e.target.value; load(); } });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'add') edit(null);
    if (b.dataset.edit) edit(rows.find(r => r.id === +b.dataset.edit));
    if (b.id === 'csv') download(`${state.temple.slug}-expenses-${month}.csv`, csv([['Date', 'Category', 'Description', 'Paid to', 'Method', 'Amount (Rs)'], ...rows.map(r => [r.date, r.category, r.description, r.paid_to, r.method, (r.amount / 100).toFixed(2)])]));
  });
  await load();
}

async function load() {
  rows = (await get('/api/expenses?month=' + month)).expenses;
  const total = rows.reduce((a, r) => a + r.amount, 0);
  const cats = {}; rows.forEach(r => cats[r.category] = (cats[r.category] || 0) + r.amount);
  const top = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  const pal = ['var(--brand)', 'var(--accent)', 'var(--ok)', '#5b6fb5', '#9a5b8f', '#4f8f8a', '#b0703a', 'var(--ink-3)'];
  $('#body', root).innerHTML = `
    <div class="stats"><div class="stat" style="grid-column:1/-1"><span class="k">Total for ${esc(new Date(month + '-15').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }))}</span><span class="v">${esc(money(total))}</span>
      ${top.length ? `<div class="bar" style="margin-top:8px">${top.map(([k, v], i) => `<i style="width:${(v / total * 100).toFixed(2)}%;background:${pal[i % pal.length]}" title="${esc(k)}"></i>`).join('')}</div>
      <div class="legend" style="margin-top:6px">${top.map(([k, v], i) => `<span><b style="background:${pal[i % pal.length]}"></b>${esc(k)} ${esc(money(v))}</span>`).join('')}</div>` : ''}</div></div>
    <section class="section">${rows.length ? `<div class="list">${rows.map(r => `<button class="li" type="button" data-edit="${r.id}"><span class="t1">${esc(r.category)}${r.description ? ' · ' + esc(r.description) : ''}</span>
      <span class="t2">${esc(niceDate(r.date))}${r.paid_to ? ' · ' + esc(r.paid_to) : ''} · ${esc(MLBL[r.method] || r.method)}${r.by ? ' · by ' + esc(r.by) : ''}</span><span class="r">${esc(money(r.amount))}</span></button>`).join('')}</div>`
      : '<div class="empty card"><span class="lamp"></span><p>No expenses this month.</p></div>'}</section>`;
}

function edit(x) {
  const isNew = !x;
  x = x || { date: today(), category: '', description: '', amount: 0, method: 'cash', paid_to: '' };
  const cats = state.temple.settings.expense_categories;
  const d = sheet({
    title: isNew ? t('Add expense') : 'Edit expense',
    body: `<form class="stack" id="ef">
      <label>${esc(t('Price'))} (₹)<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required value="${x.amount ? esc(rupees(x.amount)) : ''}" style="font-size:1.4rem;font-weight:700"></label>
      <div class="stack" style="gap:6px"><p style="font-weight:600;color:var(--ink-2);font-size:.9rem">Category</p>
        <div class="row" id="cats">${cats.map(c => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${c === x.category}">${esc(c)}</button>`).join('')}</div>
        <input name="category" required value="${esc(x.category)}" placeholder="Or type a category" aria-label="Category"></div>
      <div class="grid2"><label>Date<input name="date" type="date" required value="${esc(x.date)}"></label>
        <label>Paid by<select name="method">${Object.entries(MLBL).map(([k, v]) => `<option value="${k}" ${k === x.method ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
      <label>Description<input name="description" maxlength="255" value="${esc(x.description)}" placeholder="e.g. Ghee for 20 days"></label>
      <label>Paid to<input name="paid_to" maxlength="160" value="${esc(x.paid_to)}" placeholder="e.g. KSEB, Raman (shanthi)"></label></form>`,
    foot: `${!isNew ? `<button class="btn danger" type="button" id="rm">${icon('trash')} Delete</button>` : ''}<button class="btn primary" type="button" id="sv">${esc(t('Save'))}</button>`,
  });
  const f = d.querySelector('#ef');
  if (isNew) f.amount.focus();
  d.querySelector('#cats').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; f.category.value = b.dataset.cat; d.querySelectorAll('[data-cat]').forEach(c => c.setAttribute('aria-pressed', c === b)); });
  const save = async () => {
    if (!f.reportValidity()) return;
    const b = d.querySelector('#sv'); busy(b, true);
    const body = Object.fromEntries(new FormData(f));
    try { isNew ? await post('/api/expenses', body) : await put('/api/expenses/' + x.id, body); d.close(); toast(t('Saved')); month = body.date.slice(0, 7); root.querySelector('#mo').value = month; load(); }
    catch (e) { toast(e.message, true); busy(b, false); }
  };
  d.querySelector('#sv').addEventListener('click', save);
  f.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  d.querySelector('#rm')?.addEventListener('click', async () => {
    if (!await confirmSheet({ title: 'Delete expense?', message: `${x.category}: ${money(x.amount)} on ${niceDate(x.date)}`, ok: 'Delete', danger: true })) return;
    try { await del('/api/expenses/' + x.id); d.close(); load(); } catch (e) { toast(e.message, true); }
  });
}
