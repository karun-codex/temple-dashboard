// Demo mode: the same app with an in-browser store instead of the PHP server.
// Used for the preview link. Data stays in this browser only (localStorage).
import { ApiError, state } from './api.js';

const V = 'tc-demo-v3';
export const BASE = 'templecounter.in'; // example product domain, shown in the demo only
const CATS = ['Shanthi / priest salary', 'Staff salary', 'Pooja materials', 'Flowers and garlands', 'Oil and ghee', 'Electricity and water', 'Festival (utsavam)', 'Maintenance', 'Annadanam', 'Other'];
const THEMES = {
  kumkum: { primary: '#8c1c13', accent: '#c8962e', label: 'Kumkum' }, chandanam: { primary: '#7a4a22', accent: '#d6a24a', label: 'Chandanam' },
  thulasi: { primary: '#2c5a37', accent: '#b98f2c', label: 'Thulasi' }, kasavu: { primary: '#2a2520', accent: '#b8892b', label: 'Kasavu' },
  neelam: { primary: '#1f3a68', accent: '#d1a032', label: 'Neelam' },
};
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = () => { const d = new Date(); return `${iso(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const today = () => iso(new Date());
const fy = () => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; };
const tok = () => Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 6);
const fail = (m, s = 400) => { throw new ApiError(m, s); };
const appUrl = () => location.href.split('#')[0];
let db, host = null, reg;

// What a brand-new temple gets on the live server too (app/tenant.php default_settings): no offerings, no receipts.
function defaultSettings() {
  return { name_ml: '', short: '', caption: '', caption_ml: '', phone: '', address: '', place: '', logo: '', hero: '',
    theme: { preset: 'kumkum', primary: THEMES.kumkum.primary, accent: THEMES.kumkum.accent },
    receipt: { lang: 'both', paper: '80', header: '', footer: '', prefix: '', link_qr: true }, ui_lang: 'ml', expense_categories: [...CATS],
    payments: { upi_vpa: '', upi_name: '', razorpay_key_id: '', razorpay_on: false, methods: ['cash', 'upi', 'card'] } };
}
function emptyTemple(id, slug, name, settings = {}) {
  return { temple: { id, slug, name, status: 'active', settings: { ...defaultSettings(), ...settings } }, users: [], offerings: [], deities: [], receipts: [], expenses: [], counter: 0, ids: { r: 0, p: 0, i: 0, e: 0, o: 0, d: 0, u: 0 }, session: null };
}
const tkey = (slug) => `${V}:t:${slug}`;
function readTemple(slug) { try { return JSON.parse(localStorage.getItem(tkey(slug))); } catch (e) { return null; } }
function writeTemple(slug, data) { try { localStorage.setItem(tkey(slug), JSON.stringify(data)); } catch (e) {} }
function persist() { if (host && db) writeTemple(host, db); try { localStorage.setItem(`${V}:platform`, JSON.stringify(reg)); } catch (e) {} }

function seedMahadeva() {
  const O = [
    ['Pushpanjali', 'പുഷ്പാഞ്ജലി', 30, 'combined', 1], ['Archana', 'അർച്ചന', 20, 'combined', 1], ['Ganapathi Homam', 'ഗണപതി ഹോമം', 150, 'separate', 2],
    ['Neyvilakku', 'നെയ്‌വിളക്ക്', 20, 'combined', 1], ['Palpayasam', 'പാൽപ്പായസം', 60, 'combined', 1], ['Neypayasam', 'നെയ്‌പ്പായസം', 80, 'combined', 1],
    ['Mrityunjaya Homam', 'മൃത്യുഞ്ജയ ഹോമം', 500, 'separate', 1], ['Bhagavathi Seva', 'ഭഗവതി സേവ', 300, 'separate', 3], ['Dhara', 'ധാര', 50, 'combined', 1],
    ['Malar Nivedyam', 'മലർ നിവേദ്യം', 25, 'combined', 1], ['Thrimadhuram', 'ത്രിമധുരം', 40, 'combined', 2], ['Unniyappam', 'ഉണ്ണിയപ്പം', 100, 'combined', 2],
    ['Choroonu', 'ചോറൂണ്', 150, 'separate', 1], ['Ennabhishekam', 'എണ്ണ അഭിഷേകം', 40, 'combined', 4], ['Sarkkara Payasam', 'ശർക്കര പായസം', 70, 'combined', 3],
    ['Vidyarambham', 'വിദ്യാരംഭം', 100, 'separate', 3],
  ];
  db = emptyTemple(1, 'mahadeva', 'Sree Mahadeva Temple', {
    name_ml: 'ശ്രീ മഹാദേവ ക്ഷേത്രം', short: 'Mahadeva', caption: 'Demo temple · try the counter', caption_ml: 'ഡെമോ ക്ഷേത്രം · കൗണ്ടർ പരീക്ഷിച്ചു നോക്കൂ', place: 'Demo · Kerala',
    receipt: { lang: 'both', paper: '80', header: 'ഓം നമഃ ശിവായ', footer: 'Please keep this slip', prefix: 'SMT', link_qr: true },
    payments: { upi_vpa: 'demotemple@upi', upi_name: 'Sree Mahadeva Temple (demo)', razorpay_key_id: '', razorpay_on: false, methods: ['cash', 'upi', 'card'] },
  });
  db.deities = [{ id: 1, name: 'Mahadeva', name_ml: 'മഹാദേവൻ' }, { id: 2, name: 'Ganapathi', name_ml: 'ഗണപതി' }, { id: 3, name: 'Bhagavathi', name_ml: 'ഭഗവതി' }, { id: 4, name: 'Ayyappan', name_ml: 'അയ്യപ്പൻ' }];
  db.offerings = O.map((o, i) => ({ id: i + 1, name: o[0], name_ml: o[1], price: o[2] * 100, print_mode: o[3], deity_id: o[4], category: '', needs_star: 1, active: 1, sort: i, uses: 0 }));
  db.users = [
    { id: 1, name: 'Demo Custodian', phone: '9000000001', role: 'custodian', active: 1, pass: 'temple123', last_login: null },
    { id: 2, name: 'Demo Manager', phone: '9000000002', role: 'manager', active: 1, pass: 'temple123', last_login: null },
    { id: 3, name: 'Demo Counter', phone: '9000000003', role: 'counter', active: 1, pass: 'temple123', last_login: null },
  ];
  db.ids = { r: 0, p: 0, i: 0, e: 0, o: db.offerings.length, d: 4, u: 3 };
  const users = db.users;
  // Sample bookings so the lists are not empty (demo names). Only this demo temple has them.
  const names = [['Anil Kumar', 1], ['Sreeja', 4], ['Arjun', 22], ['Lakshmi', 13], ['Gopika', 8], ['Rajan Pillai', 19], ['Meera', 27], ['Vishnu', 6], ['Devika', 11], ['Harikrishnan', 15], ['Parvathy', 3], ['Suresh', 24]];
  const t0 = today();
  for (let k = 0; k < 18; k++) {
    const people = [names[k % names.length], names[(k * 5 + 3) % names.length]].slice(0, 1 + (k % 2));
    createReceipt(users[k % 3 === 0 ? 2 : 0], {
      puja_date: k % 7 === 6 ? iso(new Date(Date.now() + 86400000)) : t0, method: k % 5 === 0 ? 'upi' : 'cash', paid: true, phone: k % 3 === 0 ? '98470' + String(10000 + k * 37).slice(-5) : '',
      people: people.map(([n, s], j) => ({ name: n, star: s, items: [{ offering_id: 1 + ((k + j) % 6), qty: 1 }, ...(k % 4 === 0 && j === 0 ? [{ offering_id: 3, qty: 1 }] : [])] })),
    }, `${t0} ${pad(7 + Math.floor(k / 3))}:${pad((k * 13) % 60)}:00`);
  }
  [['Pooja materials', 'Camphor, incense, kumkum', 184000], ['Oil and ghee', 'Ghee for 15 days', 420000], ['Electricity and water', 'KSEB bill', 238000], ['Flowers and garlands', 'Thechi, thulasi', 96000]]
    .forEach(([c, d, a], i) => db.expenses.push({ id: ++db.ids.e, date: iso(new Date(Date.now() - i * 3 * 86400000)), category: c, description: d, amount: a, method: 'cash', paid_to: '', created_by: 1 }));
  return db;
}
function seedDevi() {
  // A second temple that starts the way every new temple starts: empty, only its custodian.
  const t = emptyTemple(2, 'devi', 'Sree Bhagavathi Temple', { name_ml: 'ശ്രീ ഭഗവതി ക്ഷേത്രം', short: 'Bhagavathi', caption: 'Second demo temple · starts empty', place: 'Demo · Kerala',
    theme: { preset: 'thulasi', primary: THEMES.thulasi.primary, accent: THEMES.thulasi.accent } });
  t.users = [{ id: 1, name: 'Devi Custodian', phone: '9000000009', role: 'custodian', active: 1, pass: 'temple123', last_login: null }];
  t.ids.u = 1;
  return t;
}
function loadReg() {
  try { reg = JSON.parse(localStorage.getItem(`${V}:platform`)); } catch (e) { reg = null; }
  if (reg?.temples) return;
  reg = { session: false, admin: { email: 'admin@example.com', pass: 'platform123', name: 'Platform owner' }, ids: 2,
    temples: [{ id: 1, slug: 'mahadeva', domains: ['mahadevatemple.com'], created_at: now() }, { id: 2, slug: 'devi', domains: [], created_at: now() }] };
  writeTemple('mahadeva', seedMahadeva()); writeTemple('devi', seedDevi()); db = null;
  persist();
}
export function resetDemo() { Object.keys(localStorage).filter(k => k.startsWith(V) || k === 'tc-demo-v2').forEach(k => localStorage.removeItem(k)); reg = null; db = null; host = null; loadReg(); }
export function temples() { loadReg(); return reg.temples.map(r => { const t = readTemple(r.slug); return { ...r, name: t?.temple.name, name_ml: t?.temple.settings.name_ml, status: t?.temple.status, theme: t?.temple.settings.theme, address: `${r.slug}.${BASE}`, staff: t?.users.filter(u => u.active && !isSup(u)).map(u => ({ name: u.name, phone: u.phone, role: u.role, ready: !!u.pass })) || [] }; }); }
export function setHost(slug) {
  loadReg();
  if (!reg.temples.some(t => t.slug === slug)) return false;
  if (host !== slug || !db) { host = slug; db = readTemple(slug) || seedDevi(); }
  return true;
}
const pub = () => ({ id: db.temple.id, slug: db.temple.slug, name: db.temple.name, status: db.temple.status, settings: db.temple.settings });
const isSup = (u) => u.phone === 'support'; // hidden "Platform support" member, see app/auth.php
const userOut = (u) => ({ id: u.id, name: u.name, phone: u.phone, role: u.role, active: u.active, invited: u.pass ? 0 : 1, last_login: u.last_login, support: isSup(u) });
const me = () => { const u = db.users.find(x => x.id === db.session && x.active); if (!u) fail('Please sign in.', 401); return u; };
const rank = { custodian: 3, manager: 2, counter: 1 };
const need = (min) => { const u = me(); if (rank[u.role] < rank[min]) fail('You do not have permission for this.', 403); return u; };
const code = (r) => `${db.temple.settings.receipt.prefix ? db.temple.settings.receipt.prefix + '-' : ''}${pad(r.fy % 100)}${pad((r.fy + 1) % 100)}-${r.no}`;
const rurl = (r) => `${appUrl()}#/t/${host}/r/${r.token}`;
const rOut = (r, full = true) => {
  const o = { id: r.id, code: code(r), puja_date: r.puja_date, created_at: r.created_at, total: r.total, method: r.method, pay_status: r.pay_status, status: r.status, phone: r.phone || '', note: '', verified_at: r.verified_at, paid_at: r.paid_at, cancel_reason: r.cancel_reason || '', by: db.users.find(u => u.id === r.created_by)?.name || null, url: rurl(r) };
  if (full) o.people = r.people; else o.names = r.people.map(p => p.name);
  return o;
};

export function boot() {
  loadReg();
  if (!host) setHost('mahadeva');
  const links = reg.temples.find(x => x.slug === host);
  return { temple: pub(), user: db.session ? userOut(db.users.find(u => u.id === db.session)) : null, csrf: 'demo', themes: THEMES, today: today(), demo: true, host,
    address: links?.domains[0] || `${host}.${BASE}`, demo_logins: db.users.filter(u => u.active && u.pass === 'temple123').map(u => ({ phone: u.phone, role: u.role })) };
}

function createReceipt(u, b, at) {
  const people = (b.people || []).filter(p => p.items?.length);
  if (!people.length) fail('Add at least one name.');
  const method = ['cash', 'upi', 'card', 'online'].includes(b.method) ? b.method : 'cash';
  const paid = method !== 'online' && (b.paid ?? (method === 'cash' || method === 'card'));
  const phone = String(b.phone || '').replace(/\D/g, '').slice(-10);
  if (method === 'online' && phone.length < 10) fail('Add a phone number to send the payment link.');
  let total = 0;
  const outPeople = people.map((p, pos) => {
    if (!String(p.name || '').trim()) fail(`Name ${pos + 1} is empty.`);
    return { id: ++db.ids.p, name: String(p.name).trim().slice(0, 120), star: Math.max(0, Math.min(27, +p.star || 0)), items: p.items.map(it => {
      const qty = Math.max(1, Math.min(999, +it.qty || 1));
      let row;
      if (it.offering_id) {
        const o = db.offerings.find(x => x.id === it.offering_id && x.active); if (!o) fail('One of the offerings is no longer on the list.');
        const dd = db.deities.find(d => d.id === o.deity_id);
        row = { offering_id: o.id, name: o.name, name_ml: o.name_ml, deity: dd ? dd.name : '', price: o.price, print_mode: o.print_mode };
        o.uses += qty;
      } else row = { offering_id: null, name: String(it.name).slice(0, 160), name_ml: '', deity: '', price: Math.round(parseFloat(it.price) * 100) || 0, print_mode: it.print_mode === 'separate' ? 'separate' : 'combined' };
      const amount = row.price * qty; total += amount;
      return { id: ++db.ids.i, ...row, qty, amount };
    }) };
  });
  const r = { id: ++db.ids.r, fy: fy(), no: ++db.counter, puja_date: b.puja_date || today(), created_at: at || now(), created_by: u.id, total, method, pay_status: paid ? 'paid' : 'pending', status: 'active', phone, token: tok(), verified_at: null, paid_at: paid ? now() : null, people: outPeople };
  db.receipts.push(r);
  return r;
}
const inRange = (r, from, to, basis) => { const d = basis === 'puja' ? r.puja_date : r.created_at.slice(0, 10); return d >= from && d <= to; };

export async function handle(method, path, body = {}) {
  await new Promise(r => setTimeout(r, 60));
  const u = new URL(path, location.origin), Q = u.searchParams;
  const seg = u.pathname.replace(/^\/api\//, '').split('/');
  const [a, b, c] = seg;
  const out = (x) => { persist(); return structuredClone(x); };

  if (a === 'platform') return out(platformApi(method, b, c, body));
  if (a === 'boot') return out(boot());
  if (a === 'login') {
    const ph = String(body.phone || '').replace(/\D/g, '').slice(-10);
    const usr = db.users.find(x => x.phone === ph && x.active);
    if (!usr || usr.pass !== body.password) fail('Phone number or password is not right.', 401);
    db.session = usr.id; usr.last_login = now();
    return out({ user: userOut(usr), csrf: 'demo' });
  }
  if (a === 'logout') { db.session = null; return out({ ok: true }); }
  if (a === 'invite') {
    const t = b || body.token; const usr = db.users.find(x => x.invite === t);
    if (!usr) fail('This link has expired or was already used. Ask your temple custodian for a new link.', 410);
    if (method === 'GET') return out({ name: usr.name, phone: usr.phone, role: usr.role });
    if (String(body.password || '').length < 8) fail('Use at least 8 characters.');
    usr.pass = body.password; usr.invite = null; db.session = usr.id;
    return out({ user: userOut(usr), csrf: 'demo' });
  }
  if (a === 'r') return out(publicAct(b, c));
  if (a === 'me') { const usr = me(); if (b === 'password') { if (usr.pass !== body.current) fail('The current password is not right.'); if (String(body.password).length < 8) fail('Use at least 8 characters.'); usr.pass = body.password; } return out({ ok: true }); }

  if (a === 'offerings') {
    if (method === 'GET') { me(); return out({ offerings: [...db.offerings].sort((x, y) => x.sort - y.sort) }); }
    need('manager');
    if (b === 'order') { body.ids.forEach((id, i) => { const o = db.offerings.find(x => x.id === id); if (o) o.sort = i; }); return out({ ok: true }); }
    const clean = () => { const name = String(body.name || '').trim(); if (!name) fail('Please give the offering a name.'); return { name, name_ml: String(body.name_ml || '').trim(), price: Math.round(parseFloat(body.price || 0) * 100), print_mode: body.print_mode === 'separate' ? 'separate' : 'combined', deity_id: body.deity_id ? +body.deity_id : null, needs_star: body.needs_star === false ? 0 : 1, active: body.active === false ? 0 : 1 }; };
    if (method === 'POST') { const row = clean(); if (db.offerings.some(o => o.name.toLowerCase() === row.name.toLowerCase())) fail('An offering with this name is already on the list.'); const o = { id: ++db.ids.o, ...row, category: '', sort: db.offerings.length, uses: 0 }; db.offerings.push(o); return out({ offering: o }); }
    const o = db.offerings.find(x => x.id === +b); if (!o) fail('Not found.', 404);
    if (method === 'PUT') { Object.assign(o, clean()); return out({ offering: o }); }
    if (method === 'DELETE') { if (o.uses) { o.active = 0; return out({ ok: true, archived: true }); } db.offerings = db.offerings.filter(x => x !== o); return out({ ok: true }); }
  }
  if (a === 'deities') {
    if (method !== 'GET') {
      need('manager');
      if (method === 'POST') db.deities.push({ id: ++db.ids.d, name: body.name, name_ml: body.name_ml || '' });
      if (method === 'PUT') Object.assign(db.deities.find(d => d.id === +b), { name: body.name, name_ml: body.name_ml || '' });
      if (method === 'DELETE') { db.deities = db.deities.filter(d => d.id !== +b); db.offerings.forEach(o => { if (o.deity_id === +b) o.deity_id = null; }); }
    } else me();
    return out({ deities: db.deities });
  }
  if (a === 'people') { me(); const ph = (Q.get('phone') || '').replace(/\D/g, '').slice(-10); const seen = new Map(); [...db.receipts].reverse().filter(r => r.phone === ph).forEach(r => r.people.forEach(p => seen.has(p.name) || seen.set(p.name, p.star))); return out({ people: [...seen].slice(0, 12).map(([name, star]) => ({ name, star })) }); }

  if (a === 'receipts') {
    const usr = me();
    if (method === 'POST' && !b) { const r = createReceipt(usr, body); return out({ receipt: rOut(r) }); }
    if (method === 'GET' && !b) {
      let list = db.receipts;
      const q = (Q.get('q') || '').trim().toLowerCase();
      if (q) list = list.filter(r => r.people.some(p => p.name.toLowerCase().includes(q)) || (q.replace(/\D/g, '').length >= 6 && r.phone.includes(q.replace(/\D/g, ''))) || String(r.no) === q.replace(/.*?(\d+)\s*$/, '$1'));
      else { const d = Q.get('date') || today(); list = list.filter(r => (Q.get('basis') === 'puja' ? r.puja_date : r.created_at.slice(0, 10)) === d); }
      if (Q.get('status') === 'pending') list = list.filter(r => r.pay_status === 'pending' && r.status === 'active');
      list = [...list].sort((x, y) => y.id - x.id);
      const page = +(Q.get('page') || 1);
      return out({ receipts: list.slice((page - 1) * 50, page * 50).map(r => rOut(r, false)), more: list.length > page * 50, page });
    }
    const r = db.receipts.find(x => x.id === +b); if (!r) fail('Receipt not found.', 404);
    if (method === 'GET') return out({ receipt: rOut(r) });
    if (c === 'cancel') { need('manager'); if (!body.reason) fail('Please give a short reason.'); Object.assign(r, { status: 'cancelled', cancel_reason: body.reason }); return out({ receipt: rOut(r) }); }
    if (c === 'paid') { Object.assign(r, { pay_status: 'paid', paid_at: now(), method: body.method || r.method }); return out({ receipt: rOut(r) }); }
  }
  if (a === 'reports') {
    const usr = me();
    const mine = rank[usr.role] < 2;
    const live = db.receipts.filter(r => !mine || r.created_by === usr.id);
    if (b === 'summary') {
      const from = Q.get('from') || today(), to = Q.get('to') || from, basis = Q.get('basis') === 'puja' ? 'puja' : 'collected';
      const rs = live.filter(r => inRange(r, from, to, basis));
      const act = rs.filter(r => r.status === 'active');
      const off = {}, meth = {}, staff = {};
      act.forEach(r => {
        r.people.forEach(p => p.items.forEach(i => { const o = off[i.name] ??= { name: i.name, name_ml: i.name_ml, qty: 0, n: 0, amount: 0 }; o.qty += i.qty; o.n++; o.amount += i.amount; }));
        const mk = r.method + '|' + r.pay_status; const m = meth[mk] ??= { method: r.method, pay_status: r.pay_status, n: 0, amount: 0 }; m.n++; m.amount += r.total;
        if (r.pay_status === 'paid') { const sk = r.created_by + '|' + r.method; const s = staff[sk] ??= { uid: r.created_by, name: db.users.find(x => x.id === r.created_by)?.name, method: r.method, n: 0, amount: 0 }; s.n++; s.amount += r.total; }
      });
      return out({ from, to, basis, only_mine: mine, totals: { receipts: act.length, amount: act.reduce((x, r) => x + r.total, 0), pending: act.filter(r => r.pay_status === 'pending').reduce((x, r) => x + r.total, 0), people: act.reduce((x, r) => x + r.people.length, 0), cancelled: rs.length - act.length, expenses: mine ? null : db.expenses.filter(e => e.date >= from && e.date <= to).reduce((x, e) => x + e.amount, 0) },
        offerings: Object.values(off).sort((x, y) => y.qty - x.qty), methods: Object.values(meth), staff: Object.values(staff) });
    }
    if (b === 'priest') {
      const date = Q.get('date') || today(); const g = {};
      db.receipts.filter(r => r.status === 'active' && r.puja_date === date).forEach(r => r.people.forEach(p => p.items.forEach(i => { const x = g[i.name] ??= { name: i.name, name_ml: i.name_ml, qty: 0, entries: [] }; x.qty += i.qty; x.entries.push({ person: p.name, star: p.star, qty: i.qty, deity: i.deity, no: code(r) }); })));
      return out({ date, groups: Object.values(g).sort((x, y) => x.name.localeCompare(y.name)) });
    }
    if (b === 'month') {
      need('manager'); const m = Q.get('month') || today().slice(0, 7);
      const inc = {}; db.receipts.filter(r => r.status === 'active' && r.pay_status === 'paid' && r.created_at.startsWith(m)).forEach(r => { const d = r.created_at.slice(0, 10); (inc[d] ??= { d, amount: 0, n: 0 }).amount += r.total; inc[d].n++; });
      const ex = {}, cat = {}; db.expenses.filter(e => e.date.startsWith(m)).forEach(e => { (ex[e.date] ??= { d: e.date, amount: 0 }).amount += e.amount; (cat[e.category] ??= { category: e.category, amount: 0, n: 0 }).amount += e.amount; cat[e.category].n++; });
      return out({ month: m, income: Object.values(inc).sort((x, y) => x.d.localeCompare(y.d)), expenses: Object.values(ex).sort((x, y) => x.d.localeCompare(y.d)), categories: Object.values(cat).sort((x, y) => y.amount - x.amount) });
    }
  }
  if (a === 'expenses') {
    const usr = need('manager');
    const nm = (e) => ({ ...e, by: db.users.find(x => x.id === e.created_by)?.name });
    if (method === 'GET') { const m = Q.get('month') || today().slice(0, 7); return out({ month: m, expenses: db.expenses.filter(e => e.date.startsWith(m)).sort((x, y) => y.date.localeCompare(x.date) || y.id - x.id).map(nm) }); }
    const clean = () => { const amount = Math.round(parseFloat(body.amount || 0) * 100); if (amount <= 0) fail('Please enter the amount.'); if (!body.category) fail('Please pick a category.'); return { date: body.date || today(), category: body.category, description: body.description || '', amount, method: body.method || 'cash', paid_to: body.paid_to || '' }; };
    if (method === 'POST') { const e = { id: ++db.ids.e, ...clean(), created_by: usr.id }; db.expenses.push(e); return out({ expense: nm(e) }); }
    const e = db.expenses.find(x => x.id === +b); if (!e) fail('Not found.', 404);
    if (method === 'PUT') { Object.assign(e, clean()); return out({ expense: nm(e) }); }
    if (method === 'DELETE') { db.expenses = db.expenses.filter(x => x !== e); return out({ ok: true }); }
  }
  if (a === 'team') {
    const usr = need('custodian');
    const list = () => out({ support_visits: (db.support_visits || []).slice(0, 5).map(at => ({ at })), team: [...db.users].filter(x => !isSup(x)).sort((x, y) => y.active - x.active || rank[y.role] - rank[x.role]).map(userOut) });
    const invite = (x) => { x.invite = tok(); return { invite_url: `${appUrl()}#/t/${host}/invite/${x.invite}`, invite_expires: 'in 72 hours' }; };
    if (method === 'GET') return list();
    if (method === 'POST' && !b) {
      const ph = String(body.phone || '').replace(/\D/g, '').slice(-10);
      if (!body.name) fail('Please enter the name.'); if (!/^[6-9]\d{9}$/.test(ph)) fail('Please enter a valid mobile number.');
      if (db.users.some(x => x.phone === ph)) fail('This number is already in your team.');
      const x = { id: ++db.ids.u, name: body.name, phone: ph, role: body.role || 'counter', active: 1, pass: null, last_login: null };
      db.users.push(x); return out({ user: userOut(x), ...invite(x) });
    }
    const x = db.users.find(y => y.id === +b && !isSup(y)); if (!x) fail('Not found.', 404);
    if (c === 'invite') return out({ user: userOut(x), ...invite(x) });
    if (method === 'PUT') {
      const custodians = db.users.filter(y => y.role === 'custodian' && y.active && !isSup(y)).length;
      if (x.role === 'custodian' && (body.role !== 'custodian' || body.active === false) && custodians <= 1) fail('The temple needs at least one active custodian.');
      if (x.id === usr.id && body.active === false) fail('You cannot switch off your own login.');
      Object.assign(x, { name: body.name || x.name, role: body.role || x.role, active: body.active === false ? 0 : 1 });
      return list();
    }
  }
  if (a === 'settings') {
    const usr = need('manager');
    const S = db.temple.settings;
    if (method === 'GET') {
      const o = { temple: pub(), deities: db.deities, themes: THEMES, domains: reg.temples.find(x => x.slug === host)?.domains || [], default_address: `${host}.${BASE} (example address)` };
      if (usr.role === 'custodian') o.payments = { ...S.payments, razorpay_key_id: S.payments.razorpay_key_id || '', razorpay_secret_set: !!S.payments._secret, webhook_secret_set: false, webhook_url: '(your temple address)/api/razorpay/webhook' };
      return out(o);
    }
    if (b === 'payments') {
      need('custodian');
      Object.assign(S.payments, { upi_vpa: body.upi_vpa || '', upi_name: body.upi_name || '', methods: body.methods || ['cash'], razorpay_key_id: body.razorpay_key_id || '' });
      if (body.razorpay_secret) S.payments._secret = true;
      S.payments.razorpay_on = false; // no live payments in the demo
      return out({ ok: true });
    }
    if (body.name !== undefined) { if (!String(body.name).trim()) fail('The temple name cannot be empty.'); db.temple.name = String(body.name).trim(); }
    ['name_ml', 'short', 'caption', 'caption_ml', 'phone', 'address', 'place', 'logo', 'hero', 'ui_lang'].forEach(k => { if (body[k] !== undefined) S[k] = body[k]; });
    if (body.theme) S.theme = body.theme;
    if (body.receipt) Object.assign(S.receipt, body.receipt, { prefix: String(body.receipt.prefix || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) });
    if (body.expense_categories) S.expense_categories = body.expense_categories.map(s => s.trim()).filter(Boolean);
    return out({ temple: pub() });
  }
  if (a === 'upload') {
    need('manager');
    const f = body.get('file'); const max = Q.get('kind') === 'logo' ? 256 : 1000;
    const url = await new Promise((res, rej) => { const img = new Image(); img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = img.width * s; cv.height = img.height * s; cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); res(cv.toDataURL('image/webp', .8)); }; img.onerror = () => rej(new ApiError('This picture could not be read.')); img.src = URL.createObjectURL(f); });
    return { url };
  }
  fail('Not found.', 404);
}

function publicAct(token, act) {
  const r = db.receipts.find(x => x.token === token); if (!r) fail('This link is not valid.', 404);
  if (act === 'verify') { r.verified_at ||= now(); return { ok: true }; }
  if (act === 'view') return { receipt: rOut(r), temple: pub() };
  fail('Not found.', 404);
}

// Platform console (the builder's own admin). On the live server this is app/platform.php at the platform address.
const RESERVED = ['www', 'admin', 'platform', 'api', 'app', 'mail', 'static', 'assets', 'support', 'help'];
function platformApi(method, b, c, body) {
  loadReg();
  if (b === 'login') {
    if (String(body.email || '').trim().toLowerCase() !== reg.admin.email || body.password !== reg.admin.pass) fail('Email or password is not right.', 401);
    reg.session = true; return { admin: { name: reg.admin.name, email: reg.admin.email } };
  }
  if (b === 'me') return { admin: reg.session ? { name: reg.admin.name, email: reg.admin.email } : null };
  if (!reg.session) fail('Please sign in.', 401);
  if (b === 'logout') { reg.session = false; return { ok: true }; }
  const save = (slug, t) => { writeTemple(slug, t); if (slug === host) db = t; };
  const stats = (r) => {
    const t = readTemple(r.slug); const d = today();
    const act = t.receipts.filter(x => x.status === 'active');
    const last = [...t.receipts.map(x => x.created_at), ...t.users.map(u => u.last_login || '')].sort().pop() || '';
    return { id: r.id, slug: r.slug, name: t.temple.name, name_ml: t.temple.settings.name_ml, status: t.temple.status, address: `${r.slug}.${BASE}`, domains: r.domains, created_at: r.created_at,
      staff: t.users.filter(u => u.active && !isSup(u)).length, support_visits: (t.support_visits || []).slice(0, 5), offerings: t.offerings.filter(o => o.active).length,
      today_n: act.filter(x => x.created_at.startsWith(d)).length, today_amt: act.filter(x => x.created_at.startsWith(d)).reduce((s, x) => s + x.total, 0),
      total_n: act.length, last_active: last, theme: t.temple.settings.theme,
      custodians: t.users.filter(u => u.role === 'custodian' && !isSup(u)).map(u => ({ id: u.id, name: u.name, phone: u.phone, ready: !!u.pass, active: !!u.active })) };
  };
  const invite = (slug, t, u) => { u.invite = tok(); save(slug, t); return `${appUrl()}#/t/${slug}/invite/${u.invite}`; };
  if (b === 'temples' && !c && method === 'GET') return { temples: reg.temples.map(stats).reverse(), base: BASE };
  if (b === 'temples' && !c && method === 'POST') {
    const name = String(body.name || '').trim(), slug = String(body.slug || '').trim().toLowerCase(), cname = String(body.custodian || '').trim();
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    if (!name) fail('Please enter the temple name.');
    if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug)) fail('Sub-address: 3–40 small letters, numbers or dashes.');
    if (RESERVED.includes(slug) || reg.temples.some(t => t.slug === slug)) fail('This sub-address is already taken.');
    if (!cname) fail('Please enter the custodian’s name.');
    if (!/^[6-9]\d{9}$/.test(phone)) fail('Please enter the custodian’s 10-digit mobile number.');
    const id = ++reg.ids;
    const t = emptyTemple(id, slug, name);
    t.users = [{ id: 1, name: cname, phone, role: 'custodian', active: 1, pass: null, last_login: null }]; t.ids.u = 1;
    reg.temples.push({ id, slug, domains: [], created_at: now() });
    const url = invite(slug, t, t.users[0]);
    return { temple: stats(reg.temples.at(-1)), invite_url: url, custodian: { name: cname, phone } };
  }
  const r = reg.temples.find(x => x.slug === c); if (!r) fail('Temple not found.', 404);
  const t = readTemple(r.slug);
  const act = body.act;
  if (method === 'GET') return { temple: stats(r), base: BASE };
  if (act === 'save') {
    if (body.name !== undefined) { if (!String(body.name).trim()) fail('The temple name cannot be empty.'); t.temple.name = String(body.name).trim(); }
    if (body.status) { t.temple.status = body.status === 'paused' ? 'paused' : 'active'; if (t.temple.status === 'paused') t.session = null; }
    save(r.slug, t); return { temple: stats(r) };
  }
  if (act === 'domain_add') {
    const h = String(body.host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(h)) fail('Please enter a domain like templea1.com');
    if (h.endsWith('.' + BASE)) fail('Sub-addresses are automatic. Add only the temple’s own domain.');
    if (reg.temples.some(x => x.domains.includes(h))) fail('This domain is already linked to a temple.');
    r.domains.push(h); return { temple: stats(r) };
  }
  if (act === 'domain_remove') { r.domains = r.domains.filter(d => d !== body.host); return { temple: stats(r) }; }
  if (act === 'invite') {
    const u = t.users.find(x => x.id === +body.uid && x.role === 'custodian'); if (!u) fail('Custodian not found.', 404);
    return { temple: stats(r), invite_url: invite(r.slug, t, u), custodian: { name: u.name, phone: u.phone } };
  }
  if (act === 'support') {
    let u = t.users.find(isSup);
    if (!u) { u = { id: ++t.ids.u, name: 'Platform support', phone: 'support', role: 'custodian', active: 1, pass: null, last_login: null }; t.users.push(u); }
    u.active = 1; u.last_login = now(); t.session = u.id; (t.support_visits ||= []).unshift(now());
    save(r.slug, t); return { temple: stats(r), open: `#/t/${r.slug}/counter` };
  }
  if (act === 'custodian_add') {
    const cname = String(body.name || '').trim(), phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    if (!cname || !/^[6-9]\d{9}$/.test(phone)) fail('Please enter a name and a 10-digit mobile number.');
    if (t.users.some(x => x.phone === phone)) fail('This number is already in this temple’s team.');
    const u = { id: ++t.ids.u, name: cname, phone, role: 'custodian', active: 1, pass: null, last_login: null }; t.users.push(u);
    return { temple: stats(r), invite_url: invite(r.slug, t, u), custodian: { name: cname, phone } };
  }
  fail('Not found.', 404);
}
