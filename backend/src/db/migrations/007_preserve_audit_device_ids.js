exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE audit.security_audit_logs
      DROP CONSTRAINT IF EXISTS security_audit_logs_device_id_fkey;

    COMMENT ON COLUMN audit.security_audit_logs.device_id IS
      'Historical device identifier; intentionally has no foreign key so immutable audit events survive device deletion.';
  `);
};

exports.down = async () => {
  throw new Error(
    'This migration is forward-only because device deletion can leave immutable historical audit identifiers.',
  );
};
