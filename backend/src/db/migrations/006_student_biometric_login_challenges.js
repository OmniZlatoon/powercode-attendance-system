exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE devices.student_biometric_login_challenges (
      challenge_id UUID PRIMARY KEY,
      device_id BIGINT NOT NULL
        REFERENCES devices.biometric_devices(id) ON DELETE CASCADE,
      challenge_hash BYTEA NOT NULL
        CHECK (octet_length(challenge_hash) = 32),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL,
      consumed_at TIMESTAMPTZ,
      CHECK (expires_at > created_at),
      CHECK (consumed_at IS NULL OR consumed_at >= created_at)
    );

    CREATE INDEX idx_student_biometric_login_challenges_device_expiry
      ON devices.student_biometric_login_challenges (device_id, expires_at);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE devices.student_biometric_login_challenges;
  `);
};
