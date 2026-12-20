// The counter: puja date → names and stars → offerings → collect → slip.
import { state, get, post } from '../api.js';
import { $, $$, esc, money, rupees, icon, sheet, toast, busy, can, today, addDays, niceDate, isTouch, confirmSheet } from '../ui.js';
import { t, STARS, starLabel, findStars, offName, lang } from '../i18n.js';
import { loadOfferings } from '../shell.js';
import { printReceipt, slipCount, receiptText, waLink, qrSvg, upiLink, openWhatsApp } from '../print.js';
import { newRef, add as outboxAdd } from '../outbox.js';

const KEY = 'tc-cart-' + location.host;
// Amount adjustment on the receipt being collected: + an earlier balance, - a reduction (paise), with a reason.
let adj = { paise: 0, note: '' };
let cart, root, q = '', recallTimer, keyHandler;

const newPerson = () => ({ key: Math.random().toString(36).slice(2, 9), name: '', star: 0, items: [] });
// Two ways to fill a booking: 'all' = pick offerings once, every name gets them (groups and families);
// 'each' = every name has its own offerings. The choice is remembered on this device.
const modePref = () => { try { return localStorage.getItem('tc-cmode') === 'each' ? 'each' : 'all'; } catch (e) { return 'all'; } };
function fresh() { return { date: today(), phone: '', people: [newPerson()], active: 0, mode: modePref(), shared: [], ref: newRef() }; }
const eligible = (p) => !!(p.name.trim() || p.star || cart.people.length === 1);
function sync() { if (cart.mode === 'all') cart.people.forEach(p => { p.items = eligible(p) ? cart.shared.map(i => ({ ...i })) : []; }); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
function load() {
  try { const c = JSON.parse(localStorage.getItem(KEY) || sessionStorage.getItem(KEY)); if (c?.people?.length) { if (c.date < today()) c.date = today(); c.mode ||= 'each'; c.shared ||= []; c.ref ||= newRef(); return c; } } catch (e) {}
  return fresh();
}
const P = () => cart.people[cart.active];
const itemCount = () => cart.people.reduce((a, p) => a + p.items.reduce((b, i) => b + i.qty, 0), 0);
const total = () => cart.people.reduce((a, p) => a + p.items.reduce((b, i) => b + i.qty * i.price, 0), 0);
const L = (en) => lang() === 'ml' ? `${t(en)}` : en;

export async function render(el) {
  root = el;
  cart = load();
  await loadOfferings();
  el.innerHTML = `
  <div class="counter">
    <section class="c-family" aria-label="Devotees">
      <p class="eyebrow" id="pdl" style="text-transform:none;letter-spacing:0;font-size:.85rem"></p>
      <div class="c-dates" role="group" aria-label="${esc(t('Puja date'))}" id="dates"></div>
      <div class="c-phone">
        <label class="sr" for="cphone">${esc(t('Phone'))}</label>
        <div class="search">${icon('whatsapp')}<input id="cphone" type="tel" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="${esc(t('Phone'))} (${esc(t('optional'))})" value="${esc(cart.phone)}"></div>
        <div class="recall" id="recall" aria-live="polite"></div>
      </div>
      <div class="seg c-mode" role="group" aria-label="How to add offerings" id="cmode"></div>
      <div id="shared"></div>
      <div id="people" class="stack" style="gap:10px"></div>
      <button class="btn block" type="button" id="addp2">${icon('plus')} ${esc(t('Add another name'))}</button>
      <div class="c-cartfoot">
        <p class="c-total"><span>${esc(t('Total'))} <span class="muted small" id="cnt2"></span></span><strong id="tot2"></strong></p>
        <button class="btn primary big block" type="button" id="collect2">${esc(t('Collect'))} <kbd class="muted small" style="font:inherit;opacity:.7">Ctrl ↵</kbd></button>
      </div>
    </section>
    <section class="c-offerings" aria-label="${esc(t('Offerings'))}">
      <div class="c-off-head"><h2 id="offhead"></h2></div>
      <div class="search">${icon('search')}<input id="osearch" type="search" placeholder="${esc(t('Search offerings'))}" autocomplete="off" enterkeyhint="done" aria-describedby="offhead"></div>
      <div class="tiles" id="tiles"></div>
    </section>
  </div>
  <div class="spacer"></div>
  <div class="c-bar">
    <button class="btn" type="button" id="addp" aria-label="${esc(t('Add another name'))}">${icon('plus')}<span>${esc(t('Name'))}</span></button>
    <button class="btn primary" type="button" id="collect"><span class="l"><span class="sum" id="tot"></span><span class="cnt" id="cnt"></span></span><span class="go">${esc(t('Collect'))} →</span></button>
  </div>`;
  drawDates(); drawMode(); drawShared(); drawPeople(); drawTiles(); drawTotals();
  wire();
  focusName();
}
export function destroy() { document.removeEventListener('keydown', keyHandler); }

function focusName() {
  if (isTouch()) return;
  const i = $(`[data-name="${cart.active}"]`, root);
  i?.focus();
}

function drawDates() {
  const d = cart.date, t0 = today(), t1 = addDays(t0, 1);
  const other = d !== t0 && d !== t1;
  $('#dates', root).innerHTML = `
    <button class="chip" type="button" data-date="${t0}" aria-pressed="${d === t0}">${esc(t('Today'))}</button>
    <button class="chip" type="button" data-date="${t1}" aria-pressed="${d === t1}">${esc(t('Tomorrow'))}</button>
    <span class="chip date-pick" ${other ? 'aria-pressed="true"' : ''} style="${other ? 'background:var(--ink);color:#fff;border-color:var(--ink)' : ''}">${icon('today')}<span>${other ? esc(niceDate(d)) : esc(t('Other day'))}</span><input type="date" min="${t0}" value="${d}" aria-label="${esc(t('Puja date'))}"></span>
`;
  $('#pdl', root).innerHTML = `${esc(t('Puja date'))} · <b>${esc(niceDate(d, { weekday: 'long', day: 'numeric', month: 'short' }))}</b>`;
}

function drawMode() {
  const m = cart.mode;
  $('#cmode', root).innerHTML = `<button type="button" data-mode="all" aria-pressed="${m === 'all'}">${esc(t('Same for all names'))}</button><button type="button" data-mode="each" aria-pressed="${m === 'each'}">${esc(t('Different for each'))}</button>`;
  root.querySelector('.counter')?.classList.toggle('mode-all', m === 'all');
}
function namedCount() { return cart.people.filter(p => p.items.length).length; }
function drawShared() {
  const box = $('#shared', root);
  if (cart.mode !== 'all') { box.innerHTML = ''; return; }
  const n = namedCount(), each = cart.shared.reduce((a, i) => a + i.qty * i.price, 0);
  const items = cart.shared.map((it, j) => `<div class="p-item"><span class="nm">${esc(it.name_ml || it.name)}${it.name_ml ? `<small>${esc(it.name)}</small>` : ''}${it.print_mode === 'separate' ? `<small style="color:var(--accent)">${esc(t('Own slip'))}</small>` : ''}</span>
    <span class="stepper"><button type="button" data-sdec="${j}" aria-label="One less ${esc(it.name)}">−</button><span aria-label="Quantity">${it.qty}</span><button type="button" data-sinc="${j}" aria-label="One more ${esc(it.name)}">+</button></span>
    <span class="amt">${esc(money(it.qty * it.price))}</span></div>`).join('');
  box.innerHTML = `<section class="shared-card" aria-label="${esc(t('For every name'))}">
    <p class="eyebrow">${esc(t('For every name'))}</p>
    ${items ? `<div class="p-items">${items}</div><p class="shared-sum"><span>${esc(money(each))} × ${n} ${esc(t('names'))}</span><strong>${esc(money(each * n))}</strong></p>`
      : `<p class="muted small">${esc(t('Tap offerings once. Every name you add gets them.'))}</p>`}
  </section>`;
}

function drawPeople() {
  const box = $('#people', root);
  box.innerHTML = cart.people.map((p, i) => {
    const active = i === cart.active;
    const items = p.items.map((it, j) => `<div class="p-item"><span class="nm">${esc(it.name_ml || it.name)}${it.name_ml ? `<small>${esc(it.name)}</small>` : ''}${it.print_mode === 'separate' ? `<small style="color:var(--accent)">${esc(t('Own slip'))}</small>` : ''}</span>
      <span class="stepper"><button type="button" data-dec="${i}:${j}" aria-label="One less ${esc(it.name)}">−</button><span aria-label="Quantity">${it.qty}</span><button type="button" data-inc="${i}:${j}" aria-label="One more ${esc(it.name)}">+</button></span>
      <span class="amt">${esc(money(it.qty * it.price))}</span></div>`).join('');
    return `<article class="person ${active ? 'active' : ''}" data-person="${i}" aria-label="Name ${i + 1}">
      <div class="person-row"><span class="person-no" aria-hidden="true">${i + 1}</span>
        <input class="p-name" data-name="${i}" value="${esc(p.name)}" placeholder="${esc(t('Name'))}" autocomplete="off" autocapitalize="words" enterkeyhint="next" aria-label="${esc(t('Name'))} ${i + 1}">
        ${cart.people.length > 1 ? `<button class="icon-btn" type="button" data-remove="${i}" aria-label="${esc(t('Remove'))} ${esc(p.name || 'name ' + (i + 1))}">${icon('close')}</button>` : '<span></span>'}
      </div>
      <button class="star-btn ${p.star ? 'set' : ''}" type="button" data-star="${i}">
        ${p.star ? `<span><span class="ml" lang="ml">${esc(STARS[p.star][0])}</span> <span class="en">${esc(STARS[p.star][1])}</span></span>` : `<span class="muted">${esc(t('Choose star'))}${lang() === 'ml' ? ' <span class="en">Star</span>' : ''}</span>`}
        <span class="muted small">${p.star ? 'Change' : '⌄'}</span></button>
      ${cart.mode === 'all' ? '' : items ? `<div class="p-items">${items}</div>` : (active ? `<p class="muted small" style="padding:0 4px">Tap offerings to add them for ${esc(p.name || 'this name')}.</p>` : '')}
      ${!active && cart.mode !== 'all' ? `<button class="btn small ghost" type="button" data-activate="${i}" style="justify-self:start">Add offerings for ${esc(p.name || 'name ' + (i + 1))}</button>` : ''}
    </article>`;
  }).join('');
}

function visibleOfferings() {
  const all = (state.offerings || []).filter(o => o.active);
  const s = q.trim().toLowerCase();
  const list = s ? all.filter(o => o.name.toLowerCase().includes(s) || (o.name_ml || '').includes(s) || (o.category || '').toLowerCase().includes(s)) : all;
  return list;
}
function drawTiles() {
  const p = P(), all = cart.mode === 'all';
  $('#offhead', root).innerHTML = all ? `${esc(t('Offerings for'))} <b>${esc(t('all names'))}</b>${cart.people.length > 1 ? ` <span class="muted">(${namedCount()})</span>` : ''}` : `${esc(t('Offerings for'))} <b>${esc(p.name || `${t('Name')} ${cart.active + 1}`)}</b>`;
  const list = visibleOfferings();
  const src = all ? cart.shared : p.items;
  const qty = (o) => src.find(i => i.offering_id === o.id)?.qty || 0;
  $('#tiles', root).innerHTML = list.map(o => {
    const n = qty(o);
    return `<button class="tile ${n ? 'on' : ''}" type="button" data-off="${o.id}" aria-label="${esc(o.name)}, ${esc(money(o.price))}${n ? ', ' + n + ' added' : ''}">
      <span>${o.name_ml ? `<span class="ml" lang="ml" style="display:block">${esc(o.name_ml)}</span><span class="en">${esc(o.name)}</span>` : `<span class="ml">${esc(o.name)}</span>`}</span>
      <span class="pr">${esc(money(o.price))}</span>
      ${o.print_mode === 'separate' ? `<span class="tag">${esc(t('Own slip'))}</span>` : ''}
      ${n ? `<span class="qty">${n}</span>` : ''}</button>`;
  }).join('') + `<button class="tile add" type="button" id="custom">${icon('plus')}<span>${esc(t('Other offering'))}</span></button>`
    + (!(state.offerings || []).some(o => o.active) && !q ? `<div class="setup-note"><p><strong>No offerings yet.</strong> A new temple starts empty.</p>${can('manager') ? `<p class="muted small">Add Archana, Pushpanjali and your other offerings with their prices once, and they appear here as tiles.</p><a class="btn primary small" href="/offerings" data-link>Add offerings</a>` : '<p class="muted small">Ask your manager or custodian to add the offerings list.</p>'}</div>` : '')
    + (!list.length && q ? `<p class="muted" style="grid-column:1/-1">No offering called “${esc(q)}”. Use <b>${esc(t('Other offering'))}</b> to add it.</p>` : '');
}
function drawTotals() {
  const n = itemCount(), names = cart.people.filter(p => p.items.length).length;
  const txt = n ? `${names} ${t('names')} · ${n} ${t('offerings')}` : '';
  $('#cnt', root).textContent = txt; $('#cnt2', root).textContent = txt ? `· ${txt}` : '';
  $('#tot', root).textContent = money(total()); $('#tot2', root).textContent = money(total());
  $('#collect', root).disabled = !n; $('#collect2', root).disabled = !n;
}
function refresh(people = true) { sync(); drawMode(); drawShared(); if (people) drawPeople(); drawTiles(); drawTotals(); save(); }
function setMode(m) {
  if (m === cart.mode) return;
  const apply = (shared) => { cart.mode = m; if (shared) cart.shared = shared; try { localStorage.setItem('tc-cmode', m); } catch (e) {} refresh(); };
  if (m === 'each') return apply(); // every name keeps the offerings it has now
  const withItems = cart.people.filter(p => p.items.length);
  const base = (P().items.length ? P() : withItems[0])?.items || [];
  const sig = (p) => JSON.stringify(p.items.map(i => [i.offering_id, i.name, i.qty]));
  if (withItems.length > 1 && withItems.some(p => sig(p) !== sig(withItems[0]))) {
    confirmSheet({ title: t('Same for all names'), message: `The names have different offerings now. Use the offerings of ${P().name || 'this name'} for every name?`, ok: 'Use for all' }).then(ok => ok && apply(base.map(i => ({ ...i }))));
    return;
  }
  apply(base.map(i => ({ ...i })));
}

function addOffering(o, custom = null) {
  const p = cart.mode === 'all' ? { items: cart.shared } : P();
  const ex = custom ? p.items.find(i => !i.offering_id && i.name === custom.name && i.price === custom.price) : p.items.find(i => i.offering_id === o.id);
  if (ex) ex.qty = Math.min(999, ex.qty + 1);
  else p.items.push(custom ? { offering_id: null, name: custom.name, name_ml: '', price: custom.price, qty: 1, print_mode: custom.print_mode } : { offering_id: o.id, name: o.name, name_ml: o.name_ml, price: o.price, qty: 1, print_mode: o.print_mode });
  if (navigator.vibrate && isTouch()) navigator.vibrate(8);
  refresh();
}
function addPerson() {
  const last = P();
  if (!last.name.trim() && !last.items.length) { focusName(); $(`[data-name="${cart.active}"]`, root)?.focus(); return; }
  cart.people.push(newPerson()); cart.active = cart.people.length - 1;
  refresh();
  const inp = $(`[data-name="${cart.active}"]`, root);
  inp?.focus(); inp?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function wire() {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button, [data-date]');
    if (!b) return;
    if (b.dataset.date) { cart.date = b.dataset.date; drawDates(); save(); return; }
    if (b.dataset.mode) return setMode(b.dataset.mode);
    if (b.dataset.sinc !== undefined || b.dataset.sdec !== undefined) {
      const j = +(b.dataset.sinc ?? b.dataset.sdec); const it = cart.shared[j];
      it.qty += b.dataset.sinc !== undefined ? 1 : -1; if (it.qty <= 0) cart.shared.splice(j, 1);
      refresh(); return;
    }
    if (b.dataset.off) { const o = state.offerings.find(x => x.id === +b.dataset.off); if (o) addOffering(o); return; }
    if (b.id === 'custom') return customSheet();
    if (b.dataset.star !== undefined) { cart.active = +b.dataset.star; refresh(); return starSheet(cart.active); }
    if (b.dataset.remove !== undefined) { cart.people.splice(+b.dataset.remove, 1); cart.active = Math.min(cart.active, cart.people.length - 1); refresh(); return; }
    if (b.dataset.activate !== undefined) { cart.active = +b.dataset.activate; refresh(); if (!isTouch()) $('#osearch', root).focus(); else $('.c-offerings', root).scrollIntoView({ behavior: 'smooth' }); return; }
    if (b.dataset.inc || b.dataset.dec) {
      const [i, j] = (b.dataset.inc || b.dataset.dec).split(':').map(Number);
      const it = cart.people[i].items[j];
      it.qty += b.dataset.inc ? 1 : -1;
      if (it.qty <= 0) cart.people[i].items.splice(j, 1);
      refresh(); return;
    }
    if (b.id === 'addp' || b.id === 'addp2') return addPerson();
    if (b.id === 'collect' || b.id === 'collect2') return collect();
    if (b.dataset.recall) {
      const [name, star] = JSON.parse(b.dataset.recall);
      const p = P();
      if (!p.name.trim() && !p.items.length) { p.name = name; p.star = star; }
      else { cart.people.push({ ...newPerson(), name, star }); cart.active = cart.people.length - 1; }
      b.remove(); refresh(); return;
    }
  });
  root.addEventListener('focusin', (e) => {
    const n = e.target.dataset?.name;
    if (n !== undefined && +n !== cart.active) { cart.active = +n; $$('.person', root).forEach(a => a.classList.toggle('active', +a.dataset.person === cart.active)); $$('.person-no', root); drawTiles(); save(); }
  });
  root.addEventListener('input', (e) => {
    const n = e.target.dataset?.name;
    if (n !== undefined) {
      cart.people[+n].name = e.target.value;
      if (cart.mode === 'all') { sync(); drawShared(); drawTiles(); drawTotals(); }
      else $('#offhead b', root).textContent = e.target.value || `${t('Name')} ${+n + 1}`;
      save();
    }
    if (e.target.id === 'osearch') { q = e.target.value; drawTiles(); }
    if (e.target.id === 'cphone') { cart.phone = e.target.value; save(); clearTimeout(recallTimer); recallTimer = setTimeout(recall, 350); }
    if (e.target.type === 'date' && e.target.value) { cart.date = e.target.value < today() ? today() : e.target.value; drawDates(); save(); }
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset?.name !== undefined) { e.preventDefault(); starSheet(+e.target.dataset.name); }
    if (e.key === 'Enter' && e.target.id === 'osearch') {
      e.preventDefault();
      const first = visibleOfferings()[0];
      if (first && q) { addOffering(first); e.target.value = ''; q = ''; drawTiles(); }
    }
  });
  keyHandler = (e) => {
    if (document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (itemCount()) collect(); }
    if (e.altKey && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); addPerson(); }
  };
  document.addEventListener('keydown', keyHandler);
}

async function recall() {
  const ph = cart.phone.replace(/\D/g, '');
  const box = $('#recall', root);
  if (ph.length < 10) { box.innerHTML = ''; return; }
  try {
    const r = await get('/api/people?phone=' + ph);
    const have = new Set(cart.people.map(p => p.name.trim().toLowerCase()));
    const list = r.people.filter(p => !have.has(p.name.toLowerCase()));
    box.innerHTML = list.length ? `<span class="muted small" style="width:100%">${esc(t('Earlier names for this number'))}:</span>` + list.map(p => `<button type="button" data-recall='${esc(JSON.stringify([p.name, p.star]))}'>+ ${esc(p.name)}${p.star ? ' · ' + esc(STARS[p.star][lang() === 'ml' ? 0 : 1]) : ''}</button>`).join('') : '';
  } catch (e) { box.innerHTML = ''; }
}

function starSheet(i) {
  const p = cart.people[i];
  const d = sheet({
    title: `${t('Star')} · ${p.name || t('Name') + ' ' + (i + 1)}`,
    body: `<div class="stack" style="gap:12px"><div class="search">${icon('search')}<input id="sq" placeholder="${esc(t('Type to find a star'))} (ash, രോഹി…)" autocomplete="off" enterkeyhint="done"></div>
      <div class="stars" id="sl" role="listbox" aria-label="Stars"></div></div>`,
  });
  const sq = d.querySelector('#sq'), sl = d.querySelector('#sl');
  const draw = () => {
    const list = findStars(sq.value);
    sl.innerHTML = list.map((n, k) => `<button class="star ${k === 0 && sq.value ? 'first' : ''}" type="button" role="option" data-s="${n}" aria-pressed="${p.star === n}"><span class="ml" lang="ml">${esc(STARS[n][0])}</span><span class="en">${esc(STARS[n][1])}</span></button>`).join('')
      + (!sq.value ? `<button class="star none" type="button" data-s="0">${esc(t('No star'))}</button>` : '');
  };
  draw();
  const pick = (n) => {
    p.star = n; d.close(); refresh();
    if (isTouch()) return;
    // Group entry: offerings are already chosen, so go straight to the next name.
    if (cart.mode === 'all' && cart.shared.length && i === cart.people.length - 1 && p.name.trim()) addPerson();
    else $('#osearch', root)?.focus();
  };
  sq.addEventListener('input', draw);
  sq.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const f = findStars(sq.value)[0]; if (f) pick(f); } });
  sl.addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) pick(+b.dataset.s); });
  if (!isTouch()) sq.focus(); else sl.querySelector('[aria-pressed=true], .star')?.focus({ preventScroll: true });
}

function customSheet() {
  const d = sheet({
    title: t('Other offering'),
    body: `<form class="stack" id="cf"><label>Offering name<input name="name" required maxlength="160" autocomplete="off" placeholder="e.g. Thulabharam"></label>
      <label>${esc(t('Price'))} (₹)<input name="price" type="number" inputmode="decimal" min="0" step="0.01" required></label>
      <label class="check"><input type="checkbox" name="sep"> <span>${esc(t('Own slip'))}: print this on a separate slip</span></label>
      ${can('manager') ? '<label class="check"><input type="checkbox" name="keep" checked> <span>Save it to the offerings list for next time</span></label>' : '<p class="muted small">Used for this receipt only. A manager can add it to the list.</p>'}
      <button class="btn primary">Add for ${esc(P().name || 'this name')}</button></form>`,
  });
  const f = d.querySelector('#cf');
  f.name.focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = f.name.value.trim(), price = Math.round(parseFloat(f.price.value || '0') * 100);
    if (!name || !(price >= 0)) return;
    const mode = f.sep.checked ? 'separate' : 'combined';
    if (f.keep?.checked) {
      const b = f.querySelector('button'); busy(b, true);
      try {
        const r = await post('/api/offerings', { name, price: price / 100, print_mode: mode });
        state.offerings.push(r.offering); d.close(); addOffering(r.offering); toast(`${name} added to the list.`);
      } catch (ex) { toast(ex.message, true); busy(b, false); }
      return;
    }
    d.close(); addOffering(null, { name, price, print_mode: mode });
  });
}

// ---------- collect ----------
function payload(method, paid) {
  return {
    puja_date: cart.date, phone: cart.phone, method, paid, client_ref: cart.ref,
    ...(adj.paise ? { adjust: (adj.paise / 100).toFixed(2), adjust_note: adj.note.trim() } : {}),
    people: cart.people.filter(p => p.items.length).map(p => ({ name: p.name.trim(), star: p.star, items: p.items.map(i => i.offering_id ? { offering_id: i.offering_id, qty: i.qty } : { name: i.name, price: i.price / 100, qty: i.qty, print_mode: i.print_mode }) })),
  };
}
function collect() {
  const people = cart.people.filter(p => p.items.length);
  const noName = cart.people.findIndex(p => p.items.length && !p.name.trim());
  if (noName >= 0) { cart.active = noName; refresh(); toast(`Please type name ${noName + 1}.`, true); $(`[data-name="${noName}"]`, root)?.focus(); return; }
  if (!people.length) return;
  const pay = state.temple.settings.payments;
  const methods = pay.methods.filter(m => m !== 'upi' || pay.upi_vpa);
  if (pay.upi_vpa || pay.razorpay_on) methods.push('online');
  const label = { cash: t('Cash'), upi: 'UPI', card: t('Card'), online: t('Pay link') };
  const draft = { people: people.map(p => ({ ...p, items: p.items.map(i => ({ ...i, amount: i.qty * i.price })) })) };
  const sum = total();
  adj = { paise: 0, note: '' };
  const fin = () => sum + adj.paise;
  let method = 'cash', mode = 'smart';
  const d = sheet({
    title: `${t('Collect')} · ${niceDate(cart.date)}`,
    body: `<div id="co">
      <div class="co-sum">${people.map(p => `<div class="co-person"><p>${esc(p.name)}${p.star ? ` <span class="muted small" lang="ml">· ${esc(starLabel(p.star, lang() === 'ml' ? 'ml' : 'en'))}</span>` : ''}</p>
        <ul>${p.items.map(i => `<li><span>${esc(offName(i))}${i.qty > 1 ? ' × ' + i.qty : ''}</span><span class="num">${esc(money(i.qty * i.price))}</span></li>`).join('')}</ul></div>`).join('')}</div>
      <div class="co-adj" id="adj">
        <button type="button" class="btn ghost small" id="adjt" aria-expanded="false">± ${esc(t('Adjust amount'))}</button>
        <div id="adjbox" class="stack" hidden style="gap:8px;margin-top:8px">
          <div class="seg" role="group" aria-label="${esc(t('Adjust amount'))}"><button type="button" data-as="1" aria-pressed="true">+ ${esc(t('Add'))} <span class="muted small">${esc(t('earlier balance'))}</span></button><button type="button" data-as="-1" aria-pressed="false">− ${esc(t('Reduce'))}</button></div>
          <div class="grid2"><label>${esc(t('Amount'))} (₹)<input id="adja" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0"></label>
            <label>${esc(t('Reason'))} <span class="hint">${esc(t('shown on the receipt'))}</span><input id="adjn" maxlength="120" autocomplete="off" placeholder="${esc(t('e.g. last balance'))}"></label></div>
          <div class="row" style="gap:6px">${['Last balance', 'Paid extra last time', 'Rounded off', 'Concession'].map(x => `<button type="button" class="chip" data-an="${esc(x)}">${esc(t(x))}</button>`).join('')}</div>
        </div></div>
      <p class="co-total"><span>${esc(t('Total'))}</span><strong id="cotot">${esc(money(sum))}</strong></p>
      <p class="muted small" id="coadjl" hidden></p>
      <div class="co-sec"><p>${esc(t('Payment'))}</p><div class="seg" role="group" aria-label="${esc(t('Payment'))}">${methods.map(m => `<button type="button" data-m="${m}" aria-pressed="${m === method}">${esc(label[m])}</button>`).join('')}</div>
        <div id="mext"></div></div>
      <div class="co-sec"><p>${esc(t('How to print'))}</p><div class="seg" role="group" aria-label="${esc(t('How to print'))}">
        ${['smart', 'one', 'person'].map(m => `<button type="button" data-pm="${m}" aria-pressed="${m === mode}">${esc(t({ smart: 'Smart', one: 'One slip', person: 'Per name' }[m]))} <span class="muted small">${slipCount(draft, m)}</span></button>`).join('')}</div>
        <p class="muted small" id="pmh"></p></div>
    </div>`,
    foot: `<div id="cofoot" style="display:contents"></div>`,
    wide: false,
  });
  const ext = d.querySelector('#mext'), foot = d.querySelector('#cofoot'), pmh = d.querySelector('#pmh');
  const hints = { smart: 'Offerings marked “own slip” (like Ganapathi Homam) print on their own slip; the rest of the family on one slip.', one: 'Everything on one slip.', person: 'One slip for each name.' };
  const drawExt = () => {
    pmh.textContent = `${hints[mode]} ${slipCount(draft, mode)} slip${slipCount(draft, mode) > 1 ? 's' : ''}.`;
    const phoneField = `<label style="margin-top:8px">${esc(t('Phone'))} ${method === 'online' ? '' : `<span class="hint">(${esc(t('optional'))}, for WhatsApp)</span>`}<input id="cop" type="tel" inputmode="numeric" maxlength="14" value="${esc(cart.phone)}" placeholder="98xxxxxxxx"></label>`;
    if (method === 'upi') {
      const link = upiLink(fin(), 'Temple offering');
      ext.innerHTML = `<div class="upi-box" style="margin-top:8px">${qrSvg(link, 'UPI QR code')}<p><strong>${esc(money(fin()))}</strong> · ${esc(state.temple.settings.payments.upi_vpa)}</p><p class="muted small">Ask the devotee to scan and pay. Tap “${esc(t('Payment received'))}” once the money shows on your phone.</p></div>${phoneField}`;
      foot.innerHTML = `<button class="btn" type="button" data-act="pending">${esc(t('Save as not paid'))}</button><button class="btn primary" type="button" data-act="print" data-paid="1">${icon('check')} ${esc(t('Payment received'))}</button>`;
    } else if (method === 'online') {
      ext.innerHTML = `<p class="muted small" style="margin-top:8px">The receipt is saved as not paid. The devotee gets a link on WhatsApp to check the details and pay online.</p>${phoneField}`;
      foot.innerHTML = `<button class="btn primary block" type="button" data-act="wa">${icon('whatsapp')} Save and send link</button>`;
    } else {
      ext.innerHTML = phoneField;
      foot.innerHTML = `<button class="btn" type="button" data-act="save">${esc(t('Save only'))}</button><button class="btn" type="button" data-act="wa">${icon('whatsapp')} WhatsApp</button><button class="btn primary" type="button" data-act="print">${icon('print')} ${esc(t('Print'))}</button>`;
    }
    d.querySelector('#cop').addEventListener('input', (e) => { cart.phone = e.target.value; save(); });
  };
  drawExt();
  let adjSign = 1;
  const drawAdj = () => {
    const a = Math.round((parseFloat(d.querySelector('#adja').value) || 0) * 100);
    adj = { paise: adjSign * Math.max(0, a), note: d.querySelector('#adjn').value };
    d.querySelector('#cotot').textContent = money(fin());
    const l = d.querySelector('#coadjl'); l.hidden = !adj.paise;
    l.textContent = adj.paise ? `${t('Offerings')} ${money(sum)} ${adj.paise > 0 ? '+' : '−'} ${money(Math.abs(adj.paise))}${adj.note.trim() ? ' (' + adj.note.trim() + ')' : ''}` : '';
    if (method === 'upi') drawExt();
  };
  d.querySelector('#adja').addEventListener('input', drawAdj);
  d.querySelector('#adjn').addEventListener('input', drawAdj);
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'adjt') { const box = d.querySelector('#adjbox'); box.hidden = !box.hidden; b.setAttribute('aria-expanded', !box.hidden); if (!box.hidden) d.querySelector('#adja').focus(); return; }
    if (b.dataset.as) { adjSign = +b.dataset.as; d.querySelectorAll('[data-as]').forEach(x => x.setAttribute('aria-pressed', x === b)); drawAdj(); return; }
    if (b.dataset.an) { const n = d.querySelector('#adjn'); n.value = t(b.dataset.an); drawAdj(); return; }
    if (b.dataset.m) { method = b.dataset.m; d.querySelectorAll('[data-m]').forEach(x => x.setAttribute('aria-pressed', x === b)); drawExt(); return; }
    if (b.dataset.pm) { mode = b.dataset.pm; d.querySelectorAll('[data-pm]').forEach(x => x.setAttribute('aria-pressed', x === b)); drawExt(); return; }
    if (b.dataset.act) {
      const act = b.dataset.act;
      const paid = method === 'upi' ? !!b.dataset.paid : true;
      if (adj.paise && !adj.note.trim()) { toast(t('Please write why the amount is adjusted.'), true); d.querySelector('#adjn').focus(); return; }
      if (fin() < 0) { toast(t('The reduction cannot be more than the total.'), true); d.querySelector('#adja').focus(); return; }
      if (method === 'online' && cart.phone.replace(/\D/g, '').length < 10) { toast('Add the phone number to send the link.', true); d.querySelector('#cop')?.focus(); return; }
      const win = act === 'wa' && !state.demo ? window.open('', '_blank') : null;
      busy(b, true);
      try {
        const r = await post('/api/receipts', payload(method, paid));
        state.offerings.forEach(o => { const n = cart.people.reduce((a, p) => a + (p.items.find(i => i.offering_id === o.id)?.qty || 0), 0); o.uses += n; });
        if (act === 'print') printReceipt(r.receipt, mode);
        const ph = r.receipt.phone || cart.phone;
        if (win) win.location.href = waLink(receiptText(r.receipt), ph);
        done(d, r.receipt, mode);
        if (act === 'wa' && state.demo) openWhatsApp(receiptText(r.receipt), ph);
      } catch (ex) {
        win?.close();
        // No internet (or the server did not answer): keep it on this device and send it later.
        if (state.sb && (ex.status === 0 || ex.status >= 500)) { savedOffline(d, method, paid); return; }
        toast(ex.message, true); busy(b, false);
      }
    }
  });
}

function savedOffline(d, method, paid) {
  const body = payload(method, paid);
  const total = cart.people.reduce((a, p) => a + p.items.reduce((x, i) => x + i.qty * i.price, 0), 0) + adj.paise;
  outboxAdd(body, { names: body.people.map(p => p.name || '—').join(', '), total, date: cart.date });
  state.offerings.forEach(o => { const n = cart.people.reduce((a, p) => a + (p.items.find(i => i.offering_id === o.id)?.qty || 0), 0); o.uses += n; });
  cart = fresh(); save(); q = '';
  $('#cphone', root).value = ''; $('#recall', root).innerHTML = ''; $('#osearch', root).value = '';
  drawDates(); refresh();
  d.querySelector('.sheet-head h2').textContent = t('Saved on this device ✓');
  d.querySelector('.sheet-body').innerHTML = `<div class="done-view"><div class="slip-anim" aria-hidden="true"><i></i></div>
    <p class="eyebrow">${esc(t('No internet'))}</p><p class="code" style="font-size:1.4rem">${esc(money(total))}</p>
    <p>The receipt is kept safely on this device and will be sent by itself when the internet is back. Reloading or closing the app does not lose it.</p>
    <p class="muted small">The receipt number, print and WhatsApp come once it is sent: open <b>Receipts</b> then. The pill at the bottom shows how many are waiting.</p></div>`;
  d.querySelector('.sheet-foot').innerHTML = `<button class="btn primary big block" type="button" data-close>${esc(t('Next devotee'))} →</button>`;
  d.querySelector('.sheet-foot .btn').focus();
}

function done(d, r, mode) {
  const phone = r.phone;
  cart = fresh(); save(); q = '';
  $('#cphone', root).value = ''; $('#recall', root).innerHTML = ''; $('#osearch', root).value = '';
  drawDates(); refresh();
  d.querySelector('.sheet-head h2').textContent = `${t('Saved')} ✓`;
  d.querySelector('.sheet-body').innerHTML = `<div class="done-view"><div class="slip-anim" aria-hidden="true"><i></i></div>
    <p class="eyebrow">${esc(t('Receipt'))}</p><p class="code">${esc(r.code)}</p>
    <p class="muted">${esc(money(r.total))} · ${r.pay_status === 'paid' ? esc(t('Paid')) : esc(t('Not paid'))} · ${esc(niceDate(r.puja_date))}</p>
    <div class="actions-grid">
      <button class="btn" type="button" data-d="print">${icon('print')} ${esc(t('Reprint'))}</button>
      <button class="btn" type="button" data-d="wa">${icon('whatsapp')} WhatsApp</button>
      <button class="btn" type="button" data-d="verify" style="grid-column:1/-1">${icon('check')} ${esc(t('Send to verify'))}</button>
    </div></div>`;
  d.querySelector('.sheet-foot').innerHTML = `<button class="btn primary big block" type="button" data-close>${esc(t('Next devotee'))} →</button>`;
  d.querySelector('.sheet-body').addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    if (b.dataset.d === 'print') printReceipt(r, mode);
    if (b.dataset.d === 'wa') openWhatsApp(receiptText(r), phone);
    if (b.dataset.d === 'verify') openWhatsApp(receiptText(r, { verify: true }), phone);
  });
  d.querySelector('.sheet-foot .btn').focus();
}
