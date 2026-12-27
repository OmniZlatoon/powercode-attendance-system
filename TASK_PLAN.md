# PowerCode Attendance System — End-to-End Task Plan

## Purpose and authority

This plan turns the [Software Requirements Specification](docs/markdown_version/classroom_attendance_SRS.md) into an executable, dependency-ordered delivery roadmap. It is intended for developers and AI coding agents working in this repository. It identifies verified existing work, remaining work, wave outputs, and acceptance gates so implementation continues from the current state instead of repeating completed scaffolding.

The SRS is the product-requirements authority. This plan is the current delivery and sequencing authority. Existing implementation, OpenAPI contracts, migrations, tests, and package scripts are the evidence for implementation status. When those sources conflict, do not silently assume either is correct: record the discrepancy, make a requirement decision in Wave 0, and update the affected source documents and contract.

The Trello board is not present in this repository. This plan does not claim to have audited its cards. Reconcile an authorized board export or checklist with the requirement register during Wave 0; do not re-open work already demonstrated by code and tests merely because a card is stale.

## How to execute this plan

1. Work waves in dependency order. A wave is complete only when its output and every item in its Definition of Done (DoD) have evidence.
2. Before implementation, inspect the current branch, working tree, relevant code, and tests. Preserve unrelated user changes. Do not overwrite or discard local changes.
3. Break each wave into small tasks linked to SRS requirement IDs and existing tests. Keep the mapping current as requirements or APIs change.
4. Do not mark a feature complete because a screen, route, type, schema, or test fixture exists. A placeholder, mock, demo record, or HTTP `501 NOT_IMPLEMENTED` is not implemented behavior.
5. Keep API and database behavior authoritative on the server. Validate authorization, ownership, replay protection, and data integrity server-side even when the client performs matching checks.
6. Preserve privacy and fail-closed security behavior. Never commit secrets, real campus network details, production identifiers, student records, biometrics, or private keys. Do not weaken verification to make a demo or test pass.
7. Prefer focused automated tests at the layer that owns the behavior, followed by the applicable package checks. Add end-to-end and physical-device evidence where simulation alone cannot demonstrate the requirement.
8. Use forward-only, reviewed database migrations. Back up data before any production migration. Do not drop schemas or perform destructive cleanup as a shortcut.
9. External actions (tenant, cloud, DNS, store, credential, real-network, or participant operations) require approved inputs and explicit authorization; do not fabricate them.
10. At each wave exit, update this plan's status/evidence, relevant implementation documentation, and OpenAPI descriptions. Keep the original SRS unchanged unless an approved requirement decision changes it.

### Status vocabulary

- **Implemented** — behavior is present and supported by meaningful tests or verification evidence.
- **Partial** — some required behavior exists, but an integration, policy, environment, or acceptance gap remains.
- **Pending** — no production behavior is implemented; route stubs and mock/demo UI count as pending.
- **Blocked on input** — implementation or real-environment acceptance needs an institution/team-owned value or approval. Continue safe local work where possible; never invent the input.
- **Re-verify** — documentation or a prior result suggests completion, but current code/test evidence must be checked before relying on it.

## Repository baseline at plan authoring

This is a code-based snapshot, not an assertion that the SRS is fully delivered. Re-check it at the start of each wave. Do not redo the following foundations; extend them and test them against the remaining acceptance criteria.

| Area | Verified existing foundation | Remaining gap / handoff |
|---|---|---|
| Architecture and database | Express modular monolith, shared PostgreSQL pool, service-owned schemas, baseline migration and forward migration runner exist. | Verify each SRS constraint against the current schema and migration tests while implementing behavior; do not recreate the schema. |
| Student and staff identity | Student registration/login/profile and staff login, role-aware middleware, staff creation rules, student/staff separation, annual matricule counter, and explicit super-admin bootstrap exist. | Finish or verify outstanding staff listing/role management and wire staff authentication into the web application. Maintain the existing password hashing and channel separation. |
| Academic catalog | Department and course read/create APIs and lecturer-course assignment operations exist with role checks. | Connect these to staff UI and verify assignment and governance audit requirements. |
| Device security | Enrollment now uses an authenticated, one-time challenge and a server-verified P-256 proof-of-possession signature. Android/iOS native enrollment and attendance-signing methods request biometric-only authorization; Android no longer submits attestation evidence. Backend/mobile tests, typechecks, Android debug build, and connected instrumentation pass. | Interactive biometric prompt/signing acceptance, native key invalidation synchronization, recovery after process loss, iOS build/device evidence, and institution-specific distribution/release operations remain open. |
| Sessions and QR | Backend session creation/closure, ownership/course validation, EdDSA QR signing and public verification-key discovery are implemented. Signing is configuration-dependent and fails closed. | Lecturer web has no session workflow or projector screen. Roster retrieval is still a stub. EdDSA is approved and the SRS was aligned; retain the private-key-on-server/public-key-verification design. |
| Attendance and audit | Presence evaluators, campus-baseline/network helpers, schema, route contracts, and security-oriented tests exist. Offline verification has a campus-network gate. | Attendance challenge, verify, review, manual exception, and audit listing route handlers still return explicit `501`. Helper code and tests asserting `501` are not completed workflows. Implement transactionally and replace placeholder expectations with behavior tests. |
| Student mobile | Registration/sign-in/profile restoration use the API and secure token storage. New-account onboarding enrolls with a challenge-bound proof-of-possession signature. Existing accounts can query active-device state and reach enrollment from the dashboard; Android and iOS native biometric signing methods are exposed. Focused automated checks and Android build/instrumentation pass. | Interactive biometric prompt/signing acceptance remains pending. Scan/queue/history remain sample-only; attendance signing is not yet integrated with check-in, and there is no attendance submission, presence capture, campus-gated encrypted queue, or live history. |
| Lecturer/admin web | React/Vite shell and backend health indicator exist; QR rendering dependency is installed. | Current app renders only the health/status placeholder. There is no staff login, role-aware navigation, session control, live QR, roster, review queue, device/admin, audit, or course governance UI. |
| CI and local operations | CI checks backend typecheck/tests/build, web build, mobile lint/typecheck/tests/Android bundle and ARM64 debug APK, iOS simulator build, and container builds. Docker Compose provides a local PostgreSQL/API/web stack. | CI is not production deployment. No production target, release signing, secrets, campus values, or pilot authorization is configured. Add deployment only after decisions and approvals. |
| Existing local work | At authoring time, `mobile-app/src/services/api.ts` and `mobile-app/src/services/api.test.ts` have uncommitted changes for safe non-JSON response metadata. | Preserve these changes. Re-read `git status` before touching either file; do not treat them as committed or overwrite them. |

### Requirements with known discrepancies or external inputs

Resolve these in Wave 0; they are not permission to guess:

- Product owner approved the existing EdDSA/Ed25519 QR-token contract on 2026-12-24. The SRS was updated to supersede its former HMAC wording; retain the private-key-on-server/public-key-verification design.
- **Enrollment-policy decision recorded on 2026-12-25:** the product is for institutionally distributed use, entered through a QR code on the lecturer portal, and requires biometric-only user authentication without Android certificate-chain verification or Apple App Attest as device-enrollment prerequisites. No device PIN/passcode/password/pattern may replace biometrics during enrollment or attendance signing. This does not remove ordinary student account credentials or the separately authorized FR-24 administrator manual-attendance exception. The SRS/API/security-policy baseline now records this decision; retain it in implementation, tests, and assurance claims.
- Confirm institution-owned Android/iOS application identifiers, release signing, allowed versions, and distribution/management channel. A lecturer-portal QR code is an entry point, not proof of app identity; it must resolve to an institution-controlled, TLS-protected distribution flow. Validate feasible iOS organizational distribution separately—do not assume an IPA can be installed by scanning an arbitrary QR code.
- Obtain authorized campus Wi-Fi SSID/BSSID/CIDR and lecture-hall coordinates/radius through the institution. Keep values out of source control and use synthetic fixtures in tests.
- Confirm institutional privacy/legal review, consent language, data retention/deletion policy, audit access policy, pilot cohort authorization, and incident contact/process before collecting real participant data.
- Select the production host, DNS/domain, TLS/reverse-proxy topology, secret manager, backup/restore objectives, organization-managed release channels, app signing owners, and operational support owner before institutional deployment. Public app-store publication is not in scope unless separately approved.
- Confirm whether the planned pilot is a local controlled evaluation or an institution-authorized deployment; neither implies public app-store distribution.

## Waves and exit gates

### Wave 0 — Requirement reconciliation and delivery controls

**Goal:** Establish an unambiguous, traceable baseline before building workflows.

**Status:** Reconciled for the 2026-12-25 enrollment-policy change. The [SRS](docs/markdown_version/classroom_attendance_SRS.md), [API contract](docs/api-contract-draft.md), OpenAPI, and [traceability map](docs/requirements-traceability.md) now specify biometric-only local authorization, proof-of-possession enrollment, no attestation prerequisite, and the server assurance limit. Organization-owned identifiers/distribution, privacy, campus, and deployment inputs remain explicitly blocked on institutional decisions; no Trello export was available. Contract agreement is not feature completion, and unrelated planned endpoints remain `501` until their implementation waves.

**Work**

- Reconcile the SRS FR-01–FR-24, NFR-01–NFR-11, AT-01–AT-11, current OpenAPI contracts, code/tests, this plan, and any supplied Trello export.
- Create or maintain a requirement-to-implementation-to-test mapping. Label each item implemented, partial, pending, or blocked on input with evidence references.
- FR-05/FR-06 and related security/acceptance language now distinguish biometric-gated local key use from server-verifiable evidence. The SRS specifies proof-of-possession, per-operation biometric-only signing, no device-credential fallback, and the server assurance limitation.
- Device-enrollment request/response/error contracts and traceability no longer require attestation payloads or trust roots; authenticated challenges, replay/ownership checks, one-active-device policy, and audit requirements are retained.
- Lecturer-portal QR is recorded as an entry point to institution-controlled distribution, not as proof of app identity. Signed artifacts, managed installation/update paths, and Android/iOS distribution decisions remain deployment deliverables requiring institutional inputs.
- Record the approved EdDSA QR contract, per-student replay scope, presence aggregation, sync-window boundaries, manual-exception minimum evidence, student-only history route, and exact offline signature encoding. Keep platform support/security thresholds and data-retention/consent requirements blocked on their named owners with fail-closed/synthetic-data defaults.
- Confirm that SRS data names and existing database names are mapped correctly; document approved differences instead of renaming working schema speculatively.
- Record environment-specific inputs as named configuration requirements, not committed values. Define which work can proceed with synthetic configuration.
- Freeze approved API payloads/error/status semantics for device enrollment, attendance, roster/review, manual exception, history, staff governance, and audit listing before parallel client integration.

**DoD / output**

- A reviewed requirement traceability table maps every SRS FR, NFR, and acceptance test to existing evidence or a named future wave/task.
- Every known discrepancy has an explicit decision, owner, and effect on code/docs, or is marked blocked on input with a safe default.
- API contracts and authorization matrix are agreed and reflected in OpenAPI; no planned endpoint is described as working while it returns `501`.
- The revised biometric/attestation assurance boundary and institutional distribution channel are explicit in the SRS, API contract, traceability evidence, and this plan; no legacy attestation dependency is left as an unstated enrollment prerequisite.
- Trello reconciliation is attached only if an authorized export is supplied; missing board data is clearly recorded, not invented.
- No production secrets, identifiers, network values, or personal data are added to the repository.

### Wave 1 — Biometric-gated device enrollment and key lifecycle

**Requirements:** FR-05–FR-08, NFR-01–NFR-02; prerequisite for online and offline check-in.

**Status:** Implementation is in progress and not yet accepted. The enrollment policy is revised across SRS/API/OpenAPI/traceability and code now uses a challenge-bound proof-of-possession signature rather than Android Key Attestation or Apple App Attest. Android/iOS biometric-gated native enrollment/signing methods, existing-account enrollment entry, backend active-device lookup, optional server-challenge biometric sign-in, and Android local-key-index recovery have been implemented. The identity backend suite passes (**48/48**); focused mobile sign-in/recovery tests pass (**53/53**); backend/mobile typechecks and backend build pass; Android debug build passes, and the connected instrumentation suite passed (**4/4** on the Galaxy Note 8) before the final alias-scan adjustment. The updated APK has been installed. Interactive biometric-prompt/signature acceptance for sign-in and enrollment and iOS build/device checks remain unverified; key invalidation/recovery is incomplete. Do not claim that the server verifies hardware backing, app identity, or biometric enforcement without attestation.

**Work**

- [x] Revise FR-05/FR-06 and device-registration OpenAPI to remove remote platform-attestation prerequisites while retaining authenticated challenges, P-256 public keys, one-active-device enforcement, atomic consumption, retry behavior, and enrollment auditing.
- [x] Replace server-gated attestation with challenge-bound proof-of-possession. Android/iOS native enrollment methods create/use signing keys and obtain biometric-only authorization before signing; the backend verifies the transcript and never trusts client-claimed security levels.
- [x] Implement native Android/iOS attendance-signing methods with per-use biometric-only authorization. Attendance/check-in integration belongs to Wave 3; interactive prompt and physical-device acceptance remain open.
- [x] State the assurance limit explicitly: without remote attestation, the server verifies account authorization, challenge freshness, and possession of the registered private key, but cannot independently prove hardware backing, app identity, or biometric enforcement. Do not label registrations server-attested.
- [x] Retain server-side challenge ownership, expiry, replay resistance, duplicate-key checks, one-active-device enforcement, serialization, atomic rollback, same-key retry, and failure audit events; do not bypass these controls to accommodate old certificates.
- [x] Add biometric sign-in as an alternative to password sign-in: a short-lived, single-use challenge is signed by the registered key after a fresh biometric-only OS prompt; the backend verifies active-device proof, audits the result, and issues the normal student session. Preserve password login and the no-device-credential-fallback policy. The client uses the matricule to select the local key.
- [x] Repair a missing Android active-key index only by matching a candidate's public-key fingerprint to the active key ID returned by the authenticated server device lookup. Biometric login may use a sole local candidate, but server proof must succeed before the key is indexed; ambiguous keys require authenticated reconciliation.
- [x] Keep connected Android instrumentation fixtures under test-only student identifiers so test setup/cleanup cannot remove a real account's active-key preference.
- [x] Rebuild and install the current Android debug APK; run connected Android instrumentation (3/3 pass on the Galaxy Note 8).
- [ ] On a registered device, verify biometric sign-in end to end, including cancellation, unavailable/revoked key, expired/replayed challenge, and continued password sign-in. Build and validate the equivalent iOS flow on macOS/iOS hardware.
- [ ] Existing-account enrollment entry is implemented. Complete recovery after process loss, biometric changes, key invalidation, revocation, and device replacement under an identity-verification/admin policy; never silently activate another key.
- [ ] Before deployment, obtain institution-specific signed release artifacts, controlled version/update/rollback policy, TLS-hosted QR distribution, Android signer continuity, and an eligible managed/organization iOS distribution route.
- [x] Public-store publication is outside the approved delivery path unless separately approved. Organization-only distribution still requires protected signing, provenance, supported-version policy, and operator-owned release operations.

**DoD / output**

- The SRS and API contract explicitly describe local biometric-only authorization, organization distribution, the no-attestation enrollment policy, and its assurance limit; any change to FR-05/FR-06 is approved and traceable.
- Android and iOS registration bind the authenticated student's account to exactly one key only after a fresh challenge-bound proof-of-possession signature verifies. Replays, wrong challenge/account/key, expired challenge, duplicate/active device, malformed signature, and transaction failure are rejected.
- Biometric login is an optional authentication alternative: it consumes a fresh single-use challenge and only the active registered device key can produce the student session. Password login remains available; there is no device PIN/passcode fallback. The server must not claim independently verified biometric presentation or hardware backing.
- Native tests and physical-device evidence show that enrollment and every attendance signing operation invoke biometric-only cryptographic authorization; cancellation/lockout/unsupported cases fail without a PIN, passcode, pattern, password, or device-credential fallback.
- Demonstrate key non-exportability and biometric-set invalidation using platform tests. Record that local attestation does not provide server proof; never derive server trust from a client-supplied `security_level`.
- The previously rejected Galaxy Note 8 can register and perform a biometric signing test without relying on its expired attestation chain, provided it meets the revised local OS/key/biometric requirements. Failure on one device is reported with its OS/API and biometric support, not “fixed” by accepting invalid certificates.
- Existing-account enrollment, same-key retry, process-loss recovery, biometric change, key invalidation, revocation, and replacement-device recovery have explicit tested outcomes.
- The institutional QR distribution flow resolves only to approved signed/versioned artifacts over TLS; signer/update integrity and supported-device installation are tested. iOS distribution is validated through the selected institutionally supported channel.
- API/OpenAPI, database assumptions, error handling, tests, onboarding UX, and operator documentation no longer require Android certificate chains or Apple App Attest for the approved enrollment flow. Old verifier code may remain only if another approved use case requires it; it must not gate student enrollment.

### Wave 2 — Authoritative online attendance and server verification

**Requirements:** FR-13–FR-14 and FR-19–FR-20; backend prerequisite for Waves 3–4.

**Status:** Online backend implemented 2026-12-27. `POST /api/attendance/challenges` and the `ONLINE_REALTIME` variant of `POST /api/attendance/verify` are implemented behind `requireStudent`. The `OFFLINE_CAMPUS_SYNC` variant still passes the campus gate and then returns `501` until Wave 4. Backend suite passes (**446/446**), and a throwaway-PostgreSQL end-to-end run passed **22/22** checks covering the happy path, replay, retry, per-student QR scope, concurrency, session closure, and audit contents. The Wi-Fi conclusive-rejection rule is recorded as proposal D-10 pending product-owner confirmation. The client `<3s` target is not claimed; responses carry `Server-Timing` for Wave 3/7 measurement.

**Work**

- [x] Replace attendance challenge/verify `501` handlers with validation and service/model behavior using the existing database and security helpers. Offline verification remains Wave 4.
- [x] Validate signed QR token, session state, student/device ownership and active status, one-time nonce, signature, expiry, and server time. Never accept client time as authoritative.
- [x] Atomically consume the challenge/token and insert one attendance record under the uniqueness constraint; write the required audit event in the same transaction. Concurrent duplicates must not create multiple records.
- [x] Implement the approved presence verdict rules: all configured signals verified → `PRESENT`; all conclusively false → `REJECTED`; mixed or missing/inconclusive → `REVIEW_REQUIRED`. An off-campus offline-sync request remains an independent hard rejection. Keep these cases explicit and testable.
- [x] Return stable, documented errors and useful client-safe outcomes; do not leak key material, credentials, raw location, or Wi-Fi metadata in logs/errors.
- [x] Normalize IPv4-mapped IPv6 source addresses before campus CIDR checks; previously a dual-stack server could never match an IPv4 campus range.

**DoD / output**

- Online challenge and verification endpoints have no success-shaped placeholders and match the Wave 0 contract.
- Integration tests prove valid check-in, invalid signature/key/device/session/QR, expiry, replay, wrong principal, uniqueness, concurrency, and atomic rollback behavior.
- Phone clock rollback cannot alter acceptance; expired QR tokens and nonces are rejected using server-side time.
- Presence decision tests cover inside/outside/borderline geofence, valid/inconclusive/failed network evidence, and each approved status rule.
- Performance test instrumentation measures the complete server path and reports results without claiming the end-to-end `<3s` SRS target until measured through the client on a representative environment.

### Wave 3 — Real student online check-in and attendance history

**Requirements:** FR-12–FR-14, FR-21 student-visible data, NFR-06–NFR-07.

**Status:** Code complete 2026-12-27; on-device acceptance pending. `GET /api/attendance/history` is implemented (backend **460/460**, throwaway-PostgreSQL run **26/26**). The mobile app scans with VisionCamera plus `react-native-vision-camera-barcode-scanner` (VisionCamera 5 core cannot scan QR codes on Android), captures presence at scan time, runs the online check-in, and shows server history. Mobile typecheck and lint pass, and Jest passes **147/147**. The demo banner, sample queue, and sample history are removed. Still open: a native rebuild and an end-to-end run on a registered Android device, an iOS build on a Mac (deployment target raised to 15.5 for ML Kit), and the iOS Wi-Fi information entitlement (without it iOS sends no SSID/BSSID, so its records go to review).

**Work**

- [x] Replace sample scanner preview with permission-aware VisionCamera QR scanning and strict token parsing.
- [x] Capture supported scan-time location and network evidence with clear permission-denied/unavailable handling; transmit only fields allowed by the approved privacy policy. Mock-location fixes are discarded.
- [x] Add native raw-byte nonce signing (`signAttendanceNonce`) on Android and iOS. Android unit tests pass; iOS compile and device checks remain.
- [x] Wire QR → online challenge (3,000 ms abort) → biometric signature → verification → authoritative result.
- [x] Replace sample history with authenticated server-backed attendance data. Represent pending, accepted, review, rejected, and recoverable error states without inventing records.
- [x] Prevent duplicate submissions from repeated scans, navigation, retries, or lost responses; handle token expiration and interrupted biometric prompts.
- [ ] Rebuild and install the app; complete the online flow end to end on a registered Android device, including cancellation, expired QR, denied location, and a lost response. Build and run on iOS.

**DoD / output**

- A student can complete the online flow end to end on supported Android and iOS devices with a registered, active device; server and UI agree on the final status.
- Tests cover malformed/expired QR, permission denial, unavailable sensors/network, 3-second timeout/abort, biometric cancellation/failure, API errors, retry/idempotency, and session restoration.
- No demo/sample attendance records appear in the acceptance path; no attendance is claimed before the server confirms it.
- Android and iOS builds compile, mobile lint/typecheck/Jest pass, and on-device evidence records supported OS/device conditions.
- `<3s` is claimed only when measured end-to-end under documented healthy network/device conditions; report distribution and test setup, not just an average.

### Wave 4 — Encrypted offline queue and campus-gated synchronization

**Requirements:** FR-15–FR-20, NFR-03–NFR-04, NFR-08.

**Work**

- Define and implement one canonical, versioned offline payload, signature encoding, QR token identity, and server verification contract. Bind the signature to the student, device, session/token, and presence evidence.
- Persist pending records in encrypted local storage with durable queue state, safe retry/idempotency behavior, and clear user-visible status. Do not store unnecessary raw sensor data.
- Enforce the client sync gate using only authorized campus-network signals supported by the platform; make held, retryable, uploaded, rejected, and review states distinguishable.
- Implement the server campus IP/CIDR gate and authoritative window decisions: within 2 hours, 2–24 hours, after 24 hours, closed/invalid session, and replay.
- Handle process death, device reboot, clock changes, connectivity changes, partial batch failures, and server timeouts without dropping or silently duplicating entries.

**DoD / output**

- Offline check-in is signed only after the required biometric prompt and is durably encrypted before the user is told it is queued.
- Off-campus/cellular sync is held client-side and rejected server-side; tests include spoofed client network claims and direct API requests.
- Valid campus sync within the approved window becomes `PRESENT`; late valid sync becomes `REVIEW_REQUIRED`; invalid, replayed, revoked, or expired submissions are rejected with an auditable reason.
- Automated tests cover encrypted persistence, restart/retry, duplicate delivery, clock manipulation, boundary times, offline/online transitions, partial failures, and campus gate behavior.
- Android and iOS physical-device test evidence records actual campus configuration only when authorized; synthetic configuration is used in CI.

### Wave 5 — Lecturer authentication, sessions, live QR, roster, and review

**Requirements:** FR-02–FR-03, FR-09–FR-11, FR-21–FR-22, NFR-10.

**Work**

- Build staff sign-in, secure in-memory/session handling, sign-out/expiry behavior, role-aware navigation, and access-denied states in the web app. Never store staff access tokens in persistent browser storage unless an approved security design requires it.
- Replace the current health-only page with assigned-course selection, session creation, classroom parameter validation, session lifecycle, and close controls using existing backend endpoints.
- Build projector-focused rotating QR display from server-issued signed tokens, with expiry/countdown, refresh/error handling, legibility, and no client-generated trust tokens.
- Implement authenticated live roster retrieval and indicators for sync mode, presence verification, and authoritative status.
- Implement lecturer-owned review decisions with required reason notes and server-enforced ownership; prevent review of another lecturer's session.

**DoD / output**

- Lecturer can sign in, see only assigned courses/sessions, open and close a valid session, display rotating server-signed QR codes, view its roster, and adjudicate eligible records.
- Ownership and role enforcement are tested at the API boundary, not just hidden in the UI.
- Web tests cover auth/session expiry, session setup validation, QR refresh/expiry, empty/loading/error states, roster refresh, review reasons, duplicate actions, and unauthorized access.
- Accessible keyboard operation, clear projector contrast/scale, and responsive staff workflows are verified.
- No roster or review data is mock/demo data; export (if delivered) contains only authorized fields and is tested for correct session scope.

### Wave 6 — Administration, device lifecycle, academic governance, and audit

**Requirements:** FR-04, FR-23–FR-24, NFR-10.

**Work**

- [x] Implemented SUPER_ADMIN-only paginated student list/detail/delete APIs. Student deletion removes linked attendance, challenges, and device bindings transactionally, preserves immutable audit records, and retains the matricule counter.
- [x] Implemented SUPER_ADMIN device inventory and ADMIN/SUPER_ADMIN physical binding deletion; migrations 007–008 preserve historical device IDs in audit, challenge, and attendance rows.
- Replace remaining staff list/role-change and audit-list `501` handlers with role-scoped, paginated/read-safe APIs where specified. Keep append-only audit invariants and restrict sensitive metadata.
- Build administrator/super-administrator UI workflows for device inventory and verified binding deletion, invalidated-device recovery, and audited manual exception check-in.
- Build role-appropriate department/course/staff administration and lecturer-course assignment UI using the existing API; do not allow an ADMIN to promote/create privileged roles.
- Record actor, target, action, outcome, and required reason for governance, revocation, review, manual exception, and security events without storing raw biometric or unnecessary location/network data.
- Define manual exception rules and evidence required by policy; ensure manual attendance is visibly distinct from biometric verification.

**DoD / output**

- Each route and UI action has a server-side role matrix and tests for allowed and denied roles, including cross-session/student ownership.
- Physical device-binding deletion prevents subsequent signing and releases the key ID while preserving immutable historical audit/check-in IDs; replacement enrollment follows verified identity and does not create multiple active devices.
- Manual exceptions require permitted role and approved reason/evidence, create the correct record, and are auditable and distinguishable from biometric attendance.
- Audit event creation is atomic with the state change it records where required; unauthorized update/delete is impossible through application routes.
- Administration pages use real API data, handle pagination/empty/error states, and avoid exposing secrets, private keys, or unnecessary student data.

### Wave 7 — Integrated acceptance, security, accessibility, and performance verification

**Requirements:** All FR/NFR and AT-01–AT-11.

**Work**

- Maintain a runnable end-to-end acceptance suite spanning student onboarding/enrollment, staff auth/session/QR, online check-in, offline queue/sync, reviews, administration, and audit.
- Complete the SRS acceptance matrix and add adversarial cases: role/channel crossover, replay/race, token/clock tampering, direct off-campus sync, revoked/invalidated keys, duplicate attendance, and malformed inputs.
- Measure NFR targets using recorded setup, repeatable test data, and representative hardware/network. Calibrate geofence/Wi-Fi rules only with institution-approved field measurements.
- Review privacy/security logging and data flows, permissions, accessibility, localization/readability, error recovery, and dependency/build reproducibility.
- Run the repository CI checks and repair regressions caused by in-scope work. Record unrelated environmental failures separately; do not claim a green check that did not run.

**DoD / output**

- AT-01–AT-11 each has a test/evidence reference and a pass/fail/blocked result; no requirement is marked passed based only on a mock or source-code inspection.
- Security acceptance demonstrates zero accepted replay and off-campus sync in the defined test matrix, and biometric-only signing on supported physical devices without PIN fallback.
- Latency, timeout, sync-window, and geofence claims include measured methodology/results and pass the approved thresholds or are explicitly reported as unresolved.
- Backend `npm run typecheck`, `npm test`, `npm run build`; lecturer-web `npm run build`; mobile `npm run typecheck`, `npm run lint`, `npm test -- --runInBand`; Android/iOS build jobs; and `docker compose config --quiet` pass in CI or have an actionable documented blocker.
- CI status checks are made required through repository settings by an authorized maintainer; workflow YAML alone is not treated as branch protection.
- No unresolved critical/high security or privacy issues remain for the intended test stage; accepted residual risks have an owner and mitigation.

### Wave 8 — Approved deployment, pilot, and handover

**Requirements:** SRS delivery objectives, NFR-05/NFR-11, Wave 7 acceptance.

**Work**

- Only after approval, provision the chosen hosting, domain/TLS/reverse proxy, database backup/restore, monitoring, rate limits, secrets, and operational access using a documented least-privilege configuration.
- Create an institution-managed release process with protected Android/iOS signing material, versioning, artifact provenance, rollback/forward-fix procedures, and a QA distribution path. Publish the approved download or installation instructions through the lecturer-portal QR flow; do not treat the QR itself as an authenticity check. The current CI debug APK is not a production release.
- Do not publish to a public app store as part of this plan unless the institution separately approves that distribution change. Verify the chosen iOS organization-managed distribution channel and eligibility constraints before promising QR-based installation.
- Apply approved environment values through secret management. Verify startup/health, migration/backup restore, HTTPS, trusted proxy/IP behavior, and incident response without exposing private endpoints or secrets.
- Obtain participant consent, institutional approval, data-protection review, and field-test authorization before recruiting or collecting pilot data.
- Conduct the approved 20–40 person pilot only if authorized; gather minimized, consented metrics and report limitations, incidents, accessibility, latency, sync, and false-positive/negative outcomes.
- Produce operator, deployment, backup/restore, support, user, privacy, and project handover documentation. Update the implementation status and final traceability evidence.

**DoD / output**

- A named owner approves the deployment and pilot scope; all required institutional, privacy, and participant approvals are recorded before real data collection.
- Production configuration contains no committed secret; TLS, proxy trust, database persistence, backups, restore drill, monitoring, health checks, and incident contacts are verified.
- A signed release artifact is reproducible and distributed only through the approved channel; debug APKs are labeled as QA/dev artifacts.
- Lecturer-portal QR distribution resolves to the institution-controlled approved release flow, with tested signer integrity, supported-version policy, and documented Android/iOS installation steps; public app-store publication is not assumed.
- Pilot results are traceable to approved protocol and acceptance measures, contain no unnecessary personal/biometric data, and clearly distinguish measured results from design targets.
- Handover documentation enables a new maintainer to build, test, deploy, restore, operate, and support the system without relying on undocumented local knowledge.

## Requirement coverage at a glance

| SRS requirement range | Primary wave(s) | Existing work to reuse |
|---|---|---|
| FR-01–FR-04: identity, channel separation, academic governance | Wave 0 verification; Wave 5 web auth; Wave 6 remaining governance | Identity routes/middleware, student and staff auth, academic endpoints, migrations, tests |
| FR-05–FR-08: key enrollment and biometric policy | Wave 1 (policy baseline approved; implementation and acceptance in progress) | Enrollment challenge, challenge-bound proof-of-possession, existing-account status lookup, native biometric-gated P-256 enrollment/signing; legacy platform attestation is not an enrollment gate |
| FR-09–FR-11: session lifecycle and rotating QR | Wave 5 | Session create/close API, EdDSA signing/key discovery |
| FR-12–FR-14: online scan and check-in | Waves 2–3 | Presence helper code, mobile API/auth shell, native key foundation |
| FR-15–FR-18: offline queue and campus gates | Wave 4 | Campus baseline/network helpers and server-side request gate |
| FR-19–FR-20: verification, replay, presence, status | Wave 2; end-to-end verification Wave 7 | Service schemas, uniqueness constraints, security/presence helpers and test fixtures |
| FR-21–FR-22: roster and review | Waves 2 and 5 | Session contract/schema and review route contract; handlers/UI remain pending |
| FR-23–FR-24: device administration and exceptions | Wave 6 | Device revocation API foundation and audit models; complete UI/exception behavior remains pending |
| NFR-01–NFR-11 and AT-01–AT-11 | Waves 1–8; final evidence in Wave 7 | Existing focused tests and CI foundation; map each exact criterion to executable evidence |

## Completion rule

The project is complete only when Wave 8 is accepted and every in-scope SRS functional requirement, quality requirement, and acceptance test has a passing evidence reference or an explicitly approved out-of-scope/blocked disposition. A roadmap, scaffold, successful build, installed APK, or deployed health endpoint alone is not project completion.
