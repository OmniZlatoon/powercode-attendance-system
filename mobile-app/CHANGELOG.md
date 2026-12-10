# Changelog

Notable changes to the mobile app are recorded here. Entries focus on changes
that affect development, builds, or app behavior.

## Unreleased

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
