# PowerCode Attendance System - Repository Structure

This is the planned monorepo layout for the student mobile app, lecturer/admin dashboard, MVC backend, and deployment. Existing documentation under `docs/` is preserved.

```text
powercode-attendance-system/
|-- .github/
|   `-- workflows/
|       `-- ci.yml                            # Component checks and container validation
|-- .gitignore                                # Shared local secrets and generated-output exclusions
|-- docs/                                      # Existing project documentation
|   `-- markdown_version/
|       |-- Classroom Attendance SRS.md
|       |-- Classroom Attendance Deployment Architecture and Implementation Guide.md
|       |-- Implementation.md
|       |-- Mobile_App_Device_Run_Guide.md
|       `-- Repository_Structure.md
|
|-- mobile-app/                                # React Native student app (TypeScript)
|   |-- App.tsx
|   |-- index.js
|   |-- package.json
|   |-- src/
|   |   |-- screens/                           # Onboarding, DeviceBind, QRScanner, SyncQueue, History
|   |   |-- services/                          # API, location, Wi-Fi, and sync queue services
|   |   |   `-- api.ts
|   |   `-- native/                            # BiometricAttendance TurboModule spec
|   |-- android/
|   |   |-- app/src/main/java/com/powercode/attendance/
|   |   |   |-- MainActivity.kt
|   |   |   |-- MainApplication.kt
|   |   |   `-- biometric/
|   |   |       |-- BiometricAttendanceModule.kt
|   |   |       `-- BiometricAttendancePackage.kt
|   |   `-- gradle/wrapper/                    # React Native Gradle wrapper
|   |-- ios/
|   |   |-- PowerCodeAttendance.xcodeproj/     # Native host application project
|   |   |-- PowerCodeAttendance/               # React Native iOS host target
|   |   `-- BiometricAttendance/               # Native biometric module
|   `-- README.md
|
|-- lecturer-web/                              # React lecturer/admin dashboard
|   |-- src/
|   |   |-- App.tsx
|   |   |-- main.tsx
|   |   `-- pages/                             # SessionControl, LiveQRDisplay, ReviewQueue
|   |-- package.json
|   |-- vite.config.ts
|   `-- README.md
|
|-- backend/                                   # Node.js + Express authoritative API (MVC)
|   |-- src/
|   |   |-- app.ts
|   |   |-- index.ts
|   |   |-- controllers/                       # HTTP request/response orchestration
|   |   |-- middleware/                        # Authentication, authorization, campus network gate
|   |   |-- models/                            # Domain models and persistence-facing types
|   |   |-- routes/                            # Express route declarations
|   |   |-- services/                          # Domain and application logic
|   |   |-- validators/                        # Request and domain input validation
|   |   `-- db/migrations/                     # PostgreSQL schema migrations
|   |-- tests/                                 # Backend unit and integration tests
|   |-- package.json
|   `-- README.md
|
`-- docker-compose.yml                         # Local development services
```

## MVC responsibilities

| Layer | Location | Responsibility |
| --- | --- | --- |
| Model | `backend/src/models/` | Represent domain records and persistence-facing operations/types. |
| View | `mobile-app/src/screens/`, `lecturer-web/src/pages/` | Render user interfaces and collect user actions. |
| Controller | `backend/src/controllers/` | Validate request context, call services, and map results/errors to HTTP responses. |
| Supporting layers | `backend/src/routes/`, `services/`, `middleware/`, `validators/` | Wire endpoints, implement business rules, enforce request policies, and validate inputs. |

Keep SQL and domain rules out of routes and controllers. Services own business behavior; models own persistence concerns. Use parameterized queries and database constraints for data integrity.

## Continuous integration

`.github/workflows/ci.yml` runs for pushes and pull requests targeting `main`
or a `secondary/**` branch, and can also be started manually. It uses
read-only repository permissions and Node.js 24.

| Job | Checks |
| --- | --- |
| Backend | `npm ci`, TypeScript typecheck, Vitest tests, and production build |
| Lecturer web | `npm ci` and production build |
| Mobile app | `npm ci`, typecheck, ESLint, Jest, and an Android Metro bundle |
| Containers | Docker Compose configuration validation and backend/dashboard image builds |

This workflow provides CI validation; it does not deploy to a hosting
environment or publish container images. A CD workflow should be added once a
deployment target, release policy, and required credentials are selected.

> **Scaffold note:** The directories are created without overwriting existing workspace content. Platform package identifiers, build files, and `docker-compose.yml` configuration should be finalized during the Day 1-5 architecture and environment setup.
