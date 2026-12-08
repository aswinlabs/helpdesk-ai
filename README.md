# Helpdesk AI

AI customer support chat with a React frontend, an Express API, and MongoDB conversation history.

## Structure

```text
helpdesk-ai/
├── client/           # React app and frontend container
├── server/
│   ├── kb/
│   │   ├── account.md
│   │   ├── orders-and-cancellations.md
│   │   ├── payments-and-support.md
│   │   ├── products.md
│   │   ├── returns.md
│   │   └── shipping.md
│   ├── src/
│   │   ├── config/env.ts
│   │   ├── db/connect.ts
│   │   ├── lib/
│   │   │   ├── AppError.ts
│   │   │   └── isDuplicateKeyError.ts
│   │   ├── middleware/
│   │   │   ├── auth.ts
│   │   │   └── errorHandler.ts
│   │   ├── models/
│   │   │   ├── Conversation.ts
│   │   │   ├── Ticket.ts
│   │   │   ├── Usage.ts
│   │   │   └── User.ts
│   │   ├── prompts/systemPrompt.ts
│   │   ├── routes/
│   │   │   ├── auth.ts
│   │   │   ├── chat.ts
│   │   │   ├── health.ts
│   │   │   ├── index.ts
│   │   │   └── tickets.ts
│   │   ├── services/
│   │   │   ├── aiProvider.ts
│   │   │   ├── catalog.ts
│   │   │   ├── chatContext.ts
│   │   │   ├── chatSend.ts
│   │   │   ├── groundedReply.ts
│   │   │   └── quota.ts
│   │   ├── app.ts
│   │   └── server.ts
│   ├── tests/
│   │   ├── aiProvider.test.ts
│   │   ├── auth.test.ts
│   │   ├── cards.test.ts
│   │   ├── chat.test.ts
│   │   ├── quota.test.ts
│   │   ├── setup.ts
│   │   └── startup.test.ts
│   ├── .env.example
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   └── vitest.config.ts
├── Dockerfile
├── .dockerignore
├── docker-compose.yml
├── .gitignore
└── README.md
```

## Getting Started

### Run with Docker Compose

With Docker and Docker Compose v2.24 or newer, run this from the repository root.

```bash
docker compose up --build
```

Open `http://localhost:8080`. The frontend proxies auth and chat requests to the API on the same origin, and MongoDB data persists in the `mongo_data` volume. Visit `http://localhost:8080/health` to check the database connection and AI configuration.

To enable AI replies, copy `server/.env.example` to `server/.env` if it does not exist, then set `AI_API_KEY` to a key for the configured provider (Groq by default). Run `docker compose up -d server` to apply the change if the stack is already running. The next request to `/health` should report `aiConfigured: true`. Use `docker compose down` to stop the stack and keep its data.

### Run with hot reload

Use Node.js 22.12 or newer on the Node 22 line. Start local MongoDB from the repository root.

```bash
docker compose up -d mongo
```

In a second terminal, start the API. Set `AI_API_KEY` in `server/.env` to enable replies.

```bash
cd server
test -f .env || cp .env.example .env
npm ci
npm run dev
```

From the repository root in a third terminal, start Vite.

```bash
cd client
test -f .env || cp .env.example .env
npm ci
npm run dev
```

Open `http://localhost:5173`. The Vite proxy forwards API requests to `http://localhost:3000` by default.

### Build & Test

```bash
(cd client && npm run build && npm run typecheck && npm test)
(cd server && npm run build && npm test)
```

The server tests need local MongoDB on port `27017`.

## Endpoints

| Method | Path | Description |
| ------ | ---- | ----------- |
| `GET` | `/health` | Health check (`{ status, aiConfigured, db }`) |
| `POST` | `/auth/signup` | Create account and set `HttpOnly` JWT cookie |
| `POST` | `/auth/login` | Authenticate and set `HttpOnly` JWT cookie |
| `POST` | `/auth/logout` | Clear auth cookie |
| `GET` | `/auth/me` | Return authenticated user |
| `POST` | `/chat/send` | Send a message with a UUID request ID and optional conversation ID. A category tap also sends the exact catalog category and the corresponding `Show me <category>` message. |
| `GET` | `/chat/history` | List up to 20 owned conversations, newest first |
| `GET` | `/chat/history/:id` | Return an owned conversation and its messages |
| `POST` | `/chat/tickets` | Save a refund help request for a refund card in an owned conversation |

## Demo limitations

- The support portal and the support address are fictional placeholders (the .example domain is reserved and cannot receive mail). Refund help tickets are only stored in MongoDB: no one is notified, and there is no screen to review them. One ticket is kept per refund card, so asking again can create another for the same order.
- Logout invalidates the session on all devices using a per-user token version. Tokens otherwise expire after 24 hours by default.
- Duplicate signup returns `409 EMAIL_TAKEN`, which reveals that the email is registered.
- Rate limits are in memory, apply to a single server instance, and reset on restart. Chat allows 4 new attempts or matching in-flight retries per minute per user, and category taps have a separate limit of 20 per minute. Refund ticket submissions allow 5 attempts per 15 minutes per user. A saved chat reply is returned when the same user retries with the same `requestId`, message and category, if supplied. Follow-ups must also repeat their `conversationId` or they receive `409 REQUEST_CONFLICT`. A first message retried without `conversationId` returns its saved pair.
- A conversation stores at most 100 messages (50 exchanges). The next send returns `409 CONVERSATION_FULL`. Concurrent sends with different request IDs can use the same earlier history. At the conversation cap, a losing concurrent request can still spend a provider call and one unit from both daily quotas. Provider failures retain quota, except that an upstream 429 triggers a best-effort refund. Daily quotas default to 200 messages per user and 400 globally per day and reset at midnight UTC. Public signup has no CAPTCHA or email verification, so multiple accounts can exhaust the shared global daily limit.
- Active-send coordination is process-local to one backend instance. Saved replies survive restarts in MongoDB.
- A retry after a provider timeout starts a new attempt. The original quota charge stays, and the retry uses another unit from each daily quota.
- The shutdown handler force-exits after eight seconds. A redeploy can interrupt a send before the reply is saved. Retrying the same request ID recovers the pair if the save completed.
- Compose runs local MongoDB without authentication and publishes it only on loopback.
- The model answers general questions in prose using the KB as context. The server cannot verify those claims against the KB. The model can select a catalog card or a refund form through a short JSON decision. Catalog card details come from `server/kb/products.md`. Category taps and locally refused queries use no provider call or daily quota. The provider sees up to 20 recent history messages within a 3,000-character history budget, plus the new message and system prompt.
- Knowledge is read through one function, `getKnowledge(question)`, which returns the whole KB (static prompt-context grounding, not RAG). The server loads `server/kb/*.md` at startup and caps the combined text at 5,000 characters.
- The Origin guard compares a supplied `Origin` header with the canonical origin of `APP_ORIGIN`. The provider response body is capped at 256 KiB during reading. A non-blank completion with `finish_reason: "length"` can still produce a grounded reply if its decision validates. An incomplete decision receives the standard support fallback.
- With a blank `AI_API_KEY`, new sends return `503 AI_NOT_CONFIGURED` except for valid category taps. Use HTTPS for the deployed `AI_BASE_URL` and reserve HTTP for local loopback testing.
- Free-tier hosting can have cold starts. Choose an Atlas network allowlist based on the deployed service's outbound traffic and use a database user scoped to the demo database. If the deployment needs an open allowlist, document that choice with the deployment details.

To add a knowledge-base document, place a `.md` file in `server/kb/` with one `# Title` followed by `## Section` headings and prose. The prompt loader strips `Keywords:` lines. Restart the server to load it, or rebuild the image for Docker.

## Deviations from plan

- **Folder layout:** `routes/`, `models/`, `lib/` instead of `modules/{auth,chat,usage,ai}`.
- **Database names:** `helpdesk_dev` for development. Each database-backed test file uses its own `helpdesk_<uuid>_test` database and drops it after the file runs.
- **Docker base image:** Alpine (`node:22-alpine`), because `bcryptjs` is pure JS and has no native build step.
- **Module format:** ESM (`"type": "module"`, `NodeNext` resolution) with `.js` import specifiers instead of CommonJS.
- **Password hashing & test tuning:** Uses `bcryptjs` (pure JS); `bcryptRounds` (`4` in test, `12` otherwise) and auth rate-limit max (`100` in test, `10` otherwise) are derived from `NODE_ENV` instead of extra env variables.
- **Origin check:** On mutation requests, a supplied `Origin` header is compared with the canonical origin of `APP_ORIGIN`. In `NODE_ENV=production`, `APP_ORIGIN` must use `https://` (except loopback hosts for local Docker HTTP testing).
- **Error handling:** Body-parser `4xx` errors (e.g., `415` on unsupported charset) are forwarded cleanly with their `4xx` status instead of `500`.
