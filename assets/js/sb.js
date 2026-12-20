// Live mode on Supabase: the same app, talking to the Supabase database (rules in supabase/migrations)
// and, for the few things that need the secret key, to the Vercel Function api/sb.js.
// Addresses: /t/{slug}/... for a temple (until each temple has its own domain), /platform for the console.
// Only the public (publishable) key is in the browser. Staff sign in as {phone}.{slug}@staff.invalid.
import { ApiError, state } from './api.js';

export const THEMES = {
  kumkum: { primary: '#8c1c13', accent: '#c8962e', label: 'Kumkum' }, chandanam: { primary: '#7a4a22', accent: '#d6a24a', label: 'Chandanam' },
  thulasi: { primary: '#2c5a37', accent: '#b98f2c', label: 'Thulasi' }, kasavu: { primary: '#2a2520', accent: '#b8892b', label: 'Kasavu' },
  neelam: { primary: '#1f3a68', accent: '#d1a032', label: 'Neelam' },
};
const ROLE_RANK = { custodian: 3, manager: 2, counter: 1 };
const PLATFORM = '_platform';
let C = null;            // { url, key, fn }
let slug = null, temple = null, sess = null, me = null, team = null;

const fail = (m, s = 400, d) => { throw new ApiError(m, s, d); };
const pad = (n) => String(n).padStart(2, '0');
const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const digits10 = (v) => String(v || '').replace(/\D/g, '').slice(-10);
export const staffEmail = (phone, s) => `${phone}.${s}@staff.invalid`;

// ---------- session (one per temple, kept in this browser) ----------
const skey = (s) => `tc-sb:${s}`;
function loadSess(s) { try { return JSON.parse(localStorage.getItem(skey(s))); } catch (e) { return null; } }
function saveSess(s, v) { try { v ? localStorage.setItem(skey(s), JSON.stringify(v)) : localStorage.removeItem(skey(s)); } catch (e) {} }
function keep(s, d) { return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600), uid: d.user?.id }; }

async function raw(path, { method = 'GET', body, token, prefer, headers = {} } = {}) {
  const h = { apikey: C.key, Accept: 'application/json', ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (prefer) h.Prefer = prefer;
  let r;
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 20000); // a dead line fails in 20 s, not minutes
  let t;
  try { r = await fetch(C.url + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: ac.signal }); t = await r.text(); }
  catch (e) { fail('No connection. Please check the internet and try again.', 0); }
  finally { clearTimeout(timer); } let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {}
  return { ok: r.ok, status: r.status, data: d };
}
async function token(which = slug) {
  let s = which === slug ? sess : loadSess(which);
  if (!s) return null;
  if (s.expires_at - 60 < Date.now() / 1000) {
    const r = await raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } });
    if (!r.ok) { saveSess(which, null); if (which === slug) { sess = null; me = null; } return null; }
    s = keep(which, r.data); saveSess(which, s); if (which === slug) sess = s;
  }
  return s.access_token;
}
function msgOf(d) { return d?.message || d?.msg || d?.error_description || d?.error || ''; }
// Database call as the signed-in member (rules in the database decide what they may do).
async function db(path, opt = {}) {
  const tk = await token();
  if (!tk && !opt.anon) signedOut();
  const r = await raw('/rest/v1/' + path, { ...opt, token: tk || undefined });
  if (r.ok) return r.data;
  const m = msgOf(r.data);
  if (r.status === 401 || /JWT|Please sign in/i.test(m)) signedOut();
  if (/permission denied|row-level security/i.test(m)) fail('You do not have permission for this.', 403);
  fail(m || 'Something went wrong. Please try again.', r.status >= 500 ? 500 : 400, r.data);
}
const rpc = (fn, args = {}, opt = {}) => db('rpc/' + fn, { method: 'POST', body: args, ...opt });
function signedOut() { saveSess(slug, null); sess = null; me = null; fail('Please sign in.', 401); }

// Server side (secret key stays there).
async function server(op, body = {}, which) {
  const tk = which === false ? null : await token(which || slug);
  let r;
  try { r = await fetch(`${C.fn}?op=${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) }, body: JSON.stringify(body) }); }
  catch (e) { fail('No connection. Please check the internet and try again.', 0); }
  let d = {}; try { d = await r.json(); } catch (e) {}
  if (!r.ok) fail(d.error || 'Something went wrong. Please try again.', r.status, d);
  return d;
}

// ---------- boot ----------
export function configure(cfg) { C = { url: cfg.url.replace(/\/+$/, ''), key: cfg.key, fn: cfg.fn || '/api/sb' }; }
const userOut = (p) => ({ id: p.user_id, name: p.name, phone: p.is_support ? 'support' : p.phone, email: p.email || '', role: p.role, active: p.active ? 1 : 0, invited: p.invited ? 1 : 0, last_login: p.last_login, support: !!p.is_support });

// Loads the temple for an address. Returns null when there is no such temple.
export async function boot(forSlug) {
  slug = forSlug; temple = null; me = null; team = null;
  const bkey = 'tc-boot:' + forSlug, cached = (() => { try { return JSON.parse(localStorage.getItem(bkey)); } catch (e) { return null; } })();
  let offline = false;
  const r = await raw('/rest/v1/rpc/temple_by_host', { method: 'POST', body: { host: `${forSlug}.t` } }).catch(e => ({ ok: false, status: e.status }));
  if (r.ok) { if (!r.data || r.data.slug !== forSlug) return null; temple = r.data; }
  else if (cached?.temple && (r.status === 0 || r.status >= 500)) { temple = cached.temple; offline = true; }
  else fail('The temple could not be loaded. Please check the internet and try again.', 0);
  sess = loadSess(forSlug);
  if (sess) {
    try { if (offline) throw Object.assign(new Error('offline'), { status: 0 }); await loadMe(); }
    catch (e) { me = e.status === 0 && cached?.me && cached.me.user_id === (sess.uid || JSON.parse(atob(sess.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub) ? cached.me : null; if (me) offline = true; }
  }
  // Remember the temple and who is signed in, so the counter opens without internet next time.
  try { if (!offline) localStorage.setItem(bkey, JSON.stringify({ temple, me: me || null })); } catch (e) {}
  return { temple, user: me ? userOut(me) : null, csrf: 'sb', themes: THEMES, today: istToday(), demo: false, sb: true, host: forSlug, address: `${location.host}/t/${forSlug}`, offline };
}
async function loadMe() {
  const tk = await token(); if (!tk) { me = null; return null; }
  const uid = sess.uid || JSON.parse(atob(tk.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
  const rows = await db(`profiles?user_id=eq.${uid}&select=*`);
  me = rows?.[0] && rows[0].active && rows[0].temple_id === temple.id ? rows[0] : null;
  if (!me) { saveSess(slug, null); sess = null; }
  return me;
}
async function signIn(email, password, which = slug) {
  const r = await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  if (!r.ok) return null;
  const s = keep(which, r.data); saveSess(which, s);
  if (which === slug) sess = s;
  return s;
}
const need = (min) => { if (!me) signedOut(); if (ROLE_RANK[me.role] < ROLE_RANK[min]) fail('You do not have permission for this.', 403); return me; };
const receiptUrl = (tok) => `${location.origin}/t/${slug}/r/${tok}`;
const withUrl = (r) => { if (r?.token) { r.url = receiptUrl(r.token); delete r.token; } return r; };
async function teamNames() { if (!team) { const rows = await db('profiles?select=user_id,name'); team = Object.fromEntries(rows.map(p => [p.user_id, p.name])); } return team; }
const offOut = (o) => ({ ...o, needs_star: o.needs_star ? 1 : 0, active: o.active ? 1 : 0 });

// ---------- the API the screens use (same paths as the PHP server and the demo) ----------
export async function handle(method, path, body = {}) {
  const u = new URL(path, location.origin), Q = u.searchParams;
  const [a, b, c] = u.pathname.replace(/^\/api\//, '').split('/');
  if (a === 'platform') return platformApi(method, b, c, body);
  if (a === 'boot') return { temple: (await db(`temples?id=eq.${temple.id}&select=id,slug,name,status,settings`))[0] || temple };
  if (a === 'forgot') return server('forgot', { slug, who: body.who }, false);
  if (a === 'login') {
    const who = String(body.phone || '').trim();
    if (who.includes('@')) {
      // Email sign-in goes through the server, which knows which login the email belongs to.
      const d = await server('login_email', { slug, email: who, password: body.password }, false);
      sess = keep(slug, d); saveSess(slug, sess);
    } else {
      const ph = digits10(who);
      if (!/^\d{10}$/.test(ph) || !body.password) fail('Phone number or password is not right.', 401);
      if (!await signIn(staffEmail(ph, slug), body.password)) fail('Phone number or password is not right.', 401);
    }
    if (!await loadMe()) fail('Phone number or password is not right.', 401);
    if (temple.status !== 'active' && !me.is_support) { await handle('POST', '/api/logout'); fail('This temple account is paused. Please contact support.', 423); }
    return { user: userOut(me), csrf: 'sb' };
  }
  if (a === 'logout') {
    try { localStorage.removeItem('tc-boot:' + slug); } catch (e) {}
    const tk = sess?.access_token;
    if (tk) await raw('/auth/v1/logout?scope=local', { method: 'POST', token: tk }).catch(() => {});
    saveSess(slug, null); sess = null; me = null; team = null; return { ok: true };
  }
  if (a === 'invite') {
    if (method === 'GET') return server('invite_info', { slug, token: b }, false);
    const r = await server('invite_accept', { slug, token: body.token, password: body.password }, false);
    if (!await signIn(staffEmail(r.phone, slug), body.password) || !await loadMe()) fail('Your password is set. Please sign in.', 401);
    return { user: userOut(me), csrf: 'sb' };
  }
  if (a === 'r') {
    if (c === 'verify') { await raw('/rest/v1/rpc/receipt_verify', { method: 'POST', body: { tok: b } }); return { ok: true }; }
    const r = await raw('/rest/v1/rpc/receipt_public', { method: 'POST', body: { tok: b } });
    if (!r.ok || !r.data) fail('This link is not valid, or the receipt is older than 3 months. Please contact the temple office.', 404);
    return { receipt: withUrl(r.data.receipt), temple: { ...temple, ...r.data.temple } };
  }
  if (a === 'me' && b === 'contact') {
    need('counter');
    await server('me_contact', { current: body.current, phone: body.phone, email: body.email });
    await loadMe(); return { user: userOut(me) };
  }
  if (a === 'me' && b === 'password') {
    need('counter');
    if (String(body.password || '').length < 8) fail('Use at least 8 characters.');
    const chk = await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: staffEmail(me.phone, slug), password: body.current } });
    if (!chk.ok) fail('The current password is not right.');
    const r = await raw('/auth/v1/user', { method: 'PUT', token: await token(), body: { password: body.password } });
    if (!r.ok) fail(msgOf(r.data) || 'The password could not be changed.');
    return { ok: true };
  }

  if (a === 'offerings') {
    const tid = temple.id;
    if (method === 'GET') return { offerings: (await db('offerings?select=*&order=sort,id')).map(offOut) };
    need('manager');
    if (b === 'order') { await Promise.all((body.ids || []).map((id, i) => db(`offerings?id=eq.${+id}`, { method: 'PATCH', body: { sort: i } }))); return { ok: true }; }
    const clean = () => {
      const name = String(body.name || '').trim(); if (!name) fail('Please give the offering a name.');
      const price = Math.round(parseFloat(body.price || 0) * 100); if (!(price >= 0) || price > 100000000) fail('Please check the price.');
      return { name: name.slice(0, 160), name_ml: String(body.name_ml || '').trim().slice(0, 160), price, print_mode: body.print_mode === 'separate' ? 'separate' : 'combined',
        deity_id: body.deity_id ? +body.deity_id : null, needs_star: body.needs_star !== false && body.needs_star !== 0, active: body.active !== false && body.active !== 0 };
    };
    const dupe = async (row, id) => { const same = await db(`offerings?select=id&name=ilike.${encodeURIComponent(row.name.replace(/[%_*]/g, ''))}`); if (same.some(x => x.id !== id)) fail('An offering with this name is already on the list.'); };
    if (method === 'POST') { const row = clean(); await dupe(row); const n = (await db('offerings?select=id')).length; const [o] = await db('offerings', { method: 'POST', body: { ...row, temple_id: tid, sort: n }, prefer: 'return=representation' }); return { offering: offOut(o) }; }
    const id = +b;
    if (method === 'PUT') { const row = clean(); await dupe(row, id); const [o] = await db(`offerings?id=eq.${id}`, { method: 'PATCH', body: row, prefer: 'return=representation' }); if (!o) fail('Not found.', 404); return { offering: offOut(o) }; }
    if (method === 'DELETE') {
      const [o] = await db(`offerings?id=eq.${id}&select=uses`); if (!o) fail('Not found.', 404);
      if (o.uses) { await db(`offerings?id=eq.${id}`, { method: 'PATCH', body: { active: false } }); return { ok: true, archived: true }; }
      await db(`offerings?id=eq.${id}`, { method: 'DELETE' }); return { ok: true };
    }
  }
  if (a === 'deities') {
    if (method !== 'GET') {
      need('manager');
      const row = () => { const name = String(body.name || '').trim(); if (!name) fail('Please enter the name.'); return { name: name.slice(0, 120), name_ml: String(body.name_ml || '').trim().slice(0, 120) }; };
      if (method === 'POST') await db('deities', { method: 'POST', body: { ...row(), temple_id: temple.id } });
      if (method === 'PUT') await db(`deities?id=eq.${+b}`, { method: 'PATCH', body: row() });
      if (method === 'DELETE') await db(`deities?id=eq.${+b}`, { method: 'DELETE' });
    }
    return { deities: await db('deities?select=id,name,name_ml&order=sort,id') };
  }
  if (a === 'people') { need('counter'); return { people: await rpc('people_recall', { phone: Q.get('phone') || '' }) }; }

  if (a === 'receipts') {
    need('counter');
    if (method === 'POST' && !b) return { receipt: withUrl(await rpc(body.client_ref ? 'create_receipt_once' : 'create_receipt', { body })) };
    if (method === 'GET' && !b) {
      const r = await rpc('receipts_list', { q: Q.get('q') || '', on_date: Q.get('date') || null, basis: Q.get('basis') === 'puja' ? 'p' : 'c', only_pending: Q.get('status') === 'pending', page: +(Q.get('page') || 1) });
      return r;
    }
    if (method === 'GET') return { receipt: withUrl(await rpc('receipt_get', { rid: +b })) };
    if (c === 'cancel') { need('manager'); return { receipt: withUrl(await rpc('cancel_receipt', { rid: +b, reason: body.reason || '' })) }; }
    if (c === 'paid') return { receipt: withUrl(await rpc('mark_paid', { rid: +b, pay_method: body.method || null })) };
  }
  if (a === 'reports') {
    need('counter');
    if (b === 'staff') { const from = Q.get('from') || istToday(); return rpc('report_staff', { d_from: from, d_to: Q.get('to') || from }); }
    if (b === 'summary') { const from = Q.get('from') || istToday(); return rpc('report_summary', { d_from: from, d_to: Q.get('to') || from, basis: Q.get('basis') === 'puja' ? 'p' : 'c' }); }
    if (b === 'priest') return rpc('priest_list', { on_date: Q.get('date') || istToday() });
    if (b === 'month') { need('manager'); return rpc('report_month', { month_start: (Q.get('month') || istToday().slice(0, 7)) + '-01' }); }
  }
  if (a === 'expenses') {
    const usr = need('manager');
    const names = await teamNames();
    const nm = (e) => ({ ...e, by: names[e.created_by] || null });
    if (method === 'GET') {
      const m = Q.get('month') || istToday().slice(0, 7); const [y, mo] = m.split('-').map(Number);
      const next = mo === 12 ? `${y + 1}-01-01` : `${y}-${pad(mo + 1)}-01`;
      return { month: m, expenses: (await db(`expenses?select=*&date=gte.${m}-01&date=lt.${next}&order=date.desc,id.desc`)).map(nm) };
    }
    const clean = () => { const amount = Math.round(parseFloat(body.amount || 0) * 100); if (!(amount > 0)) fail('Please enter the amount.'); if (!body.category) fail('Please pick a category.');
      return { date: body.date || istToday(), category: String(body.category).slice(0, 80), description: String(body.description || '').slice(0, 300), amount, method: body.method || 'cash', paid_to: String(body.paid_to || '').slice(0, 120) }; };
    if (method === 'POST') { const [e] = await db('expenses', { method: 'POST', body: { ...clean(), temple_id: temple.id, created_by: usr.user_id }, prefer: 'return=representation' }); return { expense: nm(e) }; }
    if (method === 'PUT') { const [e] = await db(`expenses?id=eq.${+b}`, { method: 'PATCH', body: clean(), prefer: 'return=representation' }); if (!e) fail('Not found.', 404); return { expense: nm(e) }; }
    if (method === 'DELETE') { await db(`expenses?id=eq.${+b}`, { method: 'DELETE' }); return { ok: true }; }
  }
  if (a === 'team') {
    need('custodian'); team = null;
    const list = async () => {
      const rows = await db('profiles?select=*');
      const visits = await db('audit?select=at&action=eq.support_in&order=at.desc&limit=5');
      return { support_visits: visits.map(v => ({ at: new Date(new Date(v.at).getTime() + 330 * 60000).toISOString().replace('T', ' ').slice(0, 19) })),
        team: rows.filter(p => !p.is_support).sort((x, y) => (y.active - x.active) || (ROLE_RANK[y.role] - ROLE_RANK[x.role])).map(userOut) };
    };
    if (method === 'GET') return list();
    if (method === 'POST' && !b) return server('team_add', { name: body.name, phone: body.phone, role: body.role, email: body.email || '' });
    if (c === 'invite') return server('team_invite', { uid: b });
    if (method === 'PUT') {
      if (body.phone !== undefined || body.email !== undefined) await server('team_contact', { uid: b, phone: body.phone, email: body.email });
      await rpc('team_update', { uid: b, new_name: body.name || '', new_role: body.role, is_active: body.active !== false }); return list(); }
  }
  if (a === 'settings') {
    const usr = need('manager');
    const [t] = await db(`temples?id=eq.${temple.id}&select=id,slug,name,status,settings`);
    if (method === 'GET') {
      const o = { temple: t, deities: await db('deities?select=id,name,name_ml&order=sort,id'), themes: THEMES,
        domains: (await db('temple_domains?select=host')).map(d => d.host), default_address: `${location.host}/t/${slug}` };
      if (usr.role === 'custodian') { const P = t.settings.payments || {}; o.payments = { upi_vpa: '', upi_name: '', methods: ['cash'], ...P, razorpay_key_id: P.razorpay_key_id || '', razorpay_on: false, razorpay_secret_set: false, webhook_secret_set: false, webhook_url: 'Online payments come in a later step' }; }
      return o;
    }
    if (b === 'payments') {
      need('custodian');
      const methods = (body.methods || ['cash']).filter(m => ['cash', 'upi', 'card'].includes(m));
      const r = await rpc('save_settings', { body: { payments: { upi_vpa: String(body.upi_vpa || '').trim(), upi_name: String(body.upi_name || '').trim(), methods: methods.length ? methods : ['cash'], razorpay_key_id: String(body.razorpay_key_id || '').trim(), razorpay_on: false } } });
      temple = r.temple; return { ok: true };
    }
    const S = {};
    ['name', 'name_ml', 'short', 'caption', 'caption_ml', 'phone', 'address', 'place', 'logo', 'hero', 'ui_lang', 'theme', 'expense_categories'].forEach(k => { if (body[k] !== undefined) S[k] = body[k]; });
    if (S.expense_categories) S.expense_categories = S.expense_categories.map(s => String(s).trim()).filter(Boolean);
    if (body.receipt) S.receipt = { ...(t.settings.receipt || {}), ...body.receipt, prefix: String(body.receipt.prefix || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) };
    const r = await rpc('save_settings', { body: S });
    temple = r.temple; return { temple: r.temple };
  }
  if (a === 'data') {
    // Backup file, restore from it, next receipt number, test data removal.
    if (b === 'counter') { need('manager'); return rpc('receipt_counter', { set_next: method === 'PUT' ? +body.next : null }); }
    if (b === 'export') {
      need('manager');
      const out = await rpc('data_export', { after_id: 0 });
      for (let next = out.next; next; ) { const p = await rpc('data_export', { after_id: next }); out.receipts.push(...p.receipts); next = p.next; }
      delete out.next; return out;
    }
    if (b === 'import') {
      need('custodian');
      const f = body.file || {}, base = { format: f.format, deities: f.deities || [], offerings: f.offerings || [] };
      const tot = { added: 0, skipped: 0, expenses: 0 };
      const add = (r) => { tot.added += r.added; tot.skipped += r.skipped; tot.expenses += r.expenses; };
      add(await rpc('data_import', { body: { ...base, settings: f.settings, expenses: f.expenses || [], counters: f.counters || [] } }));
      const rs = f.receipts || [];
      for (let i = 0; i < rs.length; i += 300) { add(await rpc('data_import', { body: { ...base, receipts: rs.slice(i, i + 300) } })); body.onProgress?.(Math.min(rs.length, i + 300), rs.length); }
      return tot;
    }
    if (b === 'reset') { need('custodian'); return server('data_reset', { confirm: body.confirm, password: body.password, receipts: !!body.receipts, expenses: !!body.expenses, offerings: !!body.offerings }); }
  }
  if (a === 'upload') {
    // Pictures are made small in the browser and kept with the settings (logo 256 px, hero 1000 px, WebP).
    need('manager');
    const f = body.get('file'); const max = Q.get('kind') === 'logo' ? 256 : 1000;
    const url = await new Promise((res, rej) => { const img = new Image(); img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); res(cv.toDataURL('image/webp', .8)); }; img.onerror = () => rej(new ApiError('This picture could not be read.')); img.src = URL.createObjectURL(f); });
    if (url.length > 400000) fail('This picture is too large. Please use a smaller one.');
    return { url };
  }
  fail('Not found.', 404);
}

// ---------- platform console (owner only; checked again on the server) ----------
async function platformApi(method, b, c, body) {
  if (b === 'login') {
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !body.password) fail('Please enter your email and password.', 401);
    const t = await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password: body.password } });
    if (!t.ok) {
      const code = t.data?.error_code || t.data?.code || '';
      if (code === 'email_not_confirmed') fail('This email is not confirmed yet. In Supabase → Authentication → Users, open the user and confirm the email (or create it again with “Auto Confirm User” on).', 401);
      if (t.status === 429) fail('Too many tries. Please wait a few minutes and try again.', 429);
      fail('Email or password is not right.', 401);
    }
    saveSess(PLATFORM, keep(PLATFORM, t.data));
    let r;
    try { r = await server('platform', { act: 'me' }, PLATFORM); }
    catch (e) { saveSess(PLATFORM, null); fail(e.status === 403 ? 'You signed in, but this account is not in platform_admins yet. Run the platform_admins SQL with this exact email.' : (e.message || 'The server could not check your account.'), e.status || 500); }
    if (!r.admin) { saveSess(PLATFORM, null); fail('This account is not a platform admin.', 403); }
    return r;
  }
  if (b === 'me') { if (!loadSess(PLATFORM)) return { admin: null }; return server('platform', { act: 'me' }, PLATFORM).catch(() => { saveSess(PLATFORM, null); return { admin: null }; }); }
  if (b === 'logout') { const s = loadSess(PLATFORM); if (s) await raw('/auth/v1/logout?scope=local', { method: 'POST', token: s.access_token }).catch(() => {}); saveSess(PLATFORM, null); return { ok: true }; }
  if (b === 'temples' && !c && method === 'GET') return server('platform', { act: 'list' }, PLATFORM);
  if (b === 'temples' && !c && method === 'POST') return server('platform', { act: 'create', ...body }, PLATFORM);
  if (method === 'GET') return server('platform', { act: 'get', slug: c }, PLATFORM);
  const r = await server('platform', { ...body, slug: c }, PLATFORM);
  if (body.act === 'support' && r.login) {
    // Signs this browser in to that temple as "Platform support", then the console opens its app.
    const s = await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: r.login });
    if (!s.ok) fail('Support sign-in did not work. Please try again.');
    saveSess(c, keep(c, s.data)); delete r.login;
  }
  return r;
}
