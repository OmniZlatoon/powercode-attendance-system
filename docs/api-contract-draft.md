# Attendance API Contract - Approved Wave 0 Baseline

**Status:** Approved contract baseline, revised 25 December 2026. This is not an implementation claim for routes still marked planned. The online attendance challenge and verification (Wave 2) and student attendance history (Wave 3) are implemented. Offline-sync verification, roster, review, manual-exception, staff-list/role-update, and audit-list handlers remain `501 NOT_IMPLEMENTED` until their implementation waves.

**Authority:** The SRS defines product behavior. This contract records the approved wire baseline. Keep OpenAPI, clients, and implementations aligned with it; change it through reviewed API-contract updates.

## Conventions

- Keep the existing `/api` prefix; do not introduce a new versioned path for the pilot.
- Requests and responses use JSON over HTTPS. Authenticated operations use bearer tokens and enforce the documented role on the server.
- Database `BIGINT` identifiers are decimal strings on the wire to avoid JavaScript integer precision loss.
- Timestamps are RFC 3339 date-time strings in UTC.
- Error shape is `{ "error": { "code": "...", "message": "..." } }`. Error messages must not disclose secrets, raw telemetry, or internal verification details.
- List pagination uses `limit` (default 50, maximum 100) and `offset` (default 0); responses include `items` and `{ "limit", "offset", "has_more" }`.
- Do not return or persist raw GPS coordinates, SSID, BSSID, gateway IP, biometric evidence, or private-key material in attendance, roster, history, or audit responses. Transient presence evidence is submitted only for server-side evaluation.
- Device enrollment uses no Android attestation certificate chain or Apple App Attest object. The server's assurance is account authorization, a live one-time challenge, and cryptographic proof of possession of the submitted P-256 private key. It does not independently prove hardware backing or biometric enforcement.

## Student biometric sign-in

### `POST /api/auth/student/biometric/challenge` — Public

Request: `{ "matricule_number": "LMUI-YY-NNNN" }`. The response is `201` with `{ "challenge_id": "<UUID>", "challenge": "<base64url 32-byte random value>", "expires_at": "<UTC timestamp>" }` and `Cache-Control: no-store`. The server stores only the challenge SHA-256 digest, binds a stored challenge to the currently active device key, and allows one use within five minutes. When there is no active key, the endpoint returns the same response shape with an unstored challenge; a later login attempt fails with the same generic authentication error as other invalid proofs. This avoids exposing device-registration state in the response. Requests are covered by the authentication rate limit.

### `POST /api/auth/student/biometric/login` — Public

Request:

```json
{
  "matricule_number": "LMUI-YY-NNNN",
  "challenge_id": "<UUID>",
  "challenge": "<base64url 32-byte challenge>",
  "proof_signature": "<base64 ASN.1 DER ECDSA P-256 signature>"
}
```

After receiving a challenge, the native app selects the local key using the matricule and requires a fresh biometric-only OS prompt with no device-credential fallback. The app signs the exact UTF-8 transcript below using ECDSA/SHA-256:

```text
powercode-attendance:student-biometric-login:v1\n<lowercase-challenge-id>\n<base64url-challenge>\n<uppercase-matricule>
```

The backend verifies that the challenge is unexpired, unused, bound to this matricule's currently `ACTIVE` device key, and matches the stored challenge digest. It consumes the challenge and audits success or invalid proof without storing the signature or challenge. A valid proof returns the same `{ "access_token", "token_type": "Bearer", "expires_in", "student" }` session shape as password login with `Cache-Control: no-store`; malformed input returns `400`, and server-side missing/inactive device, invalid proof, unknown/expired/replayed challenge, or revoked device returns a generic `401` response. If the native app has no usable local key, it fails locally with an actionable error and does not submit a signature. Authentication rate limits apply. Password sign-in remains available.

The server verifies account/challenge binding and possession of the active private key only. It does not independently attest the client app, hardware backing, or biometric enforcement. Biometric sign-in is therefore a password alternative backed by the device's local biometric-gated key, not a server-verifiable claim that a biometric was presented. The mobile flow currently requires a matricule, because that identifier selects the registered local key.

## Device enrollment operations

### `GET /api/biometric/devices/me` — Student

Returns `{ "device": null }` if the authenticated student has no active device, otherwise `{ "device": { "id", "platform", "key_id", "status": "ACTIVE" } }`. The student identity is always derived from the bearer token. Responses use `Cache-Control: no-store`. This read enables existing accounts to discover whether enrollment is needed; it returns no attestation data, private material, or biometric data.

### `POST /api/biometric/devices/challenge` — Student

Request body must be empty. `201` returns `{ "challenge_id": "<UUID>", "challenge": "<base64url 32-byte random value>", "expires_at": "<UTC timestamp>" }`. The server binds the challenge to the authenticated student, stores only its SHA-256 digest, expires it after five minutes, and permits one use. A student with an active device receives `409 DEVICE_ALREADY_REGISTERED`.

### `POST /api/biometric/devices` — Student

The native app creates/loads its non-exportable P-256 signing key, presents a fresh biometric-only OS authentication prompt with no device-credential fallback, and signs this exact UTF-8 transcript using ECDSA/SHA-256:

```text
powercode-attendance:device-enrollment:v1\n<lowercase-challenge-id>\n<base64url-challenge>\n<lowercase-64-character-key-id>
```

Request:

```json
{
  "challenge_id": "<UUID>",
  "challenge": "<base64url 32-byte challenge>",
  "platform": "ANDROID",
  "key_id": "<lowercase SHA-256 hex of public_key DER>",
  "public_key_format": "SPKI_DER_BASE64",
  "public_key": "<base64 SubjectPublicKeyInfo DER>",
  "proof_signature": "<base64 ASN.1 DER ECDSA signature>"
}
```

`platform` is `ANDROID` or `IOS`. The server validates the P-256 key/key ID, verifies the signature with the submitted public key, validates student/challenge ownership and freshness, atomically consumes the challenge and inserts the single active device, and appends an enrollment audit event. `201` returns `{ "device": { "id", "platform", "key_id", "status": "ACTIVE", "security_level": null } }`; a retry of the same active key with a valid challenge proof returns `200`. Errors include `400 INVALID_DEVICE_REGISTRATION`, `401 AUTHENTICATION_REQUIRED`, `409 DEVICE_CHALLENGE_INVALID` / `DEVICE_ALREADY_REGISTERED` / `DEVICE_REGISTRATION_CONFLICT`, and `422 DEVICE_PROOF_INVALID`. Invalid proof and challenge attempts are audit-logged without storing the signature or challenge.

No client-provided `security_level` or attestation field is accepted. The database's legacy attestation columns remain null and are not part of this contract. The proof proves possession of the key corresponding to the supplied public key, not that the key is hardware-backed or locally protected by biometrics; those controls are enforced by the supported native OS implementation and cannot be independently attested by this server.

### `GET /api/biometric/devices` — SUPER_ADMIN

Returns `{ "devices": [...] }` with active bindings first. Each item contains `id`, `matricule_number`, `fullname`, `platform`, `status`, `created_at`, and `revoked_at`; it does not expose `key_id`, public-key material, or biometric data. The response uses `Cache-Control: no-store`.

### `DELETE /api/biometric/devices/{id}` — ADMIN or SUPER_ADMIN

Physically deletes the device binding, regardless of its current status, so the key ID is no longer reserved. In the same statement, outstanding attendance challenges for that device are marked consumed, and a `DEVICE_REVOKED` audit event is appended. The audit table remains append-only; its numeric `device_id` is a historical identifier and intentionally has no foreign key to the live device table. Returns `200` with `{ "device": { "id": "<decimal string>", "deleted": true, "invalidated_attendance_challenges": 0 } }`; the count reports how many unconsumed attendance challenges were invalidated. An unknown ID returns `404 DEVICE_NOT_FOUND`. Device listing no longer includes deleted bindings.

## Student account administration

All three operations require a `SUPER_ADMIN` bearer token. Responses use `Cache-Control: no-store`; password hashes and credentials are never returned.

### `GET /api/students?limit=50&offset=0`

Returns `{ "items": [student summary], "pagination": { "limit", "offset", "has_more" } }`. `limit` is 1–100 (default 50), and `offset` is a non-negative integer (default 0). A summary contains the matricule, name, email, department ID/name, level, and creation timestamp.

### `GET /api/students/{matricule_number}`

Returns `{ "student": student summary }`. Invalid matricules return `400 INVALID_MATRICULE`; unknown accounts return `404 STUDENT_NOT_FOUND`.

### `DELETE /api/students/{matricule_number}`

Atomically deletes the student account, biometric bindings, enrollment and authentication challenges, and attendance records. Immutable audit events are preserved, including a `STUDENT_ACCOUNT_DELETED` event attributed to the acting SUPER_ADMIN; historical student actor IDs and deleted device IDs remain audit values, not live foreign-key references. The annual matricule counter is retained to prevent identifier reuse.

Success returns `{ "student": { "matricule_number", "deleted": true, "deleted_records": { "devices", "enrollment_challenges", "biometric_login_challenges", "attendance_challenges", "attendance_records" } } }`. Invalid matricules return `400 INVALID_MATRICULE`; unknown accounts return `404 STUDENT_NOT_FOUND`. All deletes and the audit event commit or roll back together.

## Approved operations

### `POST /api/attendance/challenges` — Student

Request: `{ "qr_token": "<projected EdDSA JWT>" }`.

`201` response: `{ "challenge_id": "<decimal id>", "nonce": "<base64url 32-byte nonce>", "expires_at": "<UTC timestamp>" }`. The mobile app decodes the nonce and signs those exact bytes with its enrolled P-256 key. The server binds the challenge to the authenticated student, active device, session, and validated QR token. **Implemented 2026-12-27.** The nonce expires 45 seconds after issue. A retry with the same QR token before the challenge is consumed replaces the nonce on the same challenge row, so a lost response does not lock the student out; the earlier nonce stops working. Errors: `400 INVALID_ATTENDANCE_CHALLENGE` or `400 INVALID_QR_TOKEN`, `401` missing/invalid student token, `403 STUDENT_ACCESS_REQUIRED` or `403 ACTIVE_DEVICE_REQUIRED`, `404 SESSION_NOT_FOUND`, `409 QR_TOKEN_EXPIRED`, `409 QR_TOKEN_ALREADY_USED`, `409 SESSION_NOT_OPEN`, `409 ATTENDANCE_ALREADY_RECORDED`, `429` rate limit, `503 QR_SIGNING_UNAVAILABLE`. Invalid-signature, expired, and replayed QR tokens and inactive devices are audit-logged. Responses carry `Server-Timing: app;dur=<ms>`.

### `POST /api/attendance/verify` — Student

**`ONLINE_REALTIME` implemented 2026-12-27; `OFFLINE_CAMPUS_SYNC` returns `501` until Wave 4.** Online errors: `401 INVALID_ATTENDANCE_SIGNATURE`, `403 ACTIVE_DEVICE_REQUIRED`, `404 CHALLENGE_NOT_FOUND`, `409 CHALLENGE_ALREADY_USED`, `409 CHALLENGE_EXPIRED`, `409 SESSION_NOT_OPEN`, `409 ATTENDANCE_ALREADY_RECORDED`, plus `400` codes for malformed input. Every rejection after the challenge is found consumes it and is audit-logged in the same transaction. The Wi-Fi signal is verified only when the server-observed source IP is inside an address range of a network linked to the session's hall (or the stored `wifi_subnet` of a session opened before halls) and the reported SSID/BSSID pair belongs to one of those networks (see traceability D-10 and D-11). `scanned_at` is the server time the challenge was issued.

The request is a discriminated union on `sync_mode`. Both variants carry `gps` and `wifi` evidence objects or `null` when unavailable. GPS contains `latitude`, `longitude`, and nullable `accuracyM`; Wi-Fi contains `connected`, nullable `ssid`, and nullable `bssid`. Missing or inconclusive evidence is evaluated as `REVIEW_REQUIRED`, not silently treated as success. Raw Wi-Fi identifiers are transient inputs, not stored fields.

Online request:

```json
{
  "sync_mode": "ONLINE_REALTIME",
  "challenge_id": "44",
  "signature": "<base64 ASN.1 DER ECDSA P-256 signature over decoded nonce bytes>",
  "gps": { "latitude": 4.156, "longitude": 9.231, "accuracyM": 8 },
  "wifi": { "connected": true, "ssid": "campus-network", "bssid": "02:11:22:33:44:55" }
}
```

Offline request:

```json
{
  "sync_mode": "OFFLINE_CAMPUS_SYNC",
  "qr_token": "<projected EdDSA JWT>",
  "device_key_id": "<active biometric_devices.id as a positive decimal string>",
  "signed_payload": "<exact UTF-8 payload defined by SRS FR-16>",
  "signature": "<base64 ASN.1 DER ECDSA P-256 signature over signed_payload>",
  "gps": { "latitude": 4.156, "longitude": 9.231, "accuracyM": 8 },
  "wifi": { "connected": true, "ssid": "campus-network", "bssid": "02:11:22:33:44:55" }
}
```

`201` response: `{ "attendance": { "id", "session_id", "sync_mode", "status", "signature_verified", "gps_verified", "wifi_verified", "scanned_at", "recorded_at" } }`. A recorded decision may be `PRESENT`, `REVIEW_REQUIRED`, or `REJECTED`. A cryptographically valid campus submission received more than 24 hours after session closure creates an audited `REJECTED` row. Invalid signatures and replays are audit-logged and return non-2xx without an attendance row. Errors: `400` malformed input/evidence, `401` invalid authentication/signature, `403` role or campus-network restriction, `404` unknown challenge/session, `409` replay/duplicate, `501` not implemented, `503` missing campus network configuration.

### `GET /api/sessions/{id}/attendance` — Owning lecturer, ADMIN, SUPER_ADMIN

Query: `limit`, `offset`. Response: `{ "items": [ attendance record joined with matricule_number, fullname, dept_name, level ], "pagination": { "limit", "offset", "has_more" } }`. Return only the fields needed by the roster/review UI; exclude raw presence telemetry and audit metadata. Errors: `400` invalid ID/pagination, `401` unauthenticated, `403` not owner/authorized administrator, `404` session not found, `501` not implemented.

### `PATCH /api/attendance/{id}/review` — Owning lecturer

Request: `{ "decision": "PRESENT" | "REJECTED", "reason": "<non-empty note>" }`. `200` response uses the attendance response above with the updated status. The server verifies session ownership and that the record is awaiting review, then records the reason and decision in the append-only audit log. Errors: `400` invalid decision/reason, `401` unauthenticated, `403` not owner, `404` record not found, `409` not reviewable, `501` not implemented.

### `POST /api/attendance/manual-exception` — ADMIN, SUPER_ADMIN

Request: `{ "matricule_number": "...", "session_id": "<decimal id>", "reason": "<non-empty explanation>" }`. The acting staff member is derived from the authenticated principal, not accepted from the client. The administrator must check the student's university ID in person. The distinct record uses `MANUAL_EXCEPTION`; the action and reason are audited. Do not collect/upload identity-document images or biometric evidence. `201` response uses the attendance response above. Errors: `400` invalid fields/reason, `401` unauthenticated, `403` insufficient role, `404` student/session not found, `409` a record already exists for the student/session, `501` not implemented.

### `GET /api/attendance/history` — Student, caller-scoped

Query: `limit`, `offset`. The server derives the student from the bearer token; clients cannot request another student's history. Response: `{ "items": [ attendance record joined with course_name and course_code ], "pagination": { "limit", "offset", "has_more" } }`. Records are ordered newest first (`recorded_at DESC, id DESC`); `limit` is 1–100 (default 50) and `offset` is 0 or more (default 0). Do not include raw presence telemetry, device IDs, or audit metadata. Errors: `400 INVALID_PAGINATION`, `401` unauthenticated, `403 STUDENT_ACCESS_REQUIRED` for staff tokens. **Implemented (Wave 3).**

### Lecture halls and campus Wi-Fi — ADMIN, SUPER_ADMIN (hall list: lecturers too)

Halls and approved networks are stored in the database and linked many-to-many: a hall can be served by any number of networks and a network can serve any number of halls. **Implemented.** Every create, update, delete, link and unlink is audited; audit metadata records IDs and counts, not network identifiers.

| Operation | Access | Request | `2xx` response | Errors |
|---|---|---|---|---|
| `GET /api/wifi-configs` | ADMIN, SUPER_ADMIN | — | `200 { "data": [WifiConfig] }` | `401`, `403` |
| `POST /api/wifi-configs` | ADMIN, SUPER_ADMIN | `{ "ssid", "bssids": [..], "cidrs": [..], "is_active"? }` | `201 { "wifi_config": WifiConfig }` | `400 INVALID_REQUEST`/`INVALID_CIDR`, `409 BSSID_ALREADY_CONFIGURED` |
| `GET`/`PATCH`/`DELETE /api/wifi-configs/{wifi_config_id}` | ADMIN, SUPER_ADMIN | PATCH: any field | `200`; DELETE also returns `removed_hall_links` | `400`, `404 WIFI_CONFIG_NOT_FOUND`, `409` |
| `GET /api/lecture-halls` | LECTURER, ADMIN, SUPER_ADMIN | — | Lecturer: active `{ id, hall_name, geofence_radius_m }`; admins: full `LectureHall` | `401`, `403` |
| `POST /api/lecture-halls` | ADMIN, SUPER_ADMIN | `{ "hall_name", "latitude", "longitude", "geofence_radius_m": 10–50, "is_active"?, "wifi_config_ids"? }` | `201 { "lecture_hall": LectureHall }` | `400`, `409 LECTURE_HALL_NAME_EXISTS`, `422 WIFI_CONFIG_NOT_FOUND` |
| `GET`/`PATCH`/`DELETE /api/lecture-halls/{hall_id}` | ADMIN, SUPER_ADMIN | PATCH: any field | `200`; DELETE also returns `removed_network_links` | `400`, `404 LECTURE_HALL_NOT_FOUND`, `409 LECTURE_HALL_NAME_EXISTS`/`LECTURE_HALL_HAS_SESSIONS` |
| `POST`/`DELETE /api/lecture-halls/{hall_id}/networks/{wifi_config_id}` | ADMIN, SUPER_ADMIN | — | POST `201` new or `200` existing; DELETE `200` | `400`, `404 HALL_OR_WIFI_CONFIG_NOT_FOUND`/`LINK_NOT_FOUND` |

`WifiConfig` is `{ id, ssid, bssids, cidrs, is_active, lecture_hall_ids, created_at, updated_at }`. `LectureHall` is `{ id, hall_name, latitude, longitude, geofence_radius_m, is_active, networks: [{ id, ssid, is_active }], created_at, updated_at }`. SSIDs are trimmed (1–32 bytes); BSSIDs are lower-cased and belong to one config only; ranges must be network addresses with a non-zero prefix. Coordinates are stored to 6 decimals. A hall used by any session cannot be deleted; set `is_active` to `false` instead.

### `POST /api/sessions` — Lecturer

Request: `{ "course_id", "hall_id" }`; any other field is refused with `400 INVALID_SESSION_INPUT`. The lecturer must be an active lecturer assigned to the course (`403 COURSE_ASSIGNMENT_REQUIRED`) and the hall must be active (`404 LECTURE_HALL_NOT_FOUND`). The server copies the hall's centre and radius into `room_lat`, `room_lng` and `geofence_radius_m`; later hall edits do not change an opened session. `201 { "session": { id, course_id, staff_id, hall_id, hall_name, room_lat, room_lng, geofence_radius_m, wifi_subnet: null, status } }`.

Presence for hall-based sessions (decision D-11): location is `true` when the Haversine distance from the scan-time fix to the hall centre is at most the radius and `false` otherwise; the reported accuracy is not used; a missing fix is unknown. Wi-Fi is checked against the active networks linked to the hall at check-in time; a hall with no linked network gives unknown Wi-Fi.

### Course management and lecturer assignment — SUPER_ADMIN (reads: ADMIN too)

A course is ready for attendance once it exists and an active lecturer is assigned to it. The assigned lecturer then opens sessions with `POST /api/sessions`. **Implemented.**

| Operation | Access | Request | `2xx` response | Errors |
|---|---|---|---|---|
| `GET /api/courses` | Staff or student | — | `200 { "data": [Course] }` | `401` |
| `POST /api/courses` | SUPER_ADMIN | `{ "course_name": 1–200 chars, "course_code": 1–20 chars }` | `201 { "course": Course }` | `400 INVALID_REQUEST`, `409 COURSE_CODE_ALREADY_EXISTS` |
| `GET /api/courses/{course_id}` | ADMIN, SUPER_ADMIN | — | `200 { "course": Course + "lecturers": [CourseLecturer] }` | `400 INVALID_COURSE_ID`, `404 COURSE_NOT_FOUND` |
| `PATCH /api/courses/{course_id}` | SUPER_ADMIN | At least one of `course_name`, `course_code` | `200 { "course": Course }` | `400`, `404 COURSE_NOT_FOUND`, `409 COURSE_CODE_ALREADY_EXISTS` |
| `DELETE /api/courses/{course_id}` | SUPER_ADMIN | — | `200 { "course": Course, "removed_assignments": n }` | `400`, `404 COURSE_NOT_FOUND`, `409 COURSE_HAS_SESSIONS` |
| `GET /api/courses/{course_id}/lecturers` | ADMIN, SUPER_ADMIN | — | `200 { "course_id", "lecturers": [CourseLecturer] }` | `400`, `404 COURSE_NOT_FOUND` |
| `POST /api/courses/{course_id}/lecturers/{staff_id}` | SUPER_ADMIN | — | `201` created or `200` already assigned: `{ "assignment": { "staff_id", "course_id" } }` | `400`, `404 LECTURER_OR_COURSE_NOT_FOUND` (also for an inactive or non-lecturer account) |
| `DELETE /api/courses/{course_id}/lecturers/{staff_id}` | SUPER_ADMIN | — | `200 { "assignment": { "staff_id", "course_id" } }` | `400`, `404 ASSIGNMENT_NOT_FOUND` |

`Course` is `{ "course_id", "course_name", "course_code" }`. `CourseLecturer` is `{ "staff_id", "staff_name", "email", "is_active", "assigned_at" }`. IDs are positive decimal strings. Names are trimmed. Codes are trimmed, upper-cased and unique regardless of case. Every create, update, delete, assignment and removal is written to the audit log. Deleting a course also removes its lecturer assignments. A course that has ever had an attendance session cannot be deleted, so its attendance records stay attributable.

### `GET /api/staff` — SUPER_ADMIN

Query: `limit`, `offset`, optional `role` (`LECTURER`, `ADMIN` or `SUPER_ADMIN`). Results are ordered by name. **Implemented.** Response: `{ "items": [ { "staff_id", "staff_name", "email", "role", "is_active", "created_at" } ], "pagination": { "limit", "offset", "has_more" } }`. Never return password hashes or authentication material. Errors: `400 INVALID_PAGINATION` or `INVALID_STAFF_ROLE`, `401` unauthenticated, `403` insufficient role.

### `PATCH /api/staff/{staff_id}/role` — SUPER_ADMIN

Request: `{ "role": "LECTURER" | "ADMIN" | "SUPER_ADMIN" }`. Response: `{ "staff": { "staff_id", "staff_name", "email", "role", "is_active", "created_at" } }`. The update is audit-logged. Errors: `400` invalid identifier/role, `401` unauthenticated, `403` insufficient role, `404` staff not found, `409` account invariant conflict, `501` not implemented.

### `GET /api/audit` — ADMIN, SUPER_ADMIN

Query: `limit`, `offset`. Response: `{ "items": [ { "id", "actor_id", "actor_type", "device_id", "event_type", "outcome", "reason_code", "created_at" } ], "pagination": { "limit", "offset", "has_more" } }`. Do not expose `metadata_json`, raw presence telemetry, secrets, or credential material. Errors: `400` invalid pagination, `401` unauthenticated, `403` insufficient role, `501` not implemented.

## Approved protocol details

The offline signed bytes are exactly the UTF-8 encoding of `qrToken|matriculeNumber|deviceKeyId|lat|lng|wifiHash`. `lat` and `lng` are ASCII decimal values with exactly six fractional digits, a period decimal separator, and no exponent; negative zero is normalized to `0.000000`. `deviceKeyId` is the active student's `biometric_devices.id` serialized as a positive decimal string. `wifiHash` is lowercase hexadecimal SHA-256 of the exact SSID UTF-8 bytes, one NUL byte, and lowercase ASCII BSSID. Online nonce responses use base64url for exactly 32 random bytes; the client signs decoded bytes.

Invalid signatures and replays are audit-logged and return non-2xx without an attendance row. A valid campus submission arriving more than 24 hours after session closure creates an audited `REJECTED` row. Pagination uses offset (default 0) and limit (default 50, maximum 100). Keep `/api` and use additive backward-compatible changes; do not introduce `/v1` for the pilot.

Institution-owned trust, campus, privacy, retention, and deployment values remain separately blocked on their named owners in the traceability register.
