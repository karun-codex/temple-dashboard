// Public receipt page: confirm details, pay by Razorpay, show UPI QR.
import qrcode from './qrcode.mjs';
qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));

const card = document.getElementById('rp');
const token = card?.dataset.token;
const post = async (path, body) => {
  const r = await fetch(`/api/r/${token}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
  return d;
};

const qr = document.getElementById('rp-qr');
if (qr) { const q = qrcode(0, 'M'); q.addData(qr.dataset.upi); q.make(); qr.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: 'UPI QR code' }); }

const vb = document.getElementById('rp-verify');
vb?.addEventListener('click', async () => {
  vb.disabled = true; vb.textContent = 'Saving…';
  try { await post('verify'); vb.outerHTML = '<p class="rp-done" role="status">✓ Thank you. The temple can see that you confirmed these details.</p>'; }
  catch (e) { vb.disabled = false; vb.textContent = 'Details are correct'; alert(e.message); }
});

const pb = document.getElementById('rp-razorpay');
pb?.addEventListener('click', async () => {
  pb.disabled = true;
  try {
    const o = await post('order');
    await new Promise((res, rej) => { if (window.Razorpay) return res(); const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = res; s.onerror = () => rej(new Error('Could not open the payment window.')); document.head.append(s); });
    const rz = new window.Razorpay({
      key: o.key, order_id: o.order_id, amount: o.amount, currency: 'INR', name: o.name, description: 'Receipt ' + o.description,
      prefill: { contact: o.phone }, theme: { color: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() },
      handler: async (resp) => {
        try { await post('paid', resp); document.getElementById('rp-paid').textContent = 'Paid'; document.getElementById('rp-paid').className = 'pill ok'; document.querySelector('.rp-pay').innerHTML = '<p class="rp-done" role="status">✓ Payment received. Thank you.</p>'; }
        catch (e) { alert(e.message); }
      },
      modal: { ondismiss: () => { pb.disabled = false; } },
    });
    rz.open();
  } catch (e) { pb.disabled = false; alert(e.message); }
});
