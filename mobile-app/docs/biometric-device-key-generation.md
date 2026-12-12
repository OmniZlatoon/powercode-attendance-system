# P3-01 Hardware Key Pair Generation (`registerDevice`)

## Scope

Implements native generation or retrieval of one per-install ECDSA P-256
signing key. This task does not request the backend enrollment challenge,
upload an attestation chain, call `POST /api/biometric/devices`, or modify
attendance UI.

## Platform behavior

### Android

- Selects availability/authentication policy by API level: API 24-28 checks
  fingerprint availability with `FingerprintManagerCompat`; API 29 checks
  `BIOMETRIC_STRONG` while retaining the legacy per-use Keystore API; API 30+
  uses `BIOMETRIC_STRONG` with the modern per-use authentication parameters.
  Availability failures are surfaced explicitly and key creation fails closed.
- Generates the `secp256r1` signing key under a stable Android Keystore alias.
  It requires biometric authorization for each cryptographic use, restricts
  authentication to strong biometrics on supported API levels, verifies
  secure-hardware enforcement where Android exposes that property, and enables
  invalidation after biometric enrollment changes. It also checks that reused
  aliases remain generated P-256, sign-only, and SHA-256 keys. The
  implementation fails closed if key metadata does not confirm these
  requirements. Android 11+ uses
  `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG)`; older Android
  versions use the deprecated validity-duration API with `-1`, which means
  authentication is required for every key use.
- Verifies the key is protected by secure hardware and reports `TEE` or
  `STRONGBOX`. It fails closed for software-backed keys.
- Reuses the existing key on retry rather than silently replacing it. The
  private key is never encoded or returned to JavaScript.

### iOS

- Requires an enrolled biometric using
  `LAContext.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics)`.
- Generates a P-256 key with `kSecAttrTokenIDSecureEnclave`,
  `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`, and access control flags
  `.privateKeyUsage` and `.biometryCurrentSet`.
- Reuses the existing tagged Secure Enclave key and fails explicitly if
  Keychain access or key creation fails. The private key is never exported.
- iOS has no device-passcode policy fallback in this key access-control
  configuration.

### Shared JavaScript contract

`registerDevice()` returns `algorithm`, a SHA-256 `keyId`, `publicKey` encoded
as base64 SubjectPublicKeyInfo DER, `publicKeyFormat`, and `securityLevel`.
It validates native metadata and propagates native failures. No biometric
image, template, or private-key material crosses the native bridge.

## Verification

- `npm test -- --runInBand src/native/biometricAttendance.test.ts` — includes
  valid public metadata, malformed metadata, and native-error propagation
  cases.
- `npm run typecheck`.
- Android:
  `.\gradlew.bat :app:compileDebugKotlin :app:testDebugUnitTest --tests com.powercode.attendance.biometric.BiometricAvailabilityReasonTest :app:assembleDebugAndroidTest :app:assembleDebug --no-daemon`
  — passed on Windows; the Android instrumentation-test source compiled and
  the debug APK/test APK assembled.
- Android device test:
  `BiometricDeviceKeyStoreTest` was run on a Galaxy Note 8 (SM-N950F, Android
  9/API 28, build `N950FXXUGDZEA`, using
  `adb -s ce0617163d426539037e shell am instrument`. With the device owner
  confirming fingerprint-only enrollment, the old unregistered test alias
  was deleted by a temporary test-only helper and a fresh-key run passed. The
  test asserted `isInvalidatedByBiometricEnrollment() == true`, hardware
  backing, per-use authentication (`-1` seconds), and null private-key
  encoding, along with key algorithm/purpose/digest metadata. The availability
  test passed with
  `modality=FINGERPRINT_ONLY result=0 reason=available`.
- This result supports (but does not prove) that fingerprint-only enrollment
  made a difference compared with the earlier alias. It does not prove that a
  later biometric enrollment change actually invalidates the key; that
  controlled test remains outstanding. The test-generated key is local and
  unregistered. The temporary alias-cleanup test source was removed after
  use; `adb shell pm clear` was not run.
- Android 9 does not expose
  `isUserAuthenticationRequirementEnforcedBySecureHardware`,
  `userAuthenticationType`, or `securityLevel` through these `KeyInfo`
  properties. The test therefore does not claim values for those properties.
- Do not mark the complete P3-01 enrollment flow done: server challenge,
  attestation, backend registration, biometric-authorized `CryptoObject`
  signing, controlled enrollment-change testing, and iOS device verification
  remain outstanding.
- iOS native compilation and Secure Enclave device tests require macOS/Xcode
  and a supported physical iPhone; they cannot be claimed as passed on this
  Windows host.

## Integration boundary

FR-05/FR-06 also describe a 32-byte server challenge, Android attestation
chain / Apple App Attest, and backend public-key registration. Those are not
implemented by this native-key-generation slice. Do not mark the overall
device-enrollment flow complete until those server-bound steps and iOS device
verification are separately implemented and tested.
