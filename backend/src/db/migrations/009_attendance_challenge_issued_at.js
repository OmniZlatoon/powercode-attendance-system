exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE attendance.authentication_challenges
      ADD COLUMN IF NOT EXISTS issued_at TIMESTAMPTZ NOT NULL DEFAULT now();

    COMMENT ON COLUMN attendance.authentication_challenges.issued_at IS
      'Server time when the challenge was issued; recorded as the authoritative scan time for online check-ins.';

    CREATE INDEX IF NOT EXISTS idx_challenges_student_session
      ON attendance.authentication_challenges (matricule_number, session_id);
  `);
};

exports.down = async () => {
  throw new Error(
    'This migration is forward-only because issued_at is attendance evidence.',
  );
};
