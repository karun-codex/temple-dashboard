# Temple Counter on Vercel + Supabase: move plan

Status: **plan only, nothing built yet** (2026-12-19). Nothing in this file has been created in any
account. The free-plan limits below are from my knowledge, not checked today: confirm them on the
Supabase and Vercel pricing pages when the accounts are made.

> **ചുരുക്കം (Malayalam):** Front end ഇപ്പോഴത്തെ പോലെ Vercel-ൽ. Login, database, files Supabase-ൽ.
> ഓരോ temple-ന്റെയും data Row Level Security കൊണ്ട് വേർതിരിക്കും, ഭക്തരുടെ വിവരങ്ങൾ ഒരിക്കലും public ആകില്ല.
> Free plan ആദ്യത്തെ 5–10 temples-ന്റെ pilot-ന് മാത്രം മതി; 200 temples-ന് paid plan വേണം (§6).
> Database ചെറുതായി നിർത്താൻ: ഓരോ രസീതും ഒറ്റ ചെറിയ row, ദിവസക്കണക്കുകൾ വേറെ ചെറിയ table-ൽ,
> പഴയ മാസങ്ങൾ gzip file ആക്കി private storage-ലേക്ക് (തുറക്കുമ്പോൾ മാത്രം download).

---

## 1. What changes and what stays

| Part | Now (PHP) | After |
|---|---|---|
| Screens (counter, reports, settings, console) | `assets/js/*` | **Same code**, served by Vercel. `api.js` talks to Supabase instead of `/api/*` |
| Login, sessions | PHP sessions table, host-only cookie | **Supabase Auth** (phone + password, see §3) |
| Data | MySQL / SQLite | **Supabase Postgres** with **Row Level Security** on every table |
| Logic that must be trusted (numbering, invites, payments, support access) | PHP | Postgres functions (`create_receipt`, …) + a few **Vercel Functions** that hold the secret key |
| Logos, temple pictures | `uploads/` | Supabase Storage, public bucket `branding` (only logos and temple pictures, already public on the login page) |
| Old receipts | stay in MySQL | Monthly **gzip archive files** in a private bucket `archives` (§5) |
| Demo (preview link) | `demo.js` | Stays as it is, so the Vercel demo keeps working |

The PHP version stays in the repo until the Supabase version is live and tested, then it moves to
an `legacy-php/` folder (owner decides when).

## 2. Accounts and keys (who does what)

| Step | Who | Notes |
|---|---|---|
| Supabase account, **Continue with Google**, Free plan | Owner | Owner signs in; Claude never enters Google or any password |
| New project, region **Mumbai (ap-south-1)**, database password | Owner types the password | Not shared in chat, not saved by Claude; keep it in a password manager |
| Project URL + **anon (publishable) key** | Owner sends in chat | Safe to be public by design: RLS decides what it can read. Goes in the front end |
| **service_role (secret) key** | Owner pastes it **only** into Vercel → Project → Settings → Environment Variables (`SUPABASE_SERVICE_ROLE_KEY`) | Never in chat, never in the repo, never in the browser |
| Razorpay keys per temple | Custodian, in the app | Stored encrypted (as now); the encryption key is a Vercel environment variable |
| Database schema, functions, policies | Claude | As SQL migration files in `supabase/migrations/`; owner runs them once in the Supabase SQL editor (or gives a short-lived access token through the secure credential form) |

## 3. Login that stays per temple

Supabase Auth needs a unique login per project, but in our product the same phone can be staff
at two temples with two passwords. So each staff login is an Auth user with a **made-up internal
address**: `{phone}.{temple-slug}@staff.invalid` (`.invalid` can never receive mail).

- The login screen still asks only **phone + password**. The app knows the temple from the
  address it is opened on, and builds the internal address itself.
- A Mahadeva login does not exist at Bhagavathi, so it is refused there (same rule as now).
- Each user's `app_metadata` holds `temple_id` and `role` (set only by the server, never by the
  user). Every RLS policy checks `temple_id = auth.jwt() -> app_metadata -> temple_id`.
- The app also checks that the signed-in temple matches the address; a session opened on another
  temple's address is signed out.
- Invites: a Vercel Function (secret key) creates the user without a password and a one-use invite
  token (hash stored, 72 h), exactly like now. The invite page sets the password.
- Lockout after 5 wrong passwords, as now (Supabase also rate-limits sign-ins).
- Platform admin: a separate Auth user with `app_metadata.platform = true`, used only on the
  platform address.
- **Support access:** the console calls a Vercel Function that checks the platform admin, writes an
  audit row, and returns a one-use sign-in link for that temple's hidden "Platform support" user
  (2-hour session). Shown to the custodian in Team, as now.

## 4. Data model (compact, for a small database)

```
temples          id, slug, name, status, settings jsonb, created_at
temple_domains   host → temple_id
profiles         user_id (auth), temple_id, name, phone, role, active, last_login
deities, offerings (unchanged)
receipts         id, temple_id, fy, no, puja_date, created_at, created_by, method, pay_status,
                 status, total, phone, token, verified_at, paid_at,
                 people jsonb   ← names, stars and items in one field (see below)
day_counts       temple_id, day, offering_id, qty, amount, n   ← for lists and reports
expenses, payments, audit, support_tokens (as now)
```

- **One row per receipt** instead of three tables. `people` uses short keys and offering ids:
  `[{"n":"Anil","s":1,"i":[[2,1,2000],[5,1,6000]]}]` (offering id, qty, price in paise).
  Names of custom one-off offerings are kept in the item. About **250–400 bytes per receipt**.
- `create_receipt()` is one Postgres function: checks, numbering per temple per financial year
  (row lock on the counter), insert, and `day_counts` update, all in one transaction.
- Today, Reports and Month read `day_counts` (tiny), not every receipt. The priest list for a day
  reads that day's receipts only (index on `temple_id, puja_date`).
- Devotee receipt page `/r/{token}`: a `security definer` function returns **only that one
  receipt** for a valid token. No table is readable without signing in.

## 5. Keeping the database small (files and archives)

| What | Where | Size | When it is opened |
|---|---|---|---|
| Receipts of the **current + last 3 months** ("hot") | Postgres | ~300 B each | Always (counter, search, reports) |
| Older receipts | Private bucket `archives/{temple}/{yyyy-mm}.jsonl.gz` | gzip ≈ 5–8× smaller | Only when someone searches an old month: the browser downloads that one file through a 60-second signed link and unpacks it itself (`DecompressionStream`) |
| Daily totals per offering (`day_counts`) | Postgres, kept forever | a few rows per temple per day | Reports, month and year accounts |
| Logo | Public bucket `branding`, WebP ≤256 px | ~10 KB | Login page and slips |
| Temple picture | `branding`, WebP ≤1000 px | ~80 KB | Login page only, lazy-loaded |
| Monthly CSV exports | Made in the browser on demand | 0 (not stored) | When the manager downloads |

- **Monthly archive job:** on the 1st of each month a scheduled function (Supabase `pg_cron` or
  a Vercel Cron) writes the month that left the hot window to a gzip file, checks the row count,
  then deletes those rows. Receipt links older than the hot window show "Please contact the
  temple office" (a choice for the owner: the window can be longer).
- Pictures are resized in the browser before upload (already done) and the server refuses files
  over 1 MB.
- No devotee data in public buckets, ever. `archives` is private; only signed, short links.
- **Backups:** the Free plan has no automatic backups (Pro has daily backups). The monthly
  archive files are one safety copy; on Free I would add a weekly export of the hot tables to the
  private bucket.

## 6. How far the Free plan goes (estimates)

Free plan (as I know it): about **500 MB database**, **1 GB file storage**, a project **pauses after
about a week with no use** (a temple using it daily will not pause), 2 free projects.

Database use with the compact model and a 3-month hot window (~400 B per receipt including index):

| Temples × receipts a day | Per day | Hot window (≈95 days) | Fits Free (500 MB)? |
|---|---|---|---|
| 5 × 1,000 | 2 MB | ~190 MB | **Yes** |
| 10 × 1,000 | 4 MB | ~380 MB | Just |
| 20 × 1,000 | 8 MB | ~760 MB | No → Pro or 1-month window |
| 200 × 1,000 | 80 MB | ~7.6 GB | No → Pro (8 GB included) and a shorter window |
| 200 × 10,000 | 800 MB | ~76 GB | No → needs a bigger plan; archive weekly |

Archives: gzip JSONL ≈ 50 B per receipt → 5 temples × 1,000 a day ≈ 9 MB a month, so 1 GB lasts years
for a pilot, not for 200 temples.

**Recommendation:** run the **pilot (up to ~8 temples) on Free**. Before temple 10, or before
charging any temple, move to Supabase Pro and Vercel Pro (Vercel Hobby is for personal,
non-commercial use). Nothing in the design changes when the plan changes.

## 7. Custom domains later

- Each temple's own domain is added to the Vercel project (Vercel gives SSL automatically).
  With many temples this is done by the console through the Vercel API (token kept as a Vercel
  environment variable).
- `temple_domains` maps the domain to the temple; receipt and payment links use it.
- Sub-addresses (`mahadeva.<product-domain>`) need one wildcard DNS record once a product
  domain is bought.

## 8. Build order

1. **Schema and security:** SQL migrations (tables, RLS on every table, `create_receipt`,
   `temple_by_host`, receipt-token functions), with tests that a user of temple A can read
   nothing of temple B, and that the anon key reads nothing.
2. **Login and tenant:** temple from address, phone login, invites, team, platform admin.
3. **Counter and receipts** on Supabase (`api.js` switch), slips, WhatsApp, receipt page.
4. **Reports** from `day_counts`, expenses, settings, logo upload to Storage.
5. **Platform console** and **support access** (Vercel Functions).
6. **Archive job**, old-month search, weekly safety export.
7. **Payments:** UPI as now; Razorpay order, verify and webhook in Vercel Functions.
8. Load test (10,000 receipts in a day for one temple), browser tests at 390, 768, 1024, 1309,
   1440; then the pilot.

Each step is pushed to `main` and appears on the Vercel link; the demo stays available.

## 9. Decisions for the owner

**Decided 2026-12-19 (owner accepted the recommendations):** hot window 3 months; older receipt
links show "Please contact the temple office"; pilot of up to 8 temples on the Free plan; product
domain after the pilot.

1. **Hot window:** keep 3 months of receipts in the database (recommended), or another length?
2. **Old receipt links:** stop working after the hot window ("contact the temple"), or keep a
   small token table so they always open (more space)?
3. **Pilot size:** how many temples on the Free plan before moving to paid plans?
4. **Product domain** for sub-addresses and the platform console (can wait until the pilot).
