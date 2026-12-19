// LOCAL TESTS ONLY. A stand-in for Supabase's gateway and for Vercel, so the live app can be tested
// end to end without touching the real project: local GoTrue (:9999) and PostgREST (:3000) behind
// /auth/v1 and /rest/v1, the built app (demo-build/) with vercel.json's rewrites, and api/sb.js.
// Keys here are fake local ones. Start with supabase/tests/local-stack.sh.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '../..');
const SECRET = process.env.JWT_SECRET || 'local-jwt-secret-for-tests-only-0123456789abcdef';
const PORT = +(process.env.PORT || 8080);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (role) => { const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ role, iss: 'local', iat: 1700000000, exp: 2000000000 }); return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`; };
const KEYS = { sb_publishable_local: jwt('anon'), sb_secret_local: jwt('service_role') };
process.env.SUPABASE_URL = `http://localhost:${PORT}`;
process.env.SUPABASE_SECRET_KEY = 'sb_secret_local';
// Mail goes to a local catcher instead of Brevo: POST /_mail stores it, GET /_mail/last?to= shows the newest.
process.env.BREVO_API_KEY = 'local-test'; process.env.MAIL_FROM = 'temple@example.com';
process.env.BREVO_API_URL = `http://localhost:${PORT}/_mail`;
const MAILS = [];
const fn = require(path.join(ROOT, 'api/sb.js'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

function proxy(req, res, port, prefix) {
  const key = req.headers.apikey;
  if (!KEYS[key]) { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end('{"message":"Invalid API key"}'); }
  const h = { ...req.headers, host: `127.0.0.1:${port}` };
  const auth = String(h.authorization || '');
  if (!auth || auth === `Bearer ${key}`) h.authorization = `Bearer ${KEYS[key]}`;
  delete h.apikey;
  const p = http.request({ host: '127.0.0.1', port, path: req.url.slice(prefix.length) || '/', method: req.method, headers: h }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  p.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(p);
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/auth/v1/')) return proxy(req, res, 9999, '/auth/v1');
  if (u.pathname.startsWith('/rest/v1/')) return proxy(req, res, 3000, '/rest/v1');
  if (u.pathname === '/_mail' && req.method === 'POST') { let raw = ''; for await (const c of req) raw += c; MAILS.push(JSON.parse(raw)); res.writeHead(201); return res.end('{}'); }
  if (u.pathname === '/_mail/last') { const to = u.searchParams.get('to'); const m = MAILS.filter(x => x.to[0].email === to).pop(); res.writeHead(m ? 200 : 404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(m || {})); }
  if (u.pathname === '/api/sb') {
    let raw = ''; for await (const c of req) raw += c;
    req.query = Object.fromEntries(u.searchParams); req.body = raw ? JSON.parse(raw) : {};
    req.headers['x-forwarded-proto'] = 'http'; req.headers['x-forwarded-host'] = req.headers.host;
    const out = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(d) { res.writeHead(this.statusCode, { ...this.headers, 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); } };
    return fn(req, out);
  }
  let f = u.pathname;
  if (/^\/(t\/[a-z0-9-]+(\/.*)?|platform(\/.*)?)$/.test(f)) f = '/app.html';
  if (f === '/') f = '/index.html';
  const file = path.join(ROOT, 'demo-build', path.normalize(f));
  if (!file.startsWith(path.join(ROOT, 'demo-build')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`local stack on http://localhost:${PORT}`));
