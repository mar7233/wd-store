<div align="center">

<img src="public/assets/wd-wordmark.svg" alt="WD logo" width="170">

# ود · WD — Mariam's studio store

**A full-stack modest-fashion store where an illustrated character, Mariam, models every look.**
<br>
متجر ملابس محتشمة مبني حول شخصية مرسومة اسمها **مريم**، ترتدي كل إطلالة في المتجر.

![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla_JS-F7DF1E?logo=javascript&logoColor=black)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_+_RLS-4169E1?logo=postgresql&logoColor=white)
![Deno](https://img.shields.io/badge/Edge_Functions-Deno-000000?logo=deno&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini-8E75B2?logo=googlegemini&logoColor=white)
![Security tests](https://img.shields.io/badge/security_tests-42_passing-2ea44f)

<a href="docs/wd-demo.mp4"><img src="docs/preview.gif" alt="WD studio preview" width="760"></a>

**▶ [Watch the full 90-second demo](docs/wd-demo.mp4)**

</div>

---

## About

WD (**ود**) is an online store for modest fashion built around **Mariam**, a character I drew. Instead of plain product photos, every outfit is shown on her: customers switch between ten styled looks, mix tops and bottoms, ask an AI stylist for advice, find their size, and buy the whole look or any single piece.

I designed and built it end to end: the character and the brand, the storefront, the database, the server functions, the AI assistant, the admin panel, and the security tests.

## The idea

### 1. Style it before you buy it
Most online stores show each piece on its own, so a customer only finds out at home that the top and the skirt she bought don't go together. WD turns that around: **the customer styles the outfit first and sees the full result on Mariam before buying**. She can combine pieces in the studio, try ready-made looks, and ask the WD assistant which colours go together and which size fits her — like having a stylist in the shop. Then she buys exactly the combination she liked.

### 2. An original character instead of real models
Every look is modelled by **Mariam, an original illustrated character**, not by photos of real people or images taken from other sites. This was a deliberate choice:
- **Privacy** — no real person's photos are used or published.
- **No copyright or brand issues** — all artwork, the character, the looks and the WD brand are original, so nothing is copied from another store or brand.
- **A consistent identity** — one recognisable character across every look gives the store its own visual style.

### 3. Ready to grow into a real store
WD is built to be used for real, not only as a demo. From the admin panel the owner can add, edit, hide or remove pieces, set prices, sizes and stock, and manage orders and discount codes. New looks can be added, and the illustrated images can later be replaced by a brand's own product photos without changing the code.

## Features

**For customers**
- 🎨 **Studio** — 10 complete looks on an illustrated model, with motion, framing, undo/redo and a "pick for me" button.
- 🧩 **Mix & match** — tops and bottoms drawn on the same pose, so they combine freely.
- 🤖 **WD agent** — an AI customer-service and styling agent (details below). It answers from the store's own data and policies, tracks and lists the customer's orders, prepares cancellations and return/exchange requests that she confirms with one tap, remembers her size and colours when she asks, and offers "Add to bag" buttons.
- 📏 **Size advisor** — different logic for fitted, relaxed, oversized, skirt and trouser cuts, from height and weight or tape measurements.
- 🛍️ **Shop** — 33 pieces, each sold on its own, with filters, search, stock per size, wishlist and back-in-stock alerts.
- 💸 **Full-look discount and discount codes** — percent, fixed or free shipping, with minimum order, usage limits and dates.
- 📦 **Checkout and tracking** — cash on delivery (card payments through Paymob ready to connect), shipping zones, and order tracking at every stage.
- 🌍 **Arabic (RTL) and English.**

**For the store owner**
- 🛠️ **Admin panel** — orders and status updates, add/edit/hide pieces with image upload, sizes and stock, discount codes, fit feedback, and an activity log.
- 📲 **WhatsApp** — a ready message to the customer on every status change, plus a bot that answers customers with the same AI assistant.
- 🔐 **Admin sign-in confirmed by an emailed one-time code.**
- 🧭 **Agent dashboard** — approve or decline return requests, read every conversation trace step by step, run the eval suite, and re-index the policy knowledge base.

## The WD agent

The assistant is a full agent, not a chatbot. Every customer message runs through the same loop:

```mermaid
flowchart LR
    M[Customer message] --> P{Permissions<br>who is asking?}
    P --> R[1 · Research<br>read tools + RAG]
    R --> E[2 · Execute<br>prepare actions]
    E --> V[3 · Review<br>grounding check]
    V --> A[Answer + cards]
    E -.->|Confirm card| H((Customer<br>approves))
    H -->|RPC as the customer| DB[(Database)]
    DB -.->|return requests| S((Staff<br>approve))
```

| Capability | How it works |
| --- | --- |
| **Tools** | 10 tools: `search_products`, `size_advice`, `show_look`, `search_policy`, `track_order`, `list_my_orders`, `remember_preference`, `add_to_cart`, `cancel_order`, `request_return`. Each declares an access level (public / signed-in) and a kind (read / memory / action). |
| **Permissions** | The customer's identity comes from her verified JWT, never from the model. A permission guard blocks signed-in tools for visitors, every user tool filters by her id, and the database re-checks ownership when she approves. |
| **Human in the loop** | Action tools never change anything. They create a pending action and show a **Confirm** card; the change runs only when the customer presses it (`approve_agent_action`, executed with her own session). Return and exchange requests then wait for **staff approval** in the admin panel. |
| **RAG** | Store policies (returns, exchanges, cancellation, shipping, payment, sizing, care, privacy) live in a knowledge base, split into chunks per language. Retrieval is hybrid — Gemini embeddings in pgvector + PostgreSQL full-text search, merged with reciprocal rank fusion — and answers show their sources. |
| **Memory** | Short-term: the conversation is stored server-side. **Compaction:** when it grows long, older turns are folded into a running summary by a smaller model. Long-term: facts the customer asks WD to remember, which she can see and delete in her account. |
| **Loop limits** | At most 6 model steps, 10 tool calls and 2 action proposals per turn, and a 40-second time budget; if a limit is hit, the agent gives a final answer without tools. |
| **Research → execute → review** | The agent researches with read tools, prepares actions, and then a reviewer model checks the draft against the tool results and rewrites it if it is not grounded or claims something happened without approval. |
| **Tracing** | Every turn is stored as a trace with ordered spans (model calls, tools, guards, retrieval, review, compaction), tokens and timing. Phone numbers and emails are masked. Staff browse them in the admin panel. |
| **Evals** | 17 cases (policy answers, catalogue, sizing, permissions, approvals, prompt injection, memory, staying on topic, Modern Standard Arabic) run against the real agent from the admin panel. Each is scored on tools used, forbidden tools, required/banned phrases, approval cards, and an LLM judge for groundedness. |
| **MCP server** | `POST /functions/v1/assistant/mcp` speaks the Model Context Protocol, so any MCP client can use the WD tools. With the customer's bearer token it can reach her orders; actions still need her confirmation on the site. |

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Vite, vanilla JavaScript (ES modules), hash router, custom CSS, Arabic RTL + English |
| Backend | Supabase: PostgreSQL with Row Level Security, Auth, Storage, pg_cron, pg_net |
| Server logic | SQL functions (`place_order`, `track_order`, admin functions) and Edge Functions in Deno/TypeScript |
| AI | Gemini with tool calling (falls back between Flash models when one is busy), Gemini embeddings + pgvector for retrieval; Claude supported as an alternative |
| Agent protocol | MCP server (JSON-RPC 2.0 over HTTP) exposing the same tools to any MCP client |
| Messaging | WhatsApp Cloud API, email through SMTP |
| Payments | Paymob (payment intention + HMAC-signed webhook) |
| Quality | GitHub Actions (build, `npm audit`, secret scan, Deno type check), Dependabot |

## Architecture

```mermaid
flowchart LR
    U[Customer / Admin<br>browser] -->|HTTPS| SITE[Static site<br>Vite build]
    SITE -->|supabase-js| AUTH[Supabase Auth]
    SITE -->|REST + RPC| DB[(PostgreSQL<br>Row Level Security)]
    SITE --> FN_A[Edge Function<br>assistant · agent]
    MCPC[MCP clients] -->|JSON-RPC| FN_A
    FN_A -->|tools · traces · memory| DB
    FN_A --> GEM[Gemini API<br>chat + embeddings]
    DB -->|order event trigger<br>pg_net| FN_W[Edge Function<br>notify-whatsapp]
    FN_W --> WA[WhatsApp Cloud API]
    WA -->|customer messages| FN_B[Edge Function<br>whatsapp-webhook]
    FN_B --> GEM
    SITE --> FN_P[Edge Function<br>paymob-intention]
    PAY[Paymob] -->|signed webhook| FN_PW[Edge Function<br>paymob-webhook]
    FN_PW --> DB
```

## Security

Security was a core part of the project, not an afterthought:

- **Row Level Security on every table.** Visitors and customers can only read what they own; prices, stock, totals and discounts are computed in the database, never trusted from the browser.
- **Orders need an account**, and admin functions refuse anyone who is not a verified admin.
- **Admin second step:** a one-time code sent by email, valid for 12 hours.
- **Rate limits** on sign-in, orders, tracking, discount codes and the AI assistant; **append-only audit log** for every admin change.
- **Privacy:** customers can delete their account; old orders are anonymized automatically.
- **AI agent permissions:** the agent acts only as the signed-in customer, cannot approve its own actions, and cannot see other customers' data; traces are staff-only.
- **52 automated security tests** ([`scripts/security-tests.sql`](scripts/security-tests.sql)) run as a visitor and as customers against the live database inside a rolled-back transaction — all passing — plus offline agent tests ([`supabase/functions/tests/agent_test.ts`](supabase/functions/tests/agent_test.ts)) for the guard, loop limits, review step and MCP server.
- Security headers (CSP, HSTS, frame and referrer policies) and a launch checklist in [SECURITY.md](SECURITY.md).

## Screenshots

| Studio | Ask WD (AI stylist) |
| --- | --- |
| ![Studio](docs/screenshots/studio.jpg) | ![Ask WD](docs/screenshots/ask-wd.jpg) |
| **Size advisor** | **Mix & match** |
| ![Size advisor](docs/screenshots/size-advisor.jpg) | ![Mix and match](docs/screenshots/mix-and-match.jpg) |
| **Checkout** | **Admin — pieces** |
| ![Checkout](docs/screenshots/checkout.jpg) | ![Admin](docs/screenshots/admin-products.jpg) |

## Run it locally

```bash
npm install
npm run dev        # http://localhost:3000
```

With an empty `.env` the site runs in **demo mode**: accounts, orders and stock live in the browser, so you can try everything without a backend. Demo admin: `admin@wd.demo` / `demo1234`.

To connect the real backend (Supabase database, AI assistant, email, WhatsApp, payments), follow the **[setup guide](docs/SETUP.md)**.

## Project structure

```
src/
  views/          pages: studio, shop, product, checkout, tracking, account, admin
  api/            live (Supabase) and demo (localStorage) adapters with the same interface
  data/           catalogue: 33 pieces, 10 looks, shipping zones
supabase/
  migrations/     schema, RLS policies, SQL functions, security hardening
  functions/      assistant (agent), whatsapp-webhook, notify-whatsapp, paymob-intention, paymob-webhook
    _shared/agent/  agent loop, tools + permissions, RAG, memory, tracer, evals, MCP server
scripts/          seed generator, image cropping, security tests, backup
public/assets/    Mariam's looks, product images, logo
```

## Author

**Mariam Mahmoud** — Computer Engineering student at Bartın University
<br>
[GitHub @mar7233](https://github.com/mar7233) · [LinkedIn](https://www.linkedin.com/in/mariam-mahmoud)

The character Mariam, the looks and the WD brand are my own designs. Prices and stock in the catalogue are samples.
