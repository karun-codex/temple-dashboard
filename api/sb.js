// Server side for the Supabase version (Vercel Function). It holds the secret key and never sends it out.
// Env (owner sets them in Vercel → Settings → Environments → Production): SUPABASE_URL, SUPABASE_SECRET_KEY.
// Does only what the browser cannot do with the public key: make staff logins (invites), and the platform console.
const crypto = require('crypto');

const U = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const RAW = process.env.SUPABASE_SECRET_KEY || '';
const K = RAW.trim().replace(/^["']|["']$/g, '');
const INVITE_HOURS = 72, RESET_HOURS = 2;
// Email (optional): Brevo or Resend, keys only in Vercel. Without them nothing is emailed.
const MAIL_FROM = (process.env.MAIL_FROM || '').trim(), MAIL_NAME = (process.env.MAIL_FROM_NAME || 'Temple Counter').trim();
const BREVO = (process.env.BREVO_API_KEY || '').trim(), RESEND = (process.env.RESEND_API_KEY || '').trim();
const mailReady = () => !!(MAIL_FROM && (BREVO || RESEND));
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
const userOut = (p) => ({ id: p.user_id, name: p.name, phone: p.phone, email: p.email || '', role: p.role, active: p.active ? 1 : 0, invited: p.invited ? 1 : 0, last_login: p.last_login, support: !!p.is_support });
const goodEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 254;
const cleanEmail = (v) => { const e = String(v || '').trim().toLowerCase(); if (!e) return null; if (!goodEmail(e)) fail('Please check the email address.'); return e; };
const escH = (x) => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function sendMail(to, subject, text, button) {
  if (!mailReady() || !to) return false;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#1b130c">${text.split('\n').map(l => `<p style="margin:0 0 12px">${escH(l)}</p>`).join('')}${button ? `<p style="margin:20px 0"><a href="${escH(button.url)}" style="background:#8c1c13;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;display:inline-block">${escH(button.label)}</a></p><p style="font-size:12px;color:#6b5a4a">If the button does not work, open this link: ${escH(button.url)}</p>` : ''}</div>`;
  const plain = text + (button ? `\n\n${button.label}: ${button.url}` : '');
  try {
    const r = BREVO
      ? await fetch(process.env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': BREVO, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ sender: { email: MAIL_FROM, name: MAIL_NAME }, to: [{ email: to }], subject, htmlContent: html, textContent: plain }) })
      : await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: `${MAIL_NAME} <${MAIL_FROM}>`, to: [to], subject, html, text: plain }) });
    if (!r.ok) console.error('mail', r.status);
    return r.ok;
  } catch (e) { console.error('mail failed'); return false; }
}
const audit = (temple_id, user_id, action, ref = '') => rest('audit', { method: 'POST', body: { temple_id, user_id, action, ref } }).catch(() => {});

async function templeBySlug(slug) {
  const s = String(slug || '').toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(s)) return null;
  return (await rest(`temples?slug=eq.${enc(s)}&select=*`))[0] || null;
}
async function newInvite(req, t, uid, p = null, hours = INVITE_HOURS, reset = false) {
  const tok = randomToken();
  await rest(`invite_tokens?user_id=eq.${uid}`, { method: 'DELETE' });
  await rest('invite_tokens', { method: 'POST', body: { token_hash: sha(tok), user_id: uid, temple_id: t.id, expires_at: new Date(Date.now() + hours * 3600e3).toISOString() } });
  const url = `${origin(req)}/t/${t.slug}/invite/${tok}`;
  let emailed = false;
  if (p && p.email) emailed = await sendMail(p.email, reset ? `New password for ${t.name}` : `Your login for ${t.name}`,
    `Namaskaram ${p.name},\n${reset ? `Someone asked for a new password for your ${t.name} temple counter login. If it was not you, ignore this email.` : `You have been added to the ${t.name} temple counter.`}\nOpen the link to set your password. It works once and is valid for ${hours} hours. After that you sign in with your phone number ${p.phone} or this email, and your password.`,
    { url, label: reset ? 'Set a new password' : 'Set your password' });
  return { invite_url: url, invite_expires: `in ${hours} hours`, emailed, ...(p && p.email ? { email: p.email } : {}) };
}
// Change a member's phone (their login) and/or email.
async function setContact(t, p, { phone, email }) {
  const patch = {};
  if (phone !== undefined && phone10(phone) !== p.phone) {
    const ph = phone10(phone);
    if (!goodPhone(ph)) fail('Please enter a valid 10-digit mobile number.');
    if ((await rest(`profiles?temple_id=eq.${t.id}&phone=eq.${ph}&select=user_id`)).length) fail('This number is already in this temple’s team.');
    const r = await admin(`users/${p.user_id}`, 'PUT', { email: staffEmail(ph, t.slug), email_confirm: true });
    if (!r.ok) fail('The number could not be changed. Please try again.', 500);
    patch.phone = ph;
  }
  if (email !== undefined) {
    const e = cleanEmail(email);
    if (e && (await rest(`profiles?temple_id=eq.${t.id}&email=not.is.null&select=user_id,email`)).some(x => x.email.toLowerCase() === e && x.user_id !== p.user_id)) fail('This email is already used by someone in this temple.');
    if (e !== (p.email || null)) patch.email = e;
  }
  if (Object.keys(patch).length) [p] = await rest(`profiles?user_id=eq.${p.user_id}`, { method: 'PATCH', body: patch, prefer: 'return=representation' });
  return p;
}
// A new member: a login (random password until they open the invite) and their profile in this temple.
async function addMember(t, { name, phone, role, email }) {
  name = String(name || '').trim().slice(0, 120);
  const ph = phone10(phone), em = cleanEmail(email);
  if (!name) fail('Please enter the name.');
  if (!goodPhone(ph)) fail('Please enter a valid 10-digit mobile number.');
  if (!['custodian', 'manager', 'counter'].includes(role)) role = 'counter';
  if (em && (await rest(`profiles?temple_id=eq.${t.id}&email=not.is.null&select=email`)).some(x => x.email.toLowerCase() === em)) fail('This email is already used by someone in this temple.');
  const [old] = await rest(`profiles?temple_id=eq.${t.id}&phone=eq.${ph}&select=*`);
  if (old && old.active) fail('This number is already in this temple’s team.');
  if (old) { // removed earlier: bring the same login back, with a new password link
    const [p] = await rest(`profiles?user_id=eq.${old.user_id}`, { method: 'PATCH', body: { name, role, email: em, active: true, invited: true }, prefer: 'return=representation' });
    return p;
  }
  const u = await admin('users', 'POST', { email: staffEmail(ph, t.slug), password: randomToken() + 'A1', email_confirm: true, user_metadata: { temple: t.slug } });
  if (!u.ok) { console.error('create user', u.status, u.data && (u.data.error_code || u.data.msg)); fail('The login could not be made. Please try again.', 500); }
  try {
    const [p] = await rest('profiles', { method: 'POST', body: { user_id: u.data.id, temple_id: t.id, name, phone: ph, role, invited: true, ...(em ? { email: em } : {}) }, prefer: 'return=representation' });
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
    rest(`profiles?temple_id=in.(${ids})&select=*`),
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
      custodians: staff.filter(p => p.role === 'custodian' && p.active).map(p => ({ id: p.user_id, name: p.name, phone: p.phone, email: p.email || '', ready: !p.invited, active: !!p.active })) };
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
    try { p = await addMember(t, { name: cname, phone: ph, role: 'custodian', email: b.email }); }
    catch (e) { await rest(`temples?id=eq.${t.id}`, { method: 'DELETE' }).catch(() => {}); throw e; }
    await audit(t.id, user.id, 'temple_create', slug);
    return { temple: (await stats([t]))[0], ...(await newInvite(req, t, p.user_id, p)), custodian: { name: p.name, phone: p.phone } };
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
    return { temple: await one(), ...(await newInvite(req, t, p.user_id, p, INVITE_HOURS, !p.invited)), custodian: { name: p.name, phone: p.phone } };
  }
  if (act === 'custodian_add') {
    const p = await addMember(t, { name: b.name, phone: b.phone, role: 'custodian', email: b.email });
    await audit(t.id, user.id, 'custodian_add', p.phone);
    return { temple: await one(), ...(await newInvite(req, t, p.user_id, p)), custodian: { name: p.name, phone: p.phone } };
  }
  if (act === 'custodian_edit' || act === 'custodian_remove') {
    let [p] = await rest(`profiles?user_id=eq.${enc(String(b.uid || ''))}&temple_id=eq.${t.id}&role=eq.custodian&is_support=is.false&select=*`);
    if (!p) fail('Custodian not found.', 404);
    if (act === 'custodian_remove') {
      // Login stops at once; the person's name stays on their old receipts.
      await rest(`profiles?user_id=eq.${p.user_id}`, { method: 'PATCH', body: { active: false } });
      await rest(`invite_tokens?user_id=eq.${p.user_id}`, { method: 'DELETE' });
      await admin(`users/${p.user_id}`, 'PUT', { password: randomToken() + 'Zz9' });
      await audit(t.id, user.id, 'custodian_remove', p.phone);
      return { temple: await one() };
    }
    const name = String(b.name || '').trim().slice(0, 120);
    if (!name) fail('Please enter the name.');
    p = await setContact(t, p, { phone: b.phone, email: b.email });
    if (name !== p.name) await rest(`profiles?user_id=eq.${p.user_id}`, { method: 'PATCH', body: { name } });
    await audit(t.id, user.id, 'custodian_edit', p.phone);
    return { temple: await one() };
  }
  if (act === 'temple_delete') {
    if (String(b.confirm || '').trim().toLowerCase() !== t.slug) fail(`Type ${t.slug} to confirm.`);
    const people = await rest(`profiles?temple_id=eq.${t.id}&select=user_id`);
    await rest(`temples?id=eq.${t.id}`, { method: 'DELETE' });
    for (const x of people) await admin(`users/${x.user_id}`, 'DELETE');
    await audit(null, user.id, 'temple_delete', t.slug);
    return { deleted: true };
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
    return { mail_ready: mailReady(), mail_via: BREVO ? 'brevo' : RESEND ? 'resend' : null, url_set: !!U, key_set: !!K, key_kind: K.startsWith('sb_secret_') ? 'secret' : K.startsWith('sb_publishable_') ? 'publishable (wrong key)' : K.split('.').length === 3 ? 'legacy jwt' : 'unknown', had_spaces: RAW !== RAW.trim(), key_works: works, project: U.replace(/^https:\/\//, '').split('.')[0] || null };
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
    return { user: userOut(p), ...(await newInvite(req, t, p.user_id, p)) };
  }
  if (op === 'team_invite') {
    const { p: me, t } = await staffCaller(req, 'custodian');
    const [p] = await rest(`profiles?user_id=eq.${enc(String(b.uid || ''))}&temple_id=eq.${t.id}&is_support=is.false&select=*`);
    if (!p) fail('Not found.', 404);
    await audit(t.id, me.user_id, 'team_invite', p.phone);
    return { user: userOut(p), ...(await newInvite(req, t, p.user_id, p, INVITE_HOURS, !p.invited)) };
  }
  if (op === 'team_contact') {
    const { p: me, t } = await staffCaller(req, 'custodian');
    const [p] = await rest(`profiles?user_id=eq.${enc(String(b.uid || ''))}&temple_id=eq.${t.id}&is_support=is.false&select=*`);
    if (!p) fail('Not found.', 404);
    const q = await setContact(t, p, { phone: b.phone, email: b.email });
    await audit(t.id, me.user_id, 'team_contact', q.phone);
    return { user: userOut(q) };
  }
  if (op === 'me_contact') {
    // Your own phone number (your login) and email. Needs your current password.
    const { p, t } = await staffCaller(req, 'counter');
    if (p.is_support) fail('Not for support access.', 403);
    const chk = await fetch(`${U}/auth/v1/token?grant_type=password`, { method: 'POST', headers: H(), body: JSON.stringify({ email: staffEmail(p.phone, t.slug), password: String(b.current || '') }) });
    if (!chk.ok) fail('The current password is not right.');
    const q = await setContact(t, p, { phone: b.phone, email: b.email });
    await audit(t.id, p.user_id, 'me_contact', q.phone);
    return { user: userOut(q) };
  }
  if (op === 'data_reset') {
    // Removes test data. Custodian only, with their password and the word DELETE typed.
    const { p, t } = await staffCaller(req, 'custodian');
    if (p.is_support) fail('Only the temple custodian can do this.', 403);
    if (String(b.confirm || '').trim() !== 'DELETE') fail('Type DELETE to confirm.');
    const what = { r: !!b.receipts, e: !!b.expenses, o: !!b.offerings };
    if (!what.r && !what.e && !what.o) fail('Pick what to remove.');
    const chk = await fetch(`${U}/auth/v1/token?grant_type=password`, { method: 'POST', headers: H(), body: JSON.stringify({ email: staffEmail(p.phone, t.slug), password: String(b.password || '') }) });
    if (!chk.ok) fail('The password is not right.');
    const r = await fetch(`${U}/rest/v1/rpc/temple_reset`, { method: 'POST', headers: H(), body: JSON.stringify({ tid: t.id, del_receipts: what.r, del_expenses: what.e, del_offerings: what.o, by_user: p.user_id }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) fail((d && d.message && /receipts/.test(d.message)) ? d.message : 'The data could not be removed. Please try again.', 400);
    return d;
  }
  if (op === 'login_email') {
    // Sign in with the email saved on your profile instead of the phone number.
    const t = await templeBySlug(b.slug), e = String(b.email || '').trim().toLowerCase();
    const bad = () => fail('Email or password is not right.', 401);
    if (!t || !goodEmail(e) || !b.password) bad();
    const p = (await rest(`profiles?temple_id=eq.${t.id}&active=is.true&email=not.is.null&select=user_id,phone,email`)).find(x => x.email.toLowerCase() === e);
    if (!p) bad();
    const r = await fetch(`${U}/auth/v1/token?grant_type=password`, { method: 'POST', headers: H(), body: JSON.stringify({ email: staffEmail(p.phone, t.slug), password: String(b.password) }) });
    if (!r.ok) bad();
    const d = await r.json();
    return { access_token: d.access_token, refresh_token: d.refresh_token, expires_in: d.expires_in, expires_at: d.expires_at, user: { id: d.user && d.user.id } };
  }
  if (op === 'forgot') {
    // Emails a link to set a new password, when this login has an email. Same answer either way.
    const t = await templeBySlug(b.slug), who = String(b.who || '').trim().toLowerCase();
    const answer = { ok: true, mail_ready: mailReady() };
    if (!t || !who || !answer.mail_ready) return answer;
    const rows = await rest(`profiles?temple_id=eq.${t.id}&active=is.true&is_support=is.false&select=*`);
    const p = who.includes('@') ? rows.find(x => (x.email || '').toLowerCase() === who) : rows.find(x => x.phone === phone10(who));
    if (!p || !p.email) return answer;
    const recent = await rest(`invite_tokens?user_id=eq.${p.user_id}&created_at=gt.${enc(new Date(Date.now() - 10 * 60e3).toISOString())}&select=user_id`);
    if (recent.length) return answer; // one email per 10 minutes
    const r = await newInvite(req, t, p.user_id, p, RESET_HOURS, true);
    await audit(t.id, p.user_id, 'password_reset_mail', r.emailed ? 'sent' : 'failed');
    return answer;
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
