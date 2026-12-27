# Classroom Attendance Deployment Architecture and Implementation Guide

> **Project:** Design and Evaluation of a Privacy-Aware Native Biometric Student Attendance System with Multi-Signal Physical Presence Verification for a Selected University in Buea
> **Document:** Production and pilot deployment architecture guide - **Version:** 1.1

## Document control

| Attribute | Specification |
| --- | --- |
| Engineering team | PowerCode Solutions - Obase Clinton Ekole (team lead), Epale Macbright, Njingti Betrand, Nzegge Ngabe Bless |
| Institution | Landmark Metropolitan Institute, Buea, Cameroon |
| Cloud server | Hetzner Cloud CX23 - 2 vCPU - 4 GB RAM - 40 GB NVMe - 20 TB bandwidth - EU-Central (`fsn1` Falkenstein or `nbg1` Nuremberg) |
| Orchestration and proxy | Docker Engine, Docker Compose, and Caddy 2 with automatic Let's Encrypt TLS |
| Application tiers | React lecturer/admin dashboard (`lecturer-web`), React Native student app (`mobile-app`), Node.js/Express API (`backend`), PostgreSQL 16 (`db`) |
| Pilot scope | 20-40 consenting student participants |
| Visual theme | Monochrome black and white |

## Contents

1. [Infrastructure overview](#1-end-to-end-infrastructure-overview)
2. [Lecturer and administrator dashboard](#2-lecturer-and-administrator-web-dashboard-lecturer-web)
3. [Student mobile application](#3-student-mobile-application)
4. [Backend REST API](#4-backend-rest-api)
5. [PostgreSQL database](#5-postgresql-database)
6. [Production configuration](#6-production-configuration)
7. [Deployment runbook](#7-deployment-runbook)

## Architecture at a glance

```mermaid
flowchart LR
    student[Student mobile app] -->|HTTPS| caddy[Caddy reverse proxy]
    staff[Lecturer and admin browsers] -->|HTTPS| caddy
    caddy -->|Static dashboard assets| web[React dashboard]
    caddy -->|/api requests| api[Node.js / Express API]
    caddy -->|APK downloads| apk[Read-only downloads]
    api -->|Private Docker network| db[(PostgreSQL 16)]
    student -.->|Encrypted offline queue; sync only on campus Wi-Fi| caddy
```

The mobile client uses a 3-second online fast-fail. Offline bundles remain encrypted on the phone and are uploaded only through the campus network gate. Caddy is the public HTTPS entry point; PostgreSQL is not exposed on a host port.

## 1. End-to-End Infrastructure Overview

### 1.1 Why Hetzner Cloud CX23 + Docker Compose + Caddy Was Selected

The deployment is designed around the system's real-time and network-security requirements:

1. **Three-second online fast-fail (FR-12, NFR-07):** The mobile app aborts `POST /api/attendance/challenges` if the server does not respond within 3,000 ms, then switches to `OFFLINE_CAMPUS_SYNC`. An always-on VPS avoids the cold-start delays associated with sleeping free-tier hosts. The guide estimates approximately 120-160 ms round-trip latency from Buea to Germany; validate actual latency during the pilot.
2. **Campus IP gate (FR-17, NFR-04):** `campusNetworkGate.middleware.ts` checks `req.ip` so queued attendance bundles upload only from the authorized campus Wi-Fi network. Caddy sits directly in front of Express to preserve the intended forwarding chain.
3. **Single HTTPS origin:** Caddy serves the compiled dashboard, API, and pilot APK download path under one domain, simplifying TLS and avoiding cross-origin preflight requests.

### 1.2 Four-Tier Deployment Topology Summary

| System part | Technology stack | Deployment medium | Network and security boundary |
| --- | --- | --- | --- |
| Lecturer and admin dashboard (`lecturer-web`) | React, TypeScript, Tailwind CSS, `qrcode.react` | Static `dist/` bundle served by Caddy on Hetzner CX23 | Public HTTPS; JWT role checks block student accounts with HTTP 403 |
| Student mobile app (`mobile-app`) | React Native, TypeScript, Kotlin (`BiometricAttendanceModule.kt`), Swift (`BiometricAttendanceModule.swift`) | Pilot APK via Caddy; iOS via TestFlight/Xcode USB; rollout via Google Play and unlisted App Store app | Outbound HTTPS to `/api/*`; encrypted MMKV/SQLite offline queue gated by campus Wi-Fi checks |
| Backend REST API (`backend`) | Node.js, Express, TypeScript | Persistent Docker container on port 4000 in `docker-compose.yml` | Reachable only through Caddy on the Docker bridge; trust proxy configured for campus IP inspection |
| Relational database (`db`) | PostgreSQL 16 (`postgres:16-alpine`) | Persistent Docker container with named `pg_data` volume | Isolated on Docker network; no host port mapping; daily backups |

## 2. Lecturer and Administrator Web Dashboard (`lecturer-web`)

### 2.1 Build & Compilation Pipeline

Because lecturer-web is a single-page application (SPA) used by lecturers on classroom laptops/projectors and by administrators on desktop browsers, it does not need a separate Node.js runtime server in production. Instead, it is compiled into static HTML, CSS, and JavaScript assets:

1. **Configure production API base URL:** Set `VITE_API_BASE_URL=/api` (or https://attendance.yourdomain.com/api) in `lecturer-web/.env.production` so API calls route cleanly through Caddy on the exact same domain.
2. **Generate the static production bundle:** Run `npm ci && npm run build` inside `lecturer-web/` to output the minified static bundle into `lecturer-web/dist/`.
3. **Verify projector QR assets:** Confirm that `LiveQRDisplay.tsx` renders vector SVG QR codes (`qrcode.react`) with crisp monochrome black-on-white contrast so lecture-hall projectors display scannable 15–30 second rotating tokens clearly even under bright room lighting.
### 2.2 Serving via Caddy Reverse Proxy & SPA Routing

Caddy serves lecturer-web/dist directly from disk (mounted read-only at /srv/lecturer-web inside the Caddy container) with automatic Gzip/Zstd compression, HTTP/2 and HTTP/3 support, and automatic Let's Encrypt TLS:
- **SPA history fallback** (`try_files {path} /index.html`): Ensures direct browser refreshes on routes such as /sessions, /live-qr, /review-queue, or /device-admin load index.html cleanly instead of returning HTTP 404.
- **Static asset caching:** Hashed JavaScript and CSS bundles in /assets/* are cached aggressively by the browser, while index.html is served with `Cache-Control: no-cache` so lecturers always load the latest dashboard version immediately after a deployment.
### 2.3 Channel & Role Access Protection

- **Strict student exclusion:** Even though lecturer-web is reachable over HTTPS by classroom browsers, the login endpoint (POST /api/auth/login) and auth.middleware.ts reject any token with role = 'STUDENT' (HTTP 403), directing students exclusively to the React Native mobile app.
- **Monochrome projector readiness:** The black-and-white interface ensures high legibility across SessionControl.tsx, `LiveQRDisplay.tsx`, ReviewQueue.tsx, and DeviceAdmin.tsx on any classroom display hardware.

## 3. Student Mobile Application

Because mobile-app bridges JavaScript/TypeScript to custom native hardware security modules (BiometricAttendanceModule.kt on Android and BiometricAttendanceModule.swift on iOS), it must be compiled into signed native release packages rather than run through a Metro development server. Deployment follows a two-stage strategy tailored first to the 30-day campus pilot (20–40 students) and then to university-wide rollout .
### 3.1 Android Deployment Strategy

1. Stage A — Campus Pilot (Direct Signed Release APK via Hetzner Caddy — $0):
   - Generate a dedicated production signing keystore once before Day 1 of the pilot: `keytool -genkeypair -v -storetype PKCS12 -keystore powercode-release.keystore -alias powercode-key -keyalg RSA -keysize 2048 -validity 10000`
   - Configure signing credentials in `android/gradle.properties` and build the standalone release binary: `cd android && ./gradlew assembleRelease`
   - Copy `android/app/build/outputs/apk/release/app-release.apk` to `/srv/downloads/student-app.apk` on the Hetzner VPS.
   - During pilot onboarding in class, students scan a setup QR code pointing to https://attendance.yourdomain.com/downloads/student-app.apk, download the signed APK over HTTPS, and tap Install.
2. Stage B — University-Wide Rollout (Google Play Store .aab):
   - Build a signed Android App Bundle (`cd android && ./gradlew bundleRelease` → `app-release.aab`) targeting Android 16 (API level 36) to satisfy Google Play's mandatory target SDK policy.
   - Distribute via Google Play Console ($25 one-time registration fee) on the Closed Testing or Production track so updates install automatically without browser "Unknown Sources" prompts.
### 3.2 iOS Deployment Strategy

1. Stage A — Campus Pilot (Apple TestFlight or Direct Xcode USB Provisioning):
   - Recommended Over-the-Air Pilot Path (TestFlight): Using an Apple Developer Program account ($99/year), archive the iOS project in Xcode (Product -> Archive) or via EAS Build (`eas build --platform ios --profile preview`) with Apple App Attest and Face ID (NSFaceIDUsageDescription) entitlements

enabled. Share a single public TestFlight invite link with pilot iPhone users for instant installation without collecting individual device UDIDs.
   - Zero-Budget Lab Path (Direct Xcode USB + Admin Exception Fallback): If no paid Apple Developer account is available during the 30-day pilot, provision 1–3 test iPhones directly over USB using Xcode and a personal Apple ID (valid for 7 days per build). Any pilot student whose iOS device cannot be provisioned or lacks Class 3 biometric hardware is checked in through the audited admin fallback endpoint (POST /api/attendance/manual-exception per FR-23).
2. Stage B — University-Wide Rollout (Apple App Store Unlisted App):
   - Archive using Xcode 26 or later with the iOS 26 SDK and submit to App Store Connect configured as an Unlisted App, keeping it hidden from public App Store search while allowing any student with the university's direct link to install it seamlessly.
### 3.3 Mobile Release Hardening Rules (Critical for Biometric & Offline Integrity)

| Release rule | Technical implementation | Why it matters |
| --- | --- | --- |
| Immutable release signing key | Keep `powercode-release.keystore` backed up securely across the four-person team; do not regenerate it during the pilot. | Changing the signing certificate prevents in-place APK upgrades. Reinstalling can erase the encrypted queue and orphan the Android Keystore key, requiring revocation and re-enrolment. |
| Production configuration | Set `API_BASE_URL=https://attendance.yourdomain.com/api`, `FAST_FAIL_TIMEOUT_MS=3000`, and campus Wi-Fi matching rules in `mobile-app/.env.production` before release builds. | Ensures fast-fail and NetInfo campus Wi-Fi checks work without developer overrides. |
| ProGuard/R8 native bridge keep rules | Add `-keep class com.powercode.attendance.* {*;}` to `android/app/proguard-rules.pro` when `minifyEnabled true`. | Prevents release shrinking/renaming from removing `BiometricAttendanceModule.kt` methods invoked by React Native. |

## 4. Backend REST API

### 4.1 Containerization & Runtime Architecture

The backend service (backend/) runs as an always-on Node.js 20 LTS Alpine container inside docker-compose.yml, listening on internal port 4000 (not exposed directly to the public internet):
- **Single-hop reverse-proxy routing:** Caddy terminates external HTTPS traffic on port 443 and forwards all /api/* requests over the internal Docker bridge network to http://backend:4000 .
- **Zero cold-start latency:** Because the container runs continuously on Hetzner CX23, cryptographic verification (crypto.service.ts), challenge nonce issuance (challenge.service.ts), and geofence/Wi-Fi telemetry checks (presence.service.ts) execute in milliseconds, keeping total online check-in time well below the 3-second (< 3,000 ms) ceiling.
### 4.2 Express Proxy & Campus IP Gate Configuration

To enforce FR-17 and NFR-04 (0% off-campus sync acceptance), Express must only trust a verified Caddy proxy:
1. Configure `TRUSTED_PROXY_CIDRS` with only the exact Caddy proxy peer address/range and restrict backend network access so clients cannot connect directly from that range. The backend validates these CIDRs and uses Express's `req.ip`; do not use `app.set('trust proxy', 1)` or trust arbitrary forwarded headers. With no trusted proxy range configured, forwarded headers are ignored.
2. Campus CIDR Validation (`campusNetworkGate.middleware.ts`): When POST /api/attendance/verify receives a payload with sync_mode = 'OFFLINE_CAMPUS_SYNC', the middleware verifies that `req.ip` falls inside the address ranges of an active campus Wi-Fi network stored in `campus.wifi_configs` (managed by ADMIN/SUPER_ADMIN). Requests from mobile carrier IPs or off-campus home Wi-Fi are

rejected immediately and logged in security_audit_logs, keeping the bundle safely queued on the student's phone until they return to campus.

### 4.3 Express Rate Limiting & Transport Headers

The API applies in-memory per-client-IP limits over a rolling 15-minute window:

- General API: 1,200 requests per IP.
- Public student registration/login and staff login: 120 requests per IP, in
  addition to the general limit.
- Liveness and readiness endpoints are exempt for container health checks.

Tune the limits with `API_RATE_LIMIT_MAX` and `AUTH_RATE_LIMIT_MAX` after
reviewing pilot traffic, particularly when many students share a campus NAT
address. A 429 response includes standard rate-limit headers and `Retry-After`.
The default memory store is for this single-process deployment; use a shared
store before running multiple API replicas.

Caddy terminates TLS and redirects public HTTP to HTTPS. Express does not
redirect because it only accepts private-network proxy traffic. In production,
Express Helmet and Caddy use the same one-year HSTS policy with
`includeSubDomains; preload`; Caddy replaces the upstream header before
returning the response so there is one consistent HSTS header. Do not enable
subdomain coverage or preload until every subdomain is HTTPS-ready.

### 4.4 Production Environment Variables (backend/.env)

All secrets belong in `/opt/powercode-attendance/backend/.env`, outside Git, with file permissions set to `600`. The values shown are examples; replace the sample credentials with unique generated secrets before deployment.

```dotenv
NODE_ENV=production
PORT=4000
DATABASE_URL=postgresql://powercode_admin:StrongGeneratedDbPassword2026@db:5432/powercode_attendance
JWT_SECRET=LongRandom64CharHexSigningSecretForRoleTokens
QR_HMAC_SECRET=LongRandom64CharHexSigningSecretForRotatingQRTokens
QR_TTL_SECONDS=20
ONLINE_NONCE_TTL_SECONDS=45
CAMPUS_CIDR_RANGES=196.202.0.0/16,127.0.0.1/32
ALLOWED_ORIGIN=https://attendance.yourdomain.com
```

## 5. PostgreSQL Database

### 5.1 Isolated Container & Persistent Storage

The database runs using the official postgres:16-alpine Docker image inside docker-compose.yml:
- **Strict network isolation:** No ports: mapping is declared on the db service. Only the backend container on the private Docker network can connect to db:5432, completely shielding PostgreSQL from external port scanners and brute-force attacks.
- **Persistent volume (`pg_data`):** Database files are stored in the named Docker volume pg_data (/var/lib/postgresql/data), ensuring all attendance records, registered device public keys, and audit logs survive container rebuilds and server reboots.

### 5.2 Schema Initialization & Data Integrity Enforcement

Upon first startup, database migrations initialize the six core tables defined in the SRS:
1. users (storing STUDENT, LECTURER, and ADMIN accounts)
2. biometric_devices (storing non-sensitive ECDSA P-256 public_key_pem, security_level, and status: ACTIVE, INVALIDATED, REVOKED, UNSUPPORTED)
3. attendance_sessions (storing hall_id and a copy of the hall's room_lat, room_lng and geofence_radius_m, 10–50m); lecture halls, campus Wi-Fi networks and their many-to-many links live in the campus schema
4. authentication_challenges (enforcing atomic single-use consumed_at locks on 32-byte online nonces and qr_token_id values)
5. attendance_records (enforcing UNIQUE (student_id, session_id) at the database constraint level so duplicate check-ins are impossible)
6. security_audit_logs (configured as an append-only audit table with database-level permissions blocking UPDATE or DELETE operations)
### 5.3 Automated Daily Backups

A daily Linux `crontab` job on the Hetzner VPS dumps and compresses the database at 02:00 WAT:

```cron
0 2 * * * docker exec powercode-db pg_dump -U powercode_admin powercode_attendance | gzip > /opt/powercode-backups/attendance_$(date +\%F).sql.gz
```

## 6. Production Configuration

### 6.1 Production Caddyfile (`/opt/powercode-attendance/Caddyfile`)

```caddy
attendance.yourdomain.com {
    encode zstd gzip

    header {
        -Strict-Transport-Security
        Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "strict-origin-when-cross-origin"
    }

    # Proxy REST API requests to Express.
    handle /api/* {
        reverse_proxy backend:4000
    }

    # Serve the signed pilot APK over HTTPS.
    handle /downloads/* {
        root * /srv
        file_server
    }

    # Serve the compiled lecturer/admin dashboard.
    handle {
        root * /srv/lecturer-web
        try_files {path} /index.html
        file_server
    }
}
```

### 6.2 Production `docker-compose.yml` (`/opt/powercode-attendance/docker-compose.yml`)

```yaml
services:
  caddy:
    image: caddy:2-alpine
    container_name: powercode-caddy
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "443:443/udp"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - ./lecturer-web/dist:/srv/lecturer-web:ro
      - ./downloads:/srv/downloads:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      backend:
        condition: service_healthy
    networks:
      - powercode_net

  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: powercode-backend
    restart: unless-stopped
    env_file:
      - ./backend/.env
    expose:
      - "4000"
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:4000/api/health"]
      interval: 15s
      timeout: 3s
      retries: 3
    depends_on:
      db:
        condition: service_healthy
    networks:
      - powercode_net

  db:
    image: postgres:16-alpine
    container_name: powercode-db
    restart: unless-stopped
    environment:
      POSTGRES_DB: powercode_attendance
      POSTGRES_USER: powercode_admin
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - pg_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U powercode_admin -d powercode_attendance"]
      interval: 10s
      timeout: 3s
      retries: 5
    networks:
      - powercode_net

volumes:
  caddy_data:
  caddy_config:
  pg_data:

networks:
  powercode_net:
    driver: bridge
```

## 7. Deployment Runbook

### 7.1 Server Provisioning & Firewall Setup (Hetzner Cloud CX23)

1. **Create server:** Provision an Ubuntu 24.04 LTS CX23 instance in Hetzner Cloud (fsn1 or nbg1) with SSH key authentication enabled and a dedicated public IPv4 address.
2. **Configure DNS:** Create an A record at your domain registrar pointing attendance.yourdomain.com to the Hetzner CX23 IPv4 address.
3. **Harden the host firewall (UFW):** Allow only SSH (22), HTTP (80 for Let's Encrypt ACME challenge), and HTTPS (443):

   ```bash
   ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable
   ```

4. **Install Docker and the Compose plugin:** Install `docker-ce`, `docker-ce-cli`, `containerd.io`, and `docker-compose-plugin` from the official Docker Ubuntu repository.
### 7.2 Build, Launch & Pre-Pilot Verification Checklist

1. **Clone the repository and build the frontend:** Clone powercode-attendance-system/into /opt/powercode-attendance, build lecturer-web/dist, and copy app-release.apk into / opt/powercode-attendance/downloads/student-app.apk .
2. **Start services and run migrations:** Execute `docker compose up -d --build` and run the PostgreSQL schema migration (`docker exec powercode-backend npm run migrate`). Caddy will automatically obtain and activate the Let's Encrypt TLS certificate within seconds.
3. **Execute pre-pilot verification checks:**
   - Check 1 (TLS & Web Dashboard): Open `https://attendance.yourdomain.com` in a browser, confirm a valid padlock certificate, and verify LECTURER and ADMIN logins succeed while a STUDENT login is rejected with HTTP 403.
   - Check 2 (Pilot APK Download): Open `https://attendance.yourdomain.com`/ downloads/student-app.apk on an Android test device and confirm clean HTTPS download and installation.
   - Check 3 (Online < 3s Check-In): Connect a registered test phone to campus Wi-Fi, scan a projected rotating QR code, authenticate with fingerprint/Face ID, and confirm status = 'PRESENT' (sync_mode = 'ONLINE_REALTIME') completes in under 3 seconds.
   - Check 4 (Campus IP Gate): Switch the phone to cellular data with a queued offline check-in and confirm that both the mobile NetInfo gate and campusNetworkGate.middleware.ts block off-campus sync uploads (0% acceptance) until reconnected to campus Wi-Fi.
