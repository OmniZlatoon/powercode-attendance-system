# Backend environment

## Requirements

- Node.js 20.19 or newer (the deployment image uses Node 20 LTS)
- npm
- PostgreSQL 16, available locally or through the root Docker Compose file

## Run locally

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

The API listens on `http://localhost:4000`. `GET /api/health` is a liveness check; `GET /api/health/ready` also checks the PostgreSQL connection. The `.env.example` values are local development defaults only.

## Validate and build

```powershell
npm run typecheck
npm test
npm run build
npm start
```

Database schema migrations should be added under `src/db/migrations/` after the course ownership and attendance schema decisions are approved.
