# LedgerFlow — Live Expense Tracker & Savings Plan Creator

A fast, zero-backend, client-side expense tracker and 1-month / 2-month savings plan creator built with React, TypeScript, and Vite.

## Features
- **Multi-Account Expense Flows**: Create separate accounts for different people (family members, roommates, personal vs. business) with independent transactions, savings goals, currency, color avatar, optional local PIN lock, and JSON backup/restore.
- **Live Expense & Income Logger**: Instant entry with category, payment method (`UPI`, `Card`, `Bank`, `Cash`), timestamp, and `localStorage` persistence.
- **1-Month (30d) & 2-Month (60d) Analysis**: Net savings, savings rate, daily burn rate, 30-day cumulative pace comparison chart, Needs vs Wants (50/30/20) split, and Month-over-Month category shifts.
- **Smart Savings Plan Creator**: Create savings goals, see your required monthly savings vs current surplus, and use interactive category-trim sliders to model faster goal completion.
- **CSV Import & Export**: Bring your own bank/UPI CSV or export your ledger anytime.

## Deploy to Vercel (1 Command)
```bash
npm install
npm run build
npx vercel --prod
```
Or push this directory to GitHub and import it in [vercel.com/new](https://vercel.com/new) — `vercel.json` is pre-configured (`vite` framework, `dist` output).
