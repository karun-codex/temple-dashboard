// The counter: puja date → names and stars → offerings → collect → slip.
import { state, get, post } from '../api.js';
import { $, $$, esc, money, rupees, icon, sheet, toast, busy, can, today, addDays, niceDate, isTouch, confirmSheet } from '../ui.js';
import { t, STARS, starLabel, findStars, offName, lang } from '../i18n.js';
import { loadOfferings } from '../shell.js';
import { printReceipt, slipCount, printModes, receiptText, waLink, qrSvg, upiLink, openWhatsApp } from '../print.js';
import { newRef, add as outboxAdd } from '../outbox.js';

const KEY = 'tc-cart-' + location.host;
// Amount adjustment on the receipt being collected: + an earlier balance, - a reduction (paise), with a reason.
let adj = { paise: 0, note: '' };
let cart, root, q = '', recallTimer, keyHandler;

const newPerson = () => ({ key: Math.random().toString(36).slice(2, 9), name: '', star: 0, items: [] });
// Offerings tapped go to everyone on the receipt (cart.shared). A name can also have its own extra offerings
// (person.items): tap "+ Only for this name", then the offering. target = -1 (everyone) or the name's index.
function fresh() { return { date: today(), phone: '', people: [newPerson()], active: 0, target: -1, shared: [], ref: newRef() }; }
const nkey = (p) => p.name.trim().toLowerCase().replace(/\s+/g, ' ');
// An earlier card with the same name and star (the same person typed twice), or -1.
const dupOf = (p) => { const k = nkey(p); if (!k) return -1; const i = cart.people.indexOf(p); return cart.people.findIndex((x, j) => j < i && nkey(x) === k && x.star === p.star); };
const eligible = (p) => !!(p.name.trim() || p.star || cart.people.length === 1) && dupOf(p) < 0;
const sameItem = (a, b) => a.offering_id ? a.offering_id === b.offering_id : (!b.offering_id && a.name === b.name && a.price === b.price);
function itemsOf(p) {
  const out = eligible(p) ? cart.shared.map(i => ({ ...i })) : [];
  p.items.forEach(i => { if (!out.some(o => sameItem(o, i))) out.push({ ...i, qty: 1 }); });
  return out;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
function load() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || sessionStorage.getItem(KEY));
    if (c?.people?.length) {
      if (c.date < today()) c.date = today();
      // Older drafts: 'all' kept copies of the shared list on every name; 'each' had only per-name lists.
      if (c.mode === 'all') c.people.forEach(p => { p.items = []; });
      if (c.mode === 'each') c.shared = [];
      delete c.mode; c.shared ||= []; c.ref ||= newRef();
      // One offering once per name: no quantities, no repeats.
      const once = (l) => l.filter((x, k) => l.findIndex(y => sameItem(x, y)) === k).map(x => ({ ...x, qty: 1 }));
      c.shared = once(c.shared); c.people.forEach(p => { p.items = once(p.items).filter(x => !c.shared.some(y => sameItem(x, y))); });
      if (!(c.target >= 0 && c.target < c.people.length)) c.target = -1;
      return c;
    }
  } catch (e) {}
  return fresh();
}
const P = () => cart.people[cart.active];
const many = () => cart.people.length > 1;
const itemCount = () => cart.people.reduce((a, p) => a + itemsOf(p).reduce((b, i) => b + i.qty, 0), 0);
const total = () => cart.people.reduce((a, p) => a + itemsOf(p).reduce((b, i) => b + i.qty * i.price, 0), 0);
const pname = (i) => cart.people[i].name.trim() || `${t('Name')} ${i + 1}`;

export async function render(el) {
  root = el;
  cart = load();
  await loadOfferings();
  el.innerHTML = `
  <div class="counter">
    <section class="c-family" aria-label="Devotees">
      <div class="c-top">
        <div class="c-dates" role="group" aria-label="${esc(t('Puja date'))}" id="dates"></div>
        <div class="c-phone">
          <label class="sr" for="cphone">${esc(t('Phone'))}</label>
          <div class="search">${icon('whatsapp')}<input id="cphone" type="tel" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="${esc(t('Phone'))} (${esc(t('optional'))})" value="${esc(cart.phone)}"></div>
          <div class="recall" id="recall" aria-live="polite"></div>
        </div>
      </div>
      <div id="people" class="stack" style="gap:10px"></div>
      <button class="btn block" type="button" id="addp2">${icon('plus')} ${esc(t('Add another name'))}</button>
      <div id="shared"></div>
      <div class="c-cartfoot">
        <p class="c-total"><span>${esc(t('Total'))} <span class="muted small" id="cnt2"></span></span><strong id="tot2"></strong></p>
        <button class="btn primary big block" type="button" id="collect2">${esc(t('Collect'))} <kbd class="muted small" style="font:inherit;opacity:.7">Ctrl ↵</kbd></button>
      </div>
    </section>
    <section class="c-offerings" aria-label="${esc(t('Offerings'))}">
      <div class="c-off-head" id="offhead"></div>
      <div class="search">${icon('search')}<input id="osearch" type="search" placeholder="${esc(t('Search offerings'))}" autocomplete="off" enterkeyhint="done"></div>
      <div class="tiles" id="tiles"></div>
    </section>
  </div>
  <div class="spacer"></div>
  <div class="c-bar">
    <button class="btn" type="button" id="addp" aria-label="${esc(t('Add another name'))}">${icon('plus')}<span>${esc(t('Name'))}</span></button>
    <button class="btn primary" type="button" id="collect"><span class="l"><span class="sum" id="tot"></span><span class="cnt" id="cnt"></span></span><span class="go">${esc(t('Collect'))} →</span></button>
  </div>`;
  drawDates(); refresh();
  wire();
  focusName();
}
export function destroy() { document.removeEventListener('keydown', keyHandler); }

function focusName() {
  if (isTouch()) return;
  $(`[data-name="${cart.active}"]`, root)?.focus();
}

function drawDates() {
  const d = cart.date, t0 = today(), t1 = addDays(t0, 1);
  const other = d !== t0 && d !== t1;
  $('#dates', root).innerHTML = `
    <button class="chip" type="button" data-date="${t0}" aria-pressed="${d === t0}">${esc(t('Today'))}</button>
    <button class="chip" type="button" data-date="${t1}" aria-pressed="${d === t1}">${esc(t('Tomorrow'))}</button>
    <span class="chip date-pick" ${other ? 'aria-pressed="true"' : ''}>${icon('today')}<span>${other ? esc(niceDate(d)) : esc(t('Other day'))}</span><input type="date" min="${t0}" value="${d}" aria-label="${esc(t('Puja date'))}"></span>`;
}

const itemRow = (it, rm) => `<div class="p-item"><span class="nm">${esc(it.name_ml || it.name)}${it.name_ml ? `<small>${esc(it.name)}</small>` : ''}${it.print_mode === 'separate' ? `<small class="own">${esc(t('Own slip'))}</small>` : ''}</span>
  <span class="amt">${esc(money(it.price))}</span>
  <button class="icon-btn small" type="button" ${rm} aria-label="${esc(t('Remove'))} ${esc(it.name)}">${icon('close')}</button></div>`;
const forAllCount = () => cart.people.filter(eligible).length;
function drawShared() {
  const box = $('#shared', root);
  const n = forAllCount(), each = cart.shared.reduce((a, i) => a + i.qty * i.price, 0);
  const items = cart.shared.map((it, j) => itemRow(it, `data-srm="${j}"`)).join('');
  box.innerHTML = `<section class="shared-card ${cart.target === -1 ? 'on' : ''}" aria-label="${esc(t('Offerings'))}">
    <p class="eyebrow">${many() ? esc(t('For everyone')) : esc(t('Offerings'))}</p>
    ${items ? `<div class="p-items">${items}</div>${many() ? `<p class="shared-sum"><span>${esc(money(each))} × ${n} ${esc(t('names'))}</span><strong>${esc(money(each * n))}</strong></p>` : ''}`
      : `<p class="muted small">${esc(t(many() ? 'Tap an offering: every name gets it.' : 'Tap an offering to add it.'))}</p>`}
  </section>`;
}

function drawPeople() {
  const box = $('#people', root);
  box.innerHTML = cart.people.map((p, i) => {
    const tgt = cart.target === i;
    const extras = p.items.map((it, j) => itemRow(it, `data-rm="${i}:${j}"`)).join('');
    const dup = dupOf(p);
    return `<article class="person ${i === cart.active ? 'active' : ''} ${tgt ? 'target' : ''}" data-person="${i}" aria-label="${esc(t('Name'))} ${i + 1}">
      <div class="person-row"><span class="person-no" aria-hidden="true">${i + 1}</span>
        <input class="p-name" data-name="${i}" value="${esc(p.name)}" placeholder="${esc(t('Name'))}" autocomplete="off" autocapitalize="words" enterkeyhint="next" aria-label="${esc(t('Name'))} ${i + 1}">
        <button class="star-btn ${p.star ? 'set' : ''}" type="button" data-star="${i}">${p.star ? `<span class="ml" lang="ml">${esc(STARS[p.star][0])}</span>` : `<span class="muted">${esc(t('Star'))} ⌄</span>`}</button>
        ${many() ? `<button class="icon-btn" type="button" data-remove="${i}" aria-label="${esc(t('Remove'))} ${esc(pname(i))}">${icon('close')}</button>` : ''}
      </div>
      ${dup >= 0 ? `<p class="dup-note">${esc(t('Same name and star as name'))} ${dup + 1}. ${esc(t('Remove one.'))}</p>` : ''}
      ${extras ? `<div class="p-items extra"><p class="eyebrow">${esc(t('Only for this name'))}</p>${extras}</div>` : ''}
      ${many() ? (tgt ? `<p class="target-note">${esc(t('Tap offerings for'))} <b>${esc(pname(i))}</b> <button class="btn small primary" type="button" data-target="-1">${esc(t('Done'))}</button></p>`
        : `<button class="link-btn" type="button" data-target="${i}">+ ${esc(t('Only for this name'))}</button>`) : ''}
    </article>`;
  }).join('');
}

// Shows or hides the "same name twice" line on each card without redrawing (keeps typing focus).
function dupNotes() {
  $$('.person', root).forEach(card => {
    const i = +card.dataset.person, d = dupOf(cart.people[i]); let n = $('.dup-note', card);
    if (d < 0) { if (n) n.remove(); return; }
    if (!n) { n = document.createElement('p'); n.className = 'dup-note'; $('.person-row', card).after(n); }
    n.textContent = `${t('Same name and star as name')} ${d + 1}. ${t('Remove one.')}`;
  });
}
function visibleOfferings() {
  const all = (state.offerings || []).filter(o => o.active);
  const s = q.trim().toLowerCase();
  return s ? all.filter(o => o.name.toLowerCase().includes(s) || (o.name_ml || '').includes(s) || (o.category || '').toLowerCase().includes(s)) : all;
}
const targetList = () => cart.target >= 0 ? cart.people[cart.target].items : cart.shared;
function drawTiles() {
  $('#offhead', root).innerHTML = cart.target >= 0
    ? `<h2>${esc(t('Only for'))} <b>${esc(pname(cart.target))}</b></h2><button class="btn small" type="button" data-target="-1">← ${esc(t('For everyone'))}</button>`
    : `<h2>${esc(t('Offerings'))}${many() ? ` <span class="muted">· ${esc(t('for everyone'))}</span>` : ''}</h2>`;
  $('.c-offerings', root).classList.toggle('only', cart.target >= 0);
  const list = visibleOfferings();
  const tp = cart.target >= 0 ? cart.people[cart.target] : null;
  // Badge: how many names get it. In "only for" mode a tile is marked when that name already has it.
  const qty = (o) => tp ? (itemsOf(tp).some(i => i.offering_id === o.id) ? 1 : 0) : cart.people.filter(p => itemsOf(p).some(i => i.offering_id === o.id)).length;
  $('#tiles', root).innerHTML = list.map(o => {
    const n = qty(o);
    return `<button class="tile ${n ? 'on' : ''}" type="button" data-off="${o.id}" aria-label="${esc(o.name)}, ${esc(money(o.price))}${n ? ', ' + n + ' added' : ''}">
      <span>${o.name_ml ? `<span class="ml" lang="ml" style="display:block">${esc(o.name_ml)}</span><span class="en">${esc(o.name)}</span>` : `<span class="ml">${esc(o.name)}</span>`}</span>
      <span class="pr">${esc(money(o.price))}</span>
      ${o.print_mode === 'separate' ? `<span class="tag">${esc(t('Own slip'))}</span>` : ''}
      ${n ? `<span class="qty">${tp ? '✓' : n}</span>` : ''}</button>`;
  }).join('') + `<button class="tile add" type="button" id="custom">${icon('plus')}<span>${esc(t('Other offering'))}</span></button>`
    + (!(state.offerings || []).some(o => o.active) && !q ? `<div class="setup-note"><p><strong>No offerings yet.</strong> A new temple starts empty.</p>${can('manager') ? `<p class="muted small">Add Archana, Pushpanjali and your other offerings with their prices once, and they appear here as tiles.</p><a class="btn primary small" href="/offerings" data-link>Add offerings</a>` : '<p class="muted small">Ask your manager or custodian to add the offerings list.</p>'}</div>` : '')
    + (!list.length && q ? `<p class="muted" style="grid-column:1/-1">No offering called “${esc(q)}”. Use <b>${esc(t('Other offering'))}</b> to add it.</p>` : '');
}
function drawTotals() {
  const n = itemCount(), names = cart.people.filter(p => itemsOf(p).length).length;
  const txt = n ? `${names} ${t('names')} · ${n} ${t('offerings')}` : '';
  $('#cnt', root).textContent = txt; $('#cnt2', root).textContent = txt ? `· ${txt}` : '';
  $('#tot', root).textContent = money(total()); $('#tot2', root).textContent = money(total());
  $('#collect', root).disabled = !n; $('#collect2', root).disabled = !n;
}
function refresh(people = true) { if (people) drawPeople(); drawShared(); drawTiles(); drawTotals(); save(); }
function setTarget(i) {
  cart.target = i >= 0 && i < cart.people.length ? i : -1;
  if (cart.target >= 0) cart.active = cart.target;
  refresh();
  if (cart.target >= 0) { if (!isTouch()) $('#osearch', root).focus(); else $('.c-offerings', root).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }
}

function addOffering(o, custom = null) {
  const list = targetList();
  const it = custom ? { offering_id: null, name: custom.name, name_ml: '', price: custom.price, qty: 1, print_mode: custom.print_mode } : { offering_id: o.id, name: o.name, name_ml: o.name_ml, price: o.price, qty: 1, print_mode: o.print_mode };
  const nm = offName(it);
  // One offering is done once for a name on a day: tapping it again takes it off.
  const at = list.findIndex(i => sameItem(i, it));
  if (at >= 0) { list.splice(at, 1); refresh(); return; }
  if (cart.target >= 0) {
    const p = cart.people[cart.target];
    if (eligible(p) && cart.shared.some(i => sameItem(i, it))) { toast(`${nm}: ${t('already for everyone')}`); return; }
  } else {
    // Now for everyone: drop the same offering from any name's own list.
    cart.people.forEach(p => { p.items = p.items.filter(i => !sameItem(i, it)); });
  }
  list.push(it);
  if (navigator.vibrate && isTouch()) navigator.vibrate(8);
  if (cart.target >= 0 && isTouch()) toast(`${nm} · ${pname(cart.target)}`);
  refresh();
}
function addPerson() {
  const last = cart.people[cart.people.length - 1];
  if (!last.name.trim() && !last.items.length) { cart.active = cart.people.length - 1; $(`[data-name="${cart.active}"]`, root)?.focus(); return; }
  cart.people.push(newPerson()); cart.active = cart.people.length - 1; cart.target = -1;
  refresh();
  const inp = $(`[data-name="${cart.active}"]`, root);
  inp?.focus(); inp?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function wire() {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button, [data-date]');
    if (!b) return;
    if (b.dataset.date) { cart.date = b.dataset.date; drawDates(); save(); return; }
    if (b.dataset.target !== undefined) return setTarget(+b.dataset.target);
    if (b.dataset.srm !== undefined) { cart.shared.splice(+b.dataset.srm, 1); refresh(); return; }
    if (b.dataset.off) { const o = state.offerings.find(x => x.id === +b.dataset.off); if (o) addOffering(o); return; }
    if (b.id === 'custom') return customSheet();
    if (b.dataset.star !== undefined) { cart.active = +b.dataset.star; return starSheet(cart.active); }
    if (b.dataset.remove !== undefined) {
      const i = +b.dataset.remove; cart.people.splice(i, 1);
      cart.active = Math.min(cart.active, cart.people.length - 1);
      if (cart.target === i) cart.target = -1; else if (cart.target > i) cart.target--;
      refresh(); return;
    }
    if (b.dataset.rm) { const [i, j] = b.dataset.rm.split(':').map(Number); cart.people[i].items.splice(j, 1); refresh(); return; }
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
    if (n !== undefined && +n !== cart.active) { cart.active = +n; $$('.person', root).forEach(a => a.classList.toggle('active', +a.dataset.person === cart.active)); save(); }
  });
  root.addEventListener('input', (e) => {
    const n = e.target.dataset?.name;
    if (n !== undefined) {
      cart.people[+n].name = e.target.value;
      drawShared(); drawTiles(); drawTotals(); dupNotes();
      if (cart.target === +n) { const h = $('#offhead b', root); if (h) h.textContent = pname(+n); }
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
    if (many() && cart.shared.length && i === cart.people.length - 1 && p.name.trim()) addPerson();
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
      <button class="btn primary">${esc(t('Add'))}${cart.target >= 0 ? ' · ' + esc(pname(cart.target)) : ''}</button></form>`,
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
const withItems = () => cart.people.map(p => ({ ...p, items: itemsOf(p) })).filter(p => p.items.length);
function payload(method, paid) {
  return {
    puja_date: cart.date, phone: cart.phone, method, paid, client_ref: cart.ref,
    ...(adj.paise ? { adjust: (adj.paise / 100).toFixed(2), adjust_note: adj.note.trim() } : {}),
    people: withItems().map(p => ({ name: p.name.trim(), star: p.star, items: p.items.map(i => i.offering_id ? { offering_id: i.offering_id, qty: i.qty } : { name: i.name, price: i.price / 100, qty: i.qty, print_mode: i.print_mode }) })),
  };
}
const goodPhone = () => cart.phone.replace(/\D/g, '').length >= 10;
function collect() {
  const people = withItems();
  const noName = cart.people.findIndex(p => itemsOf(p).length && !p.name.trim() && many());
  if (noName >= 0) { cart.active = noName; refresh(); toast(`${t('Please type name')} ${noName + 1}.`, true); $(`[data-name="${noName}"]`, root)?.focus(); return; }
  const dup = cart.people.findIndex(p => dupOf(p) >= 0 && (p.items.length || cart.shared.length));
  if (dup >= 0) { drawPeople(); toast(`${pname(dup)}: ${t('this name is entered twice. Remove one.')}`, true); $(`[data-name="${dup}"]`, root)?.focus(); return; }
  if (!people.length) return;
  if (!people[0].name.trim()) { toast(t('Please type the name.'), true); $('[data-name="0"]', root)?.focus(); return; }
  const pay = state.temple.settings.payments;
  const methods = pay.methods.filter(m => m !== 'upi' || pay.upi_vpa);
  if (pay.upi_vpa || pay.razorpay_on) methods.push('online');
  const label = { cash: t('Cash'), upi: 'UPI', card: t('Card'), online: t('Pay link') };
  const draft = { people: people.map(p => ({ ...p, items: p.items.map(i => ({ ...i, amount: i.qty * i.price })) })) };
  const modes = printModes(draft);
  const sum = total();
  adj = { paise: 0, note: '' };
  const fin = () => sum + adj.paise;
  let method = 'cash', mode = modes[0];
  const d = sheet({
    title: `${t('Collect')} · ${niceDate(cart.date)}`,
    body: `<div id="co">
      <div class="co-sum">${people.map(p => `<div class="co-person"><p>${esc(p.name)}${p.star ? ` <span class="muted small" lang="ml">· ${esc(starLabel(p.star, lang() === 'ml' ? 'ml' : 'en'))}</span>` : ''}</p>
        <ul>${p.items.map(i => `<li><span>${esc(offName(i))}${i.qty > 1 ? ' × ' + i.qty : ''}</span><span class="num">${esc(money(i.qty * i.price))}</span></li>`).join('')}</ul></div>`).join('')}
        <button type="button" class="link-btn" data-close>← ${esc(t('Change'))}</button></div>
      ${can('manager') ? `<details class="co-adj" id="adj"><summary>± ${esc(t('Adjust amount'))} <span class="muted small">${esc(t('rarely'))}</span></summary>
        <div class="stack" style="gap:8px;margin-top:8px">
          <div class="seg" role="group" aria-label="${esc(t('Adjust amount'))}"><button type="button" data-as="1" aria-pressed="true">+ ${esc(t('Add'))}</button><button type="button" data-as="-1" aria-pressed="false">− ${esc(t('Reduce'))}</button></div>
          <div class="grid2"><label>${esc(t('Amount'))} (₹)<input id="adja" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0"></label>
            <label>${esc(t('Reason'))} <span class="hint">${esc(t('shown on the receipt'))}</span><input id="adjn" maxlength="120" autocomplete="off" placeholder="${esc(t('e.g. last balance'))}"></label></div>
          <div class="chips-row">${['Last balance', 'Paid extra last time', 'Rounded off', 'Concession'].map(x => `<button type="button" class="chip" data-an="${esc(x)}">${esc(t(x))}</button>`).join('')}</div>
        </div></details>` : ''}
      <p class="co-total"><span>${esc(t('Total'))}</span><strong id="cotot">${esc(money(sum))}</strong></p>
      <p class="muted small" id="coadjl" hidden></p>
      ${methods.length > 1 ? `<div class="co-sec"><p>${esc(t('Payment'))}</p><div class="seg" role="group" aria-label="${esc(t('Payment'))}">${methods.map(m => `<button type="button" data-m="${m}" aria-pressed="${m === method}">${esc(label[m])}</button>`).join('')}</div></div>` : ''}
      <div id="mext"></div>
      ${modes.length > 1 ? `<div class="co-sec"><p>${esc(t('How to print'))}</p><div class="seg" role="group" aria-label="${esc(t('How to print'))}">
        ${modes.map(m => `<button type="button" data-pm="${m}" aria-pressed="${m === mode}">${esc(t({ smart: 'Smart', one: 'One slip', person: 'Per name' }[m]))} <span class="muted small">${slipCount(draft, m)}</span></button>`).join('')}</div>
        <p class="muted small" id="pmh"></p></div>` : ''}
    </div>`,
    foot: `<div id="cofoot" class="co-foot"></div>`,
    wide: false,
  });
  const ext = d.querySelector('#mext'), foot = d.querySelector('#cofoot'), pmh = d.querySelector('#pmh');
  const hints = { smart: 'Own-slip offerings (like Ganapathi Homam) separately, the rest together.', one: 'Everything on one slip.', person: 'One slip for each name.' };
  const drawExt = () => {
    if (pmh) pmh.textContent = t(hints[mode]);
    const phoneField = `<div class="search co-phone">${icon('whatsapp')}<label class="sr" for="cop">${esc(t('Phone'))}</label><input id="cop" type="tel" inputmode="numeric" maxlength="14" value="${esc(cart.phone)}" placeholder="${esc(t('Phone'))}${method === 'online' ? '' : ` (${esc(t('optional'))})`}"></div>`;
    const later = method === 'online' ? '' : `<button type="button" class="link-btn" data-act="confirm">${icon('whatsapp')} ${esc(t('Send on WhatsApp to confirm first, collect money later'))}</button>`;
    if (method === 'upi') {
      const link = upiLink(fin(), 'Temple offering');
      ext.innerHTML = `<div class="upi-box">${qrSvg(link, 'UPI QR code')}<p><strong>${esc(money(fin()))}</strong> · ${esc(state.temple.settings.payments.upi_vpa)}</p><p class="muted small">${esc(t('Ask the devotee to scan and pay. Tap “Payment received” once the money shows on your phone or sound box.'))}</p></div>${phoneField}${later}`;
      foot.innerHTML = `<button class="btn" type="button" data-act="save" data-paid="0">${esc(t('Not paid yet'))}</button><button class="btn primary" type="button" data-act="print" data-paid="1">${icon('check')} ${esc(t('Payment received'))}</button>`;
    } else if (method === 'online') {
      ext.innerHTML = `<p class="muted small">${esc(t('Saved as not paid. The devotee gets a link on WhatsApp to check the details and pay online.'))}</p>${phoneField}`;
      foot.innerHTML = `<button class="btn primary block" type="button" data-act="link">${icon('whatsapp')} ${esc(t('Save and send link'))}</button>`;
    } else {
      ext.innerHTML = phoneField + later;
      foot.innerHTML = `<button class="btn" type="button" data-act="save" data-paid="1">${esc(t('Save'))}</button><button class="btn primary" type="button" data-act="print" data-paid="1">${icon('print')} ${esc(t('Save and print'))}</button>`;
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
  d.querySelector('#adja')?.addEventListener('input', drawAdj);
  d.querySelector('#adjn')?.addEventListener('input', drawAdj);
  d.querySelector('#adj')?.addEventListener('toggle', (e) => { if (e.target.open) d.querySelector('#adja').focus(); });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.as) { adjSign = +b.dataset.as; d.querySelectorAll('[data-as]').forEach(x => x.setAttribute('aria-pressed', x === b)); drawAdj(); return; }
    if (b.dataset.an) { const n = d.querySelector('#adjn'); n.value = t(b.dataset.an); drawAdj(); return; }
    if (b.dataset.m) { method = b.dataset.m; d.querySelectorAll('[data-m]').forEach(x => x.setAttribute('aria-pressed', x === b)); drawExt(); return; }
    if (b.dataset.pm) { mode = b.dataset.pm; d.querySelectorAll('[data-pm]').forEach(x => x.setAttribute('aria-pressed', x === b)); drawExt(); return; }
    if (!b.dataset.act) return;
    const act = b.dataset.act;
    // confirm = saved as not paid and sent on WhatsApp; the money is taken later (Receipts → Payment received).
    const paid = act === 'confirm' || act === 'link' ? false : b.dataset.paid === '1';
    if (adj.paise && !adj.note.trim()) { toast(t('Please write why the amount is adjusted.'), true); d.querySelector('#adjn').focus(); return; }
    if (fin() < 0) { toast(t('The reduction cannot be more than the total.'), true); d.querySelector('#adja').focus(); return; }
    if ((act === 'link' || act === 'confirm') && !goodPhone()) { toast(t('Add the phone number to send on WhatsApp.'), true); d.querySelector('#cop')?.focus(); return; }
    const sends = act === 'link' || act === 'confirm';
    const win = sends && !state.demo ? window.open('', '_blank') : null;
    busy(b, true);
    try {
      const r = await post('/api/receipts', payload(method, paid));
      state.offerings.forEach(o => { const n = withItems().reduce((a, p) => a + (p.items.find(i => i.offering_id === o.id)?.qty || 0), 0); o.uses += n; });
      const rc = r.receipt, ph = rc.phone || cart.phone;
      if (act === 'print') printReceipt(rc, mode);
      if (sends) { const txt = receiptText(rc); if (win) win.location.href = waLink(txt, ph); else openWhatsApp(txt, ph); }
      done(d, rc, mode, { printed: act === 'print', sent: sends });
    } catch (ex) {
      win?.close();
      // No internet (or the server did not answer): keep it on this device and send it later.
      if (state.sb && (ex.status === 0 || ex.status >= 500)) { savedOffline(d, method, paid); return; }
      toast(ex.message, true); busy(b, false);
    }
  });
}

function nextDevotee() {
  cart = fresh(); save(); q = '';
  $('#cphone', root).value = ''; $('#recall', root).innerHTML = ''; $('#osearch', root).value = '';
  drawDates(); refresh();
}

function savedOffline(d, method, paid) {
  const body = payload(method, paid);
  const sum = total() + adj.paise;
  outboxAdd(body, { names: body.people.map(p => p.name || '—').join(', '), total: sum, date: cart.date });
  state.offerings.forEach(o => { const n = withItems().reduce((a, p) => a + (p.items.find(i => i.offering_id === o.id)?.qty || 0), 0); o.uses += n; });
  nextDevotee();
  d.querySelector('.sheet-head h2').textContent = t('Saved on this device ✓');
  d.querySelector('.sheet-body').innerHTML = `<div class="done-view"><div class="slip-anim" aria-hidden="true"><i></i></div>
    <p class="eyebrow">${esc(t('No internet'))}</p><p class="code" style="font-size:1.4rem">${esc(money(sum))}</p>
    <p>${esc(t('Kept safely on this device. It is sent by itself when the internet is back.'))}</p>
    <p class="muted small">${esc(t('The receipt number, print and WhatsApp come once it is sent: open Receipts then.'))}</p></div>`;
  d.querySelector('.sheet-foot').innerHTML = `<button class="btn primary big block" type="button" data-close>${esc(t('Next devotee'))} →</button>`;
  d.querySelector('.sheet-foot .btn').focus();
}

// After saving: one clear screen. Paid → print / WhatsApp receipt. Not paid → "Payment received" when the money comes.
function done(d, r, mode, how = {}) {
  nextDevotee();
  const draw = () => {
    const paid = r.pay_status === 'paid';
    d.querySelector('.sheet-head h2').textContent = `${t('Saved')} ✓`;
    d.querySelector('.sheet-body').innerHTML = `<div class="done-view"><div class="slip-anim" aria-hidden="true"><i></i></div>
      <p class="eyebrow">${esc(t('Receipt'))}</p><p class="code">${esc(r.code)}</p>
      <p class="muted">${esc(money(r.total))} · <b class="${paid ? 'ok-t' : 'warn-t'}">${esc(paid ? t('Paid') : t('Not paid'))}</b> · ${esc(niceDate(r.puja_date))}</p>
      ${how.sent ? `<p class="small">${icon('whatsapp')} ${esc(t('Sent on WhatsApp to check.'))}${paid ? '' : ' ' + esc(t('Tap “Payment received” when the money comes. You can also do it later from Receipts.'))}</p>` : ''}
      <div class="actions-grid">
        ${paid ? '' : `<button class="btn primary" type="button" data-d="paid" style="grid-column:1/-1">${icon('check')} ${esc(t('Payment received'))}</button>`}
        <button class="btn" type="button" data-d="print">${icon('print')} ${esc(t(how.printed ? 'Print again' : 'Print'))}</button>
        <button class="btn" type="button" data-d="wa">${icon('whatsapp')} ${esc(t(paid ? 'WhatsApp receipt' : 'WhatsApp'))}</button>
      </div></div>`;
  };
  draw();
  d.querySelector('.sheet-foot').innerHTML = `<button class="btn primary big block" type="button" data-close>${esc(t('Next devotee'))} →</button>`;
  d.querySelector('.sheet-body').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    if (b.dataset.d === 'print') { printReceipt(r, mode); how.printed = true; draw(); }
    if (b.dataset.d === 'wa') openWhatsApp(receiptText(r), r.phone);
    if (b.dataset.d === 'paid') {
      busy(b, true);
      try { const x = await post(`/api/receipts/${r.id}/paid`, { method: r.method === 'online' ? 'upi' : r.method }); r = x.receipt; how.sent = false; draw(); printReceipt(r, mode); how.printed = true; draw(); }
      catch (ex) { toast(ex.message, true); busy(b, false); }
    }
  });
  d.querySelector('.sheet-foot .btn').focus();
}
