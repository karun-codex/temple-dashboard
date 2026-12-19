// LOCAL TESTS ONLY: the whole live flow in a real browser against supabase/tests/local-server.js.
// Platform console → new temple → invite → custodian password → offerings, receipt, reports, team,
// devotee link, second temple kept apart, pause, support access. Fails loudly on any wrong result.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8080';
const SHOTS = process.env.SHOTS || '/tmp';
const ok = (c, m) => { if (!c) throw new Error('FAIL ' + m); console.log('ok  ' + m); };
const errors = [];

(async () => {
  const browser = await chromium.launch();
  const ctx = async (w = 1440) => { const c = await browser.newContext({ viewport: { width: w, height: 900 } }); const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); }); return p; };
  const call = (p, method, path, body) => p.evaluate(async ([m, pa, b]) => { const { api } = await import('/assets/js/api.js'); try { return { ok: true, d: await api(m, pa, b) }; } catch (e) { return { ok: false, s: e.status, e: e.message }; } }, [method, path, body]);
  const noScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

  // 1. Platform console: sign in, add a temple.
  const pf = await ctx();
  await pf.goto(BASE + '/platform');
  await pf.fill('input[name=email]', 'owner@example.com'); await pf.fill('input[name=password]', 'owner-pass-123');
  await pf.click('#pl button'); await pf.waitForSelector('#addt');
  ok(true, 'platform console sign-in');
  await pf.click('#addt');
  await pf.fill('#at input[name=name]', 'Sree Krishna Temple'); await pf.fill('#at input[name=slug]', 'krishna');
  await pf.fill('#at input[name=custodian]', 'Ravi Menon'); await pf.fill('#at input[name=phone]', '9847000001');
  await pf.click('#at button'); await pf.waitForSelector('.invite-box');
  const inv1 = (await pf.textContent('.invite-box .mono')).trim();
  ok(/\/t\/krishna\/invite\/[A-Za-z0-9_-]{20,}$/.test(inv1), 'new temple gives an invite link ' + inv1.replace(/invite\/.*/, 'invite/…'));
  ok(pf.url().endsWith('/platform/t/krishna'), 'console shows the new temple page');
  await pf.screenshot({ path: `${SHOTS}/sb-platform-temple.png` });

  // 2. Custodian opens the invite, sets a password, lands on an empty counter.
  const cu = await ctx(390);
  await cu.goto(inv1); await cu.waitForSelector('#ivf');
  ok((await cu.textContent('#ivf h2')).includes('Ravi Menon'), 'invite page greets the custodian');
  await cu.fill('#ivf input[name=password]', 'krishna-pass-1'); await cu.fill('#ivf input[name=again]', 'krishna-pass-1');
  await cu.click('#ivf button'); await cu.waitForURL('**/t/krishna/counter'); await cu.waitForSelector('.setup-note');
  ok(true, 'password set, empty counter asks for offerings');
  const reuse = await call(cu, 'GET', '/api/invite/' + inv1.split('/').pop());
  ok(!reuse.ok && reuse.s === 410, 'invite link works only once');

  // 3. Data through the app's own API layer (same code the screens use).
  ok((await call(cu, 'POST', '/api/deities', { name: 'Krishna', name_ml: 'കൃഷ്ണൻ' })).ok, 'add deity');
  const o1 = await call(cu, 'POST', '/api/offerings', { name: 'Archana', name_ml: 'അർച്ചന', price: '20', print_mode: 'combined' });
  const o2 = await call(cu, 'POST', '/api/offerings', { name: 'Ganapathi Homam', price: '150', print_mode: 'separate' });
  ok(o1.ok && o2.ok && o1.d.offering.price === 2000, 'add offerings');
  ok(!(await call(cu, 'POST', '/api/offerings', { name: 'archana', price: '5' })).ok, 'duplicate offering name refused');
  const rc = await call(cu, 'POST', '/api/receipts', { method: 'cash', phone: '9847012345', people: [
    { name: 'Anil', star: 1, items: [{ offering_id: o1.d.offering.id, qty: 2 }, { offering_id: o2.d.offering.id }] },
    { name: 'Bindu', star: 4, items: [{ offering_id: o1.d.offering.id }, { name: 'Thulabharam', price: '501', print_mode: 'separate' }] }] });
  ok(rc.ok && /-1$/.test(rc.d.receipt.code) && rc.d.receipt.total === 4000 + 15000 + 2000 + 50100, 'receipt 1 with total ₹711 ' + (rc.d?.receipt?.code || rc.e));
  ok(rc.d.receipt.url.includes('/t/krishna/r/'), 'receipt has a devotee link on the temple address');
  const list = await call(cu, 'GET', '/api/receipts?date=' + rc.d.receipt.created_at.slice(0, 10));
  ok(list.ok && list.d.receipts.length === 1 && list.d.receipts[0].names.join() === 'Anil,Bindu', 'today list');
  const sum = await call(cu, 'GET', `/api/reports/summary?from=${rc.d.receipt.created_at.slice(0, 10)}&to=${rc.d.receipt.created_at.slice(0, 10)}&basis=collected`);
  ok(sum.ok && sum.d.totals.amount === 71100 && sum.d.only_mine === false, 'custodian summary from daily totals');
  ok((await call(cu, 'GET', '/api/reports/priest?date=' + rc.d.receipt.puja_date)).d.groups.length === 3, 'priest list');
  ok((await call(cu, 'POST', '/api/expenses', { amount: '250', category: 'Other', description: 'Camphor' })).ok, 'add expense');
  ok((await call(cu, 'GET', '/api/reports/month')).d.categories[0].amount === 25000, 'month report');
  ok((await call(cu, 'GET', '/api/people?phone=9847012345')).d.people.length === 2, 'phone recall');
  ok((await call(cu, 'PUT', '/api/settings', { caption: 'Test caption', receipt: { prefix: 'skt-1' } })).d.temple.settings.receipt.prefix === 'SKT1', 'settings save');
  ok((await call(cu, 'PUT', '/api/settings/payments', { methods: ['cash', 'upi'], upi_vpa: 'krishna@upi', upi_name: 'Krishna Temple' })).ok, 'payment settings save');
  const tm = await call(cu, 'POST', '/api/team', { name: 'Counter One', phone: '9847000002', role: 'counter' });
  ok(tm.ok && tm.d.invite_url.includes('/t/krishna/invite/'), 'custodian adds counter staff with invite link');

  // 4. Devotee link (no login).
  const dv = await ctx(390);
  await dv.goto(rc.d.receipt.url); await dv.waitForSelector('.rp-code');
  ok((await dv.textContent('.rp-code')).trim() === 'SKT1-' + rc.d.receipt.code, 'devotee page shows the receipt (new prefix)');
  await dv.click('#dv'); await dv.waitForSelector('.rp-done');
  ok(true, 'devotee confirms details');
  await dv.goto(BASE + '/t/krishna/r/abcdefghijklmnopqrstuvwxyz123456'); await dv.waitForSelector('main.plain-card');
  ok((await dv.textContent('main')).includes('contact the temple office'), 'unknown/old link asks to contact the temple');

  // 5. Counter staff: own login, limited rights.
  const cs = await ctx(1440);
  await cs.goto(tm.d.invite_url); await cs.waitForSelector('#ivf');
  await cs.fill('#ivf input[name=password]', 'counter-pass-1'); await cs.fill('#ivf input[name=again]', 'counter-pass-1');
  await cs.click('#ivf button'); await cs.waitForURL('**/t/krishna/counter');
  ok(!(await call(cs, 'GET', '/api/expenses')).ok, 'counter staff cannot see expenses');
  ok(!(await call(cs, 'POST', '/api/offerings', { name: 'X', price: '1' })).ok, 'counter staff cannot add offerings');
  const cs2 = await call(cs, 'POST', '/api/receipts', { method: 'upi', paid: false, people: [{ name: 'Chandran', items: [{ offering_id: o1.d.offering.id }] }] });
  ok(cs2.ok && /^SKT1-\d{4}-2$/.test(cs2.d.receipt.code) && cs2.d.receipt.pay_status === 'pending', 'counter staff receipt 2, pending UPI ' + cs2.d?.receipt?.code);
  ok((await call(cs, 'POST', `/api/receipts/${cs2.d.receipt.id}/paid`, { method: 'upi' })).d.receipt.pay_status === 'paid', 'mark paid');
  ok(!(await call(cs, 'POST', `/api/receipts/${rc.d.receipt.id}/cancel`, { reason: 'x' })).ok, 'counter staff cannot cancel');
  const s2 = await call(cs, 'GET', `/api/reports/summary?from=${rc.d.receipt.created_at.slice(0, 10)}&to=${rc.d.receipt.created_at.slice(0, 10)}`);
  ok(s2.d.only_mine && s2.d.totals.receipts === 1, 'counter staff report shows only their own');

  // 6. Second temple with the same custodian phone: logins kept apart.
  await pf.goto(BASE + '/platform'); await pf.click('#addt');
  await pf.fill('#at input[name=name]', 'Sree Bhagavathi Temple'); await pf.fill('#at input[name=slug]', 'devi');
  await pf.fill('#at input[name=custodian]', 'Ravi Menon'); await pf.fill('#at input[name=phone]', '9847000001');
  await pf.click('#at button'); await pf.waitForSelector('.invite-box');
  const inv2 = (await pf.textContent('.invite-box .mono')).trim();
  const d2 = await ctx(1440);
  await d2.goto(inv2); await d2.waitForSelector('#ivf');
  await d2.fill('#ivf input[name=password]', 'devi-pass-1'); await d2.fill('#ivf input[name=again]', 'devi-pass-1');
  await d2.click('#ivf button'); await d2.waitForURL('**/t/devi/counter');
  ok((await call(d2, 'GET', '/api/offerings')).d.offerings.length === 0, 'second temple starts empty');
  ok((await call(d2, 'GET', '/api/receipts?q=anil')).d.receipts.length === 0, 'second temple cannot find the first temple’s receipts');
  const x = await ctx(1440); await x.goto(BASE + '/t/krishna/'); await x.waitForSelector('#lf');
  ok(!(await call(x, 'POST', '/api/login', { phone: '9847000001', password: 'devi-pass-1' })).ok, 'devi password does not open krishna');
  ok((await call(x, 'POST', '/api/login', { phone: '9847000001', password: 'krishna-pass-1' })).ok, 'krishna password opens krishna');

  // 7. Pause, support access, visit shown to the custodian.
  await pf.goto(BASE + '/platform/t/krishna'); await pf.waitForSelector('#ts');
  await pf.check('#ts input[value=paused]'); await pf.click('#ts button'); await pf.waitForTimeout(800);
  const y = await ctx(1440); await y.goto(BASE + '/t/krishna/'); await y.waitForSelector('main.plain-card');
  ok((await y.textContent('main')).includes('paused'), 'paused temple shows the paused page');
  const po = await call(cs, 'GET', '/api/offerings');
  ok(po.ok && po.d.offerings.length === 0, 'paused temple: staff see no data');
  ok(!(await call(cs, 'POST', '/api/receipts', { people: [{ name: 'P', items: [{ offering_id: o1.d.offering.id }] }] })).ok, 'paused temple: staff cannot book');
  await pf.click('#sup'); await pf.waitForURL('**/t/krishna/counter'); await pf.waitForSelector('.support-bar');
  ok(true, 'support opens the paused temple with the support bar');
  await pf.screenshot({ path: `${SHOTS}/sb-support.png` });
  await pf.click('#endsup'); await pf.waitForURL('**/platform/t/krishna'); await pf.waitForSelector('#ts');
  await pf.check('#ts input[value=active]'); await pf.click('#ts button'); await pf.waitForTimeout(800);
  const team = await call(cu, 'GET', '/api/team');
  ok(team.ok && team.d.team.every(u => !u.support) && team.d.support_visits.length === 1, 'team hides support, shows the visit');

  // 8. Every screen at phone and desktop width: no errors, no sideways scroll.
  for (const w of (process.env.WIDTHS || '390,768,1024,1309,1440').split(',').map(Number)) {
    const p = await ctx(w); await p.goto(BASE + '/t/krishna/'); await p.waitForSelector('#lf');
    await p.fill('input[name=phone]', '9847000001'); await p.fill('input[name=password]', 'krishna-pass-1'); await p.click('#lf button.primary');
    await p.waitForURL('**/t/krishna/counter');
    for (const v of ['counter', 'today', 'receipts', 'reports', 'offerings', 'expenses', 'team', 'settings']) {
      await p.goto(`${BASE}/t/krishna/${v}`); await p.waitForSelector('#view > *', { timeout: 15000 }); await p.waitForTimeout(500);
      ok(await noScroll(p), `${v} at ${w}px: no sideways scroll`);
      if (v === 'counter' || v === 'reports') await p.screenshot({ path: `${SHOTS}/sb-${v}-${w}.png` });
    }
  }
  ok(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''));
  await browser.close();
  console.log('ALL E2E CHECKS PASSED');
})().catch(async e => { console.error(e.message); console.error('errors:', errors.slice(0, 8)); process.exit(1); });
