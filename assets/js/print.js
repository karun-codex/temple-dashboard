// Slips (thermal 58/80 mm or A4), printed lists, WhatsApp text, QR codes.
import { state } from './api.js';
import { esc, money, niceDate, niceTime, sheet, toast } from './ui.js';
import { STARS, t } from './i18n.js';
import qrcode from './qrcode.js';

qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));

export function qrSvg(text, label = 'QR code') {
  const q = qrcode(0, 'M');
  q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: label });
}

const rset = () => state.temple.settings.receipt;
function starTxt(n) { const s = STARS[n]; if (!s) return ''; const l = rset().lang; return l === 'en' ? s[1] : l === 'ml' ? s[0] : `${s[0]} (${s[1]})`; }
function itemTxt(i) { const l = rset().lang; if (!i.name_ml || l === 'en') return i.name; return l === 'ml' ? i.name_ml : `${i.name_ml} / ${i.name}`; }
const METHOD = { cash: 'Cash', upi: 'UPI', card: 'Card', online: 'Online' };

// How a receipt splits into slips.
// smart: "own slip" offerings each on their own slip; the rest of the family together.
export function slipGroups(r, mode = 'smart') {
  const P = r.people;
  if (mode === 'one') return [{ tag: '', people: P.map(p => ({ ...p })) }];
  if (mode === 'person') return P.map(p => ({ tag: '', people: [p] }));
  const out = [];
  const combined = P.map(p => ({ ...p, items: p.items.filter(i => i.print_mode !== 'separate') })).filter(p => p.items.length);
  if (combined.length) out.push({ tag: '', people: combined });
  P.forEach(p => p.items.filter(i => i.print_mode === 'separate').forEach(i => out.push({ tag: i.name, tag_ml: i.name_ml, people: [{ ...p, items: [i] }] })));
  return out;
}
export const slipCount = (r, mode) => slipGroups(r, mode).length;
// Print choices that give a different result for this receipt (one or none means: do not ask).
export function printModes(r) {
  const seen = new Set(), out = [];
  ['smart', 'one', 'person'].forEach(m => { const k = JSON.stringify(slipGroups(r, m).map(g => g.people.map(p => [p.name, p.items.length]))); if (!seen.has(k)) { seen.add(k); out.push(m); } });
  return out;
}

// Amount adjustment (+ earlier balance / - reduction) with its reason, shown above the total.
export const adjText = (r) => r.adjust ? `${t('Adjustment')}${r.adjust_note ? ' (' + r.adjust_note + ')' : ''}` : '';
export const adjAmount = (r) => `${r.adjust > 0 ? '+' : '−'} ${money(Math.abs(r.adjust))}`;
const adjLine = (r) => r.adjust ? `<div class="s-line"><span>${esc(adjText(r))}</span><span>${esc(adjAmount(r))}</span></div>` : '';

function slipHtml(r, g, idx, n) {
  const T = state.temple, s = T.settings, rs = s.receipt;
  const sub = g.people.reduce((a, p) => a + p.items.reduce((b, i) => b + i.amount, 0), 0);
  const nameMl = rs.lang !== 'en' && s.name_ml ? `<div class="s-ml" lang="ml">${esc(s.name_ml)}</div>` : '';
  const nameEn = rs.lang !== 'ml' || !s.name_ml ? `<div class="s-en">${esc(T.name)}</div>` : '';
  const tag = g.tag ? `<div class="s-tag">${esc(rs.lang === 'en' || !g.tag_ml ? g.tag : rs.lang === 'ml' ? g.tag_ml : g.tag_ml + ' · ' + g.tag)}</div>` : '';
  return `<section class="slip paper-${esc(rs.paper)}">
    <div class="s-head">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ''}${nameMl}${nameEn}
      ${s.place ? `<div class="s-sub">${esc(s.place)}</div>` : ''}${rs.header ? `<div class="s-sub">${esc(rs.header)}</div>` : ''}</div>
    <div class="s-meta"><span>No: <b>${esc(r.code)}</b></span><span>${esc(niceDate(r.created_at, { day: '2-digit', month: 'short', year: 'numeric' }))} ${esc(niceTime(r.created_at))}</span></div>
    <div class="s-meta"><span>Puja: <b>${esc(niceDate(r.puja_date, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }))}</b></span>${n > 1 ? `<span>Slip ${idx + 1}/${n}</span>` : ''}</div>
    ${tag}
    ${g.people.map(p => `<div class="s-person"><p>${esc(p.name)}${p.star ? ` · <span lang="ml">${esc(starTxt(p.star))}</span>` : ''}</p>
      ${p.items.map(i => `<div class="s-line"><span>${esc(itemTxt(i))}${i.deity ? ` <small>(${esc(i.deity)})</small>` : ''}${i.qty > 1 ? ' × ' + i.qty : ''}</span><span>${esc(money(i.amount))}</span></div>`).join('')}</div>`).join('')}
    ${n === 1 ? adjLine(r) : ''}
    <div class="s-total"><span>${n > 1 ? 'This slip' : 'Total'}</span><span>${esc(money(n > 1 ? sub : r.total))}</span></div>
    ${n > 1 ? `${idx === 0 ? adjLine(r) : ''}<div class="s-line"><span>Receipt total</span><span>${esc(money(r.total))}</span></div>` : ''}
    <div class="s-line"><span>${esc(METHOD[r.method] || r.method)}</span><span>${r.status === 'cancelled' ? 'CANCELLED' : r.pay_status === 'paid' ? 'Paid' : 'NOT PAID'}</span></div>
    ${rs.footer ? `<div class="s-foot">${esc(rs.footer)}</div>` : ''}
    ${rs.link_qr && idx === 0 ? `<div class="s-qr">${qrSvg(r.url)}<span>Scan to check this receipt</span></div>` : ''}
    ${s.phone ? `<div class="s-foot">${esc(s.phone)}</div>` : ''}
  </section>`;
}

export function printReceipt(r, mode = 'smart') {
  const groups = slipGroups(r, mode);
  printDoc(groups.map((g, i) => slipHtml(r, g, i, groups.length)).join(''), rset().paper);
}

export function printDoc(inner, paper = 'a4') {
  if (state.demo) return previewDoc(inner, paper);
  const root = document.getElementById('print-root');
  root.innerHTML = inner;
  let st = document.getElementById('page-style');
  if (!st) { st = document.createElement('style'); st.id = 'page-style'; document.head.append(st); }
  st.textContent = paper === 'a4' ? '@page{size:A4;margin:12mm}' : `@page{margin:0}#print-root .slip,#print-root .plist{width:${paper === '58' ? '48mm' : '72mm'};font-size:${paper === '58' ? '9.5pt' : '11pt'}}`;
  // Phones and tablets (Android Chrome) fire 'afterprint' at once and draw the page later, so the slips are
  // not cleared after printing (that gave a blank sheet): the next print simply replaces them.
  const imgs = [...root.querySelectorAll('img')];
  Promise.all(imgs.map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))).then(() => {
    requestAnimationFrame(() => setTimeout(() => window.print(), 60));
  });
}

export function receiptText(r) {
  const T = state.temple, s = T.settings;
  const lines = [`🙏 *${T.name}*${s.name_ml ? `\n${s.name_ml}` : ''}`, `Receipt ${r.code}`, `Puja date: ${niceDate(r.puja_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`, ''];
  r.people.forEach(p => {
    lines.push(`*${p.name}*${p.star ? ` (${STARS[p.star][1]})` : ''}`);
    p.items.forEach(i => lines.push(`  • ${i.name}${i.qty > 1 ? ' × ' + i.qty : ''}: ${money(i.amount)}`));
  });
  if (r.adjust) lines.push(`  ${adjText(r)}: ${adjAmount(r)}`);
  const paid = r.pay_status === 'paid', online = r.method === 'online';
  lines.push('', `Total: *${money(r.total)}*`, paid ? `Paid (${METHOD[r.method] || r.method})` : online ? 'Not paid yet' : 'Not paid yet · please pay at the temple counter');
  // Paid: just the receipt (nothing left to confirm). Not paid: check before paying.
  if (paid || r.status === 'cancelled') lines.push('', `Receipt: ${r.url}`, s.phone ? `Any correction: please contact the temple office, ${s.phone}` : 'Any correction: please contact the temple office.');
  else lines.push('', `Please check the names, stars and offerings${online ? ' and pay' : ''} here:\n${r.url}`);
  return lines.join('\n');
}
export function waLink(text, phone) {
  const p = (phone || '').replace(/\D/g, '');
  const num = p.length === 10 ? '91' + p : p;
  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}
export function openWhatsApp(text, phone) {
  if (state.demo) return shareSheet(text, phone);
  window.open(waLink(text, phone), '_blank', 'noopener');
}
// Preview only (the hosted demo cannot print or open WhatsApp by itself).
function previewDoc(inner, paper) {
  const w = paper === 'a4' ? '100%' : paper === '58' ? '200px' : '290px';
  sheet({ title: 'Print preview', wide: paper === 'a4',
    body: `<p class="note small" style="margin-bottom:12px">Preview: on the live site this goes straight to the counter printer (${paper === 'a4' ? 'A4' : paper + ' mm roll'}). Each block below is one slip.</p>
      <div class="pv-paper" style="display:grid;gap:14px;justify-items:center">${inner.replace(/class="slip /g, `style="width:${w};background:#fff;box-shadow:0 2px 10px rgb(0 0 0 / .12);border-radius:4px" class="slip `).replace('class="plist', `style="background:#fff;box-shadow:0 2px 10px rgb(0 0 0 / .12);border-radius:4px;width:${w}" class="plist`)}</div>` });
}
export function shareSheet(text, phone) {
  const d = sheet({ title: 'WhatsApp message', body: `<p class="note small" style="margin-bottom:12px">On the live site this opens WhatsApp${phone ? ' for ' + esc(phone) : ''} with the message ready to send.</p>
    <pre style="white-space:pre-wrap;font:inherit;background:var(--paper);padding:14px;border-radius:12px;margin:0">${esc(text)}</pre>`,
    foot: `<button class="btn" type="button" data-cp>Copy text</button><a class="btn primary" href="${esc(waLink(text, phone))}" target="_blank" rel="noopener">Open WhatsApp</a>` });
  d.querySelector('[data-cp]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch (e) { toast('Copy is blocked here. Select the text instead.', true); } });
}

export function upiLink(amountPaise, note) {
  const p = state.temple.settings.payments;
  if (!p.upi_vpa) return '';
  const q = new URLSearchParams({ pa: p.upi_vpa, pn: p.upi_name || state.temple.name, am: (amountPaise / 100).toFixed(2), cu: 'INR', tn: note });
  return 'upi://pay?' + q.toString().replace(/\+/g, '%20');
}

export function priestListHtml(data, paper = 'a4') {
  const T = state.temple;
  return `<div class="plist ${paper === 'a4' ? '' : 'thermal'}"><h1>${esc(T.settings.name_ml || T.name)}</h1>
    <p>Priest list · Puja date ${esc(niceDate(data.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</p>
    ${data.groups.map(g => `<h2><span>${esc(g.name_ml ? g.name_ml + ' · ' + g.name : g.name)}</span><span>${g.qty}</span></h2>
      <ol>${g.entries.map(e => `<li>${esc(e.person)}${e.star ? ` – <span lang="ml">${esc(STARS[e.star][0])}</span>` : ''}${e.qty > 1 ? ' ×' + e.qty : ''}</li>`).join('')}</ol>`).join('') || '<p>No offerings booked for this day.</p>'}</div>`;
}
export function summaryHtml(d) {
  const T = state.temple;
  const m = {}; d.methods.forEach(x => { const k = x.pay_status === 'pending' ? 'Not paid' : (METHOD[x.method] || x.method); m[k] = (m[k] || 0) + x.amount; });
  return `<div class="plist"><h1>${esc(T.name)}</h1><p>Day sheet · ${esc(niceDate(d.from, { day: 'numeric', month: 'long', year: 'numeric' }))}${d.to !== d.from ? ' to ' + esc(niceDate(d.to, { day: 'numeric', month: 'long', year: 'numeric' })) : ''} · ${d.basis === 'puja' ? 'by puja date' : 'by money collected'}</p>
    <table><tr><th>Receipts</th><td class="n">${d.totals.receipts}</td><th>Names</th><td class="n">${d.totals.people}</td><th>Total</th><td class="n">${esc(money(d.totals.amount))}</td></tr></table>
    <table><thead><tr><th>Offering</th><th class="n">Count</th><th class="n">Amount</th></tr></thead><tbody>
    ${d.offerings.map(o => `<tr><td>${esc(o.name_ml ? o.name_ml + ' · ' + o.name : o.name)}</td><td class="n">${o.qty}</td><td class="n">${esc(money(o.amount))}</td></tr>`).join('')}</tbody></table>
    <table><thead><tr><th>Payment</th><th class="n">Amount</th></tr></thead><tbody>${Object.entries(m).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${esc(money(v))}</td></tr>`).join('')}</tbody></table>
    <p style="margin-top:10mm">Counter: ____________________ &nbsp; Checked by: ____________________</p></div>`;
}
