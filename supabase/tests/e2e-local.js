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
  ok(!(await dv.$('#dv')) && !!(await dv.$('.rp-fix')), 'paid receipt: no "details are correct", shows "Need a correction? Contact the temple office"');
  await dv.screenshot({ path: `${SHOTS}/sb-devotee-paid-390.png`, fullPage: true });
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
  await dv.goto(cs2.d.receipt.url); await dv.waitForSelector('#dv');
  await dv.click('#dv'); await dv.waitForSelector('.rp-done');
  ok(true, 'not paid receipt: devotee confirms details before paying');
  ok((await call(cs, 'POST', `/api/receipts/${cs2.d.receipt.id}/paid`, { method: 'upi' })).d.receipt.pay_status === 'paid', 'mark paid');
  ok(!(await call(cs, 'POST', `/api/receipts/${rc.d.receipt.id}/cancel`, { reason: 'x' })).ok, 'counter staff cannot cancel');
  const s2 = await call(cs, 'GET', `/api/reports/summary?from=${rc.d.receipt.created_at.slice(0, 10)}&to=${rc.d.receipt.created_at.slice(0, 10)}`);
  ok(s2.d.only_mine && s2.d.totals.receipts === 1, 'counter staff report shows only their own');
  const day = rc.d.receipt.created_at.slice(0, 10);
  const st = await call(cu, 'GET', `/api/reports/staff?from=${day}&to=${day}`);
  const rv = st.d?.staff?.find(x => x.name === 'Ravi Menon'), c1 = st.d?.staff?.find(x => x.name === 'Counter One');
  ok(st.ok && st.d.staff.length === 2 && rv.n === 1 && rv.amount === 71100 && rv.cash === 71100 && c1.n === 1 && c1.upi === 2000 && c1.pending === 0, 'custodian sees receipts and money per staff member');
  ok(!(await call(cs, 'GET', `/api/reports/staff?from=${day}&to=${day}`)).ok, 'counter staff cannot see the staff report');

  const cx = await call(cu, 'POST', '/api/receipts', { method: 'cash', people: [{ name: 'Mistake', items: [{ offering_id: o1.d.offering.id }] }] });
  ok((await call(cu, 'POST', `/api/receipts/${cx.d.receipt.id}/cancel`, { reason: 'Wrong entry' })).ok, 'custodian cancels a receipt');
  const st2 = (await call(cu, 'GET', `/api/reports/staff?from=${day}&to=${day}`)).d.staff.find(x => x.name === 'Ravi Menon');
  ok(st2.n === 1 && st2.amount === 71100 && st2.cancelled === 1 && st2.cancelled_amount === 2000, 'staff report: cancelled counted apart, not in the total');
  const ad = await call(cu, 'POST', '/api/receipts', { method: 'cash', adjust: '-5', adjust_note: 'Rounded off', people: [{ name: 'Adj', items: [{ offering_id: o1.d.offering.id }] }] });
  ok(ad.ok && ad.d.receipt.total === 1500 && ad.d.receipt.adjust === -500 && ad.d.receipt.adjust_note === 'Rounded off', 'receipt with a -₹5 adjustment: total ₹15');
  ok(!(await call(cu, 'POST', '/api/receipts', { method: 'cash', adjust: '10', people: [{ name: 'Adj', items: [{ offering_id: o1.d.offering.id }] }] })).ok, 'adjustment without a reason refused');
  const st3 = (await call(cu, 'GET', `/api/reports/staff?from=${day}&to=${day}`)).d.staff.find(x => x.name === 'Ravi Menon');
  ok(st3.adjust === -500 && st3.adjust_n === 1 && st3.amount === 71100 + 1500, 'staff report shows the adjustment');
  const sm = await call(cu, 'GET', `/api/reports/summary?from=${day}&to=${day}&basis=collected`);
  ok(sm.d.offerings.some(o => o.name === 'Adjustment' && o.amount === -500) && sm.d.offerings.reduce((a2, o) => a2 + o.amount, 0) === sm.d.totals.amount, 'offering report: Adjustment line, offerings add up to the money total');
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

  // 7b. Email logins, forgot password, phone change, team edit, custodian edit/remove, Manglish, delete temple.
  const mail = (to) => fetch(`${BASE}/_mail/last?to=${encodeURIComponent(to)}`).then(r => r.ok ? r.json() : null);
  const linkIn = (m) => (m.textContent.match(/https?:\/\/\S+\/invite\/[A-Za-z0-9_-]+/) || [])[0];
  const tm3 = await call(cu, 'POST', '/api/team', { name: 'Manager Mail', phone: '9847000003', email: 'Manager@Example.com', role: 'manager' });
  ok(tm3.ok && tm3.d.emailed === true && tm3.d.email === 'manager@example.com', 'staff with an email: invite also emailed');
  const m1 = await mail('manager@example.com');
  ok(m1 && linkIn(m1) === tm3.d.invite_url && /Your login for/.test(m1.subject), 'invite email has the same one-time link');
  const mg = await ctx(390);
  await mg.goto(linkIn(m1)); await mg.waitForSelector('#ivf');
  await mg.fill('#ivf input[name=password]', 'manager-pass-1'); await mg.fill('#ivf input[name=again]', 'manager-pass-1');
  await mg.click('#ivf button'); await mg.waitForURL('**/t/krishna/counter');
  const el = await ctx(390); await el.goto(BASE + '/t/krishna/'); await el.waitForSelector('#lf');
  await el.fill('#lf input[name=phone]', 'manager@example.com'); await el.fill('#lf input[name=password]', 'manager-pass-1');
  await el.click('#lf button.primary'); await el.waitForURL('**/t/krishna/counter');
  ok(true, 'sign in with email on the login screen');
  ok(!(await call(x, 'POST', '/api/login', { phone: 'manager@example.com', password: 'wrong-pass-9' })).ok, 'email with a wrong password refused');
  // Forgot password from the login screen
  const fg = await ctx(390); await fg.goto(BASE + '/t/krishna/'); await fg.waitForSelector('#lf');
  await fg.fill('#lf input[name=phone]', '9847000003'); await fg.click('#fpw'); await fg.waitForSelector('#fps');
  await fg.click('#fps'); await fg.waitForSelector('#fpok:not(.hidden)');
  ok((await fg.textContent('#fpok')).includes('on its way'), 'forgot password: calm answer');
  await fg.screenshot({ path: `${SHOTS}/sb-forgot-390.png` });
  const m2 = await mail('manager@example.com');
  ok(m2 && /New password for/.test(m2.subject) && linkIn(m2), 'reset email sent with a link');
  ok((await call(x, 'POST', '/api/forgot', { who: '9847000003' })).ok, 'second ask answers the same');
  ok(linkIn(await mail('manager@example.com')) === linkIn(m2), 'but no second email within 10 minutes');
  ok((await call(x, 'POST', '/api/forgot', { who: 'nobody@example.com' })).d.mail_ready === true, 'unknown email gets the same answer');
  await fg.goto(linkIn(m2)); await fg.waitForSelector('#ivf');
  await fg.fill('#ivf input[name=password]', 'manager-pass-2'); await fg.fill('#ivf input[name=again]', 'manager-pass-2');
  await fg.click('#ivf button'); await fg.waitForURL('**/t/krishna/counter');
  ok(!(await call(x, 'POST', '/api/login', { phone: '9847000003', password: 'manager-pass-1' })).ok, 'old password stops after reset');
  // Own phone change (needs current password)
  ok(!(await call(fg, 'POST', '/api/me/contact', { current: 'nope-nope-1', phone: '9847000009', email: 'manager@example.com' })).ok, 'phone change refused with a wrong password');
  ok(!(await call(fg, 'POST', '/api/me/contact', { current: 'manager-pass-2', phone: '9847000001', email: 'manager@example.com' })).ok, 'phone change refused when the number is taken');
  const mc = await call(fg, 'POST', '/api/me/contact', { current: 'manager-pass-2', phone: '9847000009', email: 'mgr@example.com' });
  ok(mc.ok && mc.d.user.phone === '9847000009' && mc.d.user.email === 'mgr@example.com', 'own phone and email changed');
  ok((await call(x, 'POST', '/api/login', { phone: '9847000009', password: 'manager-pass-2' })).ok, 'new number signs in, same password');
  ok(!(await call(x, 'POST', '/api/login', { phone: '9847000003', password: 'manager-pass-2' })).ok, 'old number no longer signs in');
  // Custodian edits a team member's phone and email (Team screen)
  await cu.goto(BASE + '/t/krishna/team'); await cu.waitForSelector('[data-u]');
  const rowId = (await call(cu, 'GET', '/api/team')).d.team.find(u => u.phone === '9847000002').id;
  await cu.click(`[data-u="${rowId}"]`); await cu.waitForSelector('#tf');
  ok(true, 'team row opens the edit sheet (live ids)');
  await cu.fill('#tf input[name=phone]', '9847000012'); await cu.fill('#tf input[name=email]', 'counter@example.com');
  await cu.screenshot({ path: `${SHOTS}/sb-team-edit-390.png` });
  const r2 = await call(cu, 'PUT', '/api/team/' + rowId, { name: 'Counter One', role: 'counter', active: true, phone: '9847000012', email: 'counter@example.com' });
  ok(r2.ok, 'custodian changes staff phone and email');
  ok((await call(x, 'POST', '/api/login', { phone: '9847000012', password: 'counter-pass-1' })).ok, 'staff signs in with the new number');
  ok(!(await call(cs, 'POST', '/api/team', { name: 'Z', phone: '9847000013', role: 'counter' })).ok, 'counter staff cannot add team');
  // Manglish in the offering form
  await cu.goto(BASE + '/t/krishna/offerings'); await cu.waitForSelector('#add'); await cu.click('#add');
  await cu.waitForSelector('input[name=name_ml]');
  await cu.type('input[name=name]', 'Pushpanjali', { delay: 10 });
  const auto = await cu.inputValue('input[name=name_ml]');
  ok(/^[\u0D00-\u0D7F]+$/.test(auto), 'English name fills the Malayalam field: ' + auto);
  await cu.fill('input[name=name_ml]', ''); await cu.type('input[name=name_ml]', 'neyy vilakk ', { delay: 10 });
  const typed = (await cu.inputValue('input[name=name_ml]')).trim();
  ok(/^[\u0D00-\u0D7F ]+$/.test(typed) && typed.includes(' '), 'Manglish typed in the Malayalam field: ' + typed);
  await cu.screenshot({ path: `${SHOTS}/sb-manglish-390.png` });
  await cu.keyboard.press('Escape');
  // Adjustment on the Collect screen
  await cu.goto(BASE + '/t/krishna/counter'); await cu.waitForSelector('[data-off]');
  await cu.fill('.p-name', 'Adjust Test'); await cu.click('[data-off]'); await cu.click('#collect'); await cu.waitForSelector('#adj summary');
  ok(await cu.$$eval('[data-pm]', b => b.length) === 0, 'Collect: one name, one offering → no print choices');
  await cu.click('#adj summary'); await cu.fill('#adja', '10'); await cu.click('[data-an="Last balance"]');
  ok((await cu.textContent('#cotot')).includes('30'), 'Collect: +₹10 adjustment makes the total ₹30');
  await cu.screenshot({ path: `${SHOTS}/sb-adjust-390.png` });
  await cu.click('[data-act="save"]'); await cu.waitForSelector('.done-view');
  const lastR = (await call(cu, 'GET', '/api/receipts?date=' + day)).d.receipts[0];
  const lastD = await call(cu, 'GET', '/api/receipts/' + lastR.id);
  ok(lastD.d.receipt.total === 3000 && lastD.d.receipt.adjust === 1000 && lastD.d.receipt.adjust_note.length > 0, 'saved with the adjustment and its reason');
  await cu.click('[data-close]');
  // Offerings for everyone + an extra for one name (no mode switch)
  await cu.goto(BASE + '/t/krishna/counter'); await cu.waitForSelector('[data-off]');
  const archId = o1.d.offering.id, homId = o2.d.offering.id;
  await cu.fill('[data-name="0"]', 'Group One'); await cu.click(`[data-off="${archId}"]`);
  await cu.click('#addp2'); await cu.fill('[data-name="1"]', 'Group Two');
  await cu.click('#addp2'); await cu.fill('[data-name="2"]', 'Group Three');
  await cu.click('[data-target="2"]'); await cu.waitForSelector('.person.target');
  await cu.click(`[data-off="${homId}"]`); await cu.click(`[data-off="${homId}"]`); await cu.click(`[data-off="${homId}"]`);
  ok((await cu.textContent('#tot')).includes('210'), 'Homam tapped 3 times for name 3 is still once (tap again = take off, tap = add)');
  await cu.click(`[data-off="${archId}"]`);
  ok((await cu.textContent('#tot')).includes('210'), 'Archana already for everyone: not added again for name 3');
  await cu.click('.target-note [data-target="-1"]');
  await cu.click(`[data-off="${archId}"]`); await cu.click(`[data-off="${archId}"]`);
  ok((await cu.textContent('#tot')).includes('210'), 'tapping a "for everyone" offering twice takes it off and puts it back');
  ok((await cu.textContent(`[data-off="${archId}"] .qty`)).trim() === '3', 'tile shows how many names get it (3)');
  await cu.click('#addp2'); await cu.fill('[data-name="3"]', 'group one');
  await cu.waitForSelector('.dup-note');
  ok((await cu.textContent('#tot')).includes('210'), 'same name typed twice: not counted again');
  await cu.click('[data-remove="3"]');
  ok((await cu.textContent('#tot')).includes('210'), 'Archana for 3 names + Ganapathi Homam only for the 3rd = ₹210');
  await cu.screenshot({ path: `${SHOTS}/sb-counter-extra-390.png`, fullPage: true });
  await cu.click('#collect'); await cu.waitForSelector('#cofoot');
  ok(await cu.$$eval('[data-pm]', b => b.length) >= 2, 'Collect: print choices shown when they differ');
  await cu.fill('#cop', '9847055555');
  await cu.screenshot({ path: `${SHOTS}/sb-collect-390.png`, fullPage: true });
  const pop = cu.context().waitForEvent('page');
  await cu.click('[data-act="confirm"]'); await cu.waitForSelector('[data-d="paid"]');
  const waPage = await pop; ok(/wa\.me\/919847055555/.test(waPage.url()) || waPage.url() === 'about:blank', 'confirm first: WhatsApp opens for the phone'); await waPage.close();
  let cr = (await call(cu, 'GET', '/api/receipts?date=' + day)).d.receipts[0];
  let crd = (await call(cu, 'GET', '/api/receipts/' + cr.id)).d.receipt;
  ok(crd.pay_status === 'pending' && crd.total === 21000 && crd.people.length === 3 && crd.people[2].items.length === 2 && crd.people[0].items.length === 1, 'confirm first: saved as not paid, extra only on name 3');
  await cu.screenshot({ path: `${SHOTS}/sb-done-notpaid-390.png` });
  await cu.click('[data-d="paid"]'); await cu.waitForSelector('[data-d="print"]');
  await cu.waitForFunction(() => !document.querySelector('[data-d="paid"]'));
  crd = (await call(cu, 'GET', '/api/receipts/' + cr.id)).d.receipt;
  ok(crd.pay_status === 'paid', 'Payment received on the done screen marks it paid');
  await cu.click('.sheet-foot [data-close]');
  // Counter staff: no adjustment (screen and server)
  await cs.goto(BASE + '/t/krishna/'); await cs.waitForSelector('#lf, [data-off]');
  if (await cs.$('#lf')) { await cs.fill('input[name=phone]', '9847000012'); await cs.fill('input[name=password]', 'counter-pass-1'); await cs.click('#lf button.primary'); }
  await cs.waitForSelector('[data-off]');
  await cs.fill('[data-name="0"]', 'Staff Test'); await cs.click('[data-off]'); await cs.click('#collect2'); await cs.waitForSelector('#cofoot');
  ok(!(await cs.$('#adj')), 'counter staff: no Adjust amount on Collect');
  await cs.keyboard.press('Escape');
  ok(!(await call(cs, 'POST', '/api/receipts', { adjust: '5', adjust_note: 'x', people: [{ name: 'A', items: [{ offering_id: archId }] }] })).ok, 'counter staff adjustment refused by the server');
  // Next receipt number (continue a receipt book)
  const rcn = await call(cu, 'GET', '/api/data/counter');
  ok(rcn.ok && rcn.d.next >= 2, 'next receipt number shown ' + rcn.d?.sample);
  ok(!(await call(cu, 'PUT', '/api/data/counter', { next: 1 })).ok, 'a used receipt number is refused');
  ok(!(await call(cs, 'PUT', '/api/data/counter', { next: 9000 })).ok, 'counter staff cannot change the number');
  const setN = await call(cu, 'PUT', '/api/data/counter', { next: 4521 });
  ok(setN.ok && /-4521$/.test(setN.d.sample), 'next number set to 4521');
  const r4521 = await call(cu, 'POST', '/api/receipts', { method: 'cash', people: [{ name: 'Book', items: [{ offering_id: archId }] }] });
  ok(/-4521$/.test(r4521.d.receipt.code), 'the next receipt is 4521: ' + r4521.d.receipt.code);
  // Backup → remove test data → restore
  await cu.goto(BASE + '/t/krishna/settings'); await cu.waitForSelector('#bk-down');
  const dl = cu.waitForEvent('download'); await cu.click('#bk-down'); const file = await dl;
  ok(/krishna-backup-\d{4}-\d{2}-\d{2}\.json$/.test(file.suggestedFilename()), 'backup file downloads: ' + file.suggestedFilename());
  const fs = require('fs'); const backup = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  const nBefore = backup.receipts.length;
  ok(backup.format === 'temple-counter-backup' && nBefore >= 5 && backup.offerings.length >= 2, `backup holds ${nBefore} receipts`);
  ok(!(await call(cu, 'POST', '/api/data/reset', { confirm: 'DELETE', password: 'wrong-pass', receipts: true })).ok, 'remove: wrong password refused');
  ok(!(await call(cu, 'POST', '/api/data/reset', { confirm: 'delete', password: 'krishna-pass-1', receipts: true })).ok, 'remove: DELETE must be typed');
  ok(!(await call(cs, 'POST', '/api/data/reset', { confirm: 'DELETE', password: 'counter-pass-1', receipts: true })).ok, 'remove: counter staff refused');
  await cu.click('#datasec details summary'); await cu.check('#rmform [name=receipts]');
  await cu.fill('#rmform [name=password]', 'krishna-pass-1'); await cu.fill('#rmform [name=confirm]', 'DELETE');
  await cu.screenshot({ path: `${SHOTS}/sb-data-390.png`, fullPage: true });
  await cu.click('#rmform button'); await cu.waitForSelector('dialog [data-ok]'); await cu.click('dialog [data-ok]');
  await cu.waitForFunction(() => /Removed|മായ്ച്ചു/.test(document.querySelector('#bk-msg').textContent));
  ok((await call(cu, 'GET', '/api/receipts')).d.receipts.length === 0, 'test receipts removed');
  const oa = (await call(cu, 'GET', '/api/offerings')).d.offerings;
  ok(oa.length >= 2, 'offerings kept when only receipts are removed');
  await cu.setInputFiles('#bk-up', await file.path()); await cu.waitForSelector('dialog [data-ok]'); await cu.click('dialog [data-ok]');
  await cu.waitForFunction(() => /Restored|ചേർത്തു/.test(document.querySelector('#bk-msg').textContent), null, { timeout: 20000 });
  const back = await call(cu, 'GET', '/api/data/export');
  ok(back.d.receipts.length === nBefore, `restore brings back all ${nBefore} receipts`);
  ok(/-4522$/.test((await call(cu, 'GET', '/api/data/counter')).d.sample), 'numbering continues after restore');
  const again = await call(cu, 'POST', '/api/data/import', { file: backup });
  ok(again.ok && again.d.added === 0 && again.d.skipped === nBefore, 'restoring twice adds nothing');
  const sm2 = await call(cu, 'GET', `/api/reports/staff?from=${day}&to=${day}`);
  ok(sm2.ok && sm2.d.staff.length > 0, 'reports work after restore');
  // Console: custodian add with email, edit, remove
  const ca = await call(pf, 'POST', '/api/platform/temples/krishna', { act: 'custodian_add', name: 'Second Custodian', phone: '9847000021', email: 'cust2@example.com' });
  ok(ca.ok && ca.d.emailed === true, 'console adds a custodian with email');
  const c2 = ca.d.temple.custodians.find(u => u.phone === '9847000021');
  const ce = await call(pf, 'POST', '/api/platform/temples/krishna', { act: 'custodian_edit', uid: c2.id, name: 'Second Custodian K', phone: '9847000022', email: 'cust2@example.com' });
  ok(ce.ok && ce.d.temple.custodians.some(u => u.phone === '9847000022' && u.name === 'Second Custodian K'), 'console edits a custodian');
  await pf.goto(BASE + '/platform/t/krishna'); await pf.waitForSelector(`[data-crm="${c2.id}"]`);
  pf.once('dialog', d => d.accept());
  await pf.click(`[data-crm="${c2.id}"]`); await pf.waitForFunction((id) => !document.querySelector(`[data-crm="${id}"]`), c2.id);
  ok(true, 'console removes a custodian');
  ok(!(await call(x, 'POST', '/api/forgot', { who: 'cust2@example.com' })).d.x, 'removed custodian: forgot gives nothing away');
  await pf.screenshot({ path: `${SHOTS}/sb-platform-custodians.png`, fullPage: true });
  // Console: delete a whole temple (devi)
  await pf.goto(BASE + '/platform/t/devi'); await pf.waitForSelector('#del');
  await pf.fill('#del input[name=confirm]', 'wrong'); await pf.click('#del button'); await pf.waitForTimeout(400);
  ok(pf.url().endsWith('/platform/t/devi'), 'delete needs the exact sub-address');
  pf.once('dialog', d => d.accept());
  await pf.fill('#del input[name=confirm]', 'devi'); await pf.click('#del button'); await pf.waitForURL(/\/platform$/);
  const gone = await ctx(390); await gone.goto(BASE + '/t/devi/'); await gone.waitForSelector('main.plain-card');
  ok((await gone.textContent('main')).toLowerCase().includes('not found'), 'deleted temple shows Temple not found');
  ok((await call(x, 'POST', '/api/login', { phone: '9847000001', password: 'krishna-pass-1' })).ok, 'other temple untouched');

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
