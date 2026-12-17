const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const { query, withTransaction } = require('../config/database');
const { logAudit } = require('../utils/auditLogger');
const {
  isCurrentTimeInShift,
  getTeamShift,
  getStaffMemberShift,
  hasOfficeDevicesConfigured,
  isOfficeDevice
} = require('../utils/shiftValidator');
const {
  notifyAttendanceEvent,
  notifyBulkTeamAttendance
} = require('../services/notification.service');

// Helper to format Date into YYYY-MM-DD
const formatDateStr = (dateObj) => {
  const d = dateObj ? new Date(dateObj) : new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Helper to parse time string "HH:MM:SS" into total seconds from midnight
 */
const timeToSeconds = (timeStr) => {
  if (!timeStr) return 0;
  const parts = timeStr.split(':');
  const hours = parseInt(parts[0], 10) || 0;
  const minutes = parseInt(parts[1], 10) || 0;
  const seconds = parseInt(parts[2], 10) || 0;
  return hours * 3600 + minutes * 60 + seconds;
};

/**
 * Dynamic Daily Attendance Initialization Automation
 * Seeds "Absent" records for all active staff members for a specific date.
 */
const initDailyAttendance = async (client, dateStr) => {
  const date = dateStr || formatDateStr(new Date());

  // 0. Clean up any Dorm Manager rows from staff attendance (manager is executive, not staff)
  try {
    await client.query(`
      DELETE FROM tbl_daily_attendance WHERE staff_id IN (SELECT staff_id FROM tbl_staff_members WHERE team_role = 'مدير السكن');
      DELETE FROM tbl_staff_members WHERE team_role = 'مدير السكن';
    `);
  } catch (cleanErr) {
    // Ignore cleanup errors
  }

  // 1. Fetch all active staff members
  const staffSql = `SELECT staff_id FROM tbl_staff_members WHERE is_active = TRUE`;
  const { rows: staffMembers } = await client.query(staffSql);

  if (staffMembers.length === 0) return 0;

  // 2. Batch seed Absent records for the date using ON CONFLICT DO NOTHING
  let insertedCount = 0;
  for (const staff of staffMembers) {
    const insertSql = `
      INSERT INTO tbl_daily_attendance (staff_id, attendance_date, status)
      VALUES ($1, $2, 'Absent')
      ON CONFLICT (staff_id, attendance_date) DO NOTHING
    `;
    const res = await client.query(insertSql, [staff.staff_id, date]);
    if (res.rowCount > 0) {
      insertedCount++;
    }
  }
  return insertedCount;
};

// ============================================================
// ATTENDANCE CORE ACTIONS & PERMISSION VERIFICATION
// ============================================================

/**
 * Helper: verify if the operator has authority to record attendance for a target staff member.
 * Rules:
 * 1. Dorm_Manager / SuperAdmin -> full access to all staff.
 * 2. General_Supervisor / Supervisor -> full access to all staff.
 * 3. Team_Leader / Supervisor_Team_Leader (or staff member whose team_role is 'قائد فريق'):
 *    -> authorized for staff members belonging to the same team.
 * 4. Self check-in/check-out -> authorized for the logged-in staff member.
 */
const verifyAttendancePermission = async (operatorId, targetStaffId, operatorDeviceId) => {
  const { rows: opUserRows } = await query(
    "SELECT user_id, role, full_name, username FROM tbl_users WHERE user_id = $1",
    [operatorId]
  );
  if (opUserRows.length === 0) {
    throw { status: 403, message: 'المستخدم غير موجود بالمنظومة' };
  }
  const operatorRole = opUserRows[0].role;

  // Office device restriction disabled: attendance can be recorded from any authorized device

  // 0.1 Team Shift Time Check
  const staffShift = await getStaffMemberShift(targetStaffId);
  if (staffShift && staffShift.start_time && staffShift.end_time) {
    const inShift = isCurrentTimeInShift(staffShift.start_time, staffShift.end_time, 30);
    if (!inShift) {
      const start = staffShift.start_time.substring(0, 5);
      const end = staffShift.end_time.substring(0, 5);
      throw {
        status: 403,
        message: `لا يمكن تحضير هذا الموظف إلا في وقت دوام فريقه المحدد (${staffShift.team_name} - ${staffShift.shift_name}: من ${start} إلى ${end}).`
      };
    }
  }

  // 1. Dorm Manager and Technical Support have universal authority
  if (['Dorm_Manager', 'SuperAdmin', 'Admin', 'Technical_Support'].includes(operatorRole)) {
    return { allowed: true, roleType: 'manager' };
  }

  // 2. General Supervisor has universal authority to prepare all teams
  if (['General_Supervisor', 'Supervisor'].includes(operatorRole)) {
    return { allowed: true, roleType: 'general_supervisor' };
  }

  // 3. Fetch target staff member
  const { rows: targetRows } = await query(
    `SELECT staff_id, full_name, team_id, team_role, is_active FROM tbl_staff_members WHERE staff_id = $1`,
    [targetStaffId]
  );
  if (targetRows.length === 0) {
    throw { status: 404, message: 'الموظف غير موجود' };
  }
  const targetStaff = targetRows[0];

  // 4. Fetch operator's linked staff member profile(s) and user data
  const { rows: opStaffRows } = await query(
    `SELECT s.staff_id, COALESCE(s.team_id, u.team_id) AS team_id, s.team_role, s.full_name
     FROM tbl_users u
     LEFT JOIN tbl_staff_members s ON (
       translate(TRIM(LOWER(s.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')
       OR s.phone = u.username
     ) AND s.is_active = TRUE
     WHERE u.user_id = $1`,
    [operatorId]
  );

  // 5. Team Leader check: Leader is authorized to record attendance for his team members AND for himself
  const isLeader = ['Team_Leader', 'Supervisor_Team_Leader'].includes(operatorRole) ||
                   opStaffRows.some(s => s.team_role === 'قائد فريق');

  if (isLeader) {
    const leaderTeamIds = [
      ...opStaffRows.map(s => s.team_id),
      opUserRows[0]?.team_id
    ].filter(Boolean).map(id => parseInt(id, 10));

    const isTargetInTeam = targetStaff.team_id && leaderTeamIds.includes(parseInt(targetStaff.team_id, 10));
    const isTargetSelf = opStaffRows.some(s => s.staff_id === parseInt(targetStaffId, 10));

    if (isTargetInTeam || isTargetSelf) {
      return { allowed: true, roleType: 'team_leader' };
    }
    throw {
      status: 403,
      message: 'بصفتك قائد فريق، يحق لك فقط تسجيل الحضور والانصراف لنفسك ولأعضاء فريقك.'
    };
  }

  // Non-leaders (e.g. regular Team_Member) are not authorized to record attendance
  throw {
    status: 403,
    message: 'تسجيل الحضور والانصراف مقتصر على قائد الفريق لتوثيق حضوره وحضور فريقه، أو المشرف العام ومدير السكن.'
  };
};

/**
 * Helper: verify if the operator can record attendance for a whole team
 */
const verifyTeamAttendancePermission = async (operatorId, teamId, operatorDeviceId, checkShiftTime = true) => {
  const { rows: opUserRows } = await query(
    "SELECT user_id, role, team_id FROM tbl_users WHERE user_id = $1",
    [operatorId]
  );
  if (opUserRows.length === 0) {
    throw { status: 403, message: 'المستخدم غير موجود بالمنظومة' };
  }
  const operatorRole = opUserRows[0].role;

  // Office device restriction disabled: team attendance can be recorded from any authorized device

  // Management roles have universal authority
  if (['Dorm_Manager', 'SuperAdmin', 'Admin', 'Technical_Support'].includes(operatorRole)) {
    return { allowed: true, roleType: 'manager' };
  }
  if (['General_Supervisor', 'Supervisor'].includes(operatorRole)) {
    return { allowed: true, roleType: 'general_supervisor' };
  }

  // 0.1 Team Shift Time Check (only when checking actual recording)
  if (checkShiftTime) {
    const teamShift = await getTeamShift(teamId);
    if (teamShift && teamShift.start_time && teamShift.end_time) {
      const inShift = isCurrentTimeInShift(teamShift.start_time, teamShift.end_time, 60);
      if (!inShift) {
        const start = teamShift.start_time.substring(0, 5);
        const end = teamShift.end_time.substring(0, 5);
        throw {
          status: 403,
          message: `لا يمكن تحضير الفريق إلا في وقت دوام الفريق المحدد (${teamShift.team_name} - ${teamShift.shift_name}: من ${start} إلى ${end}).`
        };
      }
    }
  }

  const { rows: opStaffRows } = await query(
    `SELECT s.staff_id, COALESCE(s.team_id, u.team_id) AS team_id, s.team_role
     FROM tbl_users u
     LEFT JOIN tbl_staff_members s ON (
       translate(TRIM(LOWER(s.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')
       OR s.phone = u.username
     ) AND s.is_active = TRUE
     WHERE u.user_id = $1`,
    [operatorId]
  );

  const isLeader = ['Team_Leader', 'Supervisor_Team_Leader'].includes(operatorRole) ||
                   opStaffRows.some(s => s.team_role === 'قائد فريق');

  if (isLeader) {
    const leaderTeamIds = [
      ...opStaffRows.map(s => s.team_id),
      opUserRows[0]?.team_id
    ].filter(Boolean).map(id => parseInt(id, 10));

    if (leaderTeamIds.includes(parseInt(teamId, 10))) {
      return { allowed: true, roleType: 'team_leader' };
    }
    throw {
      status: 403,
      message: 'بصفتك قائد فريق، يمكنك فقط تحضير أعضاء فريقك.'
    };
  }

  throw {
    status: 403,
    message: 'تحضير الفريق مقتصر على قائد الفريق لتوثيق حضور فريقه، أو المشرف العام ومدير السكن.'
  };
};

/**
 * GET /api/attendance/daily
 * Retrieves dynamic daily attendance roster, auto-initialising today's sheet
 */
const getDailyAttendance = async (req, res, next) => {
  try {
    const date = req.query.date || formatDateStr(new Date());

    // Auto-seed for this date first (idempotent action)
    await withTransaction(async (client) => {
      await initDailyAttendance(client, date);
    });

    let attendanceSql = `
      SELECT da.*,
          s.full_name AS staff_name,
          s.phone AS staff_phone,
          s.team_role,
          t.team_id,
          t.team_name,
          sh.shift_id,
          sh.shift_name,
          sh.start_time,
          sh.end_time
      FROM tbl_daily_attendance da
      JOIN tbl_staff_members s ON da.staff_id = s.staff_id
      LEFT JOIN tbl_teams t ON s.team_id = t.team_id
      LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
      WHERE da.attendance_date = $1
    `;
    const params = [date];
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      attendanceSql += ` AND (s.dorm_type = $2 OR s.dorm_type = 'both')`;
      params.push(req.user.dorm_type);
    }
    attendanceSql += ` ORDER BY t.team_name NULLS LAST, s.full_name`;
    const { rows } = await query(attendanceSql, params);

    // Operator permission context
    const operatorId = req.user.userId || req.user.id;
    const { rows: opUserRows } = await query(
      "SELECT user_id, role, full_name, username FROM tbl_users WHERE user_id = $1",
      [operatorId]
    );
    const opRole = opUserRows[0]?.role || req.user.role;
    const isManager = ['Dorm_Manager', 'SuperAdmin', 'Admin', 'Technical_Support'].includes(opRole);
    const isGeneralSupervisor = ['General_Supervisor', 'Supervisor'].includes(opRole);

    const { rows: opStaffRows } = await query(
      `SELECT s.staff_id, COALESCE(s.team_id, u.team_id) AS team_id, s.team_role 
       FROM tbl_users u
       LEFT JOIN tbl_staff_members s ON (
         translate(TRIM(LOWER(s.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')
         OR s.phone = u.username
       ) AND s.is_active = TRUE
       WHERE u.user_id = $1`,
      [operatorId]
    );

    const isTeamLeader = ['Team_Leader', 'Supervisor_Team_Leader'].includes(opRole) || 
                         opStaffRows.some(r => r.team_role === 'قائد فريق');
    const leaderTeamIds = isTeamLeader 
      ? [...opStaffRows.map(r => r.team_id), opUserRows[0]?.team_id].filter(Boolean).map(id => parseInt(id, 10))
      : [];
    const opStaffIds = opStaffRows.map(r => r.staff_id).filter(Boolean);

    rows.forEach(member => {
      const isTeamMatch = member.team_id && leaderTeamIds.includes(parseInt(member.team_id, 10));
      const isSelf = opStaffIds.includes(member.staff_id);
      // Team leaders can record for their entire team AND themselves; regular members cannot record
      member.can_record = isManager || isGeneralSupervisor || (isTeamLeader && (isTeamMatch || isSelf));
      member.can_record_team = isManager || isGeneralSupervisor || (isTeamLeader && isTeamMatch);
    });

    // Filter rows for team leaders: each leader only receives and sees their own team
    let finalRows = rows;
    if (isTeamLeader && !isManager && !isGeneralSupervisor) {
      if (leaderTeamIds.length > 0) {
        finalRows = rows.filter(member => (member.team_id && leaderTeamIds.includes(parseInt(member.team_id, 10))) || opStaffIds.includes(member.staff_id));
      } else {
        finalRows = rows.filter(member => opStaffIds.includes(member.staff_id));
      }
    }

    // Aggregate dynamic metrics for dashboard banner
    const metrics = {
      present: finalRows.filter(r => r.status === 'Present').length,
      absent: finalRows.filter(r => r.status === 'Absent').length,
      late: finalRows.filter(r => r.status === 'Late').length
    };

    res.json({
      success: true,
      date,
      metrics,
      operator: {
        role: opRole,
        isManager,
        isGeneralSupervisor,
        isTeamLeader,
        leaderTeamIds
      },
      data: finalRows
    });

  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/attendance/check-in
 * Logs employee check-in and dynamically computes Present vs Late
 */
const checkInEmployee = async (req, res, next) => {
  try {
    const { staffId, date } = req.body;
    const operatorId = req.user.userId || req.user.id;

    if (!staffId) {
      return res.status(400).json({ success: false, message: 'يجب توفير معرف الموظف' });
    }

    // Verify operator permission
    await verifyAttendancePermission(operatorId, staffId, req.user?.did);

    const todayDate = formatDateStr(new Date());
    const targetDate = date || todayDate;

    const result = await withTransaction(async (client) => {
      // 1. Fetch staff member with linked shift time
      const staffSql = `
        SELECT s.staff_id, s.full_name, s.team_role, t.team_name, sh.start_time
        FROM tbl_staff_members s
        LEFT JOIN tbl_teams t ON s.team_id = t.team_id
        LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
        WHERE s.staff_id = $1 AND s.is_active = TRUE
      `;
      const { rows } = await client.query(staffSql, [staffId]);
      if (rows.length === 0) {
        throw { status: 404, message: 'الموظف غير موجود أو غير نشط' };
      }
      const staff = rows[0];

      // Auto-ensure attendance row is initialized for targetDate
      await initDailyAttendance(client, targetDate);

      // 2. Check if already checked in
      const checkSql = `SELECT check_in_time FROM tbl_daily_attendance WHERE staff_id = $1 AND attendance_date = $2`;
      const { rows: attRows } = await client.query(checkSql, [staffId, targetDate]);
      if (attRows.length > 0 && attRows[0].check_in_time) {
        throw { status: 400, message: 'تم تسجيل حضور هذا الموظف مسبقاً لهذا اليوم' };
      }

      // 3. Compute Present vs Late
      let checkInTime = new Date();
      if (targetDate !== todayDate) {
        const [year, month, day] = targetDate.split('-').map(Number);
        checkInTime.setFullYear(year);
        checkInTime.setMonth(month - 1);
        checkInTime.setDate(day);
      }

      let status = 'Present';
      if (staff.start_time) {
        const checkInStr = checkInTime.toTimeString().split(' ')[0]; // E.g., "08:35:12"
        const checkInSeconds = timeToSeconds(checkInStr);
        const shiftStartSeconds = timeToSeconds(staff.start_time);
        
        if (checkInSeconds > shiftStartSeconds) {
          status = 'Late';
        }
      }

      // 4. Update attendance
      const updateSql = `
        UPDATE tbl_daily_attendance
        SET check_in_time = $1, status = $2, verified_by_supervisor_id = $3
        WHERE staff_id = $4 AND attendance_date = $5
        RETURNING *
      `;
      const { rows: updatedRows } = await client.query(updateSql, [checkInTime, status, operatorId, staffId, targetDate]);

      // Log Audit (non-blocking)
      logAudit({
        userId: operatorId,
        action: 'STAFF_CHECK_IN',
        targetTable: 'tbl_daily_attendance',
        targetId: updatedRows[0].attendance_id,
        newValue: updatedRows[0],
        ipAddress: req.ip
      });

      // Dispatch Notifications to Manager & General Supervisor (Telegram + In-App)
      notifyAttendanceEvent({
        staffId: staff.staff_id,
        staffName: staff.full_name,
        role: staff.team_role,
        teamName: staff.team_name,
        action: 'check_in',
        status: updatedRows[0].status,
        time: checkInTime,
        date: targetDate,
        operatorName: req.user?.fullName || req.user?.username || ''
      }).catch(err => console.error('[Attendance] Check-in notify error:', err.message));

      return { attendance: updatedRows[0], staffName: staff.full_name };
    });

    res.json({
      success: true,
      message: `تم تسجيل حضور ${result.staffName} بنجاح كـ ${result.attendance.status}`,
      data: result.attendance
    });

  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

/**
 * POST /api/attendance/check-out
 * Logs employee check-out
 */
const checkOutEmployee = async (req, res, next) => {
  try {
    const { staffId, date } = req.body;
    const operatorId = req.user.userId || req.user.id;

    if (!staffId) {
      return res.status(400).json({ success: false, message: 'يجب توفير معرف الموظف' });
    }

    // Verify operator permission
    await verifyAttendancePermission(operatorId, staffId, req.user?.did);

    const todayDate = formatDateStr(new Date());
    const targetDate = date || todayDate;

    const result = await withTransaction(async (client) => {
      // 1. Verify existence and check-in status
      const checkSql = `
        SELECT da.attendance_id, da.check_in_time, da.check_out_time,
               s.staff_id, s.full_name, s.team_role, t.team_name
        FROM tbl_daily_attendance da 
        JOIN tbl_staff_members s ON s.staff_id = da.staff_id
        LEFT JOIN tbl_teams t ON s.team_id = t.team_id
        WHERE da.staff_id = $1 AND da.attendance_date = $2
      `;
      const { rows } = await client.query(checkSql, [staffId, targetDate]);
      if (rows.length === 0 || !rows[0].check_in_time) {
        throw { status: 400, message: 'لا يمكن تسجيل انصراف لموظف لم يسجل حضوره في هذا التاريخ' };
      }
      if (rows[0].check_out_time) {
        throw { status: 400, message: 'تم تسجيل انصراف هذا الموظف مسبقاً في هذا التاريخ' };
      }

      // 2. Set check-out time
      let checkOutTime = new Date();
      if (targetDate !== todayDate) {
        const [year, month, day] = targetDate.split('-').map(Number);
        checkOutTime.setFullYear(year);
        checkOutTime.setMonth(month - 1);
        checkOutTime.setDate(day);
      }

      const updateSql = `
        UPDATE tbl_daily_attendance
        SET check_out_time = $1
        WHERE staff_id = $2 AND attendance_date = $3
        RETURNING *
      `;
      const { rows: updatedRows } = await client.query(updateSql, [checkOutTime, staffId, targetDate]);

      // Log Audit (non-blocking)
      logAudit({
        userId: operatorId,
        action: 'STAFF_CHECK_OUT',
        targetTable: 'tbl_daily_attendance',
        targetId: updatedRows[0].attendance_id,
        newValue: updatedRows[0],
        ipAddress: req.ip
      });

      // Dispatch Notifications to Manager & General Supervisor (Telegram + In-App)
      notifyAttendanceEvent({
        staffId: rows[0].staff_id,
        staffName: rows[0].full_name,
        role: rows[0].team_role,
        teamName: rows[0].team_name,
        action: 'check_out',
        time: checkOutTime,
        date: targetDate,
        operatorName: req.user?.fullName || req.user?.username || ''
      }).catch(err => console.error('[Attendance] Check-out notify error:', err.message));

      return updatedRows[0];
    });

    res.json({
      success: true,
      message: 'تم تسجيل الانصراف للموظف بنجاح',
      data: result
    });

  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

/**
 * POST /api/attendance/team-check-in
 * Logs check-in for all absent active members of a team in one click
 */
const checkInTeam = async (req, res, next) => {
  try {
    const { teamId, date } = req.body;
    const operatorId = req.user.userId || req.user.id;

    if (!teamId) {
      return res.status(400).json({ success: false, message: 'يجب تحديد معرف الفريق' });
    }

    // Verify operator permission for this team
    await verifyTeamAttendancePermission(operatorId, teamId, req.user?.did);

    const todayDate = formatDateStr(new Date());
    const targetDate = date || todayDate;

    const result = await withTransaction(async (client) => {
      await initDailyAttendance(client, targetDate);

      // Find all active members of this team who are currently absent
      const staffSql = `
        SELECT s.staff_id, s.full_name, t.team_name, sh.start_time, da.attendance_id
        FROM tbl_staff_members s
        JOIN tbl_teams t ON s.team_id = t.team_id
        LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
        JOIN tbl_daily_attendance da ON da.staff_id = s.staff_id AND da.attendance_date = $1
        WHERE s.team_id = $2 AND s.is_active = TRUE AND da.check_in_time IS NULL
      `;
      const { rows: membersToRecord } = await client.query(staffSql, [targetDate, teamId]);

      if (membersToRecord.length === 0) {
        return { count: 0, message: 'جميع أعضاء هذا الفريق مسجل حضورهم مسبقاً لهذا اليوم.' };
      }

      let checkInTime = new Date();
      if (targetDate !== todayDate) {
        const [year, month, day] = targetDate.split('-').map(Number);
        checkInTime.setFullYear(year);
        checkInTime.setMonth(month - 1);
        checkInTime.setDate(day);
      }

      for (const m of membersToRecord) {
        let status = 'Present';
        if (m.start_time) {
          const checkInStr = checkInTime.toTimeString().split(' ')[0];
          if (timeToSeconds(checkInStr) > timeToSeconds(m.start_time)) {
            status = 'Late';
          }
        }
        await client.query(
          `UPDATE tbl_daily_attendance 
           SET check_in_time = $1, status = $2, verified_by_supervisor_id = $3 
           WHERE attendance_id = $4`,
          [checkInTime, status, operatorId, m.attendance_id]
        );
      }

      logAudit({
        userId: operatorId,
        action: 'TEAM_BULK_CHECK_IN',
        targetTable: 'tbl_teams',
        targetId: parseInt(teamId, 10),
        details: { count: membersToRecord.length, targetDate },
        ipAddress: req.ip
      });

      // Dispatch Notifications to Manager & General Supervisor (Telegram + In-App)
      notifyBulkTeamAttendance({
        teamId,
        teamName: membersToRecord[0]?.team_name || 'الفريق',
        count: membersToRecord.length,
        memberNames: membersToRecord.map(m => m.full_name),
        action: 'check_in',
        time: checkInTime,
        date: targetDate,
        operatorName: req.user?.fullName || req.user?.username || ''
      }).catch(err => console.error('[Attendance] Team check-in notify error:', err.message));

      return { count: membersToRecord.length };
    });

    res.json({
      success: true,
      message: result.count > 0 
        ? `تم تسجيل حضور أعضاء الفريق بنجاح (${result.count} موظف).`
        : result.message
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

/**
 * POST /api/attendance/team-check-out
 * Logs check-out for all checked-in active members of a team in one click
 */
const checkOutTeam = async (req, res, next) => {
  try {
    const { teamId, date } = req.body;
    const operatorId = req.user.userId || req.user.id;

    if (!teamId) {
      return res.status(400).json({ success: false, message: 'يجب تحديد معرف الفريق' });
    }

    // Verify operator permission for this team
    await verifyTeamAttendancePermission(operatorId, teamId, req.user?.did);

    const todayDate = formatDateStr(new Date());
    const targetDate = date || todayDate;

    const result = await withTransaction(async (client) => {
      // Find members of this team who are checked in but not checked out yet
      const staffSql = `
        SELECT da.attendance_id, s.full_name, t.team_name
        FROM tbl_staff_members s
        JOIN tbl_teams t ON s.team_id = t.team_id
        JOIN tbl_daily_attendance da ON da.staff_id = s.staff_id AND da.attendance_date = $1
        WHERE s.team_id = $2 AND s.is_active = TRUE AND da.check_in_time IS NOT NULL AND da.check_out_time IS NULL
      `;
      const { rows: membersToRecord } = await client.query(staffSql, [targetDate, teamId]);

      if (membersToRecord.length === 0) {
        return { count: 0, message: 'لا يوجد أعضاء في هذا الفريق بحاجة لتسجيل الانصراف حالياً.' };
      }

      let checkOutTime = new Date();
      if (targetDate !== todayDate) {
        const [year, month, day] = targetDate.split('-').map(Number);
        checkOutTime.setFullYear(year);
        checkOutTime.setMonth(month - 1);
        checkOutTime.setDate(day);
      }

      for (const m of membersToRecord) {
        await client.query(
          `UPDATE tbl_daily_attendance SET check_out_time = $1 WHERE attendance_id = $2`,
          [checkOutTime, m.attendance_id]
        );
      }

      logAudit({
        userId: operatorId,
        action: 'TEAM_BULK_CHECK_OUT',
        targetTable: 'tbl_teams',
        targetId: parseInt(teamId, 10),
        details: { count: membersToRecord.length, targetDate },
        ipAddress: req.ip
      });

      // Dispatch Notifications to Manager & General Supervisor (Telegram + In-App)
      notifyBulkTeamAttendance({
        teamId,
        teamName: membersToRecord[0]?.team_name || 'الفريق',
        count: membersToRecord.length,
        memberNames: membersToRecord.map(m => m.full_name),
        action: 'check_out',
        time: checkOutTime,
        date: targetDate,
        operatorName: req.user?.fullName || req.user?.username || ''
      }).catch(err => console.error('[Attendance] Team check-out notify error:', err.message));

      return { count: membersToRecord.length };
    });

    res.json({
      success: true,
      message: result.count > 0 
        ? `تم تسجيل انصراف أعضاء الفريق بنجاح (${result.count} موظف).`
        : result.message
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

/**
 * GET /api/attendance/team-qr/:teamId
 * Generates an encrypted session token & QR Code image for the team leader to display
 */
const getTeamAttendanceQR = async (req, res, next) => {
  try {
    const { teamId } = req.params;
    const { date } = req.query;
    const operatorId = req.user.userId || req.user.id;
    const operatorName = req.user.fullName || req.user.username || 'قائد الفريق';

    if (!teamId) {
      return res.status(400).json({ success: false, message: 'يجب تحديد معرف الفريق' });
    }

    // Verify operator permission for this team (viewing QR display does not restrict shift time)
    await verifyTeamAttendancePermission(operatorId, teamId, req.user?.did, false);

    const todayDate = formatDateStr(new Date());
    const targetDate = date || todayDate;

    // Fetch team & shift details
    const teamSql = `
      SELECT t.team_id, t.team_name, t.dorm_type, sh.shift_id, sh.shift_name,
             sh.start_time, sh.end_time
      FROM tbl_teams t
      LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
      WHERE t.team_id = $1
    `;
    const { rows: teamRows } = await query(teamSql, [teamId]);
    if (teamRows.length === 0) {
      return res.status(404).json({ success: false, message: 'الفريق غير موجود' });
    }
    const team = teamRows[0];

    // Payload for the attendance QR
    const qrPayload = {
      type: 'team_attendance',
      teamId: parseInt(teamId, 10),
      teamName: team.team_name,
      date: targetDate,
      leaderId: operatorId,
      leaderName: operatorName,
      shiftName: team.shift_name || 'دوام أساسي',
      startTime: team.start_time,
      endTime: team.end_time,
      createdAt: Date.now()
    };

    // Sign the token with QR_SECRET or JWT_SECRET (valid for 18 hours)
    const secret = process.env.QR_SECRET || process.env.JWT_SECRET || 'dorm_qr_default_secret_2026';
    const qrToken = jwt.sign(qrPayload, secret, { expiresIn: '18h' });

    // Generate high-resolution QR Code Data URL
    const qrDataUrl = await QRCode.toDataURL(qrToken, {
      width: 480,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      }
    });

    res.json({
      success: true,
      data: {
        qrToken,
        qrImage: qrDataUrl,
        teamId: team.team_id,
        teamName: team.team_name,
        date: targetDate,
        shiftName: team.shift_name || 'دوام أساسي',
        shiftHours: team.start_time && team.end_time 
          ? `${team.start_time.substring(0, 5)} - ${team.end_time.substring(0, 5)}`
          : 'غير محدد',
        leaderName: operatorName
      }
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

/**
 * POST /api/attendance/scan-qr
 * Processes a scanned attendance QR code for the authenticated staff member
 */
const scanAttendanceQR = async (req, res, next) => {
  try {
    const { qrToken, action } = req.body;
    const currentUserId = req.user.userId || req.user.id;

    if (!qrToken) {
      return res.status(400).json({ success: false, message: 'رمز الـ QR مفقود' });
    }

    // 1. Verify and decode QR Token
    let decoded;
    try {
      const secret = process.env.QR_SECRET || process.env.JWT_SECRET || 'dorm_qr_default_secret_2026';
      decoded = jwt.verify(qrToken, secret);
    } catch (jwtErr) {
      return res.status(400).json({ 
        success: false, 
        message: 'رمز الـ QR غير صالح أو منتهي الصلاحية. يرجى مسح رمز محدّث من شاشة قائد الفريق.' 
      });
    }

    if (decoded.type !== 'team_attendance' || !decoded.teamId) {
      return res.status(400).json({ 
        success: false, 
        message: 'رمز الـ QR الممسوح لا يخص نظام تحضير الكادر والفرق.' 
      });
    }

    const todayDate = formatDateStr(new Date());
    const qrDate = decoded.date || todayDate;

    // 2. Locate the scanning user and their staff member profile
    const { rows: userRows } = await query(
      "SELECT user_id, username, full_name, role, team_id, dorm_type, is_active FROM tbl_users WHERE user_id = $1",
      [currentUserId]
    );
    if (userRows.length === 0) {
      return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
    }
    const currentUser = userRows[0];

    // Attempt 1: Direct match by phone = username or normalized full_name
    let staff = null;
    const directMatchSql = `
      SELECT sm.staff_id, sm.full_name, COALESCE(sm.team_id, u.team_id) AS team_id,
             sm.team_role, sm.is_active, sm.phone, t.team_name, sh.start_time, sh.end_time
      FROM tbl_users u
      JOIN tbl_staff_members sm ON (
        translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')
        OR sm.phone = u.username
        OR (sm.phone IS NOT NULL AND u.username IS NOT NULL AND RIGHT(REGEXP_REPLACE(sm.phone, '[^0-9]', '', 'g'), 9) = RIGHT(REGEXP_REPLACE(u.username, '[^0-9]', '', 'g'), 9))
      ) AND sm.is_active = TRUE
      LEFT JOIN tbl_teams t ON COALESCE(sm.team_id, u.team_id) = t.team_id
      LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
      WHERE u.user_id = $1
      ORDER BY (sm.team_id = $2) DESC, sm.staff_id ASC
      LIMIT 1
    `;
    const { rows: directRows } = await query(directMatchSql, [currentUserId, decoded.teamId]);
    if (directRows.length > 0) {
      staff = directRows[0];
    }

    // Attempt 2: If not found, search in target team by partial name matching
    if (!staff) {
      const teamPartialSql = `
        SELECT sm.staff_id, sm.full_name, sm.team_id, sm.team_role, sm.is_active, sm.phone,
               t.team_name, sh.start_time, sh.end_time
        FROM tbl_staff_members sm
        LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
        LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
        WHERE sm.team_id = $1 AND sm.is_active = TRUE
          AND (
            sm.phone = $2
            OR translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') ILIKE '%' || translate(TRIM(LOWER($3)), 'أإآة', 'اااه') || '%'
            OR translate(TRIM(LOWER($3)), 'أإآة', 'اااه') ILIKE '%' || translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') || '%'
          )
        LIMIT 1
      `;
      const { rows: teamPartialRows } = await query(teamPartialSql, [
        decoded.teamId,
        currentUser.username,
        currentUser.full_name || ''
      ]);
      if (teamPartialRows.length > 0) {
        staff = teamPartialRows[0];
      }
    }

    // Attempt 3: If still not found, check across all active staff members by partial name
    if (!staff && currentUser.full_name && currentUser.full_name.trim().length >= 4) {
      const globalPartialSql = `
        SELECT sm.staff_id, sm.full_name, sm.team_id, sm.team_role, sm.is_active, sm.phone,
               t.team_name, sh.start_time, sh.end_time
        FROM tbl_staff_members sm
        LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
        LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
        WHERE sm.is_active = TRUE
          AND (
            translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') ILIKE '%' || translate(TRIM(LOWER($1)), 'أإآة', 'اااه') || '%'
            OR translate(TRIM(LOWER($1)), 'أإآة', 'اااه') ILIKE '%' || translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') || '%'
          )
        LIMIT 1
      `;
      const { rows: globalPartialRows } = await query(globalPartialSql, [currentUser.full_name]);
      if (globalPartialRows.length > 0) {
        staff = globalPartialRows[0];
      }
    }

    // Attempt 4: If no staff record exists in tbl_staff_members at all:
    // Auto-create a staff member record for this authenticated user!
    if (!staff) {
      if (currentUser.role === 'Dorm_Manager') {
        return res.status(400).json({ success: false, message: 'حساب مدير السكن حساب إداري عام ولا يخضع للتحضير' });
      }

      const roleArabic = getRoleArabicLabel(currentUser.role) || 'عضو فريق';
      const displayName = currentUser.full_name && currentUser.full_name.trim() !== '' && currentUser.full_name !== currentUser.username
        ? currentUser.full_name
        : `الموظف (${currentUser.username})`;

      const insertStaffSql = `
        INSERT INTO tbl_staff_members (full_name, phone, team_id, team_role, is_active, dorm_type)
        VALUES ($1, $2, $3, $4, TRUE, $5)
        RETURNING *
      `;
      const { rows: newStaffRows } = await query(insertStaffSql, [
        displayName,
        currentUser.username,
        decoded.teamId,
        roleArabic,
        currentUser.dorm_type || 'both'
      ]);

      const newStaff = newStaffRows[0];

      const fullNewStaffSql = `
        SELECT sm.staff_id, sm.full_name, sm.team_id, sm.team_role, sm.is_active, sm.phone,
               t.team_name, sh.start_time, sh.end_time
        FROM tbl_staff_members sm
        LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
        LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
        WHERE sm.staff_id = $1
      `;
      const { rows: fullStaffRows } = await query(fullNewStaffSql, [newStaff.staff_id]);
      staff = fullStaffRows[0];
    }

    // If staff doesn't have a team assigned yet, assign them to this team
    if (!staff.team_id) {
      await query(`UPDATE tbl_staff_members SET team_id = $1 WHERE staff_id = $2`, [decoded.teamId, staff.staff_id]);
      staff.team_id = decoded.teamId;
      staff.team_name = decoded.teamName;
    }

    // 3. Verify member belongs to this team (or is team leader / general supervisor)
    const isTargetTeam = staff.team_id && parseInt(staff.team_id, 10) === parseInt(decoded.teamId, 10);
    const isSpecialRole = ['Dorm_Manager', 'General_Supervisor', 'Technical_Support'].includes(currentUser.role);

    if (!isTargetTeam && !isSpecialRole) {
      return res.status(403).json({
        success: false,
        message: `عذراً، أنت مسجل في فريق "${staff.team_name || 'غير محدد'}"، بينما هذا الرمز مخصص لتحضير أعضاء فريق "${decoded.teamName}".`
      });
    }

    // 4. Record attendance within transaction
    const result = await withTransaction(async (client) => {
      // Ensure daily attendance rows initialized for today
      await initDailyAttendance(client, qrDate);

      // Check current attendance state
      const attSql = `
        SELECT attendance_id, check_in_time, check_out_time, status
        FROM tbl_daily_attendance
        WHERE staff_id = $1 AND attendance_date = $2
      `;
      const { rows: attRows } = await client.query(attSql, [staff.staff_id, qrDate]);
      const currentAtt = attRows[0];

      const now = new Date();

      // Case A: Member is not checked in yet -> RECORD CHECK-IN
      if (!currentAtt || !currentAtt.check_in_time) {
        let status = 'Present';
        if (staff.start_time) {
          const checkInStr = now.toTimeString().split(' ')[0];
          const checkInSeconds = timeToSeconds(checkInStr);
          const shiftStartSeconds = timeToSeconds(staff.start_time);
          if (checkInSeconds > shiftStartSeconds) {
            status = 'Late';
          }
        }

        const upsertSql = `
          INSERT INTO tbl_daily_attendance (staff_id, attendance_date, check_in_time, status, verified_by_supervisor_id)
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (staff_id, attendance_date)
          DO UPDATE SET check_in_time = EXCLUDED.check_in_time,
                        status = EXCLUDED.status,
                        verified_by_supervisor_id = EXCLUDED.verified_by_supervisor_id
          RETURNING *
        `;
        const { rows: updatedRows } = await client.query(upsertSql, [
          staff.staff_id,
          qrDate,
          now,
          status,
          decoded.leaderId || currentUserId
        ]);

        logAudit({
          userId: currentUserId,
          action: 'STAFF_QR_CHECK_IN',
          targetTable: 'tbl_daily_attendance',
          targetId: updatedRows[0]?.attendance_id,
          details: { teamId: decoded.teamId, leaderId: decoded.leaderId },
          ipAddress: req.ip
        });

        notifyAttendanceEvent({
          staffId: staff.staff_id,
          staffName: staff.full_name,
          role: staff.team_role,
          teamName: decoded.teamName,
          action: 'check_in',
          status: updatedRows[0]?.status,
          time: now,
          date: qrDate,
          operatorName: `مسح QR (بواسطة ${decoded.leaderName})`
        }).catch(e => console.error('[Attendance] QR notify error:', e.message));

        return {
          type: 'check_in',
          status,
          time: now,
          message: `تم تسجيل حضورك بنجاح في فريق "${decoded.teamName}"!`
        };
      }

      // Case B: Member is already checked in, but wants check-out
      if (currentAtt.check_in_time && !currentAtt.check_out_time) {
        // Prevent accidental double-scan within 2 minutes of check-in
        const checkInDate = new Date(currentAtt.check_in_time);
        const diffMinutes = (now - checkInDate) / (1000 * 60);

        if (diffMinutes < 2 && action !== 'check_out') {
          return {
            type: 'already_present',
            status: currentAtt.status,
            time: currentAtt.check_in_time,
            message: `أنت حاضر بالفعل لهذا اليوم ومُسجل منذ الساعة ${checkInDate.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })}.`
          };
        }

        // Record check-out
        const updateOutSql = `
          UPDATE tbl_daily_attendance
          SET check_out_time = $1
          WHERE staff_id = $2 AND attendance_date = $3
          RETURNING *
        `;
        const { rows: outRows } = await client.query(updateOutSql, [now, staff.staff_id, qrDate]);

        logAudit({
          userId: currentUserId,
          action: 'STAFF_QR_CHECK_OUT',
          targetTable: 'tbl_daily_attendance',
          targetId: outRows[0]?.attendance_id,
          details: { teamId: decoded.teamId, leaderId: decoded.leaderId },
          ipAddress: req.ip
        });

        notifyAttendanceEvent({
          staffId: staff.staff_id,
          staffName: staff.full_name,
          role: staff.team_role,
          teamName: decoded.teamName,
          action: 'check_out',
          status: currentAtt.status,
          time: now,
          date: qrDate,
          operatorName: `مسح QR (انصراف بواسطة ${decoded.leaderName})`
        }).catch(e => console.error('[Attendance] QR notify error:', e.message));

        return {
          type: 'check_out',
          status: currentAtt.status,
          time: now,
          message: `تم تسجيل انصرافك بنجاح من فريق "${decoded.teamName}"!`
        };
      }

      // Case C: Both checked in and checked out
      return {
        type: 'completed',
        status: currentAtt.status,
        message: 'تم توثيق حضورك وانصرافك بالكامل لهذا اليوم بنجاح.'
      };
    });

    res.json({
      success: true,
      action: result.type,
      message: result.message,
      data: {
        staffName: staff.full_name,
        teamName: decoded.teamName,
        status: result.status,
        time: result.time,
        leaderName: decoded.leaderName
      }
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

// ============================================================
// SHIFTS CRUD
// ============================================================

const getAllShifts = async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM tbl_roster_shifts ORDER BY start_time');
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

const createShift = async (req, res, next) => {
  try {
    const { shift_name, start_time, end_time } = req.body;
    const operatorId = req.user.userId || req.user.id;

    if (!shift_name || !start_time || !end_time) {
      return res.status(400).json({ success: false, message: 'يجب توفير جميع حقول المناوبة' });
    }

    const { rows } = await query(
      'INSERT INTO tbl_roster_shifts (shift_name, start_time, end_time) VALUES ($1, $2, $3) RETURNING *',
      [shift_name, start_time, end_time]
    );

    logAudit({
      userId: operatorId,
      action: 'SHIFT_CREATED',
      targetTable: 'tbl_roster_shifts',
      targetId: rows[0].shift_id,
      newValue: rows[0],
      ipAddress: req.ip
    });

    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

const updateShift = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { shift_name, start_time, end_time } = req.body;
    const operatorId = req.user.userId || req.user.id;

    const check = await query('SELECT * FROM tbl_roster_shifts WHERE shift_id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المناوبة غير موجودة' });
    }

    const { rows } = await query(
      'UPDATE tbl_roster_shifts SET shift_name = $1, start_time = $2, end_time = $3 WHERE shift_id = $4 RETURNING *',
      [shift_name, start_time, end_time, id]
    );

    logAudit({
      userId: operatorId,
      action: 'SHIFT_UPDATED',
      targetTable: 'tbl_roster_shifts',
      targetId: id,
      oldValue: check.rows[0],
      newValue: rows[0],
      ipAddress: req.ip
    });

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

const deleteShift = async (req, res, next) => {
  try {
    const { id } = req.params;
    const operatorId = req.user.userId || req.user.id;

    const check = await query('SELECT * FROM tbl_roster_shifts WHERE shift_id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المناوبة غير موجودة' });
    }

    await query('DELETE FROM tbl_roster_shifts WHERE shift_id = $1', [id]);

    logAudit({
      userId: operatorId,
      action: 'SHIFT_DELETED',
      targetTable: 'tbl_roster_shifts',
      targetId: id,
      oldValue: check.rows[0],
      ipAddress: req.ip
    });

    res.json({ success: true, message: 'تم حذف المناوبة بنجاح' });
  } catch (err) {
    next(err);
  }
};

// ============================================================
// TEAMS CRUD
// ============================================================

const getAllTeams = async (req, res, next) => {
  try {
    let sql = `
      SELECT t.*, s.shift_name, s.start_time, s.end_time
      FROM tbl_teams t
      LEFT JOIN tbl_roster_shifts s ON t.shift_id = s.shift_id
    `;
    const params = [];
    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }
    if (filterGender === 'male' || filterGender === 'female') {
      sql += ` WHERE t.dorm_type = $1 OR t.dorm_type = 'both'`;
      params.push(filterGender);
    }
    sql += ` ORDER BY t.team_name`;
    const { rows } = await query(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

const createTeam = async (req, res, next) => {
  try {
    const { team_name, shift_id, dormType } = req.body;
    const operatorId = req.user.userId || req.user.id;

    if (!team_name) {
      return res.status(400).json({ success: false, message: 'يجب تحديد اسم الفريق' });
    }

    const VALID_DORMS = ['male', 'female', 'both'];
    const finalDormType = dormType && VALID_DORMS.includes(dormType) ? dormType : 'both';

    const { rows } = await query(
      'INSERT INTO tbl_teams (team_name, shift_id, dorm_type) VALUES ($1, $2, $3) RETURNING *',
      [team_name, shift_id || null, finalDormType]
    );

    logAudit({
      userId: operatorId,
      action: 'TEAM_CREATED',
      targetTable: 'tbl_teams',
      targetId: rows[0].team_id,
      newValue: rows[0],
      ipAddress: req.ip
    });

    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

const updateTeam = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { team_name, shift_id, dormType } = req.body;
    const operatorId = req.user.userId || req.user.id;

    const check = await query('SELECT * FROM tbl_teams WHERE team_id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الفريق غير موجود' });
    }

    const VALID_DORMS = ['male', 'female', 'both'];
    const updatedDormType = dormType !== undefined && VALID_DORMS.includes(dormType) ? dormType : check.rows[0].dorm_type;

    const { rows } = await query(
      'UPDATE tbl_teams SET team_name = $1, shift_id = $2, dorm_type = $3 WHERE team_id = $4 RETURNING *',
      [team_name, shift_id || null, updatedDormType, id]
    );

    logAudit({
      userId: operatorId,
      action: 'TEAM_UPDATED',
      targetTable: 'tbl_teams',
      targetId: id,
      oldValue: check.rows[0],
      newValue: rows[0],
      ipAddress: req.ip
    });

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

const deleteTeam = async (req, res, next) => {
  try {
    const { id } = req.params;
    const operatorId = req.user.userId || req.user.id;

    const check = await query('SELECT * FROM tbl_teams WHERE team_id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الفريق غير موجود' });
    }

    await query('DELETE FROM tbl_teams WHERE team_id = $1', [id]);

    logAudit({
      userId: operatorId,
      action: 'TEAM_DELETED',
      targetTable: 'tbl_teams',
      targetId: id,
      oldValue: check.rows[0],
      ipAddress: req.ip
    });

    res.json({ success: true, message: 'تم حذف الفريق بنجاح' });
  } catch (err) {
    next(err);
  }
};

// ============================================================
// STAFF MEMBERS CRUD
// ============================================================

const getAllStaff = async (req, res, next) => {
  try {
    let sql = `
      SELECT sm.*, t.team_name, sh.shift_name, sh.start_time, sh.end_time
      FROM tbl_staff_members sm
      LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
      LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
    `;
    const params = [];
    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }
    if (filterGender === 'male' || filterGender === 'female') {
      sql += ` WHERE sm.dorm_type = $1 OR sm.dorm_type = 'both'`;
      params.push(filterGender);
    }
    sql += ` ORDER BY sm.full_name`;
    const { rows } = await query(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

const createStaff = async (req, res, next) => {
  try {
    const { full_name, phone, team_id, is_active, team_role, dormType } = req.body;
    const operatorId = req.user.userId || req.user.id;

    if (!full_name) {
      return res.status(400).json({ success: false, message: 'يجب إدخال اسم الموظف بالكامل' });
    }

    const finalTeamRole = team_id ? (team_role || null) : null;
    const VALID_DORMS = ['male', 'female', 'both'];
    const finalDormType = dormType && VALID_DORMS.includes(dormType) ? dormType : 'both';

    const { rows } = await query(
      'INSERT INTO tbl_staff_members (full_name, phone, team_id, is_active, team_role, dorm_type) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [full_name, phone || null, team_id || null, is_active !== undefined ? is_active : true, finalTeamRole, finalDormType]
    );

    logAudit({
      userId: operatorId,
      action: 'STAFF_CREATED',
      targetTable: 'tbl_staff_members',
      targetId: rows[0].staff_id,
      newValue: rows[0],
      ipAddress: req.ip
    });

    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

const updateStaff = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { full_name, phone, team_id, is_active, team_role, dormType } = req.body;
    const operatorId = req.user.userId || req.user.id;

    const check = await query('SELECT * FROM tbl_staff_members WHERE staff_id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'عضو الكادر غير موجود' });
    }

    const finalTeamRole = team_id ? (team_role || null) : null;
    const VALID_DORMS = ['male', 'female', 'both'];
    const updatedDormType = dormType !== undefined && VALID_DORMS.includes(dormType) ? dormType : check.rows[0].dorm_type;

    const { rows } = await query(
      'UPDATE tbl_staff_members SET full_name = $1, phone = $2, team_id = $3, is_active = $4, team_role = $5, dorm_type = $6 WHERE staff_id = $7 RETURNING *',
      [full_name, phone || null, team_id || null, is_active !== undefined ? is_active : true, finalTeamRole, updatedDormType, id]
    );

    logAudit({
      userId: operatorId,
      action: 'STAFF_UPDATED',
      targetTable: 'tbl_staff_members',
      targetId: id,
      oldValue: check.rows[0],
      newValue: rows[0],
      ipAddress: req.ip
    });

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

const deleteStaff = async (req, res, next) => {
  try {
    const { id } = req.params;
    const operatorId = req.user.userId || req.user.id;

    const check = await query('SELECT * FROM tbl_staff_members WHERE staff_id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'عضو الكادر غير موجود' });
    }

    await query('DELETE FROM tbl_staff_members WHERE staff_id = $1', [id]);

    logAudit({
      userId: operatorId,
      action: 'STAFF_DELETED',
      targetTable: 'tbl_staff_members',
      targetId: id,
      oldValue: check.rows[0],
      ipAddress: req.ip
    });

    res.json({ success: true, message: 'تم إزالة الموظف بنجاح' });
  } catch (err) {
    next(err);
  }
};

const getRoleArabicLabel = (role) => {
  switch (role) {
    case 'Dorm_Manager': return 'مدير السكن';
    case 'Supervisor': case 'General_Supervisor': return 'مشرف عام';
    case 'Supervisor_Team_Leader': case 'Team_Leader': return 'قائد فريق';
    case 'Team_Member': return 'عضو فريق';
    case 'Guard': case 'Gate_Guard': return 'حارس';
    case 'Technical_Support': return 'الدعم الفني';
    case 'Supervisor_System': case 'Internal_System_Officer': return 'مسؤول النظام الداخلي';
    case 'Supervisor_Cleanliness': case 'Cleanliness_Officer': return 'مسؤول النظافة';
    case 'Supervisor_Maintenance': case 'Maintenance_Officer': return 'مسؤول الصيانة';
    case 'Data_Entry': return 'مدخل بيانات';
    default: return role || 'عضو كادر';
  }
};

/**
 * GET /api/attendance/staff/:id
 * Fetches comprehensive staff/supervisor/leader profile, linked user info, attendance metrics, operational stats and full history.
 * Supports:
 * - 'me' (current logged in user/staff)
 * - staff_id (tbl_staff_members)
 * - user-${id} or u-${id} (tbl_users)
 * - numeric ID fallback (searches staff_id first, then user_id)
 */
const getStaffMemberDetails = async (req, res, next) => {
  try {
    const { id } = req.params;
    let staff = null;
    let linkedUser = null;
    let targetStaffId = null;

    // A. Handle 'me'
    if (id === 'me') {
      if (req.user && req.user.role === 'Dorm_Manager') {
        return res.status(404).json({ success: false, message: 'مدير السكن حساب إداري عام ولا يملك ملفاً شخصياً للحضور' });
      }
      const currentUserId = req.user.userId || req.user.id;
      const { rows: uRows } = await query(
        `SELECT user_id, username, full_name, role, is_active, work_hours, last_login, created_at, dorm_type 
         FROM tbl_users WHERE user_id = $1`,
        [currentUserId]
      );
      if (uRows.length > 0) {
        linkedUser = uRows[0];
        // Check if matching staff record exists
        const { rows: smRows } = await query(
          `SELECT sm.*, t.team_name, sh.shift_name, sh.start_time, sh.end_time
           FROM tbl_staff_members sm
           LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
           LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
           WHERE translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER($1)), 'أإآة', 'اااه')
           LIMIT 1`,
          [linkedUser.full_name]
        );
        if (smRows.length > 0) {
          staff = smRows[0];
          targetStaffId = staff.staff_id;
        }
      }
    } 
    // B. Handle 'user-X' or 'u-X'
    else if (typeof id === 'string' && (id.startsWith('user-') || id.startsWith('u-'))) {
      const parsedUserId = parseInt(id.replace(/^(user-|u-)/, ''), 10);
      if (!isNaN(parsedUserId)) {
        const { rows: uRows } = await query(
          `SELECT user_id, username, full_name, role, is_active, work_hours, last_login, created_at, dorm_type 
           FROM tbl_users WHERE user_id = $1`,
          [parsedUserId]
        );
        if (uRows.length > 0) {
          linkedUser = uRows[0];
          const { rows: smRows } = await query(
            `SELECT sm.*, t.team_name, sh.shift_name, sh.start_time, sh.end_time
             FROM tbl_staff_members sm
             LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
             LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
             WHERE translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER($1)), 'أإآة', 'اااه')
             LIMIT 1`,
            [linkedUser.full_name]
          );
          if (smRows.length > 0) {
            staff = smRows[0];
            targetStaffId = staff.staff_id;
          }
        }
      }
    } 
    // C. Numeric ID or Username lookup
    else {
      const numericId = parseInt(id, 10);
      if (!isNaN(numericId)) {
        // Try tbl_staff_members first
        const staffSql = `
          SELECT sm.*, 
                 t.team_name, 
                 sh.shift_name, 
                 sh.start_time, 
                 sh.end_time
          FROM tbl_staff_members sm
          LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
          LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
          WHERE sm.staff_id = $1
        `;
        const { rows: staffRows } = await query(staffSql, [numericId]);
        if (staffRows.length > 0) {
          staff = staffRows[0];
          targetStaffId = staff.staff_id;

          // Find linked user
          const userSql = `
            SELECT user_id, username, role, is_active, work_hours, last_login, created_at, dorm_type
            FROM tbl_users
            WHERE translate(TRIM(LOWER(full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER($1)), 'أإآة', 'اااه')
            LIMIT 1
          `;
          const { rows: userRows } = await query(userSql, [staff.full_name]);
          linkedUser = userRows.length > 0 ? userRows[0] : null;
        } else {
          // If not in tbl_staff_members, check tbl_users
          const { rows: userRows } = await query(
            `SELECT user_id, username, full_name, role, is_active, work_hours, last_login, created_at, dorm_type
             FROM tbl_users WHERE user_id = $1`,
            [numericId]
          );
          if (userRows.length > 0) {
            linkedUser = userRows[0];
            const { rows: smRows } = await query(
              `SELECT sm.*, t.team_name, sh.shift_name, sh.start_time, sh.end_time
               FROM tbl_staff_members sm
               LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
               LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
               WHERE translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER($1)), 'أإآة', 'اااه')
               LIMIT 1`,
              [linkedUser.full_name]
            );
            if (smRows.length > 0) {
              staff = smRows[0];
              targetStaffId = staff.staff_id;
            }
          }
        }
      } else {
        // String username lookup (e.g. 'afalqahtani')
        const { rows: userRows } = await query(
          `SELECT user_id, username, full_name, role, is_active, work_hours, last_login, created_at, dorm_type
           FROM tbl_users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
          [id]
        );
        if (userRows.length > 0) {
          linkedUser = userRows[0];
          const { rows: smRows } = await query(
            `SELECT sm.*, t.team_name, sh.shift_name, sh.start_time, sh.end_time
             FROM tbl_staff_members sm
             LEFT JOIN tbl_teams t ON sm.team_id = t.team_id
             LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
             WHERE translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER($1)), 'أإآة', 'اااه')
             LIMIT 1`,
            [linkedUser.full_name]
          );
          if (smRows.length > 0) {
            staff = smRows[0];
            targetStaffId = staff.staff_id;
          }
        }
      }
    }

    // If target is Dorm Manager, reject (executive account, not staff)
    if ((linkedUser && linkedUser.role === 'Dorm_Manager') || (staff && staff.team_role === 'مدير السكن')) {
      return res.status(404).json({ success: false, message: 'مدير السكن حساب إداري عام ولا يملك ملفاً شخصياً للحضور' });
    }

    // If neither staff nor user could be found, return 404
    if (!staff && !linkedUser) {
      return res.status(404).json({ success: false, message: 'الملف الشخصي غير موجود' });
    }

    // If no staff record exists in tbl_staff_members yet, synthesize one from linkedUser
    if (!staff && linkedUser) {
      staff = {
        staff_id: `user-${linkedUser.user_id}`,
        full_name: linkedUser.full_name,
        phone: null,
        team_id: null,
        team_name: 'كادر الإدارة والإشراف العام',
        team_role: getRoleArabicLabel(linkedUser.role),
        shift_name: linkedUser.work_hours || 'دوام إداري منتظم',
        start_time: null,
        end_time: null,
        dorm_type: linkedUser.dorm_type || 'both',
        is_active: linkedUser.is_active,
        created_at: linkedUser.created_at,
        is_system_account: true
      };
    }

    // Check dorm/gender permission (Dorm Manager and Technical Support are exempt from gender/dorm isolation)
    if (req.user && req.user.role !== 'Dorm_Manager' && req.user.role !== 'Technical_Support' && linkedUser?.role !== 'Dorm_Manager' && staff.team_role !== 'مدير السكن') {
      if (req.user.dorm_type && req.user.dorm_type !== 'both') {
        const dormToCheck = staff.dorm_type || (linkedUser && linkedUser.dorm_type);
        if (dormToCheck && dormToCheck !== 'both' && dormToCheck !== req.user.dorm_type) {
          return res.status(403).json({ success: false, message: 'غير مصرح لك بالاطلاع على هذا العضو' });
        }
      }
    }

    // Fetch attendance records if targetStaffId exists
    let history = [];
    if (targetStaffId) {
      const attendanceSql = `
        SELECT attendance_id, attendance_date, check_in_time, check_out_time, status
        FROM tbl_daily_attendance
        WHERE staff_id = $1
        ORDER BY attendance_date DESC
      `;
      const { rows: attRows } = await query(attendanceSql, [targetStaffId]);
      history = attRows;
    }

    // Calculate attendance metrics
    const totalDays = history.length;
    const presentDays = history.filter(r => r.status === 'Present').length;
    const lateDays = history.filter(r => r.status === 'Late').length;
    const absentDays = history.filter(r => r.status === 'Absent').length;

    const attendanceRate = totalDays > 0 ? Math.round(((presentDays + lateDays) / totalDays) * 100) : (staff.is_system_account ? 100 : 0);
    const punctualityRate = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : (staff.is_system_account ? 100 : 0);

    const metrics = {
      totalDays,
      presentDays,
      lateDays,
      absentDays,
      attendanceRate,
      punctualityRate
    };

    // Calculate operational stats if linkedUser exists
    let operationalStats = {
      violationsReported: 0,
      studentsRegistered: 0,
      maintenanceReported: 0
    };

    if (linkedUser && linkedUser.user_id) {
      try {
        const [violRes, studRes, maintRes] = await Promise.all([
          query('SELECT COUNT(*) FROM tbl_violations WHERE reported_by = $1', [linkedUser.user_id]),
          query('SELECT COUNT(*) FROM tbl_students WHERE registered_by = $1', [linkedUser.user_id]),
          query('SELECT COUNT(*) FROM tbl_maintenance_requests WHERE reported_by = $1', [linkedUser.user_id])
        ]);
        operationalStats = {
          violationsReported: parseInt(violRes.rows[0]?.count || 0, 10),
          studentsRegistered: parseInt(studRes.rows[0]?.count || 0, 10),
          maintenanceReported: parseInt(maintRes.rows[0]?.count || 0, 10)
        };
      } catch (statErr) {
        console.error('Error fetching operational stats:', statErr.message);
      }
    }

    res.json({
      success: true,
      data: {
        staff,
        user: linkedUser,
        metrics,
        history,
        operationalStats
      }
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getDailyAttendance,
  checkInEmployee,
  checkOutEmployee,
  checkInTeam,
  checkOutTeam,
  initDailyAttendance,
  getTeamAttendanceQR,
  scanAttendanceQR,
  
  // Shifts
  getAllShifts,
  createShift,
  updateShift,
  deleteShift,

  // Teams
  getAllTeams,
  createTeam,
  updateTeam,
  deleteTeam,

  // Staff Members
  getAllStaff,
  createStaff,
  updateStaff,
  deleteStaff,
  getStaffMemberDetails
};

