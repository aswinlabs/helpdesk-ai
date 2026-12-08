# Helpdesk AI

AI customer support chat for a fictional demo store (**Northstar Demo Goods**).

Live demo: https://helpdesk-ai.aswin-001-official.workers.dev/

## Features

- Email and password authentication with `HttpOnly` JWT cookies (`HS256`) and cross-device logout via token versioning.
- Grounded support chat backed by Markdown knowledge-base files (`server/kb/*.md`).
- Interactive catalog category browsing, product cards, and an in-chat refund help form that stores tickets in MongoDB.
- Conversation history sidebar (up to 20 most recent threads) with persistent messages and idempotent request retries.
- Per-user and global daily message quotas, per-minute chat rate limits, and responsive desktop/mobile layouts.
- Sensitive-data guard (`server/src/lib/sensitiveData.ts`, `server/src/lib/guardSensitiveData.ts`) that rejects payment card numbers, API keys, tokens, private keys, and labelled or high-entropy secrets before AI calls or MongoDB writes.

## Screenshots

Captured from the live demo, in the order a new user goes through it. The failed send (step 13) was forced in the browser.

### Desktop (1440x900)

| 1. Sign in | 2. Create an account |
| --- | --- |
| ![Desktop: Sign in](docs/screenshots/desktop/01-login.png) | ![Desktop: Create an account](docs/screenshots/desktop/02-signup.png) |

| 3. Input validation | 4. New chat with starter questions |
| --- | --- |
| ![Desktop: Input validation](docs/screenshots/desktop/03-validation.png) | ![Desktop: New chat with starter questions](docs/screenshots/desktop/04-empty-chat.png) |

| 5. Typing indicator | 6. AI answer from the knowledge base |
| --- | --- |
| ![Desktop: Typing indicator](docs/screenshots/desktop/05-typing.png) | ![Desktop: AI answer from the knowledge base](docs/screenshots/desktop/06-reply.png) |

| 7. Category chips and product cards | 8. Question outside the knowledge base |
| --- | --- |
| ![Desktop: Category chips and product cards](docs/screenshots/desktop/07-products.png) | ![Desktop: Question outside the knowledge base](docs/screenshots/desktop/08-not-in-kb.png) |

| 9. Refund offer and ticket form | 10. Ticket saved |
| --- | --- |
| ![Desktop: Refund offer and ticket form](docs/screenshots/desktop/09-refund-form.png) | ![Desktop: Ticket saved](docs/screenshots/desktop/10-ticket-saved.png) |

| 11. Chat history sidebar | 12. Reopening a past chat |
| --- | --- |
| ![Desktop: Chat history sidebar](docs/screenshots/desktop/11-sidebar.png) | ![Desktop: Reopening a past chat](docs/screenshots/desktop/12-past-chat.png) |

| 13. Failed send: edit or retry | 14. Account menu and sign out |
| --- | --- |
| ![Desktop: Failed send: edit or retry](docs/screenshots/desktop/13-failed-retry.png) | ![Desktop: Account menu and sign out](docs/screenshots/desktop/14-account-menu.png) |

### Mobile (390x844)

On phones the chat history opens as a slide-over sidebar.

| 1. Sign in | 2. Create an account | 3. Input validation | 4. New chat with starter questions |
| --- | --- | --- | --- |
| ![Mobile: Sign in](docs/screenshots/mobile/01-login.png) | ![Mobile: Create an account](docs/screenshots/mobile/02-signup.png) | ![Mobile: Input validation](docs/screenshots/mobile/03-validation.png) | ![Mobile: New chat with starter questions](docs/screenshots/mobile/04-empty-chat.png) |

| 5. Typing indicator | 6. AI answer from the knowledge base | 7. Category chips and product cards | 8. Question outside the knowledge base |
| --- | --- | --- | --- |
| ![Mobile: Typing indicator](docs/screenshots/mobile/05-typing.png) | ![Mobile: AI answer from the knowledge base](docs/screenshots/mobile/06-reply.png) | ![Mobile: Category chips and product cards](docs/screenshots/mobile/07-products.png) | ![Mobile: Question outside the knowledge base](docs/screenshots/mobile/08-not-in-kb.png) |

| 9. Refund offer and ticket form | 10. Ticket saved | 11. Chat history sidebar | 12. Reopening a past chat |
| --- | --- | --- | --- |
| ![Mobile: Refund offer and ticket form](docs/screenshots/mobile/09-refund-form.png) | ![Mobile: Ticket saved](docs/screenshots/mobile/10-ticket-saved.png) | ![Mobile: Chat history sidebar](docs/screenshots/mobile/11-sidebar.png) | ![Mobile: Reopening a past chat](docs/screenshots/mobile/12-past-chat.png) |

| 13. Failed send: edit or retry | 14. Account menu and sign out |  |  |
| --- | --- | --- | --- |
| ![Mobile: Failed send: edit or retry](docs/screenshots/mobile/13-failed-retry.png) | ![Mobile: Account menu and sign out](docs/screenshots/mobile/14-account-menu.png) |  |  |

## How it works

1. **Edge proxy and static client:** In production, a Cloudflare Worker (`client/worker.ts`) serves the built React SPA assets and proxies `/auth/*`, `/chat/*`, and `/health` requests to the Render Express API (`API_ORIGIN`). Locally, Nginx (`client/nginx.conf`) or Vite (`client/vite.config.ts`) performs the same proxy.
2. **Pre-LLM guard:** Before calling the model, `detectPreLlmRefusal` intercepts obvious prompt-injection attempts and off-topic queries (math, trivia, coding, weather) without spending a provider call or daily quota.
3. **Grounded response pipeline:** `getKnowledge` loads all `server/kb/*.md` files at startup (capped at 5,000 characters) and embeds them in the system prompt alongside up to 20 recent history messages (3,000-character budget). Ordinary answers are model-written from the knowledge base (`renderGroundedReply` returns non-JSON replies as-is after prompt-leak and length checks), while JSON outcomes (`catalog`, `products`, `refund_help`, `refund_call`, `no_call`, `ticket_form`, plus legacy `answer`/`partial`/`abstain`/`refuse`/`handoff`/`greet`) are server-rendered as catalog cards, KB excerpts, or fixed lines.
4. **Why Groq:** The project uses Groq (`https://api.groq.com/openai/v1` with `openai/gpt-oss-20b`) because the brief allows free-tier-compatible models and Groq provides an OpenAI-compatible `/chat/completions` endpoint with low latency.

### Conversation flows

- **KB Q&A & abstention:** Grounded answers (`answer`, `partial`) cite `server/kb/*.md` sections; unsupported store questions return `NO_INFO_LINE` (*"I don't have that information..."*), and off-topic/injection queries return `REFUSAL_LINE`.
- **Product catalog & cards:** Broad product questions (`catalog`) show category chips (`Bags`, `Drinkware`, `Apparel`, `Accessories`). Tapping a chip or asking for a category (`products`) renders product cards from `server/kb/products.md` (category taps use no AI quota).
- **Two-step refund ticket flow:** Personal refund questions (`refund_help`) or refund call requests (`refund_call`) reply with an offer (*"Should I create a ticket for this? Reply yes or no."*). Confirming (`ticket_form`) opens the in-chat form—pre-filling any order number from the last 3 user messages—and saves an `RF-...` ticket via `POST /chat/tickets`; declining returns `TICKET_DECLINED_LINE`.
- **Call & return handoff:** General phone call requests (`no_call`) and personal return eligibility/label questions (`handoff`) direct the user to the support portal and `support@northstar-demo.example`.
- **Mobile layout (`375x812`):** On small screens, conversation history moves into a slide-over drawer while chat bubbles, product cards, and the composer stack full-width.

## Tech stack

- **Frontend:** React 19, React Router, TypeScript, Vite, Tailwind CSS v4, Zod
- **Edge / Proxy:** Cloudflare Workers (`wrangler`), Nginx (Docker)
- **Backend:** Node.js 22, Express 5, TypeScript, Mongoose, Zod, `bcryptjs`, `jsonwebtoken`, `helmet`, `express-rate-limit`
- **Database:** MongoDB 7 (MongoDB Atlas in deployment)
- **AI Provider:** OpenAI-compatible Chat Completions API (Groq by default)
- **Testing:** Vitest, Supertest

## Quick start

### Option 1: Docker Compose

Requires Docker and Docker Compose v2.24+. From the repository root:

```bash
cp server/.env.example server/.env
```

Edit `server/.env` and set your AI provider key (required for AI replies; without it, auth, history, and category taps still work, while AI chat sends return `503 AI_NOT_CONFIGURED`):

```env
AI_API_KEY=your_groq_or_openai_compatible_api_key
# Optional overrides (defaults are in server/.env.example):
# AI_BASE_URL=https://api.groq.com/openai/v1
# AI_MODEL=openai/gpt-oss-20b
```

Note: `docker-compose.yml` loads `server/.env.example` first, then `server/.env`, and automatically sets `PORT=3000`, `MONGODB_URI=mongodb://mongo:27017/helpdesk_dev`, `APP_ORIGIN=http://localhost:8080`, and `TRUST_PROXY_HOPS=1` for the containerized stack.

Start the stack:

```bash
docker compose up -d --build --wait
```

A plain `docker compose up` also works; the flags above rebuild the images, run in the background and wait until healthy.

Open `http://localhost:8080` (do **not** use `127.0.0.1` — the `Origin` guard expects `http://localhost:8080`). Visit `http://localhost:8080/health` to verify `{ status: "ok", aiConfigured: true, db: "connected" }`. Use `docker compose down` to stop containers while keeping `mongo_data`.

### Option 2: Hot reload (local Node 22.12+)

Start MongoDB:

```bash
docker compose up -d mongo
```

Start the API server:

```bash
cd server
test -f .env || cp .env.example .env
npm ci
npm run dev
```

Start the Vite client in another terminal:

```bash
cd client
test -f .env || cp .env.example .env
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/auth`, `/chat`, and `/health` to `http://localhost:3000`.

## Environment variables

### Server (`server/.env.example`)

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `PORT` | `3000` | Express listen port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/helpdesk_dev` | MongoDB connection string (`*_test` required in `test`) |
| `JWT_SECRET` | `dev-only-secret-change-me-at-least-32-chars` | HS256 signing secret (min 32 chars; dev default rejected in production/HTTPS) |
| `JWT_EXPIRES_IN` | `24h` | Token and cookie lifetime (`s`, `m`, `h`, `d`) |
| `APP_ORIGIN` | `http://localhost:5173` | Canonical allowed `Origin` (HTTPS required in production except loopback) |
| `TRUST_PROXY_HOPS` | `0` | Express `trust proxy` setting (`1` behind Nginx/Render) |
| `PROXY_CLIENT_IP_SECRET` | *(empty)* | Shared secret authenticating `X-Real-Client-IP` from `client/worker.ts` |
| `AI_BASE_URL` | `https://api.groq.com/openai/v1` | OpenAI-compatible API base URL (HTTPS, or loopback HTTP) |
| `AI_API_KEY` | *(empty)* | Provider API key; blank returns `503 AI_NOT_CONFIGURED` on AI sends |
| `AI_MODEL` | `openai/gpt-oss-20b` | Model identifier |
| `AI_MAX_COMPLETION_TOKENS` | `1024` | Max completion tokens per request |
| `AI_REASONING_EFFORT` | `low` | Optional `reasoning_effort` parameter |
| `AI_TIMEOUT_MS` | `30000` | Provider request timeout in ms (`1000`–`120000`) |
| `USER_DAILY_LIMIT` | `200` | Per-user daily AI message quota (resets 00:00 UTC) |
| `GLOBAL_DAILY_LIMIT` | `400` | Global daily AI message quota (resets 00:00 UTC) |

### Client (`client/.env.example`) and Worker (`client/wrangler.jsonc`)

| Variable | Default | Description |
| --- | --- | --- |
| `API_PROXY_TARGET` | `http://localhost:3000` | Vite dev server proxy target (not exposed to browser) |
| `API_ORIGIN` | *(Worker secret/var)* | Upstream Render API URL used by `client/worker.ts` |
| `PROXY_CLIENT_IP_SECRET` | *(Worker secret)* | Optional shared secret forwarded as `X-Proxy-Secret` with `X-Real-Client-IP` |

## API

Authentication uses an `HttpOnly` cookie (`token`). When testing with `curl` or Postman, keep the cookie jar (`curl -c cookies.txt -b cookies.txt`).

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Returns `{ status, aiConfigured, db }` |
| `POST` | `/auth/signup` | No | Create account, set `HttpOnly` JWT cookie |
| `POST` | `/auth/login` | No | Authenticate, set `HttpOnly` JWT cookie |
| `POST` | `/auth/logout` | Yes | Increment `tokenVersion` and clear cookie |
| `GET` | `/auth/me` | Yes | Return authenticated user profile |
| `POST` | `/chat/send` | Yes | Send message with UUID `requestId`, optional `conversationId` and `category` |
| `GET` | `/chat/history` | Yes | List up to 20 owned conversations, newest first |
| `GET` | `/chat/history/:id` | Yes | Return an owned conversation and its messages |
| `POST` | `/chat/tickets` | Yes | Save a refund help ticket (`RF-...`) for a refund card |

Sensitive-data rejections on `/chat/send` and `/chat/tickets` and password control-character checks on `/auth/signup` return `400 VALIDATION_ERROR`.

## Limits

- **Daily quotas:** `USER_DAILY_LIMIT=200` per user/day and `GLOBAL_DAILY_LIMIT=400` globally/day (configured in `server/.env.example`), resetting at `00:00 UTC`. Category taps and pre-LLM refusals do not consume quota. Upstream `429` triggers a best-effort quota refund; other provider failures and timeouts keep the charge.
- **Rate limits (in-memory, per instance):**
  - Auth (`/auth/signup`, `/auth/login`): `10` attempts per 15 minutes (`100` in `test`).
  - Chat AI sends (`/chat/send`): `4` requests per minute per user.
  - Category taps (`/chat/send` with `category`): `20` requests per minute per user.
  - Refund tickets (`/chat/tickets`): `5` requests per 15 minutes per user.
- **Message and payload caps:** Request JSON body max `64kb`; user message max `2,000` chars; assistant message max `16,000` chars; conversation max `100` messages (`50` exchanges, then `409 CONVERSATION_FULL`); provider response body max `256 KiB`.

## Security

- Passwords are hashed with `bcryptjs` at cost factor `10` (`4` in `NODE_ENV=test`) and validated for 8–72 UTF-8 bytes.
- Sessions use `HS256` JWTs stored in `HttpOnly`, `SameSite=Lax` cookies (`Secure` when `APP_ORIGIN` uses `https://`).
- Mutation requests (`POST`, `PUT`, `PATCH`, `DELETE`) enforce an exact `Origin` match against `APP_ORIGIN`.
- `helmet` sets security headers; `/auth` and `/chat` responses include `Cache-Control: no-store`.
- Prompt-injection patterns are intercepted before calling the AI provider, and provider replies are stripped of leaked `STORE KNOWLEDGE:` markers or malformed JSON.

For details on how cards, keys, tokens, and passwords are checked across chat, tickets, and auth, see [Sensitive-data protection](#sensitive-data-protection).

## Sensitive-data protection

- **What is rejected:** Private-key headers (`-----BEGIN ... PRIVATE KEY-----`), known token/key formats (`eyJ...` JWTs, `Bearer`/`Basic`, `sk-`, `gsk_`, `ghp_`, `github_pat_`, `glpat-`, `xox...`, `AIza`, `npm_`, `hf_`, `AKIA`/`ASIA`, `SG.`), credentials in URLs (`scheme://user:pass@`), labelled secrets (`password`/`key`/`token`/`secret` assignments or `"is <value>"`, excluding status words such as `forgotten` or `incorrect`), high-entropy strings ($\ge 16$ characters, Shannon entropy $\ge 3.5$ bits/char with mixed character classes) immediately after a credential label, Luhn-valid payment card numbers (13–19 contiguous digits or `4-4-4-4`, `4-4-4-4-1..3`, `4-6-5`, `4-6-4` layouts), and the server's own configured secrets (`AI_API_KEY`, `JWT_SECRET`, `PROXY_CLIENT_IP_SECRET`).
- **Where it runs:** Chat messages in `POST /chat/send` (checked before quota reservation, persistence, and the AI call), `orderNumber` and `description` in `POST /chat/tickets`, and AI provider replies (replaced with `NO_INFO_LINE`). Signup separately checks new passwords for malformed Unicode, control characters, and tabs/newlines.
- **How it responds:** Rejected chat and ticket requests return HTTP `400` with `error.code: "VALIDATION_ERROR"` and `"Remove passwords, full payment card numbers, API keys, tokens, or private keys before submitting."`
- **What it does not catch:** Unlabelled low-entropy passwords, PINs, phone numbers, national ID numbers, and obfuscated values; a rare false rejection on an unusual string is also possible.
- **Examples:**
  - `"4532 0151 1283 0366"` → `400 VALIDATION_ERROR` (Luhn-valid card layout)
  - `"My password is incorrect."` → allowed (status word in `CREDENTIAL_STATUS_RE`)
  - `"order 482193 2026 12 08"` → allowed (not a card layout)

## Deployment

- **API (Render):** Build from the root `Dockerfile` (`node:22-alpine`), set `NODE_ENV=production`, `TRUST_PROXY_HOPS=1`, `APP_ORIGIN=https://helpdesk-ai.aswin-001-official.workers.dev`, `MONGODB_URI`, `JWT_SECRET`, `AI_API_KEY`, and `PROXY_CLIENT_IP_SECRET`.
- **Database (MongoDB Atlas):** Provision a cluster with a database user scoped to the application database and an IP allowlist matching Render's outbound traffic.
- **Frontend & Edge Proxy (Cloudflare Workers):** Build `client` (`npm run build`) and deploy with Wrangler (`npm run deploy` using `client/wrangler.jsonc`), setting `API_ORIGIN` to the Render service URL and `PROXY_CLIENT_IP_SECRET` to match Render.

## Testing

```bash
# Client build, typecheck, and unit tests
(cd client && npm run build && npm run typecheck && npm test)

# Server build and integration tests (requires MongoDB on 127.0.0.1:27017)
docker compose up -d mongo
(cd server && npm run build && npm test)
```

## Design decisions

- **Split edge proxy + API:** Serving static assets from a Cloudflare Worker (`client/worker.ts`) and proxying `/auth`, `/chat`, and `/health` keeps cookies same-origin while allowing the Express API to run independently on Render.
- **Static KB grounding:** `server/kb/*.md` is loaded once at startup and injected directly into the system prompt (`MAX_KB_CHARS = 5000`), avoiding vector database complexity for a small store catalog.
- **`HttpOnly` cookie auth:** Storing the JWT in an `HttpOnly` cookie prevents client-side JavaScript access, paired with `Origin` validation on state-changing requests.
- **Pure-JS `bcryptjs`:** Avoids native C++ build toolchains in `node:22-alpine` Docker images.

## Scaling the knowledge base

To add documents within the current design, place `.md` files in `server/kb/` using one `# Title` and `## Section` headings (the loader strips `Keywords:` lines) and restart the server. If the combined knowledge base grows beyond the `5,000`-character prompt budget, replace `getKnowledge(question)` in `server/src/prompts/systemPrompt.ts` with retrieval (BM25 or vector search) that selects only the top matching sections per query.

## Limitations and future work

- **Fictional support channel:** `support@northstar-demo.example` and the support portal are placeholders; refund tickets are saved in MongoDB with no staff notification or admin review screen.
- **In-memory rate limiting and active-send tracking:** Rate limits and in-flight request deduplication are local to a single Node process and reset on restart.
- **Free-tier AI limits:** Groq's free tier caps requests and tokens. When the allowance is used up, AI replies show "We're busy right now" until it recovers; sign-in, history and category taps keep working.
- **Free-tier cold starts:** Render free-tier instances can take up to ~60 seconds to wake after idle periods.
- **No email verification or CAPTCHA:** Public signup does not verify email addresses, so multiple accounts can share the `GLOBAL_DAILY_LIMIT`.
- **Pattern-based sensitive-data guard:** Detection relies on regex patterns, Luhn checks, and Shannon entropy checks after a credential label rather than semantic understanding, so unlabelled or obfuscated secrets can slip through and rare false rejections are possible.
- **Future sensitive-data hardening:** Add ML-based PII detection, in-place redaction before storage, a notice directly beside the input box, and log/retention controls (such as TTL expiration on conversations and tickets).

## Project structure

```text
helpdesk-ai/
├── client/                  # React SPA, Vite config, Nginx & Cloudflare Worker
│   ├── src/                 # Components, hooks, routes, API client, tests
│   ├── worker.ts            # Cloudflare Worker static asset & API proxy
│   └── wrangler.jsonc       # Wrangler deployment config
├── docs/screenshots/        # README screenshots
├── server/
│   ├── kb/                  # Markdown knowledge base (6 files)
│   ├── src/
│   │   ├── config/          # Zod env validation
│   │   ├── db/              # MongoDB connection
│   │   ├── lib/             # AppError and Mongo error helpers
│   │   ├── middleware/      # Auth, Origin check, error handler
│   │   ├── models/          # User, Conversation, Ticket, Usage
│   │   ├── prompts/         # KB loader and system prompt
│   │   ├── routes/          # auth, chat, tickets, health
│   │   └── services/        # aiProvider, catalog, chatContext, chatSend, groundedReply, quota
│   └── tests/               # Vitest + Supertest suite
├── Dockerfile               # Server container image
└── docker-compose.yml       # Local client + server + MongoDB stack
```
