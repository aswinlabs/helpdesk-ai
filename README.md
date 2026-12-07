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
│   │   ├── middleware/errorHandler.ts
│   │   ├── routes/
│   │   │   ├── health.ts
│   │   │   └── index.ts
│   │   ├── app.ts
│   │   └── server.ts
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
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

The server listens on `http://localhost:3000` (or `process.env.PORT`).

### Build & Start

```bash
cd server
npm run build
npm start
```

## Endpoints

| Method | Path | Response |
| ------ | ---- | -------- |
| `GET` | `/health` | `200 OK` `{ "status": "ok", "aiConfigured": false, "db": "connected" }` |
