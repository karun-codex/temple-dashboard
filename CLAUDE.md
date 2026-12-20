# Temple Counter · project guide

A multi-temple web app (SaaS) for Kerala temples: the counter books offerings (vazhipadu)
by name and birth star, prints slips, shares receipts on WhatsApp, and keeps daily lists,
a priest list, expenses and reports. Every temple has its own address, staff, offerings,
payments and look. Built for phones and tablets first; computers get the same app with a sidebar.

> **Standing rule:** update this file after every change to the app or its deployment, and
> commit it with that change. Keep "Current state" and "Change log" accurate.

## How the owner works (read first)
- The owner (harahut creative space) writes in **Malayalam and English**. Explain changes in plain
  language with a short checklist of what was done and verified.
- No local setup or manual coding steps for the owner: make changes in this repo and push.
- **Never change DNS, hosting or account settings, never enter credentials.** Give exact steps instead.
- Never put passwords, keys or tokens in the repo (`app/config.local.php` is git-ignored).
- Demo or sample content must be clearly marked as demo/sample.
- After every change, test in a real browser at **390 (phone), 768 and 1024 (tablet), 1309 and 1440
  (computer)**: console errors, horizontal scroll, layout. Send screenshots.
- The plan and the suggestions given to the owner are in `docs/PLAN.md`.

## Stack
Plain **PHP 8.1+** (uses `never` return type) with **MySQL** on the server, **SQLite** for local
testing (same code, `app/core.php` handles both). No framework, no build step. Front end: plain
JavaScript ES modules, one app shell, PWA manifest per temple.

```
index.php              Front controller: host → temple; /api/*, /r/{token}, /invite/{token} (app), /manifest.webmanifest,
                       /icon-192.png, /sw.js, /healthz; platform host → /platform; unknown host → "No temple at this address"
.htaccess              Rewrite to index.php; blocks app/, storage/, docs/, tools/; scripts/styles no-cache
app/config.php         Defaults; real values in app/config.local.php (copy app/config.sample.php)
app/core.php           PDO (MySQL/SQLite), schema migrations (meta.schema), helpers, JSON responses, libsodium seal/unseal
app/tenant.php         current_temple() by host (temple_domains, else {slug}.{base_domain}), THEMES, default_settings()
app/auth.php           DB sessions tied to one temple, host-only cookie, CSRF (X-CSRF header), roles, lockout
app/api.php            Temple API: boot, login, invite, me, offerings, deities, reports, expenses, team, settings, upload, people
app/receipts.php       Receipts (create with per-temple FY numbering), list/search, cancel, paid; public link API; Razorpay order/verify/webhook
app/platform.php       Platform team pages (server-rendered): setup key → first admin, sign in, temples, domains, custodian invite
app/views/             shell.php (app shell, boot JSON), receipt.php (public receipt page), manifest.php, no-temple.php
assets/js/app.js       Entry only (imports shell.js; never import app.js elsewhere or modules load twice)
assets/js/shell.js     Boot, theme, router, nav, login, invite, account sheet, loadOfferings(), demo receipt view
assets/js/api.js       fetch wrapper (or demo store), shared state
assets/js/ui.js        esc/html, money, dates, icons, Kerala roof SVG, sheet (dialog), toast, confirm, CSV download, curPath/setUrl
assets/js/i18n.js      Malayalam/English labels, 27 stars (ml, en, search aliases), findStars()
assets/js/print.js     Slip grouping (smart / one / per name), slip HTML, printDoc, WhatsApp text/link, UPI link, QR, priest list, day sheet
assets/js/views/       counter, today, receipts, reports, offerings, expenses, team, settings, more
assets/js/demo.js      In-browser demo backend (localStorage), used only by the static demo build
assets/js/receipt-page.js  Public receipt page: confirm details, Razorpay checkout, UPI QR
assets/js/qrcode.js   qrcode-generator (MIT, Kazuhiko Arase), vendored
assets/css/app.css     Whole design system (mobile first, 760px rail, 900px two-pane counter, 1200px sidebar, print)
assets/fonts/          Figtree (UI), Fraunces (temple names, slips), Manjari Malayalam 400/700 (SMC, OFL)
tools/seed-local.php   Local only: sample temples mahadeva.localhost + devi.localhost, staff, platform admin
tools/build-demo.sh    Builds demo-build/ (static demo, no server) for the preview link
```

## Multi-tenancy and security (do not weaken)
- A temple is chosen **only by the host**: `temple_domains.host` (custom domains, `www.` stripped) or
  `{slug}.{base_domain}`. Unknown host → 404 page.
- Every query carries `temple_id` of the current host. Never take a temple id from the request body.
- Login checks phone + password **only among that temple's users** (`UNIQUE(temple_id, phone)`).
  A session row stores `temple_id`; `current_session('staff')` refuses it on any other temple's host.
  Cookies are host-only (no Domain attribute).
- Nobody signs up. The platform team creates a temple and its custodian; the custodian adds staff
  (Team). New staff get a one-use invite link (72 h, stored as SHA-256) to set their own password.
- Roles: `custodian` (all + team + payments) > `manager` (offerings, deities, expenses, month report,
  cancel receipts, settings) > `counter` (counter, receipts, today/reports for own collection only).
- 5 wrong passwords lock that login for 15 min. CSRF token on every change. Strict CSP (Razorpay
  checkout hosts allowed). Razorpay secrets are sealed with libsodium (`app_key` in config.local.php).
- Old receipts are never deleted: cancel keeps them (excluded from totals and the priest list).
  An offering already used is only switched off, not deleted.

## Data model (money in paise, integers)
`temples` (slug, name, status, settings JSON, pay = sealed secrets) · `temple_domains` · `users` ·
`platform_admins` · `sessions` · `deities` · `offerings` (name, name_ml, price, print_mode combined/separate,
deity_id, needs_star, active, sort, uses) · `counters` (temple_id, fy → last number) · `receipts`
(fy, no, puja_date, created_at, created_by, total, method cash/upi/card/online, pay_status paid/pending,
status active/cancelled, phone, token, verified_at …) · `receipt_people` (name, star 0–27) ·
`receipt_items` (snapshot of name/price/print_mode, qty, amount, puja_date) · `expenses` · `payments` (Razorpay orders) · `audit`.
Receipt code = `{prefix}-{FY e.g. 2627}-{no}`; numbers restart each financial year (April).
Schema changes: add a new numbered step in `migrate()` (`app/core.php`); never edit an applied step.

## Behaviour notes
- **Puja date vs collected date:** priest list uses `puja_date`; cash reports default to the day the
  money came in (`created_at`). Today/Reports have a toggle.
- **Slips:** Smart = all "own slip" offerings (`print_mode = separate`) each on their own slip, the rest of
  the family on one slip; One slip; Per name. Paper 58/80 mm or A4 (Settings → Slips). QR on the first
  slip opens the receipt link.
- **Receipt link** `/r/{token}` on the temple's own host: devotee taps "Details are correct" (sets
  `verified_at`) and, if not paid, pays by UPI app/QR or Razorpay (if switched on).
- **UPI QR** at the counter uses the temple's UPI ID; staff confirm "Payment received" (a static UPI ID
  cannot report back). Razorpay confirms by signature and by webhook `/api/razorpay/webhook`.
- **Phone recall:** typing a 10-digit phone at the counter offers earlier names + stars for that number.
- Counter cart is kept in sessionStorage per host, so a reload does not lose it.
- Demo mode (`boot.demo`): print/WhatsApp/download show preview sheets (the hosted preview frame
  blocks them). Demo addresses: `#/` = links map (all levels and logins), `#/platform` = working copy of
  the platform console (`views/outside.js`, admin@example.com / platform123), `#/t/{slug}/{page}` = a
  temple app (stands for `{slug}.<product-domain>/{page}`; `ui.js` curPath/setUrl add and strip the
  prefix). `demo.js` keeps one localStorage store per temple (`tc-demo-v3:t:{slug}`) plus a platform
  registry (`tc-demo-v3:platform`), so logins and data are separate per temple like on the server.
  Sample bookings exist only in the demo temple Mahadeva; Bhagavathi (`devi`, 9000000009) and any
  temple added in the demo console start empty, exactly like a new temple on the live server.
- **Counter offerings (2026-12-20, no mode switch):** offerings tapped go to **everyone** on the receipt
  (`cart.shared`; every name with a name or star, or the only name). Each name card has "+ Only for this name"
  (`cart.target` = that index): offerings tapped then go to that name only (`person.items`, extras), "Done" goes
  back to everyone. The receipt merges shared + extras per name (`itemsOf()`). Old drafts are converted on load.
  **One offering = once per name per day** (owner's rule): no quantity steppers; tapping a tile again takes it off;
  an offering already "for everyone" cannot be added again to one name ("already for everyone"); adding one to
  everyone removes it from names' own lists; the tile badge shows how many names get it. The same name + star typed
  twice gets a red note, is not counted, and Collect refuses until one is removed (`dupOf()`).
- **After payment nothing to confirm:** the receipt link (`fixBox()` in shell.js) shows "Details are correct" only
  while not paid; paid/cancelled receipts show "Need a correction? Contact the temple office" (WhatsApp/Call the
  office phone from Settings → Temple, message with the receipt number). Corrections are made by staff, never by the
  devotee on the receipt. WhatsApp text: paid = receipt link + "Any correction: contact the temple office {phone}";
  not paid = "Please check the names, stars and offerings here". "Send to verify" button removed (Receipts too);
  Receipts shows print choices only when they differ (`printModes()` in print.js).
- **Collect window:** summary with "← Change", "± Adjust amount" accordion (**manager/custodian only**, server
  refuses others, 0007), total, payment (shown only when more than one method), phone, print choice (only the
  choices that give a different result; hidden when all print the same). Buttons: cash/card → Save / Save and
  print; UPI → Not paid yet / Payment received (prints); Pay link → Save and send link. Link "Send on WhatsApp
  to confirm first, collect money later" saves as **not paid** (`paid: false`, allowed for cash/card since 0007)
  and opens WhatsApp with the check link. After saving, one screen: code, total, paid/not paid; not paid shows
  **Payment received** (marks paid, prints); Print / Print again; one WhatsApp button (receipt text; not paid
  adds "please pay at the counter", pay link adds "and pay"); Next devotee.
- **Printing:** slips stay in `#print-root` until the next print (Android fires `afterprint` at once; clearing
  then gave a blank sheet on tablets). Print CSS hides dialogs and resets body height/overflow.
- **Support access** (platform owner opens a temple's app to fix a reported problem): console → temple →
  "Open their dashboard" creates a one-use token (`support_tokens`, schema step 2, 2 minutes) and shows a
  link page (a POST redirect to another host is blocked by `form-action 'self'`) to
  `{temple address}/support/{token}`; `support_enter()` (auth.php) signs in as a hidden team member
  "Platform support" (phone value `support`, cannot sign in, hidden from Team and staff counts) for
  `SUPPORT_HOURS` = 2. Works on paused temples too. Audit: `support_open` (console) and `support_in`
  (temple); the custodian sees recent visits in Team; receipts made show "Platform support". The app
  shows a blue "Support view" bar with End support. Demo: same, in `views/outside.js` / `demo.js`.
- A new temple (live or demo) gets only `default_settings()` and its custodian: no offerings, deities,
  receipts or expenses. The counter then shows a "No offerings yet" note with an Add offerings button.
- Levels: platform console (builder only, platform address `/platform`) → temples (own sub-address +
  optional own domain) → roles inside a temple (custodian, manager, counter) → devotee receipt page
  (no login). The console shows per temple: staff, receipts today, last receipt, status (Paused stops
  sign-in and booking; data kept).

## Local testing
```
php tools/seed-local.php
php -S 0.0.0.0:8080 index.php
```
Open http://mahadeva.localhost:8080 (9000000001 / temple123 custodian, 9000000002 manager,
9000000003 counter), http://devi.localhost:8080 (9000000009) and http://localhost:8080/platform
(admin@example.com / platform123). Chromium resolves `*.localhost` by itself; with Playwright add
`--host-resolver-rules=MAP *.localhost 127.0.0.1`.

## Deployment (Hostinger shared hosting, to be done by the owner)
1. hPanel → Databases → create a MySQL database and user.
2. Upload/deploy this repo to `public_html` of the product domain (Git deploy, like harahut).
3. Create `app/config.local.php` from `app/config.sample.php` (File Manager): DB details,
   `base_domain`, `platform_host`, `app_key`, `setup_key_hash`, `https => true`. Set PHP 8.2+.
4. DNS: wildcard `*.<product-domain>` A/CNAME to the hosting, and a wildcard SSL certificate
   (or add each temple sub-domain). Open `https://<platform_host>/platform`, enter the setup key.
5. Custom temple domain: point its DNS to the hosting, add it as a parked/alias domain of the same
   site in hPanel, then add it in Platform → temple → Addresses.
Tables are created automatically on the first request. For ~200 temples with heavy daily use,
plan a VPS (see docs/PLAN.md §9).

## Current state / open items
- v1 built and tested locally (2026-12-19): platform admin, temple login, team + invites, counter,
  slips, WhatsApp, receipt link + verify, UPI QR, Razorpay (code written; **not tested against
  Razorpay**, needs the temple's test keys), today, receipts, reports (summary, priest list, month),
  expenses, offerings + deities, settings (names, captions, phone, theme presets + colours, logo,
  picture, slips, language, expense categories, payments).
- Preview link: https://claude.ai/artifact/3zxiBETfFT1K75nWVZwY8Q (artifact slug 184a0132-a879-43c5-a42b-678e4d92f2b9,
  static demo, private to the owner until they share it from claude.ai). Demo logins: 9000000001 / temple123 (custodian),
  9000000003 / temple123 (counter). Update after front-end changes: `tools/build-demo.sh`, copy `demo-build/` to the
  session scratchpad (the publisher only reads files there), then publish the files to the same slug.
- **Vercel demo preview** (`vercel.json`): Vercel runs `bash tools/build-demo.sh` and serves only
  `demo-build/` (static demo, no PHP, no real data; noindex header). Every push to `main` updates it once
  the owner imported the repo in Vercel (Hobby plan, team karun-codex, 2026-12-19). Live demo:
  https://temple-dashboard-rosy.vercel.app/ (redeploys on every push to `main`). The PHP backend does
  not run there.
- **Next:** move the backend to Supabase per `docs/SUPABASE-PLAN.md` (owner accepted §9: 3-month hot
  window, old links show "contact the temple", pilot up to 8 temples on Free, domain later). Waiting for
  the Supabase project (owner creates it with Google sign-in, Mumbai region).
- **Live Supabase project = Mumbai (since 2026-12-19):** `ntzscpkrflwanxscnggu` (ap-south-1), URL
  `https://ntzscpkrflwanxscnggu.supabase.co`, publishable key `sb_publishable_ajwxN3Gk4f79h7A8G6pTpQ_OblG6wwz`.
  Tables made by the GitHub Action (0001–0003); sign-up off; platform owner added by the owner; Vercel
  `SUPABASE_URL` + `SUPABASE_SECRET_KEY` point here (status: secret, works). Checked from outside: every table
  401, `app` schema not exposed. The Sydney project below is retired (owner to pause/delete it).
- **First Supabase project, Sydney, retired (2026-12-19):** created by the owner (GitHub sign-in, Free, Mumbai, no GitHub
  integration). URL `https://wrqovssgxelbwxofvaoj.supabase.co`, publishable (public) key
  `sb_publishable_xYSlxWH61IOaMqSmjyw1BQ_Omz9SMDW` (safe in the browser). The secret / service_role key
  and DB password are never in chat or the repo. `0001_init.sql` applied by the owner in the SQL Editor;
  checked from outside with the public key: every table refuses (401), staff functions refuse,
  the three public functions answer, the `app` schema is not exposed. The host is allowed in this
  cloud environment (owner approved).
- **Live app on Supabase (step 2+3, 2026-12-19):** same screens, new backend `assets/js/sb.js` (same `/api/...`
  paths as demo.js and PHP, mapped to Supabase tables with RLS and the RPCs). Addresses on Vercel:
  `/t/{slug}/…` = a temple (vercel.json rewrites to `app.html`, built by `tools/build-demo.sh` with the
  public URL + publishable key), `/platform` = console, `/` = a plain page (the dummy demo with sample logins is no longer
  published, owner's choice 2026-12-19; code kept, `DEMO=1 bash tools/build-demo.sh` builds it again). Staff log in
  with phone + password as `{phone}.{slug}@staff.invalid` (one Supabase Auth user per temple, session per
  temple in localStorage `tc-sb:{slug}`, console session `tc-sb:_platform`). `api/sb.js` (Vercel Function,
  env `SUPABASE_URL`, `SUPABASE_SECRET_KEY`; `?op=status` says only whether the key works) does what
  needs the secret key: invites (`invite_info`, `invite_accept`, `team_add`, `team_invite`; token sha256
  in `invite_tokens`, 72 h) and the platform console (`platform` acts me/list/create/get/save/domain_add/
  domain_remove/invite/custodian_add/support). Platform admins = Auth users listed in `platform_admins`.
  Support: hidden "Platform support" member per temple, random password rotated on each visit and sent
  only to the signed-in admin, audit `support_in` shown to the custodian. Pictures: shrunk in the browser
  and stored in settings for now (Storage bucket later). Online payments (Razorpay) not wired yet.
  `0002_offering_guard.sql`: removing a whole temple is no longer blocked by the used-offering rule.
- **Email, forgot password, contacts (2026-12-19):** `0003_staff_email.sql` (owner must run it in the SQL Editor)
  adds `profiles.email` (optional, unique per temple) and `invite_tokens.created_at`. Login box takes a phone
  number or an email (email → `api/sb.js` `login_email`, which signs in with the synthetic address). **Forgot
  password?** on the login screen → `forgot` (same answer whatever is typed; only a login with a saved email gets
  a 2 h "Set a new password" link; one email per 10 min; nothing happens while mail is off). Mail: Vercel env
  `BREVO_API_KEY` (free Brevo, 300/day) or `RESEND_API_KEY`, plus `MAIL_FROM` (a verified sender) and optional
  `MAIL_FROM_NAME`; `?op=status` shows `mail_ready`. Invites are also emailed when the person has an email.
  Account sheet: "My phone number and email" (`me_contact`, needs the current password; a new phone = new login,
  same password). Team: custodian edits a member's phone/email (`team_contact`). Console: custodian email,
  **Edit** (`custodian_edit`), **Remove** (`custodian_remove`: profile inactive, tokens deleted, password
  rotated), "Password reset link", and **Delete this temple** (`temple_delete`, type the sub-address; deletes
  the temple, then its Auth users).
- **Database changes are automatic (2026-12-19):** `.github/workflows/database.yml` runs on every push to `main`
  that touches `supabase/`: job 1 tests all migrations + `tests/10_security.sql` + `tests/20_email.sql` on a
  throw-away Postgres 16; only if that passes, job 2 runs `supabase/migrate.sh` against Supabase (repo secret
  `SUPABASE_DB_URL` = Session pooler string with the DB password, added by the owner in GitHub; never in chat).
  `migrate.sh` keeps applied names in `app.migrations` (first run marks 0001/0002 as done, since they were
  run by hand), applies each new file once in one transaction (all or nothing). New migration files must be
  safe to run twice. No more pasting SQL into the SQL Editor once the secret is set.
  **Working since 2026-12-19:** secret set by the owner, first automatic run applied 0003. The pooler
  host is `aws-1-ap-southeast-2.pooler.supabase.com` (Sydney region, not Mumbai as noted earlier).
  `migrate.sh` %-encodes the password itself (any characters work) and prints only user, host and password
  length. Never print or parse-and-raise on the secret in a workflow: an earlier check's error message put a
  password fragment in a log (log deleted, owner told to change the password).
- **Reports → By staff (2026-12-20):** custodian and managers (not counter staff) see, for any date range (by the day
  the money was collected), each person's receipts, total, cash (to hand over), UPI/online, not paid (amount +
  count) and cancelled (count + amount, not in the total), with an All staff row; also in the summary CSV. RPC
  `report_staff(d_from, d_to)` in `0004_report_staff.sql` (reads `day_money` + cancelled receipts). Phones show a
  card per person. Today still shows the day's per-staff cash.
- **Works without internet (2026-12-20):** (1) the counter form is kept in localStorage (survives reload, closed tab,
  crash). (2) Saving with no internet (or a 5xx / 20 s timeout) puts the receipt in the **outbox**
  (`assets/js/outbox.js`, localStorage `tc-outbox:{slug}:{user}`), shows "Saved on this device", and a pill shows
  "No internet · N waiting"; it is sent by itself on `online`, every 8–20 s, on tab focus and at app start; refused
  ones stay marked with Try again / Delete. (3) Every receipt carries a device-made `client_ref`;
  `create_receipt_once` (0005) returns the first receipt for a repeated ref, so a resend never doubles. (4) The app
  opens offline: `/sw.js` (from `assets/js/sw-live.js`, file list + version filled in by `tools/build-demo.sh`;
  internet first, saved copy when offline or slower than 4 s; never /api/ or Supabase), the last temple + login in
  `tc-boot:{slug}`, and the last offerings/deities in `tc-get:…`. Receipt numbers, print and WhatsApp come after
  sending (from Receipts); a money-collected day is the day it is sent. Sign-out warns when receipts are waiting.
  Test: `supabase/tests/e2e-offline.js` (after e2e-local.js).
- **Amount adjustment (2026-12-20):** Collect screen → "± Adjust amount": + (earlier balance taken now) or −
  (reduction), amount + required reason (chips: Last balance, Paid extra last time, Rounded off, Concession; shown
  on the receipt). Total = offerings ± adjustment, never below 0, at most ₹1,00,000 either way. Stored as
  `receipts.adjust` (paise) + `adjust_note` (0006); included in money totals (`day_money`), shown as an
  "Adjustment" line in the offering report (`day_counts` okey `adj`, so offerings add up to the money), on the
  slip, WhatsApp text, receipt view and devotee page, and as an Adjustments column in Reports → By staff (+ CSV).
  Cancel reverses it. 0006 re-creates create_receipt / count_receipt / receipt_out / report_staff from 0001/0004
  with only these additions: copy from 0006 next time, not 0001.
- **Data safety (0007, Settings):** receipts are never deleted (only cancelled); used offerings only switched off.
  **Receipt number** card: shows the next number; custodian can set "Next receipt number" (continue a receipt
  book; refused if that number is already used this financial year; numbering restarts on 1 April)
  → `receipt_counter(set_next)`. **Backup** card: Download backup (manager+, `data_export`, 1000 receipts per
  call, file `{slug}-backup-{date}.json`: settings, gods, offerings, expenses, counters, receipts with tokens so
  old receipt links keep working); Restore from file (custodian, `data_import`, 300 receipts per call): adds only
  what is missing (offerings/gods matched by name, receipts by year + number, expenses by date/category/amount/
  description), rebuilds day totals, keeps numbering ahead. **Remove test data** (custodian only, not support):
  accordion with ticks (receipts + day totals / expenses / offerings and gods), password, type DELETE, confirm
  window → `api/sb.js` op `data_reset` checks the password and calls `temple_reset` (service role only).
- **Manglish typing** (`assets/js/manglish.js`, in the browser only): every Malayalam box (`name$="_ml"` or
  `data-ml`) turns Latin words into Malayalam on space / leaving the box; a Malayalam box next to its English
  box fills itself from the English text until edited by hand. Mozhi-like scheme (see the file's header).
- **Local full-stack test:** `bash supabase/tests/local-stack.sh` starts everything (all migrations, a local
  owner owner@example.com / owner-pass-123, local only; mail goes to a catcher at `/_mail`), `... stop` removes it.
  `supabase/tests/local-server.js` (stand-in for Supabase's gateway + Vercel,
  fake local keys) with Docker GoTrue v2.170 + PostgREST v12.2 on local Postgres; `e2e-local.js` runs the
  whole flow in Chromium (console, new temple, invite, custodian, offerings, receipts, reports, team,
  devotee page, second temple kept apart, pause, support, all screens at 390/768/1024/1309/1440): all pass.
- **Supabase step 1 done (schema):** `supabase/migrations/0001_init.sql` = tables, RLS on every table,
  receipts only through `create_receipt` / `cancel_receipt` / `mark_paid` (numbering + daily totals in
  one transaction), reports from `day_counts` / `day_money` (counter staff see only their own), anon key
  can only call `temple_by_host`, `receipt_public`, `receipt_verify`; archive functions for service_role
  only and refuse the last 3 months. `supabase/tests/run-local.sh` runs it on a throw-away local Postgres
  with `00_local_shim.sql` (stand-in for Supabase roles/auth, never run on Supabase) and
  `10_security.sql` (cross-temple isolation, anon, numbering, totals, cancel, paid, paused temple,
  support, settings secrets, last custodian, archive guard): all pass. In plpgsql/SQL functions,
  qualify columns that share a name with a parameter (`temple_by_host.host`, `day_counts.basis`).
- Not deployed to a server yet; the product domain is not chosen yet (`templecounter.in` in the demo is
  only an example). Owner plans Vercel or Netlify later: neither runs this PHP + MySQL backend as is
  (Netlify has no PHP; Vercel only through a community runtime with no lasting files). Before moving,
  decide: keep PHP on a PHP host/VPS, or port the API to serverless functions (Node) with a managed
  Postgres (e.g. Neon/Supabase) and file storage. Vercel's custom-domain API suits many temple domains.
- Phase 2 ideas (not built): offline counter queue, public self-booking page, WhatsApp Business API,
  Razorpay Route onboarding, silent thermal printing helper, SMS OTP login.

## Change log (newest first)
- 2026-12-20: One offering once per name (no quantities, tap again to take off, no repeat of an offering already for everyone, same name twice flagged); paid receipts no longer ask "details are correct": "Need a correction? Contact the temple office" instead.
- 2026-12-20: Counter: no "same/different" switch (offerings for everyone + "only for this name" extras); Collect: adjustment as a manager-only accordion, print choices only when they differ, Save / Save and print, "confirm on WhatsApp first, collect later", one clear after-save screen with Payment received; blank thermal print on tablets fixed; next receipt number (continue a receipt book); backup download / restore; custodian-only test data removal with password (0007).
- 2026-12-20: Amount adjustment (+ earlier balance / − reduction, with a reason) on receipts; on slip, reports and staff report (0006).
- 2026-12-20: Works without internet: counter draft kept on the device, offline receipts kept and sent later (outbox), no doubles (0005 client_ref), app opens offline (service worker).
- 2026-12-20: Reports → By staff: receipts, money, cash, UPI, not paid and cancelled per staff member for any period (0004 SQL, applied by the Action).
- 2026-12-19: Live app moved to the Mumbai project (tables, sign-up off, Vercel switched, checks pass).
- 2026-12-19: Moving to a Mumbai project (ap-south-1): `ntzscpkrflwanxscnggu`, publishable key
  `sb_publishable_ajwxN3Gk4f79h7A8G6pTpQ_OblG6wwz`. The build now follows Vercel's `SUPABASE_URL` (public keys of
  both projects listed in tools/build-demo.sh), so changing the Vercel values + Redeploy moves browser and server
  together. Sydney (`wrqovssgxelbwxofvaoj`) retires after the move.
- 2026-12-19: 0003 applied to Supabase by the GitHub Action (first automatic database update).
- 2026-12-19: Automatic database updates: GitHub Action tests SQL on a throw-away Postgres, then applies
  new migration files to Supabase (needs the SUPABASE_DB_URL secret). 0003 checks added.
- 2026-12-19: Forgot password (email link), sign in with email, staff/custodian email + phone change,
  console custodian Edit/Remove and Delete temple, Manglish typing in Malayalam boxes, email sending through
  Brevo or Resend (free). Team row edit fixed for live ids. 0003 SQL. Local test script `local-stack.sh`.
- 2026-12-19: Dummy demo (sample temples and logins) taken off the live site; root is a plain page.
  Supabase holds no dummy data (all tests ran on a local copy).
- 2026-12-19: Live app on Supabase: /t/{slug} temple app, /platform console, staff login, invites, support
  (sb.js + Vercel Function api/sb.js); 0002 SQL; local full-stack browser test passes.
- 2026-12-19: Supabase project created and schema applied; outside security check passed.
- 2026-12-19: Supabase schema + security rules (`supabase/`), tested on local Postgres; §9 decisions
  recorded in the plan. Nothing created in Supabase yet.
- 2026-12-19: docs/SUPABASE-PLAN.md: plan to move the backend to Supabase (Auth per temple, RLS,
  compact receipts, monthly gzip archives, free-plan limits); nothing created in Supabase yet.
- 2026-12-19: Live demo on Vercel: https://temple-dashboard-rosy.vercel.app/
- 2026-12-19: `vercel.json` added so Vercel can build and serve the static demo as a live preview.
- 2026-12-19: Counter "Same for all names" mode (offerings first, then many names); platform support
  access to any temple's dashboard (one-use link, 2 h, recorded, shown to the custodian); demo routing
  fix (a hash change ran the router twice).
- 2026-12-19: Preview shows every level: links map (`#/`), working platform console (add temple,
  addresses, custodian invite, pause), a second empty temple; per-temple demo stores; "No offerings yet"
  note for new temples; live console table gains receipts today and last receipt.
- 2026-12-19: First version: work plan (docs/PLAN.md), PHP + MySQL/SQLite multi-temple backend, platform
  admin, staff app (counter, today, receipts, reports, offerings, expenses, team, settings), slips,
  WhatsApp sharing, receipt verify/pay link, UPI QR, Razorpay, static demo for the preview link.
