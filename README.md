# Helpdesk AI

Backend server built with Node.js, Express, and TypeScript.

## Structure

```text
helpdesk-ai/
├── server/
│   ├── src/
│   │   ├── routes/
│   │   │   └── health.ts
│   │   ├── app.ts
│   │   └── server.ts
│   ├── package.json
│   └── tsconfig.json
├── .gitignore
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 22+
- npm

### Run Locally

```bash
cd server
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
| `GET` | `/health` | `200 OK` `{ "status": "ok" }` |
