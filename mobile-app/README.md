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

The Android emulator API URL defaults to `http://10.0.2.2:4000/api`; iOS simulator defaults to `http://localhost:4000/api`. For a physical phone, update the development host in `src/services/api.ts` to the workstation's LAN address and keep the API restricted to trusted local networks.

## Run on iOS

On macOS, install the iOS native dependencies using the repository's Xcode/CocoaPods workflow, then run `npm start` and `npm run ios`.

## Student onboarding and session

The current app implements the student onboarding flow against the backend:

1. Create an account with name, university email, password, department, and
   academic level (200, 300, 400, or 600). The backend generates the
   `LMUI-YY-NNNN` matricule; the client never chooses or submits it.
2. Continue through the **simulated** device-binding screen. This demo step
   does not request biometrics, create a device key, or register a device.
3. Sign in with the generated matricule or university email. The token is
   stored with `react-native-keychain` using device-only accessibility; the
   app restores the session through `GET /api/auth/student/me`.
4. Open the student dashboard with Scan QR, Sync Queue, and History tabs. Their
   records are sample data only; camera capture, attendance submission, GPS /
   Wi-Fi verification, and queue synchronization are not connected.

The onboarding and dashboard share the Firebase-inspired palette in
`src/theme.ts`. Text uses Android's native sans-serif and iOS's system font;
Google Sans assets are not bundled. Onboarding fields use restrained 1 px
grey borders and compact, consistent control sizing. Switching between
Sign In and Create Account uses a short, direction-aware slide-in transition.

The mobile API client calls `GET /api/departments`,
`POST /api/auth/student/register`, `POST /api/auth/student/login`,
`GET /api/auth/student/me`, and the P3-02 device-enrollment challenge and
registration endpoints. Requests have a 15-second timeout and validate
response shapes before data is used. The department list is public for
onboarding; the backend seeds `SOFTWARE ENGINEERING` when it is not already
present. Department creation is restricted to `ADMIN` and `SUPER_ADMIN`.

The API origin is supplied through the ignored local `mobile-app/.env` file,
not embedded in the API client. For local testing through ngrok:

1. Start the backend on port `4000`, then run `ngrok http 4000`.
2. Copy `.env.example` to `.env` and set `MOBILE_API_ORIGIN` to the HTTPS
   origin ngrok prints, without a path or trailing `/api`.
3. Restart Metro with `npm start -- --reset-cache` so the build-time
   configuration is reloaded.

The client validates the origin and appends `/api`. Public tunnel URLs must use
HTTPS; plain HTTP is accepted only for local loopback development. Never commit
the actual tunnel URL, use real student data over a temporary tunnel, or ship
the development endpoint in a production build. React Native requests do not
use browser CORS; the backend's exact `ALLOWED_ORIGINS` list is for browser
clients, not a substitute for API authentication or network security.

The dashboard uses Material Icons in its bottom navigation and scanner preview.
Its pages can be changed by tapping a tab or swiping horizontally; vertical
scrolling remains available within each page. The icon font is a native asset,
so rebuild the Android app to include it. For iOS, the font is registered in
`ios/PowerCodeAttendance/Info.plist`; run CocoaPods and rebuild on macOS.

Native biometric availability and local P-256 device-key registration are
implemented in the existing native module. They are intentionally not called
by the mock onboarding flow. The backend issues a student-bound enrollment
challenge, but `POST /api/biometric/devices` remains fail-closed until Android
Key Attestation and Apple App Attest verification are available and configured.
No device is activated based only on client-supplied key metadata. The binding
screen and end-to-end enrollment flow are not yet integrated; those remain in
the subsequent mobile task.

## Validate the mobile app

```powershell
npm run typecheck
npm test -- --runInBand
npm run lint
```

The project already has `zustand` and `react-native-keychain` installed. Zustand
owns cross-screen authentication/session state; short-lived form and demo-tab
state stays within its screen.

## Biometric availability

`checkBiometricAvailability()` in `src/native/biometricAttendance.ts` queries the native module. Android checks only `BIOMETRIC_STRONG`; iOS checks `deviceOwnerAuthenticationWithBiometrics`, which does not offer a device-passcode fallback. The check does not show an authentication prompt or sign a key. The later key-signing implementation must independently enforce biometric-only access.

Android reports whether a strong biometric is supported, enrolled, or temporarily unavailable. iOS reports biometric availability through LocalAuthentication; iOS does not expose Android's Class 3 classification as a directly comparable API.

## Device key registration

`registerDevice()` in `src/native/biometricAttendance.ts` asks the existing native module to create or return the device's non-exportable ECDSA P-256 public-key metadata. Android stores a per-install key in Android Keystore and reports its TEE/StrongBox security level. iOS stores the key in Secure Enclave with `WhenUnlockedThisDeviceOnly` and `.biometryCurrentSet` access control. Both use a biometric-only policy and return the public key as base64 SubjectPublicKeyInfo DER; neither returns or logs private-key or biometric data. The operation does not display an authentication prompt or contact the server.

The native module does not yet return platform attestation evidence. The
challenge API is available, but attestation-chain handling and successful
`POST /api/biometric/devices` registration remain gated as described above.
See [P3-01 implementation and test notes](./docs/biometric-device-key-generation.md).

## Android build documentation

- [Build the Android debug APK](./docs/android-debug-build.md)
- [Android build troubleshooting and command record](./docs/android-build-troubleshooting.md)
- [Changelog](./CHANGELOG.md)
