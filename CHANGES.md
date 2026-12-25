# Changes made

Black Ice Project is the code for the Ice Paw’s Hub shop. This is a record of
the work done on it in this chat.

## 1. Search bars stay on their own page

- `src/app/components/SearchBar.tsx` takes three optional props: `value`,
  `onChange` and `onSearch`. With `onSearch` the bar keeps the user on the page.
  Without it the bar still goes to `/shop?search=`.
- `src/app/pages/Admin.tsx` filters its catalogue table by product name, brand and
  shelf label. It shows a count line, such as "8 of 256 products match", and an
  empty row when nothing matches.
- `src/app/pages/Pos.tsx` uses one `query` state for both header bars. The extra
  input under the tabs is now a count line with a Clear button. A submit from
  Online orders switches to the Catalogue tab.
- `src/app/pages/Home.tsx` shows the search bar beside the bag icon.
- `src/app/pages/Admin.tsx`: `min-w-0` on the two grid sections stops the page
  from overflowing on phones.
- `src/app/pages/Shop.tsx`: phones and tablets get a full-width search box under
  the page title. The filter sidebar, which holds the other search box, starts at
  the large screen size.
- The published preview site still ran the 5 December build, with dollar prices
  and no search bars. The local site showed the new search bars and Naira prices;
  the live site needed a new deploy.
- `src/worker/index.ts`: the catch-all route copies the static file response with
  fresh headers before it returns. The security headers cannot change the asset
  binding's own headers, and that made every page and file return a 500 error on
  the live site. The site now serves the pages and files again.

## 2. Staff passcodes

- `.env` lines 7 and 8 hold `ADMIN_PASSCODE` and `CASHIER_PASSCODE`. The values
  are redacted here and live only in `.env`, which is not committed.
- Keys are case-sensitive. Sign-in checks the admin key first, then the till key,
  so the two keys stay different.
- The dev server must restart after a change to `.env`.

## 3. Catalogue

- `src/data/products.ts` holds 256 products from 50 sellers: 9 independent shops
  and 41 brand stores.
- Every bag, tin, pouch and pack size is its own product. Cat litter and sand sit
  in Toiletries, each size on its own line.

## 4. Haisenpet brand and products

- The brand was already in `src/data/products.ts` as `haisenpet`, with 14 cat food,
  treat and litter lines. Its blurb now also names the dog pads.
- 20 new Haisenpet products: adult cat 450 g, 10 kg; kitten 450 g, 7 kg; creamy
  treats in tuna and salmon; tofu litter bubble gum 6 L; bentonite 5 L in coffee,
  rose, apple and baby powder; bentonite 10 L in lavender, lemon, coffee, apple and
  baby powder; dog training pads in medium (50 pack) and large (40 pack).
- Haisenpet makes no dog food. The only dog items in its Nigerian range are the
  training pads.
- Prices follow the Nigerian shops: bentonite 10 L at N21,000, 3 kg cat food at
  N32,000, pads from N20,000.
- `public/images/training-pads.jpg` is a new picture for the pads.
- The catalogue now holds 310 products from 55 sellers.

## 5. Five more brands

- `best-in`: 5 products. Meaty chunks in jelly in 400 g tins (chicken, beef,
  lamb), a crate of 12 chicken and a mixed crate of 24.
- `petcool`: 13 products. Dog: Daily Fresh 3 kg and 20 kg, Adult 20 kg, Junior
  3 kg and 20 kg, Mini Adult 3 kg, Essential 20 kg, Pro Energy 20 kg, chicken and
  beef tins. Cat: 3 kg dry food, tuna and duck tins.
- `komplett-menu`: 5 products. Wet dog food in 400 g tins (chicken, beef, lamb,
  turkey) and a mixed crate of 24.
- `easa`: 8 products. Cat and kitten dry food in 3 kg and 10 kg, freeze-dried
  stuffed 1.5 kg, mousse pate in chicken and tuna 85 g, a box of 12 mousse, meat
  broth and creamy tuna treats.
- `jerky-yummy`: 3 products. Soft dog treats in 100 g pouches: chicken, beef and
  chicken burger.
- Prices come from Nigerian shops: Pet Cool 20 kg at N72,000 to N90,000, cat 3 kg
  at N22,000, EASA 3 kg at N23,850, Best In tins at N2,200.
- Komplett Menu is the one brand with no Nigerian listing I could find. Its sizes
  and prices follow the other 400 g tins on the site. Check them before you sell.
- The catalogue now holds 310 products from 55 sellers: 9 shops and 46 brands.

## 6. README

- `README.md` now says nine independent shops and forty-one brand stores.
- The "Make it yours" section now says 50 sellers (nine shops and 41 brand stores)
  and 310 products.

## 7. Nigeria, Naira and search bar are the site default

- `src/data/shipping.ts` now holds one `storeLocation` value: 14 Allen Avenue,
  Ikeja, Lagos, Nigeria. Change it there to move the shop; the footer, services
  page, about page and checkout read it.
- `src/app/pages/Services.tsx`: the old "Alder Lane" text is gone. The page uses
  the address from `careDetails`, which now shows Lagos, Nigeria.
- The footer shows the shop address: 14 Allen Avenue, Ikeja, Lagos, Nigeria.
- `src/app/pages/Checkout.tsx`: the state defaults to Lagos and the order page
  shows the country from `storeLocation`.
- Search bars are on the home page, the nav (beside the bag), the shop page on
  all screen sizes, the admin desk and the till. Prices format in Naira through
  `money()` in `src/app/lib/cart.tsx`.
- `src/app/pages/Shop.tsx`: the shop search now matches brand and shop names
  as well as the product text, and every word typed must match. Before, a
  search for "whiskas" found nothing because the brand name is not in the
  product title.

## 8. Orders start at zero and one branch

- `src/app/lib/records.ts`: orders and till sales saved by older builds are
  removed once from each browser, so the admin desk and the till start at zero.
  New orders and till sales still save.
- `src/app/pages/About.tsx`: "Parcels packed" and "Repeat customers" show 0.
  "Shops" now reads the number of shops in the catalogue.
- `src/data/shipping.ts`: one pickup branch, Ice Paw’s Hub Ikeja, 14 Allen
  Avenue, Ikeja, Lagos. Add more branches in `pickupPoints` when they open.
- `tests/api.test.ts`: the pickup test now uses the Ikeja branch.

## 9. Canned food in three groups

- `src/data/products.ts`: the Food filter now lists Chunks, Pates and All life
  stages instead of one "Can feeds" group. Dry food and Treats stay.
- Canned food is sorted by its text: all life stages first (for example "all
  breeds and ages" or "cats of every age"), then pate or mousse, then chunks.
- Live counts: Chunks 36, Pates 10, All life stages 4. Dry food is 148 and
  Treats is 12.

## 10. Products and stock from the admin desk and the till

- New file `src/app/lib/catalogue.ts` keeps staff changes in this browser's
  storage: added products, hidden products and stock counts. Every page reads
  this list, so a new product shows on the shop shelf, in search, on the home
  page frames and on the till shelf.
- New file `src/app/components/ProductAdmin.tsx` is the add-product form and the
  stock list. Admin and cashier can add a product with a name, Naira price,
  starting stock, category (species), shelf (department), shop or brand, short
  line, description and optional image link. Both roles can add stock to any
  product with the Add stock button.
- Only an admin sees the Remove button. `removeProduct` also refuses any other
  role. Removing a shelf product hides it from the shop and drops it from bags.
- `src/app/pages/Admin.tsx` shows this desk under the stats. `src/app/pages/Pos.tsx`
  has a new "Products & stock" tab for the cashier and admin.
- `src/worker/index.ts` and `src/app/pages/Checkout.tsx`: an order for a product
  added in the browser is priced from the name and price the page sends, while
  catalogue products still use the catalogue price.
- `src/app/lib/cart.tsx` reads products from the catalogue and drops lines when
  a product is removed.

## 11. Stock count and out of stock on the shop shelf

- `src/app/components/ProductCard.tsx` reads the stock count from the catalogue
  store (the same count the admin desk and the till show). Each card shows
  "N in stock", or "Out of stock" in the accent colour when the count is 0.
  A zero count also puts an "Out of stock" badge on the photo and replaces the
  Add to bag button with an "Out of stock" label. The card still opens the
  product page.
- `src/app/pages/Product.tsx` shows the stock count under the price, and a zero
  count disables the Add to bag button and shows "Out of stock".
- `src/app/lib/cart.tsx` only keeps and adds lines for products with stock above
  zero, so a product that runs out cannot be bagged or checked out.
- Base products start at 0 in the stock list, so they show as out of stock until
  stock is added on the admin desk or the till.

## 12. One shared catalogue on the server

- Added D1 storage (`DB`) to the preview and production sites, with tables for
  added products, removed products and stock. The Worker creates the tables on
  first use in `src/worker/catalogue.ts`.
- New Worker routes: `GET /api/catalogue` (public), `POST /api/catalogue/products`
  and `POST /api/catalogue/stock` (admin or cashier session), and
  `POST /api/catalogue/remove` (admin session only). The server checks the
  product fields and sets the slug.
- `src/worker/index.ts` prices orders for added products from D1, not from the
  price the page sends, and refuses a product that was removed from the shelf.
- `src/app/lib/catalogue.ts` now loads the catalogue from `/api/catalogue` and
  saves changes through the API. No catalogue data stays in browser storage. The
  shelf refreshes when a tab comes back into view.
- `src/app/components/ProductAdmin.tsx` waits for the server on add, stock and
  remove, and says the shelf is shared by every visitor.
- `src/app/pages/Shop.tsx` shows a loading line until the catalogue arrives, and
  a Try again button if it cannot load.
- `src/app/lib/cart.tsx` waits for the catalogue before dropping saved bag lines.
- Local dev keeps the same catalogue in memory in `vite.config.ts`, shared by all
  browsers on the dev server. Restarting the dev server clears it.

## 13. Orders section on the till

- `src/app/pages/Pos.tsx`: the "Online orders" tab is now "Orders" and holds
  two views. "Walk-in orders" lists the sales completed at the counter
  (reference, total, payment, cashier, time and lines). "Online orders" lists
  the storefront orders as before. Each view has its own count and empty note.

## 14. Cashier picks the order method

- `src/app/lib/records.ts`: a till sale now saves `orderMethod` as
  `'walk-in' | 'online'`. Sales without it count as walk-in.
- `src/app/pages/Pos.tsx`: the "This sale" panel has an Order method selector
  with "Walk-in customer" and "Online order". The receipt shows the chosen
  method. In Orders, walk-in sales list under Walk-in orders; sales marked
  online list under Online orders next to storefront orders, newest first.

## 15. Order method on the invoice

- `src/app/pages/Checkout.tsx`: the invoice on the order confirmation page now
  lists "Order method: Online order". The till receipt already lists the method
  chosen by the cashier (Walk-in customer or Online order).

## 16. Editor error check

- Ran the TypeScript checker on the whole project: no errors in the app, the
  Worker or the dev config.
- Added `@types/bun` and `@types/node` as dev dependencies so the test file and
  `scripts/fetch-images.ts` also type-check in VS Code without missing type
  errors for `bun:test`, `node:fs/promises` and `process`.
- `tests/api.test.ts`: added a small `readJson` helper, because Hono types
  `response.json()` as `unknown`. The tests read the order fields through it.
- `tsconfig.json`: now includes `tests` and the `bun` types, so `typecheck`
  checks the tests too.

## 17. Social media links

- New file `src/data/social.ts` lists the shop's social accounts: Instagram,
  WhatsApp, Facebook, X and TikTok. Each has an empty `url` and `handle` for
  now. Put the full account URL and handle there when the accounts are ready;
  a link with an empty URL stays hidden.
- New file `src/app/components/SocialLinks.tsx`: `SocialLinks` shows the active
  accounts as buttons with icons that open in a new tab. `SocialOrderNote`
  shows a "Prefer to order on social media?" box when an account has an
  `orderNote` (Instagram and WhatsApp do).
- `src/app/components/Footer.tsx` shows the social links in the footer.
- `src/app/pages/About.tsx` and `src/app/pages/Checkout.tsx` show the
  "Prefer to order on social media?" box when an order account is set.

## 18. Canned food: piece, half pack or full pack of 12

- `src/data/products.ts`: new helpers for canned food (wet food in tins, pouches
  and trays): `isCannedFood`, `piecesPerPack`, `piecePrice`, `pieceNoun`,
  `maxQuantity` and `lineTotal`. A customer picks any number from 1 to 12 pieces.
  For a pack product, the piece price is the pack price divided by the pieces in
  the pack, rounded to whole Naira. Single tins keep their listed price.
- `src/app/pages/Product.tsx`: canned food pages show the price per can (pouch
  or tray), the pack size, and three choices: 1 piece, a half pack (6) and a
  full pack (12). Each choice shows its total. The Add button shows the number
  of pieces and the total.
- `src/app/components/ProductCard.tsx`, `CartDrawer.tsx`, `Checkout.tsx` and
  `Pos.tsx`: canned food shows the piece price and the line total. The bag, the
  bill, the invoice, the till and the receipt count pieces, and the bag and
  till stop at 12 pieces.
- `src/app/lib/cart.tsx`: canned food lines are capped at 12 pieces, including
  lines saved in the bag before this change.
- `src/worker/index.ts`: order pricing uses the piece price for canned food
  from the server catalogue, and rejects a canned line of more than 12 pieces.

## 19. Leashes, harnesses and collars in sizes

- `src/data/products.ts`: 21 new accessories from TrailPaws and Trixie, each size
  as its own product so every size has its own price and stock:
  - Leashes (8): everyday nylon leash in small, medium and large; padded handle
    leash in small, medium and large; retractable tape leash in small and large.
  - Harnesses (7): step-in harness in small, medium and large; padded comfort
    harness in small, medium and large; cat harness and lead set.
  - Collars (6): nylon flat collar in small, medium and large; padded collar in
    medium; reflective collar in large; cat collar with bell.
- Sizes cover small, medium and large with neck or chest measurements in cm on
  each product page. Some lines also offer colour options.

## 20. Online payment in Naira with Paystack

- New file `src/worker/payments.ts`: payment records stored in D1 (`payments`
  table, created on first use), an in-memory store for local dev and tests, and
  the Paystack calls. The Worker starts a Paystack checkout in Naira (amount in
  kobo), checks a payment with Paystack, and checks the signature on Paystack
  webhooks.
- `src/worker/index.ts`: new routes:
  - `GET /api/payments/config` tells the checkout whether online payment is on.
  - `POST /api/orders` with `payment: 'card'` starts a Paystack checkout and
    returns `authorizationUrl` with the order details. It needs the
    `PAYSTACK_SECRET_KEY` Worker secret and the D1 payment store; without them
    it answers 503 and the checkout offers bank transfer only. An order with no
    payment method now defaults to bank transfer.
  - `POST /api/payments/start` starts a new Paystack attempt for an unpaid order.
  - `GET /api/payments/verify?reference=...` asks Paystack about the payment and
    marks the order paid only when the status is success, the amount matches and
    the currency is NGN.
  - `POST /api/payments/webhook` receives Paystack events, checks the signature
    (HMAC-SHA512 with the secret key) and marks a matching payment paid.
- `src/data/shipping.ts`: the card option is now "Pay online" (card, bank or
  USSD on Paystack's page). Bank transfer stays.
- `src/app/pages/Checkout.tsx`: the demo card form is gone. "Pay online" is
disabled when online payment is off, and the order button reads "Pay ₦X online".
  Paying online sends the customer to Paystack's secure page. The order page
  checks the payment when the customer returns and shows "Payment received", or
  a "Pay now" button to try again if the payment is not complete. Bank transfer
  keeps its instruction text.
- `src/app/pages/Pos.tsx` and `src/app/pages/Admin.tsx`: online orders show
  "Paystack (online)" as the payment.
- `vite.config.ts`: local dev gets an in-memory payment store and the
  `PAYSTACK_SECRET_KEY` from `.env`.
- `tests/api.test.ts`: updated the payment test and added a test for the
  Paystack start, verify and signed webhook flow with a mocked Paystack.
- To take real money, put the Paystack secret key on the site as the secret
  `PAYSTACK_SECRET_KEY`, and set the webhook URL in the Paystack dashboard to
  `/api/payments/webhook` on the site address.

## 21. Open an order invoice on any device

- `src/worker/index.ts`: `GET /api/orders/:reference` now needs the email used for
  the order. A wrong or missing email gives a 404, so order details are not
  shown to anyone who only has the reference.
- `src/app/pages/Checkout.tsx`: the order page shows a form when no order is in
  this browser. Enter the reference and the email to open the invoice on any
  device.
- `tests/api.test.ts`: the read-back test now sends the email and checks that a
  wrong email is rejected.

## 22. Stock lowers on every sale and the bag stops at what is left

- `src/worker/catalogue.ts`: new `consumeStock` method on the catalogue store
  (D1 and in-memory). It lowers the count and refuses to go below zero.
- `src/worker/index.ts`: placing an online order lowers the stock for each line.
  If a line no longer has enough stock, the order is refused with a 409. New
  route `POST /api/catalogue/stock/consume` lets the till lower stock after a
  sale (staff session required).
- `src/app/lib/catalogue.ts`: `consumeStock` helper and it is exposed by
  `useCatalogue`.
- `src/app/lib/cart.tsx`: the bag now caps each line to the stock left, and
  drops a line that runs out. Adding more than is left is clamped.
- `src/app/pages/Pos.tsx`: completing a till sale lowers the shared stock count
  for each line sold.

## 23. Daily sales summary and refund button on the till

- `src/app/lib/records.ts`: a till sale can be marked refunded, and refunded
  sales no longer count in takings. New `refundSale` helper.
- `src/app/pages/Pos.tsx`: the Orders tab shows today's sales count, total and
  cash, card and transfer totals. Each sale card has a Refund button (shown when
  not already refunded) that restores the stock for each line sold.

## 24. Restore till stock when a sale line is refused

- `src/app/pages/Pos.tsx`: the till now takes stock line by line. If a line
  does not have enough stock, the stock already taken for earlier lines is put
  back before the sale is refused. No sale is recorded and nothing is charged.

## 25. Tests for till refunds, stock rollback and online order rollback

- `src/app/lib/till.ts`: new module with the till stock rules. `takeTillStock`
  takes stock line by line and puts back earlier lines if one is refused.
  `completeTillSale` records the sale only after stock is taken. `refundTillSale`
  restores stock before marking the sale refunded. (Section 26 replaces the
  line-by-line take with one batch call.)
- `src/app/pages/Pos.tsx`: completing a sale and refunding a sale now call these
  helpers instead of keeping the rule in the page.
- `tests/till.test.ts`: tests for a complete sale, a failed sale putting stock
  back, a failed restore being reported, a refund putting stock back once, and a
  refund that fails to restore stock leaving the sale unchanged.
- `tests/api.test.ts`: one new test that an online order puts stock back when
  Paystack cannot start, when the payment record cannot be saved, and when a
  card or transfer order cannot be saved.

## 26. One atomic stock call for till sales and online orders

- `src/worker/catalogue.ts`: replaced `consumeStock` with two batch methods,
  `takeStock(lines)` and `restoreStock(lines)`, on both the D1 store and the
  in-memory store. Each takes or restores every line in one call and merges
  repeated slugs. If any line does not have enough stock, the D1 take changes
  nothing. D1 take uses one `UPDATE` with materialized CTEs. Restore uses one
  `UPDATE` that adds to rows already in stock, so a product removed from the
  shelf does not get a new stock row. `addStock` stays for the admin desk.
- `src/worker/index.ts`: an online order takes stock for all lines in one
  `takeStock` call. If a later step fails, one `restoreStock` call puts all lines
  back. The old `POST /api/catalogue/stock/consume` route is gone.
- New worker route `POST /api/catalogue/stock/batch` with
  `{ action: 'take' | 'restore', lines: [{ slug, quantity }] }` takes or
  restores all lines at once. It needs a staff session. A take checks that each
  product is on the shelf; a restore skips that check, so a refund still works
  after an admin removes the product.
- `src/app/lib/catalogue.ts`: new `takeStock` and `restoreStock` helpers, plus
  `changeStock`, exposed by `useCatalogue`. `consumeStock` is removed.
- `src/app/lib/till.ts`: a till sale takes all lines in one call and records the
  sale only after that succeeds. A refund restores all lines in one call, then
  marks the sale refunded. The line-by-line rollback and `takeTillStock` are
  removed.
- `src/app/pages/Pos.tsx`: completing and refunding a sale use the new batch
  calls.
- `vite.config.ts`: the in-memory catalogue store has the same atomic batch
  methods, with repeated slugs merged.
- `tests/till.test.ts`: rewritten for the atomic rules: a full sale in one call,
  a failed sale changing nothing, a refund restoring stock in one call, and a
  failed restore leaving the sale as it was.
- `tests/api.test.ts`: the online order rollback test now covers two lines and
  checks one take and one restore call. Added a test that a short line on an
  online order changes no stock, and a test for the batch endpoint (staff sign-in
  required, take, restore, refusal, and a restore after the product is removed).

## 27. VS Code project fixes

- `tsconfig.json` now includes `scripts`, so `scripts/fetch-images.ts` uses the
  project settings in VS Code and the type check.
- `README.md` now matches the live app: 341 products from 55 sellers (nine shops
  and 46 brand stores), server-side checkout with Paystack or bank transfer, D1
  order storage, and walk-in till sales in browser storage.
- `src/app/lib/records.ts`: updated the top comment to match the current split
  between server orders and browser till sales.
- Updated the known gaps below to match the current state.

## 28. Ice Paw's Hub chat helper (first version)

- New `src/worker/chat.ts`: builds shop facts and matching products from the live
  catalogue and stock, calls Anthropic Claude (`claude-haiku-5-5` by default) at
  `/v1/messages`, and limits each visitor to 20 messages per 10 minutes.
- `src/worker/index.ts`: new `GET /api/chat/config` and `POST /api/chat`. The
  chat turns off when `ANTHROPIC_API_KEY` is missing.
- `vite.config.ts`: local dev reads `ANTHROPIC_API_KEY` and optional
  `ANTHROPIC_MODEL` from `.env`.
- New `src/app/components/ChatBot.tsx`: floating chat panel on the shop pages
  only. The button stays hidden when `/api/chat/config` says chat is off.
- `.env`: added an empty `ANTHROPIC_API_KEY` entry. Add the key there for local
  use, and in Sites → Secrets for production.
- New `tests/chat.test.ts`: config, input checks, mocked Claude call, provider
  errors, and the rate limit.

## 29. Paw Bot rename and order lookup, plus low stock alerts

- Renamed the shop chat helper from Buzz to Paw Bot across the Worker, the chat
  panel, the system prompt and the README. The Worker file is now
  `src/worker/paw-bot.ts`; the old `src/worker/buzz-ai.ts` is gone.
- Paw Bot gained a second tool, `lookup_order`, which looks up an order's status
  from its reference and the email used for the order. The Worker route reads
  the order from D1 and passes a lookup function into Paw Bot. The system prompt
  now allows order status lookups through this tool.
- `src/app/pages/Admin.tsx` shows a "Low stock alerts" panel listing up to ten
  products with five or fewer in stock, sorted by count, when any exist.
- `runShopTool` is now async because `lookup_order` awaits the lookup.
- Removed the empty leftover `src/worker/agent.ts`.

## 30. Email and WhatsApp notifications for new orders and enquiries

- New file `src/worker/notifications.ts`: `sendEmail` (Resend, `RESEND_API_KEY`) and
  `sendWhatsApp` (Sent, `SENT_API_KEY` or `SENT_DM_API_KEY`), plus
  `notifyOrderPlaced` and `notifyEnquiryReceived`. Each send is best-effort: it
  runs only when its key is set, and a failed send never fails the request.
- `src/worker/index.ts`: placing an order sends a confirmation email to the
  customer and an alert email plus optional WhatsApp alert to staff. Saving a
  boarding or grooming enquiry does the same.
- `.env`: added commented entries for `RESEND_API_KEY`,
  `NOTIFICATIONS_FROM_EMAIL`, `STAFF_ALERT_EMAIL`, `SENT_API_KEY` and
  `STAFF_ALERT_PHONE`. Staff alert recipients can be a comma-separated list via
  `STAFF_ALERT_EMAILS` / `STAFF_ALERT_PHONES`.
- `STAFF_ALERT_EMAIL` defaults to nothing; set it (or the plural form) to
  receive staff alerts. The default email sender is Resend sandbox address
  until `NOTIFICATIONS_FROM_EMAIL` is set.

## 31. Abandoned bag recovery

- New file `src/worker/abandoned.ts`: D1 and in-memory stores for abandoned bags with a secret token, item list, created/notified timestamps.
- `src/worker/index.ts`: `POST /api/bags/abandoned` saves a bag and returns a restore link; `GET /api/bags/abandoned/:token` reads it back; `DELETE` clears it. A scheduled cron (hourly) nudges unnotified bags older than one hour by email and WhatsApp with their contents and a link to finish checkout.
- `src/app/lib/cart.tsx`: added a `restore` method on the cart.
- `src/app/App.tsx`: `BagRestore` reads a `?bag=` token from the URL, restores the cart and clears the saved bag.
- `src/app/pages/Checkout.tsx`: saves the bag on the server while the customer types a valid email, so a nudge can reach them later.
- `wrangler.jsonc`: added an hourly cron trigger.
- `vite.config.ts`: local dev gets an in-memory abandoned-bag store and notification secrets.

## Checks

Run after the last change: `typecheck`, then `test tests`, then `build`. All three
passed. Tests: 33 pass, 0 fail.

## Known gaps

- Orders, walk-in till sales, added products, stock and removed products are saved
  on the server in D1, so the admin desk and the till agree across devices.
- Online payment needs the Paystack secret key on the site before it can charge
  money; until then the checkout offers bank transfer only.
- The boarding and grooming form now sends a confirmation email to the customer and an alert to staff when RESEND_API_KEY is set. WhatsApp/SMS alerts go through Sent when SENT_API_KEY is set.
- Social media account URLs and handles are still empty in `src/data/social.ts`.
- VS Code has no command to save a file. Press `Ctrl+K S` to save all files.
