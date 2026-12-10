# Galaxy Note8 Biometric Keystore Investigation

## Initial hypothesis

The earlier result on the Galaxy Note8 (SM-N950F, Android 9/API 28) was
`KeyInfo.isInvalidatedByBiometricEnrollment() == false` while Iris and
fingerprint were enrolled. A possible explanation is an interaction between
Samsung's Android 9 biometric/Keystore implementation and multiple enrolled
biometric modalities. Any SID/Keymaster explanation is a hypothesis; it has
not been verified from Samsung implementation evidence and must not be treated
as the established root cause.

## Verified fingerprint-only retest (2026-12-10)

The device owner confirmed that Iris and Face enrollment had been removed,
leaving one enrolled fingerprint. The device reported Android 9/API 28 and
build `N950FXXUGDZEA`.

- A one-off instrumentation helper deleted only the existing, unregistered
  test alias `powercode.attendance.device-signing.p256.v1`. It did not clear
  application data and did not contact the backend.
- `BiometricAvailabilityDeviceTest` passed and logged
  `modality=FINGERPRINT_ONLY result=0 reason=available`.
- `BiometricDeviceKeyStoreTest` passed on a freshly generated key. Its
  assertions include P-256, generated origin, sign-only purpose, SHA-256,
  hardware backing, per-use authentication, null private-key encoding, and
  `isInvalidatedByBiometricEnrollment() == true`.

This is evidence that the fingerprint-only configuration makes a difference
on this test device. It does not prove that multiple biometrics were the sole
cause, nor does the metadata test prove that a later biometric enrollment
change actually makes the key unusable. That event still needs a controlled
test using a disposable key/device. The test key remains local and
unregistered.

---

## 2. How to Solve It

The result supports keeping a fingerprint-only path for API 28, but production
must still fail closed if the generated key does not report the required
invalidation property. Do not ask users to disable other biometrics as a
production workaround.

### Test procedure and data safety

The fingerprint-only retest above is complete. For future controlled
reproduction:

1. Use a test device and a test-only key. Changing enrolled biometrics changes
   the device owner's authentication setup; obtain their approval before doing
   so.
2. Remove only the specific, confirmed-unregistered test alias when a fresh
   key is needed. The test run used a temporary instrumentation helper calling
   `KeyStore.deleteEntry(KEY_ALIAS)`, which was removed after use.
3. Do **not** use `adb shell pm clear com.powercode.attendance` as an alias
   cleanup command. It clears all app data, not just this Keystore entry.
4. Run the tests with the installed instrumentation APK:
   ```bash
   adb -s <serial> shell am instrument -w -e class \
     com.powercode.attendance.biometric.BiometricAvailabilityDeviceTest \
     com.powercode.attendance.test/androidx.test.runner.AndroidJUnitRunner
   adb -s <serial> shell am instrument -w -e class \
     com.powercode.attendance.biometric.BiometricDeviceKeyStoreTest \
     com.powercode.attendance.test/androidx.test.runner.AndroidJUnitRunner
   ```
5. To verify actual enrollment-change invalidation, generate a separate
   disposable key, change biometric enrollment only on the approved test
   device, then attempt to use that key. Do not perform this test on a
   production-registered key.

---

### Production policy

The app must select the supported authentication policy by Android API level,
then verify the generated key's actual metadata. API level or the presence of
an iris hardware feature alone does not prove which biometrics are enrolled or
that invalidation is enforced.

#### Key lifecycle

Do not delete or regenerate an existing key automatically when validation
fails. It could already be registered with a server. Keep the operation
blocked and use an explicit, identity-verified re-enrollment and revocation
flow. Test-only alias deletion must be narrowly scoped to a confirmed
unregistered key.

#### API 28 modality handling

Use a fingerprint-specific availability check for API 28 and earlier, and the
legacy per-use Keystore authorization duration (`-1`). This selects the
fingerprint path; it does not waive validation of
`isInvalidatedByBiometricEnrollment()`. If that property is false, report an
unsupported security configuration and fail closed. Do not infer enrollment
state from `PackageManager.FEATURE_IRIS` or tell production users to remove a
biometric.

#### API 29 and later

Use `BIOMETRIC_STRONG` for AndroidX availability and authentication. API 29
still uses the legacy `-1` per-use key authorization API; API 30+ uses
`setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG)`. API 29+ exposes
secure-hardware authentication enforcement, and API 31+ exposes the explicit
key security level. Strong-biometric behavior and enrollment invalidation must
still be validated per device; they are not guaranteed solely by Android
version.