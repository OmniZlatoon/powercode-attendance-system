# Android 10+ (API 29+) Multi-Modal Biometric Keystore Support

**Android 10+ can support multiple biometric modalities, with important device-specific limits.** Only authenticators classified as `BIOMETRIC_STRONG` can be used for cryptographic authentication. API level and modality alone do not guarantee that a given OEM implementation supports a particular authenticator or invalidates a key after enrollment changes. Always verify the generated key metadata and test enrollment-change behavior on each target device family.

The implementation distinguishes API 29 from API 30+: API 29 uses the legacy per-use Keystore authorization API, while API 30+ can specify per-use authentication parameters and `AUTH_BIOMETRIC_STRONG`. `BIOMETRIC_STRONG` is a security class, not a way to rank or select a specific sensor.

---

## 1. How Google Classifies Biometrics in Android 10+

In Android 10 and 11, Google replaced modality-based rules ("Fingerprint = good, Face = bad") with a **mathematical security tier system** defined in the Android Compatibility Definition Document (CDD):

| Security Tier | Constant (`BiometricManager`) | Mathematical Thresholds | Keystore Crypto Binding Allowed? |
| :--- | :--- | :--- | :--- |
| **Class 3 (Strong)** | `BIOMETRIC_STRONG` | **SAR** $\le 7\%$, **FAR** $\le 1/50,000$, **IAR** $\le 1/50,000$, isolated in TEE/Secure Element | **YES** (Can unlock `CryptoObject` & Keystore keys) |
| **Class 2 (Weak)** | `BIOMETRIC_WEAK` | **SAR** $\le 7\%$, **FAR** $\le 1/50,000$, **IAR** $\le 20\%$ | **NO** (UI authentication only; barred from Keystore) |
| **Class 1 (Convenience)** | `BIOMETRIC_CONVENIENCE` | **SAR** $\le 7\%$, **FAR** $\le 1/50,000$, **IAR** $> 20\%$ | **NO** (Lock-screen unlock only; invisible to `BiometricPrompt`) |

*(FAR = False Accept Rate; IAR = Impostor/Spoof Accept Rate; SAR = Spoof Accept Rate).*

---

## 2. Support by Modality on Android 10+

Because eligibility depends on **Class 3 (`BIOMETRIC_STRONG`) certification** rather than the sensor type, support breaks down as follows:

### A. Fingerprint

Fingerprint authentication is commonly classified as strong, but the sensor
type alone is not proof of `BIOMETRIC_STRONG` support or secure-hardware
enforcement. Use the platform availability result and validate key metadata on
the target device.

### B. Face

Some face-authentication implementations may meet the strong-biometric
requirements; many camera-based implementations are classified as weak and
cannot authorize Keystore operations. Do not infer the classification from a
device model, camera arrangement, or vendor marketing. Query platform
availability and validate on the actual device.

### C. Iris scanners

Iris support and strength classification depend on the device implementation and
its compatibility claims. Do not assume that a particular iris sensor is
`BIOMETRIC_STRONG` or available to Keystore applications based on its sensor
type.

**Multi-SID behavior is not a universal guarantee.** Android platform and
Keymaster versions provide capabilities for biometric-bound keys, but OEM
implementations can differ. The Note8 test in
[`samsung_note_8_biometric_keystore_fix.md`](samsung_note_8_biometric_keystore_fix.md)
passed the metadata assertion only after a fresh key was generated with
fingerprint-only enrollment. This does not establish a general Android 9 or
Android 10+ rule, nor does it test a subsequent enrollment change. Require the
key's invalidation metadata and a controlled enrollment-change test for each
target device family.

---

## 3. How Your Java Code Handles This Automatically

Check `BiometricManager.canAuthenticate(BIOMETRIC_STRONG)` to determine whether
the platform reports a strong biometric as available. On API 30+, configure
`AUTH_BIOMETRIC_STRONG`; on API 29, use the supported legacy per-use
authorization configuration. These checks do not prove which modality was
selected or guarantee enrollment invalidation on every OEM implementation:

```java
// 1. Check whether a strong biometric is available; this does not identify its modality.
BiometricManager biometricManager = BiometricManager.from(context);
int canAuth = biometricManager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);

if (canAuth != BiometricManager.BIOMETRIC_SUCCESS) {
    // Fail closed when no strong biometric is available.
    throw new SecurityException("No Class 3 (BIOMETRIC_STRONG) biometric enrolled.");
}

// 2. When building KeyGenParameterSpec on Android 11+ (API 30+):
KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
        KEY_ALIAS,
        KeyProperties.PURPOSE_SIGN
    )
    .setDigests(KeyProperties.DIGEST_SHA256)
    .setUserAuthenticationRequired(true)
    .setUserAuthenticationParameters(
        0, // Per-use authentication
        KeyProperties.AUTH_BIOMETRIC_STRONG // Requests strong-biometric authentication.
    )
    .setInvalidatedByBiometricEnrollment(true);
```

### Summary

- Strong-biometric availability is the right policy input for API 29+, but it
  does not name a modality or guarantee OEM key-invalidation behavior.
- A `KeyInfo` metadata check confirms the configured key properties; proving
  that adding/removing a biometric invalidates the key requires a separate
  controlled enrollment-change test.
- Keep the API 28 fingerprint-only path separate from API 29 and API 30+
  policies. Do not ask users to disable a biometric as a production workaround.