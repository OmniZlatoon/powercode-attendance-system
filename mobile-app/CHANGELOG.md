# Changelog

Notable changes to the mobile app are recorded here. Entries focus on changes
that affect development, builds, or app behavior.

## Unreleased

### Online check-in and history

- The Scan QR tab now opens the camera and scans the lecturer's attendance
  code using `react-native-vision-camera-barcode-scanner` 5.2.5, because the
  VisionCamera 5 core cannot scan QR codes on Android. A native rebuild is
  required.
- Fix "No Camera device available!" when opening the scanner. The plugin's
  `<CodeScanner>` view threw on any render where VisionCamera's camera list
  had not loaded yet, which is always the case on its first render. The app
  now passes the `'back'` position to `<Camera>` with the plugin's scanner
  output, so the native session picks the camera; a real camera failure shows
  a message instead of crashing. The scanner output is also built from a
  constant format list, so re-renders no longer reconfigure the camera.
- Check-in runs the QR code through the server challenge (aborted after
  3 seconds), a biometric signature over the nonce, and verification, then
  shows the server's verdict: present, recorded for review (with the reason),
  or rejected. Nothing is shown as recorded unless the server returned it.
- One check-in runs at a time, and a code whose verification was already sent
  is not submitted again. A lost verification reply is retried once and then
  checked against History.
- One GPS fix and the connected Wi-Fi SSID/BSSID are captured at scan time.
  Camera and location permission are requested before the camera opens;
  refusing location still allows a check-in, which then goes to review.
  Mock-location fixes are not sent.
- History shows the student's records from the server, with paging, refresh,
  and empty and error states. The demo banner, sample queue, and sample
  history are removed; the Sync Queue tab says that offline check-in is not
  available yet.
- iOS deployment target raised from 15.1 to 15.5, which ML Kit barcode
  scanning requires. Run `pod install` before the next iOS build.
- Jest loads shared mocks for the camera, scanner, location, and NetInfo
  modules from `src/config/jest-native-mocks.js`.

### Online attendance signing

- Add native `signAttendanceNonce` on Android and iOS, exposed as
  `signAttendanceNonce()` in `src/native/biometricAttendance.ts`. It decodes
  the server's base64url nonce on the device and signs its exact 32 bytes
  after a biometric-only prompt, as the attendance API requires. The existing
  text-signing methods are unchanged.
- Android decodes the nonce with a strict, canonical base64url decoder that
  works on API 24-25; Kotlin unit tests cover valid, padded, wrong-length,
  and non-canonical input. The iOS change has not been compiled or run on a
  Mac yet.

### Student dashboard navigation

- Replace character-based dashboard and scanner symbols with Material Icons.
- Add horizontal swipe paging between Scan QR, Sync Queue, and History, while
  keeping each page's vertical scrolling and synchronizing the selected tab.
- Register the Material Icons font for iOS; native rebuilds are required to
  bundle the font.

### Temporary ngrok API testing

- Detect the running ngrok tunnel automatically from the ngrok agent's local
  API when Metro starts or a bundle is built, instead of a hardcoded URL in
  `.env`. Any HTTPS subdomain of `ngrok-free.app`, `ngrok-free.dev`,
  `ngrok.app`, `ngrok.dev` or `ngrok.io` is accepted. `MOBILE_API_ORIGIN` is
  now only an optional override.
- Send `ngrok-skip-browser-warning` on requests to ngrok hosts.
- Replace the platform-specific hardcoded development API host with the
  allowlisted `MOBILE_API_ORIGIN` build-time setting from an ignored local
  `.env` file.
- Validate the API origin, require HTTPS for non-loopback hosts, and surface
  missing or malformed configuration as an explicit API client error.
- Support an exact, comma-separated backend `ALLOWED_ORIGINS` list while
  retaining the legacy `ALLOWED_ORIGIN` setting; reject wildcard and
  path-bearing entries.
- Document temporary tunnel setup and its public-exposure precautions.

### Student onboarding and API integration (P2-03)

- Implement student registration, sign-in, session restoration, and profile
  loading against the backend's student auth and department endpoints.
- Load the public department catalog from the backend, including the
  `SOFTWARE ENGINEERING` initial seed; department creation is restricted to
  staff administrators.
- Add strict API response validation, bounded request timeouts, Zustand session
  state, device-only Keychain token persistence, and focused API/store tests.
- Add the reference-inspired sign-up and sign-in forms, server-generated
  matricule prefill after the explicitly simulated device-binding step, and
  input/loading/error states.
- Add the mock-data Scan QR, Sync Queue, and History dashboard tabs. Clearly
  identify sample data; do not imply that scanning, attendance, GPS, Wi-Fi,
  device binding, or synchronization is active.
- Refine sign-in and account-creation layout with aligned content, compact
  controls, square grey input borders, and Firebase-inspired colors shared
  across onboarding, dashboard, and startup states. Use Android's native
  sans-serif and iOS's system font; Google Sans font files are not bundled.
- Add a direction-aware native slide-in transition when switching between
  Sign In and Create Account; add no animation dependency.

### Hardware device-key registration (P3-01)

- Added native `registerDevice()` for non-exportable ECDSA P-256 keys in
  Android Keystore (hardware-backed TEE/StrongBox) and iOS Secure Enclave.
- Require enrolled strong biometrics, invalidate keys after biometric
  enrollment changes, and return only public-key metadata with the security
  level.
- Added JavaScript contract tests and Android key-store device-test coverage.
- Validate Android key size, generated origin, sign-only purpose, SHA-256
  digest, per-use authorization, enrollment invalidation, and hardware backing
  before returning registration metadata; check hardware-enforced
  authentication where the Android API exposes it.
- Select fingerprint availability for API 24-28, strong-biometric
  availability for API 29+, and use the correct legacy (`-1`) versus modern
  (`0`) per-use Keystore authorization API for each platform.
- Add explicit native errors and safe JavaScript error messages for biometric
  availability, enrollment-invalidation, key-security, and key-generation
  failures; add a development-only local key check.
- Pass the fresh-key `BiometricDeviceKeyStoreTest` on a fingerprint-only
  Galaxy Note 8 (SM-N950F, Android 9/API 28); the test confirms
  `isInvalidatedByBiometricEnrollment() == true` for that key. The earlier
  multi-biometric failure and this pass suggest enrollment configuration may
  matter, but do not prove the cause or actual invalidation after a later
  biometric is added.
- Keep P3-01 incomplete: server challenge/registration, attestation,
  biometric-authorized signing, a controlled enrollment-change test, and iOS
  device verification remain outstanding.
- Documented that enrollment challenge, attestation upload, backend
  registration, and iOS hardware verification remain separate work.

### Biometric availability

- Map Android's unsupported-strong-biometric result explicitly to
  `unsupported`, and add unit coverage for the native availability result
  mapping.
- Verify API-specific availability on the connected Galaxy Note 8; the
  fingerprint-only result was available.
- Keep cryptographic key use/signing out of scope until the biometric
  `CryptoObject` operation is implemented and tested.

### Android build and device workflow

- Added the `android:device` npm script to build for the connected device
  architecture, reuse an already-running Metro server, and select a device.
- Updated the Android device run guide to use the new script.
- Documented wireless ADB setup for Android 11+ and the USB-initialized TCP/IP
  workflow used by older devices such as a stock Galaxy Note8.
- Fixed Windows CMake/Ninja path-length failures by staging native build output
  in short directories under the Gradle user home for the app, MMKV,
  NitroImage, and VisionCamera.
- Added documentation for producing the debug APK and for the build
  troubleshooting steps and commands used to diagnose the Windows failure.
