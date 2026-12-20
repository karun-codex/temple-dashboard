// Settings: temple details, look (colours, logo, picture), slips, language, expense categories, payments.
import { state, get, put, api } from '../api.js';
import { $, esc, icon, toast, busy, can, confirmSheet } from '../ui.js';
import { t } from '../i18n.js';
import { applyTheme, renderFrame } from '../shell.js';

let root, S, info;

export async function render(el) {
  root = el;
  info = await get('/api/settings');
  S = structuredClone(info.temple.settings);
  const name = info.temple.name;
  const P = info.payments;
  el.innerHTML = `<div class="page-head"><div><h1>${esc(t('Settings'))}</h1><p>Everything here shows on the login, slips and receipt links.</p></div></div>
  <div class="set-grid">
  <form class="set-sec" data-sec="temple"><h2>${esc(t('Temple'))}</h2>
    <div class="grid2"><label>Temple name (English)<input name="name" required maxlength="160" value="${esc(name)}"></label>
      <label>ക്ഷേത്രത്തിന്റെ പേര് (മലയാളം)<input name="name_ml" lang="ml" maxlength="200" value="${esc(S.name_ml)}"></label></div>
    <div class="grid2"><label>Short name <span class="hint">top bar and phone icon</span><input name="short" maxlength="40" value="${esc(S.short)}"></label>
      <label>Place<input name="place" maxlength="120" value="${esc(S.place)}" placeholder="e.g. Kottarakkara, Kollam"></label></div>
    <div class="grid2"><label>Caption (English)<input name="caption" maxlength="200" value="${esc(S.caption)}"></label>
      <label>Caption (മലയാളം)<input name="caption_ml" lang="ml" maxlength="240" value="${esc(S.caption_ml)}"></label></div>
    <div class="grid2"><label>Office phone<input name="phone" type="tel" maxlength="40" value="${esc(S.phone)}"></label>
      <label>Address<input name="address" maxlength="300" value="${esc(S.address)}"></label></div>
    <button class="btn primary">${esc(t('Save'))}</button></form>

  <form class="set-sec" data-sec="look"><h2>${esc(t('Look'))}</h2><p class="muted">Pick a Kerala tone, or any colour. You see it change right away.</p>
    <div class="swatches" role="group" aria-label="Colour themes">${Object.entries(info.themes).map(([k, v]) => `<button class="swatch" type="button" data-theme="${k}" aria-pressed="${S.theme.preset === k}" style="--sw-accent:${v.accent}"><i style="background:${v.primary}"></i>${esc(v.label)}</button>`).join('')}</div>
    <div class="row"><label class="row" style="font-weight:600">Main colour <input type="color" name="primary" value="${esc(S.theme.primary)}"></label>
      <label class="row" style="font-weight:600">Brass / accent <input type="color" name="accent" value="${esc(S.theme.accent)}"></label></div>
    <div class="img-field"><span class="prev" id="pv-logo" style="background-image:${S.logo ? `url('${esc(S.logo)}')` : 'none'}"></span>
      <div class="stack" style="gap:6px"><strong>Logo</strong><span class="muted small">Square works best. Also used as the phone app icon.</span>
        <div class="row"><label class="btn small">Upload<input type="file" accept="image/png,image/jpeg,image/webp" data-up="logo" class="sr"></label>${S.logo ? '<button class="btn small ghost" type="button" data-clear="logo">Remove</button>' : ''}</div></div></div>
    <div class="img-field"><span class="prev wide" id="pv-hero" style="background-image:${S.hero ? `url('${esc(S.hero)}')` : 'none'}"></span>
      <div class="stack" style="gap:6px"><strong>Main picture</strong><span class="muted small">The temple, gopuram or deity. Shown behind the name on the sign-in page.</span>
        <div class="row"><label class="btn small">Upload<input type="file" accept="image/png,image/jpeg,image/webp" data-up="hero" class="sr"></label>${S.hero ? '<button class="btn small ghost" type="button" data-clear="hero">Remove</button>' : ''}</div></div></div>
    <button class="btn primary">${esc(t('Save'))}</button></form>

  <form class="set-sec" data-sec="slips"><h2>${esc(t('Slips'))}</h2>
    <div class="grid2"><label>Language on slips<select name="lang"><option value="both" ${S.receipt.lang === 'both' ? 'selected' : ''}>Malayalam and English</option><option value="ml" ${S.receipt.lang === 'ml' ? 'selected' : ''}>Malayalam</option><option value="en" ${S.receipt.lang === 'en' ? 'selected' : ''}>English</option></select></label>
      <label>Paper<select name="paper"><option value="80" ${S.receipt.paper === '80' ? 'selected' : ''}>Thermal 80 mm</option><option value="58" ${S.receipt.paper === '58' ? 'selected' : ''}>Thermal 58 mm</option><option value="a4" ${S.receipt.paper === 'a4' ? 'selected' : ''}>A4 / normal printer</option></select></label></div>
    <div class="grid2"><label>Top line <span class="hint">e.g. ഓം നമഃ ശിവായ</span><input name="header" maxlength="200" value="${esc(S.receipt.header)}"></label>
      <label>Bottom line<input name="footer" maxlength="200" value="${esc(S.receipt.footer)}" placeholder="Please keep this slip"></label></div>
    <label>Receipt number prefix <span class="hint">letters only, e.g. SMT → SMT-2627-41</span><input name="prefix" maxlength="8" value="${esc(S.receipt.prefix)}" style="text-transform:uppercase"></label>
    <label class="check"><input type="checkbox" name="link_qr" ${S.receipt.link_qr ? 'checked' : ''}> <span>Print a QR code on the slip that opens the receipt link</span></label>
    <button class="btn primary">${esc(t('Save'))}</button></form>

  <form class="set-sec" data-sec="lang"><h2>${esc(t('Language'))}</h2><p class="muted">Language of the staff app.</p>
    <div class="seg" role="radiogroup"><label><input type="radio" name="ui_lang" value="ml" ${S.ui_lang === 'ml' ? 'checked' : ''}><span lang="ml">മലയാളം</span></label><label><input type="radio" name="ui_lang" value="en" ${S.ui_lang === 'en' ? 'checked' : ''}><span>English</span></label></div>
    <h2 style="margin-top:8px">Expense categories</h2><label>One per line<textarea name="cats" rows="6">${esc(S.expense_categories.join('\n'))}</textarea></label>
    <button class="btn primary">${esc(t('Save'))}</button></form>

  ${P ? `<form class="set-sec" data-sec="pay"><h2>${esc(t('Payments'))}</h2><p class="muted">Cash always works. Money from UPI and Razorpay goes straight to this temple's own account.</p>
    <div class="stack" style="gap:6px"><p style="font-weight:600;color:var(--ink-2);font-size:.9rem">At the counter</p><div class="row">
      <label class="check"><input type="checkbox" checked disabled> <span>Cash</span></label>
      <label class="check"><input type="checkbox" name="m_upi" ${P.methods.includes('upi') ? 'checked' : ''}> <span>UPI QR</span></label>
      <label class="check"><input type="checkbox" name="m_card" ${P.methods.includes('card') ? 'checked' : ''}> <span>Card (machine)</span></label></div></div>
    <div class="grid2"><label>Temple UPI ID<input name="upi_vpa" value="${esc(P.upi_vpa)}" placeholder="templename@sbi" autocapitalize="off" spellcheck="false"></label>
      <label>Name shown in UPI apps<input name="upi_name" value="${esc(P.upi_name)}"></label></div>
    <details ${P.razorpay_key_id ? 'open' : ''}><summary style="font-weight:700;cursor:pointer;min-height:44px;display:flex;align-items:center">Razorpay (online payment by link)</summary>
      <div class="stack" style="margin-top:8px"><p class="muted small">In Razorpay: Account &amp; Settings → API Keys. Use the temple's own Razorpay account.</p>
      <label>Key ID<input name="razorpay_key_id" value="${esc(P.razorpay_key_id)}" placeholder="rzp_live_…" autocapitalize="off" spellcheck="false"></label>
      <label>Key secret <span class="hint">${P.razorpay_secret_set ? 'saved · type only to change' : 'stored encrypted'}</span><input name="razorpay_secret" type="password" autocomplete="off" placeholder="${P.razorpay_secret_set ? '••••••••' : ''}"></label>
      <label>Webhook secret <span class="hint">${P.webhook_secret_set ? 'saved' : 'optional, recommended'}</span><input name="webhook_secret" type="password" autocomplete="off" placeholder="${P.webhook_secret_set ? '••••••••' : ''}"></label>
      <p class="small">Webhook address for Razorpay (events: payment.captured, order.paid):<br><span class="mono break">${esc(P.webhook_url)}</span></p>
      <label class="check"><input type="checkbox" name="razorpay_on" ${P.razorpay_on ? 'checked' : ''}> <span>Switch on online payment on receipt links</span></label>
      ${P.razorpay_key_id ? '<label class="check"><input type="checkbox" name="clear_razorpay"> <span>Remove the Razorpay keys</span></label>' : ''}</div></details>
    <button class="btn primary">${esc(t('Save'))}</button></form>` : ''}

  <form class="set-sec" data-sec="number"><h2>${esc(t('Receipt number'))}</h2>
    <p class="muted">${esc(t('Next receipt'))}: <b class="mono" id="rnext">…</b></p>
    ${can('custodian') ? `<details><summary class="sum-link">${esc(t('Continue from our receipt book'))}</summary>
      <div class="stack" style="margin-top:8px"><label>${esc(t('Next receipt number'))} <span class="hint">${esc(t('the first unused number in your book'))}</span><input name="next" type="number" inputmode="numeric" min="1" step="1" required></label>
      <p class="muted small">${esc(t('Numbers start again from 1 on 1 April (new financial year).'))}</p>
      <button class="btn primary">${esc(t('Save'))}</button></div></details>` : ''}</form>

  <section class="set-sec" id="datasec"><h2>${esc(t('Backup'))}</h2>
    <p class="muted">${esc(t('Receipts and offerings are never deleted. Keep a backup file on your computer or Google Drive every month.'))}</p>
    <div class="row"><button class="btn" type="button" id="bk-down">${icon('download')} ${esc(t('Download backup'))}</button>
      ${can('custodian') ? `<label class="btn">${esc(t('Restore from file'))}<input type="file" accept=".json,application/json" id="bk-up" class="sr"></label>` : ''}</div>
    <p class="muted small" id="bk-msg" aria-live="polite"></p>
    ${can('custodian') && !state.user.support ? `<details class="danger-zone"><summary class="sum-link">${esc(t('Remove test data'))}</summary>
      <form class="stack" id="rmform" style="margin-top:8px"><p class="small">${esc(t('Only for trial entries before you start. Download a backup first.'))}</p>
        <label class="check"><input type="checkbox" name="receipts" checked> <span>${esc(t('All receipts and day totals'))}</span></label>
        <label class="check"><input type="checkbox" name="expenses"> <span>${esc(t('All expenses'))}</span></label>
        <label class="check"><input type="checkbox" name="offerings"> <span>${esc(t('Offerings list and gods'))}</span></label>
        <label>${esc(t('Your password'))}<input name="password" type="password" autocomplete="current-password" required></label>
        <label>${esc(t('Type DELETE to confirm'))}<input name="confirm" autocomplete="off" autocapitalize="characters" required placeholder="DELETE"></label>
        <button class="btn danger">${esc(t('Remove'))}</button></form></details>` : ''}
  </section>

  <section class="set-sec"><h2>Address of this app</h2>
    <p>Always works: <span class="mono break">${esc(info.default_address)}</span></p>
    ${info.domains.length ? `<p>Own domain: ${info.domains.map(d => `<span class="mono">${esc(d)}</span>`).join(', ')}</p>` : '<p class="muted small">Want your own domain (like yourtemple.com)? Ask support to link it.</p>'}
    <p class="muted small">Receipt links and payment pages always use the address the staff are on.</p></section>
  </div>`;
  wire();
  get('/api/data/counter').then(c => { const x = $('#rnext', root); if (x) x.textContent = c.sample; const i = root.querySelector('[name=next]'); if (i) { i.min = c.min; i.placeholder = c.next; } }).catch(() => {});
}

function wire() {
  wireData();
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.theme) {
      const th = info.themes[b.dataset.theme];
      S.theme = { preset: b.dataset.theme, primary: th.primary, accent: th.accent };
      root.querySelector('[name=primary]').value = th.primary; root.querySelector('[name=accent]').value = th.accent;
      root.querySelectorAll('[data-theme]').forEach(x => x.setAttribute('aria-pressed', x === b));
      preview();
    }
    if (b.dataset.clear) { S[b.dataset.clear] = ''; $('#pv-' + b.dataset.clear, root).style.backgroundImage = 'none'; b.remove(); }
  });
  root.addEventListener('input', (e) => {
    if (e.target.type === 'color') { S.theme[e.target.name] = e.target.value; S.theme.preset = 'custom'; root.querySelectorAll('[data-theme]').forEach(x => x.setAttribute('aria-pressed', 'false')); preview(); }
  });
  root.addEventListener('change', async (e) => {
    const k = e.target.dataset?.up; if (!k || !e.target.files[0]) return;
    const fd = new FormData(); fd.append('file', e.target.files[0]);
    const lbl = e.target.closest('label'); lbl.classList.add('busy'); lbl.firstChild.textContent = 'Uploading…';
    try { const r = await api('POST', '/api/upload?kind=' + k, fd); S[k] = r.url; $('#pv-' + k, root).style.backgroundImage = `url('${r.url}')`; toast('Picture ready. Press Save.'); }
    catch (x) { toast(x.message, true); }
    finally { lbl.firstChild.textContent = 'Upload'; e.target.value = ''; }
  });
  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, sec = f.dataset.sec, b = f.querySelector('button.primary');
    let body;
    if (sec === 'temple') body = Object.fromEntries(new FormData(f));
    if (sec === 'look') body = { theme: S.theme, logo: S.logo, hero: S.hero };
    if (sec === 'slips') body = { receipt: { lang: f.lang.value, paper: f.paper.value, header: f.header.value, footer: f.footer.value, prefix: f.prefix.value, link_qr: f.link_qr.checked } };
    if (sec === 'lang') body = { ui_lang: f.ui_lang.value, expense_categories: f.cats.value.split('\n') };
    if (sec === 'number') {
      busy(b, true);
      try { const c = await put('/api/data/counter', { next: f.next.value }); $('#rnext', root).textContent = c.sample; f.next.value = ''; f.querySelector('details').open = false; toast(t('Saved')); }
      catch (x) { toast(x.message, true); } finally { busy(b, false); }
      return;
    }
    busy(b, true);
    try {
      if (sec === 'pay') {
        await put('/api/settings/payments', { methods: ['cash', ...(f.m_upi.checked ? ['upi'] : []), ...(f.m_card.checked ? ['card'] : [])], upi_vpa: f.upi_vpa.value.trim(), upi_name: f.upi_name.value,
          razorpay_key_id: f.razorpay_key_id.value.trim(), razorpay_secret: f.razorpay_secret.value, webhook_secret: f.webhook_secret.value, razorpay_on: f.razorpay_on.checked, clear_razorpay: f.clear_razorpay?.checked });
        const r = await get('/api/boot').catch(() => null);
        if (r?.temple) state.temple = r.temple;
        toast(t('Saved')); return render(root);
      }
      const r = await put('/api/settings', body);
      state.temple = r.temple; applyTheme();
      if (sec !== 'slips') renderFrame(), (document.querySelector('#view')?.replaceWith(root)), markSettings();
      toast(t('Saved'));
    } catch (x) { toast(x.message, true); }
    finally { busy(b, false); }
  });
}
function wireData() {
  const msg = $('#bk-msg', root);
  $('#bk-down', root)?.addEventListener('click', async (e) => {
    const b = e.currentTarget; busy(b, true);
    try {
      const d = await get('/api/data/export');
      const blob = new Blob([JSON.stringify(d)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `${d.temple.slug}-backup-${d.made_at.slice(0, 10)}.json`; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      msg.textContent = `${t('Downloaded')}: ${d.receipts.length} ${t('receipts')}, ${d.offerings.length} ${t('offerings')}, ${d.expenses.length} ${t('expenses')}.`;
    } catch (x) { toast(x.message, true); } finally { busy(b, false); }
  });
  $('#bk-up', root)?.addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    let d; try { d = JSON.parse(await file.text()); } catch (x) { toast(t('This is not a backup file of this app.'), true); return; }
    if (d.format !== 'temple-counter-backup') { toast(t('This is not a backup file of this app.'), true); return; }
    const ok = await confirmSheet({ title: t('Restore from file'), message: `${d.temple?.name || ''} · ${d.made_at || ''}\n${(d.receipts || []).length} ${t('receipts')}, ${(d.offerings || []).length} ${t('offerings')}, ${(d.expenses || []).length} ${t('expenses')}.\n${t('Only missing entries are added. Nothing here is changed or deleted.')}`, ok: t('Restore') });
    if (!ok) return;
    msg.textContent = t('Restoring…');
    try {
      const r = await api('POST', '/api/data/import', { file: d, onProgress: (n, all) => { msg.textContent = `${t('Restoring…')} ${n} / ${all}`; } });
      state.offerings = null;
      msg.textContent = `${t('Restored')}: ${r.added} ${t('receipts added')}, ${r.skipped} ${t('already there')}, ${r.expenses} ${t('expenses added')}.`;
    } catch (x) { msg.textContent = ''; toast(x.message, true); }
  });
  $('#rmform', root)?.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, b = f.querySelector('button');
    if (f.confirm.value.trim() !== 'DELETE') { toast(t('Type DELETE to confirm'), true); f.confirm.focus(); return; }
    if (!f.receipts.checked && !f.expenses.checked && !f.offerings.checked) { toast(t('Pick what to remove.'), true); return; }
    const what = [f.receipts.checked && t('All receipts and day totals'), f.expenses.checked && t('All expenses'), f.offerings.checked && t('Offerings list and gods')].filter(Boolean).join(', ');
    const ok = await confirmSheet({ title: t('Remove test data'), message: `${what}.\n${t('This cannot be undone.')}`, ok: t('Remove'), danger: true });
    if (!ok) return;
    busy(b, true);
    try {
      const r = await api('POST', '/api/data/reset', { confirm: f.confirm.value.trim(), password: f.password.value, receipts: f.receipts.checked, expenses: f.expenses.checked, offerings: f.offerings.checked });
      state.offerings = null; f.reset(); f.closest('details').open = false;
      msg.textContent = `${t('Removed')}: ${r.receipts} ${t('receipts')}, ${r.expenses} ${t('expenses')}, ${r.offerings} ${t('offerings')}.`;
      get('/api/data/counter').then(c => { $('#rnext', root).textContent = c.sample; }).catch(() => {});
    } catch (x) { toast(x.message, true); } finally { busy(b, false); }
  });
}
function markSettings() { document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === 'settings' ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); }
function preview() {
  const r = document.documentElement.style;
  r.setProperty('--brand', S.theme.primary); r.setProperty('--accent', S.theme.accent);
}
