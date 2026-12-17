# Scillarick's Online Store: Plan

> **Superseded.** The shop was built as a separate app in [store/](store/README.md), with Paystack
> Mobile Money and no changes to the till. Where this plan differs, the README is right.

Draft for review, 16 December 2026. Planning only: no code or database has been changed.

This is about Scillarick's own shop. It is separate from `PROJECT_PLAN.md` (Berndora).

## 1. The idea in one paragraph

The website does not get its own stock. It reads and writes the **same database** as the till, so there is nothing to "sync". Add a perfume once and it can appear on both. Sell the last bottle at the counter and the website shows it sold out. An online order holds its bottle so the till cannot sell it to someone else.

```
   Till (tablet/phone)                    Website (customer's phone)
          │                                          │
          └──────────────► Same database ◄───────────┘
                    products · stock · customers
                    sales · online orders
```

## 2. What the POS already gives us

| Already there | Where | Used by the store for |
|---|---|---|
| Products with sizes, prices, brand, category, gender, description | `001_schema.sql` | The catalogue |
| Photos in a public-read bucket, two sizes | `004_product_images.sql`, `lib/images.ts` | Product pictures |
| `publish_online` and `slug` on products | `001_schema.sql` | Choosing what is online, page addresses |
| `channel = 'web'` allowed on sales | `001_schema.sql` | Telling online sales from counter sales |
| Stock ledger with row locks | `stock_move`, `create_sale` | No double selling |
| Customers keyed by phone | `customers` | One customer record for both |
| Shop MoMo number and one-use transaction IDs | `006_manual_momo.sql` | Online payment without a payment company |

What is missing: public pages, a cart, orders, holding stock for an order, delivery, an order screen for staff, and a tickbox to publish a product (the server accepts it, but the Products screen has no control for it). New products also get no web address (`slug`) today.

## 3. What the customer sees

1. **Home**: new arrivals, categories, Women / Men / Unisex, search.
2. **Product page**: photo, price per size, "In stock / Only 2 left / Sold out".
3. **Cart**: kept on the phone, no account needed.
4. **Checkout**, one page: name, phone, pick up or deliver, area and landmark, payment.
5. **Order page**: a private link showing Received → Confirmed → Ready / On the way → Done.
6. **WhatsApp button** on every page for questions.

No customer passwords in version 1. Phone number plus the private order link is enough.

## 4. What the shop sees

A new **Orders** tab in the POS, with a badge for new orders.

| Button | What happens |
|---|---|
| Payment seen | Staff check the MoMo message and confirm the transaction ID |
| Ready / Sent out | Status changes; a WhatsApp message to the customer opens, already written |
| Completed | The order becomes a normal sale: receipt number, stock taken off, shows in Sales and Reports as "Online" |
| Cancel | The held bottles go back on sale at once |

On the Products screen: a **Show online** tickbox, plus a filter for published products with no photo or description.

## 5. Keeping stock right

One new number: **available = on the shelf − held for online orders**.

- **Placing an order** holds the bottles. It does not take them off the shelf.
- **Unpaid orders** release their hold after a time limit (suggested: 2 hours).
- **Paid or confirmed orders** stay held until completed or cancelled.
- **Completing** takes the stock off through the existing ledger, exactly once.
- **The till** checks *available*, not just the shelf count. This is the one important change to existing sales logic (`create_sale`). Staff see "1 held for online order".
- **The website** reads live availability on the product page and checks it again when the order is placed.
- **The till screen** today reloads products only when opened and after a sale. It will also reload when it comes back into view and every minute or so.
- **Stock counts**: bottles set aside for orders must still be counted.
- **Damage or a count correction** that leaves too few bottles for held orders flags those orders for a phone call.

The website never oversells, even if "allow negative stock" is switched on for the till.

## 6. Payment and delivery

| Option | Version 1 | Note |
|---|---|---|
| MoMo to the shop number, customer types the transaction ID | Yes | Same method as the till. Staff must check the money arrived before confirming |
| Pay on pickup | Yes | Cash or MoMo at the counter |
| Cash on delivery | Your call | Risk of refused orders and rider cash to track |
| Automatic card/MoMo checkout (Paystack) | Later | Confirms payment by itself, but charges a fee. It was removed from the POS, so bringing it back is a decision |

**Delivery:** a short list of areas with a fee each, set in Settings, plus free pickup. The fee is recorded separately from perfume sales so profit figures stay honest.

**Money already received for a cancelled order** is sent back by hand from the shop MoMo phone. The order keeps a "refund due" flag until someone marks it sent.

## 7. How it is built

**One project, two addresses.** For example `shop.<domain>` for customers and `pos.<domain>` for staff. One codebase and one deployment, but the staff login cookie never reaches the shop address.

**Database (one new file, `008_online_store.sql`)**

| Addition | Holds |
|---|---|
| `web_orders` | Customer, pickup or delivery, address, fee, total, status, payment state, private link token, hold expiry, the sale it became |
| `web_order_lines` | Size, quantity, price at the time of ordering |
| `delivery_zones` | Area name, fee, on/off |
| `rate_limits` | Stops bots flooding orders |
| `sales.delivery_fee` | Keeps fees apart from product sales |
| Functions | `place_web_order`, `confirm_web_payment`, `complete_web_order`, `cancel_web_order`, `available_stock` |

`complete_web_order` uses the prices the customer agreed to, not today's prices.

**Also to update:** `create_sale` (respect holds), reports (online vs counter, delivery fees), receipts (delivery line), permissions (new `orders` permission), `wipe_data.sql` (include orders).

**Safety rules**
- The browser still never talks to the database. Public pages go through a few narrow server routes.
- The website sends only sizes and quantities. Prices come from the database.
- Cost, profit, exact stock numbers, staff and customer debts are never sent to the public.
- Entering a phone number never reveals whether that person is already a customer, and never renames an existing one.
- Order links are long random codes. Order placing is rate limited and has a limit on unpaid orders per phone, so nobody can hold all the stock.
- The login wall (`middleware.ts`) is changed carefully and tested: every POS page and API must stay closed on both addresses.

**Store design:** the Scillarick's gold, black and ivory look, phone first, fast on weak networks, findable on Google. The till stays hidden from search engines.

## 8. Build order

| Phase | Delivers | Done when |
|---|---|---|
| 0. Preparation | Decisions below, a test database, photos, descriptions, a correct stock count, "allow negative stock" off | Products are ready to publish |
| 1. Catalogue | Public shop with live stock, "Order on WhatsApp", Show-online tickbox | Customers can browse; nothing in the till changes |
| 2. Orders and holds | Cart, checkout, Orders tab, holds, pickup, MoMo and pay on pickup | Till and website both trying for the last bottle: only one gets it |
| 3. Delivery and reports | Delivery zones, fees, refund flag, online figures in Reports | Day's totals match cash, MoMo and stock |
| 4. Later, if wanted | Paystack, SMS updates, discount codes, customer accounts, reviews | Decided from real use |

Phase 1 is useful on its own and carries little risk. Phase 2 changes selling logic, so it is tried on the test database first and released outside busy hours.

**Tests that must pass before going live:** last-bottle race; expired hold releases; cancel releases; completing twice takes stock once; a reused MoMo ID is refused; a stranger cannot open any POS page or API.

## 9. Running costs and checks

- **Domain name**: yearly fee.
- **Hosting**: Vercel's free plan is for non-commercial use, so a shop needs a paid plan.
- **Database**: Supabase's free plan has no automatic backups and can pause when idle. A paid plan is advisable once customers order online.
- **Policies**: delivery, returns and privacy pages. Get local advice on data protection duties.

Prices and plan terms should be checked at sign-up time.

## 10. Decisions needed from you and the shop owner

| # | Question | Suggested |
|---|---|---|
| 1 | Payment at launch | MoMo with transaction ID, and pay on pickup |
| 2 | Cash on delivery | Not at launch |
| 3 | Delivery areas, fees, who delivers | Owner to list them |
| 4 | How long an unpaid order holds stock | 2 hours |
| 5 | Web address | `shop.` and `pos.` on one domain |
| 6 | Same prices online and in shop | Yes |
| 7 | Show exact stock to customers | No, only "Only 2 left" when low |

Not checked: the live database and hosting, so the plan is based on the code and migration files.
