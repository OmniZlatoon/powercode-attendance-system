# Biometric Availability Check (P2-01)

## Implementation

The React Native bridge exposes `checkAvailability()` without prompting for
authentication, generating a key, or reading biometric data.

- Android calls `BiometricManager.canAuthenticate(BIOMETRIC_STRONG)`. This
  accepts only strong (Class 3) biometric authenticators. Missing hardware and
  devices that do not support the requested strong authenticator report
  `unsupported`; enrollment and temporary hardware conditions have distinct
  unavailable results.
- iOS calls
  `LAContext.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics)`.
  This biometric-only policy does not enable device-passcode fallback. iOS
  does not expose Android's Class 3 classification as an equivalent API.
- The bridge returns only an availability boolean and a bounded reason. It
  captures, transmits, and stores no biometric images, templates, or embeddings.

This task covers hardware availability only. Biometric-gated key creation and
attendance signing are separate work and must independently enforce
biometric-only access.

## Verification

- `npm test -- --runInBand src/native/biometricAttendance.test.ts` — passed
  (3 tests for the JavaScript/native contract).
- `npm run typecheck` — passed.
- `.\gradlew.bat :app:compileDebugKotlin --no-daemon` — passed.
- `.\gradlew.bat :app:testDebugUnitTest --tests
  com.powercode.attendance.biometric.BiometricAvailabilityReasonTest
  --no-daemon` — passed (5 tests for native result mapping).
- `.\gradlew.bat :app:assembleDebugAndroidTest --no-daemon` and
  `.\gradlew.bat :app:assembleDebug --no-daemon` — passed.
- The Android instrumentation test passed on the connected Galaxy Note 8. The
  device reported `BIOMETRIC_STRONG result=0 reason=available`; see
  [device-test evidence](./biometric-availability-device-test.md).

## Device-test status

The standard `:app:connectedDebugAndroidTest` Gradle task is blocked during
configuration by the existing `react-native-mmkv/android/fix-prefab.gradle`
script at line 31 (`No such property: libraryVariants for class: java.lang.String`).
The test APK was built separately and the instrumentation test was run with
`adb shell am instrument`; no dependency source was changed.

The Android device test exercises the `BIOMETRIC_STRONG` platform query and
native result mapping; it does not display an authentication prompt or use a
PIN/passcode fallback. iOS hardware is unavailable, and iOS native code cannot
be built on this Windows host. The Trello task must remain pending until iOS
device evidence is available and the required test evidence is attached to the
card.
