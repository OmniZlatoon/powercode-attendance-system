exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE devices.device_enrollment_challenges (
      challenge_id UUID PRIMARY KEY,
      matricule_number VARCHAR(30) NOT NULL
        REFERENCES identity.students(matricule_number),
      challenge_hash BYTEA NOT NULL
        CHECK (octet_length(challenge_hash) = 32),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL,
      consumed_at TIMESTAMPTZ,
      CHECK (expires_at > created_at),
      CHECK (consumed_at IS NULL OR consumed_at >= created_at)
    );

    CREATE INDEX idx_device_enrollment_challenges_student_expiry
      ON devices.device_enrollment_challenges (matricule_number, expires_at);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE devices.device_enrollment_challenges;
  `);
};
