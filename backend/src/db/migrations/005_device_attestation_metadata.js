exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE devices.biometric_devices
      ADD COLUMN attestation_type VARCHAR(32),
      ADD COLUMN attestation_key_id VARCHAR(64),
      ADD COLUMN attestation_public_key_pem TEXT,
      ADD COLUMN attestation_evidence_sha256 BYTEA;

    ALTER TABLE devices.biometric_devices
      ADD CONSTRAINT biometric_devices_attestation_metadata_check
      CHECK (
        (
          attestation_type IS NULL
          AND attestation_key_id IS NULL
          AND attestation_public_key_pem IS NULL
          AND attestation_evidence_sha256 IS NULL
        ) OR
        (
          attestation_type = 'ANDROID_KEY_ATTESTATION'
          AND platform = 'ANDROID'
          AND attestation_key_id IS NULL
          AND attestation_public_key_pem IS NULL
          AND attestation_evidence_sha256 IS NOT NULL
          AND octet_length(attestation_evidence_sha256) = 32
        ) OR
        (
          attestation_type = 'APPLE_APP_ATTEST'
          AND platform = 'IOS'
          AND attestation_key_id IS NOT NULL
          AND attestation_public_key_pem IS NOT NULL
          AND attestation_evidence_sha256 IS NOT NULL
          AND octet_length(attestation_evidence_sha256) = 32
        )
      );

    CREATE UNIQUE INDEX biometric_devices_attestation_key_id_key
      ON devices.biometric_devices (attestation_key_id)
      WHERE attestation_key_id IS NOT NULL;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX devices.biometric_devices_attestation_key_id_key;
    ALTER TABLE devices.biometric_devices
      DROP CONSTRAINT biometric_devices_attestation_metadata_check,
      DROP COLUMN attestation_evidence_sha256,
      DROP COLUMN attestation_public_key_pem,
      DROP COLUMN attestation_key_id,
      DROP COLUMN attestation_type;
  `);
};
