const { query } = require('../config/database');
const { logAudit } = require('../utils/auditLogger');

let schemaEnsured = false;
const ensureComplaintColumns = async () => {
  if (schemaEnsured) return;
  try {
    await query(`
      ALTER TABLE tbl_complaints
      ADD COLUMN IF NOT EXISTS room_id            INT REFERENCES tbl_rooms(room_id),
      ADD COLUMN IF NOT EXISTS assigned_to        INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS assigned_team_id   INT REFERENCES tbl_teams(team_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS transaction_number VARCHAR(100),
      ADD COLUMN IF NOT EXISTS enjaz_submitted_by INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS enjaz_submitted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS notes              TEXT;

      ALTER TABLE tbl_maintenance_requests
      ADD COLUMN IF NOT EXISTS assigned_to        INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS assigned_team_id   INT REFERENCES tbl_teams(team_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS enjaz_submitted_by INT REFERENCES tbl_users(user_id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS enjaz_submitted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS notes              TEXT;
    `);
    schemaEnsured = true;
  } catch (err) {
    console.warn('[complaints.controller] ensureComplaintColumns warning:', err.message);
  }
};

/**
 * Helper to find the Morning Shift Team (8:00 AM - 15:00 PM / 3:00 PM)
 * responsible for following up maintenance requests with maintenance engineers.
 */
const findMorningFollowUpTeam = async (dormType = null) => {
  try {
    const { rows } = await query(
      `SELECT t.team_id, t.team_name, t.dorm_type, sh.shift_id, sh.shift_name, sh.start_time, sh.end_time
       FROM tbl_teams t
       JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
       WHERE (
         (EXTRACT(HOUR FROM sh.start_time) = 8 AND EXTRACT(HOUR FROM sh.end_time) BETWEEN 14 AND 16)
         OR sh.shift_name ILIKE '%صباح%'
         OR (EXTRACT(HOUR FROM sh.start_time) BETWEEN 7 AND 9 AND EXTRACT(HOUR FROM sh.end_time) BETWEEN 14 AND 17)
       )
       AND ($1::varchar IS NULL OR $1 = 'both' OR t.dorm_type = $1 OR t.dorm_type = 'both' OR t.dorm_type IS NULL)
       ORDER BY
         CASE WHEN EXTRACT(HOUR FROM sh.start_time) = 8 AND EXTRACT(HOUR FROM sh.end_time) = 15 THEN 1
              WHEN EXTRACT(HOUR FROM sh.start_time) = 8 THEN 2
              ELSE 3 END,
         CASE WHEN $1 IS NOT NULL AND t.dorm_type = $1 THEN 1 ELSE 2 END,
         t.team_id ASC
       LIMIT 1`,
      [dormType || null]
    );
    return rows[0] || null;
  } catch (err) {
    console.warn('[findMorningFollowUpTeam] error:', err.message);
    return null;
  }
};

/**
 * Helper to get the team and shift info of a user (leader or member)
 */
const getUserTeam = async (userId) => {
  if (!userId) return null;
  const { rows } = await query(
    `SELECT COALESCE(u.team_id, sm.team_id) AS team_id,
            t.team_name,
            sh.shift_id,
            sh.shift_name,
            sh.start_time,
            sh.end_time,
            CASE WHEN (
              (EXTRACT(HOUR FROM sh.start_time) = 8 AND EXTRACT(HOUR FROM sh.end_time) BETWEEN 14 AND 16)
              OR sh.shift_name ILIKE '%صباح%'
              OR (EXTRACT(HOUR FROM sh.start_time) BETWEEN 7 AND 9 AND EXTRACT(HOUR FROM sh.end_time) BETWEEN 14 AND 17)
            ) THEN TRUE ELSE FALSE END AS is_morning_team
     FROM tbl_users u
     LEFT JOIN tbl_staff_members sm 
       ON (translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه') OR sm.phone = u.username)
       AND sm.is_active = TRUE
     LEFT JOIN tbl_teams t ON t.team_id = COALESCE(u.team_id, sm.team_id)
     LEFT JOIN tbl_roster_shifts sh ON sh.shift_id = t.shift_id
     WHERE u.user_id = $1
     LIMIT 1`,
    [userId]
  );
  return rows.length > 0 && rows[0].team_id ? rows[0] : null;
};

/**
 * Check if target user is in a given team
 */
const isUserInTeam = async (targetUserId, teamId) => {
  if (!targetUserId || !teamId) return false;
  const { rows } = await query(
    `SELECT u.user_id
     FROM tbl_users u
     LEFT JOIN tbl_staff_members sm 
       ON translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')
     WHERE u.user_id = $1 AND COALESCE(u.team_id, sm.team_id) = $2
     LIMIT 1`,
    [targetUserId, teamId]
  );
  return rows.length > 0;
};

// GET /api/complaints
const getAll = async (req, res, next) => {
  try {
    await ensureComplaintColumns();

    const { status, priority, page = 1, limit = 50 } = req.query;
    const safeLimit = Math.min(parseInt(limit, 10) || 50, 200);
    const offset = ((parseInt(page, 10) || 1) - 1) * safeLimit;
    const conditions = [];
    const params = [];
    let i = 1;

    if (status) {
      conditions.push(`c.status = $${i}`);
      params.push(status);
      i++;
    }
    if (priority) {
      conditions.push(`c.priority = $${i}`);
      params.push(priority);
      i++;
    }

    const userRole = req.user?.role;
    const userId = req.user?.userId || req.user?.user_id || req.user?.id;

    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }
    if (filterGender === 'male' || filterGender === 'female') {
      conditions.push(`(LOWER(s.gender) = LOWER($${i}) OR s.gender IS NULL)`);
      params.push(filterGender);
      i++;
    }

    // Role-based & Shift-based workflow visibility:
    // 1. مدير السكن والمشرف العام والدعم الفني: يرون جميع الطلبات
    // 2. قادة الفرق (Team_Leader): يظهر لهم أي بلاغ يرفعه الطالب ليرفعوه في منصة إنجاز ويضعوا رقم المعاملة
    // 3. الفريق الذي يداوم من الساعة 8ص - 15م (أعضاء وقائد الفريق ومسؤولو الصيانة): تظهر لهم جميع الطلبات التي تم وضع رقم معاملة إنجاز لها لمتابعتها مع مهندسي الصيانة
    // 4. أعضاء الفرق في الفترات الأخرى: يرون الطلبات المسندة إليهم أو لفريقهم
    const isManager = ['Dorm_Manager', 'Admin', 'SuperAdmin', 'Technical_Support'].includes(userRole);
    const isGeneralSupervisor = ['General_Supervisor', 'Supervisor'].includes(userRole);
    const isTeamLeader = ['Team_Leader', 'Supervisor_Team_Leader'].includes(userRole);
    const isMaintenanceOfficer = ['Maintenance_Officer', 'Supervisor_Maintenance'].includes(userRole);

    if (!isManager && !isGeneralSupervisor && !isTeamLeader && !isMaintenanceOfficer) {
      const userTeam = await getUserTeam(userId);
      const isMorningShiftMember = Boolean(userTeam?.is_morning_team);

      if (isMorningShiftMember) {
        // عضو في فريق الفترة الصباحية (8ص - 15م): يرى جميع البلاغات التي لها رقم معاملة في منصة إنجاز + المعينة لفريقه أو له
        conditions.push(`(
          (c.transaction_number IS NOT NULL AND TRIM(c.transaction_number) <> '')
          OR c.assigned_team_id = $${i}
          OR c.assigned_to = $${i + 1}
        )`);
        params.push(userTeam.team_id, userId);
        i += 2;
      } else {
        // عضو في فريق فترة أخرى: يرى البلاغات المسندة له أو لفريقه
        conditions.push(`(
          c.assigned_to = $${i}
          OR (c.assigned_team_id IS NOT NULL AND c.assigned_team_id = $${i + 1})
        )`);
        params.push(userId, userTeam?.team_id || -1);
        i += 2;
      }
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await query(
      `SELECT c.*, 
              s.full_name AS student_name, 
              s.room_number AS student_room,
              s.apartment_number AS student_apartment,
              s.university_id AS student_university_id,
              s.phone AS student_phone,
              b.name AS building_name,
              r.room_number AS complaint_room, 
              u.full_name AS assignee_name,
              u.role AS assignee_role,
              u_enjaz.full_name AS enjaz_submitted_by_name,
              COALESCE(t_assigned.team_name, t.team_name) AS assignee_team,
              sh_assigned.shift_name AS assigned_shift_name,
              sh_assigned.start_time AS assigned_shift_start,
              sh_assigned.end_time AS assigned_shift_end
       FROM tbl_complaints c
       LEFT JOIN tbl_students s ON s.student_id = c.student_id
       LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
       LEFT JOIN tbl_rooms    r ON r.room_id    = c.room_id
       LEFT JOIN tbl_users    u ON u.user_id    = c.assigned_to
       LEFT JOIN tbl_users    u_enjaz ON u_enjaz.user_id = c.enjaz_submitted_by
       LEFT JOIN tbl_staff_members sm ON translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')
       LEFT JOIN tbl_teams t ON COALESCE(u.team_id, sm.team_id) = t.team_id
       LEFT JOIN tbl_teams t_assigned ON t_assigned.team_id = c.assigned_team_id
       LEFT JOIN tbl_roster_shifts sh_assigned ON sh_assigned.shift_id = t_assigned.shift_id
       ${where}
       ORDER BY
         CASE WHEN c.transaction_number IS NULL OR TRIM(c.transaction_number) = '' THEN 0 ELSE 1 END,
         CASE c.priority WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END,
         c.created_at DESC
       LIMIT $${i} OFFSET $${i + 1}`,
      [...params, safeLimit, offset]
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

// GET /api/complaints/assignees
// جلب قائمة أعضاء الفريق والمشرفين المؤهلين لمتابعة طلبات الصيانة (مع إبراز فريق الفترة الصباحية 8ص - 15م)
const getAssignees = async (req, res, next) => {
  try {
    await ensureComplaintColumns();
    const userRole = req.user?.role;
    const userId = req.user?.userId || req.user?.id;
    const dormType = req.user?.dorm_type;

    const userTeam = await getUserTeam(userId);
    const morningTeam = await findMorningFollowUpTeam(dormType);

    // إرجاع أعضاء فريق الفترة الصباحية (8ص - 15م) + أعضاء فريق المستخدم الحالي
    let sql = `
      SELECT u.user_id, u.username, u.full_name, u.role, u.dorm_type,
             sm.staff_id, COALESCE(u.team_id, sm.team_id) AS team_id, 
             t.team_name, sm.team_role, sm.phone,
             sh.shift_name, sh.start_time, sh.end_time,
             CASE WHEN (
               (EXTRACT(HOUR FROM sh.start_time) = 8 AND EXTRACT(HOUR FROM sh.end_time) BETWEEN 14 AND 16)
               OR sh.shift_name ILIKE '%صباح%'
             ) THEN TRUE ELSE FALSE END AS is_morning_team
      FROM tbl_users u
      LEFT JOIN tbl_staff_members sm 
        ON translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')
      LEFT JOIN tbl_teams t ON t.team_id = COALESCE(u.team_id, sm.team_id)
      LEFT JOIN tbl_roster_shifts sh ON sh.shift_id = t.shift_id
      WHERE u.is_active = TRUE
        AND u.role IN ('Team_Member', 'Team_Leader', 'Supervisor_Team_Leader', 'Maintenance_Officer', 'Cleanliness_Officer', 'General_Supervisor', 'Supervisor')
    `;
    const params = [];
    let pIdx = 1;

    if (dormType && dormType !== 'both') {
      sql += ` AND (u.dorm_type = $${pIdx} OR u.dorm_type = 'both' OR u.dorm_type IS NULL)`;
      params.push(dormType);
      pIdx++;
    }

    // If team personnel, show morning follow-up team (8ص - 15م) AND their own team
    if (['Team_Leader', 'Supervisor_Team_Leader', 'Team_Member', 'Cleanliness_Officer', 'Maintenance_Officer', 'Supervisor_Cleanliness', 'Supervisor_Maintenance'].includes(userRole)) {
      const allowedTeamIds = [userTeam?.team_id, morningTeam?.team_id].filter(Boolean);
      if (allowedTeamIds.length > 0) {
        sql += ` AND COALESCE(u.team_id, sm.team_id) = ANY($${pIdx}::int[])`;
        params.push(allowedTeamIds);
        pIdx++;
      }
    }

    sql += `
      ORDER BY
        CASE WHEN (EXTRACT(HOUR FROM sh.start_time) = 8 AND EXTRACT(HOUR FROM sh.end_time) BETWEEN 14 AND 16) THEN 0 ELSE 1 END,
        t.team_name ASC NULLS LAST,
        u.full_name ASC
    `;

    const { rows } = await query(sql, params);
    res.json({
      success: true,
      data: rows,
      teamName: userTeam?.team_name || null,
      morningTeamName: morningTeam?.team_name || 'فريق الفترة الصباحية (8ص - 15م)',
      morningTeamId: morningTeam?.team_id || null,
      isMorningTeamUser: Boolean(userTeam?.is_morning_team)
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/complaints
const create = async (req, res, next) => {
  try {
    await ensureComplaintColumns();
    const { student_id, room_id, category, description, priority } = req.body;

    const { rows } = await query(
      `INSERT INTO tbl_complaints (student_id, room_id, category, description, priority, status)
       VALUES ($1, $2, $3, $4, $5, 'Pending')
       RETURNING *`,
      [student_id, room_id || null, category, description, priority || 'Medium']
    );

    const complaint = rows[0];

    // Fetch student & building info for notification to Team Leaders
    try {
      const { rows: stRows } = await query(
        `SELECT s.full_name, s.room_number, s.apartment_number, b.name AS building_name
         FROM tbl_students s
         LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
         WHERE s.student_id = $1`,
        [student_id]
      );
      const st = stRows[0] || {};
      const locText = [
        st.building_name,
        st.apartment_number ? `شقة ${st.apartment_number}` : null,
        st.room_number ? `غرفة ${st.room_number}` : null
      ].filter(Boolean).join(' - ') || 'السكن الطلابي';

      const notifTitle = `🔧 بلاغ صيانة جديد من طالب (بانتظار الرفع في منصة إنجاز)`;
      const notifMsg = `رفع الطالب (${st.full_name || 'طالب'}) بلاغ صيانة في (${locText}): "${description}". يرجى من قائد الفريق رفع البلاغ في منصة إنجاز وإدخال رقم المعاملة.`;

      const targetRoles = ['Team_Leader', 'Dorm_Manager', 'General_Supervisor'];
      for (const role of targetRoles) {
        await query(
          `INSERT INTO tbl_notifications (target_role, title, message, type, data)
           VALUES ($1, $2, $3, 'maintenance_new_complaint', $4)`,
          [
            role,
            notifTitle,
            notifMsg,
            JSON.stringify({
              complaint_id: complaint.complaint_id,
              student_name: st.full_name,
              location: locText,
              category,
              description
            })
          ]
        );
      }
    } catch (notifErr) {
      console.warn('[complaints.create] notification warning:', notifErr.message);
    }

    await logAudit({
      userId: req.user?.userId || req.user?.user_id || req.user?.id || 1,
      action: 'COMPLAINT_CREATED',
      targetTable: 'tbl_complaints',
      targetId: complaint.complaint_id,
      newValue: complaint,
      ipAddress: req.ip,
    });

    res.status(201).json({ success: true, message: 'تم تسجيل بلاغ الصيانة وإشعار قادة الفرق لرفعه في منصة إنجاز', data: complaint });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/complaints/:id/status
const updateStatus = async (req, res, next) => {
  try {
    await ensureComplaintColumns();
    const { id } = req.params;
    const { status, notes, assigned_to, transaction_number } = req.body;
    const userId = req.user?.userId || req.user?.id;

    // Check existing complaint with student gender
    const { rows: existing } = await query(
      `SELECT c.*, s.gender AS student_gender, s.full_name AS student_name, s.room_number AS student_room, b.name AS building_name
       FROM tbl_complaints c
       LEFT JOIN tbl_students s ON s.student_id = c.student_id
       LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
       WHERE c.complaint_id = $1`,
      [id]
    );
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'البلاغ غير موجود' });
    }
    const currentComplaint = existing[0];

    // Handle Enjaz Transaction Number input from Team Leader
    const incomingTransNum = transaction_number !== undefined && transaction_number !== null
      ? String(transaction_number).trim()
      : undefined;

    const finalTransNum = incomingTransNum !== undefined
      ? (incomingTransNum || null)
      : currentComplaint.transaction_number;

    const isNewEnjazNum = Boolean(finalTransNum && finalTransNum !== currentComplaint.transaction_number);

    let finalEnjazBy = currentComplaint.enjaz_submitted_by;
    let finalEnjazAt = currentComplaint.enjaz_submitted_at;
    let finalAssignedTeamId = currentComplaint.assigned_team_id;
    let morningTeamInfo = null;

    if (finalTransNum) {
      if (!finalEnjazBy || isNewEnjazNum) {
        finalEnjazBy = userId;
        finalEnjazAt = new Date().toISOString();
      }
      // Route automatically to the Morning Shift Team (8:00 AM - 15:00 PM) for engineer follow-up
      morningTeamInfo = await findMorningFollowUpTeam(currentComplaint.student_gender || req.user?.dorm_type);
      if (morningTeamInfo && !finalAssignedTeamId) {
        finalAssignedTeamId = morningTeamInfo.team_id;
      }
    }

    let finalStatus = status || currentComplaint.status;
    let finalAssignedTo = currentComplaint.assigned_to;

    if (assigned_to !== undefined && assigned_to !== null && assigned_to !== '') {
      finalAssignedTo = parseInt(assigned_to, 10);
    } else if (assigned_to === null || assigned_to === '') {
      finalAssignedTo = null;
    }

    // When Enjaz transaction number is entered (or member is assigned) while status is Pending, move to In Progress
    if (finalStatus === 'Pending' && (finalTransNum || finalAssignedTo) && (!status || status === 'Pending')) {
      finalStatus = 'In Progress';
    }

    const isResolved = finalStatus === 'Resolved';
    const resolved_at = isResolved ? 'NOW()' : (finalStatus === 'Closed' ? 'NOW()' : 'NULL');
    const resolved_by = isResolved ? userId : (currentComplaint.resolved_by || null);

    const { rows } = await query(
      `UPDATE tbl_complaints
       SET status             = $1,
           notes              = COALESCE($2, notes),
           assigned_to        = $3,
           assigned_team_id   = $4,
           transaction_number = $5,
           enjaz_submitted_by = $6,
           enjaz_submitted_at = $7,
           resolved_by        = $8,
           resolved_at        = ${resolved_at}
       WHERE complaint_id = $9
       RETURNING *`,
      [
        finalStatus,
        notes !== undefined ? notes.trim() : currentComplaint.notes,
        finalAssignedTo,
        finalAssignedTeamId,
        finalTransNum,
        finalEnjazBy,
        finalEnjazAt,
        resolved_by,
        id
      ]
    );

    // If a new Enjaz transaction number was recorded, notify the 8:00 AM - 15:00 PM team & management
    if (isNewEnjazNum) {
      try {
        const teamLabel = morningTeamInfo
          ? `${morningTeamInfo.team_name} (دوام 8ص - 15م)`
          : 'الفريق المناوب (8ص - 15م)';
        const locLabel = [
          currentComplaint.building_name,
          currentComplaint.student_room ? `غرفة ${currentComplaint.student_room}` : null
        ].filter(Boolean).join(' - ') || 'السكن';

        const notifTitle = `🏛️ معاملة إنجاز رقم (#${finalTransNum}) للمتابعة مع مهندسي الصيانة`;
        const notifMsg = `تم رفع بلاغ الصيانة (${locLabel}) في منصة إنجاز برقم المعاملة (${finalTransNum}) وتحويله إلى ${teamLabel} لمتابعته مع مهندسي الصيانة.`;

        const targetRoles = ['Team_Member', 'Team_Leader', 'Maintenance_Officer', 'Dorm_Manager', 'General_Supervisor'];
        for (const r of targetRoles) {
          await query(
            `INSERT INTO tbl_notifications (target_role, title, message, type, data)
             VALUES ($1, $2, $3, 'enjaz_assigned_morning_team', $4)`,
            [
              r,
              notifTitle,
              notifMsg,
              JSON.stringify({
                complaint_id: rows[0].complaint_id,
                transaction_number: finalTransNum,
                assigned_team_id: finalAssignedTeamId,
                team_name: teamLabel
              })
            ]
          );
        }
      } catch (notifErr) {
        console.warn('[complaints.updateStatus] notification warning:', notifErr.message);
      }
    }

    await logAudit({
      userId,
      action: 'COMPLAINT_STATUS_CHANGED',
      targetTable: 'tbl_complaints',
      targetId: parseInt(id, 10),
      newValue: {
        status: finalStatus,
        transaction_number: finalTransNum,
        assigned_to: finalAssignedTo,
        assigned_team_id: finalAssignedTeamId,
        notes
      },
      ipAddress: req.ip,
    });

    const msg = isNewEnjazNum
      ? `تم حفظ رقم المعاملة من منصة إنجاز (${finalTransNum}) وتحويل الطلب إلى فريق الدوام الصباحي (8ص - 15م) لمتابعته مع مهندسي الصيانة`
      : 'تم تحديث بيانات ومتابعة بلاغ الصيانة بنجاح';

    res.json({ success: true, message: msg, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

module.exports = { getAll, getAssignees, create, updateStatus, findMorningFollowUpTeam, getUserTeam, ensureComplaintColumns };
