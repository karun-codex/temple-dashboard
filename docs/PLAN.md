# Temple Counter: work plan

A multi-temple web app for Kerala temples. Each temple gets its own address, its own staff
logins, its own offerings (vazhipadu), its own payments and its own look.

**Concept in one line:** a temple counter that keeps pace with the queue. Name, star,
offering: three taps, and the slip prints.

---

## 1. Who uses it

| Person | Where | What they do |
|---|---|---|
| **Platform team (us)** | `app.<product-domain>/platform` | Create a temple, give it an address, add its custodian, suspend it |
| **Custodian** (the temple that bought it) | the temple's own address | Everything, plus adding staff and connecting payments |
| **Manager** | the temple's own address | Offerings, expenses, reports, cancelling receipts, temple look |
| **Counter staff** | the temple's own address | Book offerings, take money, print, share on WhatsApp, today's list |
| **Devotee** | a link on WhatsApp | Check the names and stars, confirm them, pay online |

A staff login works only on the temple that added that person. The same phone number can
be staff at two temples, with two separate passwords. Nobody can sign up on their own:
only a custodian can add staff.

## 2. Temple address (multi-tenant)

- Every request is matched to a temple by the **address it came in on** (the host).
- Three kinds of address, all pointing at the same app:
  1. `templea1.<product-domain>`: free, works at once (needs one wildcard DNS record).
  2. `templea1.com` / `www.templea1.com`: the temple's own domain (custom domain).
  3. Any number of extra names per temple (old domain, short domain).
- Opening the address shows that temple's login, in its colours and logo.
- Everything a devotee sees (receipt link, verify link, payment page) is on the temple's
  own address, never ours.
- Signing in checks the phone and password **only against that temple's staff**. A session
  is tied to one temple; it is refused on any other address.

## 3. Counter flow (the heart of the app)

1. **Puja date**: today by default; can be a later day (birthday star, special day).
2. **Name** (large field) → **star (nakshatram)**: 27-tile grid, type to filter in English or
   Malayalam (`ash`, `അശ്വ`), or arrow keys.
3. **Offerings**: big tiles, most used first, search, quantity. A one-off offering that is
   not on the list can be typed in with a price (and saved to the list if the role allows).
4. **+ Add another name** for the same family. Each name has its own offerings.
5. **Collect**: payment (Cash / UPI QR / Card / Send link to pay), optional phone, and how
   to print:
   - **Smart (default)**: offerings marked "own slip" (Ganapathi Homam, Bhagavathi Seva …)
     each print on their own slip; everything else for the family prints on one slip.
   - **One slip** for everything.
   - **One slip per name.**
6. **Done**: Print, WhatsApp (receipt with a link), or Save only. Focus goes back to the
   name field for the next devotee.

Keyboard on computers: Tab through, Enter adds, `Ctrl + Enter` collects. On phones the star
grid and checkout open as bottom sheets. Tablets get two panes: offerings left, family right.

## 4. Lists and reports

- **Today**: total, count, cash / UPI / card / online, per offering (Archana × 1,240 …),
  per staff member (cash handover), recent receipts.
- **Priest list** (for the sreekovil): for a puja date, grouped by offering: name and star
  of each person. Prints on A4 or a thermal roll.
- **Offering summary** for any date range: count, quantity and amount per offering.
- **Expenses**: monthly temple costs by category (salaries, pooja materials, flowers, oil,
  electricity, festival, maintenance …).
- **Month**: income, expenses, balance.
- **Download** any list as CSV (opens in Excel / Google Sheets), **print** it, or
  **share a summary on WhatsApp**.

## 5. Verify and pay by link

Every receipt has a private link: `https://<temple address>/r/<code>`.

- Sent on WhatsApp from the counter (or for a phone booking).
- The devotee sees the temple, date, names, stars and offerings and taps **Details are
  correct**: the receipt is marked *Verified* in the app.
- If it is not paid yet and the temple has connected online payment, the same page shows
  **Pay ₹…** (UPI app / QR, or Razorpay checkout).

## 6. Payments

- **Cash** is the default and works on day one.
- **UPI (QR)**: the temple saves its UPI ID; the app shows a QR with the exact amount and
  receipt number. Staff mark it paid after seeing the credit (a static UPI ID cannot report
  back by itself).
- **Razorpay**: each temple connects its own Razorpay keys, so money goes straight to that
  temple's account. Keys are stored encrypted. Payment is confirmed by signature check and
  by the Razorpay webhook on the temple's own address.
- Built so other gateways (PhonePe, Paytm, Cashfree) can be added the same way.

## 7. Temple look (customisation)

Name in English and Malayalam, short name, caption, phone, address, logo, main picture,
app icon (made from the logo), colour theme (5 Kerala presets: Kumkum, Chandanam, Thulasi,
Kasavu, Neelam, or any colour), receipt header and footer lines, receipt language
(Malayalam, English or both), receipt paper (58 mm, 80 mm, A4), receipt number prefix,
deities (for "which deity" on a slip), expense categories, and the app language for staff
(Malayalam or English). Each temple can be added to the phone home screen as its own app
(PWA) with its own name and icon.

## 8. Technical choices

- **PHP 8 + MySQL** on Hostinger, the same kind of hosting already used for harahut, no
  build step. SQLite for local testing (same code).
- **Front end**: plain JavaScript modules, one app shell, installable (PWA). Fonts self-hosted:
  Figtree (interface), Manjari (Malayalam), Fraunces (temple names, slips).
- **Scale**: 200 temples × up to 10,000 offerings a day. Every table carries `temple_id`,
  indexed with the date; amounts in paise (whole numbers); receipt numbers per temple per
  financial year (April to March) from a locked counter row, so two counters never get the
  same number.
- **Security**: passwords hashed (bcrypt/argon2), 5 wrong tries lock that phone for 15
  minutes, sessions in the database tied to one temple, CSRF token on every change, strict
  Content Security Policy, private folders blocked, payment keys encrypted with libsodium.
- **Demo mode**: the same front end runs with an in-browser demo store, used for the preview
  link (no server, data stays in that browser).

## 9. Better options (suggestions)

1. **Start every temple on a free sub-address** (`templea1.<product-domain>`) and add the
   custom domain later. Custom domains on shared hosting are added one by one in hPanel
   (and plans cap the number of sites); for 200 temples, plan a VPS or Cloudflare for SaaS
   so domains and certificates are added automatically.
2. **Three roles instead of only "admin"**: custodian, manager, counter. Counter staff then
   cannot delete offerings or see payment keys, and every receipt shows who took the money.
3. **Puja date separate from the booking date.** The priest list uses the puja date; the
   cash report uses the day the money came in. Temples usually mix these up on paper.
4. **Invite links instead of typed passwords**: the custodian adds a staff phone number and
   sends a WhatsApp link; the person sets their own password on the temple's address.
5. **Razorpay Route (partner account) later**: instead of each temple pasting keys, temples
   are onboarded as linked accounts under one partner account, and settlements still go to
   each temple.
6. **Offline counter (phase 2)**: festival days lose internet. Keep a queue in the browser
   and send when the line comes back, with provisional numbers.
7. **Thermal printer**: use the browser print with the 58 / 80 mm layout now; a small local
   print helper or Bluetooth printing can come later for silent one-tap printing.
8. **Public booking page (phase 2)** on each temple's address: devotees book and pay
   themselves; the booking lands in the same lists.
9. **WhatsApp Business API (phase 2)**: today we open WhatsApp with the message ready
   (free). Sending automatically needs the paid API.

## 10. Build order

1. Database, temple lookup by address, platform admin, staff login, invite links.
2. Offerings, deities, temple look.
3. Counter, checkout, slips (smart / one / per name), WhatsApp, receipt link + verify.
4. Today, receipts search, cancel and reprint, priest list, offering summary, CSV.
5. Expenses and month view.
6. UPI QR and Razorpay (per temple, encrypted keys, webhook).
7. Demo mode + preview link; browser tests at 390, 768, 1024, 1440.
