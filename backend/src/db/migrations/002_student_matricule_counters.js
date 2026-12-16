exports.up = async (pgm) => {
  pgm.sql(`
    CREATE TABLE identity.student_matricule_counters (
      year_suffix SMALLINT PRIMARY KEY CHECK (year_suffix BETWEEN 0 AND 99),
      last_number INTEGER NOT NULL CHECK (last_number BETWEEN 0 AND 9999)
    );

    WITH existing_matricules AS (
      SELECT
        substring(matricule_number FROM '^LMUI-([0-9]{2})-[0-9]{4}$')::smallint AS year_suffix,
        max(
          substring(matricule_number FROM '^LMUI-[0-9]{2}-([0-9]{4})$')::integer
        ) AS last_number
      FROM identity.students
      WHERE matricule_number ~ '^LMUI-[0-9]{2}-[0-9]{4}$'
      GROUP BY 1
    )
    INSERT INTO identity.student_matricule_counters (year_suffix, last_number)
    SELECT year_suffix, last_number
    FROM existing_matricules
    ON CONFLICT (year_suffix) DO UPDATE
      SET last_number = GREATEST(
        identity.student_matricule_counters.last_number,
        EXCLUDED.last_number
      );
  `);
};

exports.down = async () => {
  throw new Error(
    'The student matricule counter migration is forward-only to protect assigned identifiers.',
  );
};
