/**
 * Moves classroom location and campus Wi-Fi configuration out of
 * environment variables and manual session input into governed tables.
 *
 * - campus.wifi_configs: approved campus networks (SSID, access-point BSSIDs,
 *   address ranges). No Wi-Fi passwords are stored.
 * - campus.lecture_halls: each hall's centre point and geofence radius.
 * - campus.lecture_hall_networks: many-to-many links; a hall can be served by
 *   any number of networks and a network can serve any number of halls.
 * - sessions.attendance_sessions.hall_id: the hall a session was opened in.
 *   The hall's point and radius are copied into the session when it opens,
 *   so later edits to the hall never change past sessions.
 *
 * The geofence radius range changes from 30-50 m to 10-50 m because location
 * is now decided by distance alone (product decision, 2026-12-27).
 */
exports.up = (pgm) => {
  pgm.sql(`
    CREATE SCHEMA IF NOT EXISTS campus;

    CREATE TABLE campus.wifi_configs (
      id BIGSERIAL PRIMARY KEY,
      ssid TEXT NOT NULL
        CHECK (octet_length(ssid) BETWEEN 1 AND 32),
      bssids TEXT[] NOT NULL
        CHECK (cardinality(bssids) BETWEEN 1 AND 64),
      cidrs CIDR[] NOT NULL
        CHECK (cardinality(cidrs) BETWEEN 1 AND 64),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_wifi_configs_bssids ON campus.wifi_configs USING GIN (bssids);

    CREATE TABLE campus.lecture_halls (
      id BIGSERIAL PRIMARY KEY,
      hall_name VARCHAR(120) NOT NULL
        CHECK (length(btrim(hall_name)) > 0),
      latitude NUMERIC(9,6) NOT NULL
        CHECK (latitude BETWEEN -90 AND 90),
      longitude NUMERIC(9,6) NOT NULL
        CHECK (longitude BETWEEN -180 AND 180),
      geofence_radius_m INTEGER NOT NULL
        CHECK (geofence_radius_m BETWEEN 10 AND 50),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX uq_lecture_halls_name ON campus.lecture_halls (lower(hall_name));

    CREATE TABLE campus.lecture_hall_networks (
      hall_id BIGINT NOT NULL REFERENCES campus.lecture_halls(id),
      wifi_config_id BIGINT NOT NULL REFERENCES campus.wifi_configs(id),
      linked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (hall_id, wifi_config_id)
    );
    CREATE INDEX idx_lecture_hall_networks_wifi
      ON campus.lecture_hall_networks (wifi_config_id);

    ALTER TABLE sessions.attendance_sessions
      ADD COLUMN hall_id BIGINT REFERENCES campus.lecture_halls(id);
    CREATE INDEX idx_sessions_hall ON sessions.attendance_sessions (hall_id);
  `);

  // The baseline schema created an unnamed CHECK on geofence_radius_m; find
  // it by definition rather than assuming PostgreSQL's generated name.
  pgm.sql(`
    DO $$
    DECLARE
      constraint_name TEXT;
    BEGIN
      FOR constraint_name IN
        SELECT conname
          FROM pg_constraint
         WHERE conrelid = 'sessions.attendance_sessions'::regclass
           AND contype = 'c'
           AND pg_get_constraintdef(oid) LIKE '%geofence_radius_m%'
      LOOP
        EXECUTE format(
          'ALTER TABLE sessions.attendance_sessions DROP CONSTRAINT %I',
          constraint_name
        );
      END LOOP;
    END $$;

    ALTER TABLE sessions.attendance_sessions
      ADD CONSTRAINT attendance_sessions_geofence_radius_m_check
      CHECK (geofence_radius_m BETWEEN 10 AND 50);
  `);
};

exports.down = async () => {
  throw new Error(
    'This migration is forward-only because sessions reference lecture halls.',
  );
};
