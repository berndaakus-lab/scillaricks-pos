# Scillarick's online shop

The public website (scillaricksperfumery.com). It is a separate app from the POS in this
repository and shares only its database, so products, photos, prices and stock are the same.

| Page | What it is |
|---|---|
| `/`, `/shop`, `/product/…`, `/cart`, `/checkout` | The shop |
| `/order/…` | The customer's private order page |
| `/manage` | Staff: orders, delivery areas, hide products (owner or manager, till username and PIN) |

## Set up (once)

1. **Database.** In the Supabase SQL editor of the POS project, run `supabase/web_store.sql`.
   It only adds `web_*` tables and functions.
2. **Vercel.** Add a second project from this same repository, with **Root Directory = `store`**.
3. **Environment variables** (see `.env.example`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   (same as the POS), `PAYSTACK_SECRET_KEY`, `SITE_URL`, `SESSION_SECRET` (new, not the POS one).
4. **Domain.** Add `scillaricksperfumery.com` to the new Vercel project. `pos.` stays on the POS.
5. **Paystack.** Settings → API Keys & Webhooks → webhook URL
   `https://scillaricksperfumery.com/api/paystack/webhook`. Test with `sk_test_…` first, then switch
   to the live key.
6. Open `/manage` and add your delivery areas and fees.

## Run it on your computer

    cd store
    npm install
    copy .env.example .env.local     (then fill it in)
    npm run dev                      (http://localhost:3001)

## How stock and money work

- Starting a payment takes the bottles off the shared stock. Unpaid after 20 minutes, they go back.
- A paid order appears on the till under Sales as a Mobile Money sale (channel `web`). The sale
  holds the products only; the delivery fee is kept on the online order.
- Cancelling on `/manage` returns the stock. **It does not send money back**: refund in Paystack.
