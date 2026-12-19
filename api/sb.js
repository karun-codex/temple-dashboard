// Server side for the Supabase version (Vercel Function). Holds the secret key, never sends it out.
// Env: SUPABASE_URL, SUPABASE_SECRET_KEY (set by the owner in Vercel → Settings → Environments).
const U = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const K = process.env.SUPABASE_SECRET_KEY || '';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  const op = (req.query && req.query.op) || '';
  if (op === 'status') {
    // Says only whether the settings are there and work. No key, no data.
    let works = false;
    if (U && K) {
      try { const r = await fetch(`${U}/auth/v1/admin/users?page=1&per_page=1`, { headers: { apikey: K, Authorization: `Bearer ${K}` } }); works = r.ok; } catch (e) {}
    }
    return res.status(200).json({ url_set: !!U, key_set: !!K, key_is_secret: K.startsWith('sb_secret_') || K.split('.').length === 3, key_works: works,
      project: U.replace(/^https:\/\//, '').split('.')[0] || null });
  }
  return res.status(404).json({ error: 'Not found.' });
};
