exports.up = async pgm => {
  pgm.sql(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_departments_lower_name
      ON academic.departments (lower(dept_name));

    INSERT INTO academic.departments (dept_name)
    VALUES ('SOFTWARE ENGINEERING')
    ON CONFLICT (lower(dept_name)) DO NOTHING;
  `);
};

exports.down = async () => {
  throw new Error(
    'The department seed migration is forward-only to protect department records and assigned IDs.',
  );
};
