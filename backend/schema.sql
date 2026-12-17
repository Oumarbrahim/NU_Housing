-- ============================================================
-- Smart Dormitory Access & Management System - FINAL SCHEMA
-- Version: 1.0 (Enhanced Admin Control)
-- ============================================================

-- 0. Extensions for Security and Unique IDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- 1. tbl_buildings
-- ============================================================
CREATE TABLE tbl_buildings (
    building_id   SERIAL         PRIMARY KEY,
    name          VARCHAR(100)   NOT NULL,
    address       TEXT,
    floors        INT            DEFAULT 1,
    created_at    TIMESTAMPTZ    DEFAULT NOW()
);

-- ============================================================
-- 2. tbl_rooms
-- ============================================================
CREATE TABLE tbl_rooms (
    room_id           SERIAL        PRIMARY KEY,
    building_id       INT           NOT NULL REFERENCES tbl_buildings(building_id) ON DELETE CASCADE,
    room_number       INT           NOT NULL CHECK (room_number BETWEEN 1 AND 80),
    floor             INT           DEFAULT 1,
    capacity          INT           NOT NULL DEFAULT 2,
    current_occupancy INT           NOT NULL DEFAULT 0,
    status            VARCHAR(20)   NOT NULL DEFAULT 'Available'
                                    CHECK (status IN ('Available', 'Full', 'Maintenance')),
    apartment_number  VARCHAR(20),
    key_code          VARCHAR(50)   NOT NULL,
    room_type         VARCHAR(20)   NOT NULL DEFAULT 'Single'
                                    CHECK (room_type IN ('Single', 'Triple', 'Quad', 'Guest', 'Guest_Storage')),
    created_at        TIMESTAMPTZ   DEFAULT NOW(),
    UNIQUE (building_id, room_number)
);

-- ============================================================
-- 3. tbl_users (Manager, Supervisors & Guards)
-- ============================================================
CREATE TABLE tbl_users (
    user_id       SERIAL         PRIMARY KEY,
    username      VARCHAR(50)    NOT NULL UNIQUE,
    password_hash TEXT           NOT NULL,          -- bcrypt hash
    full_name     VARCHAR(150)   NOT NULL,
    role          VARCHAR(50)    NOT NULL DEFAULT 'Gate_Guard'
                                 CHECK (role IN ('Dorm_Manager', 'General_Supervisor', 'Gate_Guard', 'Team_Leader', 'Team_Member', 'Maintenance_Officer', 'Cleanliness_Officer', 'Internal_System_Officer', 'Technical_Support', 'Data_Entry', 'SuperAdmin', 'Guard', 'Supervisor', 'Supervisor_Team_Leader')),
    is_active     BOOLEAN        NOT NULL DEFAULT TRUE,
    work_hours    VARCHAR(100),                     -- أوقات الدوام
    last_login    TIMESTAMPTZ,
    created_at    TIMESTAMPTZ    DEFAULT NOW()
);

-- ============================================================
-- 4. tbl_students
-- ============================================================
CREATE TABLE tbl_students (
    student_id       SERIAL          PRIMARY KEY,
    national_id      VARCHAR(30)     UNIQUE,           -- رقم الهوية
    full_name        VARCHAR(150)    NOT NULL,
    photo_url        TEXT,                             -- مسار صورة الطالب
    student_image_url TEXT,
    building_id      INT             REFERENCES tbl_buildings(building_id),
    room_id          INT             REFERENCES tbl_rooms(room_id),
    room_number      VARCHAR(20),
    major            VARCHAR(100),
    level            VARCHAR(20),                      -- سنة الدراسة
    phone            VARCHAR(20),
    check_in_date    DATE            NOT NULL DEFAULT CURRENT_DATE,
    checkout_date    DATE,
    is_active        BOOLEAN         NOT NULL DEFAULT TRUE, -- FALSE = تعطيل QR تلقائياً
    qr_token         TEXT            UNIQUE,           -- JWT المشفر
    badge_pdf_path   TEXT,                             -- مسار ملف الـ PDF المولد للمشرف
    admission_doc_path TEXT,                           -- مسار نموذج القبول والتعهد المعتمد
    custody_doc_path   TEXT,                           -- مسار نموذج استلام العهدة المعتمد
    furniture_inspection JSONB,                        -- نتائج استمارة فحص وسلامة الأثاث المعتمدة
    furniture_inspected_at TIMESTAMPTZ,                -- تاريخ ووقت فحص الأثاث
    furniture_inspected_by INT REFERENCES tbl_users(user_id), -- المشرف القائم بالفحص
    registered_by    INT             REFERENCES tbl_users(user_id) ON DELETE SET NULL, -- المشرف الذي سجل الطالب
    university_id    VARCHAR(50),
    apartment_number VARCHAR(30),
    nationality      VARCHAR(50),
    student_category VARCHAR(30)     CHECK (student_category IN ('Regular_Double', 'Regular_Triple', 'Scholarship_External')),
    academic_term    VARCHAR(20)     DEFAULT 'First_Term_2026',
    payment_status   VARCHAR(20)     DEFAULT 'Unpaid' CHECK (payment_status IN ('Paid', 'Unpaid', 'Exempted')),
    created_at       TIMESTAMPTZ     DEFAULT NOW(),
    updated_at       TIMESTAMPTZ     DEFAULT NOW()
);

-- ============================================================
-- 5. tbl_violations (المخالفات - صلاحية المشرف والمدير)
-- ============================================================
CREATE TABLE tbl_violations (
    violation_id       SERIAL         PRIMARY KEY,
    transaction_number VARCHAR(50)    UNIQUE,
    student_id         INT            NOT NULL REFERENCES tbl_students(student_id) ON DELETE CASCADE,
    building_number    INT,
    room_number        INT,
    apartment_number   VARCHAR(20),
    violation_details  TEXT           NOT NULL,
    violation_time     TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    reported_by        INT            REFERENCES tbl_users(user_id) ON DELETE SET NULL,
    status             VARCHAR(20)    NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Reviewed', 'Closed')),
    pdf_report_path    VARCHAR(255),
    created_at         TIMESTAMPTZ    DEFAULT NOW()
);

-- ============================================================
-- 6. tbl_complaints (الشكاوى)
-- ============================================================
CREATE TABLE tbl_complaints (
    complaint_id   SERIAL         PRIMARY KEY,
    student_id     INT            REFERENCES tbl_students(student_id) ON DELETE SET NULL,
    room_id        INT            REFERENCES tbl_rooms(room_id),
    category       VARCHAR(50)    NOT NULL
                                  CHECK (category IN ('Plumbing', 'Electrical', 'Furniture', 'Cleaning', 'Other')),
    description    TEXT           NOT NULL,
    status         VARCHAR(20)    NOT NULL DEFAULT 'Pending'
                                  CHECK (status IN ('Pending', 'In Progress', 'Resolved', 'Closed')),
    priority       VARCHAR(10)    NOT NULL DEFAULT 'Medium'
                                  CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')),
    assigned_to    INT            REFERENCES tbl_users(user_id) ON DELETE SET NULL,
    resolved_by    INT            REFERENCES tbl_users(user_id) ON DELETE SET NULL, -- المشرف الذي حل الشكوى
    resolved_at    TIMESTAMPTZ,
    notes          TEXT,
    created_at     TIMESTAMPTZ    DEFAULT NOW()
);

-- ============================================================
-- 7. tbl_shifts (تتبع عمل المشرفين للمدير)
-- ============================================================
CREATE TABLE tbl_shifts (
    shift_id       SERIAL         PRIMARY KEY,
    user_id        INT            NOT NULL REFERENCES tbl_users(user_id) ON DELETE CASCADE,
    start_time     TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    end_time       TIMESTAMPTZ,
    is_completed   BOOLEAN        DEFAULT FALSE
);

-- ============================================================
-- 8. tbl_audit_logs (سجل العمليات الشامل للمدير)
-- ============================================================
CREATE TABLE tbl_audit_logs (
    log_id        SERIAL         PRIMARY KEY,
    user_id       INT            REFERENCES tbl_users(user_id) ON DELETE SET NULL,
    action        VARCHAR(100)   NOT NULL,     -- 'ADD_STUDENT', 'DELETE_STUDENT', 'ADD_VIOLATION'
    target_id     VARCHAR(50),                 -- رقم الطالب المتأثر
    target_table  VARCHAR(100),                -- الجدول المتأثر
    old_value     JSONB,                       -- قيمة السجل قبل التعديل
    new_value     JSONB,                       -- قيمة السجل بعد التعديل
    ip_address    INET,                        -- عنوان IP مصدر الطلب
    details       JSONB,                       -- تفاصيل إضافية
    created_at    TIMESTAMPTZ    DEFAULT NOW()
);

-- ============================================================
-- 9. tbl_gate_scans (سجل مسح البوابة)
-- ============================================================
CREATE TABLE tbl_gate_scans (
    scan_id      SERIAL         PRIMARY KEY,
    student_id   INT            REFERENCES tbl_students(student_id) ON DELETE CASCADE,
    guard_id     INT            REFERENCES tbl_users(user_id) ON DELETE SET NULL,
    result       VARCHAR(10)    NOT NULL CHECK (result IN ('GRANTED', 'DENIED')),
    deny_reason  VARCHAR(100),
    scanned_at   TIMESTAMPTZ    DEFAULT NOW()
);

-- ============================================================
-- 10. tbl_facilities (سجل المرافق الخدمية - مطابخ وحمامات)
-- ============================================================
CREATE TABLE tbl_facilities (
    facility_id      SERIAL         PRIMARY KEY,
    building_id      INT            NOT NULL REFERENCES tbl_buildings(building_id) ON DELETE CASCADE,
    type             VARCHAR(20)    NOT NULL CHECK (type IN ('Kitchen', 'Bathroom')),
    apartment_number VARCHAR(20)    NOT NULL,
    created_at       TIMESTAMPTZ    DEFAULT NOW(),
    CONSTRAINT uq_facility UNIQUE (building_id, type, apartment_number)
);

-- ============================================================
-- 11. tbl_facility_assets (أصول ومحتويات المرافق)
-- ============================================================
CREATE TABLE tbl_facility_assets (
    asset_id      SERIAL         PRIMARY KEY,
    facility_id   INT            NOT NULL REFERENCES tbl_facilities(facility_id) ON DELETE CASCADE,
    asset_name    VARCHAR(50)    NOT NULL,
    status        VARCHAR(20)    NOT NULL DEFAULT 'Functional' CHECK (status IN ('Functional', 'Needs Maintenance', 'Broken', 'Under Repair')),
    created_at    TIMESTAMPTZ    DEFAULT NOW(),
    CONSTRAINT uq_facility_asset UNIQUE (facility_id, asset_name)
);

-- ============================================================
-- 12. tbl_maintenance_requests (طلبات صيانة المرافق)
-- ============================================================
CREATE TABLE tbl_maintenance_requests (
    maintenance_id     SERIAL         PRIMARY KEY,
    transaction_number VARCHAR(50)    UNIQUE NOT NULL,
    facility_id        INT            NOT NULL REFERENCES tbl_facilities(facility_id) ON DELETE CASCADE,
    asset_id           INT            NOT NULL REFERENCES tbl_facility_assets(asset_id) ON DELETE CASCADE,
    issue_description  TEXT           NOT NULL,
    reported_by        INT            REFERENCES tbl_users(user_id) ON DELETE SET NULL,
    status             VARCHAR(20)    NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Resolved')),
    created_at         TIMESTAMPTZ    DEFAULT NOW()
);

-- ============================================================
-- INDEXES (لتحسين سرعة النظام)
-- ============================================================
CREATE INDEX idx_students_active     ON tbl_students(is_active);
CREATE INDEX idx_students_qr         ON tbl_students(qr_token);
CREATE INDEX idx_gate_scans_time     ON tbl_gate_scans(scanned_at DESC);
CREATE INDEX idx_audit_logs_user     ON tbl_audit_logs(user_id);
CREATE INDEX idx_rooms_number        ON tbl_rooms(room_number);
CREATE INDEX idx_rooms_key           ON tbl_rooms(key_code);
CREATE INDEX idx_facilities_building  ON tbl_facilities(building_id);
CREATE INDEX idx_facility_assets_fac  ON tbl_facility_assets(facility_id);
CREATE INDEX idx_maint_req_fac        ON tbl_maintenance_requests(facility_id);
CREATE INDEX idx_maint_req_asset      ON tbl_maintenance_requests(asset_id);

-- ============================================================
-- SEED DATA (البيانات الأولية للمدير والمشرفين الأربعة)
-- ============================================================
INSERT INTO tbl_buildings (name, address) VALUES ('مبنى الإدارة الرئيسي', 'المنطقة الشمالية');

INSERT INTO tbl_users (username, password_hash, full_name, role) VALUES 
('manager', 'p_manager', 'مدير السكن العام', 'Dorm_Manager');

-- ============================================================
-- Smart Dormitory - Migration V3 (Renewal System)
-- ============================================================

CREATE TABLE IF NOT EXISTS tbl_renewal_periods (
    period_id SERIAL PRIMARY KEY,
    academic_year VARCHAR(20) NOT NULL,
    semester VARCHAR(50) NOT NULL,
    is_open BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_renewals (
    renewal_id SERIAL PRIMARY KEY,
    period_id INT NOT NULL REFERENCES tbl_renewal_periods(period_id) ON DELETE CASCADE,
    student_id INT NOT NULL REFERENCES tbl_students(student_id) ON DELETE CASCADE,
    amount_due DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    amount_paid DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Paid', 'Exempt')),
    paid_at TIMESTAMPTZ,
    processed_by INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_student_period UNIQUE (student_id, period_id)
);

CREATE INDEX IF NOT EXISTS idx_renewals_status ON tbl_renewals(status, period_id);


-- ============================================================
-- Smart Dormitory - Migration V5 (Dynamic Team & Attendance System)
-- ============================================================

CREATE TABLE IF NOT EXISTS tbl_roster_shifts (
    shift_id   SERIAL       PRIMARY KEY,
    shift_name VARCHAR(50)  NOT NULL,
    start_time TIME         NOT NULL,
    end_time   TIME         NOT NULL
);

CREATE TABLE IF NOT EXISTS tbl_teams (
    team_id    SERIAL       PRIMARY KEY,
    team_name  VARCHAR(50)  NOT NULL,
    shift_id   INT          REFERENCES tbl_roster_shifts(shift_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ  DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_staff_members (
    staff_id   SERIAL       PRIMARY KEY,
    full_name  VARCHAR(100) NOT NULL,
    phone      VARCHAR(20),
    team_id    INT          REFERENCES tbl_teams(team_id) ON DELETE SET NULL,
    team_role  VARCHAR(100),
    is_active  BOOLEAN      DEFAULT TRUE,
    created_at TIMESTAMPTZ  DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_daily_attendance (
    attendance_id   SERIAL      PRIMARY KEY,
    staff_id        INT         NOT NULL REFERENCES tbl_staff_members(staff_id) ON DELETE CASCADE,
    attendance_date DATE        NOT NULL DEFAULT CURRENT_DATE,
    check_in_time   TIMESTAMPTZ,
    check_out_time  TIMESTAMPTZ,
    status          VARCHAR(20) NOT NULL DEFAULT 'Absent' CHECK (status IN ('Absent', 'Present', 'Late')),
    CONSTRAINT unique_staff_date UNIQUE (staff_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_date ON tbl_daily_attendance(attendance_date);
CREATE INDEX IF NOT EXISTS idx_staff_team ON tbl_staff_members(team_id);

-- ============================================================
-- Smart Dormitory - Migration V8 (Room Key Tracking & Custody)
-- ============================================================

CREATE TABLE IF NOT EXISTS tbl_room_keys (
    key_copy_id         SERIAL PRIMARY KEY,
    room_id             INT NOT NULL REFERENCES tbl_rooms(room_id) ON DELETE CASCADE,
    key_copy_number     VARCHAR(50) NOT NULL,
    current_status      VARCHAR(30) NOT NULL DEFAULT 'In_Storage' 
                        CHECK (current_status IN ('In_Storage', 'Assigned_To_Student', 'Lost')),
    assigned_student_id INT REFERENCES tbl_students(student_id) ON DELETE SET NULL,
    last_updated_by     INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
    updated_at          TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_room_key_copy UNIQUE (room_id, key_copy_number)
);

CREATE TABLE IF NOT EXISTS tbl_key_transactions_log (
    log_id              SERIAL PRIMARY KEY,
    key_copy_id         INT NOT NULL REFERENCES tbl_room_keys(key_copy_id) ON DELETE CASCADE,
    student_id          INT REFERENCES tbl_students(student_id) ON DELETE SET NULL,
    action_type         VARCHAR(30) NOT NULL 
                        CHECK (action_type IN ('Handover', 'Return', 'Mark_As_Lost')),
    performed_by        INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
    notes               TEXT,
    created_at          TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_room_keys_room ON tbl_room_keys(room_id);
CREATE INDEX IF NOT EXISTS idx_room_keys_student ON tbl_room_keys(assigned_student_id);
CREATE INDEX IF NOT EXISTS idx_key_log_copy ON tbl_key_transactions_log(key_copy_id);
CREATE INDEX IF NOT EXISTS idx_key_log_student ON tbl_key_transactions_log(student_id);

-- ============================================================
-- Smart Dormitory - User Device Binding
-- ============================================================

CREATE TABLE IF NOT EXISTS tbl_user_devices (
    device_id        SERIAL       PRIMARY KEY,
    user_id          INT          NOT NULL REFERENCES tbl_users(user_id) ON DELETE CASCADE,
    device_uuid      VARCHAR(100) NOT NULL,
    device_name      VARCHAR(150),
    user_agent       TEXT,
    device_info      JSONB,
    ip_address       VARCHAR(64),
    status           VARCHAR(12)  NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('approved', 'pending', 'rejected', 'revoked')),
    is_first         BOOLEAN      NOT NULL DEFAULT FALSE,
    is_office_device BOOLEAN      NOT NULL DEFAULT FALSE,
    approved_by      INT          REFERENCES tbl_users(user_id) ON DELETE SET NULL,
    approved_at      TIMESTAMPTZ,
    first_seen       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_seen        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, device_uuid)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_status ON tbl_user_devices(status);
CREATE INDEX IF NOT EXISTS idx_user_devices_office ON tbl_user_devices(is_office_device);

