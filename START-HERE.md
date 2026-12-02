# Run WD (ود) connected to your Supabase project

Your database is already set up (33 pieces, 10 looks, 3 discount codes, all security rules).
`.env` in this folder already points the site at it.

1. Install Node.js 20 or newer: https://nodejs.org
2. In this folder:
   ```bash
   npm install
   npm run dev
   ```
3. Open http://localhost:3000

## Become admin
1. On the site: Account → Create account (use the same email as your Supabase / GitHub account,
   Supabase's built-in mailer only sends to project members until you add your own SMTP).
2. Open the confirmation email and click the link.
3. Ask Claude to make your account admin (or run in Supabase → SQL Editor):
   `update profiles set is_admin = true where id = (select id from auth.users where email = 'you@example.com');`
4. Open Admin: press "Email me the code" and enter the 6-digit code from your inbox (valid 12 hours).
5. The Admin tab appears: orders, pieces (add / edit / hide / delete), discount codes, stock, activity log.

Not connected yet (need keys + `supabase functions deploy`, see README): card payments (Paymob),
WhatsApp messages, and the AI assistant (it answers with built-in replies meanwhile).
