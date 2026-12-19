#!/usr/bin/env bash
# Builds the static demo (no server) into demo-build/ for the preview link.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf demo-build && mkdir -p demo-build/assets
cp -r assets/css assets/js assets/fonts assets/img demo-build/assets/
rm -f demo-build/assets/js/sw.js demo-build/assets/js/receipt-page.js
cat > demo-build/index.html <<'HTML'
<!DOCTYPE html>
<html lang="ml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Temple Counter demo</title>
<meta name="claude:search" content="A working demo of a Kerala temple counter web app for booking offerings (vazhipadu) such as Archana, Pushpanjali and Ganapathi Homam. Staff sign in, enter a devotee's name and birth star, tap offerings, collect cash or UPI, and print slips or share on WhatsApp. It also has daily totals, a priest list, expenses, team and temple branding settings, in Malayalam and English, styled in warm kumkum red and brass.">
<meta name="theme-color" content="#8c1c13">
<link rel="icon" href="assets/img/icon-192.png">
<link rel="stylesheet" href="assets/css/app.css">
<script type="application/json" id="boot">{"demo":true}</script>
<script type="module" src="assets/js/app.js"></script>
</head>
<body>
<a class="skip" href="#view">Skip to content</a>
<div id="app" aria-live="polite"><div class="boot-splash"><span class="lamp" aria-hidden="true"></span><p>Temple Counter</p></div></div>
<div id="print-root" aria-hidden="true"></div>
</body>
</html>
HTML
# Live app on Supabase: /t/{slug}/… and /platform (vercel.json sends them here). Public key only.
SB_URL="${SB_URL:-https://wrqovssgxelbwxofvaoj.supabase.co}"
SB_KEY="${SB_KEY:-sb_publishable_xYSlxWH61IOaMqSmjyw1BQ_Omz9SMDW}"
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
echo "Built demo-build/ (demo: index.html, live: app.html)"
