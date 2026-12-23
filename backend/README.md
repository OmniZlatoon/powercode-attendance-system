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

The OpenAPI document aggregates the SRS endpoint contracts. Health, public
department listing, role-protected department creation, student
registration/login/profile retrieval, staff authentication
(`POST /api/auth/login`), staff account creation (`POST /api/staff`), and
lecturer session creation (`POST /api/sessions`) are implemented. P3-02 also
implements student enrollment-challenge issuance, administrator device
revocation, lecturer QR-token issuance, session closure, and public QR
verification-key discovery. Device registration verifies Android hardware key
attestation or Apple App Attest evidence, binds it to the one-time student
challenge and submitted P-256 key, consumes the challenge and persists the
device plus audit event in one transaction. It fails closed with HTTP 503
until platform trust and app-identity configuration is complete; client-claimed
security levels do not activate devices. Session creation requires an active
lecturer assigned to the requested course, validates the lecture-hall
coordinates and 30–50 m radius, and restricts the configured session subnet to
the approved campus CIDRs.
Remaining unimplemented documented routes return an explicit HTTP 501 response;
they do not simulate successful writes or authentication. In particular,
attendance verification is still unimplemented and cannot create attendance
records.
Offline-sync requests to that route are first rejected unless the server-
observed client IP belongs to the configured campus CIDRs.

QR tokens use EdDSA JWS with a 20-second lifetime. Generate the private key
outside the repository and configure `QR_SIGNING_KEY_ID` and
`QR_SIGNING_PRIVATE_KEY` in the API server's secret manager; never place the
private key in mobile or web bundles. The public-key endpoint returns the
active key and keys listed in `QR_SIGNING_PREVIOUS_PUBLIC_KEYS_JSON`; retain
previous keys only long enough to verify tokens issued before rotation.

### Device attestation configuration

Device registration remains unavailable until these values are supplied in
protected API-server configuration:

- Android: `ANDROID_ATTESTATION_PACKAGE_NAME` (currently
  `com.powercode.attendance`), one or more approved
  `ANDROID_ATTESTATION_SIGNER_SHA256S_JSON` fingerprints, and the current
  Google root certificates in `ANDROID_ATTESTATION_ROOT_CERTS_JSON`.
  `ANDROID_ATTESTATION_MIN_SECURITY_LEVEL` accepts `TEE` or `STRONGBOX`;
  `TEE` accepts hardware-backed TEE or StrongBox attestations. The API checks
  Google’s attestation status list over HTTPS and fails closed if it cannot
  refresh a stale list.
- iOS: `APPLE_APP_ATTEST_TEAM_ID`, the final
  `APPLE_APP_ATTEST_BUNDLE_ID`, `APPLE_APP_ATTEST_ENVIRONMENT`,
  `APPLE_APP_ATTEST_ROOT_CERT_PEM`, and the exact accepted
  `APPLE_APP_ATTEST_ALLOWED_BUNDLE_VERSIONS_JSON` values. App Attest binds its
  proof to both the server challenge and the hash of the existing
  Secure-Enclave signing key. This verifies app/device integrity and binds the
  key; Apple App Attest does not directly attest that separate signing key.

The repository's iOS Xcode project still has a generic example bundle
identifier, and no production Team ID or Android signing-certificate
fingerprints have been provided. Configure the real identifiers and signer
fingerprints before enabling enrollment. The Android root list is the JSON
array published at <https://android.googleapis.com/attestation/root>; its
revocation status list is <https://android.googleapis.com/attestation/status>.
Keep these public trust inputs current. The Apple root certificate is published
at <https://www.apple.com/certificateauthority/Apple_App_Attestation_Root_CA.pem>.

The Android `attestation_object` is base64url-encoded JSON containing
`certificate_chain`, an ordered array of base64 DER certificates. The iOS value
is the base64url-encoded App Attest CBOR object; iOS also sends its App Attest
key identifier. Both platforms send the original 32-byte challenge and the
separately registered P-256 public key. The challenge itself is stored only as
a SHA-256 digest and can be consumed once.

### Campus Wi-Fi and trusted proxy configuration

The backend expects the verified baseline at runtime through
`CAMPUS_WIFI_BASELINE_JSON`. Its shape is:

```json
{
  "networks": [
    {
      "ssid": "<exact surveyed SSID>",
      "bssids": ["<approved access-point BSSID>"],
      "cidrs": ["<approved campus CIDR>"]
    }
  ]
}
```

Replace every placeholder with values confirmed by an authorized campus
survey or network administrator. Do not invent values, scan networks without
authorization, or commit actual SSIDs, BSSIDs, or campus ranges. Keep the JSON
in the ignored local `backend/.env` or protected deployment configuration.
Development may start without the baseline, but session creation and offline
campus-sync checks then return HTTP 503. Production startup requires the
baseline and validates its CIDRs against PostgreSQL.

The API uses Express's server-observed `request.ip` for the offline campus gate.
When deployed behind a reverse proxy, set `TRUSTED_PROXY_CIDRS` to the exact
proxy address ranges and restrict network access so clients cannot connect
directly from those ranges. Do not use a hop count or trust client-supplied
`X-Forwarded-For`; the legacy `TRUST_PROXY=true` setting without explicit
trusted CIDRs fails startup. With no trusted proxy ranges configured, forwarded
headers are ignored.

### HTTPS, security headers, and request limits

Production TLS terminates at the public reverse proxy (Caddy), which redirects
HTTP to HTTPS and serves the dashboard and API. Express does not redirect
requests: it is intended to be reachable only from the private proxy network.
In production, Helmet emits
`Strict-Transport-Security: max-age=31536000; includeSubDomains; preload` and
the other default security headers. Configure Caddy with the same HSTS policy
for dashboard/static responses, replacing any upstream HSTS value so clients
receive one consistent header. Do not enable HSTS preload or `includeSubDomains`
unless every subdomain is HTTPS-capable.

The API uses in-memory per-process rate limits over a rolling 15-minute window:

- General `/api` requests: 1,200 requests per client IP.
- Public student registration/login and staff login: 120 requests per client IP,
  in addition to the general API limit.
- `/api/health` and `/api/health/ready` are exempt so container and orchestrator
  health probes continue to work under API load.

The limits can be adjusted with `API_RATE_LIMIT_MAX` and
`AUTH_RATE_LIMIT_MAX`; both must be positive integers no greater than 1,000,000.
Responses use HTTP 429, a generic error body, standard `RateLimit` headers, and
`Retry-After`, without exposing submitted credentials or request contents.
The limiter keys requests by Express's resolved client IP, so configure only
the exact trusted proxy CIDRs described above. These defaults are designed for
the single-process pilot and campus NAT; review them against observed pilot
traffic. The in-memory store is not shared across processes or replicas, so a
multi-instance deployment must adopt a shared rate-limit store before scaling.

For temporary mobile testing, run the API locally and expose only its API port
with `ngrok http 4000`. Configure the ngrok HTTPS origin in the mobile app's
ignored `.env` file as `MOBILE_API_ORIGIN`; the mobile client appends `/api`.
`ALLOWED_ORIGINS` is a comma-separated exact-origin allowlist for browser
clients and rejects wildcards, paths, and credentials. The legacy singular
`ALLOWED_ORIGIN` setting remains supported. Native React Native requests are
not subject to browser CORS.

A tunnel makes the development API publicly reachable. Use test accounts and
non-sensitive data, keep the backend's authentication and rate limits enabled,
and set `SWAGGER_ENABLED=false` while exposing the development server if its
interactive documentation is not needed. Do not broaden trusted proxy ranges
for ngrok. Only configure `TRUSTED_PROXY_CIDRS=127.0.0.1/32,::1/128` if logs
confirm the local ngrok agent is the direct loopback peer and the campus
offline gate requires the original client address.

Student-supplied SSID/BSSID values are corroborative only; a matching claim
cannot override an off-campus server-observed IP. The presence evaluator
returns only verification flags and a verdict; it neither persists nor logs
student coordinates or raw Wi-Fi metadata. Lecture-hall coordinates and the
expected subnet are session setup data and are stored in the existing session
table.

Staff sign-in accepts institutional email and password for `LECTURER`,
`ADMIN`, and `SUPER_ADMIN` accounts. Incorrect credentials return the same
HTTP 401 response, while verified student credentials receive HTTP 403 and a
mobile-app sign-in instruction. Creating staff accounts requires a valid
bearer token: `ADMIN` may create `LECTURER` accounts only, while
`SUPER_ADMIN` may create any staff role. Lecturers cannot create staff
accounts; staff listing and role changes remain `SUPER_ADMIN`-only.

Student registration is public at `POST /api/auth/student/register`. The server
generates the matricule as `LMUI-YY-NNNN`, where `YY` is the current UTC year
and `NNNN` is an atomic annual counter; clients must not submit a matricule.
Registration requires a name, university email, password of at least 12
characters, existing department ID, and level 200, 300, 400, or 600. It returns
the generated profile but does not issue a token. Students then sign in using
either their email or matricule at `POST /api/auth/student/login`; a
student-scoped bearer token can read `GET /api/auth/student/me`. Student
credentials and tokens are not accepted by staff-only routes.

`GET /api/departments` returns `{ "data": [{ "dept_id": "...", "dept_name": "..." }] }`
without authentication for mobile student onboarding. `POST /api/departments`
requires an `ADMIN` or `SUPER_ADMIN` bearer token and a `dept_name` of 1–150
characters; it returns the new department with HTTP 201 and records an audit
event. Names are unique case-insensitively. The initial migration seeds
`SOFTWARE ENGINEERING` when it is not already present; on an empty database it
receives the first generated department ID.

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
The `002_student_matricule_counters.js` migration creates and seeds the
transaction-safe annual matricule counter from existing IDs in the
`LMUI-YY-NNNN` format. The `003_seed_software_engineering_department.js`
migration adds case-insensitive department-name uniqueness and inserts the
initial `SOFTWARE ENGINEERING` department without renumbering existing rows.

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
