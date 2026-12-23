# To Implement

## P3-02 — Device Registry APIs (mobile/API scope)

The P3-02 API foundation is in place, but device registration remains fail-closed with
HTTP 503 until platform attestation verification is implemented and configured. Complete
the following before marking the mobile/API portion of P3-02 done.

### Device attestation and registration

- [ ] Implement Android Key Attestation verification:
  - Validate the certificate chain against trusted Android attestation roots.
  - Validate the attestation challenge, app package and signing-certificate identity,
    key properties, security level, and the submitted public key/key ID.
  - Reject malformed, untrusted, mismatched, or insufficiently secure attestations.
- [ ] Implement Apple App Attest verification:
  - Validate the attestation object, certificate chain, nonce/challenge, app identity
    (`TeamID.BundleID`), credential/key ID, and attested public key.
  - Reject malformed, untrusted, mismatched, or invalid attestations.
- [ ] Obtain and configure the required platform trust material and app identifiers
  through approved configuration/secrets management. Keep registration fail-closed
  whenever a verifier or required configuration is unavailable.
- [ ] Complete registration as one database transaction: verify the challenge belongs
  to the authenticated student and is unexpired and unused; consume it; persist the
  verified device and key; and record the security audit event. Enforce replay and
  duplicate-key protections.
- [ ] Add tests for valid proofs on each platform and for invalid chains, wrong app/key
  identity, challenge mismatch, wrong owner, expiration, replay, duplicate keys, missing
  verifier configuration, and transaction rollback.

### QR/session API operational readiness

- [ ] Configure the EdDSA QR signing key ID and private key using server-side secret
  management; do not expose the private key to clients.
- [ ] Validate QR issuance and public verification-key discovery in a configured
  environment, including key rotation and the expected unavailable behavior when
  signing configuration is missing or invalid.

### Scope and acceptance checks

- [ ] Reconcile the complete P3-02 Trello checklist and SRS acceptance criteria against
  the mobile/API scope and confirm every required endpoint, authorization rule, error
  response, and audit event is covered by tests.
- [ ] Confirm whether attendance verification (currently a `501` response) belongs to
  P3-02 or a later task. Implement it only in the task that owns that acceptance
  criterion.
- [ ] Lecturer-web `SessionControl` and `LiveQRDisplay` pages were excluded from the
  agreed mobile-only work. If the goal is to close the entire Trello card, track and
  implement those pages separately.
- [ ] Resolve or explicitly track the existing full-mobile-suite timeout in the
  unchanged onboarding screen test; the focused mobile API tests pass.

### Definition of done

- Both platform verifiers accept valid, correctly bound attestations and reject invalid
  or replayed proofs; device registration persists only verified devices.
- QR signing and public-key discovery work with managed server configuration and key
  rotation, without exposing private signing material.
- The agreed P3-02 acceptance criteria are mapped to automated tests, and relevant
  backend/mobile type checks, lint, and tests pass.
