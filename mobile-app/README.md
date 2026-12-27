# Student mobile app environment

The mobile app uses bare React Native with TypeScript so the Android Kotlin and iOS Swift modules can be linked directly.

## Requirements

- Node.js 22.11 or newer and npm
- Android Studio, Android SDK, and an Android emulator or device for Android runs
- macOS with Xcode for iOS builds

## Run on Android

Start the API and PostgreSQL from the repository root with `docker compose up --build`, then in this directory run:

```powershell
npm ci
npm start
```

In another terminal:

```powershell
npm run android
```

The app finds its API address automatically from a running ngrok tunnel; see
[API address](#api-address) below. Start `ngrok http 4000` before `npm start`.

## Run on iOS

On macOS, run `cd ios && pod install`, then `npm start` and `npm run ios`. The deployment target is iOS 15.5, which ML Kit barcode scanning requires.

## Student onboarding and session

The current app implements these flows against the backend:

1. **Create an account** with name, university email, password, department,
   and academic level (200, 300, 400, or 600). The backend generates the
   `LMUI-YY-NNNN` matricule; the client never chooses or submits it.
2. **Enroll this device.** After registration, the app requests a server
   enrollment challenge, creates a non-exportable P-256 key behind a
   biometric-only prompt, and submits a challenge-bound proof-of-possession
   signature to `POST /api/biometric/devices`. Existing accounts without an
   active device can enroll from the dashboard.
3. **Sign in** with the matricule or email and password, or with biometrics:
   the app requests a single-use challenge, signs it after a fresh
   biometric-only prompt, and receives the normal student session. There is no
   device PIN or passcode fallback. The token is stored with
   `react-native-keychain` using device-only accessibility, and the session is
   restored through `GET /api/auth/student/me`.
4. **Dashboard** with Scan QR, Sync Queue, and History tabs. These tabs still
   show sample data under a "DEMO PREVIEW" banner. Camera scanning, attendance
   submission, GPS and Wi-Fi capture, and queue synchronization are planned in
   Waves 3 and 4 of the [task plan](../TASK_PLAN.md).

The onboarding and dashboard share the Firebase-inspired palette in
`src/theme.ts`. Text uses Android's native sans-serif and iOS's system font;
Google Sans assets are not bundled. Onboarding fields use restrained 1 px
grey borders and compact, consistent control sizing. Switching between
Sign In and Create Account uses a short, direction-aware slide-in transition.

The mobile API client calls `GET /api/departments`,
`POST /api/auth/student/register`, `POST /api/auth/student/login`,
`GET /api/auth/student/me`, the biometric sign-in challenge and login
endpoints, and the device-enrollment challenge, registration, and
`GET /api/biometric/devices/me` endpoints. Requests have a 15-second timeout and validate
response shapes before data is used. The department list is public for
onboarding; the backend seeds `SOFTWARE ENGINEERING` when it is not already
present. Department creation is restricted to `ADMIN` and `SUPER_ADMIN`.

## API address

No API address is hardcoded in the app or in `.env`. When Metro starts (or
when a release bundle is built), `metro.config.js` asks the local ngrok agent
at `http://127.0.0.1:4040/api/tunnels` for its public HTTPS address and
inlines it as the API origin. Any ngrok domain is accepted: `ngrok-free.app`,
`ngrok-free.dev`, `ngrok.app`, `ngrok.dev` or `ngrok.io`. If several tunnels
are open, the one forwarding to port `4000` is preferred.

1. Start the backend on port `4000`, then run `ngrok http 4000`.
2. Start Metro with `npm start`. It prints `[api] Using ngrok tunnel: …`.
3. If ngrok restarts with a new address, restart Metro with
   `npm start -- --reset-cache` and reload the app.

To force a fixed address instead, set `MOBILE_API_ORIGIN` in the shell or in
`.env` (see `.env.example`). Set `NGROK_API_URL` if the ngrok agent's local API
is not on port `4040`, or `NGROK_BACKEND_PORT` if the backend is not on `4000`.
Requests to ngrok hosts send the `ngrok-skip-browser-warning` header so the
tunnel does not substitute its HTML warning page for the API response.

The client validates the origin and appends `/api`. Public tunnel URLs must use
HTTPS; plain HTTP is accepted only for local loopback development. Never commit
the actual tunnel URL, use real student data over a temporary tunnel, or ship
the development endpoint in a production build. React Native requests do not
use browser CORS; the backend's exact `ALLOWED_ORIGINS` list is for browser
clients, not a substitute for API authentication or network security.

## Dashboard

The dashboard has three pages, changed by tapping a tab or swiping
horizontally: Scan QR, Sync Queue, and History. It uses Material Icons, a
native font asset, so rebuild the app after installing. For iOS, the font is
registered in `ios/PowerCodeAttendance/Info.plist`.

## Online check-in

1. The student taps **Scan attendance code**. The app asks for camera access
   and then precise location, before the camera opens, so that no permission
   dialog interrupts the check-in. Refusing location still allows a check-in,
   which the server then records for review.
2. The camera scans the QR code with
   [`react-native-vision-camera-barcode-scanner`](https://github.com/margelo/react-native-vision-camera)
   (ML Kit on Android, Vision on iOS). The VisionCamera 5 core cannot scan QR
   codes on Android, which is why this plugin is used. The QR value must be the
   compact token from `POST /api/sessions/{id}/qr-token` (`qr_token.token`).
3. `src/services/qr-token.ts` rejects anything that is not an attendance token
   without calling the server. It does not check expiry: the server does that
   with its own clock.
4. `src/services/check-in.ts` requests the challenge (aborted after 3 seconds),
   asks for the biometric signature over the nonce, and sends the verification
   with one GPS fix and the connected Wi-Fi SSID/BSSID
   (`src/services/presence-capture.ts`). Presence is captured in parallel with
   the challenge.
5. The app shows the server's verdict: present, recorded for review with the
   reason, or rejected. Nothing is shown as recorded unless the server
   returned the record.

Only one check-in runs at a time, and a code whose verification was already
sent is not submitted again. If the verification reply is lost, the app retries
once and then looks for the record in History before reporting anything.

Offline check-in is not available yet (Wave 4). If the challenge times out, the
student is told that nothing was recorded.

Limitations:

- iOS returns the Wi-Fi SSID/BSSID only with the Access Wi-Fi Information
  entitlement, which is not configured yet, so iOS check-ins send no network
  identifiers and go to review unless the server matches the source IP.
- Android returns the SSID/BSSID only with precise location permission.
- Development builds log the challenge, biometric, and verification times to
  the Metro console for the Wave 7 performance measurement.

## History

The History page loads the student's own records from
`GET /api/attendance/history`, 20 at a time, newest first, and reloads after a
successful check-in. It shows each record's course, time, verdict, and whether
location and network were confirmed.

## Validate the mobile app

```powershell
npm run typecheck
npm test -- --runInBand
npm run lint
```

Zustand owns cross-screen authentication/session state; short-lived form,
scanner, and history state stays within its screen. Jest loads shared mocks for
the camera, scanner, location, and NetInfo modules from
`src/config/jest-native-mocks.js`.

## Biometric availability

`checkBiometricAvailability()` in `src/native/biometricAttendance.ts` queries the native module. Android checks only `BIOMETRIC_STRONG`; iOS checks `deviceOwnerAuthenticationWithBiometrics`, which does not offer a device-passcode fallback. The check does not show an authentication prompt or sign a key; every signing operation enforces biometric-only access separately.

Android reports whether a strong biometric is supported, enrolled, or temporarily unavailable. iOS reports biometric availability through LocalAuthentication; iOS does not expose Android's Class 3 classification as a directly comparable API.

## Device key and signing

`registerDevice()` in `src/native/biometricAttendance.ts` asks the native module to create or reuse the device's non-exportable ECDSA P-256 key and sign the enrollment transcript after a biometric-only prompt. Android stores the key in Android Keystore, requires `BIOMETRIC_STRONG` per use, and invalidates it when biometrics change. iOS stores it in the Secure Enclave with `WhenUnlockedThisDeviceOnly` and `.biometryCurrentSet` access control. The public key is returned as base64 SubjectPublicKeyInfo DER; private-key and biometric data are never returned or logged.

`signBiometricLogin()`, `signAttendance()`, and `signAttendanceNonce()` sign with the same key after a fresh biometric-only prompt. `signAttendanceNonce()` signs the decoded 32 nonce bytes, as online check-in requires. Cancellation, lockout, unsupported biometrics, and an invalidated key fail closed.

Enrollment does not use Android Key Attestation or Apple App Attest. The server verifies the account, challenge freshness, and possession of the registered key. It cannot independently prove hardware backing or biometric enforcement. See [P3-01 implementation and test notes](./docs/biometric-device-key-generation.md).

## Android build documentation

- [Build the Android debug APK](./docs/android-debug-build.md)
- [Android build troubleshooting and command record](./docs/android-build-troubleshooting.md)
- [Changelog](./CHANGELOG.md)
