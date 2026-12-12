# PowerCode Classroom Attendance System

A privacy-aware attendance platform for higher-education classrooms. The
project's goal is to make classroom check-ins harder to forge while remaining
usable when campus connectivity is unreliable.

> **Implementation status:** The Software Requirements Specification (SRS)
> describes the target system and roadmap, not a claim that every feature is
> already implemented. The current repository contains the mobile, web, and API
> foundations; the biometric check-in, attendance, and administration workflows
> are still planned work. See [Current implementation](#current-implementation)
> and [Roadmap](#roadmap).

## Project scope

The target system has two user channels:

- **Students** use an Android or iOS app to enroll, bind one personal device,
  scan a classroom QR code, and view their attendance history.
- **Lecturers and administrators** use a web dashboard to manage class
  sessions, project rotating QR codes, review flagged records, and administer
  staff, courses, and student devices according to their roles.

The attendance design combines a short-lived, server-signed classroom QR token
with a hardware-protected device key and classroom presence signals. When online
verification is unavailable, the mobile app is intended to queue a signed
check-in locally and submit it only after the device meets the campus network
policy.

### Privacy and security principles

- Biometrics unlock signing on the student's device; biometric templates and
  images are not sent to or stored by the service.
- Private signing keys are intended to remain in Android Keystore or Apple
  Secure Enclave. The server stores public-key material for verification.
- Student and staff identities use separate channels and role permissions.
- Server time, expiring QR tokens, single-use challenges, and unique attendance
  records are intended to prevent replay and duplicate check-ins.
- Offline synchronization is subject to client-side campus Wi-Fi checks and a
  server-side campus network gate.

These are **target design requirements** from the SRS. They must be verified
against the implemented system and acceptance tests before being treated as
production guarantees.

## Target architecture

```mermaid
flowchart LR
  subgraph Student["Student channel"]
    App["Android / iOS app<br/>React Native + TypeScript"]
    Native["Native biometric bridge<br/>Kotlin / Swift"]
    KeyStore["Platform secure key storage<br/>Android Keystore / Secure Enclave"]
    Queue["Encrypted offline queue<br/>MMKV / SQLite"]
    App <--> Native
    Native <--> KeyStore
    App <--> Queue
  end

  subgraph Staff["Staff channel"]
    Dashboard["Lecturer / admin dashboard<br/>React + TypeScript"]
    Projector["Classroom display<br/>rotating QR"]
    Dashboard --> Projector
  end

  subgraph Backend["One Node.js / Express process"]
    API["API composition root"]
    Identity["Identity service<br/>MVC"]
    Academic["Academic service<br/>MVC"]
    Devices["Biometric devices service<br/>MVC"]
    Sessions["Class sessions service<br/>MVC"]
    Attendance["Attendance service<br/>MVC"]
    Audit["Audit service<br/>MVC"]
    API --> Identity
    API --> Academic
    API --> Devices
    API --> Sessions
    API --> Attendance
    API --> Audit
  end
  DB[("One PostgreSQL database<br/>service-owned schemas")]

  App -->|"HTTPS: challenge and signed check-in"| Backend
  Queue -->|"Campus-gated sync"| Backend
  Dashboard -->|"HTTPS: sessions, rosters, reviews"| Backend
  Backend -->|"Session QR token and attendance data"| Dashboard
  Projector -->|"QR scan"| App
  Backend --> DB
```

The diagram represents the **SRS target architecture**. In the current
repository, all backend modules are composed into one Express process (a
modular monolith, not separately deployed microservices). The service MVC
boundaries and database schemas are established; most business workflows are
still planned work.

### Target check-in flow

1. A lecturer opens a course session and displays its rotating QR token.
2. The student app scans the token and collects the configured location and
   network signals.
3. Online, the API issues a short-lived challenge. The student authenticates
   biometrically, and the device signs the challenge with its protected key.
4. The API validates the signature, token, device status, and presence rules
   before recording attendance.
5. If online verification times out, the app is intended to save a signed
   check-in in encrypted local storage and sync it under the campus-only policy.
6. Borderline or late records go to a staff review queue; administrative
   actions and decisions are audited.

## Technology stack

| Component | Technologies | Intended responsibility |
|---|---|---|
| Student mobile app | React Native 0.88, React, TypeScript; Kotlin on Android and Swift on iOS | Student check-in, QR scanning, sensor access, native biometric operations, and offline storage |
| Mobile device integrations | Vision Camera, geolocation service, NetInfo, MMKV, React Native Keychain | Camera/location/network foundations and local data handling; installed libraries do not imply that the attendance workflows are complete |
| Lecturer/admin web app | React 19, TypeScript, Vite, Tailwind CSS, `qrcode.react` | Staff session management, QR projection, roster/review workflows, and administration |
| Backend API | Node.js, Express 5, TypeScript, `pg`, Swagger UI / OpenAPI | One-process modular monolith; domain MVC services share PostgreSQL connectivity and publish one API contract |
| Database | PostgreSQL 16 | Target normalized academic, device, session, attendance, and audit data |
| Local development | Docker Compose | Starts PostgreSQL, the API, and the lecturer web app |
| Planned production deployment | Docker-based hosting with Caddy-managed HTTPS, as outlined in the SRS | Secure hosting for the API, web app, and database |

Use Node.js **22.12 or newer** as a common development version; the mobile app
requires 22.11 or newer, while the backend and web packages specify Node.js
20.19 or newer.

## Repository layout

```text
.
├── backend/       Express modular monolith, service MVCs, migrations, Swagger UI
├── lecturer-web/  React/Vite staff dashboard foundation
├── mobile-app/    React Native app and Android/iOS native foundations
├── docs/          SRS and project documentation
└── docker-compose.yml
```

Each application has its own `package.json` and npm scripts; there is no
root-level npm workspace command.

### Backend service modules

The backend is organized as a single deployable process with domain MVC
boundaries:

| Service | Responsibility | PostgreSQL schema |
|---|---|---|
| Identity | Student/staff accounts, authentication, and staff governance | `identity` |
| Academic | Departments, courses, and lecturer/course assignments | `academic` |
| Devices | Biometric device enrollment, key bindings, and revocation | `devices` |
| Sessions | Lecturer-owned class sessions and rotating QR tokens | `sessions` |
| Attendance | Challenges, check-in verification, reviews, and exceptions | `attendance` |
| Audit | Append-only security and governance events | `audit` |
| Health | Liveness and readiness endpoints | Shared database probe |

Each domain module keeps `models/`, `controllers/`, and `routes/` under
`backend/src/services/<service>/`. The central Express app composes the routers;
the services share one connection pool and run together. Service schemas are
logical data ownership boundaries in one PostgreSQL database, not independent
databases or separate processes.

## Current implementation

The codebase is at the foundation/scaffolding stage:

- **Backend:** One Express process composes the Identity, Academic, Devices,
  Sessions, Attendance, Audit, and Health services. Each service has its own
  `models/`, `controllers/`, and `routes/` directories. Health and department
  listing are implemented. The other SRS endpoints are registered as explicit
  `501 NOT_IMPLEMENTED` responses rather than success-shaped placeholders;
  authentication, authorization, and attendance verification still need
  implementation and security testing.
- **Database:** The corrected
  [`Database_Schema_V1.2.sql`](backend/src/db/migrations/Database_Schema_V1.2.sql)
  baseline is applied by the backend migration runner at startup. Tables are
  organized into `identity`, `academic`, `devices`, `sessions`, `attendance`,
  and `audit` schemas in the same PostgreSQL database. The migration preserves
  existing rows while aligning session ownership and audit actor types with
  the SRS. Database changes are forward-only to prevent accidental data loss.
- **API documentation:** Swagger UI is available at
  <http://localhost:4000/api/docs> in development, with the combined OpenAPI
  document at <http://localhost:4000/api/openapi.json>. Planned endpoints are
  explicitly marked in the specification. Documentation is disabled in
  production by default; only enable it behind an access-control layer.
- **Lecturer web:** A React/Vite placeholder page displays backend health
  status. Session control, QR projection, reviews, and admin workflows are not
  implemented yet.
- **Mobile app:** A React Native shell is in place. The Android and iOS native
  bridges currently report biometric availability; they do not yet create
  hardware keys, prompt for check-in signing, or submit attendance.
- **Local stack:** Docker Compose starts PostgreSQL 16, the API, and the web
  app. The backend applies pending service-schema migrations before listening.

## Getting started

### Start the backend, database, and web app

From the repository root, with Docker Desktop and Docker Compose available:

```powershell
docker compose up --build
```

The local services are available at:

- Lecturer web: <http://localhost:5173>
- Backend API: <http://localhost:4000/api/health>
- PostgreSQL: `localhost:5432` (published on loopback for local development)

Stop the services with `Ctrl+C`, or run `docker compose down` from the
repository root. The database volume is retained unless explicitly removed.

### Run the mobile app on Android

The mobile app requires Node.js 22.11+, npm, Android Studio/SDK, and an Android
emulator or device. Start the API stack first, then open two PowerShell windows
at the repository root:

```powershell
Set-Location -LiteralPath '.\mobile-app'
npm ci
npm start
```

In another window:

```powershell
Set-Location -LiteralPath '.\mobile-app'
npm run android -- --no-packager
```

The app's development API host defaults to the Android emulator address
`10.0.2.2`. A physical phone needs a reachable development API host and
appropriate local network configuration. See the [Android debug build
guide](mobile-app/docs/android-debug-build.md) for APK builds, device
installation, and wireless ADB; see the [build troubleshooting
guide](mobile-app/docs/android-build-troubleshooting.md) for the Windows
CMake/Ninja path-length fix.

### Run the iOS app

iOS builds require macOS and Xcode. From `mobile-app`, start Metro with
`npm start`, then run `npm run ios` in another terminal. Follow the repository's
Xcode/CocoaPods requirements for native dependencies.

## Development checks

Run package commands from the corresponding directory:

| Package | Useful checks |
|---|---|
| `backend/` | `npm run typecheck`, `npm test`, `npm run build` |
| `lecturer-web/` | `npm run build` |
| `mobile-app/` | `npm run lint`, `npm run typecheck`, `npm test` |

## CI/CD

The [GitHub Actions workflow](.github/workflows/ci.yml) runs on pushes and pull
requests targeting `main` or `secondary/**`, and can also be started manually.
It installs from each package lockfile and runs independent checks for:

- **Backend:** TypeScript typecheck, tests, and production build.
- **Lecturer web:** TypeScript validation and Vite production build.
- **Mobile app:** lint, typecheck, tests, and an Android JavaScript bundle.
  Gradle then assembles an ARM64 (`arm64-v8a`) debug APK, which is uploaded as a
  QA artifact for seven days. The [Android build guide](mobile-app/docs/android-debug-build.md)
  documents the separate command for building an APK with all configured ABIs.
  A macOS job installs CocoaPods dependencies and builds the iOS simulator app.
- **Containers:** Docker Compose configuration validation and backend/web image
  builds.

The workflow uses read-only repository permissions, dependency caching,
concurrency cancellation for superseded runs, and bounded job timeouts. To
make these checks a merge requirement, configure repository rulesets or branch
protection to require the **Backend checks**, **Lecturer web checks**, **Mobile
app checks**, **iOS simulator build**, and **Compose and container builds**
status checks. Workflow YAML cannot enable those repository settings by itself.

There is no production deployment configured yet. Publishing a signed mobile
release or deploying the web/API requires an agreed hosting target, release
signing, and protected deployment credentials; the current pipeline delivers
the debug APK only for QA.

## Roadmap

The following sequence summarizes the six-sprint engineering plan in the SRS.
It is a proposed delivery roadmap, not a statement that these features are
already complete.

1. **Foundation and contracts:** Finalize the normalized PostgreSQL schema,
   student/staff identity separation, course assignments, role model, and API
   contracts; complete the planned backend service handlers and authorization.
2. **Native device binding:** Implement biometric-only key creation and
   signing on Android and iOS, then register/revoke device public keys.
3. **Online attendance:** Build student onboarding, staff authentication,
   lecturer sessions, rotating QR tokens, challenge issuance, and server-side
   signature/anti-replay verification.
4. **Presence and offline resilience:** Add QR scanning, geofence/Wi-Fi signals,
   the three-second online fast-fail, encrypted offline queue, and campus-gated
   synchronization.
5. **Staff workflows and auditability:** Deliver rosters, review queues,
   administrator device controls, role-scoped governance, and immutable audit
   events.
6. **Verification and pilot:** Test security, offline behavior, latency, and
   accessibility; calibrate in the campus environment; then conduct the
   consent-based pilot described by the SRS.

### SRS design targets

The SRS calls for online check-in under three seconds, rotating QR tokens with
15–30 second lifetimes, one active registered device per student, a
30–50-metre classroom geofence, and campus-only offline synchronization. It
also defines zero biometric-template storage and replay/off-campus-sync
rejection as acceptance goals. These are targets to implement and test, not
current measured results.

## Project documentation

- [Software Requirements Specification](docs/markdown_version/classroom_attendance_SRS.md)
- [Deployment architecture and implementation guide](<docs/Classroom Attendance Deployment Architecture and Implementation Guide.pdf>)
- [Mobile app guide](mobile-app/README.md)
- [Backend guide](backend/README.md)
- [Lecturer web guide](lecturer-web/README.md)
- [Mobile app changelog](mobile-app/CHANGELOG.md)
