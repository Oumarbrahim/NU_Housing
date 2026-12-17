/**
 * auth.controller.js
 * ─────────────────────────────────────────────────
 * Handles user authentication and session info.
 *
 * Reliability fixes applied:
 *  - Removed plain-text password fallback (bcrypt only)
 *  - Shift insert failure no longer aborts login
 *  - Sensitive data stripped from audit log payload
 * ─────────────────────────────────────────────────
 */

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query } = require('../config/database');
const { logAudit } = require('../utils/auditLogger');
const { AUDIT_ACTION } = require('../config/constants');
const { checkLoginDevice } = require('./devices.controller');

// ── POST /api/auth/login ─────────────────────────
const login = async (req, res, next) => {
  try {
    const { username, password, device_id, device_info } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'يرجى إدخال اسم المستخدم وكلمة المرور',
      });
    }

    const { rows } = await query(
      `SELECT user_id, username, password_hash, full_name, role, is_active, dorm_type
       FROM tbl_users WHERE username = $1`,
      [username]
    );

    // Use the same generic message for not-found and wrong-password
    // to prevent user enumeration attacks
    const INVALID_CREDS_MSG = 'بيانات الدخول غير صحيحة';

    if (rows.length === 0) {
      return res.status(401).json({ success: false, message: INVALID_CREDS_MSG });
    }

    const user = rows[0];

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message: 'الحساب معطل، تواصل مع المدير',
      });
    }

    // ── bcrypt ONLY — no plain-text fallback ─────
    if (!user.password_hash.startsWith('$2')) {
      // Password was stored in plain-text (legacy); force a reset
      console.warn(`[Auth] User "${username}" has a non-bcrypt password hash — login blocked until rehashed.`);
      return res.status(401).json({ success: false, message: INVALID_CREDS_MSG });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: INVALID_CREDS_MSG });
    }

    // ── Device logging (non-blocking) ────────────
    // Device binding is disabled: any member/supervisor can log in freely from any device.
    // Devices are recorded with auto-approval for audit & activity tracking without blocking.
    let loggedDeviceId = null;
    if (device_id && typeof device_id === 'string' && device_id.length >= 10) {
      try {
        const deviceCheck = await checkLoginDevice({
          user,
          deviceUuid: device_id,
          deviceInfo: device_info,
          userAgent: (req.headers['user-agent'] || '').slice(0, 500),
          ip: req.ip,
        });
        loggedDeviceId = deviceCheck?.deviceId || null;
      } catch (devErr) {
        console.warn('[Auth] Non-blocking device logging note:', devErr.message);
      }
    }

    // ── Update last_login ─────────────────────────
    await query(
      `UPDATE tbl_users SET last_login = NOW() WHERE user_id = $1`,
      [user.user_id]
    );

    // ── Record shift start — non-critical ─────────
    // Failure here must NOT abort the login response
    query(
      'INSERT INTO tbl_shifts (user_id, start_time) VALUES ($1, NOW())',
      [user.user_id]
    ).catch((err) =>
      console.error(`[Auth] Shift insert failed for user ${user.user_id}:`, err.message)
    );

    // ── Sign JWT ──────────────────────────────────
    const payload = {
      userId: user.user_id,
      username: user.username,
      role: user.role,
      dorm_type: user.dorm_type,
      did: loggedDeviceId,
    };
    const token = jwt.sign(
      payload,
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '30d' }
    );

    // ── Audit (non-blocking) ──────────────────────
    logAudit({
      userId: user.user_id,
      action: AUDIT_ACTION.USER_LOGIN,
      ipAddress: req.ip,
      details: {
        username: user.username,
        role: user.role,
        fullName: user.full_name,
        device_id: req.body?.device_id || null,
        device_info: req.body?.device_info || null,
        userAgent: req.headers['user-agent'] || null,
      }
    });

    res.json({
      success: true,
      message: 'تم تسجيل الدخول بنجاح',
      data: {
        token,
        user: {
          id: user.user_id,
          username: user.username,
          fullName: user.full_name,
          role: user.role,
          dorm_type: user.dorm_type,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/auth/me ─────────────────────────────
const me = async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT user_id, username, full_name, role, last_login, dorm_type
       FROM tbl_users WHERE user_id = $1`,
      [req.user.userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
    }

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/auth/change-password ──────────────
const changePassword = async (req, res, next) => {
  try {
    const { oldPassword, newPassword } = req.body;

    if (!oldPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'يرجى إدخال كلمة المرور الحالية والجديدة',
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'يجب أن تكون كلمة المرور الجديدة 8 أحرف على الأقل',
      });
    }

    const { rows } = await query(
      `SELECT password_hash FROM tbl_users WHERE user_id = $1`,
      [req.user.userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
    }

    const isMatch = await bcrypt.compare(oldPassword, rows[0].password_hash);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'كلمة المرور الحالية غير صحيحة',
      });
    }

    const hash = await bcrypt.hash(newPassword, 12); // rounds=12 for stronger hashing
    await query(
      `UPDATE tbl_users SET password_hash = $1 WHERE user_id = $2`,
      [hash, req.user.userId]
    );

    logAudit({
      userId: req.user.userId,
      action: AUDIT_ACTION.PASSWORD_CHANGED,
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'تم تغيير كلمة المرور بنجاح' });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/auth/supervisor-activity (Manager & Supervisors)
const getSupervisorActivity = async (req, res, next) => {
  try {
    const { limit = 200, page = 1 } = req.query;
    const requestedLimit = parseInt(limit, 10);
    const safeLimit = isNaN(requestedLimit) || requestedLimit <= 0 ? 200 : Math.min(requestedLimit, 10000);
    const currentPage = Math.max(parseInt(page, 10) || 1, 1);
    const offset = (currentPage - 1) * safeLimit;

    const countPromise = query(`SELECT COUNT(*)::int AS total FROM tbl_audit_logs`);
    const todayPromise = query(`SELECT COUNT(*)::int AS today_count FROM tbl_audit_logs WHERE created_at >= CURRENT_DATE`);

    let rows;
    try {
      const richRes = await query(
        `SELECT 
           a.log_id,
           a.user_id,
           COALESCE(u.full_name, 'مستخدم محذوف') AS full_name,
           u.username,
           u.role AS user_role,
           a.action,
           a.target_table,
           a.target_id,
           a.old_value,
           a.new_value,
           a.details,
           a.ip_address,
           a.created_at,
           COALESCE(
             s.full_name,
             s_v.full_name,
             s_c.full_name,
             s_ren.full_name,
             CASE WHEN a.target_table IN ('tbl_students', 'tbl_violations', 'tbl_complaints', 'tbl_renewals') AND jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'full_name' END,
             CASE WHEN a.target_table IN ('tbl_students', 'tbl_violations', 'tbl_complaints', 'tbl_renewals') AND jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'full_name' END,
             CASE WHEN jsonb_typeof(a.details::jsonb) = 'object' THEN a.details->>'student_name' END,
             CASE WHEN a.target_table IN ('tbl_students', 'tbl_violations', 'tbl_complaints', 'tbl_renewals') AND jsonb_typeof(a.details::jsonb) = 'object' THEN a.details->>'full_name' END
           ) AS target_student_name,
           COALESCE(
             s.university_id,
             s_v.university_id,
             s_c.university_id,
             s_ren.university_id,
             CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'university_id' END,
             CASE WHEN jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'university_id' END
           ) AS target_university_id,
           COALESCE(
             NULLIF(r.room_number::text, '0'),
             NULLIF(s.room_number, '0'),
             NULLIF(s_v.room_number, '0'),
             NULLIF(s_c.room_number, '0'),
             NULLIF(s_ren.room_number, '0'),
             NULLIF(v.room_number::text, '0'),
             NULLIF(CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'room_number' END, '0'),
             NULLIF(CASE WHEN jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'room_number' END, '0'),
             NULLIF(CASE WHEN jsonb_typeof(a.details::jsonb) = 'object' THEN a.details->>'new_room_number' END, '0')
           ) AS target_room_number,
           COALESCE(
             b.name,
             b_v.name,
             b_c.name,
             b_ren.name,
             CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'building_name' END,
             CASE WHEN jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'building_name' END
           ) AS target_building_name,
           COALESCE(
             ap.apartment_number,
             s.apartment_number,
             s_v.apartment_number,
             s_c.apartment_number,
             s_ren.apartment_number,
             v.apartment_number,
             CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'apartment_number' END,
             CASE WHEN jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'apartment_number' END
           ) AS target_apartment_number,
           COALESCE(
             tu.full_name,
             sm.full_name,
             sm_att.full_name,
             CASE WHEN a.target_table IN ('tbl_users', 'tbl_staff_members', 'tbl_daily_attendance') AND jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'full_name' END,
             CASE WHEN a.target_table IN ('tbl_users', 'tbl_staff_members', 'tbl_daily_attendance') AND jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'full_name' END,
             CASE WHEN (a.target_table IN ('tbl_users', 'tbl_staff_members', 'tbl_daily_attendance') OR a.action LIKE 'USER_%' OR a.action LIKE 'STAFF_%') AND jsonb_typeof(a.details::jsonb) = 'object' THEN a.details->>'full_name' END
           ) AS target_user_name,
           COALESCE(
             tm.team_name,
             tm_sm.team_name,
             tm_att.team_name,
             CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'team_name' END,
             CASE WHEN jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'team_name' END
           ) AS target_team_name,
           COALESCE(
             sh.shift_name,
             CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'shift_name' END,
             CASE WHEN jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'shift_name' END
           ) AS target_shift_name,
           COALESCE(
             v.transaction_number,
             mr.transaction_number,
             CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'transaction_number' END,
             CASE WHEN jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'transaction_number' END,
             CASE WHEN jsonb_typeof(a.details::jsonb) = 'object' THEN a.details->>'transaction_number' END
           ) AS target_transaction_number,
           COALESCE(
             v.violation_details,
             c.description,
             mr.issue_description,
             CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'violation_details' END,
             CASE WHEN jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'violation_details' END,
             CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'description' END,
             CASE WHEN jsonb_typeof(a.details::jsonb) = 'object' THEN a.details->>'issue_description' END
           ) AS target_description,
           COALESCE(
             v.status,
             c.status,
             mr.status,
             ren.status,
             att.status,
             CASE WHEN jsonb_typeof(a.new_value::jsonb) = 'object' THEN a.new_value->>'status' END,
             CASE WHEN jsonb_typeof(a.old_value::jsonb) = 'object' THEN a.old_value->>'status' END
           ) AS target_status,
           c.category AS target_complaint_category,
           c.priority AS target_complaint_priority,
           ren.amount_due AS target_amount_due,
           ren.amount_paid AS target_amount_paid,
           att.attendance_date AS target_attendance_date,
           att.check_in_time AS target_check_in_time,
           att.check_out_time AS target_check_out_time
         FROM tbl_audit_logs a
         LEFT JOIN tbl_users u ON a.user_id = u.user_id
         LEFT JOIN tbl_students s ON (
           a.target_table = 'tbl_students' 
           AND a.target_id IS NOT NULL 
           AND a.target_id::text ~ '^[0-9]+$' 
           AND (a.target_id::text)::int = s.student_id
         )
         LEFT JOIN tbl_violations v ON (
           a.target_table = 'tbl_violations'
           AND a.target_id IS NOT NULL
           AND a.target_id::text ~ '^[0-9]+$'
           AND (a.target_id::text)::int = v.violation_id
         )
         LEFT JOIN tbl_students s_v ON (
           v.student_id = s_v.student_id
           OR (
             a.target_table = 'tbl_violations'
             AND jsonb_typeof(a.new_value::jsonb) = 'object'
             AND (a.new_value->>'student_id') ~ '^[0-9]+$'
             AND (a.new_value->>'student_id')::int = s_v.student_id
           )
           OR (
             a.target_table = 'tbl_violations'
             AND jsonb_typeof(a.old_value::jsonb) = 'object'
             AND (a.old_value->>'student_id') ~ '^[0-9]+$'
             AND (a.old_value->>'student_id')::int = s_v.student_id
           )
         )
         LEFT JOIN tbl_buildings b_v ON s_v.building_id = b_v.building_id
         LEFT JOIN tbl_complaints c ON (
           a.target_table = 'tbl_complaints'
           AND a.target_id IS NOT NULL
           AND a.target_id::text ~ '^[0-9]+$'
           AND (a.target_id::text)::int = c.complaint_id
         )
         LEFT JOIN tbl_students s_c ON (
           c.student_id = s_c.student_id
           OR (
             a.target_table = 'tbl_complaints'
             AND jsonb_typeof(a.new_value::jsonb) = 'object'
             AND (a.new_value->>'student_id') ~ '^[0-9]+$'
             AND (a.new_value->>'student_id')::int = s_c.student_id
           )
         )
         LEFT JOIN tbl_buildings b_c ON s_c.building_id = b_c.building_id
         LEFT JOIN tbl_maintenance_requests mr ON (
           a.target_table = 'tbl_maintenance_requests'
           AND a.target_id IS NOT NULL
           AND a.target_id::text ~ '^[0-9]+$'
           AND (a.target_id::text)::int = mr.maintenance_id
         )
         LEFT JOIN tbl_renewals ren ON (
           a.target_table = 'tbl_renewals'
           AND a.target_id IS NOT NULL
           AND a.target_id::text ~ '^[0-9]+$'
           AND (a.target_id::text)::int = ren.renewal_id
         )
         LEFT JOIN tbl_students s_ren ON (
           ren.student_id = s_ren.student_id
           OR (
             a.target_table = 'tbl_renewals'
             AND jsonb_typeof(a.details::jsonb) = 'object'
             AND a.details->>'student_id' IS NOT NULL
             AND (a.details->>'student_id') ~ '^[0-9]+$'
             AND (a.details->>'student_id')::int = s_ren.student_id
           )
         )
         LEFT JOIN tbl_buildings b_ren ON s_ren.building_id = b_ren.building_id
         LEFT JOIN tbl_daily_attendance att ON (
           a.target_table = 'tbl_daily_attendance'
           AND a.target_id IS NOT NULL
           AND a.target_id::text ~ '^[0-9]+$'
           AND (a.target_id::text)::int = att.attendance_id
         )
         LEFT JOIN tbl_staff_members sm_att ON att.staff_id = sm_att.staff_id
         LEFT JOIN tbl_teams tm_att ON sm_att.team_id = tm_att.team_id
         LEFT JOIN tbl_staff_members sm ON (
           a.target_table = 'tbl_staff_members'
           AND a.target_id IS NOT NULL
           AND a.target_id::text ~ '^[0-9]+$'
           AND (a.target_id::text)::int = sm.staff_id
         )
         LEFT JOIN tbl_teams tm_sm ON sm.team_id = tm_sm.team_id
         LEFT JOIN tbl_teams tm ON (
           (
             a.target_table = 'tbl_teams'
             AND a.target_id IS NOT NULL
             AND a.target_id::text ~ '^[0-9]+$'
             AND (a.target_id::text)::int = tm.team_id
           )
           OR (
             jsonb_typeof(a.details::jsonb) = 'object'
             AND a.details->>'teamId' IS NOT NULL
             AND (a.details->>'teamId') ~ '^[0-9]+$'
             AND (a.details->>'teamId')::int = tm.team_id
           )
         )
         LEFT JOIN tbl_roster_shifts sh ON (
           a.target_table = 'tbl_roster_shifts'
           AND a.target_id IS NOT NULL
           AND a.target_id::text ~ '^[0-9]+$'
           AND (a.target_id::text)::int = sh.shift_id
         )
         LEFT JOIN tbl_rooms r ON (
           (a.target_table = 'tbl_students' AND s.room_id = r.room_id)
           OR
           (a.target_table = 'tbl_rooms' AND a.target_id IS NOT NULL AND a.target_id::text ~ '^[0-9]+$' AND (a.target_id::text)::int = r.room_id)
           OR
           (c.room_id IS NOT NULL AND c.room_id = r.room_id)
           OR
           (jsonb_typeof(a.new_value::jsonb) = 'object' AND a.new_value->>'room_id' IS NOT NULL AND (a.new_value->>'room_id')::text ~ '^[0-9]+$' AND (a.new_value->>'room_id')::int = r.room_id)
           OR
           (jsonb_typeof(a.old_value::jsonb) = 'object' AND a.old_value->>'room_id' IS NOT NULL AND (a.old_value->>'room_id')::text ~ '^[0-9]+$' AND (a.old_value->>'room_id')::int = r.room_id)
         )
         LEFT JOIN tbl_apartments ap ON ap.apartment_id = r.apartment_id
         LEFT JOIN tbl_buildings b ON (
           ap.building_id = b.building_id OR s.building_id = b.building_id
         )
         LEFT JOIN tbl_users tu ON (
           (
             (a.target_table = 'tbl_users' OR a.action LIKE 'USER_%')
             AND a.target_id IS NOT NULL 
             AND a.target_id::text ~ '^[0-9]+$' 
             AND (a.target_id::text)::int = tu.user_id
           )
         )
         ORDER BY a.created_at DESC
         LIMIT $1 OFFSET $2`,
        [safeLimit, offset]
      );
      rows = richRes.rows;
    } catch (richErr) {
      console.warn('[getSupervisorActivity] rich query failed, using basic fallback:', richErr.message);
      const basicRes = await query(
        `SELECT 
           a.log_id, a.user_id,
           COALESCE(u.full_name, 'مستخدم محذوف') AS full_name,
           u.username, u.role AS user_role,
           a.action, a.target_table, a.target_id,
           a.old_value, a.new_value, a.details,
           a.ip_address, a.created_at
         FROM tbl_audit_logs a
         LEFT JOIN tbl_users u ON a.user_id = u.user_id
         ORDER BY a.created_at DESC
         LIMIT $1 OFFSET $2`,
        [safeLimit, offset]
      );
      rows = basicRes.rows;
    }

    const [countRes, todayCountRes] = await Promise.all([countPromise, todayPromise]);

    const total = countRes.rows[0]?.total || 0;
    const todayCount = todayCountRes.rows[0]?.today_count || 0;

    res.json({
      success: true,
      data: rows,
      total,
      todayCount,
      pagination: {
        total,
        page: currentPage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit)
      }
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { login, me, changePassword, getSupervisorActivity };
