# Scillarick's Perfumery · POS

Point of sale for Scillarick's Perfumery. A Next.js (App Router) + Supabase app, installable as a PWA on a tablet.
Built on the same ideas as the UG's Kitchen POS: PIN login, a stock **ledger**, low-stock alerts,
idempotent sales, Paystack Mobile Money, 80 mm receipts.

**Till:** search or tap a size → **Cash** or **MoMo** → receipt (print / WhatsApp).
**Back office:** stock & receiving, products & sizes, sales history with voids, reports, cash drawer, staff, settings.

## 1. Set up Supabase (once)

1. Create a Supabase project (use its own project, separate from UG's Kitchen).
2. In **SQL Editor**, run these files **in order**:
   1. `supabase/migrations/001_schema.sql` — tables
   2. `supabase/migrations/002_functions.sql` — sales, stock, PIN and report logic
   3. `supabase/migrations/003_security.sql` — locks every table to the server only
   4. `supabase/migrations/004_product_images.sql` — photo column and the `product-images` storage bucket
   5. `supabase/migrations/005_debtors.sql` — pay-later sales, debtors and repayments
   6. *(optional)* `supabase/seed.sql` — starter categories and three sample perfumes
3. Copy `.env.example` to `.env.local` and fill it in (Project settings → API for the URL and the **service_role** key).

```powershell
npm install
npm run create-owner     # creates the owner login (PIN typed hidden, stored only as a bcrypt hash)
npm run dev              # http://localhost:3000
```

Sign in, then **Products → Add product** (opening stock is entered there), or **Stock → Receive stock** for deliveries.

### Clean start / starter products

- `supabase/seed_products.sql` adds the starter perfumes (5 in stock each, a few sold out). Prices in it are placeholders: edit them in the app.
- `supabase/maintenance/wipe_data.sql` deletes sales, stock, customers and products but **keeps staff logins, settings, categories and the audit log**. Use it once before going live; never after real sales exist. Empty the `product-images` bucket in the dashboard afterwards.

## 2. Paystack MoMo

- Put the key in `PAYSTACK_SECRET_KEY` (`sk_test_…` first, live key when ready).
- In Paystack → Settings → API Keys & Webhooks, set the webhook URL to
  `https://YOUR-DOMAIN/api/webhooks/paystack`. It is the safety net: if the tablet loses signal or the cashier
  cancels while the customer is still approving, the sale is still recorded when the money lands.
- Paystack needs an email per charge; MoMo customers have none, so the app uses `<phone>@PAYSTACK_EMAIL_DOMAIN`. Set a domain you own.
- A MoMo sale takes **no stock and gets no receipt number** until Paystack confirms. Cancelled or declined attempts are kept as `cancelled` for the record.
- Voiding a MoMo sale returns the stock but **not the money**: refund from the Paystack dashboard (the screen reminds you).

## 3. Deploy and install on the tablet

Deploy to Vercel (set the same four env vars). Open the site on the tablet in Chrome → ⋮ → **Install app** / **Add to Home screen**.
It then opens full-screen like an app. The service worker only keeps the app shell, never sales data, so there is no stale money on screen; the till needs the internet to record sales.

**Receipts:** the slip is 80 mm. On Android set the Bluetooth/USB thermal printer as the printing service and pick 80 mm paper once.
"Print automatically after every sale" is a tick box on the sale-complete screen. **WhatsApp** opens a prefilled receipt to the customer's number (no third-party service involved).

## Roles

| | Cashier | Manager | Owner |
|---|:-:|:-:|:-:|
| Sell, cash drawer, own sales today | ✅ | ✅ | ✅ |
| Void a sale | with a manager/owner PIN | ✅ | ✅ |
| Discounts, all sales, stock, products, reports | | ✅ | ✅ |
| Costs & profit, staff, settings | | | ✅ |

PINs: owner/manager 6–8 digits, cashier 4–8; easy ones (0000, 123456…) are refused.

## Security model

- **The browser never talks to Supabase.** Every table has RLS on with *no* policies, `anon`/`authenticated` have no grants, and functions run for `service_role` only (`003_security.sql`). The service-role key lives only on the server (`server-only` import).
- **Login:** bcrypt PINs, 5 wrong PINs lock a login for 10 minutes, 20 failures from one address blocks it, unknown usernames cost the same time as wrong PINs. Signed `httpOnly`, `SameSite=Strict`, `__Host-` cookie, 12 h.
- **Every request** re-reads the person from the database: disabling a login, changing a role or resetting a PIN takes effect immediately (`session_version`).
- **Money logic lives in SQL**, in one transaction each: prices are read from the database (the client never sends a price), stock rows are locked so two tills can't sell the last bottle, sales are idempotent on `client_ref`, stock movements are idempotent per source.
- **CSRF:** `Origin` must match on every write, on top of `SameSite=Strict`. Inputs validated with zod. Errors never leak SQL.
- **Webhook:** HMAC-SHA512 signature, then re-verified with Paystack and matched to our sale and amount.
- **Audit log** (append-only, enforced by a trigger): logins, lockouts, voids, price changes, stock adjustments, staff changes, payment mismatches.
- **Auto-lock** after idle minutes (Settings). CSP, HSTS, `X-Frame-Options`, no search indexing.

## Stock and low-stock

Stock is a ledger (`stock_movements`) plus a running balance on each size. A sale takes bottles off, a void puts them back,
receiving adds (and updates the weighted-average cost), counts/damage/returns/corrections adjust. Every size has a warning level;
"Running low" and "Sold out" show on the till tiles, the Stock page, the badge on the Stock tab and the Reports page.
The till refuses to sell more than is in stock unless you turn that off in Settings (handy while you are still typing in your opening stock).

## Debtors (pay later)

- On the till, **Pay later (credit)**: customer name and phone, any cash paid now, and the pay-by date. Owner and manager can allow it; a cashier needs their PIN. The bottles leave stock and the receipt shows the balance and a signature line.
- **Debtors** page: who owes, who is late, WhatsApp reminder, part payments by cash or MoMo (shared over the oldest-due debt first), and "Add an old debt" for money owed before the POS.
- Mistakes: a cash payment can be undone (owner/manager). The owner can write a debt off. A credit sale cannot be voided once money has been paid against it. All of these are in the audit log.
- **Settings**: days to pay (default 14) and the most one person can owe (empty = no limit).
- Cash from debt payments counts in the cash drawer. Reports show credit given, collected and still owed; sales and profit include credit sales before they are paid.

## Product photos

Add a photo when creating a product (**Products → Add product**) or later by opening the product. On a tablet the picker offers the camera or the gallery.
Photos show on the till tiles and cart, the Stock page, the stock-receiving search and the Products list; products without one show a monogram.

- The browser shrinks the picture (about 200 KB), then the server re-checks it: only real images are accepted, it is rotated upright, location/EXIF data is removed, and two WebP copies are stored (900 px and 360 px).
- Files live in the **public-read** bucket `product-images` at `<product id>/<random>.webp` (thumbnail: `<random>_t.webp`). Only the server can upload, replace or delete.
- `products.image_path` holds the path; the website can build URLs as `<SUPABASE_URL>/storage/v1/object/public/product-images/<image_path>`.

## For the website later

The catalogue is already `product → size variants` with photos (`image_path`), `slug` and `publish_online`, `customers` is shared, and `sales.channel` can be `web`.
The site should get its own narrow API or SQL views; do not open the POS tables to `anon`.

## Project map

```
supabase/migrations/   schema, functions (all the money/stock rules), security
src/lib/               session, api wrapper, errors, paystack, permissions
src/app/api/           route handlers (one `route(perm, …)` wrapper each)
src/app/(app)/         sell · sales · inventory · products · dashboard · drawer · staff · settings
src/components/        receipt (print + WhatsApp), pay modals, shell, ui kit
public/sw.js           service worker · scripts/make-icons.mjs rebuilds icons from the logo
```
