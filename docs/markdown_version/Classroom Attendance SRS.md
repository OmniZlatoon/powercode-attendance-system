# Software Requirements Specification (SRS)

> **Project:** Design and Evaluation of a Privacy-Aware Native Biometric Student Attendance System with Multi-Signal Physical Presence Verification for a Selected University in Buea
> **Standard alignment:** ISO/IEC/IEEE 29148:2018 - **Architecture version:** 1.1
> **Submission date:** 26 November 2026 - **Pilot cohort:** 20-40 consenting students

## Document control

| Attribute | Specification |
| --- | --- |
| Document type | Software Requirements Specification (SRS) |
| Architecture | React Native student app, lecturer/admin web dashboard, Node.js/Express backend, PostgreSQL database |
| Team | Obase Clinton Ekole (team lead), Epale Macbright, Njingti Betrand, Nzegge Ngabe Bless - PowerCode Solutions |
| Academic program | BTech in Software Engineering |
| Institution | Landmark Metropolitan Institute, Buea, Cameroon |
| Delivery scope | 30-day accelerated project baseline and a 60-day six-sprint technical roadmap |
| Pilot evaluation | 20-40 consenting student participants |

## Contents

1. [Introduction](#1-introduction)
2. [Overall system description](#2-overall-system-description)
3. [Functional requirements](#3-specific-functional-requirements)
4. [External interfaces](#4-external-interface-requirements)
5. [Database design](#5-database-design-requirements-postgresql)
6. [Non-functional requirements](#6-non-functional-requirements)
7. [Risk, acceptance testing, and delivery](#7-risk-management-acceptance-testing--delivery-schedules)
8. [References](#8-references)

## System context

```mermaid
flowchart LR
    student[Student mobile app] -->|HTTPS| api[Node.js / Express API]
    staff[Lecturer and admin dashboard] -->|HTTPS| api
    student -->|Native biometric signing| keys[Android Keystore / Apple Secure Enclave]
    student -->|Encrypted offline queue| queue[MMKV / SQLite]
    queue -->|Campus Wi-Fi and campus IP gate| api
    api -->|Verify signature, QR, nonce, and presence| db[(PostgreSQL)]
    staff -->|Review exceptions and manage devices| api
```

### Attendance decision flow

```mermaid
flowchart TD
    scan[Scan rotating server-signed QR] --> online{Online response within 3 seconds?}
    online -->|Yes| verify[Verify device key, nonce, QR, GPS, and Wi-Fi]
    online -->|No / offline| sign[Biometric-only sign and encrypt bundle locally]
    sign --> campus{Connected to authorized campus Wi-Fi?}
    campus -->|No| hold[Keep bundle queued on device]
    campus -->|Yes| gate[Server checks campus IP and sync window]
    gate --> verify
    verify --> present[PRESENT]
    verify --> review[REVIEW_REQUIRED]
    verify --> rejected[REJECTED]
```

## 1. Introduction

### 1.1 Purpose of This Document

This Software Requirements Specification (SRS) defines everything our team (PowerCode Solutions) needs to build, test, and deliver this final-year engineering design project. It brings together the exact goals from our Academic Research Proposal and the technical rules from our Version 1.1 Mobile Client and Lecturer Web Dashboard Architecture documents into one simple, easy-to-follow guide for our developers, academic supervisor, and university stakeholders.
### 1.2 Problem Statement and Background

1. **Context and local relevance:** Higher-education institutions in Buea use attendance to enforce participation policies and determine examination eligibility. Paper roll calls consume lecture time and are vulnerable to proxy signatures, while campus Wi-Fi and mobile data can be intermittent during peak hours.
2. **Limitations of existing solutions:**
   - **Conventional password portals:** Credentials can be shared with classmates.
   - **Static QR codes:** Screenshots can be forwarded to absent students.
   - **Server-side facial recognition:** Can add computational cost, privacy risk, and false rejection under poor lighting.
   - **Browser WebAuthn and IMEI approaches:** WebAuthn can allow device-PIN fallback; Android 10+ restricts third-party IMEI access.
3. **Core engineering challenge:** Design and validate a lightweight, offline-resilient system that proves student identity/device ownership with native biometrics and checks physical classroom presence despite intermittent connectivity.

### 1.3 Project Objectives

**General objective:** Design, prototype, and validate a privacy-aware, offline-resilient native biometric attendance system with multi-signal presence verification for a selected university in Buea.

**Specific objectives:**

1. **Requirements and architecture (by Day 5):** Elicit classroom/security constraints and finalize the dual-mode online/offline cryptographic architecture and PostgreSQL schema.
2. **Software prototype (by Day 18):** Integrate the React Native app, Kotlin/Swift biometric modules, QR/geofence/Wi-Fi services, Node.js/Express API, and lecturer dashboard.
3. **Performance and security testing (by Day 25):** Validate under-3-second online check-in, zero replay/off-campus sync acceptance, and biometric-only signing without PIN fallback.
4. **Field validation and documentation (by Day 30):** Run a controlled pilot with 20-40 consenting students and deliver technical documentation and source repositories.

### 1.4 Scope & Novel Technical Contribution

Unlike general school portals that handle course registration or grade lookups in web browsers, this system is built strictly for fraud-resistant classroom attendance. Grounded in insights from our primary literature review (Hendrawan, Perwitasari, & Maulana) and prior dynamic-token studies (Nwabuwe et al., 2023; Gaftandzhieva & Lyavova, 2026), our system makes four clear improvements:
- **Zero Biometric Template Storage:** We never capture, transmit, or store facial images, facial embeddings, or fingerprint templates. Biometrics are used only on the student's phone to unlock a hardware-protected cryptographic key.
- **No Dedicated Biometric Scanners:** Students use their own personal Android or iOS smartphones (BYOD), while lecturers use standard classroom laptops and projectors.
- **Strict Biometric-Only Signing (No PIN Fallback):** Custom Kotlin (Android Keystore) and Swift (Apple Secure Enclave) modules bind an ECDSA P-256 private key to strong biometric verification (`AUTH_BIOMETRIC_STRONG` /.biometryCurrentSet), blocking phone PIN, pattern, or passcode fallbacks.
- **Online-First with Campus-Gated Offline Failover:** Check-ins verify online in under 3 seconds when internet is healthy. If internet drops or stalls (>3s), the app signs the server-signed rotating QR token offline and saves it in an encrypted local queue that uploads automatically only when connected to the designated campus Wi-Fi network.
### 1.5 Simple Glossary of Key Terms

| Term | Plain-English meaning |
| --- | --- |
| Biometric-only key signing (ECDSA P-256) | A key pair created inside the phone's security hardware. The private key remains protected and signs attendance only after a live fingerprint or face scan; the public key lets the server verify signatures. |
| Android Keystore and Apple Secure Enclave | Built-in security hardware (TEE/StrongBox on Android and Secure Enclave on Apple devices) that protects private keys from application code and export. |
| Rotating server-signed QR token (15-30 s TTL) | A projector-displayed QR token that changes every 15-30 seconds and carries server-issued timestamps, limiting replay of screenshots. |
| Three-second fast-fail engine | The client tries online verification for up to three seconds, then switches to offline signing if the network is unavailable or too slow. |
| Campus-gated offline sync queue | Encrypted MMKV/SQLite storage for offline-signed attendance; queued records upload only when the device is on the designated campus Wi-Fi. |
| Classroom geofence (30-50 m radius) | A configurable GPS boundary around the lecture hall, calibrated to tolerate indoor signal variation. |
| Common School Wi-Fi check | Validate the campus subnet, access-point identifier (BSSID), and campus IP range to confirm that the device is on the school network. |
| `REVIEW_REQUIRED` queue | Lecturer review list for valid signatures/QRs with weak indoor GPS accuracy or campus sync 2-24 hours after class ends. |

### 1.6 Official Standards & Legal Compliance

- **Requirements Engineering Standard:** ISO/IEC/IEEE 29148:2018 (Systems and software engineering — Life cycle processes — Requirements engineering).
- **Digital Identity & Authentication Standard:** NIST SP 800-63B-4 (Digital Identity Guidelines — Authentication and Authenticator Management, 2025).
- **National Data Protection Law:** Republic of Cameroon Law No. 2024/017 of 23 December 2024 relating to Personal Data Protection.
## 2. Overall System Description

### 2.1 System Architecture and Repository Structure

The monorepo (`powercode-attendance-system/`) separates student check-in, staff classroom management, server verification, and storage:

1. **Student mobile app (`mobile-app`):** React Native and TypeScript app for sign-up, one-time device-key registration, QR scanning, GPS/Wi-Fi capture, native biometric signing (`BiometricAttendanceModule.kt` / `BiometricAttendanceModule.swift`), and encrypted MMKV/SQLite offline queue.
2. **Lecturer/admin dashboard (`lecturer-web`):** Browser app for opening/closing sessions, projecting rotating QR codes, reviewing flagged records, and managing devices.
3. **Backend (`backend`):** Node.js/Express API that issues QR tokens/nonces, verifies ECDSA signatures and presence rules, blocks off-campus sync, and records audit events.
4. **Database:** PostgreSQL stores user accounts, device public keys, sessions, challenges, attendance records, and audit logs.

### 2.2 User Roles & Strict Channel Separation

The system strictly separates student access from staff access. Students can only use the React Native mobile app, and staff can only use the React web dashboard.

| User role | Allowed channel | Permitted actions | Restrictions |
| --- | --- | --- | --- |
| **Student** (`STUDENT`) | React Native app on Android/iOS | Create account; register one personal phone; scan rotating QR; check in online or offline; campus-only queue sync; view own history. | Cannot access lecturer web (HTTP 403), register multiple active phones, use PIN/passcode for signing, or sync over cellular/external Wi-Fi. |
| **Lecturer** (`LECTURER`) | `lecturer-web` browser dashboard | Open/close own course sessions; set venue parameters; project rotating QR; monitor live/synced attendance; approve or reject review items; export session logs. | Cannot access other lecturers' sessions, globally revoke devices, alter signature verification, or view biometric templates. |
| **Administrator** (`ADMIN`) | `lecturer-web` browser dashboard | Verify student IDs; revoke or clear device bindings; record audited manual check-ins; inspect audit logs. | Cannot extract private keys or modify/delete audit records. |

### 2.3 Operating Environment and Constraints

- **Mobile operating systems:** Android devices with Class 3 (`BIOMETRIC_STRONG`) biometrics and iOS devices with Face ID/Touch ID and Secure Enclave. Android 10+ IMEI restrictions are why device-backed keys are used instead.
- **Campus environment:** Lecture halls in Buea may have concrete walls and intermittent Wi-Fi/mobile data; use a configurable 30-50 m geofence.
- **Deployment stack:** Node.js/Express, PostgreSQL, and a React dashboard hosted on a cloud VPS with TLS.

**Core design constraints:**

1. Never collect, transmit, or store raw biometric templates, facial images, or fingerprints.
2. Never allow PIN, pattern, or password fallback for attendance signing.
3. Allow only one active registered smartphone per student.
4. Do not trust the phone clock; use server-signed QR timestamps.
5. Enforce campus-only offline sync in both the mobile app and server middleware.

## 3. Specific Functional Requirements

### 3.1 Account Login & Role Protection

- **FR-01 - Student Registration & Login:** Students shall create an account (`POST /api/auth/register`) and log in (`POST /api/auth/login`) using their university matricule number (matricule_no), full name, email, and hashed password to receive a signed JWT token.
- **FR-02 - Staff Login:** Lecturers and Administrators shall log in (`POST /api/auth/login`) on lecturer-web and receive a JWT token carrying their exact role (LECTURER or ADMIN).
- **FR-03 - Channel & Ownership Isolation:** The backend (`auth.middleware.ts`) shall block any STUDENT account from accessing lecturer-web or staff APIs with HTTP 403, and shall verify req.user.id === `attendance_sessions.lecturer_id` before allowing session updates, QR generation, or review decisions.
### 3.2 Hardware Device Binding & Biometric Key Rules

- **FR-04 - Hardware Key Generation:** When a student logs in on a phone with no active device key, the mobile app shall request a 32-byte enrolment nonce (`POST /api/biometric/devices/challenge`) and call `BiometricAttendance.registerDevice()` in Kotlin/Swift to generate a non-exportable ECDSA secp256r1 (P-256) key pair inside Android Keystore (TEE/StrongBox) or Apple Secure Enclave.
- **FR-05 - Single-Device Public Key Registration:** The app shall send the public key and hardware attestation chain (Android KeyStore.getCertificateChain / Apple App Attest) to `POST /api/biometric/devices`. The backend shall save the key with status = 'ACTIVE' and block a student from having more than one ACTIVE device at once.
- **FR-06 - Per-Operation Biometric-Only Signing:** The native module shall enforce fresh strong biometric verification on every single check-in (setUserAuthenticationRequired(true) with 0 seconds validity and `AUTH_BIOMETRIC_STRONG` on Android; SecAccessControl with .privateKeyUsage and .biometryCurrentSet on iOS) with zero fallback to device PIN, pattern, or passcode.

- **FR-07 - Key Invalidation When Phone Biometrics Change:** If a student adds a new fingerprint or face in their phone's OS settings after registration (setInvalidatedByBiometricEnrollment(true) on Android or .biometryCurrentSet on iOS), the hardware key shall permanently change to INVALIDATED and require identity-verified re-enrolment.
### 3.3 Classroom Session Setup & Rotating QR Projection

- **FR-08 - Open Class Session:** A lecturer shall open an attendance session in `SessionControl.tsx` (`POST /api/sessions`), storing course_id, lecturer_id, lecture hall GPS coordinates (`room_lat`, `room_lng`), calibrated geofence radius (`geofence_radius_m`, 30–50m), and expected Common School Wi-Fi subnet (`wifi_subnet`) with status = 'OPEN'.
- **FR-09 - Project Rotating Server-Signed QR Code:** While the session is OPEN, `LiveQRDisplay.tsx` shall call `POST /api/sessions/:id/qr-token` every 15–30 seconds to fetch a newly signed HMAC/JWT QR token containing the session ID, single-use `qr_token_id`, and server issuance/expiry timestamps, displaying it as a high-contrast black-and-white vector SVG QR code (qrcode.react) with a live countdown ring.
- **FR-10 - Close Class Session:** When the lecturer closes the session (`PATCH /api/sessions/:id/close`), the server shall set status = 'CLOSED' and anchor the 2-hour auto-commit window and 24-hour review window for offline-queued records.
### 3.4 Online-First Student Check-In (< 3s)

- **FR-11 - Capture QR & Presence Signals Together:** When a student scans the projected QR code using `react-native-vision-camera`, the app shall capture high-accuracy GPS coordinates (latitude, longitude, accuracy radius) and Wi-Fi metadata (connection state, SSID, BSSID, local gateway IP) at the exact time of scan.
- **FR-12 - 3-Second Online Challenge Request:** The app shall send the scanned QR token to `POST /api/attendance/challenges` with a 3-second AbortController timeout. If the server replies within 3 seconds, it validates the QR token and active device status and returns a single-use 32-byte server nonce (expires_at < 60s).
- **FR-13 - Instant Online Biometric Signing & Verification:** The app shall prompt the student's fingerprint or Face ID, sign the exact UTF-8 server nonce bytes inside hardware, and submit the ASN.1 DER Base64 signature plus GPS/Wi-Fi telemetry to `POST /api/attendance/verify` for immediate PRESENT (`sync_mode = 'ONLINE_REALTIME'`) confirmation.

### 3.5 Automatic Offline Failover & Campus-Gated Sync

- **FR-14 - Automatic 3-Second Offline Failover:** If the phone is offline or `POST /api/attendance/challenges` takes longer than 3 seconds, the client shall abort the HTTP call and switch automatically to offline signing without showing a stuck loading spinner.
- **FR-15 - Encrypted Local Offline Queue:** In offline mode, the native module shall sign the canonical UTF-8 payload `qrToken|studentId|deviceKeyId|lat|lng|wifiHash` after live biometric verification and store the signed bundle in encrypted local storage (`react-native-mmkv`/SQLite) with status `QUEUED_CAMPUS_SYNC`.
- **FR-16 - Client-Side Campus Wi-Fi Gate:** A background listener (`@react-native-community/netinfo`) shall check connectivity and upload queued bundles only when connected to the designated campus Wi-Fi network. On mobile data or external Wi-Fi, the app shall hold the queue and show: "Connect to Campus Wi-Fi to sync pending attendance."
- **FR-17 - Server-Side Campus IP Gate:** When `POST /api/attendance/verify` receives an `OFFLINE_CAMPUS_SYNC` bundle, Express middleware (`campusNetworkGate.middleware.ts`) shall check that the incoming request originates from the university's authorized campus IP/CIDR range, rejecting off-campus sync calls so the record stays queued on the phone.
### 3.6 Server Verification & Attendance Status Rules

- **FR-18 - Cryptographic & Anti-Replay Checks:** For every submission, the backend shall atomically verify that: (a) `biometric_devices.status` = 'ACTIVE', (b) the ECDSA P-256 signature matches `public_key_pem`, (c) the online nonce or offline `qr_token_id` has not been used (`consumed_at` IS NULL), and (d) the server-signed QR timestamp is valid (ignoring the student's phone clock).
- **FR-19 - Presence Check, Uniqueness & Final Verdict:** The backend shall check scan-time GPS distance against `room_lat`, `room_lng`, and `geofence_radius_m` (30–50m) and Common School Wi-Fi rules, enforcing UNIQUE (student_id, session_id) in PostgreSQL:
  - **PRESENT:** Assigned when cryptographic checks pass and either (a) `ONLINE_REALTIME` presence checks pass, or (b) `OFFLINE_CAMPUS_SYNC` arrives over campus Wi-Fi within 2 hours of session closure with valid presence signals.
  - **`REVIEW_REQUIRED`:** Assigned when cryptographic checks and QR authenticity pass, but indoor GPS drift is borderline, Wi-Fi verification is inconclusive, or a valid campus sync arrives between 2 and 24 hours after session closure.
  - **REJECTED:** Assigned when the QR token is expired or already used, the ECDSA signature fails, the device key is REVOKED or INVALIDATED, or an offline bundle arrives after 24 hours.

### 3.7 Lecturer Review Queue & Admin Device Management

- **FR-20 - Live & Campus-Synced Roster:** Lecturers shall monitor real-time check-ins and delayed campus syncs (`GET /api/sessions/:id/attendance`) on lecturer-web, seeing clear `ONLINE_REALTIME` and `OFFLINE_CAMPUS_SYNC` badges and exporting attendance rosters.
- **FR-21 - Exception Review Adjudication:** In `ReviewQueue.tsx`, lecturers shall inspect `REVIEW_REQUIRED` records — viewing signature_verified, gps_verified, wifi_verified, scanned_at, and recorded_at — and either confirm (PRESENT) or reject (REJECTED) each record (`PATCH /api/attendance/:id/review`) with a mandatory reason note saved in `security_audit_logs`.
- **FR-22 - Admin Device Revocation & Re-Enrolment:** In `DeviceAdmin.tsx`, after checking a student's university ID card, an administrator shall revoke a lost or stolen device (`DELETE /api/biometric/devices/:id`, setting status = 'REVOKED' and revoked_at) or clear an INVALIDATED binding so the student can register a new phone.
- **FR-23 - Auditable Non-Biometric Hardware Fallback:** Students whose phones lack Class 3 (BIOMETRIC_STRONG) hardware (status = 'UNSUPPORTED') or have broken biometric sensors shall be checked in by an administrator via `POST /api/attendance/manual-exception`, creating an auditable manual exception in `attendance_records` and `security_audit_logs`.
## 4. External Interface Requirements

### 4.1 User Interfaces (UI)

- **Student Mobile App (mobile-app):** Simple, clean mobile screens: Onboarding (account sign-up/login), DeviceBind (one-time hardware biometric registration), QRScanner (full-screen camera scanner showing Online vs. Offline Queued status), SyncQueue (pending campus Wi-Fi sync list), and History (student's past attendance records).
- **Lecturer & Admin Web Dashboard (lecturer-web):** High-contrast monochrome black-and-white web interface with four core views: `SessionControl.tsx` (start/close class sessions and set venue parameters), `LiveQRDisplay.tsx` (full-screen projector QR code with QRCountdownRing), `ReviewQueue.tsx` (review flagged check-ins with TelemetryBadge and AuditModal), and `DeviceAdmin.tsx` (device revocation and manual exception console).
### 4.2 Hardware & OS Interfaces

- **Biometric Hardware:** Android Class 3 fingerprint/3D face sensors (BiometricPrompt + CryptoObject) and Apple Face ID /Touch ID (LocalAuthentication LAContext).

- **Secure Key Storage:** Android Keystore (TEE /StrongBox) and Apple Secure Enclave (kSecAttrTokenIDSecureEnclave).
- **Phone Sensors:** Rear camera (`react-native-vision-camera`), GPS receiver (`react-native-geolocation-service`), and Wi-Fi radio (`@react-native-community/netinfo`).
### 4.3 REST API Interfaces (Backend Contracts)

| Method and endpoint | Role | Purpose |
| --- | --- | --- |
| `POST /api/auth/register` | Student | Register with matricule number, name, email, and hashed password. |
| `POST /api/auth/login` | Student, lecturer, admin | Authenticate and return a role-scoped JWT. |
| `POST /api/biometric/devices/challenge` | Student | Issue a 32-byte device-enrolment challenge. |
| `POST /api/biometric/devices` | Student | Register the ECDSA P-256 public key and attestation evidence; enforce one active device. |
| `DELETE /api/biometric/devices/:id` | Admin | Revoke a lost/compromised key and record revocation time. |
| `POST /api/sessions` | Lecturer | Open a class session with room coordinates, geofence radius, and Wi-Fi subnet. |
| `POST /api/sessions/:id/qr-token` | Lecturer | Issue a session-bound, server-signed rotating QR token (15-30 s TTL). |
| `PATCH /api/sessions/:id/close` | Lecturer | Close a session and anchor the 2-hour/24-hour offline sync windows. |
| `GET /api/sessions/:id/attendance` | Lecturer | Fetch live and campus-synced attendance records. |
| `POST /api/attendance/challenges` | Student | Validate scanned QR and issue a single-use 32-byte online nonce; target response under 3 seconds. |
| `POST /api/attendance/verify` | Student | Verify online nonce or offline bundle, including campus IP gate, then save attendance. |
| `PATCH /api/attendance/:id/review` | Lecturer | Confirm or reject a `REVIEW_REQUIRED` record and add an audit reason. |
| `POST /api/attendance/manual-exception` | Admin | Record an audited manual check-in for unsupported/broken biometric hardware. |

### 4.4 Communications & Network Interfaces

- All client-server requests shall run over encrypted HTTPS (TLS) .
- Online challenge calls (`POST /api/attendance/challenges`) shall enforce a 3-second (3,000 ms) timeout before failing over to offline signing.
- Offline sync uploads shall be filtered by campus IP/CIDR block on the server and campus Wi-Fi SSID/BSSID/gateway IP on the mobile client.

## 5. Database Design Requirements (PostgreSQL)

### 5.1 Database Tables & Columns

| Table | Columns | Purpose |
| --- | --- | --- |
| `users` | `id`, `matricule_no`, `full_name`, `email`, `password_hash`, `role`, `created_at` | Student, lecturer, and admin identities. |
| `biometric_devices` | `id`, `user_id`, `platform`, `key_id`, `public_key_pem`, `security_level`, `status`, `created_at`, `revoked_at` | Hardware-backed public keys and device state (`ACTIVE`, `INVALIDATED`, `REVOKED`, `UNSUPPORTED`). |
| `attendance_sessions` | `id`, `course_id`, `lecturer_id`, `room_lat`, `room_lng`, `geofence_radius_m`, `wifi_subnet`, `status`, `opened_at` | Class sessions and expected classroom presence rules. |
| `authentication_challenges` | `id`, `user_id`, `device_id`, `session_id`, `nonce_bytes`, `qr_token_id`, `expires_at`, `consumed_at` | Single-use nonces and QR-token replay protection. |
| `attendance_records` | `id`, `student_id`, `session_id`, `device_id`, `challenge_id`, `sync_mode`, `signature_verified`, `gps_verified`, `wifi_verified`, `status`, `scanned_at`, `recorded_at` | Final attendance and verification flags; `UNIQUE (student_id, session_id)`. |
| `security_audit_logs` | `id`, `actor_id`, `device_id`, `event_type`, `outcome`, `reason_code`, `metadata_json`, `created_at` | Append-only record of enrolment, signature failures, sync blocks, reviews, exceptions, and revocations. |

### 5.2 Data Integrity & Privacy Rules

- **No Private Keys or Biometrics in DB:** Private keys, facial images, and fingerprint templates shall never be stored in PostgreSQL.
- **Atomic Single-Use Consumption:** Each verification transaction shall mark `consumed_at` on the online nonce or `qr_token_id` and insert the `attendance_records` row atomically so a QR code or nonce can never be reused.
- **Immutable Audit Trail:** `security_audit_logs` shall be append-only; no staff or admin user can delete or modify existing log rows.
## 6. Non-Functional Requirements

| ID | Quality area | Measurable requirement |
| --- | --- | --- |
| NFR-01 | Hardware key security | Private signing keys are generated in Android Keystore or Apple Secure Enclave, are not exportable to JavaScript, and are never sent over the network. |
| NFR-02 | Biometric-only enforcement | 100% of attendance signings require strong biometrics (`AUTH_BIOMETRIC_STRONG` / `.biometryCurrentSet`); PIN, pattern, and passcode fallback is 0%. |
| NFR-03 | Replay and clock-tamper prevention | QR tokens expire in 15-30 seconds; online nonces expire in under 60 seconds; replay acceptance is 0%; server ignores phone clocks. |
| NFR-04 | Campus-gated sync isolation | Offline queues are encrypted at rest; off-campus sync acceptance over cellular or non-campus Wi-Fi is 0% at both client and server gates. |
| NFR-05 | Privacy and legal compliance | 0% raw biometric templates/images are captured, transmitted, or stored; comply with NIST SP 800-63B-4 and Cameroon Law No. 2024/017. |
| NFR-06 | Online check-in latency | With healthy campus connectivity, end-to-end online check-in completes in under 3 seconds. |
| NFR-07 | Fast-fail offline cutoff | If network latency exceeds 3 seconds, the app aborts the online request and automatically triggers offline biometric signing. |
| NFR-08 | Sync-window accuracy | Valid campus-synced bundles within 2 hours of session closure auto-commit as `PRESENT`; bundles arriving between 2 and 24 hours become `REVIEW_REQUIRED`. |
| NFR-09 | Indoor GPS calibration | Classroom geofences support configurable 30-50 m radii alongside campus Wi-Fi subnet checks. |
| NFR-10 | Full auditability | Every revocation, manual exception, review decision, and security failure is recorded in `security_audit_logs`. |
| NFR-11 | Sustainability and cost | Use open-source React Native, Node.js, and PostgreSQL with students' existing phones and standard classroom equipment; no proprietary biometric scanners. |

## 7. Risk Management, Acceptance Testing & Delivery Schedules

### 7.1 Project Risk Management & Mitigation Plan

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Unstable campus internet mid-session | High | High | Three-second fast-fail, encrypted local queue, and campus-gated background sync. |
| Indoor GPS drift and device sensor variation | Medium | Medium | Calibrate a 30-50 m geofence with campus Wi-Fi subnet checks; route borderline cases to `REVIEW_REQUIRED`. |
| Biometric enrolment change or lost phone | Low | High | Invalidate hardware keys on biometric changes; provide admin-verified revocation/re-enrolment and manual fallback for unsupported devices. |
| Compressed 30-day delivery schedule | Medium | Medium | Parallelize work across the four-person team and freeze REST API contracts by Day 5. |

### 7.2 System Acceptance Test Matrix

| Test | Scenario | Procedure | Expected result |
| --- | --- | --- | --- |
| AT-01 | Staff/student role isolation | Attempt lecturer-web login with a valid student account. | Server returns HTTP 403; student is directed to the mobile app. |
| AT-02 | Single-device hardware binding | Register Phone A, then try to register Phone B while A remains active. | A becomes `ACTIVE`; B is rejected until admin revokes A. |
| AT-03 | Online classroom check-in (<3 s) | Scan projected QR on campus Wi-Fi and authenticate biometrically. | ECDSA, QR, geofence, and Wi-Fi checks pass; `PRESENT` / `ONLINE_REALTIME` within 3 seconds. |
| AT-04 | Three-second offline failover | Disconnect internet, scan QR, and authenticate. | Client aborts after 3 seconds, signs the canonical QR bundle in hardware, and encrypts it as `QUEUED_CAMPUS_SYNC`. |
| AT-05 | Off-campus sync block | Connect a queued device to cellular or external Wi-Fi. | Client holds queue; server rejects calls from a non-campus IP. |
| AT-06 | Campus Wi-Fi auto-sync (<2 h) | Reconnect to campus Wi-Fi within 2 hours of session closure. | NetInfo triggers upload; backend validates QR, ECDSA, and campus IP; status becomes `PRESENT` (`OFFLINE_CAMPUS_SYNC`). |
| AT-07 | Late campus sync review (2-24 h) | Sync a valid bundle between 2 and 24 hours after session end. | Record appears in `ReviewQueue.tsx` as `REVIEW_REQUIRED`; lecturer approval sets `PRESENT` and is audit-logged. |
| AT-08 | Phone clock rollback | Roll phone clock back one hour before scanning an expired QR or syncing. | Server ignores phone time, checks the server-signed QR timestamp, and rejects expired tokens. |
| AT-09 | Biometric enrolment change | Add a fingerprint/face after device registration and attempt check-in. | Key becomes `INVALIDATED`; identity-verified re-enrolment is required. |
| AT-10 | Admin device revocation | Revoke an active device in `DeviceAdmin.tsx`. | `biometric_devices.status` becomes `REVOKED`; later check-ins from that device are rejected. |

### 7.3 Delivery Schedules & Resource Requirements

### 30-day academic delivery baseline

| Milestone | Focus | Deliverables |
| --- | --- | --- |
| By Day 5 | Requirements and architecture | Finalize classroom/security rules, online/offline architecture, PostgreSQL schema, and REST API contracts. |
| By Day 18 | Prototype development | Integrate React Native app, Kotlin/Swift biometric modules, QR/geofence/Wi-Fi services, Node.js API, and lecturer dashboard. |
| By Day 25 | Performance and security testing | Validate <3 s check-in, 0% replay/off-campus sync acceptance, and 100% biometric-only signing. |
| By Day 30 | Field validation and documentation | Run controlled pilot with 20-40 consenting participants and deliver technical documentation/source repositories. |

### Six-sprint technical roadmap

| Sprint | Window | Focus | Outputs |
| --- | --- | --- | --- |
| Sprint 1 | Days 1-10 | Backend and React Native foundation | PostgreSQL schema, Node.js auth APIs, app skeleton, `SessionControl.tsx` starter. |
| Sprint 2 | Days 11-20 | Android biometric module | Kotlin TurboModule with Keystore P-256 key generation and BiometricPrompt signing. |
| Sprint 3 | Days 21-30 | Enrolment and online verification | Onboarding, public-key/attestation registry, nonce engine, ECDSA verification. |
| Sprint 4 | Days 31-40 | QR, presence, and offline queue | VisionCamera scanner, rotating QR, geofence, campus Wi-Fi check, fast-fail MMKV/SQLite queue. |
| Sprint 5 | Days 41-50 | iOS module and campus sync gate | Swift Secure Enclave module, campus IP/NetInfo gate, review queue, device admin. |
| Sprint 6 | Days 51-60 | Security testing and pilot | Offline/replay tests, Wi-Fi/GPS calibration, consenting-cohort pilot. |

### Required project resources

| Category | Resources | Purpose |
| --- | --- | --- |
| Cloud and APIs | Cloud VPS hosting and managed PostgreSQL instance | Host API, TLS certificates, and lecturer dashboard. |
| Hardware and testing | USB-C OTG cables and campus router/Wi-Fi test kit | Debug native modules and calibrate BSSID/subnet checks. |
| Field testing | Pilot-cohort mobile data and campus evaluation logistics | Exercise online/offline failover with 20-40 participants. |
| Documentation | Technical report printing, binding, and defense materials | Prepare dissertation, SRS/architecture manuals, and defense copies. |

## 8. References

- Hendrawan, J., Perwitasari, I. D., & Maulana, F., "QR Code-Based Attendance Systems in Education: A Systematic Literature Review on Data Accuracy and Sustainable School Management" (Primary Literature Review).
- ISO/IEC/IEEE 29148:2018, Systems and software engineering — Life cycle processes — Requirements engineering.
- Nwabuwe, A., Sanghera, B., Alade, T., & Olajide, F., "Fraud Mitigation in Attendance Monitoring Systems Using Dynamic QR Code, Geofencing and IMEI Technologies," International Journal of Advanced Computer Science and Applications (IJACSA), vol. 14, no. 4, pp. 938–945, 2023.
- Gaftandzhieva, S., & Lyavova, G., "AttendEase: Fraud-Resistant Attendance Tracking in Higher Education Using Dynamic Tokens and Geofencing," International Journal of Advanced Computer Science and Applications (IJACSA), vol. 17, no. 9, 2026.
- Republic of Cameroon, Law No. 2024/017 of 23 December 2024 relating to Personal Data Protection in Cameroon, Yaoundé, 2024.
- NIST SP 800-63B-4, Digital Identity Guidelines — Authentication and Authenticator Management, 2025.
- Official Platform Documentation: React Native Native Modules (Android Kotlin & iOS Swift), Android BiometricPrompt & CryptoObject, Android Keystore System & Key Attestation, Apple Secure Enclave Key Protection, and Apple LocalAuthentication (LAContext).
