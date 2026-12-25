exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE attendance.authentication_challenges
      DROP CONSTRAINT IF EXISTS authentication_challenges_device_id_fkey;
    ALTER TABLE attendance.attendance_records
      DROP CONSTRAINT IF EXISTS attendance_records_device_id_fkey;

    COMMENT ON COLUMN attendance.authentication_challenges.device_id IS
      'Historical device identifier; intentionally has no foreign key so challenge history survives device deletion.';
    COMMENT ON COLUMN attendance.attendance_records.device_id IS
      'Historical device identifier; intentionally has no foreign key so attendance history survives device deletion.';
  `);
};

exports.down = async () => {
  throw new Error(
    'This migration is forward-only because device deletion can leave immutable historical device identifiers.',
  );
};
