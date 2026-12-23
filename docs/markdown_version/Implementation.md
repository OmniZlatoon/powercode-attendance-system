# PowerCode Attendance System - Implementation Plan

## 1. Purpose and understanding of the project

This plan turns the project SRS and deployment architecture into an ordered, testable delivery roadmap. It is based on the documents in this directory and the proposed repository tree in [Repository_Structure.md](./Repository_Structure.md).

### Confirmed understanding

The project is a privacy-aware attendance system for a selected university in Buea. It has four cooperating parts:

1. **Student mobile app:** React Native and TypeScript app for student registration and login, binding one phone to a student's hardware-backed key, scanning rotating classroom QR codes, capturing presence signals, signing attendance, and holding encrypted offline submissions.
2. **Lecturer and administrator dashboard:** React web app for staff login, lecturer class-session and review workflows, administrator device and exception workflows, ADMIN/SUPER_ADMIN department creation, and Super Administrator management of staff and courses.
3. **Authoritative backend:** Node.js and Express API for authentication, device registration, QR/challenge issuance, signature and presence verification, campus-gated synchronization, review decisions, and audit events.
4. **Database and deployment:** PostgreSQL 16 with separate `students`, `staff`, `departments`, and `courses` tables plus attendance, device, challenge, and audit tables; Docker Compose and Caddy on a Hetzner Cloud VPS. Caddy is the public HTTPS entry point; the database is private to the Docker network.

The primary check-in flow is online-first. The app attempts a challenge request for up to three seconds, obtains a single-use server nonce when online, and requires fresh native biometric authentication to sign. If the request is unavailable or exceeds the cutoff, the app signs the server-issued QR payload locally and stores it in an encrypted queue. Queued records may upload only when both the client is on the designated campus Wi-Fi and the server sees an authorized campus source IP.

The server validates student/staff channel separation, staff roles and session ownership, device state, signature, QR/nonce freshness and reuse, GPS geofence, Wi-Fi evidence, and the session sync window. It records `PRESENT`, `REVIEW_REQUIRED`, or `REJECTED`, while lecturers adjudicate review cases, administrators manage devices and audited exceptions, and Super Administrators govern staff and the academic catalog. The system must never collect or store biometric templates or private signing keys.

### Current P2-03 implementation boundary

The mobile onboarding slice is integrated with the student backend API. Registration accepts the student's name, email, password, department, and level; the backend generates a unique `LMUI-YY-NNNN` matricule using a transaction-safe annual counter. Student sign-in accepts either the matricule or email, issues a student-scoped JWT, and exposes the protected `GET /api/auth/student/me` profile route. The mobile app stores the token in device-only Keychain storage and uses Zustand for session state.

The onboarding device-binding step is intentionally a **simulation**, not device enrollment. It does not call the native biometric module, create or transmit a device key, or claim a device is bound. The first dashboard's Scan QR, Sync Queue, and History content is clearly labeled sample data; attendance scanning, presence verification, and campus sync remain future integrations. The real hardware-backed binding and attendance requirements in the SRS remain in force for production.

## 2. Scope, baseline, and project decisions

### 2.1 Schedule baseline: proposal milestones and technical roadmap

The SRS presents two schedule views that must not be conflated: a **30-day accelerated proposal baseline** and a **six-sprint technical roadmap spanning Days 1-60**. The 30-day view sets the proposal milestones; the detailed implementation sequence is the six 10-day sprint windows in the SRS. The team and supervisor must confirm which schedule governs delivery and pilot commitments. Do not treat the Day 31-60 work as already completed or compress it into the first 30 days without an approved scope, staffing, and risk decision.

| SRS checkpoint | 30-day proposal baseline |
| --- | --- |
| By Day 5 | Requirements, security decisions, normalized data model, and API contracts are finalized and frozen. |
| By Day 18 | Integrated prototype includes mobile clients and native modules, QR/presence/offline services, API, and lecturer/admin dashboard. |
| By Day 25 | Performance and security tests demonstrate the specified thresholds and rejection behavior. |
| By Day 30 | Conduct the controlled 20-40 participant pilot and deliver documentation and source repositories. |

The detailed technical roadmap runs through Sprint 6 (Day 60), with Sprint 1-6 scheduled in 10-day windows. Parallel ownership across backend/data, mobile/native, lecturer web, and QA/platform remains necessary, but it does not change those published sprint dates. Confirm supported devices, campus test conditions, access, consent, and named owners early; record any approved schedule or scope adjustment rather than silently shifting milestones.

### 2.2 Decisions required before implementation

Record each decision in a short architecture decision record (ADR), assign an owner, and update the SRS or repository plan where appropriate.

| Decision | Why it blocks reliable implementation | Required outcome |
| --- | --- | --- |
| QR token signing and offline verification | The SRS describes a server-signed token and also mentions HMAC/JWT. A client cannot safely verify an HMAC offline without embedding a shared signing secret in the app. | **Selected for P3-02:** compact EdDSA JWS using an Ed25519 private key held only by the API server. Tokens carry a `kid`, issuer, audience, session ID, unique token ID, server-issued time, and 20-second expiry. `GET /api/sessions/qr-signing-keys` publishes active and explicitly retained previous public keys for verification. Retain previous public keys only for the documented token/rotation window; never expose or bundle the private key. Attendance verification must still enforce expiry, replay, and session state using server time. |
| Android key attestation and iOS device assurance | Android Keystore attestation and Apple App Attest/Secure Enclave have different APIs and guarantees. | **Selected for P3-02:** fail closed until platform-specific Android Key Attestation and Apple App Attest verification is implemented and configured. Client-declared security level or proof of key possession alone must not activate a device. Reject enrollment without verified evidence; validate trust chains/app identity and key/challenge binding before setting a device ACTIVE. Verify on supported physical devices. |
| Wi-Fi evidence on Android and iOS | SSID/BSSID access varies by OS version, permissions, device state, and location settings. | Spike and document which signals are obtainable on supported OS versions. Define a privacy-minimized, testable fallback; do not make BSSID a sole trust signal. |
| Lecturer-course assignment and ownership | The SRS defines `courses` and says lecturers select assigned courses, while `attendance_sessions` stores the owning `staff_id`; it does not define a lecturer-course assignment table or relationship. | Decide and document how course assignments are represented and enforced before implementing course selection and session creation; do not infer assignments from client input. |
| Staff account deactivation | The SRS requires Super Administrators to deactivate staff accounts, but the specified `staff` columns do not include an active/status field or deactivation timestamp. | Add and document the required state/audit representation before implementing deactivation; define how inactive accounts are rejected at login and by existing tokens. |
| Campus network ranges and proxy trust | The IP gate depends on the university's actual egress addresses and the request path through Caddy. | Obtain approved IPv4/IPv6 CIDRs, confirm NAT behavior, and configure Express to trust only the intended reverse proxy path. Test forwarded-header handling in staging. |
| Schedule and supported-device matrix | The SRS has a 30-day proposal baseline and a separate 60-day technical roadmap; OS and store requirements can also change. | Confirm which schedule governs delivery and the pilot, Android/iOS versions, physical test devices, Apple Developer access or the documented zero-budget iOS path, workstream owners, and the Day 5 decision freeze. |
| MVC boundaries in the server tree | The original proposed tree omitted explicit controllers and models. | Use the agreed `backend/src/controllers/` and `backend/src/models/` folders in [Repository_Structure.md](./Repository_Structure.md); keep business logic in services and persistence concerns in models. |

## 3. Target architecture and repository conventions

Follow the proposed monorepo. Keep the server's responsibilities explicit rather than putting request handling, business rules, and SQL in route files.

```mermaid
flowchart LR
    app[React Native screens] --> client[Typed API client and app services]
    web[React staff dashboard] --> client
    client --> routes[Express routes]
    routes --> middleware[Principal type, RBAC, validation, ownership, campus gate]
    routes --> controllers[Controllers]
    controllers --> services[Domain and application services]
    services --> models[Models / repositories]
    models --> db[(PostgreSQL: student, staff, academic, attendance, audit)]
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

Each technical work package ends with a reviewable increment, passing automated checks, updated API/schema documentation, and a short demo. The detailed roadmap follows the SRS's six 10-day sprint windows (Days 1-60). These technical dates are distinct from the 30-day proposal milestones in Section 2.1; resolve that schedule discrepancy with the project supervisor instead of assuming the sprint windows overlap.

### Phase 0 - Kickoff and architecture closure (Days 1-5)

**Objective:** Remove the decisions that could invalidate later client, cryptography, or database work.

- Confirm product owner, project lead, workstream owners, reviewers, and pilot stakeholders.
- Confirm how the 30-day proposal milestones relate to the 60-day technical roadmap and obtain approval for the governing delivery and pilot dates.
- Close the decisions in Section 2.2; run device feasibility spikes for Android biometrics/attestation, iOS Secure Enclave/App Attest, and Wi-Fi evidence.
- Define the API contract, error envelope, role/ownership matrix, attendance status transitions, sync windows, and token claims in OpenAPI.
- Confirm consent, participant data, retention, support OS/device matrix, campus CIDRs, DNS/domain, VPS access, and store-account availability.
- Confirm the scaffolded repository tree and MVC ownership; define formatting, linting, branch, pull-request, and secret-management conventions.

**Exit gate:** Approved ADRs for token verification, cross-platform key assurance, Wi-Fi evidence, lecturer-course assignment, and proxy trust; frozen initial OpenAPI/schema contracts; named owners, local build instructions, and an approved schedule baseline.

### Sprint 1 - Backend and React Native foundation (Days 1-10)

**Objective:** Establish the normalized schema, separate student/staff authentication, and reproducible client/backend foundations.

- Scaffold `mobile-app/`, `lecturer-web/`, and `backend/`; add lint, type-check, test, build, and CI workflows.
- Set up Docker Compose for local PostgreSQL and backend health checks, keeping development configuration separate from production.
- Create migrations for the nine SRS tables: `departments`, `students`, `staff`, `courses`, `biometric_devices`, `attendance_sessions`, `authentication_challenges`, `attendance_records`, and `security_audit_logs`.
- Define separate student registration/login and staff login contracts, password hashing, JWT validation, role/ownership middleware, and lecturer-course assignment representation. Student registration must use a server-generated `LMUI-YY-NNNN` matricule; the client must not choose the identity key.
- Build mobile/web authentication shells and the initial OpenAPI contract; keep schema and API types aligned with the SRS.

**Deliverables:** Running local stack, normalized migration baseline, separate student/staff auth contracts, RBAC/ownership middleware, login shells, CI pipeline, API contract v1.

**Exit gate:** A clean checkout starts locally; all nine tables migrate from an empty database; student and staff channels are isolated; role and ownership tests pass.

### Sprint 2 - Android native biometric module (Days 11-20)

**Objective:** Establish a real device identity without exposing private keys or biometric data to JavaScript or the server.

- Implement the Android Kotlin TurboModule/bridge for P-256 key creation, biometric-gated signing, key invalidation detection, cancellation, and typed errors.
- Bind keys to strong biometrics only; explicitly reject device PIN/pattern/passcode fallback for attendance signing.
- Add fake/native test adapters for unit tests and real-device instrumentation tests on supported Android devices.
- Validate the module's behavior on the minimum supported Android versions and document device/biometric limitations for Sprint 3 enrolment.
- Build the native foundations needed by `DeviceBind`; keep session/token storage in an approved secure-storage approach.
- Prepare the signing-keystore custody and backup procedure; never commit signing keys or `.env` files.

**Deliverables:** Android native module, biometric/key lifecycle test fixtures, supported-device evidence, release-signing procedure.

**Exit gate:** Public key registration and signature verification pass on supported Android hardware; private key cannot be exported; changed biometric enrollment invalidates the device key; no PIN fallback is possible.

### Sprint 3 - Device enrolment and online verification (Days 21-30)

**Objective:** Bind the student identity to a hardware-backed key and deliver the first online attendance verification path.

- Implement device enrolment challenge issuance and public-key/attestation registration bound to `matricule_number`.
- Enforce one active device per student, biometric-key invalidation handling, and administrator revocation/re-enrolment lifecycle.
- Implement server ECDSA signature verification and the single-use 32-byte challenge nonce flow.
- Connect student onboarding/device binding to the backend and add tests for active-device conflicts, invalid signatures, and revoked devices.

**Deliverables:** Student onboarding and device-enrolment flow, public-key/attestation registry, nonce service, and online signature verification.

**Exit gate:** Device enrolment is bound to the authenticated student; private keys remain non-exportable; the backend verifies valid signatures and rejects replayed challenges, invalid keys, and revoked devices.

### Sprint 4 - QR scanner, presence, and offline sync queue (Days 31-40)

**Objective:** Complete classroom QR/presence capture and controlled offline attendance synchronization.

- Implement lecturer session create/close, classroom coordinates, geofence radius, campus Wi-Fi configuration, and lecturer ownership checks.
- Implement rotating server-signed QR generation (15-30 second lifetime), projector display/countdown, and student QR scanning.
- Capture scan-time GPS and Wi-Fi evidence; implement online challenge, biometric signing, verification, and uniqueness checks.
- Implement canonical offline payload serialization and deterministic signing test vectors.
- Store signed attendance bundles in encrypted local MMKV/SQLite storage with queue state, retry behavior, idempotency, and user-visible sync status.
- Implement client connectivity/campus Wi-Fi checks and defer uploads when off-campus.
- Implement server campus IP/CIDR gate behind the verified Caddy proxy path; reject off-campus requests without consuming valid queued evidence.
- Apply status rules: valid online or campus sync within 2 hours -> `PRESENT`; valid sync from 2 to 24 hours -> `REVIEW_REQUIRED`; invalid, replayed, revoked, or later-than-24-hour submissions -> `REJECTED`.
- Test app restarts, duplicate retries, clock rollback, connectivity transitions, queue recovery, and session closure.

**Deliverables:** Offline queue, campus sync gate, decision engine, integration tests, updated operational configuration.

**Exit gate:** Offline bundle remains encrypted and queued when off-campus; reconnecting on authorized campus Wi-Fi syncs once; no replay/duplicate acceptance; all boundary times have deterministic tests.

### Sprint 5 - iOS native module, campus sync gate, and staff workflows (Days 41-50)

**Objective:** Reach feature parity for supported iOS devices and complete operational review/admin workflows.

- Implement Swift native key generation/signing through Secure Enclave/LocalAuthentication with biometric-only access and key invalidation behavior.
- Implement the approved iOS attestation/evidence approach and document platform-specific limitations.
- Validate camera, location, and Wi-Fi evidence permissions and behavior on the minimum supported iOS versions.
- Complete lecturer `ReviewQueue` and admin `DeviceAdmin` flows, including mandatory reason notes, device revoke/re-enrolment, and manual exception recording.
- Implement `SystemAdmin` workflows for Super Administrator staff, department, and course governance; enforce that ADMIN creates LECTURER accounts only, while only SUPER_ADMIN can create ADMIN or SUPER_ADMIN accounts.
- Add server-side audit events for enrolment, failed verification, off-campus sync blocks, adjudication, revocation, and manual exceptions.
- Run cross-platform API-contract and end-to-end tests across Android and iOS.

**Deliverables:** iOS module, iOS test build, complete review/admin screens, audit trail coverage.

**Exit gate:** Supported iOS hardware passes biometric-only signing and key lifecycle tests; all manual exception and review decisions are role-checked and audited.

### Sprint 6 - Security testing and pilot evaluation (Days 51-60)

**Objective:** Establish release confidence, deploy the pilot, and measure acceptance outcomes.

- Run the complete acceptance matrix (AT-01 through AT-11), cross-platform regression suite, load/latency checks, and security/privacy review.
- Validate threshold behavior: 3-second online timeout; 15-30-second QR lifetime; nonce under 60 seconds; 30-50 m geofence; 2-hour auto-commit and 24-hour review cutoff.
- Provision the Hetzner CX23 pilot host; configure DNS, firewall, Docker Compose, Caddy TLS, static dashboard, API, database, and APK path.
- Move production secrets to server-side secret files with restrictive permissions; replace all sample values; verify no secrets or private keys are in Git, app bundles, logs, or images.
- Run database migrations, daily encrypted backups, and a database restore drill before admitting participants.
- Complete performance/security evidence, resolve critical findings, and conduct the consented pilot with the approved 20-40 participant cohort. Provide support/incident procedures, record anonymized metrics, and collect lecturer/student feedback.
- Deliver deployment/rollback runbooks, architecture decisions, API/schema docs, test evidence, pilot report, and known limitations.

**Release gate:** All critical acceptance tests pass; no unresolved high-severity security/privacy findings; campus CIDRs and proxy trust are verified; backups restore; pilot consent and support are ready; sign-off is recorded.

## 5. Workstreams and ownership

Assign named owners at kickoff; the roles below are responsibilities, not assumptions about individual skill allocation.

| Workstream | Primary responsibilities | Key dependencies |
| --- | --- | --- |
| Backend and data | MVC boundaries, OpenAPI, separate student/staff authentication, staff RBAC, normalized migrations, academic catalog, transaction/idempotency logic, QR/challenge/signature/presence services, audit and campus gate. | ADRs, lecturer-course assignment model, token format, campus CIDRs. |
| Mobile and native | React Native screens/services, Android Kotlin and iOS Swift bridges, secure key lifecycle, QR camera, GPS/Wi-Fi evidence, encrypted queue and sync UX. | Native feasibility spikes, API schemas, supported device matrix. |
| Lecturer/admin web | Lecturer session management, live QR projection, roster/history and review queue; admin device/exception workflows; Super Administrator staff and academic-catalog governance. | OpenAPI, role matrix, course assignments, status transitions. |
| Quality and platform | CI, Docker Compose, test environments/devices, security/privacy checks, Caddy/VPS deployment, backups, restore, monitoring and pilot evidence. | Stable build scripts, deployment decisions, credentials and domain access. |

Use short-lived branches and pull requests. Require an issue/requirement reference, tests, migration review, and security impact check for changes affecting authentication, keys, attendance state, or network gates.

## 6. Data model and API implementation order

Implement persistence and contracts before parallel UI work. The initial schema follows the SRS:

| Entity | Core responsibility | Important constraints |
| --- | --- | --- |
| `departments` | Academic catalog: `dept_id` (PK), `dept_name`. | `dept_name` is unique and not null. |
| `students` | Student identity: `matricule_number` (PK), `fullname`, `email`, `password`, `department_id`, `level`, `created_at`. | Unique email; hashed password; `department_id` references `departments.dept_id`; `level` is an integer; never store plaintext passwords. |
| `staff` | Staff identity: `staff_id` (PK), `staff_name`, `email`, `password`, `role`, `created_at`. | Unique email; hashed password; role constrained to `LECTURER`, `ADMIN`, or `SUPER_ADMIN`. The SRS does not currently specify a persisted deactivation/status column although it requires staff deactivation; resolve before implementing that behavior. |
| `courses` | Course catalog: `course_id` (PK), `course_name`, `course_code`. | `course_code` is unique and not null; define lecturer-course assignment representation before implementing assigned-course authorization. |
| `biometric_devices` | Device record: `id` (PK), `matricule_number`, `platform`, `key_id`, `public_key_pem`, `security_level`, `status`, `created_at`, `revoked_at`. | `matricule_number` references `students.matricule_number`; at most one active device per student; revocation/invalidation is auditable; no private key or biometric template. |
| `attendance_sessions` | Session record: `id` (PK), `course_id`, `staff_id`, `room_lat`, `room_lng`, `geofence_radius_m`, `wifi_subnet`, `status`, `opened_at`, `closed_at`. | `course_id` references `courses.course_id`; `staff_id` references `staff.staff_id`; only the owning lecturer may manage the session. |
| `authentication_challenges` | Challenge record: `id` (PK), `matricule_number`, `device_id`, `session_id`, `nonce_bytes`, `qr_token_id`, `expires_at`, `consumed_at`. | Foreign keys to student, device, and session; single-use atomic consume; expiry and replay protection. |
| `attendance_records` | Attendance record: `id` (PK), `matricule_number`, `session_id`, `device_id`, `challenge_id`, `sync_mode`, `signature_verified`, `gps_verified`, `wifi_verified`, `status`, `scanned_at`, `recorded_at`. | Foreign keys to student, session, device, and challenge; unique `(matricule_number, session_id)`; idempotent retry behavior. |
| `security_audit_logs` | Audit record: `id` (PK), `actor_type`, `actor_id`, `device_id`, `event_type`, `outcome`, `reason_code`, `metadata_json`, `created_at`. | `actor_type` is `STUDENT`, `STAFF`, or `SYSTEM`; append-only with no application update/delete path. |

Use migrations and database constraints as the source of truth; do not rely solely on UI validation. Keep student and staff identities in separate tables and use the exact foreign-key and uniqueness rules in the SRS.

Recommended API implementation sequence:

1. Student identity: `POST /api/auth/student/register` (server-generated matricule), `POST /api/auth/student/login`, and protected `GET /api/auth/student/me`; staff identity: `POST /api/auth/login`.
2. Academic catalog and staff governance: `GET`/`POST /api/departments`, `GET`/`POST /api/courses`, `POST /api/staff`, `GET /api/staff`, and `PATCH /api/staff/:staff_id/role`.
3. Device binding: `POST /api/biometric/devices/challenge`, `POST /api/biometric/devices`, and `DELETE /api/biometric/devices/:id`.
4. Lecturer sessions and QR: `POST /api/sessions`, `PATCH /api/sessions/:id/close`, and `POST /api/sessions/:id/qr-token`.
5. Attendance: `POST /api/attendance/challenges`, `POST /api/attendance/verify`, and `GET /api/sessions/:id/attendance`.
6. Review and exceptions: `PATCH /api/attendance/:id/review` and `POST /api/attendance/manual-exception`.

Enforce the SRS staff-creation matrix: ADMIN may create LECTURER accounts only; SUPER_ADMIN may create LECTURER, ADMIN, or SUPER_ADMIN accounts; lecturers cannot create staff accounts. ADMIN and SUPER_ADMIN may create departments; only SUPER_ADMIN may list/manage staff roles or create courses. Department names are unique case-insensitively, creation is audited, and the initial `SOFTWARE ENGINEERING` department is seeded by migration for mobile onboarding. For every endpoint, define authentication, role, ownership, schema validation, rate limits, idempotency/replay behavior, expected status codes, and audit effects in OpenAPI before client implementation.

## 7. Security, privacy, and reliability controls

- **Biometrics:** Use local OS biometric prompts only. Do not capture, upload, log, or persist fingerprint templates, face images, or embeddings.
- **Keys:** Generate non-exportable P-256 keys in Android Keystore/TEE/StrongBox or Apple Secure Enclave. Keep private keys on-device; the server stores public keys and approved attestation evidence only.
- **Biometric policy:** Require fresh strong biometric confirmation for every attendance signature. Test no device PIN, pattern, or passcode fallback.
- **Identity and RBAC:** Keep student and staff authentication/table boundaries separate. Enforce role and resource ownership on the backend: lecturers manage only their own sessions and cannot create staff accounts; ADMIN may create LECTURER accounts and departments; SUPER_ADMIN may create any staff role, departments, and courses.
- **Initial staff provisioning:** Create the first SUPER_ADMIN through an explicit, one-time bootstrap that refuses to run when staff already exist; hash the password, audit the action, and source credentials from ignored local configuration or a secret manager. Never bootstrap automatically at server startup or commit credentials.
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
| Identity and roles | AT-01 and AT-11 pass: student/staff channels are isolated; lecturer ownership and the ADMIN/SUPER_ADMIN staff and academic-catalog permissions are enforced server-side. |
| Device security | AT-02 and AT-09 pass on real devices: one active device, strong biometric-only signing, key invalidation after biometric enrollment change, no key export. |
| Online attendance | AT-03 passes on the supported device/network matrix: valid QR, nonce, signature, presence signals, and `PRESENT` in under 3 seconds. |
| Offline and replay | AT-04, AT-05, AT-06, AT-07, and AT-08 pass: encrypted queue; off-campus block; campus sync outcomes by window; no replay; phone clock ignored. |
| Admin controls | AT-10 and AT-11 plus review/manual-exception tests pass with role checks, mandatory reasons, and immutable audit events. |
| Presence and status rules | Boundary tests cover configured 30-50 m geofences, QR/nonce expiries, session closure, 2-hour and 24-hour cutoffs, and unique attendance. |
| Deployment readiness | Staging mirrors production topology; valid TLS; no public database port; clean migrations; health checks; backup restore; rollback and incident runbooks. |
| Pilot readiness | Stakeholder sign-off, consent process, trained staff, support contact, tested release distribution, monitoring, and documented stop/rollback criteria. |

Use the SRS acceptance cases as named automated/manual tests and keep a traceability matrix mapping `FR-01`-`FR-24`, `NFR-01`-`NFR-11`, and `AT-01`-`AT-11` to code, tests, and evidence.

## 9. Risks and mitigations

| Risk | Mitigation / trigger |
| --- | --- |
| 30-day proposal baseline conflicts with 60-day technical roadmap | Obtain supervisor approval for the governing delivery/pilot schedule; keep the six SRS sprint windows explicit and record any approved scope, staffing, or schedule changes. |
| Staff/course governance is broader than the initial identity skeleton | Implement separate student/staff principals, the exact staff-creation role matrix, academic catalog authorization, and lecturer-course assignment checks before exposing web controls. |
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

1. Reconcile the SRS's 30-day proposal milestones with its 60-day six-sprint technical roadmap; obtain approval for the governing delivery and pilot dates.
2. Assign parallel owners for backend/data, Android/iOS native, lecturer/admin web, and QA/platform workstreams.
3. Freeze token signing, iOS/Android attestation, Wi-Fi evidence, lecturer-course assignment, campus CIDRs, and API/schema contracts by Day 5.
4. Initialize the mobile, web, and backend package manifests; implement the agreed MVC boundaries and normalized nine-table schema.
5. Create the OpenAPI contract and test traceability for separate student/staff authentication, staff-creation RBAC, department/course governance, and attendance workflows.
6. Complete Android/iOS and campus Wi-Fi feasibility spikes during Days 1-5; record supported-device constraints and the approved schedule decisions.
