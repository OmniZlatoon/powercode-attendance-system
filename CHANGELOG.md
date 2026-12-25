# Changelog

## Unreleased

### Added

- Added biometric-only student device enrollment and sign-in using
  challenge-bound device keys and server-verified proofs, without PIN/password
  fallback or remote certificate-chain attestation.
- Added SUPER_ADMIN APIs to list, inspect, and delete student accounts, and to
  list and revoke enrolled biometric devices.
- Added database migrations and API documentation for biometric login
  challenges, student administration, device revocation, and preserving
  historical device IDs in audit and attendance records.

### Fixed

- Improved Android biometric reliability by starting prompts on the activity
  UI thread, deferring prompt launch when fragment state is unsafe, and
  recovering once from transient prompt and local key lookup failures using
  the same unconsumed challenge.
- Kept biometric operations fail-closed: retries do not weaken proof
  verification, create replacement keys, or add credential fallback.

### Tests and documentation

- Added focused mobile and Android regression coverage for biometric login,
  device-key handling, and transient prompt failures.
- Updated API contracts, requirements traceability, the task plan, and
  biometric implementation guidance.
