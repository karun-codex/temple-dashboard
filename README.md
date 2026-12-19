# Temple Counter

Counter and accounts app for Kerala temples: book offerings (vazhipadu) by name and star,
print slips, share receipts on WhatsApp, verify and pay by link, priest list, daily and monthly
reports, expenses. One app serves many temples, each on its own address with its own staff,
offerings, payments and colours.

- Plan and suggestions: [docs/PLAN.md](docs/PLAN.md)
- How it is built, security rules, deployment: [CLAUDE.md](CLAUDE.md)

Quick local run:

```bash
php tools/seed-local.php && php -S 0.0.0.0:8080 index.php
```

Then open http://mahadeva.localhost:8080 and sign in with 9000000001 / temple123 (sample data).
