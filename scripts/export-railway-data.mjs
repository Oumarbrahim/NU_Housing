/**
 * export-railway-data.mjs
 * -------------------------------------------------------------------------
 * Connects READ-ONLY to your Railway PostgreSQL database, saves a complete
 * JSON backup of every table, and generates UTF-8 BOM CSV files formatted
 * directly for Najran University SharePoint Lists.
 *
 * Usage (PowerShell):
 *   $env:DATABASE_URL="postgresql://postgres:PASSWORD@HOST:PORT/railway"
 *   npx -y -p pg node scripts/export-railway-data.mjs
 * -------------------------------------------------------------------------
 */

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { Client } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;
const EMAIL_DOMAIN = process.env.NU_EMAIL_DOMAIN || 'nu.edu.sa';

if (!DATABASE_URL) {
  console.error('❌ يرجى تعيين متغير البيئة DATABASE_URL برابط قاعدة بيانات Railway أولاً.');
  console.error('مثال في PowerShell:');
  console.error('$env:DATABASE_URL="postgresql://postgres:xxxx@xxxx.railway.app:5432/railway"');
  console.error('npx -y -p pg node scripts/export-railway-data.mjs');
  process.exit(1);
}

const outDir = path.resolve(process.cwd(), 'export_data');
fs.mkdirSync(outDir, { recursive: true });

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value).replace(/\r?\n/g, ' ');
  if (str.includes(',') || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function writeCsv(fileName, headers, rows) {
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(','));
  }
  // UTF-8 BOM so Arabic text opens cleanly in Excel & PowerShell
  fs.writeFileSync(path.join(outDir, fileName), '\uFEFF' + lines.join('\r\n'), 'utf8');
  console.log(`✅ تم إنشاء ${fileName} (${rows.length} سجل)`);
}

function mapComplaintStatus(status) {
  const s = (status || '').toLowerCase();
  if (s === 'in progress' || s === 'in_progress') return 'قيد المعالجة';
  if (s === 'resolved' || s === 'closed') return 'مكتمل';
  return 'جديد';
}

async function main() {
  const client = new Client({
    connectionString: DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });

  await client.connect();
  console.log('🔗 تم الاتصال بنجاح بقاعدة بيانات Railway PostgreSQL...');

  // 1. Complete JSON backup of all public tables
  const tablesRes = await client.query(`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
  `);
  const fullBackup = {};
  for (const { tablename } of tablesRes.rows) {
    try {
      const r = await client.query(`SELECT * FROM "${tablename}"`);
      fullBackup[tablename] = r.rows;
    } catch (err) {
      console.warn(`⚠️ تعذر قراءة الجدول ${tablename}: ${err.message}`);
    }
  }
  fs.writeFileSync(
    path.join(outDir, 'full_railway_backup.json'),
    JSON.stringify(fullBackup, null, 2),
    'utf8'
  );
  console.log(`💾 تم حفظ نسخة احتياطية كاملة في export_data/full_railway_backup.json (${Object.keys(fullBackup).length} جدول)`);

  // 2. Export Students.csv
  try {
    const res = await client.query(`
      SELECT
        s.full_name,
        COALESCE(NULLIF(TRIM(s.university_id), ''), NULLIF(TRIM(s.national_id), ''), s.student_id::text) AS student_code,
        COALESCE(b.name, 'غير محدد') AS building_name,
        COALESCE(NULLIF(TRIM(s.room_number), ''), r.room_number::text, '—') AS room_num,
        s.is_active
      FROM tbl_students s
      LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
      LEFT JOIN tbl_rooms r ON r.room_id = s.room_id
      ORDER BY s.student_id ASC;
    `);

    const studentsRows = res.rows.map((r) => ({
      Title: r.full_name || 'بدون اسم',
      StudentID: r.student_code,
      StudentEmail: `${r.student_code}@${EMAIL_DOMAIN}`,
      Building: r.building_name,
      RoomNumber: r.room_num,
      Status: r.is_active ? 'داخل السكن' : 'خارج السكن'
    }));

    writeCsv(
      'Students.csv',
      ['Title', 'StudentID', 'StudentEmail', 'Building', 'RoomNumber', 'Status'],
      studentsRows
    );
  } catch (err) {
    console.warn('⚠️ تعذر تصدير Students.csv:', err.message);
  }

  // 3. Export ExitLogs.csv
  try {
    const res = await client.query(`
      SELECT
        g.scan_id,
        COALESCE(NULLIF(TRIM(s.university_id), ''), s.student_id::text, '') AS student_code,
        COALESCE(s.full_name, 'غير معروف') AS student_name,
        g.result,
        g.scanned_at,
        COALESCE(u.username, 'guard') AS guard_user
      FROM tbl_gate_scans g
      LEFT JOIN tbl_students s ON s.student_id = g.student_id
      LEFT JOIN tbl_users u ON u.user_id = g.guard_id
      ORDER BY g.scanned_at DESC
      LIMIT 2000;
    `);

    const exitRows = res.rows.map((r) => ({
      Title: `حركة بوابة - ${r.student_name}`,
      StudentID: r.student_code,
      StudentName: r.student_name,
      ActionType: r.result === 'GRANTED' ? 'عودة' : 'خروج',
      ActionTime: r.scanned_at ? new Date(r.scanned_at).toISOString() : new Date().toISOString(),
      GuardEmail: r.guard_user.includes('@') ? r.guard_user : `${r.guard_user}@${EMAIL_DOMAIN}`
    }));

    writeCsv(
      'ExitLogs.csv',
      ['Title', 'StudentID', 'StudentName', 'ActionType', 'ActionTime', 'GuardEmail'],
      exitRows
    );
  } catch (err) {
    console.warn('⚠️ تعذر تصدير ExitLogs.csv:', err.message);
  }

  // 4. Export MaintenanceRequests.csv (from tbl_complaints)
  try {
    const res = await client.query(`
      SELECT
        c.complaint_id,
        c.category,
        c.description,
        c.status,
        c.created_at,
        COALESCE(s.full_name, 'طالب') AS student_name,
        COALESCE(NULLIF(TRIM(s.university_id), ''), s.student_id::text, 'student') AS student_code,
        COALESCE(b.name, '') AS building_name,
        COALESCE(NULLIF(TRIM(s.room_number), ''), r.room_number::text, '') AS room_num
      FROM tbl_complaints c
      LEFT JOIN tbl_students s ON s.student_id = c.student_id
      LEFT JOIN tbl_rooms r ON r.room_id = COALESCE(c.room_id, s.room_id)
      LEFT JOIN tbl_buildings b ON b.building_id = COALESCE(r.building_id, s.building_id)
      ORDER BY c.created_at DESC;
    `);

    const maintRows = res.rows.map((r) => ({
      Title: r.category ? `صيانة: ${r.category}` : `بلاغ صيانة #${r.complaint_id}`,
      StudentEmail: `${r.student_code}@${EMAIL_DOMAIN}`,
      StudentName: r.student_name,
      BuildingAndRoom: [r.building_name, r.room_num ? `غرفة ${r.room_num}` : ''].filter(Boolean).join(' - ') || 'غير محدد',
      Description: r.description || '',
      Status: mapComplaintStatus(r.status),
      CreatedDate: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
    }));

    writeCsv(
      'MaintenanceRequests.csv',
      ['Title', 'StudentEmail', 'StudentName', 'BuildingAndRoom', 'Description', 'Status', 'CreatedDate'],
      maintRows
    );
  } catch (err) {
    console.warn('⚠️ تعذر تصدير MaintenanceRequests.csv:', err.message);
  }

  // 5. Export Shifts.csv (from tbl_roster_shifts if present)
  try {
    const res = await client.query(`
      SELECT shift_name, start_time, end_time FROM tbl_roster_shifts ORDER BY shift_id ASC;
    `);
    const shiftRows = res.rows.map((r) => ({
      Title: r.shift_name,
      SupervisorEmail: `supervisor@${EMAIL_DOMAIN}`,
      ShiftDay: 'يومي',
      StartTime: String(r.start_time || '16:00').slice(0, 5),
      EndTime: String(r.end_time || '23:00').slice(0, 5)
    }));
    writeCsv(
      'Shifts.csv',
      ['Title', 'SupervisorEmail', 'ShiftDay', 'StartTime', 'EndTime'],
      shiftRows
    );
  } catch {
    // Table may not exist on older schemas; create empty template
    writeCsv('Shifts.csv', ['Title', 'SupervisorEmail', 'ShiftDay', 'StartTime', 'EndTime'], []);
  }

  await client.end();
  console.log('\n🎉 اكتمل التصدير بنجاح! جميع الملفات محفوظة في مجلد: export_data\\');
}

main().catch((err) => {
  console.error('❌ خطأ أثناء التصدير:', err.message);
  process.exit(1);
});
