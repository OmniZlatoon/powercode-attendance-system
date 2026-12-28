exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE attendance.attendance_records
      ADD COLUMN IF NOT EXISTS verified_wifi_ssid TEXT;

    ALTER TABLE attendance.attendance_records
      DROP CONSTRAINT IF EXISTS attendance_records_verified_wifi_ssid_check;
    ALTER TABLE attendance.attendance_records
      ADD CONSTRAINT attendance_records_verified_wifi_ssid_check CHECK (
        verified_wifi_ssid IS NULL
        OR (
          wifi_verified IS TRUE
          AND octet_length(verified_wifi_ssid) BETWEEN 1 AND 32
        )
      );

    COMMENT ON COLUMN attendance.attendance_records.verified_wifi_ssid IS
      'Name of the approved campus network that verified this check-in. Set only when wifi_verified is true; a student''s raw Wi-Fi report is never stored.';
  `);
};

exports.down = async () => {
  throw new Error(
    'This migration is forward-only because verified_wifi_ssid is attendance evidence.',
  );
};
