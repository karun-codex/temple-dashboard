// Offerings (vazhipadu): names in both languages, price, own slip, deity, on/off, order.
import { state, get, post, put, del } from '../api.js';
import { $, esc, money, rupees, icon, sheet, toast, busy, confirmSheet } from '../ui.js';
import { t } from '../i18n.js';
import { loadOfferings } from '../shell.js';

let root, q = '';

export async function render(el) {
  root = el;
  await loadOfferings(true);
  el.innerHTML = `<div class="page-head"><div><h1>${esc(t('Offerings'))}</h1><p>What the counter shows, in this order.</p></div>
      <button class="btn primary" type="button" id="add">${icon('plus')} ${esc(t('Add offering'))}</button></div>
    <div class="toolbar"><div class="search">${icon('search')}<input type="search" id="q" placeholder="${esc(t('Search'))}…" autocomplete="off"></div></div>
    <div id="list"></div>
    <section class="section"><h2>Deities <small>shown on slips, e.g. Ganapathi, Ayyappan</small></h2><div id="deities"></div></section>`;
  el.addEventListener('input', (e) => { if (e.target.id === 'q') { q = e.target.value.toLowerCase(); draw(); } });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'add') edit(null);
    if (b.dataset.edit) edit(state.offerings.find(o => o.id === +b.dataset.edit));
    if (b.dataset.move) move(+b.dataset.id, +b.dataset.move);
    if (b.id === 'adddeity') deity(null);
    if (b.dataset.deity) deity(state.deities.find(d => d.id === +b.dataset.deity));
  });
  draw(); drawDeities();
}

function draw() {
  const list = state.offerings.filter(o => !q || o.name.toLowerCase().includes(q) || (o.name_ml || '').includes(q));
  const dn = (id) => state.deities.find(d => d.id === id)?.name;
  $('#list', root).innerHTML = list.length ? `<div class="list">${list.map((o, i) => `<div class="li" style="grid-template-columns:auto 1fr auto">
      <span style="display:grid;gap:2px">${!q ? `<button class="icon-btn" style="width:32px;height:28px" type="button" data-move="-1" data-id="${o.id}" aria-label="Move ${esc(o.name)} up" ${i === 0 ? 'disabled' : ''}>▲</button><button class="icon-btn" style="width:32px;height:28px" type="button" data-move="1" data-id="${o.id}" aria-label="Move ${esc(o.name)} down" ${i === list.length - 1 ? 'disabled' : ''}>▼</button>` : ''}</span>
      <button type="button" data-edit="${o.id}" style="all:unset;cursor:pointer;min-width:0;display:grid;gap:2px">
        <span class="t1" ${o.active ? '' : 'style="opacity:.5"'}>${esc(o.name_ml || o.name)} ${o.name_ml ? `<span class="muted small">${esc(o.name)}</span>` : ''}</span>
        <span class="t2">${o.print_mode === 'separate' ? `<span class="pill brand">${esc(t('Own slip'))}</span> ` : ''}${dn(o.deity_id) ? esc(dn(o.deity_id)) + ' · ' : ''}${o.active ? `${o.uses} done` : 'Switched off'}</span></button>
      <span class="r" style="grid-column:3">${esc(money(o.price))}<button class="btn small ghost" type="button" data-edit="${o.id}">${icon('edit')} Edit</button></span></div>`).join('')}</div>`
    : `<div class="empty card"><span class="lamp"></span><p>${q ? 'No offering matches.' : 'No offerings yet. Add Archana, Pushpanjali, Ganapathi Homam…'}</p></div>`;
}
function drawDeities() {
  $('#deities', root).innerHTML = `<div class="row">${state.deities.map(d => `<button class="chip" type="button" data-deity="${d.id}">${esc(d.name_ml || d.name)}${d.name_ml ? ` <span class="muted small">${esc(d.name)}</span>` : ''}</button>`).join('')}
    <button class="chip" type="button" id="adddeity">${icon('plus')} Add deity</button></div>`;
}

async function move(id, dir) {
  const i = state.offerings.findIndex(o => o.id === id), j = i + dir;
  if (j < 0 || j >= state.offerings.length) return;
  [state.offerings[i], state.offerings[j]] = [state.offerings[j], state.offerings[i]];
  draw();
  root.querySelector(`[data-id="${id}"][data-move="${dir}"]`)?.focus();
  try { await post('/api/offerings/order', { ids: state.offerings.map(o => o.id) }); } catch (e) { toast(e.message, true); }
}

function edit(o) {
  const isNew = !o;
  o = o || { name: '', name_ml: '', price: 0, print_mode: 'combined', deity_id: null, category: '', needs_star: 1, active: 1 };
  const d = sheet({
    title: isNew ? t('Add offering') : o.name,
    body: `<form class="stack" id="of">
      <div class="grid2"><label>Name (English)<input name="name" required maxlength="160" value="${esc(o.name)}" placeholder="Ganapathi Homam"></label>
      <label>പേര് (മലയാളം)<input name="name_ml" lang="ml" maxlength="200" value="${esc(o.name_ml)}" placeholder="ഗണപതി ഹോമം"></label></div>
      <div class="grid2"><label>${esc(t('Price'))} (₹)<input name="price" type="number" inputmode="decimal" min="0" step="0.01" required value="${esc(rupees(o.price))}"></label>
      <label>Deity<select name="deity_id"><option value="">—</option>${state.deities.map(x => `<option value="${x.id}" ${x.id === o.deity_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label></div>
      <div class="stack" style="gap:6px"><p style="font-weight:600;color:var(--ink-2);font-size:.9rem">Slip</p>
        <div class="seg" role="radiogroup"><label><input type="radio" name="print_mode" value="combined" ${o.print_mode !== 'separate' ? 'checked' : ''}><span>With the family slip</span></label><label><input type="radio" name="print_mode" value="separate" ${o.print_mode === 'separate' ? 'checked' : ''}><span>${esc(t('Own slip'))}</span></label></div>
        <p class="muted small">Use “own slip” for offerings the priest needs a separate chit for, like Ganapathi Homam or Bhagavathi Seva.</p></div>
      <label class="check"><input type="checkbox" name="needs_star" ${o.needs_star ? 'checked' : ''}> <span>Ask for the star (nakshatram)</span></label>
      <label class="check"><input type="checkbox" name="active" ${o.active ? 'checked' : ''}> <span>Show at the counter</span></label>
    </form>`,
    foot: `${!isNew ? `<button class="btn danger" type="button" id="rm">${icon('trash')} ${o.uses ? 'Switch off' : 'Delete'}</button>` : ''}<button class="btn primary" type="button" id="sv">${esc(t('Save'))}</button>`,
  });
  const f = d.querySelector('#of');
  if (isNew) f.name.focus();
  const submit = async () => {
    if (!f.reportValidity()) return;
    const b = d.querySelector('#sv'); busy(b, true);
    const body = { name: f.name.value, name_ml: f.name_ml.value, price: f.price.value, print_mode: f.print_mode.value, deity_id: f.deity_id.value || null, needs_star: f.needs_star.checked, active: f.active.checked };
    try {
      const r = isNew ? await post('/api/offerings', body) : await put('/api/offerings/' + o.id, body);
      if (isNew) state.offerings.push(r.offering); else Object.assign(state.offerings.find(x => x.id === o.id), r.offering);
      d.close(); draw(); toast(t('Saved'));
    } catch (e) { toast(e.message, true); busy(b, false); }
  };
  d.querySelector('#sv').addEventListener('click', submit);
  f.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  d.querySelector('#rm')?.addEventListener('click', async () => {
    if (!await confirmSheet({ title: o.uses ? 'Switch off?' : 'Delete?', message: o.uses ? `${o.name} has been used before, so it is kept in the records and only hidden from the counter.` : `${o.name} will be removed.`, ok: o.uses ? 'Switch off' : 'Delete', danger: true })) return;
    try { await del('/api/offerings/' + o.id); await loadOfferings(true); d.close(); draw(); toast('Done.'); } catch (e) { toast(e.message, true); }
  });
}

function deity(x) {
  const isNew = !x; x = x || { name: '', name_ml: '' };
  const d = sheet({
    title: isNew ? 'Add deity' : x.name,
    body: `<form class="stack" id="df"><label>Name (English)<input name="name" required value="${esc(x.name)}" placeholder="Ganapathi"></label><label>പേര് (മലയാളം)<input name="name_ml" lang="ml" value="${esc(x.name_ml)}" placeholder="ഗണപതി"></label></form>`,
    foot: `${!isNew ? '<button class="btn danger" type="button" id="rm">Remove</button>' : ''}<button class="btn primary" type="button" id="sv">${esc(t('Save'))}</button>`,
  });
  const f = d.querySelector('#df'); f.name.focus();
  const save = async () => {
    if (!f.reportValidity()) return;
    try { const r = isNew ? await post('/api/deities', { name: f.name.value, name_ml: f.name_ml.value }) : await put('/api/deities/' + x.id, { name: f.name.value, name_ml: f.name_ml.value }); state.deities = r.deities; d.close(); drawDeities(); }
    catch (e) { toast(e.message, true); }
  };
  d.querySelector('#sv').addEventListener('click', save);
  f.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  d.querySelector('#rm')?.addEventListener('click', async () => { const r = await del('/api/deities/' + x.id); state.deities = r.deities; await loadOfferings(true); d.close(); drawDeities(); draw(); });
}
