// Talks to the PHP API, or to the in-browser demo store when there is no server.
export const state = { temple: null, user: null, csrf: null, themes: {}, today: '', demo: false, offerings: null, deities: null };
let demo = null, sb = null;

export async function useDemo() {
  const m = await import('./demo.js');
  demo = m;
  return m.boot();
}

// Live mode on Supabase (see sb.js). Returns null when the address has no temple.
export async function useSb(cfg, slug) {
  const m = await import('./sb.js');
  sb = m; m.configure(cfg);
  return slug ? m.boot(slug) : { temple: null, user: null, csrf: 'sb', themes: m.THEMES, today: '', demo: false, sb: true, host: null };
}
export const sbBoot = (slug) => sb.boot(slug);

export class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }

export async function api(method, path, body, opts = {}) {
  if (demo || sb) {
    try { return await (sb || demo).handle(method, path, body); }
    catch (e) {
      if (sb && e.status === 401 && state.user && !path.startsWith('/api/login') && !path.startsWith('/api/platform')) { state.user = null; window.dispatchEvent(new Event('signed-out')); }
      if (e instanceof ApiError) throw e; throw new ApiError(e.message || 'Something went wrong.', e.status || 400);
    }
  }
  const headers = { 'Accept': 'application/json' };
  if (state.csrf) headers['X-CSRF'] = state.csrf;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try { res = await fetch(path, { method, headers, body: payload, credentials: 'same-origin', signal: opts.signal }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new ApiError('No connection. Please check the internet and try again.', 0); }
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) {
    if (res.status === 401 && state.user && !path.startsWith('/api/login')) { state.user = null; window.dispatchEvent(new Event('signed-out')); }
    throw new ApiError(data.error || 'Something went wrong. Please try again.', res.status, data);
  }
  return data;
}
export const get = (p, o) => api('GET', p, undefined, o);
export const post = (p, b) => api('POST', p, b ?? {});
export const put = (p, b) => api('PUT', p, b ?? {});
export const del = (p) => api('DELETE', p, {});
