const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

// Load .env only in non-production environments
if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config({ path: path.join(__dirname, '.env') });
}

const updateSchema = async () => {
  const dbUrl = process.env.DATABASE_URL;

  if (!dbUrl) {
    console.warn('[update_schema] WARNING: DATABASE_URL is not set! Falling back to individual env vars.');
  }

  const connectionConfig = dbUrl
    ? { connectionString: dbUrl, ssl: { rejectUnauthorized: false } }
    : {
        host: process.env.DB_HOST || '127.0.0.1',
        port: parseInt(process.env.DB_PORT || '5432'),
        database: process.env.DB_NAME || 'dorm_db',
        user: process.env.DB_USER || 'postgres',
        password: String(process.env.DB_PASSWORD || ''),
      };

  console.log('[update_schema] Connecting to database...');
  const client = new Client(connectionConfig);

  try {
    await client.connect();
    console.log('[update_schema] Connected successfully.');

    // 1. Ensure tbl_users exists
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_users (
          user_id       SERIAL PRIMARY KEY,
          username      VARCHAR(50) UNIQUE NOT NULL,
          password_hash VARCHAR(255) NOT NULL,
          full_name     VARCHAR(100) NOT NULL,
          role          VARCHAR(50) NOT NULL CHECK (role IN (
              'Dorm_Manager', 'General_Supervisor', 'Gate_Guard', 
              'Team_Leader', 'Team_Member', 'Maintenance_Officer', 'Cleanliness_Officer', 'Internal_System_Officer',
              'Technical_Support', 'Data_Entry'
          )),
          created_at    TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('[update_schema] tbl_users ensured.');

    // 2. Ensure tbl_renewal_periods exists
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_renewal_periods (
          period_id SERIAL PRIMARY KEY,
          academic_year VARCHAR(20) NOT NULL,
          semester VARCHAR(50) NOT NULL,
          is_open BOOLEAN DEFAULT TRUE,
          end_date TIMESTAMPTZ,
          closed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW()
      );
      ALTER TABLE tbl_renewal_periods ADD COLUMN IF NOT EXISTS end_date TIMESTAMPTZ;
      ALTER TABLE tbl_renewal_periods ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
      ALTER TABLE tbl_renewal_periods ADD COLUMN IF NOT EXISTS show_in_revenues BOOLEAN DEFAULT TRUE;
    `);
    console.log('[update_schema] tbl_renewal_periods ensured.');

    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_renewals (
          renewal_id SERIAL PRIMARY KEY,
          student_id INT NOT NULL REFERENCES tbl_students(student_id) ON DELETE CASCADE,
          period_id INT NOT NULL REFERENCES tbl_renewal_periods(period_id) ON DELETE CASCADE,
          amount_due NUMERIC(10,2) NOT NULL DEFAULT 1200.00,
          amount_paid NUMERIC(10,2) DEFAULT 0.00,
          status VARCHAR(20) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Paid', 'Exempt')),
          paid_at TIMESTAMPTZ,
          processed_by INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          CONSTRAINT uq_student_period UNIQUE (student_id, period_id)
      );
    `);
    console.log('[update_schema] tbl_renewals ensured.');

    // 3. Ensure tbl_audit_logs exists
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_audit_logs (
          log_id       SERIAL PRIMARY KEY,
          user_id      INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
          action       VARCHAR(100) NOT NULL,
          target_table VARCHAR(50),
          target_id    INT,
          details      JSONB,
          ip_address   VARCHAR(45),
          created_at   TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('[update_schema] tbl_audit_logs ensured.');

    // 4. Ensure Roster, Teams, Shifts, and Attendance tables exist
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_roster_shifts (
          shift_id   SERIAL PRIMARY KEY,
          shift_name VARCHAR(50) NOT NULL,
          start_time TIME NOT NULL,
          end_time   TIME NOT NULL
      );
    `);
    
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_teams (
          team_id    SERIAL PRIMARY KEY,
          team_name  VARCHAR(50) NOT NULL,
          shift_id   INT REFERENCES tbl_roster_shifts(shift_id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await client.query(`
      ALTER TABLE tbl_teams DROP CONSTRAINT IF EXISTS tbl_teams_shift_id_fkey;
      ALTER TABLE tbl_teams ADD CONSTRAINT tbl_teams_shift_id_fkey FOREIGN KEY (shift_id) REFERENCES tbl_roster_shifts(shift_id) ON DELETE SET NULL;
    `).catch(() => {});

    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_staff_members (
          staff_id   SERIAL PRIMARY KEY,
          full_name  VARCHAR(100) NOT NULL,
          phone      VARCHAR(20),
          team_id    INT REFERENCES tbl_teams(team_id) ON DELETE SET NULL,
          team_role  VARCHAR(100),
          is_active  BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await client.query(`
      ALTER TABLE tbl_staff_members 
      ADD COLUMN IF NOT EXISTS team_role VARCHAR(100);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_daily_attendance (
          attendance_id   SERIAL PRIMARY KEY,
          staff_id        INT NOT NULL REFERENCES tbl_staff_members(staff_id) ON DELETE CASCADE,
          attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
          check_in_time   TIMESTAMPTZ,
          check_out_time  TIMESTAMPTZ,
          status          VARCHAR(20) NOT NULL DEFAULT 'Absent' CHECK (status IN ('Absent', 'Present', 'Late')),
          CONSTRAINT unique_staff_date UNIQUE (staff_id, attendance_date)
      );
    `);

    await client.query("CREATE INDEX IF NOT EXISTS idx_attendance_date ON tbl_daily_attendance(attendance_date);");
    await client.query("CREATE INDEX IF NOT EXISTS idx_staff_team ON tbl_staff_members(team_id);");
    console.log('[update_schema] Dynamic team, roster, shifts, and attendance tables ensured.');

    // 5. Ensure core v7.0 housing schema is initialized (starts completely zeroed/empty)
    const checkRoomCol = await client.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'tbl_rooms' AND column_name = 'apartment_id';
    `);
    
    // Self-healing check: if the database has legacy hardcoded buildings ('مبنى أ - الياسمين'), force execute migration_v7.sql to reset it
    const checkLegacyBuildings = await client.query(`
      SELECT building_id FROM tbl_buildings WHERE name = 'مبنى أ - الياسمين' LIMIT 1;
    `).catch(() => ({ rows: [] }));

    const needsReset = checkRoomCol.rows.length === 0 || checkLegacyBuildings.rows.length > 0;

    if (needsReset) {
      console.log('[update_schema] Detected legacy schema or legacy seeded buildings. Running migration_v7.sql to clear and reset...');
      const sqlPath = path.join(__dirname, 'migration_v7.sql');
      const sql = fs.readFileSync(sqlPath, 'utf8');
      await client.query(sql);
      console.log('[update_schema] migration_v7.sql executed successfully! All housing infrastructure is initialized as completely EMPTY (Zeroed).');
    } else {
      console.log('[update_schema] Housing tables verified as clean v7. Skipping reset.');
    }

    // 6. Delete legacy seeded supervisors to start fresh
    await client.query(`
      DELETE FROM tbl_users WHERE role = 'Supervisor';
    `);
    console.log('[update_schema] Legacy seeded supervisors removed.');

    // 7. Ensure manager user exists with correct password_hash (p_manager hashed)
    const managerCheck = await client.query("SELECT user_id FROM tbl_users WHERE username = 'manager'");
    const hash = await bcrypt.hash('p_manager', 10);
    if (managerCheck.rows.length === 0) {
      await client.query(
        "INSERT INTO tbl_users (username, password_hash, full_name, role) VALUES ('manager', $1, 'مدير السكن العام', 'Dorm_Manager')",
        [hash]
      );
      console.log('[update_schema] Manager seeded successfully!');
    } else {
      await client.query(
        "UPDATE tbl_users SET password_hash = $1, role = 'Dorm_Manager' WHERE username = 'manager'",
        [hash]
      );
      console.log('[update_schema] Manager password updated/ensured successfully!');
    }

    // 8. Ensure Migration v8.0 (Room Key Tracking & Custody) tables exist
    const checkRoomKeysTable = await client.query(`
      SELECT tablename FROM pg_tables WHERE tablename = 'tbl_room_keys';
    `);
    
    if (checkRoomKeysTable.rows.length === 0) {
      console.log('[update_schema] Detected tbl_room_keys does not exist. Running migration_v8.sql...');
      const sqlPath = path.join(__dirname, 'migration_v8.sql');
      const sql = fs.readFileSync(sqlPath, 'utf8');
      await client.query(sql);
      console.log('[update_schema] migration_v8.sql executed successfully! Key custody tables initialized.');
    } else {
      console.log('[update_schema] Key custody tables already exist. Skipping migration.');
    }

    // 9. v1.0.0 Self-Healing Database Upgrades (official roles, photo column, verified supervisor, and indexes)
    console.log('[update_schema] Running v1.0.0 database schema self-healing upgrades...');
    
    // Convert any legacy roles in tbl_users to new official roles
    // Drop old constraints first to prevent violation checks during conversion
    await client.query(`
      ALTER TABLE tbl_users DROP CONSTRAINT IF EXISTS tbl_users_role_check;
      ALTER TABLE tbl_users DROP CONSTRAINT IF EXISTS chk_tbl_users_role;
    `);

    await client.query(`
      UPDATE tbl_users SET role = 'Dorm_Manager' WHERE role IN ('SuperAdmin', 'manager');
      UPDATE tbl_users SET role = 'Gate_Guard' WHERE role = 'Guard';
      UPDATE tbl_users SET role = 'Team_Leader' WHERE role = 'Supervisor_Team_Leader';
      UPDATE tbl_users SET role = 'Internal_System_Officer' WHERE role = 'Supervisor_System';
      UPDATE tbl_users SET role = 'Cleanliness_Officer' WHERE role = 'Supervisor_Cleanliness';
      UPDATE tbl_users SET role = 'Maintenance_Officer' WHERE role = 'Supervisor_Maintenance';
      UPDATE tbl_users SET role = 'General_Supervisor' WHERE role = 'Supervisor';
    `);

    // Add official roles check constraint
    await client.query(`
      ALTER TABLE tbl_users ADD CONSTRAINT tbl_users_role_check CHECK (role IN (
        'Dorm_Manager', 'General_Supervisor', 'Gate_Guard', 
        'Team_Leader', 'Team_Member', 'Maintenance_Officer', 'Cleanliness_Officer', 'Internal_System_Officer',
        'Technical_Support', 'Data_Entry'
      ));
    `);
    console.log('[update_schema] tbl_users check constraint updated to official roles.');

    // Add student_image_url, building_id and housing documents to tbl_students
    await client.query(`
      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS building_id INT REFERENCES tbl_buildings(building_id);
      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS student_image_url TEXT;
      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS admission_doc_path TEXT;
      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS custody_doc_path TEXT;
      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS furniture_inspection JSONB;
      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS furniture_inspected_at TIMESTAMPTZ;
      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS furniture_inspected_by INT REFERENCES tbl_users(user_id);
      UPDATE tbl_students SET student_image_url = photo_url WHERE student_image_url IS NULL;
    `);
    console.log('[update_schema] building_id, student_image_url, housing docs and furniture_inspection columns verified in tbl_students.');

    // Update check constraint on tbl_students.student_category to accept Saudi, Scholarship_Internal, Scholarship_External
    await client.query(`
      DO $$
      DECLARE
          r record;
      BEGIN
          FOR r IN
              SELECT con.conname
              FROM pg_constraint con
              INNER JOIN pg_class rel ON rel.oid = con.conrelid
              INNER JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
              WHERE nsp.nspname = 'public'
                AND rel.relname = 'tbl_students'
                AND con.contype = 'c'
                AND con.conname LIKE '%category%'
          LOOP
              EXECUTE 'ALTER TABLE tbl_students DROP CONSTRAINT ' || quote_ident(r.conname);
          END LOOP;
      END $$;
      
      ALTER TABLE tbl_students ADD CONSTRAINT chk_tbl_students_category 
      CHECK (student_category IN ('Saudi', 'Scholarship_Internal', 'Scholarship_External', 'Regular_Double', 'Regular_Triple'));
    `);
    console.log('[update_schema] tbl_students student_category check constraint updated.');

    // Add UNIQUE constraint to tbl_shared_facilities
    await client.query(`
      ALTER TABLE tbl_shared_facilities DROP CONSTRAINT IF EXISTS uq_apartment_facility;
      ALTER TABLE tbl_shared_facilities ADD CONSTRAINT uq_apartment_facility UNIQUE (apartment_id, facility_name);
    `);
    console.log('[update_schema] UNIQUE (apartment_id, facility_name) constraint verified in tbl_shared_facilities.');

    // Add verified_by_supervisor_id to tbl_daily_attendance
    await client.query(`
      ALTER TABLE tbl_daily_attendance ADD COLUMN IF NOT EXISTS verified_by_supervisor_id INT REFERENCES tbl_users(user_id) ON DELETE SET NULL;
    `);
    console.log('[update_schema] verified_by_supervisor_id verified in tbl_daily_attendance.');

    // Create high-performance index on university_id
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_students_university_id ON tbl_students(university_id);
    `);
    console.log('[update_schema] idx_students_university_id index verified.');

    // Update check constraint on tbl_rooms.room_type to allow all valid types
    await client.query(`
      ALTER TABLE tbl_rooms DROP CONSTRAINT IF EXISTS tbl_rooms_room_type_check;
      ALTER TABLE tbl_rooms DROP CONSTRAINT IF EXISTS chk_tbl_rooms_room_type;
      ALTER TABLE tbl_rooms ADD CONSTRAINT tbl_rooms_room_type_check 
        CHECK (room_type IN ('double', 'triple', 'quad', 'storage', 'safe_deposit', 'guest_storage', 'Guest_Storage', 'Single', 'Triple', 'Quad', 'Guest', 'non_habitable'));
    `).catch((err) => {
      console.warn('[update_schema] Warning updating room_type check constraint:', err.message);
    });
    console.log('[update_schema] tbl_rooms room_type check constraint verified (now includes safe_deposit, guest_storage).');

    // 10. Clean up Floor Lounge (إستراحة) apartments from DB as requested
    console.log('[update_schema] Cleaning up any existing Lounge apartments...');
    await client.query(`
      DELETE FROM tbl_apartments WHERE apartment_number LIKE 'إستراحة%';
    `).catch((err) => {
      console.warn('[update_schema] Warning cleaning up lounge apartments:', err.message);
    });
    console.log('[update_schema] Lounge cleanup completed.');

    // 11. Self-Healing Migration: Add assigned_student_id to tbl_room_furniture to support individual responsibilities
    await client.query(`
      ALTER TABLE tbl_room_furniture 
      ADD COLUMN IF NOT EXISTS assigned_student_id INT REFERENCES tbl_students(student_id) ON DELETE SET NULL;
    `).catch((err) => {
      console.warn('[update_schema] Warning adding assigned_student_id to tbl_room_furniture:', err.message);
    });
    console.log('[update_schema] assigned_student_id column verified in tbl_room_furniture.');

    // 12. Self-Healing Migration: Seed default baseline furniture checklist for any existing empty rooms in the database
    console.log('[update_schema] Running Room Furniture self-healing and upgrade migration...');
    const roomsRes = await client.query('SELECT room_id, room_type FROM tbl_rooms');
    let upgradedRoomsCount = 0;
    
    for (const room of roomsRes.rows) {
      const { room_id, room_type } = room;
      
      // First, rename legacy furniture items to their A-suffixed modern names to preserve existing assignments
      await client.query(`
        UPDATE tbl_room_furniture 
        SET asset_name = 'سرير A' 
        WHERE room_id = $1 AND asset_name = 'سرير'
      `, [room_id]);
      
      await client.query(`
        UPDATE tbl_room_furniture 
        SET asset_name = 'طاولة مكتب A' 
        WHERE room_id = $1 AND (asset_name = 'طاولة' OR asset_name = 'مكتب')
      `, [room_id]);

      await client.query(`
        UPDATE tbl_room_furniture 
        SET asset_name = 'كرسي مكتب A' 
        WHERE room_id = $1 AND asset_name = 'كرسي'
      `, [room_id]);

      await client.query(`
        UPDATE tbl_room_furniture 
        SET asset_name = 'دولاب ملابس A' 
        WHERE room_id = $1 AND (asset_name = 'دولاب' OR asset_name = 'دولاب ملابس')
      `, [room_id]);

      // Now fetch all current furniture items for this room
      const existingItemsRes = await client.query('SELECT asset_name FROM tbl_room_furniture WHERE room_id = $1', [room_id]);
      const existingNames = existingItemsRes.rows.map(item => item.asset_name);
      
      const defaultFurnitureItems = [];
      const actualType = String(room_type || 'double').toLowerCase();
      let excessSuffixes = [];
      
      if (actualType === 'single') {
        defaultFurnitureItems.push(
          'سرير A',
          'طاولة مكتب A',
          'كرسي مكتب A',
          'دولاب ملابس A',
          'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'
        );
        excessSuffixes = ['B', 'C', 'D'];
      } else if (actualType === 'double') {
        defaultFurnitureItems.push(
          'سرير A', 'سرير B',
          'طاولة مكتب A', 'طاولة مكتب B',
          'كرسي مكتب A', 'كرسي مكتب B',
          'دولاب ملابس A', 'دولاب ملابس B',
          'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'
        );
        excessSuffixes = ['C', 'D'];
      } else if (actualType === 'triple') {
        defaultFurnitureItems.push(
          'سرير A', 'سرير B', 'سرير C',
          'طاولة مكتب A', 'طاولة مكتب B', 'طاولة مكتب C',
          'كرسي مكتب A', 'كرسي مكتب B', 'كرسي مكتب C',
          'دولاب ملابس A', 'دولاب ملابس B', 'دولاب ملابس C',
          'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'
        );
        excessSuffixes = ['D'];
      } else if (actualType === 'quad' || actualType === 'quadruple') {
        defaultFurnitureItems.push(
          'سرير A', 'سرير B', 'سرير C', 'سرير D',
          'طاولة مكتب A', 'طاولة مكتب B', 'طاولة مكتب C', 'طاولة مكتب D',
          'كرسي مكتب A', 'كرسي مكتب B', 'كرسي مكتب C', 'كرسي مكتب D',
          'دولاب ملابس A', 'دولاب ملابس B', 'دولاب ملابس C', 'دولاب ملابس D',
          'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'
        );
      } else if (actualType === 'storage') {
        defaultFurnitureItems.push(
          'أرفف تخزين حديدية', 'أرفف تخزين خشبية',
          'تكييف الغرفة'
        );
        excessSuffixes = ['A', 'B', 'C', 'D'];
      }

      // Remove excess items (e.g. C/D in double rooms, D in triple rooms) left over if room_type was changed
      if (excessSuffixes.length > 0) {
        const patterns = excessSuffixes.map(s => `% ${s}`);
        await client.query(
          `DELETE FROM tbl_room_furniture WHERE room_id = $1 AND asset_name LIKE ANY($2::text[])`,
          [room_id, patterns]
        );
      }

      let insertedForThisRoom = 0;
      for (const itemName of defaultFurnitureItems) {
        if (!existingNames.includes(itemName)) {
          await client.query(
            `INSERT INTO tbl_room_furniture (room_id, asset_name, status)
             VALUES ($1, $2, 'Good')`,
            [room_id, itemName]
          );
          insertedForThisRoom++;
        }
      }
      
      if (insertedForThisRoom > 0) {
        upgradedRoomsCount++;
      }
    }
    console.log(`[update_schema] Room Furniture migration completed. Upgraded/seeded ${upgradedRoomsCount} rooms.`);

    // 13. Ensure Extensions and tbl_complaints fields exist for Telegram Chat Bot
    console.log('[update_schema] Ensuring extensions and tbl_complaints modifications...');
    await client.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";');
    await client.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto";');
    await client.query(`
      ALTER TABLE tbl_complaints 
      ADD COLUMN IF NOT EXISTS room_id            INT REFERENCES tbl_rooms(room_id),
      ADD COLUMN IF NOT EXISTS assigned_to        INT REFERENCES tbl_users(user_id),
      ADD COLUMN IF NOT EXISTS assigned_team_id   INT REFERENCES tbl_teams(team_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS transaction_number VARCHAR(100),
      ADD COLUMN IF NOT EXISTS enjaz_submitted_by INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS enjaz_submitted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS notes              TEXT;

      ALTER TABLE tbl_maintenance_requests
      ADD COLUMN IF NOT EXISTS assigned_to        INT REFERENCES tbl_users(user_id),
      ADD COLUMN IF NOT EXISTS assigned_team_id   INT REFERENCES tbl_teams(team_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS enjaz_submitted_by INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS enjaz_submitted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS notes              TEXT;
    `);
    console.log('[update_schema] tbl_complaints and tbl_maintenance_requests alterations verified.');

    // 14. Support Male/Female Dormitories Division (سكن الطلاب وسكن الطالبات) and Staff Allocation
    console.log('[update_schema] Ensuring gender/dorm_type columns exist for dormitory division...');
    await client.query(`
      ALTER TABLE tbl_buildings 
      ADD COLUMN IF NOT EXISTS gender VARCHAR(10) NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female'));
      
      ALTER TABLE tbl_users 
      ADD COLUMN IF NOT EXISTS dorm_type VARCHAR(10) NOT NULL DEFAULT 'both' CHECK (dorm_type IN ('male', 'female', 'both')),
      ADD COLUMN IF NOT EXISTS team_id INT REFERENCES tbl_teams(team_id) ON DELETE SET NULL;
      
      ALTER TABLE tbl_students 
      ADD COLUMN IF NOT EXISTS gender VARCHAR(10) NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female'));
      
      ALTER TABLE tbl_staff_members 
      ADD COLUMN IF NOT EXISTS dorm_type VARCHAR(10) NOT NULL DEFAULT 'both' CHECK (dorm_type IN ('male', 'female', 'both'));
    `);
    console.log('[update_schema] Dormitory division schema updates completed.');

    // 15. Support Gate Presence Scan Tracking (تسجيل الخروج والرجوع للسكن)
    console.log('[update_schema] Ensuring presence/in_dorm and scan direction tracking columns exist...');
    await client.query(`
      ALTER TABLE tbl_students 
      ADD COLUMN IF NOT EXISTS in_dorm BOOLEAN NOT NULL DEFAULT TRUE;
      
      ALTER TABLE tbl_gate_scans 
      ADD COLUMN IF NOT EXISTS action_type VARCHAR(10);
    `);
    console.log('[update_schema] Presence and scan direction schema updates completed.');

    // 16. Update Gate Scan action_type CHECK constraint to allow 'VERIFY'
    console.log('[update_schema] Updating action_type check constraint on tbl_gate_scans...');
    try {
      await client.query(`
        ALTER TABLE tbl_gate_scans DROP CONSTRAINT IF EXISTS tbl_gate_scans_action_type_check;
      `);
      await client.query(`
        ALTER TABLE tbl_gate_scans ADD CONSTRAINT tbl_gate_scans_action_type_check CHECK (action_type IN ('IN', 'OUT', 'VERIFY'));
      `);
      console.log('[update_schema] Check constraint on tbl_gate_scans updated successfully.');
    } catch (constraintErr) {
      console.log('[update_schema] Non-critical error updating check constraint:', constraintErr.message);
    }

    // 17. Support Male/Female Dormitories Division for Teams (tbl_teams)
    console.log('[update_schema] Ensuring dorm_type column exists on tbl_teams...');
    await client.query(`
      ALTER TABLE tbl_teams 
      ADD COLUMN IF NOT EXISTS dorm_type VARCHAR(10) NOT NULL DEFAULT 'both' CHECK (dorm_type IN ('male', 'female', 'both'));
    `);
    // 18. Support System Settings Table (tbl_settings)
    console.log('[update_schema] Ensuring tbl_settings table and default parameters exist...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_settings (
        setting_id SERIAL PRIMARY KEY,
        setting_key VARCHAR(100) UNIQUE NOT NULL,
        setting_value TEXT NOT NULL,
        category VARCHAR(50) NOT NULL DEFAULT 'general',
        description TEXT,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const defaultSettings = [
      { key: 'fee_double_room', value: '1200', category: 'financial', desc: 'رسوم الغرفة الثنائية بالفصل الدراسي' },
      { key: 'fee_triple_room', value: '1000', category: 'financial', desc: 'رسوم الغرفة الثلاثية بالفصل الدراسي' },
      { key: 'allow_manager_custom_pricing', value: 'true', category: 'financial', desc: 'السماح لمدير السكن بتعديل رسوم أي طالب استثنائياً' },
      { key: 'university_name', value: 'جامعة نجران', category: 'branding', desc: 'اسم الجامعة الرسمي' },
      { key: 'dorm_admin_title', value: 'عمادة شؤون الطلاب - إدارة الإسكان الطلابي', category: 'branding', desc: 'ترويسة إدارة الإسكان' },
      { key: 'qr_validity_minutes', value: '60', category: 'security', desc: 'مدة صلاحية رمز الدخول QR بالدقائق' },
      { key: 'night_curfew_time', value: '23:00', category: 'security', desc: 'وقت إغلاق البوابات والحظر الليلي' },
      { key: 'auto_violation_pdf', value: 'true', category: 'system', desc: 'التوليد الآلي لملفات PDF للمخالفات' }
    ];

    for (const item of defaultSettings) {
      await client.query(`
        INSERT INTO tbl_settings (setting_key, setting_value, category, description)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (setting_key) DO NOTHING;
      `, [item.key, item.value, item.category, item.desc]);
    }
    console.log('[update_schema] tbl_settings verified and seeded.');

    // 19. Update tbl_apartments unique constraint to allow same apartment number on different floors
    console.log('[update_schema] Updating tbl_apartments unique constraint...');
    try {
      const aptConstraints = await client.query(`
        SELECT tc.constraint_name
        FROM information_schema.table_constraints tc
        WHERE tc.table_name = 'tbl_apartments'
          AND tc.constraint_type = 'UNIQUE';
      `);
      for (const row of aptConstraints.rows) {
        console.log(`[update_schema] Dropping constraint ${row.constraint_name} from tbl_apartments...`);
        await client.query(`ALTER TABLE tbl_apartments DROP CONSTRAINT IF EXISTS "${row.constraint_name}" CASCADE;`);
      }

      const uniqueIndexes = await client.query(`
        SELECT indexname FROM pg_indexes 
        WHERE tablename = 'tbl_apartments' 
          AND indexdef LIKE '%UNIQUE%' 
          AND indexname NOT LIKE '%pkey%';
      `);
      for (const row of uniqueIndexes.rows) {
        console.log(`[update_schema] Dropping unique index ${row.indexname}...`);
        await client.query(`DROP INDEX IF EXISTS "${row.indexname}" CASCADE;`);
      }

      await client.query(`
        ALTER TABLE tbl_apartments 
        ADD CONSTRAINT uq_apartments_building_floor_apt 
        UNIQUE (building_id, floor_number, apartment_number);
      `);
      console.log('[update_schema] tbl_apartments constraint updated to (building_id, floor_number, apartment_number).');
    } catch (aptConstraintErr) {
      console.log('[update_schema] Non-critical error updating tbl_apartments constraint:', aptConstraintErr.message);
    }

    // 20. Update Foreign Key constraints on tbl_users to support clean cascading / nullification
    console.log('[update_schema] Updating foreign key constraints for tbl_users cascading/nullification...');
    try {
      // 1. tbl_violations: make reported_by and student_id nullable, add record_type and incident fields
      await client.query(`
        ALTER TABLE tbl_violations ALTER COLUMN reported_by DROP NOT NULL;
        ALTER TABLE tbl_violations ALTER COLUMN student_id DROP NOT NULL;
        ALTER TABLE tbl_violations ADD COLUMN IF NOT EXISTS record_type VARCHAR(30) NOT NULL DEFAULT 'violation';
        ALTER TABLE tbl_violations ADD COLUMN IF NOT EXISTS incident_title VARCHAR(255);
        ALTER TABLE tbl_violations ADD COLUMN IF NOT EXISTS incident_location VARCHAR(255);
      `).catch(() => {});

      await client.query(`
        ALTER TABLE tbl_violations DROP CONSTRAINT IF EXISTS tbl_violations_reported_by_fkey;
        ALTER TABLE tbl_violations ADD CONSTRAINT tbl_violations_reported_by_fkey 
          FOREIGN KEY (reported_by) REFERENCES tbl_users(user_id) ON DELETE SET NULL;
      `).catch(e => console.log('[update_schema] violations fk note:', e.message));

      // 2. tbl_students: registered_by ON DELETE SET NULL
      await client.query(`
        ALTER TABLE tbl_students DROP CONSTRAINT IF EXISTS tbl_students_registered_by_fkey;
        ALTER TABLE tbl_students ADD CONSTRAINT tbl_students_registered_by_fkey 
          FOREIGN KEY (registered_by) REFERENCES tbl_users(user_id) ON DELETE SET NULL;
      `).catch(e => console.log('[update_schema] students fk note:', e.message));

      // 3. tbl_gate_scans: guard_id ON DELETE SET NULL
      await client.query(`
        ALTER TABLE tbl_gate_scans DROP CONSTRAINT IF EXISTS tbl_gate_scans_guard_id_fkey;
        ALTER TABLE tbl_gate_scans ADD CONSTRAINT tbl_gate_scans_guard_id_fkey 
          FOREIGN KEY (guard_id) REFERENCES tbl_users(user_id) ON DELETE SET NULL;
      `).catch(e => console.log('[update_schema] gate_scans fk note:', e.message));

      // 4. tbl_complaints: assigned_to & resolved_by ON DELETE SET NULL
      await client.query(`
        ALTER TABLE tbl_complaints DROP CONSTRAINT IF EXISTS tbl_complaints_assigned_to_fkey;
        ALTER TABLE tbl_complaints ADD CONSTRAINT tbl_complaints_assigned_to_fkey 
          FOREIGN KEY (assigned_to) REFERENCES tbl_users(user_id) ON DELETE SET NULL;
        ALTER TABLE tbl_complaints DROP CONSTRAINT IF EXISTS tbl_complaints_resolved_by_fkey;
        ALTER TABLE tbl_complaints ADD CONSTRAINT tbl_complaints_resolved_by_fkey 
          FOREIGN KEY (resolved_by) REFERENCES tbl_users(user_id) ON DELETE SET NULL;
      `).catch(e => console.log('[update_schema] complaints fk note:', e.message));

      // 5. tbl_renewals: processed_by ON DELETE SET NULL
      await client.query(`
        ALTER TABLE tbl_renewals DROP CONSTRAINT IF EXISTS tbl_renewals_processed_by_fkey;
        ALTER TABLE tbl_renewals ADD CONSTRAINT tbl_renewals_processed_by_fkey 
          FOREIGN KEY (processed_by) REFERENCES tbl_users(user_id) ON DELETE SET NULL;
      `).catch(e => console.log('[update_schema] renewals fk note:', e.message));

      // 6. tbl_audit_logs: user_id ON DELETE SET NULL
      await client.query(`
        ALTER TABLE tbl_audit_logs DROP CONSTRAINT IF EXISTS tbl_audit_logs_user_id_fkey;
        ALTER TABLE tbl_audit_logs ADD CONSTRAINT tbl_audit_logs_user_id_fkey 
          FOREIGN KEY (user_id) REFERENCES tbl_users(user_id) ON DELETE SET NULL;
      `).catch(e => console.log('[update_schema] audit_logs fk note:', e.message));

      console.log('[update_schema] tbl_users foreign keys updated to ON DELETE SET NULL.');
    } catch (fkErr) {
      console.log('[update_schema] Non-critical error updating tbl_users foreign keys:', fkErr.message);
    }

    // 17. User device binding (ربط حساب المستخدم بالجهاز وتوثيق الأجهزة الجديدة)
    console.log('[update_schema] Ensuring tbl_user_devices exists...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_user_devices (
        device_id    SERIAL       PRIMARY KEY,
        user_id      INT          NOT NULL REFERENCES tbl_users(user_id) ON DELETE CASCADE,
        device_uuid  VARCHAR(100) NOT NULL,
        device_name  VARCHAR(150),
        user_agent   TEXT,
        device_info  JSONB,
        ip_address   VARCHAR(64),
        status       VARCHAR(12)  NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('approved', 'pending', 'rejected', 'revoked')),
        is_first     BOOLEAN      NOT NULL DEFAULT FALSE,
        is_office_device BOOLEAN  NOT NULL DEFAULT FALSE,
        approved_by  INT          REFERENCES tbl_users(user_id) ON DELETE SET NULL,
        approved_at  TIMESTAMPTZ,
        first_seen   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        last_seen    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, device_uuid)
      );
      ALTER TABLE tbl_user_devices ADD COLUMN IF NOT EXISTS is_office_device BOOLEAN NOT NULL DEFAULT FALSE;
      CREATE INDEX IF NOT EXISTS idx_user_devices_status ON tbl_user_devices(status);
      CREATE INDEX IF NOT EXISTS idx_user_devices_office ON tbl_user_devices(is_office_device);
      UPDATE tbl_user_devices SET status = 'approved', approved_at = COALESCE(approved_at, NOW()) WHERE status != 'approved';
    `);
    console.log('[update_schema] tbl_user_devices ensured and all devices auto-approved.');

    // 19. Ensure tbl_notifications exists for in-app staff alerts
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_notifications (
          notification_id SERIAL PRIMARY KEY,
          target_role     VARCHAR(50) NOT NULL,
          target_user_id  INT REFERENCES tbl_users(user_id) ON DELETE CASCADE,
          title           VARCHAR(255) NOT NULL,
          message         TEXT NOT NULL,
          type            VARCHAR(50) NOT NULL,
          data            JSONB DEFAULT '{}'::jsonb,
          is_read         BOOLEAN DEFAULT FALSE,
          created_at      TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_role ON tbl_notifications(target_role);
      CREATE INDEX IF NOT EXISTS idx_notifications_user ON tbl_notifications(target_user_id);
      CREATE INDEX IF NOT EXISTS idx_notifications_created ON tbl_notifications(created_at DESC);
      ALTER TABLE tbl_users ADD COLUMN IF NOT EXISTS telegram_chat_id VARCHAR(50);
    `);
    console.log('[update_schema] tbl_notifications and telegram_chat_id ensured.');

    // 20. Ensure renewal receipt and room type columns
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_renewal_periods (
          period_id SERIAL PRIMARY KEY,
          academic_year VARCHAR(20) NOT NULL,
          semester VARCHAR(50) NOT NULL,
          is_open BOOLEAN DEFAULT TRUE,
          end_date TIMESTAMPTZ,
          closed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW()
      );
      ALTER TABLE tbl_renewal_periods ADD COLUMN IF NOT EXISTS end_date TIMESTAMPTZ;
      ALTER TABLE tbl_renewal_periods ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
      ALTER TABLE tbl_renewal_periods ADD COLUMN IF NOT EXISTS show_in_revenues BOOLEAN DEFAULT TRUE;
      CREATE TABLE IF NOT EXISTS tbl_renewals (
          renewal_id SERIAL PRIMARY KEY,
          student_id INT NOT NULL REFERENCES tbl_students(student_id) ON DELETE CASCADE,
          period_id INT NOT NULL REFERENCES tbl_renewal_periods(period_id) ON DELETE CASCADE,
          amount_due NUMERIC(10,2) NOT NULL DEFAULT 1200.00,
          amount_paid NUMERIC(10,2) DEFAULT 0.00,
          status VARCHAR(20) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Paid', 'Exempt')),
          paid_at TIMESTAMPTZ,
          processed_by INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          CONSTRAINT uq_student_period UNIQUE (student_id, period_id)
      );
      ALTER TABLE tbl_renewals ADD COLUMN IF NOT EXISTS receipt_url TEXT;
      ALTER TABLE tbl_renewals ADD COLUMN IF NOT EXISTS receipt_path TEXT;
      ALTER TABLE tbl_renewals ADD COLUMN IF NOT EXISTS receipt_base64 TEXT;
      ALTER TABLE tbl_renewals ADD COLUMN IF NOT EXISTS archived_to_revenue BOOLEAN DEFAULT FALSE;
      ALTER TABLE tbl_renewals ADD COLUMN IF NOT EXISTS room_type_preference VARCHAR(50);
      ALTER TABLE tbl_renewals ADD COLUMN IF NOT EXISTS receipt_uploaded_at TIMESTAMPTZ;
      ALTER TABLE tbl_renewals ADD COLUMN IF NOT EXISTS submission_channel VARCHAR(50) DEFAULT 'telegram';

      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS renewal_receipt_path TEXT;
      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS renewal_room_type VARCHAR(50);
      ALTER TABLE tbl_students ADD COLUMN IF NOT EXISTS renewal_receipt_uploaded_at TIMESTAMPTZ;

      CREATE TABLE IF NOT EXISTS tbl_revenues (
          revenue_id          SERIAL PRIMARY KEY,
          period_id           INT NOT NULL REFERENCES tbl_renewal_periods(period_id) ON DELETE CASCADE,
          renewal_id          INT UNIQUE REFERENCES tbl_renewals(renewal_id) ON DELETE SET NULL,
          student_id          INT REFERENCES tbl_students(student_id) ON DELETE SET NULL,
          student_name        VARCHAR(200) NOT NULL,
          university_id       VARCHAR(50),
          national_id         VARCHAR(50),
          room_type           VARCHAR(50),
          sender_account_name VARCHAR(255),
          amount_paid         NUMERIC(10,2) NOT NULL DEFAULT 0.00,
          payment_date        TIMESTAMPTZ DEFAULT NOW(),
          reference_number    VARCHAR(100),
          receipt_url         TEXT,
          receipt_base64      TEXT,
          raw_ocr_text        TEXT,
          ocr_status          VARCHAR(30) DEFAULT 'pending',
          approved_by         INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
          approved_at         TIMESTAMPTZ DEFAULT NOW(),
          created_at          TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_revenues_period ON tbl_revenues(period_id);
      CREATE INDEX IF NOT EXISTS idx_revenues_student ON tbl_revenues(student_id);
    `);
    console.log('[update_schema] tbl_renewals receipt and room preference columns ensured.');

    // 18. Zero out maintenance requests and complaints (one-time reset)
    await client.query(`
      CREATE TABLE IF NOT EXISTS tbl_system_migrations (
        migration_key VARCHAR(100) PRIMARY KEY,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    const migCheck = await client.query(
      "SELECT migration_key FROM tbl_system_migrations WHERE migration_key = 'reset_maintenance_requests_2026'"
    );
    if (migCheck.rows.length === 0) {
      console.log('[update_schema] Zeroing out all maintenance requests and complaints...');
      await client.query('TRUNCATE TABLE tbl_maintenance_requests, tbl_complaints RESTART IDENTITY CASCADE;');
      await client.query("UPDATE tbl_facility_assets SET status = 'Functional';");
      await client.query(
        "INSERT INTO tbl_system_migrations (migration_key) VALUES ('reset_maintenance_requests_2026')"
      );
      console.log('[update_schema] All maintenance requests zeroed out successfully.');
    }

    // 21. Allow independent building numbers per dorm section (male vs female)
    try {
      await client.query(`
        ALTER TABLE tbl_buildings DROP CONSTRAINT IF EXISTS tbl_buildings_building_number_key;
        ALTER TABLE tbl_buildings DROP CONSTRAINT IF EXISTS uq_buildings_number_gender;
        ALTER TABLE tbl_buildings ADD CONSTRAINT uq_buildings_number_gender UNIQUE (building_number, gender);
      `);
      console.log('[update_schema] tbl_buildings unique constraint updated to (building_number, gender).');
    } catch (bConstraintErr) {
      console.warn('[update_schema] Warning updating tbl_buildings constraint:', bConstraintErr.message);
    }

    // 22. One-time migration: Seed 4 Female Dormitory Buildings (سكن الطالبات: مبنى 1 إلى 4)
    //     Structure: 5 floors (0..4) × 4 apartments/floor (1..20) × 4 rooms/apartment (numbered 1..4 in every apartment)
    const femaleSeedCheck = await client.query(
      "SELECT migration_key FROM tbl_system_migrations WHERE migration_key = 'seed_female_dorm_4_buildings_v1'"
    );
    if (femaleSeedCheck.rows.length === 0) {
      console.log('[update_schema] Seeding 4 Female Dormitory buildings (1-4, rooms 1-4 per apartment)...');

      const defaultFacilities = [
        { name: 'مطبخ الشقة', assets: ['ثلاجة', 'فرن كهربائي', 'ميكروويف', 'غلاية مياه'] },
        { name: 'دورات المياه والمغاسل', assets: ['سخان مياه', 'إضاءة', 'مروحة شفط'] },
        { name: 'منور الصيانة والتوصيلات الفنية', assets: ['مروحة تهوية', 'مواسير رئيسية'] }
      ];

      const doubleFurniture = [
        'سرير A', 'سرير B',
        'طاولة مكتب A', 'طاولة مكتب B',
        'كرسي مكتب A', 'كرسي مكتب B',
        'دولاب ملابس A', 'دولاب ملابس B',
        'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'
      ];

      for (let bNum = 1; bNum <= 4; bNum++) {
        // Insert or find female building
        let bRes = await client.query(
          `SELECT building_id FROM tbl_buildings WHERE building_number = $1 AND gender = 'female' LIMIT 1`,
          [bNum]
        );
        let buildingId;
        if (bRes.rows.length === 0) {
          const insB = await client.query(
            `INSERT INTO tbl_buildings (building_number, name, address, gender)
             VALUES ($1, $2, $3, 'female')
             RETURNING building_id`,
            [bNum, `مبنى رقم ${bNum} (طالبات)`, 'سكن الطالبات - جامعة نجران']
          );
          buildingId = insB.rows[0].building_id;
        } else {
          buildingId = bRes.rows[0].building_id;
        }

        // 5 floors: 0 (Ground) to 4
        for (let floor = 0; floor <= 4; floor++) {
          // 4 apartments per floor: 1..20
          for (let a = 1; a <= 4; a++) {
            const aptNumber = String(floor * 4 + a);
            let aptRes = await client.query(
              `SELECT apartment_id FROM tbl_apartments WHERE building_id = $1 AND floor_number = $2 AND apartment_number = $3 LIMIT 1`,
              [buildingId, floor, aptNumber]
            );
            let apartmentId;
            if (aptRes.rows.length === 0) {
              const insApt = await client.query(
                `INSERT INTO tbl_apartments (building_id, floor_number, apartment_number)
                 VALUES ($1, $2, $3)
                 RETURNING apartment_id`,
                [buildingId, floor, aptNumber]
              );
              apartmentId = insApt.rows[0].apartment_id;
            } else {
              apartmentId = aptRes.rows[0].apartment_id;
            }

            // Shared facilities for apartment
            for (const df of defaultFacilities) {
              const facRes = await client.query(
                `INSERT INTO tbl_shared_facilities (apartment_id, facility_name, status)
                 VALUES ($1, $2, 'Functional')
                 ON CONFLICT (apartment_id, facility_name) DO NOTHING
                 RETURNING facility_id`,
                [apartmentId, df.name]
              );
              if (facRes.rows.length > 0) {
                const facId = facRes.rows[0].facility_id;
                for (const assetName of df.assets) {
                  await client.query(
                    `INSERT INTO tbl_facility_assets (facility_id, asset_name, status) VALUES ($1, $2, 'Functional')`,
                    [facId, assetName]
                  );
                }
              }
            }

            // 4 rooms per apartment, ALWAYS numbered 1 to 4 inside each apartment
            for (let r = 1; r <= 4; r++) {
              const roomNumber = String(r);
              const existingRoom = await client.query(
                `SELECT room_id FROM tbl_rooms WHERE apartment_id = $1 AND room_number = $2 LIMIT 1`,
                [apartmentId, roomNumber]
              );
              if (existingRoom.rows.length === 0) {
                const keyCode = `KEY-F-B${bNum}-A${aptNumber}-R${r}`;
                const roomRes = await client.query(
                  `INSERT INTO tbl_rooms (apartment_id, room_number, room_type, max_capacity, key_code)
                   VALUES ($1, $2, 'double', 2, $3)
                   RETURNING room_id`,
                  [apartmentId, roomNumber, keyCode]
                );
                const roomId = roomRes.rows[0].room_id;

                for (const itemName of doubleFurniture) {
                  await client.query(
                    `INSERT INTO tbl_room_furniture (room_id, asset_name, status) VALUES ($1, $2, 'Good')`,
                    [roomId, itemName]
                  );
                }
              }
            }
          }
        }
      }

      await client.query(
        "INSERT INTO tbl_system_migrations (migration_key) VALUES ('seed_female_dorm_4_buildings_v1') ON CONFLICT DO NOTHING"
      );
      console.log('[update_schema] 4 Female Dormitory buildings (320 rooms, 1-4 per apartment) seeded successfully!');
    }

    console.log('[update_schema] All migrations and verification tasks successfully completed!');
  } catch (err) {
    console.error('[update_schema] Error updating schema:', err);
    throw err;
  } finally {
    await client.end();
  }
};

if (require.main === module) {
  updateSchema();
}

module.exports = { updateSchema };
