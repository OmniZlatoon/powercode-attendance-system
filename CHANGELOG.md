# Changelog

## Unreleased

### Added

- Redesigned the student mobile app: a dashboard, history, sync queue and
  profile shell with a bottom navigation bar, five selectable themes, a guided
  scan flow and a record detail screen. History supports search, filters and
  paging.
- Added an attendance chart to the student dashboard. Students switch between
  day, week, month and year periods and between line, bar, heatmap and
  check-in-time histogram views, tap a point for exact numbers, zoom the line
  chart, and open a full landscape view. The app stays in portrait; only the
  full view turns the chart.
- Added sharing of an attendance record as an image from the record detail
  screen (`react-native-view-shot` and `react-native-share`; rebuild the
  APK).
- Replaced the app icon and in-app logo with the PowerCode "P" logo. The
  launcher icon is now an adaptive icon with a themed (monochrome) layer for
  Android 13+, plus sharp legacy icons for older phones. Every size is drawn
  by `mobile-app/scripts/generate-brand-assets.py`.
- Added an info screen for the streak tile on the student dashboard. It
  explains how the streak counts and shows the state of the current
  three-day block; an X at the top left closes it.
- Added a hall-survey tool, shown only to the test student account, that
  captures a hall's centre coordinates and the current network's range.
- Attendance history now returns `hall_name` and `wifi_network`. The
  network name is the approved campus SSID stored when Wi-Fi was verified
  (migration 011); raw Wi-Fi details are still not stored.
- Documented the geofence radius and campus network setup in
  `docs/geofence-radius.md` and `docs/campus-network-setup.md`.

- Added lecture halls and campus Wi-Fi networks as database records
  (migration 010), managed by ADMIN and SUPER_ADMIN through
  `/api/lecture-halls` and `/api/wifi-configs`. Halls and networks are linked
  many-to-many, and every change is audited.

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

### Changed

- The student streak now counts blocks of three days in which every
  check-in was marked present. Days with no check-ins do not break it; any
  check-in that is not present starts it again with the next block.
- The bottom navigation bar now floats 20 dp above the bottom edge as a
  borderless rounded bar that stays put while content scrolls under it.
- Removed the "POWERCODE" label from the app header.

- A lecturer now opens a session with `{ course_id, hall_id }`; the server
  copies the hall's centre and radius into the session. Manual coordinates,
  radius and Wi-Fi subnet are no longer accepted.
- Location is now decided by distance alone: a check-in is inside when its
  Haversine distance to the hall centre is at most the hall radius. The
  phone's accuracy figure is no longer used. The allowed radius is 10–50 m.
- Campus Wi-Fi is no longer read from `CAMPUS_WIFI_BASELINE_JSON`; check-ins
  use the networks linked to the session's hall, and the offline campus gate
  uses every active network.
- Networks that share an SSID are now matched correctly by access point.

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
