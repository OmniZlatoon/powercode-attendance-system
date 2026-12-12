# Backend

The backend is a **modular monolith**: one Node.js process, one Express
application, one PostgreSQL database connection pool, and independently
organized service modules. The service boundaries are code and database
ownership boundaries; they are not separate processes or databases.

## Service MVC

Each domain service owns its models, controllers, routes, and OpenAPI path
definitions:

```text
src/
├── app.ts                    Express composition root and middleware
├── index.ts                  migrations, startup, and graceful shutdown
├── db/
│   ├── pool.ts               shared PostgreSQL pool
│   ├── migrate.ts            ordered migration runner
│   └── migrations/           baseline schema and versioned migrations
├── middleware/               shared HTTP middleware
├── openapi/                  aggregate OpenAPI document
└── services/
    ├── academic/
    ├── attendance/
    ├── audit/
    ├── devices/
    ├── health/
    ├── identity/
    └── sessions/
        ├── models/
        ├── controllers/
        ├── routes/
        └── *.openapi.ts
```

The Identity service owns student and staff accounts. Academic owns
departments, courses, and lecturer/course assignments. Devices owns
biometric-device bindings; Sessions owns class sessions and rotating QR
tokens; Attendance owns challenges, check-in verification, reviews, and
exceptions; Audit owns security audit records. Health provides liveness and
database-readiness probes.

All service routers are composed by `src/app.ts`; `src/index.ts` runs database
migrations before opening the HTTP listener. The services use the same
`DATABASE_URL` and pool. Service database schemas are `identity`, `academic`,
`devices`, `sessions`, `attendance`, and `audit`.

## API documentation and implementation status

Run the API in development, then open:

- Swagger UI: <http://localhost:4000/api/docs>
- OpenAPI JSON: <http://localhost:4000/api/openapi.json>

The OpenAPI document aggregates the SRS endpoint contracts. Health, department
listing, staff authentication (`POST /api/auth/login`), and staff account
creation (`POST /api/staff`) are implemented. Other documented routes are
visible with `x-implementation-status: planned` and return an explicit HTTP
501 response; they do not simulate successful writes or authentication. Do
not deploy these planned routes as production features.

Staff sign-in accepts institutional email and password for `LECTURER`,
`ADMIN`, and `SUPER_ADMIN` accounts. Incorrect credentials return the same
HTTP 401 response, while verified student credentials receive HTTP 403 and a
mobile-app sign-in instruction. Creating staff accounts requires a valid
bearer token: `ADMIN` may create `LECTURER` accounts only, while
`SUPER_ADMIN` may create any staff role. Lecturers cannot create staff
accounts; staff listing and role changes remain `SUPER_ADMIN`-only.

Staff and student password columns must contain salted scrypt hashes in the
`scrypt$16384$8$1$<salt>$<derived-key>` format produced by the Identity
service's `hashPassword` helper. Plaintext passwords and PIN fallbacks are not
accepted.

Swagger documentation is available outside production by default. In
production it remains disabled unless `SWAGGER_ENABLED=true`; if enabled, put
the documentation behind an access-control layer. Do not publish production
API documentation publicly by default.

## Database schema and migrations

The normalized baseline is
[`src/db/migrations/Database_Schema_V1.2.sql`](src/db/migrations/Database_Schema_V1.2.sql).
The versioned `001_service_schemas.js` migration reads that baseline on a new
database, places tables in service-owned PostgreSQL schemas, and preserves
tables/rows when upgrading the earlier flat `public` layout. It also aligns
session ownership with `staff_id`, adds staff activation/creation metadata and
lecturer-course assignments, and permits `SYSTEM` audit actors.

Migrations run automatically before the server starts. To run them explicitly
from this directory:

```powershell
npm run db:migrate
```

The migration is intentionally forward-only. Backups and separately reviewed
forward migrations are required for production schema changes; do not drop
service schemas as a rollback strategy.

## Initial SUPER_ADMIN bootstrap

For a database with no staff accounts, set `SUPER_ADMIN_EMAIL` and
`SUPER_ADMIN_PASSWORD` in the ignored local `.env`, then run:

```powershell
npm run db:bootstrap-super-admin
```

This explicit command creates one `SUPER_ADMIN` with the display name
`Initial Super Administrator`, hashes the password, and writes an audit event.
It refuses to create or alter an account once any staff account exists; it is
not run automatically at backend startup.

To obtain a bearer token, start the API and open <http://localhost:4000/api/docs>.
Run `POST /api/auth/login` with the bootstrap email and password, copy the
returned `access_token`, select **Authorize**, and paste the token value into
the HTTP Bearer field. Swagger adds the `Bearer` scheme when it sends protected
requests. Use that authorized session for `POST /api/staff`; rotate the
bootstrap password before production use.

## Requirements

- Node.js 20.19 or newer
- npm
- PostgreSQL 16, available locally or through the root Docker Compose file

## Run locally

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Set `DATABASE_URL` and a randomly generated `JWT_SECRET` (at least 32 bytes) in
the ignored local `.env` file. Staff access tokens are signed with HS256, expire
after 15 minutes, and are not persisted by the lecturer-web client. The API
listens on `http://localhost:4000`. `GET /api/health` is a liveness check;
`GET /api/health/ready` checks PostgreSQL readiness. The `.env.example` values
are development defaults only.

## Validate and build

```powershell
npm run typecheck
npm test
npm run build
npm start
```
