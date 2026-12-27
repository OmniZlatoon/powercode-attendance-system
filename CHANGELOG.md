# Changelog

## Unreleased

### Added

- Added SUPER_ADMIN course management: `GET`, `PATCH` and `DELETE
  /api/courses/{course_id}` and `GET /api/courses/{course_id}/lecturers`.
  Changes are audited. A course that has attendance sessions cannot be
  deleted.
- Implemented `GET /api/staff` with an optional `role` filter, so a
  SUPER_ADMIN can find a lecturer's `staff_id` to assign to a course.
- Assigning a lecturer who is already assigned now returns `200` instead of
  `404`.
- Documented request and response fields for every course and assignment
  operation in Swagger UI.
- Implemented student online check-in in the mobile app: QR scanning,
  scan-time GPS and Wi-Fi evidence, a 3-second challenge timeout, a biometric
  signature over the nonce, and the server's verdict. The dashboard no longer
  shows demo attendance data.
- Implemented `GET /api/attendance/history`, which returns only the signed-in
  student's records with course name and code, newest first, without device or
  presence telemetry.
- Implemented online attendance check-in on the backend:
  `POST /api/attendance/challenges` verifies the projected EdDSA QR token with
  server time and issues a single-use 32-byte nonce, and the `ONLINE_REALTIME`
  variant of `POST /api/attendance/verify` verifies the device signature,
  evaluates GPS and Wi-Fi presence, and records attendance with its audit
  event in one transaction. Offline sync verification remains planned.
- Added a QR token verifier with key-rotation support, migration 009 for the
  challenge issue time, and `Server-Timing` on attendance responses.

- Added biometric-only student device enrollment and sign-in using
  challenge-bound device keys and server-verified proofs, without PIN/password
  fallback or remote certificate-chain attestation.
- Added SUPER_ADMIN APIs to list, inspect, and delete student accounts, and to
  list and revoke enrolled biometric devices.
- Added database migrations and API documentation for biometric login
  challenges, student administration, device revocation, and preserving
  historical device IDs in audit and attendance records.

### Fixed

- Applied the approved presence rule: a record is `REJECTED` only when GPS and
  Wi-Fi both conclusively fail; mixed results go to review.
- Normalized IPv4-mapped IPv6 source addresses before campus network checks,
  which previously could never match an IPv4 campus range.

- Improved Android biometric reliability by starting prompts on the activity
  UI thread, deferring prompt launch when fragment state is unsafe, and
  recovering once from transient prompt and local key lookup failures using
  the same unconsumed challenge.
- Kept biometric operations fail-closed: retries do not weaken proof
  verification, create replacement keys, or add credential fallback.

### Tests and documentation

- Added focused mobile and Android regression coverage for biometric login,
  device-key handling, and transient prompt failures.
- Updated API contracts, requirements traceability, the task plan, and
  biometric implementation guidance.
