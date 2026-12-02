# Setup guide

Full instructions to run WD locally and connect the real backend. For the project overview see the [README](../README.md).

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

With an empty `.env` the site runs in **demo mode**: orders, accounts and stock live in the browser's localStorage and card payments are simulated. Demo admin: `admin@wd.demo` / `demo1234`.

## Connect the real backend (Supabase)

1. Create a project at supabase.com and install the CLI: `npm i -g supabase`.
2. Link and push the database:
   ```bash
   supabase login
   supabase link --project-ref <your-ref>
   npm run seed                 # regenerates supabase/seed.sql from catalog.json
   supabase db push             # runs the migrations
   psql "<connection string>" -f supabase/seed.sql
   ```
3. Secrets for the edge functions:
   ```bash
   supabase secrets set PAYMOB_SECRET_KEY=... PAYMOB_PUBLIC_KEY=... PAYMOB_INTEGRATION_ID=... \
     PAYMOB_HMAC_SECRET=... GEMINI_API_KEY=... SITE_URL=https://your-domain \
     ALLOWED_ORIGINS=https://your-domain,https://www.your-domain ALERT_WEBHOOK_URL=<slack/discord webhook>
   # optional: PAYMOB_BASE_URL (default https://accept.paymob.com), GEMINI_MODEL, ANTHROPIC_API_KEY (Claude instead of Gemini)
   ```
4. Deploy the functions:
   ```bash
   supabase functions deploy paymob-webhook --no-verify-jwt
   supabase functions deploy paymob-intention --no-verify-jwt
   supabase functions deploy assistant --no-verify-jwt
   supabase functions deploy notify-whatsapp --no-verify-jwt
   ```
5. In the Paymob dashboard set the **transaction processed callback** to
   `https://<ref>.supabase.co/functions/v1/paymob-webhook`.
6. Copy `.env.example` to `.env` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
7. Make yourself admin (after signing up on the site):
   ```sql
   update profiles set is_admin = true where id = (select id from auth.users where email = 'you@example.com');
   ```
8. Staff second step: opening the admin panel emails a one-time code to the admin (valid 12 hours, `require_admin_mfa` setting). Connect a custom SMTP server in Supabase (Authentication → Emails → SMTP, e.g. Gmail with an app password) and put `{{ .Token }}` in the *Magic link or OTP* template.
9. Enable `pg_cron` and schedule the jobs:
   ```sql
   select cron.schedule('cancel-unpaid', '*/10 * * * *', $$select cancel_unpaid_orders()$$);
   select cron.schedule('purge-limits',  '17 3 * * *',   $$select purge_rate_limits()$$);
   select cron.schedule('retention',     '41 4 1 * *',   $$select anonymize_old_orders(36)$$);
   ```
10. Push the auth settings: `supabase config push` (password rules, rate limits, MFA, email link expiry).

## WhatsApp order updates

Every row added to `order_events` (order placed, paid, preparing, with the courier, out for delivery, delivered, cancelled) calls the `notify-whatsapp` edge function through a database trigger (pg_net, migration `20261130000002`). The function re-reads the event from the database and sends the customer a WhatsApp message in her language with the tracking link. No webhook secret is needed. Customers can untick "Send me order updates on WhatsApp" at checkout.

1. Set the functions URL once (SQL): `update settings set value = '"https://<ref>.supabase.co/functions/v1"' where key = 'functions_url';`
2. Deploy: `supabase functions deploy notify-whatsapp --no-verify-jwt`
3. In [Meta for Developers](https://developers.facebook.com/): create an app (type *Business*) → add **WhatsApp**. You get a free test sender number. Add your own phone under "To" and verify it.
4. Secrets: `supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=...`
5. Test: send any message from your phone to the test number (this opens a 24-hour window for plain text), then place an order on the site.
6. Production: create an approved *Utility* template, e.g. `order_update` with 4 body variables
   (AR: `أهلًا {{1}} 🤍 طلبك {{2}} من WD {{3}}. تابعي طلبك: {{4}}`), and set `WHATSAPP_TEMPLATE=order_update`. A permanent token comes from a System User in Meta Business Settings.

Every attempt is logged in `notifications` and shown in **Admin → WhatsApp messages**; the admin also gets a ready-made "Send on WhatsApp" button after each status change.

## Discount codes

Manage them in **Admin → Discount codes**. The checkout previews a code with `coupon_quote`, and `place_order` checks it again, applies it after the full-look discount and counts the use (a cancelled order gives the use back). Sample codes from the seed: `WELCOME10` (10%, once per phone), `WD200` (200 EGP off from 1500), `FREESHIP` (free shipping from 1000).

## Deploy the site

`npm run build` writes a static site to `dist/`. Deploy it on Vercel, Netlify or Cloudflare Pages (build command `npm run build`, output `dist`) and add the same `VITE_*` variables there. Security headers (CSP, HSTS…) ship in `vercel.json` and `public/_headers`.

## Adding pieces and looks

Day to day: **Admin → Pieces** (add, edit price/sizes/stock/image, hide, delete — ordered pieces are hidden instead of deleted). New *looks* (Mariam drawings) still go through the files:


1. Add the look drawing to `public/assets/looks/<id>.webp` (900×1500, feet at the bottom) and a thumbnail `<id>-s.webp`.
2. Add products and the look to `src/data/catalog.json` (`crop` sets the product image crop from the look).
3. `npm run crop` → product images, `npm run seed` → SQL, then run the seed on Supabase.
4. Pieces drawn on the same pose as the navy and cream looks can join **mix & match** (`mix` in the catalogue).

## Notes

- Prices and stock are samples until launch.
- Order statuses: `pending_payment → confirmed → preparing → shipped (with the courier) → out_for_delivery → delivered`, plus `cancelled` / `returned` (stock goes back).
- Totals are always computed in the database (`place_order`); the browser total is only a preview.

---

## بالعربي باختصار

- `npm install` ثم `npm run dev` → الموقع يشتغل في الوضع التجريبي من غير أي إعداد.
- عشان الطلبات تبقى حقيقية: اعملي مشروع Supabase، شغّلي الـ migrations والـ seed، حطي مفتاح Gemini (ومفاتيح Paymob لو عايزة الدفع بالكارت) كـ secrets، وارفعي الـ functions (الخطوات فوق بالترتيب).
- اعملي حساب على الموقع وبعدين خلّيه أدمن بأمر الـ SQL اللي في الخطوة ٧، وهتلاقي "الإدارة" في القائمة: منها بتغيّري حالة الطلب (بيتجهز ← اتسلم للشحن ← مع المندوب ← اتسلّم) وتكتبي شركة الشحن ورقم الشحنة، والعميلة بتشوف ده في صفحة "تتبعي طلبك".
- القطع والأسعار في `src/data/catalog.json`، وبعد أي تعديل شغّلي `npm run seed`.
- **أكواد الخصم:** من الإدارة ← أكواد الخصم (نسبة، مبلغ ثابت، أو شحن مجاني، مع حد أدنى للطلب وعدد مرات وتاريخ انتهاء).
- **واتساب:** كل ما حالة الطلب تتغير بتتبعت رسالة للعميلة بلغتها ومعاها لينك التتبع. محتاجة حساب WhatsApp Business على Meta وتمبلت متوافق عليه (الخطوات فوق). لحد ما تربطيه، بعد كل تغيير حالة بيظهرلك زرار "ابعتيها من واتساب" بالرسالة جاهزة.

## WhatsApp bot (Gemini)

Customers message the store's WhatsApp number and the WD assistant answers (pieces, sizes, order status).

- Function: `supabase/functions/whatsapp-webhook` (deploy with `--no-verify-jwt`), table `wa_messages` (migration `20261130000003`).
- The assistant uses Gemini when `GEMINI_API_KEY` is set (free tier on Flash models), otherwise Claude (`ANTHROPIC_API_KEY`).
- Secrets: `GEMINI_API_KEY`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` (any long random text you choose), `WHATSAPP_APP_SECRET` (Meta app > Settings > Basic).
- Meta webhook: callback URL `https://<project>.supabase.co/functions/v1/whatsapp-webhook`, verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to the `messages` field.
- On WhatsApp an order is looked up with the sender's own number only, so customers see only their own orders.

## Security tests

`scripts/security-tests.sql` runs 42 checks as an anonymous visitor and as a signed-in customer (read private tables, change prices or stock, create coupons, call admin functions, tamper with order prices and quantities, make yourself admin, write to another user's wishlist…). Paste it into the Supabase SQL editor: everything runs inside one transaction that is rolled back, and the results are printed as PASS / FAIL.
