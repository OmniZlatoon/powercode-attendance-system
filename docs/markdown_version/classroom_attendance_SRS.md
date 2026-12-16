# SOFTWARE REQUIREMENTS SPECIFICATION (SRS)
**Design and Evaluation of a Privacy-Aware Native Biometric Student Attendance System with Multi-Signal Physical Presence Verification for a Selected University in Buea**

*Aligned with ISO/IEC/IEEE 29148:2018 • Updated Relational Schema Edition (Normalized `staff`, `students`, `courses`, and `departments` Architecture) • Prepared by PowerCode Solutions*

---

## Document Control & Project Identification

| Project Attribute | Exact Project Specification |
| :--- | :--- |
| **Project Title** | Design and Evaluation of a Privacy-Aware Native Biometric Student Attendance System with Multi-Signal Physical Presence Verification for a Selected University in Buea |
| **Document Type** | Software Requirements Specification (SRS — Aligned with ISO/IEC/IEEE 29148:2018) |
| **System Architecture Version** | Version 1.2 (Updated Normalized Database & RBAC Revision: React Native Mobile Client + Lecturer & Administrator Web Dashboard + Node.js/Express Backend + PostgreSQL Database) |
| **Principal Investigator & Team** | Obase Clinton Ekole (Team Lead) — PowerCode Solutions (Epale Macbright, Njingti Betrand, Nzegge Ngabe Bless) |
| **Academic Program** | Btech in Software Engineering |
| **Institution** | Landmark Metropolitan Institute, Buea, Cameroon |
| **Academic Supervisor** | Department of Software Engineering Project Supervisor |
| **Proposal Submission Date** | 26 November 2026 |
| **Project Delivery & Roadmap Scope** | 30-Day Accelerated Agile Delivery & Pilot Schedule (Proposal Baseline) / 60-Day Six-Sprint Implementation Roadmap (V1.2 Technical Architecture) |
| **Pilot Evaluation Cohort** | 20–40 consenting student participants at a selected university in Buea |
| **Document Visual Theme** | Monochrome Black & White |

> **Architectural Schema Update Notice:** To eliminate identity mixups between institutional staff and enrolled students and to enforce strict academic referential integrity across departments, levels, and courses, the former single `users` table has been replaced by four dedicated PostgreSQL tables: `departments`, `students` (keyed by `matricule_number`), `staff` (with roles `LECTURER`, `ADMIN`, and `SUPER_ADMIN`), and `courses`. All authentication routes, staff/academic management APIs, and foreign-key constraints throughout this SRS reflect this updated structure.

---

## 1. Introduction

### 1.1 Purpose of This Document
This Software Requirements Specification (SRS) defines everything our team (PowerCode Solutions) needs to build, test, and deliver this final-year engineering design project. It brings together the exact goals from our Academic Research Proposal and the technical rules from our Mobile Client and Lecturer Web Dashboard Architecture documents—incorporating our normalized four-table academic and identity schema—into one simple, easy-to-follow guide for our developers, academic supervisor, and university stakeholders.

### 1.2 Problem Statement & Background
1. **Context & Local Relevance:** In higher-education institutions across Buea, Cameroon, large lecture halls rely on attendance tracking to enforce institutional participation policies and determine examination eligibility. Manual paper roll calls consume valuable lecture time and are easily falsified through proxy signatures ("signing for absent friends"), while campus Wi-Fi and mobile data connections experience periodic latency spikes during peak class hours.
2. **Limitations of Existing Solutions:**
   * **Conventional Password Portals:** Fail because login credentials can be shared easily with classmates.
   * **Static QR Code Systems:** Fail because screenshots of static QR codes can be forwarded instantly via messaging apps to absent students.
   * **Server-Side Facial Recognition Systems:** Introduce high computational costs, serious privacy risks, and false rejections under poor classroom lighting.
   * **Browser-Based WebAuthn & IMEI Approaches:** Browser WebAuthn permits device PIN fallbacks instead of strict biometric-only checks, while modern Android versions (Android 10+) block third-party apps from reading non-resettable IMEI identifiers.
3. **Core Engineering Challenge:** To design and validate a lightweight, offline-resilient mobile attendance architecture that cryptographically proves student identity and device ownership via native hardware biometrics while independently verifying physical classroom presence under intermittent campus network conditions.

### 1.3 Project Objectives

#### General Objective
To design, prototype, and validate a privacy-aware, offline-resilient native biometric student attendance system with multi-signal physical presence verification for a selected university in Buea.

#### Specific Objectives
1. **Requirement & Architecture Specification (by Day 5):** Elicit operational and security constraints for classroom attendance and finalize the dual-mode online/offline cryptographic architecture and normalized PostgreSQL schema by Day 5.
2. **Software Prototype Development (by Day 18):** Build and integrate the React Native student mobile app, custom Kotlin/Swift native biometric signing modules, rotating QR/Geofence/Wi-Fi telemetry services, Node.js/Express API, and React lecturer/admin dashboard by Day 18.
3. **Performance & Security Stress Testing (by Day 25):** Evaluate the integrated prototype against measurable security and performance benchmarks—specifically `< 3s` online check-in latency, `0%` replay or off-campus sync acceptance, and `100%` biometric-only key enforcement without PIN fallback—by Day 25.
4. **Field Validation & Documentation (by Day 30):** Conduct a controlled pilot evaluation with 20–40 consenting student participants and deliver complete technical documentation and source code repositories by Day 30.

### 1.4 Scope & Novel Technical Contribution
Unlike general school portals that handle course registration or grade lookups in web browsers, this system is built strictly for fraud-resistant classroom attendance. Grounded in insights from our primary literature review (Hendrawan, Perwitasari, & Maulana) and prior dynamic-token studies (Nwabuwe et al., 2023; Gaftandzhieva & Lyavova, 2026), our system makes four clear improvements:
* **Zero Biometric Template Storage:** We never capture, transmit, or store facial images, facial embeddings, or fingerprint templates. Biometrics are used only on the student's phone to unlock a hardware-protected cryptographic key.
* **No Dedicated Biometric Scanners:** Students use their own personal Android or iOS smartphones (BYOD), while lecturers use standard classroom laptops and projectors.
* **Strict Biometric-Only Signing (No PIN Fallback):** Custom Kotlin (Android Keystore) and Swift (Apple Secure Enclave) modules bind an ECDSA P-256 private key to strong biometric verification (`AUTH_BIOMETRIC_STRONG` / `.biometryCurrentSet`), blocking phone PIN, pattern, or passcode fallbacks.
* **Online-First with Campus-Gated Offline Failover:** Check-ins verify online in under 3 seconds when internet is healthy. If internet drops or stalls (`>3s`), the app signs the server-signed rotating QR token offline and saves it in an encrypted local queue that uploads automatically only when connected to the designated campus Wi-Fi network.

### 1.5 Simple Glossary of Key Terms

| Term | Plain-English Meaning |
| :--- | :--- |
| **Biometric-Only Key Signing (ECDSA P-256)** | A pair of digital keys created inside the phone's security chip. The private key stays locked inside the chip and signs attendance only after a live fingerprint or face scan; the public key is saved on our server to confirm the signature is genuine. |
| **Android Keystore & Apple Secure Enclave** | Built-in security hardware inside Android phones (TEE / StrongBox) and iPhones that keeps private keys safe so neither JavaScript code nor hackers can copy them. |
| **Rotating Server-Signed QR Token (15–30s TTL)** | A QR code shown on the classroom projector that changes every 15 to 30 seconds. Because the server signs it with an official timestamp, screenshots sent to absent friends expire almost immediately and cannot be used to fake check-in times. |
| **3-Second Fast-Fail Engine** | When a student scans the classroom QR code, the app tries to verify online for 3 seconds. If the campus internet is slow or down, it stops waiting and switches straight to offline signing. |
| **Campus-Gated Offline Sync Queue** | An encrypted storage list (MMKV / SQLite) on the student's phone that holds offline-signed attendance records and sends them to the server automatically only when the phone connects to the official university Wi-Fi. |
| **Classroom Geofencing (30–50m Radius)** | A virtual GPS circle around the lecture hall (set to 30–50 meters so thick concrete walls do not block genuine students) confirming the student is physically near the classroom. |
| **Common School Wi-Fi Check** | Verifying the campus Wi-Fi network subnet, access point identifier (BSSID), and campus IP range to confirm the student is on the school network. |
| **REVIEW_REQUIRED Queue** | A special review list on the lecturer's web dashboard for check-ins that have a valid biometric signature and QR code, but had weak indoor GPS accuracy or synced over campus Wi-Fi between 2 and 24 hours after class ended. |

### 1.6 Official Standards & Legal Compliance
* **Requirements Engineering Standard:** ISO/IEC/IEEE 29148:2018 (*Systems and software engineering — Life cycle processes — Requirements engineering*).
* **Digital Identity & Authentication Standard:** NIST SP 800-63B-4 (*Digital Identity Guidelines — Authentication and Authenticator Management*, 2025).
* **National Data Protection Law:** Republic of Cameroon Law No. 2024/017 of 23 December 2024 relating to Personal Data Protection.

---

## 2. Overall System Description

### 2.1 System Architecture & Repository Structure
The system separates student mobile check-in, staff classroom management, server verification, and normalized relational database storage inside one monorepo (`powercode-attendance-system/`):
1. **Student Mobile App (`mobile-app` — React Native + TypeScript):** Built as a true native mobile app (replacing our earlier Capacitor WebView prototype). It handles student registration/login against the `students` and `departments` tables, one-time phone key registration, camera QR scanning (`react-native-vision-camera`), GPS (`react-native-geolocation-service`) and Wi-Fi (`@react-native-community/netinfo`) capture, custom native biometric signing (`BiometricAttendanceModule.kt` on Android and `BiometricAttendanceModule.swift` on iOS), and the encrypted local sync queue (`react-native-mmkv` / SQLite).
2. **Lecturer & Administrator Web Dashboard (`lecturer-web` — React + TypeScript + Tailwind CSS):** A lightweight web app for desktop or mobile browsers. It authenticates institutional personnel from the `staff` table across three roles (`LECTURER`, `ADMIN`, `SUPER_ADMIN`), allowing lecturers to open and close class sessions (`SessionControl.tsx`), project high-contrast rotating QR codes (`LiveQRDisplay.tsx` using `qrcode.react`), and review flagged records (`ReviewQueue.tsx`), while administrators manage devices (`DeviceAdmin.tsx`) and super-administrators manage staff accounts, departments, and courses (`SystemAdmin.tsx`).
3. **Authoritative Backend Server (`backend` — Node.js + Express REST API):** The central gatekeeper (`auth.middleware.ts`, `campusNetworkGate.middleware.ts`, `challenge.service.ts`, `crypto.service.ts`, `presence.service.ts`). It enforces separate student and staff JWT tokens, issues QR tokens and online nonces, verifies ECDSA signatures, checks geofence and Common School Wi-Fi rules, blocks off-campus syncs, and records audit logs.
4. **Normalized Database (PostgreSQL):** Stores `departments`, `students`, `staff`, `courses`, registered `biometric_devices`, `attendance_sessions`, single-use `authentication_challenges`, `attendance_records`, and immutable `security_audit_logs`.

### 2.2 User Roles & Strict Channel Separation
The system enforces strict channel and table separation between students (stored in `students`) and institutional personnel (stored in `staff` with role `LECTURER`, `ADMIN`, or `SUPER_ADMIN`). Students can **only** use the React Native mobile app, and staff can **only** use the React web dashboard.

| User Role & Table | Allowed Channel | What They Can Do | What Is Strictly Blocked |
| :--- | :--- | :--- | :--- |
| **Student** (`students` table; keyed by `matricule_number`) | React Native Mobile App (Android & iOS) | Create student account with `matricule_number`, `fullname`, `email`, `password`, `department_id`, and `level`; log in via student auth route; register one personal smartphone with a biometric hardware key; scan rotating classroom QR codes; sign attendance online (`<3s`) or offline (`>3s` failover); auto-sync queued check-ins on campus Wi-Fi; view personal attendance history. | Blocked from logging into `lecturer-web` (server returns HTTP 403); blocked from registering more than one active phone at a time; blocked from signing with a phone PIN/passcode; blocked from syncing offline records over mobile data or home Wi-Fi. |
| **Lecturer** (`staff.role = 'LECTURER'`) | Web Browser (`lecturer-web`) | Log in via staff auth route; select an assigned course from `courses`; create and close class sessions for their own courses; set classroom GPS coordinates, geofence radius (30–50m), and Wi-Fi subnet; project rotating 15–30s QR codes; view live online and campus-synced rosters (with student matricule, department, and level); approve (`PRESENT`) or reject (`REJECTED`) `REVIEW_REQUIRED` records; export session attendance logs. | Cannot view or edit sessions belonging to another `staff_id`; cannot revoke student devices globally; cannot create or delete staff accounts, departments, or courses; cannot alter verified ECDSA signature results or view raw biometric data. |
| **Administrator** (`staff.role = 'ADMIN'`) | Web Browser (`lecturer-web`) | Log in via staff auth route; create `LECTURER` staff accounts and academic departments; verify student university ID cards and revoke lost, stolen, or compromised student devices (`REVOKED`); clear `INVALIDATED` device bindings so students can register a replacement phone; record audited manual check-ins for students with broken sensors or `UNSUPPORTED` phones; inspect `security_audit_logs`. | Cannot create, promote, or delete `ADMIN` or `SUPER_ADMIN` staff accounts or create courses; cannot extract private keys from student smartphones; cannot edit or delete entries in `security_audit_logs`. |
| **Super Administrator** (`staff.role = 'SUPER_ADMIN'`) | Web Browser (`lecturer-web`) | Full institutional governance: create, update, and deactivate `staff` accounts (`LECTURER`, `ADMIN`, `SUPER_ADMIN`); create and manage academic `departments` (`dept_id`, `dept_name`) and `courses` (`course_id`, `course_name`, `course_code`); exercise all `ADMIN` device revocation, manual exception, and audit inspection privileges. | Cannot extract private keys from student smartphones; cannot purge or alter immutable entries in `security_audit_logs`; cannot forge student biometric ECDSA signatures. |

### 2.3 Operating Environment & Constraints
* **Mobile Operating Systems:** Android smartphones (note: Android 10+ restricts IMEI access, which is why our system uses hardware Keystore keys instead of IMEI) supporting Class 3 (`BIOMETRIC_STRONG`) fingerprint or 3D face authentication, and iOS devices supporting Face ID or Touch ID with Apple Secure Enclave.
* **Campus Environment:** University lecture halls in Buea with concrete walls (requiring a 30–50m geofence radius) and periodic campus Wi-Fi or mobile data latency spikes during peak class hours.
* **Deployment Stack:** Node.js + Express backend, PostgreSQL database, and React web dashboard hosted via `docker-compose.yml` + `Caddyfile` on Hetzner Cloud CX23 with automatic TLS encryption.
* **Core Design Constraints:**
  1. Never collect, transmit, or store raw biometric templates, facial images, or fingerprints.
  2. Never allow fallback to device PIN, pattern, or password during attendance signing.
  3. Restrict each student (`matricule_number`) to one `ACTIVE` registered smartphone at a time.
  4. Never trust the student's phone clock; rely only on server-signed QR timestamps.
  5. Enforce campus-only offline syncing at both the mobile app (`NetInfo`) and server (`campusNetworkGate.middleware.ts`) levels.

---

## 3. Specific Functional Requirements

### 3.1 Account Login, Academic Catalog & Role Protection
* **FR-01 (Student Registration & Login):** Students shall register (`POST /api/auth/student/register`) by providing their full name (`fullname`), email, password, valid department (`department_id` referencing `departments.dept_id`), and academic level (`level` as 200, 300, 400, or 600). The backend shall assign a unique matricule in `LMUI-YY-NNNN` format, where `YY` is the current UTC year and `NNNN` is a concurrency-safe annual sequence; clients shall not submit or select the matricule. Registration returns the generated student profile without an access token. Students shall log in (`POST /api/auth/student/login`) using the matricule or email and password to receive a student-scoped JWT token carrying `principalType = 'STUDENT'` and `matricule_number`; `GET /api/auth/student/me` shall return the authenticated student's profile.
* **FR-02 (Staff Authentication):** Lecturers, Administrators, and Super Administrators shall log in on `lecturer-web` via `POST /api/auth/login` using their institutional email and password against the `staff` table, receiving a staff-scoped JWT token carrying `principalType = 'STAFF'`, `staff_id`, and their exact `role` (`LECTURER`, `ADMIN`, or `SUPER_ADMIN`).
* **FR-03 (Channel & Session Ownership Isolation):** The backend (`auth.middleware.ts`) shall reject any student JWT attempting to access `lecturer-web` or staff endpoints with HTTP 403, reject any staff JWT attempting to submit student attendance check-ins, and verify `req.user.staff_id === attendance_sessions.staff_id` before allowing session updates, QR generation, or review decisions.
* **FR-04 (Department, Course & Staff Governance):** Administrators and Super Administrators (`staff.role = 'ADMIN'` or `'SUPER_ADMIN'`) may create academic departments (`POST /api/departments`). Super Administrators may create courses (`POST /api/courses`) and any staff role; Administrators may create `LECTURER` accounts only and cannot create `ADMIN` or `SUPER_ADMIN` accounts. Lecturers cannot create staff accounts. The department list (`GET /api/departments`) is public for student onboarding; authenticated students and staff can query courses (`GET /api/courses`) for session creation.

### 3.2 Hardware Device Binding & Biometric Key Rules
* **FR-05 (Hardware Key Generation):** When a student logs in on a phone with no active device key, the mobile app shall request a 32-byte enrolment nonce (`POST /api/biometric/devices/challenge`) and call `BiometricAttendance.registerDevice()` in Kotlin/Swift to generate a non-exportable ECDSA secp256r1 (P-256) key pair inside Android Keystore (TEE/StrongBox) or Apple Secure Enclave.
* **FR-06 (Single-Device Public Key Registration):** The app shall send the public key and hardware attestation chain (Android `KeyStore.getCertificateChain` / Apple App Attest) to `POST /api/biometric/devices`. The backend shall bind the key to `matricule_number` with `status = 'ACTIVE'` and block a student from having more than one `ACTIVE` device at once.
* **FR-07 (Per-Operation Biometric-Only Signing):** The native module shall enforce fresh strong biometric verification on every single check-in (`setUserAuthenticationRequired(true)` with 0 seconds validity and `AUTH_BIOMETRIC_STRONG` on Android; `SecAccessControl` with `.privateKeyUsage` and `.biometryCurrentSet` on iOS) with zero fallback to device PIN, pattern, or passcode.
* **FR-08 (Key Invalidation When Phone Biometrics Change):** If a student adds a new fingerprint or face in their phone's OS settings after registration (`setInvalidatedByBiometricEnrollment(true)` on Android or `.biometryCurrentSet` on iOS), the hardware key shall permanently change to `INVALIDATED` and require identity-verified re-enrolment.

### 3.3 Classroom Session Setup & Rotating QR Projection
* **FR-09 (Open Class Session):** A lecturer (`staff.role = 'LECTURER'`) shall open an attendance session in `SessionControl.tsx` (`POST /api/sessions`), storing `course_id` (referencing `courses.course_id`), `staff_id` (referencing `staff.staff_id`), lecture hall GPS coordinates (`room_lat`, `room_lng`), calibrated geofence radius (`geofence_radius_m`, 30–50m), and expected Common School Wi-Fi subnet (`wifi_subnet`) with `status = 'OPEN'`.
* **FR-10 (Project Rotating Server-Signed QR Code):** While the session is `OPEN`, `LiveQRDisplay.tsx` shall call `POST /api/sessions/:id/qr-token` every 15–30 seconds to fetch a newly signed HMAC/JWT QR token containing the session ID, single-use `qr_token_id`, and server issuance/expiry timestamps, displaying it as a high-contrast black-and-white vector SVG QR code (`qrcode.react`) with a live countdown ring.
* **FR-11 (Close Class Session):** When the lecturer closes the session (`PATCH /api/sessions/:id/close`), the server shall set `status = 'CLOSED'` and anchor the 2-hour auto-commit window and 24-hour review window for offline-queued records.

### 3.4 Online-First Student Check-In (`< 3s`)
* **FR-12 (Capture QR & Presence Signals Together):** When a student scans the projected QR code using `react-native-vision-camera`, the app shall capture high-accuracy GPS coordinates (latitude, longitude, accuracy radius) and Wi-Fi metadata (connection state, SSID, BSSID, local gateway IP) at the exact time of scan.
* **FR-13 (3-Second Online Challenge Request):** The app shall send the scanned QR token to `POST /api/attendance/challenges` with a 3-second `AbortController` timeout. If the server replies within 3 seconds, it validates the QR token and active device status for `matricule_number` and returns a single-use 32-byte server nonce (`expires_at < 60s`).
* **FR-14 (Instant Online Biometric Signing & Verification):** The app shall prompt the student's fingerprint or Face ID, sign the exact UTF-8 server nonce bytes inside hardware, and submit the ASN.1 DER Base64 signature plus GPS/Wi-Fi telemetry to `POST /api/attendance/verify` for immediate `PRESENT` (`sync_mode = 'ONLINE_REALTIME'`) confirmation.

### 3.5 Automatic Offline Failover & Campus-Gated Sync
* **FR-15 (Automatic 3-Second Offline Failover):** If the phone is offline or `POST /api/attendance/challenges` takes longer than 3 seconds, the client shall abort the HTTP call and switch automatically to offline signing without showing a stuck loading spinner.
* **FR-16 (Encrypted Local Offline Queue):** In offline mode, the native module shall sign the canonical UTF-8 payload `qrToken|matriculeNumber|deviceKeyId|lat|lng|wifiHash` after live biometric verification and store the signed bundle in encrypted local storage (`react-native-mmkv` / SQLite) with status `QUEUED_CAMPUS_SYNC`.
* **FR-17 (Client-Side Campus Wi-Fi Gate):** A background listener (`@react-native-community/netinfo`) shall check connectivity and upload queued bundles **only** when connected to the designated campus Wi-Fi network. On mobile data or external Wi-Fi, the app shall hold the queue and show: *"Connect to Campus Wi-Fi to sync pending attendance."*
* **FR-18 (Server-Side Campus IP Gate):** When `POST /api/attendance/verify` receives an `OFFLINE_CAMPUS_SYNC` bundle, Express middleware (`campusNetworkGate.middleware.ts`) shall check that the incoming request originates from the university's authorized campus IP/CIDR range, rejecting off-campus sync calls so the record stays queued on the phone.

### 3.6 Server Verification & Attendance Status Rules
* **FR-19 (Cryptographic & Anti-Replay Checks):** For every submission, the backend shall atomically verify that: (a) `biometric_devices.status = 'ACTIVE'` for the student's `matricule_number`, (b) the ECDSA P-256 signature matches `public_key_pem`, (c) the online nonce or offline `qr_token_id` has not been used (`consumed_at IS NULL`), and (d) the server-signed QR timestamp is valid (ignoring the student's phone clock).
* **FR-20 (Presence Check, Uniqueness & Final Verdict):** The backend shall check scan-time GPS distance against `room_lat`, `room_lng`, and `geofence_radius_m` (30–50m) and Common School Wi-Fi rules, enforcing `UNIQUE (matricule_number, session_id)` in PostgreSQL:
  * **PRESENT:** Assigned when cryptographic checks pass and either (a) `ONLINE_REALTIME` presence checks pass, or (b) `OFFLINE_CAMPUS_SYNC` arrives over campus Wi-Fi within 2 hours of session closure with valid presence signals.
  * **REVIEW_REQUIRED:** Assigned when cryptographic checks and QR authenticity pass, but indoor GPS drift is borderline, Wi-Fi verification is inconclusive, or a valid campus sync arrives between 2 and 24 hours after session closure.
  * **REJECTED:** Assigned when the QR token is expired or already used, the ECDSA signature fails, the device key is `REVOKED` or `INVALIDATED`, or an offline bundle arrives after 24 hours.

### 3.7 Lecturer Review Queue & Admin/Super-Admin Governance
* **FR-21 (Live & Campus-Synced Roster):** Lecturers shall monitor real-time check-ins and delayed campus syncs (`GET /api/sessions/:id/attendance`) on `lecturer-web`, displaying joined student details (`matricule_number`, `fullname`, `dept_name`, `level`), clear `ONLINE_REALTIME` and `OFFLINE_CAMPUS_SYNC` indicators, and roster export tools.
* **FR-22 (Exception Review Adjudication):** In `ReviewQueue.tsx`, lecturers shall inspect `REVIEW_REQUIRED` records—viewing `signature_verified`, `gps_verified`, `wifi_verified`, `scanned_at`, and `recorded_at`—and either confirm (`PRESENT`) or reject (`REJECTED`) each record (`PATCH /api/attendance/:id/review`) with a mandatory reason note saved in `security_audit_logs`.
* **FR-23 (Admin & Super-Admin Device Revocation & Re-Enrolment):** In `DeviceAdmin.tsx`, after checking a student's university ID card, an `ADMIN` or `SUPER_ADMIN` shall revoke a lost or stolen device (`DELETE /api/biometric/devices/:id`, setting `status = 'REVOKED'` and `revoked_at`) or clear an `INVALIDATED` binding so the student can register a new phone.
* **FR-24 (Auditable Non-Biometric Hardware Fallback):** Students whose phones lack Class 3 (`BIOMETRIC_STRONG`) hardware (`status = 'UNSUPPORTED'`) or have broken biometric sensors shall be checked in by an `ADMIN` or `SUPER_ADMIN` via `POST /api/attendance/manual-exception`, creating an auditable manual exception in `attendance_records` and `security_audit_logs`.

---

## 4. External Interface Requirements

### 4.1 User Interfaces (UI)
* **Student Mobile App (`mobile-app`):** Simple, clean mobile screens: `Onboarding` (student account sign-up with backend-generated matricule, department, and level / login), `DeviceBind` (one-time hardware biometric registration), `QRScanner` (full-screen camera scanner showing Online vs. Offline Queued status), `SyncQueue` (pending campus Wi-Fi sync list), and `History` (student's past attendance records by course). A development prototype may simulate device binding and display sample dashboard data, but it shall not represent those operations as real enrollment or attendance.
* **Lecturer & Admin Web Dashboard (`lecturer-web`):** High-contrast monochrome black-and-white web interface with core views: `SessionControl.tsx` (select course from `courses`, start/close class sessions, and set venue parameters), `LiveQRDisplay.tsx` (full-screen projector QR code with `QRCountdownRing`), `ReviewQueue.tsx` (review flagged check-ins with `TelemetryBadge` and `AuditModal`), `DeviceAdmin.tsx` (device revocation and manual exception console), and `SystemAdmin.tsx` (ADMIN/SUPER_ADMIN department creation, plus Super Admin management of `staff` and `courses`).

### 4.2 Hardware & OS Interfaces
* **Biometric Hardware:** Android Class 3 fingerprint/3D face sensors (`BiometricPrompt` + `CryptoObject`) and Apple Face ID / Touch ID (`LocalAuthentication` `LAContext`).
* **Secure Key Storage:** Android Keystore (TEE / StrongBox) and Apple Secure Enclave (`kSecAttrTokenIDSecureEnclave`).
* **Phone Sensors:** Rear camera (`react-native-vision-camera`), GPS receiver (`react-native-geolocation-service`), and Wi-Fi radio (`@react-native-community/netinfo`).

### 4.3 REST API Interfaces (Updated Backend Contracts)

| Method & Endpoint | Allowed Role | What It Does |
| :--- | :--- | :--- |
| `POST /api/auth/student/register` | Public | Registers a student with `fullname`, `email`, hashed `password`, `department_id`, and `level`; the server generates and returns the annual `LMUI-YY-NNNN` matricule and does not issue a token. |
| `POST /api/auth/student/login` | Public | Authenticates student credentials (`matricule_number` or `email` + `password`) and returns a student-scoped JWT token. |
| `GET /api/auth/student/me` | Student | Returns the profile associated with a valid student-scoped bearer token. |
| `POST /api/auth/login` | Lecturer / Admin / Super Admin | Authenticates institutional personnel against `staff` and returns a staff-scoped JWT carrying `staff_id` and `role` (blocks students). |
| `GET /api/departments`<br>`POST /api/departments` | GET: Public<br>POST: ADMIN / SUPER_ADMIN | Lists available academic departments (`dept_id`, `dept_name`) for onboarding or creates a department. Names are unique without regard to case. |
| `GET /api/courses`<br>`POST /api/courses` | GET: Staff / Student<br>POST: Super Admin | Lists courses (`course_id`, `course_name`, `course_code`) or registers a new course in `courses`. |
| `GET /api/staff`<br>`PATCH /api/staff/:staff_id/role` | Super Admin | Lists and manages institutional staff accounts in `staff` and assigns roles (`LECTURER`, `ADMIN`, `SUPER_ADMIN`). |
| `POST /api/staff` | ADMIN / SUPER_ADMIN | ADMIN creates `LECTURER` accounts only; SUPER_ADMIN may create `LECTURER`, `ADMIN`, or `SUPER_ADMIN` accounts. |
| `POST /api/biometric/devices/challenge` | Student | Generates a 32-byte random enrolment challenge bound to the authenticated student's `matricule_number`. |
| `POST /api/biometric/devices` | Student | Registers the student's ECDSA P-256 public key and attestation evidence in `biometric_devices` (1 active device per `matricule_number`). |
| `DELETE /api/biometric/devices/:id` | Admin / Super Admin | Marks a lost or compromised student device key as `REVOKED` and records `revoked_at`. |
| `POST /api/sessions` | Lecturer | Opens a new class session in `attendance_sessions` linked to `course_id` and `staff_id` with `room_lat`, `room_lng`, `geofence_radius_m`, and `wifi_subnet`. |
| `POST /api/sessions/:id/qr-token` | Lecturer (Owner) | Issues an HMAC/JWT-signed rotating QR token (15–30s TTL) bound to the session and server time. |
| `PATCH /api/sessions/:id/close` | Lecturer (Owner) | Closes an active session (`status = 'CLOSED'`) and anchors the 2h/24h offline sync windows. |
| `GET /api/sessions/:id/attendance` | Lecturer (Owner) / Admin / Super Admin | Fetches live and campus-synced attendance records joined with `students` (`matricule_number`, `fullname`, `level`), `departments`, and `biometric_devices`. |
| `POST /api/attendance/challenges` | Student | Validates the scanned QR token and issues a single-use 32-byte online nonce (`<3s` fast-fail). |
| `POST /api/attendance/verify` | Student | Verifies `ONLINE_REALTIME` nonces or `OFFLINE_CAMPUS_SYNC` bundles (with campus IP check) and saves attendance for `matricule_number`. |
| `PATCH /api/attendance/:id/review` | Lecturer (Owner) | Confirms (`PRESENT`) or rejects (`REJECTED`) a `REVIEW_REQUIRED` record and logs the `staff_id` decision in `security_audit_logs`. |
| `POST /api/attendance/manual-exception` | Admin / Super Admin | Records an audited non-biometric manual check-in for a student's `matricule_number` on `UNSUPPORTED` or broken-sensor devices. |

### 4.4 Communications & Network Interfaces
* All client-server requests shall run over encrypted **HTTPS (TLS)**.
* Online challenge calls (`POST /api/attendance/challenges`) shall enforce a **3-second (3,000 ms)** timeout before failing over to offline signing.
* Offline sync uploads shall be filtered by **campus IP/CIDR block** on the server and **campus Wi-Fi SSID/BSSID/gateway IP** on the mobile client.

---

## 5. Database Design Requirements (Updated PostgreSQL Schema)

### 5.1 Normalized Relational Tables & Columns
To prevent identity collisions and enforce clean academic hierarchies, the former single `users` table is replaced by four specialized entity tables (`departments`, `students`, `staff`, and `courses`) alongside five operational and security tables:

| Table Name | Exact Columns & Keys | Role in System |
| :--- | :--- | :--- |
| `departments` | `dept_id` (PK), `dept_name` (UNIQUE, NOT NULL) | Stores university academic departments (e.g., Software Engineering, Computer Science) referenced by student profiles. |
| `students` | `matricule_number` (PK), `fullname`, `email` (UNIQUE), `password` (hashed), `department_id` (FK → `departments.dept_id`), `level` (INTEGER), `created_at` | Stores enrolled student identities keyed directly by their official university `matricule_number`, academic department, and level. |
| `staff` | `staff_id` (PK), `staff_name`, `email` (UNIQUE), `password` (hashed), `role` (CHECK IN `'LECTURER'`, `'ADMIN'`, `'SUPER_ADMIN'`), `created_at` | Stores institutional personnel accounts and enforces strict role-based permissions across teaching, administration, and system governance. |
| `courses` | `course_id` (PK), `course_name`, `course_code` (UNIQUE, NOT NULL) | Defines university courses taught during attendance sessions, preventing free-text course code typos. |
| `biometric_devices` | `id` (PK), `matricule_number` (FK → `students.matricule_number`), `platform`, `key_id`, `public_key_pem`, `security_level`, `status`, `created_at`, `revoked_at` | Maps each student (via `matricule_number`) to their single active hardware-backed public key (`ACTIVE`, `INVALIDATED`, `REVOKED`, `UNSUPPORTED`). |
| `attendance_sessions` | `id` (PK), `course_id` (FK → `courses.course_id`), `staff_id` (FK → `staff.staff_id`), `room_lat`, `room_lng`, `geofence_radius_m`, `wifi_subnet`, `status`, `opened_at`, `closed_at` | Links each open/closed class session to an official course in `courses`, an owning lecturer in `staff`, and expected classroom geofence/Wi-Fi rules. |
| `authentication_challenges` | `id` (PK), `matricule_number` (FK → `students.matricule_number`), `device_id` (FK → `biometric_devices.id`), `session_id` (FK → `attendance_sessions.id`), `nonce_bytes`, `qr_token_id`, `expires_at`, `consumed_at` | Tracks single-use online nonces and consumed offline QR token IDs per student to block replay attacks. |
| `attendance_records` | `id` (PK), `matricule_number` (FK → `students.matricule_number`), `session_id` (FK → `attendance_sessions.id`), `device_id` (FK), `challenge_id` (FK), `sync_mode`, `signature_verified`, `gps_verified`, `wifi_verified`, `status`, `scanned_at`, `recorded_at` — with `UNIQUE (matricule_number, session_id)` | Stores final attendance status (`PRESENT`, `REVIEW_REQUIRED`, `REJECTED`), `sync_mode`, and presence check flags per student and class session. |
| `security_audit_logs` | `id` (PK), `actor_type` (`'STUDENT'` \| `'STAFF'` \| `'SYSTEM'`), `actor_id`, `device_id`, `event_type`, `outcome`, `reason_code`, `metadata_json`, `created_at` | Immutable append-only audit trail recording both student (`matricule_number`) and staff (`staff_id`) actions, failed signatures, off-campus sync blocks, review decisions, manual exceptions, and device revocations. |

### 5.2 Data Integrity & Privacy Rules
* **No Private Keys or Biometrics in DB:** Private keys, facial images, and fingerprint templates shall never be stored in PostgreSQL.
* **Referential Integrity Across Entities:** Every student must belong to a valid `dept_id` in `departments`; every attendance session must reference a valid `course_id` in `courses` and an owning `staff_id` in `staff`; and every attendance record must reference a valid `matricule_number` in `students`.
* **Atomic Single-Use Consumption:** Each verification transaction shall mark `consumed_at` on the online nonce or `qr_token_id` and insert the `attendance_records` row atomically under `UNIQUE (matricule_number, session_id)` so a QR code or nonce can never be reused.
* **Immutable Audit Trail:** `security_audit_logs` shall be append-only; no `LECTURER`, `ADMIN`, or `SUPER_ADMIN` user can delete or modify existing log rows.

---

## 6. Non-Functional Requirements

| Req. ID | Quality Area | Exact Measurable Requirement |
| :--- | :--- | :--- |
| **NFR-01** | Hardware Key Security | Private signing keys must be generated inside Android Keystore or Apple Secure Enclave (`kSecAttrAccessibleWhenUnlockedThisDeviceOnly`) and must never be exportable to JavaScript or sent over the network. |
| **NFR-02** | Biometric-Only Enforcement | 100% of cryptographic attendance signings must require strong biometric verification (`AUTH_BIOMETRIC_STRONG` / `.biometryCurrentSet`) with 0% fallback to device PIN, pattern, or passcode. |
| **NFR-03** | Replay & Clock Tamper Prevention | Rotating QR tokens must expire in 15–30 seconds, online nonces must expire in `< 60` seconds, replay acceptance must be 0%, and the server must ignore student phone clocks completely. |
| **NFR-04** | Campus-Gated Sync Isolation | Offline queues must be encrypted at rest (MMKV / SQLite) and achieve 0% off-campus sync acceptance over cellular data or non-campus Wi-Fi across both client (`NetInfo`) and server (campus IP/CIDR) gates. |
| **NFR-05** | Privacy & Legal Compliance | 0% raw biometric data (no facial images, embeddings, or fingerprint templates) may be captured, transmitted, or stored, complying with NIST SP 800-63B-4 and Republic of Cameroon Law No. 2024/017. |
| **NFR-06** | Online Check-In Latency | Under healthy campus network connectivity, end-to-end online check-in must complete in `< 3` seconds. |
| **NFR-07** | Fast-Fail Offline Cutoff | When network latency exceeds 3 seconds, the mobile app must abort the online request and trigger offline biometric signing automatically. |
| **NFR-08** | Sync Window Accuracy | Valid campus-synced offline bundles arriving within 2 hours of session closure must auto-commit as `PRESENT`; bundles arriving between 2 and 24 hours must route to `REVIEW_REQUIRED`. |
| **NFR-09** | Indoor GPS Calibration | Classroom geofences must support configurable 30–50 meter radius tolerances alongside Common School Wi-Fi subnet checks to prevent false rejections inside concrete lecture halls. |
| **NFR-10** | Full Auditability | Every device revocation, manual exception check-in, review queue approval/rejection, staff/course governance change, and security failure must be logged in `security_audit_logs`. |
| **NFR-11** | Sustainability & Low Cost | Built on open-source technologies (React Native, Node.js, PostgreSQL) using students' existing smartphones (BYOD) and standard classroom laptops/projectors with no proprietary biometric scanners. |

---

## 7. Risk Management, Acceptance Testing & Delivery Schedules

### 7.1 Project Risk Management & Mitigation Plan

| Identified Risk | Likelihood | Impact | Mitigation Strategy |
| :--- | :--- | :--- | :--- |
| **Unstable Campus Internet Mid-Session** | High | High | Implement a 3-second fast-fail HTTP timeout with automatic failover to an encrypted local queue (MMKV/SQLite) and campus-gated background sync. |
| **Indoor GPS Drift & Device Sensor Variation** | Medium | Medium | Calibrate a 30–50m geofence radius alongside Common School Wi-Fi subnet checks and route borderline cases to `REVIEW_REQUIRED`. |
| **Biometric Enrolment Change or Lost Phone** | Low | High | Enforce automatic hardware key invalidation on biometric updates and provide an admin-verified device revocation and re-enrolment workflow (plus manual check-in fallback for `UNSUPPORTED` devices). |
| **Compressed 30-Day Delivery Schedule** | Medium | Medium | Execute parallel Agile workstreams across all 4 PowerCode Solutions team members with frozen REST API contracts and the 9-table PostgreSQL schema from Day 5. |

### 7.2 System Acceptance Test Matrix

| Test ID | Test Scenario | How We Test It | Expected Pass Result |
| :--- | :--- | :--- | :--- |
| **AT-01** | Staff vs. Student Role Isolation | Try logging into `lecturer-web` via `POST /api/auth/login` using a student's credentials from `students`. | Server rejects login with HTTP 403; web dashboard blocks access and directs the student to the React Native mobile app. |
| **AT-02** | Single-Device Hardware Binding | Register Phone A for a student's `matricule_number`, then attempt to register Phone B while Phone A is still `ACTIVE`. | Phone A binds as `ACTIVE`; Phone B registration is rejected until an `ADMIN` or `SUPER_ADMIN` revokes Phone A. |
| **AT-03** | Online Classroom Check-In (`< 3s`) | Student scans live projected QR on campus Wi-Fi with healthy internet (`< 3s`) and authenticates with fingerprint/Face ID. | Server nonce signed; ECDSA, QR, Geofence, and Wi-Fi checks pass; status becomes `PRESENT` (`ONLINE_REALTIME`) in under 3 seconds. |
| **AT-04** | 3-Second Fast-Fail Offline Failover | Disconnect internet after QR projection; student scans QR and authenticates biometrically. | Client aborts HTTP after 3s, signs canonical QR bundle on device hardware, and saves it encrypted as `QUEUED_CAMPUS_SYNC`. |
| **AT-05** | Off-Campus Sync Block | With a queued offline check-in on the phone, connect to mobile data or external home Wi-Fi. | Client Sync Gate holds the queue on the phone; server rejects any manual API call from a non-campus IP address. |
| **AT-06** | Campus Wi-Fi Auto-Sync (`< 2 Hours`) | Reconnect the student phone to designated campus Wi-Fi within 2 hours of session closure. | NetInfo triggers automatic upload; backend validates QR signature, ECDSA, and campus IP → `PRESENT` (`OFFLINE_CAMPUS_SYNC`). |
| **AT-07** | Late Campus Sync Review (2–24 Hours) | Sync a valid offline bundle between 2 and 24 hours after session end. | Record appears in `ReviewQueue.tsx` as `REVIEW_REQUIRED`; lecturer approval updates status to `PRESENT` and logs an entry in `security_audit_logs`. |
| **AT-08** | Phone Clock Rollback Attempt | Student rolls their phone clock back 1 hour before scanning an expired QR or syncing offline. | Server ignores the phone clock and checks only the server-signed QR timestamp → expired tokens are rejected. |
| **AT-09** | Biometric Enrolment Change | Add a new fingerprint or face in phone settings after device registration, then try checking in. | Hardware key automatically becomes `INVALIDATED`; app guides the student through identity-verified re-enrolment. |
| **AT-10** | Admin Device Revocation | An `ADMIN` or `SUPER_ADMIN` revokes a student's active device key in `DeviceAdmin.tsx` (`DELETE /api/biometric/devices/:id`). | `biometric_devices.status` changes to `REVOKED`; any further check-in attempts from that device are immediately rejected. |
| **AT-11** | Super Admin Academic & Staff Governance | `SUPER_ADMIN` creates a department, a course, and a `LECTURER` account, while an `ADMIN` attempts the same action. | `SUPER_ADMIN` requests succeed and log to `security_audit_logs`; `ADMIN` governance requests are rejected with HTTP 403. |

### 7.3 Delivery Schedules & Resource Requirements

#### A. Accelerated 30-Day Project Delivery Schedule (Academic Proposal Baseline)

| Milestone Window | Objective Focus | Required Deliverables |
| :--- | :--- | :--- |
| **By Day 5** | Requirement & Architecture Specification | Elicit classroom operational/security rules; finalize dual-mode online/offline cryptographic architecture, normalized 9-table PostgreSQL schema (`departments`, `students`, `staff`, `courses`, and security/session tables), and frozen REST API contracts across all 4 team members. |
| **By Day 18** | Software Prototype Development | Build and integrate the React Native student app, Kotlin/Swift native biometric signing modules, rotating QR/Geofence/Wi-Fi telemetry services, Node.js/Express API, and React lecturer/admin web dashboard. |
| **By Day 25** | Performance & Security Stress Testing | Validate `< 3s` online check-in latency, `0%` replay or off-campus sync acceptance, and `100%` biometric-only key enforcement without PIN fallback. |
| **By Day 30** | Field Validation & Documentation | Run controlled pilot evaluation with 20–40 consenting student participants at a selected university in Buea and deliver complete technical documentation and source code repositories. |

#### B. Detailed Six-Sprint Engineering Roadmap (V1.2 Technical Architecture)

| Sprint Window | Engineering Focus | Concrete Technical Outputs |
| :--- | :--- | :--- |
| **Sprint 1 (Days 1–10)** | Backend & React Native Foundation | PostgreSQL schema (`departments`, `students`, `staff`, `courses`, `biometric_devices`, `attendance_sessions`, `authentication_challenges`, `attendance_records`, `security_audit_logs`), separate student/staff auth APIs, React Native TypeScript app skeleton, and `SessionControl.tsx` starter. |
| **Sprint 2 (Days 11–20)** | Android Native Biometric Module | Kotlin TurboModule (`BiometricAttendanceModule.kt`) with Android Keystore P-256 key generation and `BiometricPrompt` `CryptoObject` signing. |
| **Sprint 3 (Days 21–30)** | Device Enrolment & Online Verification | End-to-end onboarding flow, public key & attestation registry bound to `matricule_number`, 32-byte challenge nonce engine, and Node.js ECDSA verification. |
| **Sprint 4 (Days 31–40)** | QR Scanner, Presence & Offline Sync Queue | VisionCamera QR scanner, rotating QR generator (`LiveQRDisplay.tsx`), Geofencing (30–50m), Common School Wi-Fi check, and 3s fast-fail MMKV/SQLite queue. |
| **Sprint 5 (Days 41–50)** | iOS Native Module & Campus Sync Gate | Swift Secure Enclave / `LAContext` module (`BiometricAttendanceModule.swift`), two-layer Campus IP/NetInfo sync gate, lecturer `ReviewQueue.tsx`, admin `DeviceAdmin.tsx`, and Super Admin `SystemAdmin.tsx`. |
| **Sprint 6 (Days 51–60)** | Security Testing & Pilot Evaluation | Offline failover & replay penetration tests, campus Wi-Fi/GPS calibration, and pilot trial with consenting cohort. |

#### C. Required Project Resources (Proposal Baseline)

| Resource Category | Required Items | Project Purpose |
| :--- | :--- | :--- |
| **Cloud & APIs** | Hetzner Cloud CX23 VPS (`docker-compose.yml` + `Caddyfile` + PostgreSQL 16) | Hosts the Node.js/Express API, automatic Let's Encrypt TLS certificates, pilot APK download endpoint, and React lecturer/admin web dashboard. |
| **Hardware / Testing** | USB-C OTG Debug Cables & Campus Router/Wi-Fi Test Kit | Supports physical Android/iOS native module debugging and Wi-Fi BSSID/subnet calibration. |
| **Field Testing** | Pilot Cohort Mobile Data & Campus Field Evaluation Logistics | Supports the 20–40 student pilot trial and online/offline network failover tests. |
| **Documentation** | Technical Report Printing, Binding & Defense Materials | Covers the final Btech dissertation, SRS/architecture manuals, and defense copies. |

---

## 8. References
* Hendrawan, J., Perwitasari, I. D., & Maulana, F., "QR Code-Based Attendance Systems in Education: A Systematic Literature Review on Data Accuracy and Sustainable School Management" (Primary Literature Review).
* ISO/IEC/IEEE 29148:2018, *Systems and software engineering — Life cycle processes — Requirements engineering*.
* Nwabuwe, A., Sanghera, B., Alade, T., & Olajide, F., "Fraud Mitigation in Attendance Monitoring Systems Using Dynamic QR Code, Geofencing and IMEI Technologies," *International Journal of Advanced Computer Science and Applications (IJACSA)*, vol. 14, no. 4, pp. 938–945, 2023.
* Gaftandzhieva, S., & Lyavova, G., "AttendEase: Fraud-Resistant Attendance Tracking in Higher Education Using Dynamic Tokens and Geofencing," *International Journal of Advanced Computer Science and Applications (IJACSA)*, vol. 17, no. 9, 2026.
* Republic of Cameroon, Law No. 2024/017 of 23 December 2024 relating to Personal Data Protection in Cameroon, Yaoundé, 2024.
* NIST SP 800-63B-4, *Digital Identity Guidelines — Authentication and Authenticator Management*, 2025.
* Official Platform Documentation: React Native Native Modules (Android Kotlin & iOS Swift), Android BiometricPrompt & CryptoObject, Android Keystore System & Key Attestation, Apple Secure Enclave Key Protection, and Apple LocalAuthentication (`LAContext`).