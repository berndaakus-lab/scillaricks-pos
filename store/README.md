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
   It only adds `web_*` tables and functions. Run it again after an update that changes it.
2. **Vercel.** Add a second project from this same repository, with **Root Directory = `store`**.
3. **Environment variables** (see `.env.example`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   (same as the POS), `PAYSTACK_SECRET_KEY`, `SITE_URL`, `SESSION_SECRET` (new, not the POS one).
4. **Domain.** Add `scillaricksperfumery.com` to the new Vercel project. `pos.` stays on the POS.
5. **Paystack.** Settings → API Keys & Webhooks → webhook URL
   `https://scillaricksperfumery.com/api/paystack/webhook`. Test with `sk_test_…` first, then switch
   to the live key.
6. Open `/manage` and add your delivery areas and fees.
7. On the till, under Settings, check the Mobile Money number and name: pay-on-delivery
   customers see them.

## Run it on your computer

    cd store
    npm install
    copy .env.example .env.local     (then fill it in)
    npm run dev                      (http://localhost:3001)

## Turning the shop on and off

The switch is at the top of `/manage`. It starts **off**: customers see "Opening soon" and cannot
order, while signed-in staff can browse the shop and try an order. Orders already placed still
work when it is off.

## Promo

`/manage` → **Promo**: a message and an optional banner picture for the top of the shop, and a
percentage off everything bought online, with optional first and last days. The till's own prices
do not change; the discount is recorded on the sale, so the till's reports and receipts show it.

## How stock and money work

- **Pay on delivery** (delivered orders only): the stock stays off until you press "I received …"
  on `/manage` (the sale then appears on the till) or cancel the order. Such orders never expire,
  so call the customer before sending, and cancel the ones that are not real. Without a Paystack
  key, this is the only way to order.
- Starting a payment takes the bottles off the shared stock. Unpaid after 20 minutes, they go back.
- A paid order appears on the till under Sales as a Mobile Money sale (channel `web`). The sale
  holds the products only; the delivery fee is kept on the online order.
- Cancelling on `/manage` returns the stock. **It does not send money back**: refund in Paystack.
