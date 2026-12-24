# Black Ice Project — Ice Paw's Hub, Portfolio and CV

Black Ice Project holds three things built by ISAAC Gideon Nsikan:

1. **Ice Paw's Hub** — a live Nigerian pet store and marketplace, with a staff
   till, an admin desk and Paw Bot, a shop AI chat helper.
2. **The portfolio page** — a one-page portfolio that presents the Ice Paw's Hub
   case study and the services offered to business owners.
3. **The CV** — a printable CV in HTML, Markdown and PDF, in several lengths.

All prices are in Naira (NGN).

## 1. Ice Paw's Hub

The shop is a pet store and marketplace. Nine independent shops and forty-six brand stores
sell food, toiletries, toys, accessories, health care and habitats through one
storefront: a home page, a shop page filtered by department, species, shop, brand
and price, a marketplace page listing every brand store and independent shop with
its products, product pages, a slide-out bag with free-shipping progress, a
checkout that takes a delivery destination and delivery speed, and an order
confirmation with a reference, tracking number, delivery estimate and a status
timeline. The bag persists in the browser, and a placed order can be reopened from
its reference and email on any device.

### The admin desk and the till

`/staff` takes a passcode, and `/admin` and `/pos` (the staff till) are served only
to a session the Worker has issued:

- The passcodes are Worker secrets, never part of the bundle: `ADMIN_PASSCODE` and
  `CASHIER_PASSCODE`. Locally they sit in `.env`; on a deployed site set the same
  names in Sites → Secrets with different, longer values.
- `SESSION_SECRET` signs the session cookie; rotating it signs everyone out.
- A correct passcode gets an HttpOnly, `SameSite=Lax` cookie that page scripts
  cannot read or forge. Sessions last eight hours, and sign-in stops answering
  after eight failed attempts from one address in ten minutes.
- The admin desk keeps no accounts of its own: there is nothing in the browser
  that can grant access, so an old `ice-paws-hub:staff-accounts` entry does
  nothing. Change a passcode by changing the secret and signing in again.
- Staff add products, add stock and remove products. The catalogue is shared on
  the server, so every visitor sees the change at once.
- The till (POS) records walk-in and online sales, shows daily totals by payment
  method, and refunds sales while restoring stock. Stock is taken and restored in
  one batch call, so a failed sale puts all stock back.
- Every response carries a strict Content-Security-Policy, `X-Frame-Options:
  DENY`, `nosniff` and a same-origin referrer policy (`src/worker/index.ts`).
- Online orders are saved on the server in D1, so the admin desk and the till can
  read them from any device. Walk-in till sales stay in this browser's storage.

### Paw Bot, the shop chat helper

The shop pages show an "Ask Paw Bot" chat button when `ANTHROPIC_API_KEY` is set.
The Worker route `POST /api/chat` runs Paw Bot in `src/worker/paw-bot.ts`. Paw Bot
answers with Anthropic Claude (`claude-haiku-5-5` by default; set
`ANTHROPIC_MODEL` to change it), shop facts and matching products from the live
catalogue and stock. Paw Bot has two tools: `list_products`, which lists the live
 shelf and can filter it with search words, and `lookup_order`, which looks up an
 order's status from its reference and the email used for the order. The tool loop stops after 5 steps.
Questions are limited to 500 characters, replies are plain text, and each
visitor can send 20 messages per 10 minutes. The API key stays on the server.
When it is missing, `GET /api/chat/config` returns `{ "enabled": false }` and
the chat button stays hidden. Add the key to `.env` for local use and to
Sites → Secrets for production.

### Filters and checkout

- `/shop` reads `category` (species), `department`, `seller` (independent shop),
  `brand` (brand store), `price` and `sort` from the query string, so every filter
  combination has its own shareable URL.
- The checkout validates the order and destination on the server and saves the
  order in D1. Customers can pay by bank transfer or by Paystack card, bank or
  USSD; online payment needs the `PAYSTACK_SECRET_KEY` Worker secret and a webhook
  URL of `/api/payments/webhook` in the Paystack dashboard. A customer can reopen
  an invoice on any device with the order reference and email. Local dev uses
  in-memory stores for orders and payments.

### Boarding and grooming enquiries

`/services` (linked from the nav, the footer and a notice on the home page) lists the
boarding and grooming services in `src/data/services.ts` and takes a customer enquiry.
The form posts to `POST /api/enquiries`, which validates the name, email, service, pet
and dates, saves the enquiry in D1 and returns a reference (`ENQ-…`). Staff signed in
at the admin desk read the saved enquiries through `GET /api/enquiries`. No email is
sent yet: sending email needs an email provider secret and a sender address.

## 2. Portfolio page

`portfolio/index.html` is a one-page portfolio for ISAAC Gideon Nsikan, an
AI-assisted web developer and prompt engineer. It presents the Ice Paw's Hub case
study, the skills, the services offered to business owners and contact links.
`portfolio/portfolio-short.html` and `portfolio/portfolio-one-page.html` are
shorter versions, also exported as PDF. The published portfolio site lives in
`portfolio/site` and its source copy is in `portfolio/` (`index.html`, `cv.html`,
`cv.md`, PDFs, and `email-proposal.md`).

## 3. CV

- `portfolio/cv.html` is the printable CV (A4), and `portfolio/cv.md` is the same
  CV in Markdown.
- `portfolio/ISAAC-Gideon-CV.pdf` is the PDF export.
- The CV covers the summary, skills, experience on Ice Paw's Hub, services offered
  and project numbers.

## Tech stack

- **Front end:** React 19, TypeScript, React Router, Vite 8, Tailwind CSS 4,
  Motion, Lucide icons.
- **Back end:** Hono on Cloudflare Workers, Cloudflare D1 (SQL) for orders,
  payments, catalogue and enquiries.
- **Payments:** Paystack (card, bank, USSD) with signed webhooks, plus bank
  transfer.
- **AI chat:** Anthropic Claude with a server-side tool loop.
- **Portfolio and CV:** static HTML, CSS and Markdown, with PDF exports.
- **Tests and checks:** Bun test, TypeScript type check, Vite production build.

## Setup and run

```sh
bun install
bun run dev        # http://localhost:5173
bun run build      # dist/client (assets) + dist/ice_paws_hub/index.js (Worker)
bun run typecheck
bun test tests
```

Bun may not be on PATH on some machines; in this workspace run it as
`"$FREEBUFF_BUN"` (`"$FREEBUFF_BUN" run dev`, `run typecheck`, `run build`,
`test tests`). The dev server binds to `127.0.0.1`.

### Environment secrets

Create a local `.env` file (it is ignored by git) with the secrets you need:

```sh
ADMIN_PASSCODE=choose-a-strong-value
CASHIER_PASSCODE=choose-a-strong-value
SESSION_SECRET=choose-a-long-random-value
PAYSTACK_SECRET_KEY=          # optional: turns on online payment
ANTHROPIC_API_KEY=            # optional: turns on Paw Bot chat
ANTHROPIC_MODEL=              # optional: overrides the default model
```

On a deployed site, set the same names in Sites → Secrets. Never commit `.env`
or any key file.

### Test command

```sh
bun test tests
```

The tests cover the API (orders, payments, staff sessions, catalogue and
enquiries), the till stock rules and the Paw Bot chat agent.

## Make it yours

- `src/data/products.ts` is the marketplace: 55 sellers (nine shops and 46 brand
  stores), five species categories, seven departments and 341 products. Images live in
  `public/images`.
- `src/data/shipping.ts` holds the free-shipping threshold, delivery speeds and
  the countries you deliver to. The checkout and the Worker both read it, so the
  quoted price matches the accepted order.
- `src/app/pages/*` are the screens; `src/app/components/*` the pieces (nav, bag
  drawer, product card, footer, primitives).
- `src/styles.css` holds the tokens: cream canvas, ink text, a single terracotta
  accent, Instrument Serif for display type and Inter for the rest. Everything
  rounded is a squircle via `corner-shape`; true circles use `.round`.
- `src/worker/index.ts` handles orders, payments, the live catalogue, staff
  sessions, enquiries and the newsletter. It prices each order from the server
  catalogue, validates the destination and returns a reference, tracking number
  and delivery estimate.
- `portfolio/` holds the portfolio pages, CV sources and PDF exports. Edit the
  HTML and `cv.md` there, then re-export the PDFs.

## Deploy with Freebuff Sites

`deploy.json` points at the build output. After `bun run build`, deploy with the
`sites_deploy` tool from this directory. The Worker bundle folder follows the
`name` in `wrangler.jsonc`, so if you rename the Worker, update the `modules` path
in `deploy.json` to match.
