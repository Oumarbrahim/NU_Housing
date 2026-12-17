const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../config/database');
const { logAudit } = require('../utils/auditLogger');

// GET /api/users
const getAll = async (req, res, next) => {
  try {
    const { gender } = req.query;
    let sql = `
       SELECT u.user_id, u.username, u.full_name, u.role, u.is_active, u.work_hours, u.last_login, u.created_at, u.dorm_type,
              sm.staff_id, sm.team_id, t.team_name, sm.team_role, sm.phone
       FROM tbl_users u
       LEFT JOIN tbl_staff_members sm 
         ON translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')
       LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
       WHERE u.role IN ('Dorm_Manager', 'General_Supervisor', 'Gate_Guard', 'Team_Leader', 'Team_Member', 'Maintenance_Officer', 'Cleanliness_Officer', 'Internal_System_Officer', 'Technical_Support', 'Data_Entry')
    `;
    const params = [];
    if (gender === 'male' || gender === 'female') {
      sql += ` AND (u.dorm_type = $1 OR u.dorm_type = 'both' OR u.dorm_type IS NULL OR u.role = 'Dorm_Manager')`;
      params.push(gender);
    }
    
    sql += ` ORDER BY CASE WHEN u.role = 'Dorm_Manager' THEN 1 WHEN u.role = 'General_Supervisor' THEN 2 ELSE 3 END, u.username`;
    const { rows } = await query(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

// POST /api/users
const create = async (req, res, next) => {
  try {
    const { username, password, fullName, role, workHours, dormType } = req.body;

    if (!username || !password || !fullName || !role) {
      return res.status(400).json({ success: false, message: 'يرجى ملء جميع الحقول المطلوبة' });
    }

    const VALID_ROLES = [
      'Dorm_Manager', 'General_Supervisor', 'Gate_Guard',
      'Team_Leader', 'Team_Member', 'Maintenance_Officer', 'Cleanliness_Officer', 'Internal_System_Officer', 'Technical_Support', 'Data_Entry'
    ];

    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: 'دور المستخدم غير صالح' });
    }

    if (req.user && !['Dorm_Manager', 'Technical_Support'].includes(req.user.role) && role === 'Dorm_Manager') {
      return res.status(403).json({ success: false, message: 'لا يمكن إضافة حساب مدير سكن إلا من قِبل مدير السكن أو الدعم الفني.' });
    }

    const VALID_DORMS = ['male', 'female', 'both'];
    const finalDormType = dormType && VALID_DORMS.includes(dormType) ? dormType : 'both';

    // Check if username exists
    const checkUser = await query('SELECT user_id FROM tbl_users WHERE username = $1', [username]);
    if (checkUser.rows.length > 0) {
      return res.status(400).json({ success: false, message: 'اسم المستخدم مسجل مسبقاً' });
    }

    const hash = await bcrypt.hash(password, 10);

    const { rows } = await query(
      `INSERT INTO tbl_users (username, password_hash, full_name, role, work_hours, dorm_type)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING user_id, username, full_name, role, is_active, work_hours, created_at, dorm_type`,
      [username, hash, fullName, role, workHours || null, finalDormType]
    );

    await logAudit({
      userId: req.user.userId,
      action: 'USER_CREATED',
      targetId: rows[0].user_id.toString(),
      details: { username, role, workHours, dorm_type: finalDormType }
    });

    res.status(201).json({ success: true, message: 'تم إضافة المستخدم بنجاح', data: rows[0] });
  } catch (err) {
    next(err);
  }
};

// PUT /api/users/:id
const update = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { username, password, fullName, role, isActive, workHours, dormType } = req.body;

    // Check if user exists
    const { rows: existing } = await query('SELECT * FROM tbl_users WHERE user_id = $1', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
    }

    if (req.user && !['Dorm_Manager', 'Technical_Support'].includes(req.user.role) && existing[0].role === 'Dorm_Manager') {
      return res.status(403).json({ success: false, message: 'لا تملك صلاحية تعديل بيانات حساب مدير السكن.' });
    }

    // Check if username is taken by another user
    if (username && username !== existing[0].username) {
      const checkUsername = await query('SELECT user_id FROM tbl_users WHERE username = $1 AND user_id != $2', [username, id]);
      if (checkUsername.rows.length > 0) {
        return res.status(400).json({ success: false, message: 'اسم المستخدم مسجل مسبقاً لمستخدم آخر' });
      }
    }

    let hash = existing[0].password_hash;
    if (password && password.trim() !== '') {
      hash = await bcrypt.hash(password, 10);
    }

    const updatedUsername = username || existing[0].username;
    const updatedFullName = fullName || existing[0].full_name;
    const updatedRole = role || existing[0].role;
    const updatedIsActive = isActive !== undefined ? isActive : existing[0].is_active;
    const updatedWorkHours = workHours !== undefined ? workHours : existing[0].work_hours;

    const VALID_DORMS = ['male', 'female', 'both'];
    const updatedDormType = dormType !== undefined && VALID_DORMS.includes(dormType) ? dormType : existing[0].dorm_type;

    const VALID_ROLES = [
      'Dorm_Manager', 'General_Supervisor', 'Gate_Guard',
      'Team_Leader', 'Team_Member', 'Maintenance_Officer', 'Cleanliness_Officer', 'Internal_System_Officer', 'Technical_Support', 'Data_Entry'
    ];

    if (!VALID_ROLES.includes(updatedRole)) {
      return res.status(400).json({ success: false, message: 'دور المستخدم غير صالح' });
    }

    const { rows } = await query(
      `UPDATE tbl_users
       SET username = $1,
           password_hash = $2,
           full_name = $3,
           role = $4,
           is_active = $5,
           work_hours = $6,
           dorm_type = $7
       WHERE user_id = $8
       RETURNING user_id, username, full_name, role, is_active, work_hours, created_at, dorm_type`,
      [updatedUsername, hash, updatedFullName, updatedRole, updatedIsActive, updatedWorkHours, updatedDormType, id]
    );

    await logAudit({
      userId: req.user.userId,
      action: 'USER_UPDATED',
      targetId: id,
      details: { username: updatedUsername, role: updatedRole, isActive: updatedIsActive, workHours: updatedWorkHours, dorm_type: updatedDormType }
    });

    res.json({ success: true, message: 'تم تحديث بيانات المستخدم بنجاح', data: rows[0] });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/users/:id
const remove = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userIdNum = parseInt(id, 10);

    // 1. Check if user is attempting to delete their own account
    if (req.user && req.user.userId === userIdNum) {
      return res.status(400).json({
        success: false,
        message: 'لا يمكنك حذف حسابك الشخصي الذي تستخدمه حالياً لتسجيل الدخول.'
      });
    }

    // 2. Check if user exists
    const { rows } = await query('SELECT user_id, username, role, full_name FROM tbl_users WHERE user_id = $1', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
    }

    const userToDelete = rows[0];

    // 3. Prevent deleting default system admin
    if (userToDelete.username === 'manager') {
      return res.status(400).json({
        success: false,
        message: 'لا يمكن حذف الحساب الإداري الرئيسي للمنظومة (manager).'
      });
    }

    // 4. Prevent non-managers and non-tech-support from deleting Dorm_Manager accounts
    if (req.user && !['Dorm_Manager', 'Technical_Support'].includes(req.user.role) && userToDelete.role === 'Dorm_Manager') {
      return res.status(403).json({
        success: false,
        message: 'لا تملك صلاحية حذف حساب مدير السكن.'
      });
    }

    try {
      await withTransaction(async (client) => {
        // Disassociate related records gracefully across all referencing tables
        await client.query('UPDATE tbl_students SET registered_by = NULL WHERE registered_by = $1', [id]);
        await client.query('UPDATE tbl_complaints SET assigned_to = NULL WHERE assigned_to = $1', [id]);
        await client.query('UPDATE tbl_complaints SET resolved_by = NULL WHERE resolved_by = $1', [id]);
        await client.query('UPDATE tbl_gate_scans SET guard_id = NULL WHERE guard_id = $1', [id]);
        await client.query('UPDATE tbl_renewals SET processed_by = NULL WHERE processed_by = $1', [id]);
        await client.query('UPDATE tbl_maintenance_requests SET reported_by = NULL WHERE reported_by = $1', [id]);
        await client.query('UPDATE tbl_room_keys SET last_updated_by = NULL WHERE last_updated_by = $1', [id]);
        await client.query('UPDATE tbl_key_transactions_log SET performed_by = NULL WHERE performed_by = $1', [id]);
        await client.query('UPDATE tbl_daily_attendance SET verified_by_supervisor_id = NULL WHERE verified_by_supervisor_id = $1', [id]);
        await client.query('UPDATE tbl_audit_logs SET user_id = NULL WHERE user_id = $1', [id]);
        await client.query('DELETE FROM tbl_shifts WHERE user_id = $1', [id]);

        // Nullify reported_by in violations if column is nullable
        try {
          await client.query('UPDATE tbl_violations SET reported_by = NULL WHERE reported_by = $1', [id]);
        } catch (vErr) {
          // If NOT NULL constraint exists in DB, let it proceed to DELETE or catch below
        }

        // Hard delete the user
        await client.query('DELETE FROM tbl_users WHERE user_id = $1', [id]);
      });

      await logAudit({
        userId: req.user.userId,
        action: 'USER_DELETED',
        targetId: id,
        details: { username: userToDelete.username, role: userToDelete.role, full_name: userToDelete.full_name }
      });

      return res.json({
        success: true,
        message: `تم حذف حساب المستخدم "${userToDelete.full_name}" بنجاح.`
      });

    } catch (deleteErr) {
      // If hard delete fails due to foreign key constraints (23503),
      // gracefully deactivate the account (soft delete) instead of breaking the app.
      if (deleteErr.code === '23503') {
        await query('UPDATE tbl_users SET is_active = FALSE WHERE user_id = $1', [id]);

        await logAudit({
          userId: req.user.userId,
          action: 'USER_DEACTIVATED',
          targetId: id,
          details: {
            reason: 'Cannot hard delete due to existing operational logs; account deactivated.',
            username: userToDelete.username,
            full_name: userToDelete.full_name
          }
        });

        return res.json({
          success: true,
          deactivated: true,
          message: `نظراً لوجود سجلات ومخالفات رسمية مرتبطة بهذا المستخدم، تم تعطيل حسابه بنجاح بدلاً من حذفه نهائياً للحفاظ على سلامة السجلات التاريخية.`
        });
      }

      throw deleteErr;
    }

  } catch (err) {
    next(err);
  }
};

module.exports = {
  getAll,
  create,
  update,
  remove
};
