# LedgerFlow — Live Expense Tracker & Savings Plan Creator

A fast, zero-backend, client-side expense tracker and 1-month / 2-month savings plan creator built with React, TypeScript, and Vite.

## Features
- **Supabase Cloud Sync (Cross-Device)**: Optional free-tier Supabase database + Auth integration with strict Row Level Security (RLS). All accounts, historical transactions, and savings goals auto-save to the cloud and sync whenever you sign in on a new device.
- **Multi-Account Expense Flows**: Create separate accounts for different people (family members, roommates, personal vs. business) with independent transactions, savings goals, currency, color avatar, optional local PIN lock, and JSON backup/restore.
- **Live Expense & Income Logger**: Instant entry with category, payment method (`UPI`, `Card`, `Bank`, `Cash`), timestamp, and `localStorage` persistence.
- **1-Month (30d) & 2-Month (60d) Analysis**: Net savings, savings rate, daily burn rate, 30-day cumulative pace comparison chart, Needs vs Wants (50/30/20) split, and Month-over-Month category shifts.
- **Smart Savings Plan Creator**: Create savings goals, see your required monthly savings vs current surplus, and use interactive category-trim sliders to model faster goal completion.
- **CSV Import & Export**: Bring your own bank/UPI CSV or export your ledger anytime.

## Enable Supabase Cloud Sync (Free Tier)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase project and run [`supabase/schema.sql`](supabase/schema.sql).
3. In **Vercel -> Project Settings -> Environment Variables** (or local `.env.local`, see `.env.example`), add:
   - `VITE_SUPABASE_URL` — your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` — your public anon/publishable key
   *(Or paste them directly inside the app's **Cloud Sync** button without redeploying!)*
4. Redeploy, click **Cloud Sync**, create a login with your email/password, and all existing local accounts & data will automatically upload to Supabase.

## Deploy to Vercel (1 Command)
```bash
npm install
npm run build
npx vercel --prod
```
Or push this directory to GitHub and import it in [vercel.com/new](https://vercel.com/new) — `vercel.json` is pre-configured (`vite` framework, `dist` output).
