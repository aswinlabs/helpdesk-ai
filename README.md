# Helpdesk AI

Backend server built with Node.js, Express, TypeScript, and MongoDB.

## Structure

```text
helpdesk-ai/
├── server/
│   ├── src/
│   │   ├── config/env.ts
│   │   ├── db/connect.ts
│   │   ├── lib/AppError.ts
│   │   ├── middleware/
│   │   │   ├── auth.ts
│   │   │   └── errorHandler.ts
│   │   ├── models/User.ts
│   │   ├── routes/
│   │   │   ├── auth.ts
│   │   │   ├── health.ts
│   │   │   └── index.ts
│   │   ├── app.ts
│   │   └── server.ts
│   ├── tests/
│   │   ├── setup.ts
│   │   └── auth.test.ts
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json
│   └── vitest.config.ts
├── Dockerfile
├── .dockerignore
├── docker-compose.yml
├── .gitignore
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 22+
- npm
- Docker (for local MongoDB)

### Run Locally

1. Start MongoDB (`127.0.0.1:27017`):
   ```bash
   docker compose up -d mongo
   ```
2. Configure environment and start the server:
   ```bash
   cd server
   cp .env.example .env
   npm install
   npm run dev
   ```

The server listens on `http://localhost:3000` (or `process.env.PORT`). Note: `dotenv/config` reads `.env` from the current working directory, so run `npm run dev` / `npm start` from `server/`.

### Build & Test

```bash
cd server
npm run build
npm test
```

## Endpoints

| Method | Path | Description |
| ------ | ---- | ----------- |
| `GET` | `/health` | Health check (`{ status, aiConfigured, db }`) |
| `POST` | `/auth/signup` | Create account and set `HttpOnly` JWT cookie |
| `POST` | `/auth/login` | Authenticate and set `HttpOnly` JWT cookie |
| `POST` | `/auth/logout` | Clear auth cookie |
| `GET` | `/auth/me` | Return authenticated user |

## Deviations from plan

- **Folder layout:** `routes/`, `models/`, `lib/` instead of `modules/{auth,chat,usage,ai}`.
- **Database names:** `helpdesk_dev` and `helpdesk_test` instead of `support` and `support_test`.
- **Docker base image:** Alpine (`node:22-alpine`), because `bcryptjs` is pure JS and has no native build step.
- **Module format:** ESM (`"type": "module"`, `NodeNext` resolution) with `.js` import specifiers instead of CommonJS.
- **Password hashing & test tuning:** Uses `bcryptjs` (pure JS); `bcryptRounds` (`4` in test, `12` otherwise) and auth rate-limit max (`100` in test, `10` otherwise) are derived from `NODE_ENV` instead of extra env variables.
- **Origin check:** Mutation requests with an `Origin` header allow either the request `Host` or the configured `APP_ORIGIN` host (supporting Vite dev proxy + `localhost`/`127.0.0.1`).
- **Error handling:** Body-parser `4xx` errors (e.g., `415` on unsupported charset) are forwarded cleanly with their `4xx` status instead of `500`.
