-- 001_init.sql

CREATE TABLE departments (
    dept_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dept_name VARCHAR(150) NOT NULL UNIQUE
);

CREATE TABLE staff (
    staff_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    staff_name VARCHAR(150) NOT NULL,
    email      VARCHAR(255) NOT NULL UNIQUE,
    password   TEXT NOT NULL,                      -- store a salted hash only
    role       VARCHAR(12) NOT NULL
               CHECK (role IN ('LECTURER','ADMIN','SUPER_ADMIN'))
);

CREATE TABLE courses (
    course_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_name VARCHAR(200) NOT NULL,
    course_code VARCHAR(20)  NOT NULL UNIQUE
);

CREATE TABLE students (
    matricule_number VARCHAR(30) PRIMARY KEY,
    fullname         VARCHAR(150) NOT NULL,
    email            VARCHAR(255) NOT NULL UNIQUE,
    password         TEXT NOT NULL,                -- store a salted hash only
    department_id    BIGINT NOT NULL REFERENCES departments(dept_id),
    level            INTEGER NOT NULL CHECK (level IN (200,300,400, 600))
);

CREATE TABLE biometric_devices (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    matricule_number VARCHAR(30) NOT NULL REFERENCES students(matricule_number),
    platform         VARCHAR(10) NOT NULL CHECK (platform IN ('ANDROID','IOS')),
    key_id           VARCHAR(255) NOT NULL UNIQUE,
    public_key_pem   TEXT NOT NULL,
    security_level   VARCHAR(30),
    status           VARCHAR(12) NOT NULL DEFAULT 'ACTIVE'
                     CHECK (status IN ('ACTIVE','INVALIDATED','REVOKED','UNSUPPORTED')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at       TIMESTAMPTZ
);

-- one ACTIVE phone per student (SRS constraint 3, FR-05)
CREATE UNIQUE INDEX one_active_device_per_student
    ON biometric_devices (matricule_number) WHERE status = 'ACTIVE';

CREATE TABLE attendance_sessions (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_id         BIGINT NOT NULL REFERENCES courses(course_id),
    lecturer_id       BIGINT NOT NULL REFERENCES staff(staff_id),
    room_lat          NUMERIC(9,6) NOT NULL,
    room_lng          NUMERIC(9,6) NOT NULL,
    geofence_radius_m INTEGER NOT NULL CHECK (geofence_radius_m BETWEEN 30 AND 50),
    wifi_subnet       CIDR,
    status            VARCHAR(8) NOT NULL DEFAULT 'OPEN'
                      CHECK (status IN ('OPEN','CLOSED')),
    opened_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at         TIMESTAMPTZ      -- added: needed for the 2h/24h windows (FR-10)
);

CREATE TABLE authentication_challenges (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    matricule_number VARCHAR(30) NOT NULL REFERENCES students(matricule_number),
    device_id        BIGINT REFERENCES biometric_devices(id),
    session_id       BIGINT NOT NULL REFERENCES attendance_sessions(id),
    nonce_bytes      BYTEA,
    qr_token_id      VARCHAR(100),
    expires_at       TIMESTAMPTZ NOT NULL,
    consumed_at      TIMESTAMPTZ
);

-- a QR token can be used once per student
CREATE UNIQUE INDEX one_qr_use_per_student
    ON authentication_challenges (matricule_number, qr_token_id)
    WHERE qr_token_id IS NOT NULL;

CREATE TABLE attendance_records (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    matricule_number   VARCHAR(30) NOT NULL REFERENCES students(matricule_number),
    session_id         BIGINT NOT NULL REFERENCES attendance_sessions(id),
    device_id          BIGINT REFERENCES biometric_devices(id),
    challenge_id       BIGINT REFERENCES authentication_challenges(id),
    sync_mode          VARCHAR(20) NOT NULL
                       CHECK (sync_mode IN ('ONLINE_REALTIME','OFFLINE_CAMPUS_SYNC','MANUAL_EXCEPTION')),
    signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
    gps_verified       BOOLEAN,
    wifi_verified      BOOLEAN,
    status             VARCHAR(16) NOT NULL
                       CHECK (status IN ('PRESENT','REVIEW_REQUIRED','REJECTED')),
    scanned_at         TIMESTAMPTZ,
    recorded_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT one_record_per_student_session UNIQUE (matricule_number, session_id)
);

CREATE TABLE security_audit_logs (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id      VARCHAR(30) NOT NULL,   -- matricule_number or staff_id (as text)
    actor_type    VARCHAR(7)  NOT NULL CHECK (actor_type IN ('STUDENT','STAFF')),
    device_id     BIGINT REFERENCES biometric_devices(id),
    event_type    VARCHAR(50) NOT NULL,
    outcome       VARCHAR(20) NOT NULL,
    reason_code   VARCHAR(50),
    metadata_json JSONB,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- append-only audit trail (SRS 5.2)
CREATE FUNCTION block_audit_changes() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'security_audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_no_update_delete
    BEFORE UPDATE OR DELETE ON security_audit_logs
    FOR EACH ROW EXECUTE FUNCTION block_audit_changes();

-- indexes on foreign keys
CREATE INDEX idx_students_dept      ON students (department_id);
CREATE INDEX idx_devices_student    ON biometric_devices (matricule_number);
CREATE INDEX idx_sessions_course    ON attendance_sessions (course_id);
CREATE INDEX idx_sessions_lecturer  ON attendance_sessions (lecturer_id);
CREATE INDEX idx_challenges_session ON authentication_challenges (session_id);
CREATE INDEX idx_records_session    ON attendance_records (session_id);
CREATE INDEX idx_audit_actor        ON security_audit_logs (actor_type, actor_id, created_at);