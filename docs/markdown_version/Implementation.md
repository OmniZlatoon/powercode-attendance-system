# PowerCode Attendance System - Implementation Plan

## 1. Purpose and understanding of the project

This plan turns the project SRS and deployment architecture into an ordered, testable delivery roadmap. It is based on the documents in this directory and the proposed repository tree in [Repository_Structure.md](./Repository_Structure.md).

### Confirmed understanding

The project is a privacy-aware attendance system for a selected university in Buea. It has four cooperating parts:

1. **Student mobile app:** React Native and TypeScript app for account access, binding one phone to a student's hardware-backed key, scanning rotating classroom QR codes, capturing presence signals, signing attendance, and holding encrypted offline submissions.
2. **Lecturer and administrator dashboard:** React web app for managing class sessions, projecting rotating QR codes, monitoring attendance, reviewing exceptions, and administering devices.
3. **Authoritative backend:** Node.js and Express API for authentication, device registration, QR/challenge issuance, signature and presence verification, campus-gated synchronization, review decisions, and audit events.
4. **Database and deployment:** PostgreSQL 16, Docker Compose, and Caddy on a Hetzner Cloud VPS. Caddy is the public HTTPS entry point; the database is private to the Docker network.

The primary check-in flow is online-first. The app attempts a challenge request for up to three seconds, obtains a single-use server nonce when online, and requires fresh native biometric authentication to sign. If the request is unavailable or exceeds the cutoff, the app signs the server-issued QR payload locally and stores it in an encrypted queue. Queued records may upload only when both the client is on the designated campus Wi-Fi and the server sees an authorized campus source IP.

The server validates device state, signature, QR/nonce freshness and reuse, GPS geofence, Wi-Fi evidence, and the session sync window. It records `PRESENT`, `REVIEW_REQUIRED`, or `REJECTED`, while lecturers adjudicate review cases and administrators manage device revocation and audited manual exceptions. The system must never collect or store biometric templates or private signing keys.

## 2. Scope, baseline, and project decisions

### 2.1 Schedule baseline: 30 days of full effort

The **30-day accelerated baseline in the SRS is the delivery commitment** for the complete stated scope: integrated Android and iOS clients, online and campus-gated offline attendance, lecturer/admin workflows, security and performance validation, a controlled pilot with 20-40 consenting students, and project documentation.

The SRS also lists a six-sprint technical roadmap with some work windows extending to Day 60. To avoid a contradictory schedule, this plan treats those six sprints as **technical work packages that overlap and run in parallel**, not as six consecutive calendar sprints. Their Day 31-60 labels are not additional project time. Their QR/offline, iOS, review/admin, and security/pilot work is pulled into the 30-day schedule below.

| SRS checkpoint | 30-day commitment |
| --- | --- |
| By Day 5 | Requirements, security decisions, data model, and API contracts are finalized and frozen. |
| By Day 18 | Integrated prototype includes the mobile apps and native modules, QR/presence/offline services, API, and lecturer dashboard. |
| By Day 25 | Performance and security tests demonstrate the specified thresholds and rejection behavior. |
| By Day 30 | Run the controlled 20-40 participant pilot and deliver documentation and source repositories. |

This schedule assumes full-time parallel ownership across backend/data, mobile/native (Android and iOS), lecturer web, and QA/platform; rapid access to supported physical devices and campus network test conditions; and decisions, credentials, and pilot approvals available on time. Freeze the API and architecture by Day 5, integrate continuously, and defer non-SRS scope. Escalate a blocker immediately rather than silently shifting the pilot past Day 30.

### 2.2 Decisions required before implementation

Record each decision in a short architecture decision record (ADR), assign an owner, and update the SRS or repository plan where appropriate.

| Decision | Why it blocks reliable implementation | Required outcome |
| --- | --- | --- |
| QR token signing and offline verification | The SRS describes a server-signed token and also mentions HMAC/JWT. A client cannot safely verify an HMAC offline without embedding a shared signing secret in the app. | Select a standard token format and signing/key-rotation design that supports offline verification without placing a server signing secret in the client. Document claims, expiry, key identifiers, revocation behavior, and test vectors. |
| Android key attestation and iOS device assurance | Android Keystore attestation and Apple App Attest/Secure Enclave have different APIs and guarantees. | Define the evidence the server will validate on each platform, what is mandatory for the pilot, and how unsupported/failed attestation is handled. Verify feasibility with real devices. |
| Wi-Fi evidence on Android and iOS | SSID/BSSID access varies by OS version, permissions, device state, and location settings. | Spike and document which signals are obtainable on supported OS versions. Define a privacy-minimized, testable fallback; do not make BSSID a sole trust signal. |
| Course model and ownership | `course_id` is used by session requirements but no `courses` table is listed in the six core tables. | Decide whether courses are in scope, represented by an existing system, or stored in a new table; define lecturer-course ownership and foreign keys before migrations. |
| Campus network ranges and proxy trust | The IP gate depends on the university's actual egress addresses and the request path through Caddy. | Obtain approved IPv4/IPv6 CIDRs, confirm NAT behavior, and configure Express to trust only the intended reverse proxy path. Test forwarded-header handling in staging. |
| Schedule and supported-device matrix | The full scope must fit the 30-day accelerated baseline; OS and store requirements can change. | Confirm the Day 30 pilot, Android/iOS versions, physical test devices, Apple Developer access or the documented zero-budget iOS path, workstream owners, and Day 5 decision freeze. |
| MVC boundaries in the server tree | The original proposed tree omitted explicit controllers and models. | Use the agreed `backend/src/controllers/` and `backend/src/models/` folders in [Repository_Structure.md](./Repository_Structure.md); keep business logic in services and persistence concerns in models. |

## 3. Target architecture and repository conventions

Follow the proposed monorepo. Keep the server's responsibilities explicit rather than putting request handling, business rules, and SQL in route files.

```mermaid
flowchart LR
    app[React Native screens] --> client[Typed API client and app services]
    web[React lecturer/admin pages] --> client
    client --> routes[Express routes]
    routes --> middleware[Authentication, role, validation, campus gate]
    routes --> controllers[Controllers]
    controllers --> services[Domain and application services]
    services --> models[Models / repositories]
    models --> db[(PostgreSQL)]
    app --> native[Android Keystore / iOS Secure Enclave module]
    app --> queue[Encrypted local queue]
    queue -->|Campus Wi-Fi only| client
```

### Server-side MVC responsibilities

| Layer | Responsibility | Rule |
| --- | --- | --- |
| Routes | Declare method, path, middleware, and controller. | No SQL or domain decisions in route declarations. |
| Controllers | Parse/validate HTTP inputs, call services, map results and errors to HTTP responses. | Keep controllers thin; do not duplicate authorization or business rules. |
| Services | Implement attendance, identity, challenge, presence, sync-window, review, and device-lifecycle rules. | Keep domain behavior testable without Express or a live database. |
| Models/repositories | Persist and query typed domain records; enforce parameterized SQL and transaction boundaries. | Keep database access out of controllers and mobile/web views. |
| Middleware | Authentication, role/ownership checks, request validation, rate limiting, trusted-proxy handling, and campus network gate. | Fail closed on invalid identity, role, signature, and campus source. |
| Migrations | Versioned schema and constraints. | Every schema change is reviewed, applied in CI, and tested from a clean database. |

React's pages/screens are the presentation layer; typed API clients and feature services coordinate UI actions. Native biometric modules expose a narrow typed interface to TypeScript. Do not put keys, biometric policy, or signature verification in React components.

The repository scaffold now includes `backend/src/controllers/`, `backend/src/models/`, `backend/src/validators/`, and `backend/tests/`. Keep these folders aligned with the MVC responsibilities above as implementation begins.

## 4. Delivery roadmap

Each technical work package ends with a reviewable increment, passing automated checks, updated API/schema documentation, and a short demo. The six packages below overlap inside the same 30 calendar days; parallel execution is required, with API/schema freeze by Day 5 and integration completed by Day 18.

### Phase 0 - Kickoff and architecture closure (Days 1-5)

**Objective:** Remove the decisions that could invalidate later client, cryptography, or database work.

- Confirm product owner, project lead, workstream owners, reviewers, and pilot stakeholders.
- Confirm the 30-day full-effort baseline, Day 18 prototype, Day 25 test, and Day 30 pilot checkpoints.
- Close the decisions in Section 2.2; run device feasibility spikes for Android biometrics/attestation, iOS Secure Enclave/App Attest, and Wi-Fi evidence.
- Define the API contract, error envelope, role/ownership matrix, attendance status transitions, sync windows, and token claims in OpenAPI.
- Confirm consent, participant data, retention, support OS/device matrix, campus CIDRs, DNS/domain, VPS access, and store-account availability.
- Confirm the scaffolded repository tree and MVC ownership; define formatting, linting, branch, pull-request, and secret-management conventions.

**Exit gate:** Approved ADRs for token verification, cross-platform key assurance, Wi-Fi evidence, course ownership, and proxy trust; frozen initial OpenAPI/schema contracts; named owners and local build instructions.

### Sprint 1 - Workspace, data foundation, and identity skeleton (Days 1-8)

**Objective:** Create a reproducible development environment and implement the foundational data and authentication paths.

- Scaffold `mobile-app/`, `lecturer-web/`, and `backend/` according to the agreed repository tree.
- Add package scripts for lint, type-check, unit tests, and builds; add CI checks for pull requests.
- Implement Docker Compose for local PostgreSQL and backend health checks; keep development configuration separate from production.
- Create initial migrations for `users`, `biometric_devices`, `attendance_sessions`, `authentication_challenges`, `attendance_records`, and `security_audit_logs`; settle course relationships and constraints first.
- Implement account registration/login, password hashing, JWT issuance/verification, role authorization, and lecturer session ownership checks.
- Build mobile and web navigation/auth shells; define shared API types and generated or hand-maintained OpenAPI clients.

**Deliverables:** Running local stack, migration baseline, auth endpoints, role/ownership middleware, login screens, CI pipeline, API contract v1.

**Exit gate:** A clean checkout can start locally; migrations run from an empty database; student, lecturer, and admin roles are isolated; auth tests pass.

### Sprint 2 - Android biometric binding and client foundations (Days 4-18)

**Objective:** Establish a real device identity without exposing private keys or biometric data to JavaScript or the server.

- Implement the Android Kotlin TurboModule/bridge for P-256 key creation, biometric-gated signing, key invalidation detection, cancellation, and typed errors.
- Bind keys to strong biometrics only; explicitly reject device PIN/pattern/passcode fallback for attendance signing.
- Implement device enrolment challenge, public-key/attestation submission, one-active-device constraint, and admin revoke/clear lifecycle.
- Build `DeviceBind` and onboarding screens; add secure local session/token handling using an approved storage approach.
- Add fake/native test adapters for unit tests, and real-device instrumentation tests for supported Android devices.
- Prepare the signing-keystore custody and backup procedure; never commit signing keys or `.env` files.

**Deliverables:** Android native module, device registration APIs/UI, test fixtures, release-signing procedure.

**Exit gate:** Public key registration and signature verification pass on supported Android hardware; private key cannot be exported; changed biometric enrollment invalidates the device key; no PIN fallback is possible.

### Sprint 3 - Session management and online attendance vertical slice (Days 6-18)

**Objective:** Complete the first end-to-end online flow for an Android student and lecturer.

- Implement lecturer session create/close, classroom coordinates, geofence radius, campus Wi-Fi configuration, and lecturer ownership checks.
- Implement server QR issuance with 15-30 second lifetime and client projection/countdown.
- Implement QR scanning and capture of timestamped GPS/network evidence.
- Implement online challenge issuance (single-use 32-byte nonce, under-60-second expiry), biometric nonce signing, verification, uniqueness, and `PRESENT` response.
- Implement live lecturer roster and basic attendance history.
- Add trace IDs and privacy-safe logs for challenge, verification, and decisions.

**Deliverables:** Demonstrable online check-in vertical slice, session/QR screens, API and integration tests.

**Exit gate:** Healthy-network check-in completes in under 3 seconds on the agreed Android test set; duplicate attendance is prevented; expired/replayed QR, nonce, and invalid device cases are rejected; target has no raw biometric data.

### Sprint 4 - Presence decisions and offline queue (Days 8-18)

**Objective:** Implement offline signing and controlled campus synchronization.

- Implement canonical offline payload serialization and deterministic signing test vectors.
- Store signed attendance bundles in encrypted local MMKV/SQLite storage with queue state, retry behavior, idempotency, and user-visible sync status.
- Implement client connectivity/campus Wi-Fi checks and defer uploads when off-campus.
- Implement server campus IP/CIDR gate behind the verified Caddy proxy path; reject off-campus requests without consuming valid queued evidence.
- Apply status rules: valid online or campus sync within 2 hours -> `PRESENT`; valid sync from 2 to 24 hours -> `REVIEW_REQUIRED`; invalid, replayed, revoked, or later-than-24-hour submissions -> `REJECTED`.
- Test app restarts, duplicate retries, clock rollback, connectivity transitions, queue recovery, and session closure.

**Deliverables:** Offline queue, campus sync gate, decision engine, integration tests, updated operational configuration.

**Exit gate:** Offline bundle remains encrypted and queued when off-campus; reconnecting on authorized campus Wi-Fi syncs once; no replay/duplicate acceptance; all boundary times have deterministic tests.

### Sprint 5 - iOS native module and staff exception workflows (Days 6-18)

**Objective:** Reach feature parity for supported iOS devices and complete operational review/admin workflows.

- Implement Swift native key generation/signing through Secure Enclave/LocalAuthentication with biometric-only access and key invalidation behavior.
- Implement the approved iOS attestation/evidence approach and document platform-specific limitations.
- Validate camera, location, and Wi-Fi evidence permissions and behavior on the minimum supported iOS versions.
- Complete lecturer `ReviewQueue` and admin `DeviceAdmin` flows, including mandatory reason notes, device revoke/re-enrolment, and manual exception recording.
- Add server-side audit events for enrolment, failed verification, off-campus sync blocks, adjudication, revocation, and manual exceptions.
- Run cross-platform API-contract and end-to-end tests across Android and iOS.

**Deliverables:** iOS module, iOS test build, complete review/admin screens, audit trail coverage.

**Exit gate:** Supported iOS hardware passes biometric-only signing and key lifecycle tests; all manual exception and review decisions are role-checked and audited.

### Sprint 6 - Hardening, deployment, and pilot (Days 19-30)

**Objective:** Establish release confidence, deploy the pilot, and measure acceptance outcomes.

- Run the complete acceptance matrix (AT-01 through AT-10), cross-platform regression suite, load/latency checks, and security/privacy review.
- Validate threshold behavior: 3-second online timeout; 15-30-second QR lifetime; nonce under 60 seconds; 30-50 m geofence; 2-hour auto-commit and 24-hour review cutoff.
- Provision the Hetzner CX23 pilot host; configure DNS, firewall, Docker Compose, Caddy TLS, static dashboard, API, database, and APK path.
- Move production secrets to server-side secret files with restrictive permissions; replace all sample values; verify no secrets or private keys are in Git, app bundles, logs, or images.
- Run database migrations, daily encrypted backups, and a database restore drill before admitting participants.
- By Day 25, complete performance/security evidence and resolve critical findings. From Days 26-30, conduct consented pilot onboarding, provide support/incident procedures, record anonymized metrics, and collect lecturer/student feedback.
- Deliver deployment/rollback runbooks, architecture decisions, API/schema docs, test evidence, pilot report, and known limitations.

**Release gate:** All critical acceptance tests pass; no unresolved high-severity security/privacy findings; campus CIDRs and proxy trust are verified; backups restore; pilot consent and support are ready; sign-off is recorded.

## 5. Workstreams and ownership

Assign named owners at kickoff; the roles below are responsibilities, not assumptions about individual skill allocation.

| Workstream | Primary responsibilities | Key dependencies |
| --- | --- | --- |
| Backend and data | MVC boundaries, OpenAPI, auth/RBAC, migrations, transaction/idempotency logic, QR/challenge/signature/presence services, audit and campus gate. | ADRs, course model, token format, campus CIDRs. |
| Mobile and native | React Native screens/services, Android Kotlin and iOS Swift bridges, secure key lifecycle, QR camera, GPS/Wi-Fi evidence, encrypted queue and sync UX. | Native feasibility spikes, API schemas, supported device matrix. |
| Lecturer/admin web | Session management, live QR projection, roster/history, review queue, device administration, manual exceptions. | OpenAPI, role model, status transitions. |
| Quality and platform | CI, Docker Compose, test environments/devices, security/privacy checks, Caddy/VPS deployment, backups, restore, monitoring and pilot evidence. | Stable build scripts, deployment decisions, credentials and domain access. |

Use short-lived branches and pull requests. Require an issue/requirement reference, tests, migration review, and security impact check for changes affecting authentication, keys, attendance state, or network gates.

## 6. Data model and API implementation order

Implement persistence and contracts before parallel UI work. The initial schema follows the SRS:

| Entity | Core responsibility | Important constraints |
| --- | --- | --- |
| `users` | Student, lecturer, admin identities and password hashes. | Unique matricule/email as approved; role enum/check; never store plaintext passwords. |
| `biometric_devices` | Device public key, platform, assurance level, status, timestamps. | One active device per student; revoke/invalidate transitions are auditable; no private key or biometric template. |
| `attendance_sessions` | Lecturer-owned class session, venue, geofence, Wi-Fi configuration and state. | Valid coordinates/radius; only the owning lecturer may manage a session. |
| `authentication_challenges` | Online nonce and QR-token consumption/expiry state. | Single-use atomic consume; expiry; replay protection. |
| `attendance_records` | Attendance status, sync mode, verification flags, scan/record timestamps. | Unique `(student_id, session_id)`; transactionally linked to evidence; idempotent retry behavior. |
| `security_audit_logs` | Append-only security and administrative events. | No application update/delete path; include actor, outcome, reason, metadata, timestamp. |

Resolve the `course_id` relationship before Sprint 1 migrations. Use migrations and database constraints as the source of truth; do not rely solely on UI validation.

Recommended API implementation sequence:

1. `POST /api/auth/register`, `POST /api/auth/login`.
2. `POST /api/biometric/devices/challenge`, `POST /api/biometric/devices`, `DELETE /api/biometric/devices/:id`.
3. `POST /api/sessions`, `PATCH /api/sessions/:id/close`, `POST /api/sessions/:id/qr-token`.
4. `POST /api/attendance/challenges`, `POST /api/attendance/verify`, `GET /api/sessions/:id/attendance`.
5. `PATCH /api/attendance/:id/review`, `POST /api/attendance/manual-exception`.

For each endpoint define authentication, role, ownership, schema validation, rate limits, idempotency/replay behavior, expected status codes, and audit effects in OpenAPI before client implementation.

## 7. Security, privacy, and reliability controls

- **Biometrics:** Use local OS biometric prompts only. Do not capture, upload, log, or persist fingerprint templates, face images, or embeddings.
- **Keys:** Generate non-exportable P-256 keys in Android Keystore/TEE/StrongBox or Apple Secure Enclave. Keep private keys on-device; the server stores public keys and approved attestation evidence only.
- **Biometric policy:** Require fresh strong biometric confirmation for every attendance signature. Test no device PIN, pattern, or passcode fallback.
- **QR/nonces:** Define server time as authoritative; bind tokens to session and expiry; atomically consume single-use identifiers; rotate signing keys safely; test expired, altered, duplicate, and clock-rollback cases.
- **Offline data:** Encrypt the queue at rest, minimize stored location/network evidence, define retention and deletion behavior, and ensure retries do not create duplicate attendance.
- **Campus gate:** Check both client network state and server source IP. Trust only the configured proxy path; test spoofed/missing forwarded headers, IPv4/IPv6, NAT, and unauthorized networks.
- **Authorization:** Enforce role and resource ownership in the API, not only in the web/mobile UI. Require reason notes for review and manual exception actions.
- **Audit:** Record security-relevant events without secrets, tokens, biometric material, or unnecessary location detail. Restrict read access and prevent app-level mutation/deletion.
- **Secrets and supply chain:** Keep production credentials out of Git and mobile bundles; use unique generated values; restrict VPS file permissions; review dependencies and lockfiles.
- **Privacy and participant care:** Obtain informed consent, explain location/network data use and retention, restrict access to pilot records, and obtain institutional/legal approval before field evaluation.
- **Operations:** Use TLS, host firewall rules, health checks, bounded logs, encrypted backups, restore tests, and a documented rollback procedure.

## 8. Verification and acceptance gates

| Gate | Required evidence |
| --- | --- |
| Build and code quality | CI passes lint, type-check, unit tests, mobile/web builds, backend tests, migration checks, and dependency/security scans. |
| Identity and roles | AT-01 passes: student cannot use staff web/API; lecturer ownership and admin-only operations are enforced server-side. |
| Device security | AT-02 and AT-09 pass on real devices: one active device, strong biometric-only signing, key invalidation after biometric enrollment change, no key export. |
| Online attendance | AT-03 passes on the supported device/network matrix: valid QR, nonce, signature, presence signals, and `PRESENT` in under 3 seconds. |
| Offline and replay | AT-04, AT-05, AT-06, AT-07, and AT-08 pass: encrypted queue; off-campus block; campus sync outcomes by window; no replay; phone clock ignored. |
| Admin controls | AT-10 plus review/manual-exception tests pass with role checks, mandatory reasons, and immutable audit events. |
| Presence and status rules | Boundary tests cover configured 30-50 m geofences, QR/nonce expiries, session closure, 2-hour and 24-hour cutoffs, and unique attendance. |
| Deployment readiness | Staging mirrors production topology; valid TLS; no public database port; clean migrations; health checks; backup restore; rollback and incident runbooks. |
| Pilot readiness | Stakeholder sign-off, consent process, trained staff, support contact, tested release distribution, monitoring, and documented stop/rollback criteria. |

Use the SRS acceptance cases as named automated/manual tests and keep a traceability matrix mapping `FR-01`-`FR-23`, `NFR-01`-`NFR-11`, and `AT-01`-`AT-10` to code, tests, and evidence.

## 9. Risks and mitigations

| Risk | Mitigation / trigger |
| --- | --- |
| Compressed 30-day schedule slips | Assign parallel workstream owners, freeze requirements/API by Day 5, integrate continuously toward Day 18, protect Days 19-25 for verification, and escalate blockers immediately. |
| Offline QR design is not verifiable on-device | Close the token-signing ADR and test vectors before implementing QR generation or offline signing. |
| iOS/Android sensor and attestation differences | Run feasibility spikes early; keep platform-specific adapters behind a shared typed interface; document unsupported-device outcomes. |
| Campus network signals are unreliable | Validate actual SSID/BSSID/IP behavior on campus and supported devices; use layered evidence and lecturer review for borderline cases. |
| VPS is undersized or has high latency | Benchmark from Buea and against pilot concurrency; tune database/logging; define a scale-up trigger before expanding beyond the pilot. |
| Migration or backup failure | Test clean installs, upgrades, restore, and rollback in staging before production migration. |
| Signing keystore loss or exposure | Assign custody, encrypted offline backup, access control, recovery drill; never distribute through source control or chat. |
| Privacy or consent gap | Institutional review and participant consent before collecting pilot data; minimize and define retention for location and attendance records. |
| Scope creep across mobile, web, and deployment | Freeze sprint goals and API contracts; defer non-SRS features until acceptance criteria pass. |

## 10. Definition of done and project outputs

A feature is done only when its API/schema/UI behavior is documented, authorization and privacy implications are reviewed, automated tests pass, supported-device behavior is verified where relevant, and the change is merged through review.

The completed project should include:

- Source code organized according to the agreed repository/MVC structure.
- Versioned database migrations and documented seed/test data strategy.
- OpenAPI contract, architecture decisions, and requirement-to-test traceability.
- Android and iOS native modules with platform test evidence.
- Lecturer/admin and student user guides.
- CI configuration, Docker Compose deployment, Caddy configuration, and production secret-handling instructions.
- Tested backup/restore, deployment/rollback, incident, and pilot-support runbooks.
- Acceptance-test results and a pilot evaluation report using privacy-minimized metrics.

## 11. Immediate next actions

1. Confirm the 30-day full-effort baseline and Day 30 pilot with the project supervisor.
2. Assign parallel owners for backend/data, Android/iOS native, lecturer web, and QA/platform workstreams.
3. Freeze token signing, iOS/Android attestation, Wi-Fi evidence, course ownership, campus CIDRs, and API/schema contracts by Day 5.
4. Initialize the mobile, web, and backend package manifests in the scaffold; add the agreed controller/model/service boundaries.
5. Create the initial OpenAPI contract, test traceability sheet, and sprint backlog.
6. Complete Android/iOS and campus Wi-Fi feasibility spikes during Days 1-5 so the integrated prototype remains on track for Day 18.
