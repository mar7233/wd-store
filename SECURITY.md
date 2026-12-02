# Security & launch checklist

Status of the 19-point web security and release checklist for WD (ود).
✅ = done in this repository · 🔧 = a setting or account you switch on at launch (steps below).

| # | Item | Status | Where / how |
|---|------|--------|-------------|
| 01 | Frontend: XSS, cookies, CSP, input validation | ✅ | Every value rendered into HTML goes through `esc()`, chat text uses `textContent`. Strict CSP + security headers in `vercel.json` / `public/_headers`. No auth cookies (Supabase keeps the session token in storage, sent only to Supabase). Forms validated in the browser **and** again in SQL. |
| 02 | Database: least privilege, SQL injection, encryption | ✅ | Row Level Security on **every** table (verified: no public table without RLS). Customers never write tables directly: orders, coupons and products go through `SECURITY DEFINER` functions that re-check everything. Parameterised RPC calls only, no SQL built from strings. Supabase encrypts data at rest (AES-256) and in transit. |
| 03 | Sign-in: bcrypt, 2FA, lockout, sessions | ✅ + 🔧 | Supabase Auth hashes passwords with bcrypt. Passwords ≥ 8 with letters and digits. Staff accounts need a **second step**: a one-time code emailed to the admin (`is_admin()` accepts a session verified by that code within 12 hours, or an `aal2` session, while `require_admin_mfa = 1`). Sign-in rate limits, 1-hour access tokens, refresh-token rotation: `supabase/config.toml` → `supabase config push`. Optional CAPTCHA (Turnstile) block is ready in the same file. |
| 04 | Authorization: server-side RBAC, IDOR/BOLA | ✅ | Roles live in the database (`profiles.is_admin`, column-level grant so nobody can promote themselves). Every staff function checks `is_admin()` on the server. Orders are readable only by their owner or staff; public tracking needs order number **and** phone and is rate-limited. Payment links need the order's phone too. |
| 05 | Secrets | ✅ | Only the public anon key is in the frontend. Service role, Paymob, WhatsApp, Anthropic keys are Supabase secrets. `.env` is git-ignored; CI runs **gitleaks** on every push. |
| 06 | Hosting: prod/dev isolation, firewall, updates | ✅ + 🔧 | Static site on Vercel/Netlify (no server to patch), database on managed Supabase. Use **two Supabase projects** (staging + production) with separate keys; Dependabot keeps packages current. In Supabase → Settings → Network restrictions, allow only your IPs to the database port. |
| 07 | Domain & HTTPS | ✅ + 🔧 | HSTS (2 years, preload) + `upgrade-insecure-requests`. Vercel/Netlify issue the TLS certificate and redirect HTTP → HTTPS automatically once you add the domain. |
| 08 | Rate limiting | ✅ | Per-IP limits in the database: orders 8 / 10 min, tracking 20 / 10 min, coupon checks 20 / 10 min, stock alerts 10 / h. Edge functions: assistant 30 / 10 min, payment links 10 / 10 min. Auth limits in `config.toml`. |
| 09 | Audit log | ✅ | Append-only `audit_log` (triggers on products, sizes/stock, coupons, settings, shipping, admin role, order status). Names, phones, emails and addresses are masked as `***`. Admin → Activity log. |
| 10 | Alerts | ✅ + 🔧 | Edge functions post to `ALERT_WEBHOOK_URL` (Slack / Discord / Google Chat) on payment errors, invalid Paymob signatures, WhatsApp failures and model errors. Also enable Supabase → Reports / Log alerts for 5xx and auth spikes. |
| 11 | Backups | 🔧 | Supabase Pro: daily backups (7 days) — add **PITR** for point-in-time restore. Extra encrypted copy: `scripts/backup.sh` (age-encrypted dump). **Test a restore** into a staging project before launch and every quarter. |
| 12 | Payments | ✅ | Paymob hosted checkout (PCI DSS); the site never sees card numbers or CVV. Webhook verified with HMAC-SHA512 + constant-time compare; amounts are computed only in the database. |
| 13 | Email security | 🔧 | Use a custom SMTP (Resend / Postmark / SES) in Supabase → Auth → SMTP, and add **SPF, DKIM and DMARC** DNS records for your domain. Email links are single-use and expire after 1 hour (`otp_expiry`). |
| 14 | Privacy (Egypt PDPL 151/2020, KVKK/GDPR principles) | ✅ | Privacy & terms page (`#privacy`), consent checkbox at checkout and sign-up, minimal data collected, no trackers, WhatsApp opt-out, self-service **account deletion** (orders anonymised), automatic anonymisation of closed orders after 36 months. Replace the contact email in `src/views/privacy.js`. |
| 15 | Strict CORS | ✅ | Edge functions answer only origins in `ALLOWED_ORIGINS` (defaults to `SITE_URL`), never `*`. Webhooks don't use CORS and are protected by signatures/secrets. |
| 16 | Input & file validation | ✅ | Product images: JPG/PNG/WebP ≤ 8 MB in the browser, **re-encoded** to a clean 600×750 WebP (drops EXIF/GPS and hidden content); the storage bucket only accepts images ≤ 2 MB and only staff can upload. All SQL functions validate types, ranges and formats. |
| 17 | Error handling | ✅ | Customers see short, translated messages. Edge functions return error codes only (no stack traces or provider details) and log the detail server-side. |
| 18 | Supply chain & containers | ✅ | Lockfile, `npm audit` (0 vulnerabilities) in CI, Dependabot weekly, pinned `supabase-js` in functions, Deno type-check in CI. No containers to run: static hosting + managed Supabase. |
| 19 | Rollback & incident response | ✅ + 🔧 | See below. |

## Rollback

- **Site:** Vercel/Netlify keep every deploy — "Promote to production" / "Publish deploy" on the previous one (seconds).
- **Database:** migrations are additive. Before a risky migration take a backup (`scripts/backup.sh`); to undo, restore with PITR to just before it, or ship a forward fix.
- **Functions:** redeploy the previous commit: `git checkout <tag> -- supabase/functions && supabase functions deploy <name>`.
- Tag each release: `git tag v1.0.0 && git push --tags`.

## Incident response

1. **Contain:** rotate the affected key (Supabase → Settings → API, Paymob dashboard, Meta token), sign everyone out if accounts are at risk (Auth → Users), set the products/coupons involved inactive.
2. **Investigate:** Admin → Activity log, Supabase logs (API, Auth, Edge Functions), Paymob transactions.
3. **Fix & restore:** deploy the fix or roll back as above; restore data from PITR if it was changed.
4. **Notify:** if personal data leaked, inform affected customers and the regulator as the PDPL requires, without undue delay.
5. **Learn:** write down what happened and add a test/check so it cannot repeat.

## Launch-day switches (🔧 summary)

1. Two Supabase projects (staging, production); run migrations + seed on both.
2. `supabase config push` (auth limits, MFA, email rules), then set `site_url` to your domain.
3. Secrets: `ALLOWED_ORIGINS`, `ALERT_WEBHOOK_URL`, Paymob, WhatsApp, Anthropic, `WEBHOOK_SECRET`.
4. Custom SMTP + SPF/DKIM/DMARC.
5. Enable `pg_cron` and schedule the three jobs at the end of `20261127000003_security.sql`.
6. Supabase Pro + PITR; run one restore test.
7. Make your account admin, sign in, and confirm the emailed code when opening Admin.
8. Add the domain on Vercel/Netlify; check https://securityheaders.com shows A/A+.
