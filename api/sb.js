// Server side for the Supabase version (Vercel Function). It holds the secret key and never sends it out.
// Env (owner sets them in Vercel → Settings → Environments → Production): SUPABASE_URL, SUPABASE_SECRET_KEY.
// Does only what the browser cannot do with the public key: make staff logins (invites), and the platform console.
const crypto = require('crypto');

const U = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const RAW = process.env.SUPABASE_SECRET_KEY || '';
const K = RAW.trim().replace(/^["']|["']$/g, '');
const INVITE_HOURS = 72;
const RESERVED = ['www', 'admin', 'platform', 'api', 'app', 'mail', 'static', 'assets', 'support', 'help'];
const CATS = ['Shanthi / priest salary', 'Staff salary', 'Pooja materials', 'Flowers and garlands', 'Oil and ghee', 'Electricity and water', 'Festival (utsavam)', 'Maintenance', 'Annadanam', 'Other'];
const defaultSettings = () => ({ name_ml: '', short: '', caption: '', caption_ml: '', phone: '', address: '', place: '', logo: '', hero: '',
  theme: { preset: 'kumkum', primary: '#8c1c13', accent: '#c8962e' },
  receipt: { lang: 'both', paper: '80', header: '', footer: '', prefix: '', link_qr: true }, ui_lang: 'ml', expense_categories: [...CATS],
  payments: { upi_vpa: '', upi_name: '', razorpay_key_id: '', razorpay_on: false, methods: ['cash', 'upi', 'card'] } });

class Fail extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const fail = (m, s) => { throw new Fail(m, s); };
const H = (x = {}) => ({ apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', ...x });
const enc = encodeURIComponent;

async function rest(path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${U}/rest/v1/${path}`, { method, headers: H(prefer ? { Prefer: prefer } : {}), body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {}
  if (!r.ok) { console.error('rest', method, path.split('?')[0], r.status, d && (d.code || d.message)); fail(d && d.code === '23505' ? 'This is already there.' : 'The database did not answer. Please try again.', r.status === 409 ? 400 : 500); }
  return d;
}
async function admin(path, method = 'GET', body) {
  const r = await fetch(`${U}/auth/v1/admin/${path}`, { method, headers: H(), body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {}
  return { ok: r.ok, status: r.status, data: d };
}
// Who is calling: checked by Supabase Auth from their sign-in token.
async function caller(req) {
  const m = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/);
  if (!m) fail('Please sign in.', 401);
  const r = await fetch(`${U}/auth/v1/user`, { headers: { apikey: K, Authorization: `Bearer ${m[1]}` } });
  if (!r.ok) fail('Please sign in.', 401);
  return r.json();
}
const phone10 = (v) => String(v || '').replace(/\D/g, '').slice(-10);
const goodPhone = (p) => /^[6-9]\d{9}$/.test(p);
const staffEmail = (phone, slug) => `${phone}.${slug}@staff.invalid`;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const randomToken = () => crypto.randomBytes(24).toString('base64url');
const origin = (req) => `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers['x-forwarded-host'] || req.headers.host}`;
const userOut = (p) => ({ id: p.user_id, name: p.name, phone: p.phone, role: p.role, active: p.active ? 1 : 0, invited: p.invited ? 1 : 0, last_login: p.last_login, support: !!p.is_support });
const audit = (temple_id, user_id, action, ref = '') => rest('audit', { method: 'POST', body: { temple_id, user_id, action, ref } }).catch(() => {});

async function templeBySlug(slug) {
  const s = String(slug || '').toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(s)) return null;
  return (await rest(`temples?slug=eq.${enc(s)}&select=*`))[0] || null;
}
async function newInvite(req, t, uid) {
  const tok = randomToken();
  await rest(`invite_tokens?user_id=eq.${uid}`, { method: 'DELETE' });
  await rest('invite_tokens', { method: 'POST', body: { token_hash: sha(tok), user_id: uid, temple_id: t.id, expires_at: new Date(Date.now() + INVITE_HOURS * 3600e3).toISOString() } });
  return { invite_url: `${origin(req)}/t/${t.slug}/invite/${tok}`, invite_expires: `in ${INVITE_HOURS} hours` };
}
// A new member: a login (random password until they open the invite) and their profile in this temple.
async function addMember(t, { name, phone, role }) {
  name = String(name || '').trim().slice(0, 120);
  const ph = phone10(phone);
  if (!name) fail('Please enter the name.');
  if (!goodPhone(ph)) fail('Please enter a valid 10-digit mobile number.');
  if (!['custodian', 'manager', 'counter'].includes(role)) role = 'counter';
  if ((await rest(`profiles?temple_id=eq.${t.id}&phone=eq.${ph}&select=user_id`)).length) fail('This number is already in this temple’s team.');
  const u = await admin('users', 'POST', { email: staffEmail(ph, t.slug), password: randomToken() + 'A1', email_confirm: true, user_metadata: { temple: t.slug } });
  if (!u.ok) { console.error('create user', u.status, u.data && (u.data.error_code || u.data.msg)); fail('The login could not be made. Please try again.', 500); }
  try {
    const [p] = await rest('profiles', { method: 'POST', body: { user_id: u.data.id, temple_id: t.id, name, phone: ph, role, invited: true }, prefer: 'return=representation' });
    return p;
  } catch (e) { await admin(`users/${u.data.id}`, 'DELETE'); throw e; }
}
async function staffCaller(req, minRole) {
  const user = await caller(req);
  const [p] = await rest(`profiles?user_id=eq.${user.id}&active=is.true&select=*`);
  if (!p) fail('Please sign in.', 401);
  const [t] = await rest(`temples?id=eq.${p.temple_id}&select=*`);
  if (!t || (t.status !== 'active' && !p.is_support)) fail('This temple account is paused.', 423);
  const rank = { custodian: 3, manager: 2, counter: 1 };
  if (rank[p.role] < rank[minRole]) fail('You do not have permission for this.', 403);
  return { p, t };
}
async function inviteRow(slug, token) {
  const t = await templeBySlug(slug);
  const tok = String(token || '');
  if (!t || tok.length < 20 || tok.length > 80) fail('This link has expired or was already used. Ask your temple custodian for a new link.', 410);
  const [row] = await rest(`invite_tokens?token_hash=eq.${sha(tok)}&temple_id=eq.${t.id}&expires_at=gt.${enc(new Date().toISOString())}&select=*`);
  const p = row && (await rest(`profiles?user_id=eq.${row.user_id}&active=is.true&select=*`))[0];
  if (!p) fail('This link has expired or was already used. Ask your temple custodian for a new link.', 410);
  return { t, p };
}

// ---------- platform console ----------
async function platformAdmin(req) {
  const user = await caller(req);
  const [a] = await rest(`platform_admins?user_id=eq.${user.id}&select=name,email`);
  if (!a) fail('This account is not a platform admin.', 403);
  return { user, a };
}
async function stats(temples) {
  const ids = temples.map(t => t.id).join(',');
  if (!ids) return [];
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const [doms, profs, offs, money, counters, visits, users] = await Promise.all([
    rest(`temple_domains?temple_id=in.(${ids})&select=*`),
    rest(`profiles?temple_id=in.(${ids})&select=user_id,temple_id,name,phone,role,active,invited,is_support`),
    rest(`offerings?temple_id=in.(${ids})&active=is.true&select=temple_id`),
    rest(`day_money?temple_id=in.(${ids})&day=eq.${today}&select=temple_id,n,amount`),
    rest(`counters?temple_id=in.(${ids})&select=temple_id,last`),
    rest(`audit?temple_id=in.(${ids})&action=eq.support_in&order=at.desc&limit=500&select=temple_id,at`),
    admin('users?page=1&per_page=1000'),
  ]);
  const seen = new Map((users.data?.users || []).map(u => [u.id, u.last_sign_in_at]));
  const ist = (iso) => iso ? new Date(new Date(iso).getTime() + 330 * 60000).toISOString().replace('T', ' ').slice(0, 19) : '';
  return temples.map(t => {
    const ps = profs.filter(p => p.temple_id === t.id), staff = ps.filter(p => !p.is_support);
    const mo = money.filter(m => m.temple_id === t.id);
    return { id: t.id, slug: t.slug, name: t.name, name_ml: t.settings?.name_ml || '', status: t.status, theme: t.settings?.theme, created_at: ist(t.created_at),
      address: `/t/${t.slug}`, domains: doms.filter(d => d.temple_id === t.id).map(d => d.host),
      staff: staff.filter(p => p.active).length, offerings: offs.filter(o => o.temple_id === t.id).length,
      today_n: mo.reduce((s, m) => s + m.n, 0), today_amt: mo.reduce((s, m) => s + Number(m.amount), 0),
      total_n: counters.filter(c => c.temple_id === t.id).reduce((s, c) => s + c.last, 0),
      last_active: ps.map(p => ist(seen.get(p.user_id))).sort().pop() || '',
      support_visits: visits.filter(v => v.temple_id === t.id).slice(0, 5).map(v => ist(v.at)),
      custodians: staff.filter(p => p.role === 'custodian').map(p => ({ id: p.user_id, name: p.name, phone: p.phone, ready: !p.invited, active: !!p.active })) };
  });
}
async function platform(req, b) {
  const { user, a } = await platformAdmin(req);
  const act = b.act;
  if (act === 'me') return { admin: { name: a.name, email: a.email } };
  if (act === 'list') return { temples: await stats(await rest('temples?select=*&order=id.desc')), base: '' };
  if (act === 'create') {
    const name = String(b.name || '').trim().slice(0, 160), slug = String(b.slug || '').trim().toLowerCase(), cname = String(b.custodian || '').trim(), ph = phone10(b.phone);
    if (!name) fail('Please enter the temple name.');
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) fail('Sub-address: 3–40 small letters, numbers or dashes.');
    if (RESERVED.includes(slug) || await templeBySlug(slug)) fail('This sub-address is already taken.');
    if (!cname) fail('Please enter the custodian’s name.');
    if (!goodPhone(ph)) fail('Please enter the custodian’s 10-digit mobile number.');
    const [t] = await rest('temples', { method: 'POST', body: { slug, name, settings: defaultSettings() }, prefer: 'return=representation' });
    let p;
    try { p = await addMember(t, { name: cname, phone: ph, role: 'custodian' }); }
    catch (e) { await rest(`temples?id=eq.${t.id}`, { method: 'DELETE' }).catch(() => {}); throw e; }
    await audit(t.id, user.id, 'temple_create', slug);
    return { temple: (await stats([t]))[0], ...(await newInvite(req, t, p.user_id)), custodian: { name: p.name, phone: p.phone } };
  }
  const t = await templeBySlug(b.slug);
  if (!t) fail('Temple not found.', 404);
  const one = async () => (await stats([(await rest(`temples?id=eq.${t.id}&select=*`))[0]]))[0];
  if (act === 'get') return { temple: await one(), base: '' };
  if (act === 'save') {
    const patch = {};
    if (b.name !== undefined) { if (!String(b.name).trim()) fail('The temple name cannot be empty.'); patch.name = String(b.name).trim().slice(0, 160); }
    if (b.status) patch.status = b.status === 'paused' ? 'paused' : 'active';
    await rest(`temples?id=eq.${t.id}`, { method: 'PATCH', body: patch });
    await audit(t.id, user.id, 'temple_save', patch.status || '');
    return { temple: await one() };
  }
  if (act === 'domain_add') {
    const h = String(b.host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(h)) fail('Please enter a domain like templea1.com');
    if ((await rest(`temple_domains?host=eq.${enc(h)}&select=host`)).length) fail('This domain is already linked to a temple.');
    await rest('temple_domains', { method: 'POST', body: { host: h, temple_id: t.id } });
    return { temple: await one() };
  }
  if (act === 'domain_remove') { await rest(`temple_domains?host=eq.${enc(String(b.host || ''))}&temple_id=eq.${t.id}`, { method: 'DELETE' }); return { temple: await one() }; }
  if (act === 'invite') {
    const [p] = await rest(`profiles?user_id=eq.${enc(String(b.uid || ''))}&temple_id=eq.${t.id}&role=eq.custodian&is_support=is.false&select=*`);
    if (!p) fail('Custodian not found.', 404);
    return { temple: await one(), ...(await newInvite(req, t, p.user_id)), custodian: { name: p.name, phone: p.phone } };
  }
  if (act === 'custodian_add') {
    const p = await addMember(t, { name: b.name, phone: b.phone, role: 'custodian' });
    return { temple: await one(), ...(await newInvite(req, t, p.user_id)), custodian: { name: p.name, phone: p.phone } };
  }
  if (act === 'support') {
    // A hidden "Platform support" member of this temple. Its password is new and random on every visit,
    // goes only to the signed-in platform admin, and the custodian sees each visit in Team.
    const email = `support.${t.slug}@staff.invalid`, password = randomToken() + 'Aa1';
    let [p] = await rest(`profiles?temple_id=eq.${t.id}&is_support=is.true&select=*`);
    if (p) {
      const r = await admin(`users/${p.user_id}`, 'PUT', { password, email_confirm: true });
      if (!r.ok) fail('Support access could not be opened.', 500);
      await rest(`profiles?user_id=eq.${p.user_id}`, { method: 'PATCH', body: { active: true } });
    } else {
      const u = await admin('users', 'POST', { email, password, email_confirm: true, user_metadata: { temple: t.slug, support: true } });
      if (!u.ok) fail('Support access could not be opened.', 500);
      [p] = await rest('profiles', { method: 'POST', body: { user_id: u.data.id, temple_id: t.id, name: 'Platform support', phone: 'support', role: 'custodian', is_support: true, invited: false }, prefer: 'return=representation' });
    }
    await audit(t.id, p.user_id, 'support_in', a.email);
    return { temple: await one(), open: `/t/${t.slug}/counter`, login: { email, password } };
  }
  fail('Not found.', 404);
}

async function run(req, op, b) {
  if (op === 'status') {
    let works = false;
    if (U && K) { try { works = (await admin('users?page=1&per_page=1')).ok; } catch (e) {} }
    return { url_set: !!U, key_set: !!K, key_kind: K.startsWith('sb_secret_') ? 'secret' : K.startsWith('sb_publishable_') ? 'publishable (wrong key)' : K.split('.').length === 3 ? 'legacy jwt' : 'unknown', had_spaces: RAW !== RAW.trim(), key_works: works, project: U.replace(/^https:\/\//, '').split('.')[0] || null };
  }
  if (!U || !K) fail('The server is not set up yet.', 503);
  if (op === 'invite_info') { const { p } = await inviteRow(b.slug, b.token); return { name: p.name, phone: p.phone, role: p.role }; }
  if (op === 'invite_accept') {
    const pw = String(b.password || '');
    if (pw.length < 8) fail('Use at least 8 characters.');
    if (pw.length > 72) fail('Use at most 72 characters.');
    const { t, p } = await inviteRow(b.slug, b.token);
    const r = await admin(`users/${p.user_id}`, 'PUT', { password: pw, email_confirm: true });
    if (!r.ok) fail(r.data?.msg && /password/i.test(r.data.msg) ? r.data.msg : 'The password could not be set. Please try again.', 400);
    await rest(`profiles?user_id=eq.${p.user_id}`, { method: 'PATCH', body: { invited: false } });
    await rest(`invite_tokens?user_id=eq.${p.user_id}`, { method: 'DELETE' });
    await audit(t.id, p.user_id, 'password_set');
    return { phone: p.phone };
  }
  if (op === 'team_add') {
    const { p: me, t } = await staffCaller(req, 'custodian');
    const p = await addMember(t, b);
    await audit(t.id, me.user_id, 'team_add', p.phone);
    return { user: userOut(p), ...(await newInvite(req, t, p.user_id)) };
  }
  if (op === 'team_invite') {
    const { p: me, t } = await staffCaller(req, 'custodian');
    const [p] = await rest(`profiles?user_id=eq.${enc(String(b.uid || ''))}&temple_id=eq.${t.id}&is_support=is.false&select=*`);
    if (!p) fail('Not found.', 404);
    await audit(t.id, me.user_id, 'team_invite', p.phone);
    return { user: userOut(p), ...(await newInvite(req, t, p.user_id)) };
  }
  if (op === 'platform') return platform(req, b);
  fail('Not found.', 404);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  const op = String((req.query && req.query.op) || '');
  if (op !== 'status' && req.method !== 'POST') return res.status(405).json({ error: 'Not allowed.' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  try { res.status(200).json(await run(req, op, body || {})); }
  catch (e) {
    if (e instanceof Fail) return res.status(e.status).json({ error: e.message });
    console.error('sb error', e && e.message);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
