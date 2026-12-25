# Biometric-Gated Device Enrollment

## Scope and assurance

Student device registration uses a server-issued, single-use challenge and a
P-256 proof-of-possession signature. Android and iOS native code perform the
signing operation after biometric-only OS authentication; the private key is
never returned to JavaScript. Android certificate-chain validation and Apple
App Attest are not enrollment prerequisites.

The backend verifies the authenticated account, challenge binding/freshness,
public key, and possession of its corresponding private key. Without remote
attestation, it cannot independently prove app identity, hardware backing, or
that a modified client enforced a biometric prompt. Do not describe a
registered key as server-attested or rely on client-reported security level as
server evidence.

## Enrollment flow

1. The authenticated student queries `GET /api/biometric/devices/me`. A
   non-null active-device response blocks a second registration; `null` allows
   enrollment from new-account onboarding or the existing-account dashboard.
2. The app requests a 32-byte challenge from
   `POST /api/biometric/devices/challenge`.
3. Native code creates or loads the platform key, forms the UTF-8 transcript
   `powercode-attendance:device-enrollment:v1\n<lowercase-challenge-id>\n<base64url-challenge>\n<lowercase-key-id>`,
   and signs it with ECDSA P-256/SHA-256 after biometric-only authentication.
4. The app submits the challenge ID/value, platform, P-256 SPKI public key,
   key ID, and standard-Base64 DER ECDSA `proof_signature` to
   `POST /api/biometric/devices`.
5. The backend verifies the signature and challenge/account binding, then
   consumes the challenge and creates the active-device record atomically.
   Android promotes its pending local key only after server success.

Pending retry state is currently held in process memory. Do not assume
registration recovery after process loss is implemented. A failed,
cancelled, expired, replayed, or invalidated attempt must not be reported as
successful enrollment.

## Platform behavior

### Android

- API 24-28 checks enrolled fingerprint availability. API 29+ requires
  `BIOMETRIC_STRONG`; unavailable biometrics fail closed.
- Creates challenge-specific P-256 signing aliases. The private key remains
  in Android Keystore, requires per-use biometric authorization, requests
  invalidation after biometric enrollment changes, and is rejected locally
  if it is not hardware-backed where the platform exposes that property.
- Uses AndroidX `BiometricPrompt` with `BIOMETRIC_STRONG`, a Cancel button,
  and a `CryptoObject(Signature)`. No `DEVICE_CREDENTIAL` authenticator or
  device PIN/password fallback is requested.
- Starts the prompt on the activity UI thread only when fragment state is safe;
  a transient prompt-launch state error is deferred and retried once with a
  freshly prepared signing operation.
- Retries once with a freshly prepared signing operation after
  `ERROR_CANCELED`, `ERROR_HW_UNAVAILABLE`, or `ERROR_UNABLE_TO_PROCESS`.
  Explicit user cancellation, lockout, and other errors do not trigger another
  prompt.
- Does not set an attestation challenge or return a certificate chain.

### iOS

- Requires
  `LAContext.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics)`;
  device passcode fallback is not requested.
- Uses a P-256 Secure Enclave key protected by
  `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`,
  `.privateKeyUsage`, and `.biometryCurrentSet`.
- Uses the authenticated `LAContext` to access the key and sign. Biometric
  set changes invalidate access; recovery and server-state synchronization
  are not yet complete.
- iOS compilation and physical-device testing require macOS/Xcode and a
  supported iPhone.

## Shared native API

`registerDevice(challengeId, challenge)` returns the algorithm, key ID,
SPKI-DER public key, and enrollment proof signature. It does not return
attestation or security-level claims. `signAttendance(message, studentId)`
requests a fresh biometric-only signing operation and returns a standard-Base64
ECDSA signature. Attendance API integration is a later wave; exposing this
native operation does not mean check-in signing has been integrated.

On Android, `activateDeviceKey(challengeId, studentId)` records the pending
alias only after server registration succeeds. Existing legacy aliases are
not automatically deleted or replaced; the old v1 key-generation path and
abandoned-key cleanup require an explicit recovery/retention policy.

## Biometric sign-in and local key-index recovery

Biometric sign-in signs a short-lived server challenge with the registered
key, then verifies the signature on the backend before issuing a student
session. The native login result includes the key's public-key identifier;
after the backend accepts the proof, Android repairs its active-alias index
using that identifier. This handles a process interruption after server-side
enrollment but before the local alias was activated without trusting an
unverified local key.

If the Android active-alias index is missing, the app may use the sole locally
stored candidate to sign the challenge. The backend still accepts it only if
it is the active key registered for the submitted matricule. If local keys are
ambiguous, password-authenticated device-status lookup supplies the active
server key identifier and the app repairs the index only after an exact public
key match. A missing/mismatched key is not replaced or silently re-enrolled;
administrator-verified recovery remains required. iOS uses its single
Secure Enclave key and does not use the Android alias index.

Android biometric login retries a local `KEY_NOT_AVAILABLE` key lookup once
with the same unconsumed server challenge. It does not create or replace a key,
and a persistent or ambiguous key mismatch still fails closed.

## Validation status

- Backend device tests: **65/65 passed**.
- Focused mobile biometric sign-in, key recovery, onboarding, API, and auth tests:
  **53/53 passed**.
- Backend and mobile TypeScript checks passed.
- Android `:app:assembleDebug` and `:app:connectedDebugAndroidTest` passed,
  including **4/4 tests** on Galaxy Note 8 (SM-N950F, Android 9/API 28).
  These tests cover key metadata and signature preparation, not biometric
  prompt interaction or end-to-end server registration.
- The updated Android debug APK was installed on the connected Galaxy Note 8.
- Connected instrumentation fixtures use test-only student identifiers so
  test setup/cleanup cannot delete a real student's local key index.
- Android changed-file ESLint completed without errors. The first
  instrumentation run exposed signing payload updates before authorization;
  payload updates now occur only after BiometricPrompt succeeds.
- Interactive Android biometric sign-in/enrollment prompt behavior,
  cancellation/lockout and no-fallback acceptance, iOS compilation/device
  testing, and biometric-invalidation recovery acceptance remain open. Earlier test results from the
  attestation-based flow do not validate this implementation.
