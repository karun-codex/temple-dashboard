// LOCAL TESTS ONLY: the counter without internet. Run after e2e-local.js (uses its temple "krishna").
// Signs in, goes offline, types a draft, reloads (the app must still open, the draft must still be there),
// saves a receipt offline (kept on the device), reloads again, comes back online and checks it was sent once.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8080';
const SHOTS = process.env.SHOTS || '/tmp';
const ok = (c, m) => { if (!c) throw new Error('FAIL ' + m); console.log('ok  ' + m); };
const errors = [];

(async () => {
  const browser = await chromium.launch();
  for (const w of (process.env.WIDTHS || '390,1440').split(',').map(Number)) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::ERR/.test(m.text())) errors.push(m.text()); });
    const call = (method, path, body) => p.evaluate(async ([m, pa, b]) => { const { api } = await import('/assets/js/api.js'); try { return { ok: true, d: await api(m, pa, b) }; } catch (e) { return { ok: false, s: e.status, e: e.message }; } }, [method, path, body]);

    await p.goto(BASE + '/t/krishna/'); await p.waitForSelector('#lf');
    await p.fill('#lf input[name=phone]', '9847000001'); await p.fill('#lf input[name=password]', 'krishna-pass-1'); await p.click('#lf button.primary');
    await p.waitForURL('**/t/krishna/counter'); await p.waitForSelector('[data-off]');
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForSelector('[data-off]');
    ok(await p.evaluate(() => !!navigator.serviceWorker.controller), `${w}px: app saved on the device (service worker)`);
    const before = (await call('GET', '/api/receipts?date=' + new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10))).d.receipts.length;

    // Offline: type a name, reload, the app still opens and the name is still there.
    await ctx.setOffline(true);
    await p.fill('.p-name', 'Offline Devotee ' + w);
    await p.reload(); await p.waitForSelector('.p-name', { timeout: 15000 });
    ok((await p.inputValue('.p-name')) === 'Offline Devotee ' + w, `${w}px: offline reload keeps the app and the typed name`);
    await p.waitForSelector('#obx'); ok(/No internet|ഇന്റർനെറ്റ്/.test(await p.textContent('#obx')), `${w}px: pill says no internet`);

    // Save a receipt with no internet: kept on the device.
    await p.click('[data-off]'); await p.click(w >= 900 ? '#collect2' : '#collect'); await p.waitForSelector('[data-act="save"]');
    await p.click('[data-act="save"]'); await p.waitForSelector('.done-view');
    ok(/device|ഉപകരണ/.test(await p.textContent('.sheet-head h2')), `${w}px: receipt saved on this device`);
    await p.screenshot({ path: `${SHOTS}/offline-saved-${w}.png` });
    await p.click('[data-close]');
    ok(/1/.test(await p.textContent('#obx')), `${w}px: pill shows 1 waiting`);
    await p.reload(); await p.waitForSelector('#obx');
    ok(/1/.test(await p.textContent('#obx')) && (await p.inputValue('.p-name')) === '', `${w}px: after another offline reload it is still waiting, form is fresh`);
    await p.screenshot({ path: `${SHOTS}/offline-pill-${w}.png` });

    // Back online: sent by itself, exactly once.
    await ctx.setOffline(false);
    await p.waitForSelector('#obx', { state: 'detached', timeout: 30000 });
    ok(true, `${w}px: back online, sent by itself`);
    const after = await call('GET', '/api/receipts?date=' + new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10));
    ok(after.d.receipts.length === before + 1 && after.d.receipts.some(r => r.names.includes('Offline Devotee ' + w)), `${w}px: exactly one new receipt on the server`);

    // Same reference twice (a retry after a timeout) never makes a second receipt.
    const off = (await call('GET', '/api/offerings')).d.offerings[0];
    const body = { method: 'cash', client_ref: 'retrytest' + w + Date.now().toString(36), people: [{ name: 'Retry', items: [{ offering_id: off.id }] }] };
    const a = await call('POST', '/api/receipts', body), b = await call('POST', '/api/receipts', body);
    ok(a.ok && b.ok && a.d.receipt.id === b.d.receipt.id && b.d.receipt.repeat === true, `${w}px: a resend gives back the same receipt`);
    await ctx.close();
  }
  ok(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''));
  await browser.close();
  console.log('ALL OFFLINE CHECKS PASSED');
})().catch(async e => { console.error(e.message); console.error('errors:', errors.slice(0, 8)); process.exit(1); });
