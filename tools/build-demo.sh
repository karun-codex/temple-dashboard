#!/usr/bin/env bash
# Builds the static demo (no server) into demo-build/ for the preview link.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf demo-build && mkdir -p demo-build/assets
cp -r assets/css assets/js assets/fonts assets/img demo-build/assets/
rm -f demo-build/assets/js/sw.js demo-build/assets/js/receipt-page.js
# The site root: a plain page. The in-browser demo with sample logins is no longer published
# (owner's choice, 2026-12-19); its code stays in the repo. Set DEMO=1 to build it again.
if [ "${DEMO:-0}" = "1" ]; then
cat > demo-build/index.html <<'HTML'
<!DOCTYPE html>
<html lang="ml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Temple Counter demo</title>
<link rel="stylesheet" href="assets/css/app.css"><script type="application/json" id="boot">{"demo":true}</script><script type="module" src="assets/js/app.js"></script></head>
<body><div id="app"></div><div id="print-root" aria-hidden="true"></div></body></html>
HTML
else
rm -f demo-build/assets/js/demo.js
cat > demo-build/index.html <<'HTML'
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Temple Counter</title>
<meta name="robots" content="noindex">
<meta name="theme-color" content="#8c1c13">
<link rel="icon" href="/assets/img/icon-192.png">
<link rel="stylesheet" href="/assets/css/app.css">
</head>
<body>
<main class="plain-card"><span class="lamp" aria-hidden="true"></span><h1>Temple Counter</h1>
<p class="muted">For temple staff. Please open your temple’s own link, which your custodian sent you.</p></main>
</body>
</html>
HTML
fi
# Live app on Supabase: /t/{slug}/… and /platform (vercel.json sends them here). Public key only.
# The project follows Vercel's SUPABASE_URL (the same value api/sb.js uses), so changing it in Vercel moves
# the browser and the server together. Each project's publishable key is public and listed here.
SB_URL="${SB_URL:-${SUPABASE_URL:-https://ntzscpkrflwanxscnggu.supabase.co}}"
SB_URL="${SB_URL%/}"
case "$SB_URL" in
  *ntzscpkrflwanxscnggu*) DEF_KEY=sb_publishable_ajwxN3Gk4f79h7A8G6pTpQ_OblG6wwz ;; # Mumbai (2026-12-19)
  *wrqovssgxelbwxofvaoj*) DEF_KEY=sb_publishable_xYSlxWH61IOaMqSmjyw1BQ_Omz9SMDW ;; # Sydney (first project, retiring)
  *) DEF_KEY="${SUPABASE_PUBLISHABLE_KEY:-}" ;;
esac
SB_KEY="${SB_KEY:-$DEF_KEY}"
cat > demo-build/app.html <<HTML
<!DOCTYPE html>
<html lang="ml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Temple Counter</title>
<meta name="robots" content="noindex">
<meta name="theme-color" content="#8c1c13">
<link rel="icon" href="/assets/img/icon-192.png">
<link rel="stylesheet" href="/assets/css/app.css">
<script type="application/json" id="boot">{"sb":{"url":"${SB_URL}","key":"${SB_KEY}","fn":"/api/sb"}}</script>
<script type="module" src="/assets/js/app.js"></script>
</head>
<body>
<a class="skip" href="#view">Skip to content</a>
<div id="app" aria-live="polite"><div class="boot-splash"><span class="lamp" aria-hidden="true"></span><p>Temple Counter</p></div></div>
<div id="print-root" aria-hidden="true"></div>
</body>
</html>
HTML
echo "Built demo-build/ (root page: index.html, live app: app.html)"
