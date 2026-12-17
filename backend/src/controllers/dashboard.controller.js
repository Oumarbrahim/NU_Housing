/**
 * dashboard.controller.js
 * ─────────────────────────────────────────────────
 * Extracted from routes/index.js for maintainability.
 * Aggregated stats for the admin dashboard.
 * ─────────────────────────────────────────────────
 */

const { query } = require('../config/database');

// ── GET /api/dashboard/stats ─────────────────────
const getStats = async (req, res, next) => {
  try {
    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }

    const isFiltered = filterGender === 'male' || filterGender === 'female';
    const params = isFiltered ? [filterGender] : [];

    const studentsSql = isFiltered
      ? `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE is_active) AS active FROM tbl_students WHERE gender = $1`
      : `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE is_active) AS active FROM tbl_students`;

    const roomsSql = isFiltered
      ? `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE r.current_occupancy < r.max_capacity) AS available FROM tbl_rooms r JOIN tbl_apartments a ON r.apartment_id = a.apartment_id JOIN tbl_buildings b ON a.building_id = b.building_id WHERE LOWER(r.room_type) NOT IN ('storage', 'guest_storage', 'safe_deposit') AND b.gender = $1`
      : `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE current_occupancy < max_capacity) AS available FROM tbl_rooms WHERE LOWER(room_type) NOT IN ('storage', 'guest_storage', 'safe_deposit')`;

    let complaintsSql;
    let complaintsParams = [];
    const userRole = req.user?.role;
    const userId = req.user?.userId || req.user?.id;

    const isManager = ['Dorm_Manager', 'Admin', 'SuperAdmin', 'Technical_Support'].includes(userRole);
    const isGeneralSupervisor = ['General_Supervisor', 'Supervisor'].includes(userRole);
    const isTeamLeader = ['Team_Leader', 'Supervisor_Team_Leader'].includes(userRole);
    const isTeamMember = ['Team_Member', 'Cleanliness_Officer', 'Maintenance_Officer', 'Supervisor_Cleanliness', 'Supervisor_Maintenance'].includes(userRole);
    const isTeamPersonnel = isTeamLeader || isTeamMember || (!isManager && !isGeneralSupervisor);

    if (isTeamPersonnel) {
      complaintsSql = `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE c.status = 'Pending') AS pending 
                       FROM tbl_complaints c 
                       WHERE c.assigned_to IS NULL 
                          OR c.assigned_to = $1 
                          OR c.assigned_to IN (
                            SELECT u_mem.user_id 
                            FROM tbl_users u_lead
                            LEFT JOIN tbl_staff_members sm_lead ON translate(TRIM(LOWER(sm_lead.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u_lead.full_name)), 'أإآة', 'اااه')
                            JOIN tbl_users u_mem ON 1=1
                            LEFT JOIN tbl_staff_members sm_mem ON translate(TRIM(LOWER(sm_mem.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u_mem.full_name)), 'أإآة', 'اااه')
                            WHERE u_lead.user_id = $1
                              AND COALESCE(u_lead.team_id, sm_lead.team_id) IS NOT NULL
                              AND COALESCE(u_mem.team_id, sm_mem.team_id) = COALESCE(u_lead.team_id, sm_lead.team_id)
                          )
                          OR c.assigned_to IN (
                            SELECT sm_mem.staff_id 
                            FROM tbl_users u_lead
                            LEFT JOIN tbl_staff_members sm_lead ON translate(TRIM(LOWER(sm_lead.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u_lead.full_name)), 'أإآة', 'اااه')
                            JOIN tbl_staff_members sm_mem ON 1=1
                            WHERE u_lead.user_id = $1
                              AND COALESCE(u_lead.team_id, sm_lead.team_id) IS NOT NULL
                              AND sm_mem.team_id = COALESCE(u_lead.team_id, sm_lead.team_id)
                          )`;
      complaintsParams = [userId];
    } else if (isFiltered) {
      complaintsSql = `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE c.status = 'Pending') AS pending FROM tbl_complaints c LEFT JOIN tbl_students s ON c.student_id = s.student_id WHERE (s.gender = $1 OR s.gender IS NULL)`;
      complaintsParams = [filterGender];
    } else {
      complaintsSql = `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status = 'Pending') AS pending FROM tbl_complaints`;
      complaintsParams = [];
    }

    const scansSql = isFiltered
      ? `SELECT COUNT(*) AS today FROM tbl_gate_scans gs JOIN tbl_students s ON gs.student_id = s.student_id WHERE gs.scanned_at > NOW() - INTERVAL '24 hours' AND s.gender = $1`
      : `SELECT COUNT(*) AS today FROM tbl_gate_scans WHERE scanned_at > NOW() - INTERVAL '24 hours'`;

    const categorySql = isFiltered
      ? `SELECT COUNT(*) FILTER (WHERE is_active AND student_category = 'Saudi') AS saudi_count, COUNT(*) FILTER (WHERE is_active AND student_category = 'Scholarship_Internal') AS scholarship_internal_count, COUNT(*) FILTER (WHERE is_active AND student_category = 'Scholarship_External') AS scholarship_external_count FROM tbl_students WHERE gender = $1`
      : `SELECT COUNT(*) FILTER (WHERE is_active AND student_category = 'Saudi') AS saudi_count, COUNT(*) FILTER (WHERE is_active AND student_category = 'Scholarship_Internal') AS scholarship_internal_count, COUNT(*) FILTER (WHERE is_active AND student_category = 'Scholarship_External') AS scholarship_external_count FROM tbl_students`;

    // Accurate Gate Presence Stats (Inside Dorm vs Outside Dorm)
    const gatePresenceSql = isFiltered
      ? `SELECT 
            COUNT(*) FILTER (WHERE is_active = TRUE) AS total_active,
            COUNT(*) FILTER (WHERE is_active = TRUE AND in_dorm = TRUE) AS inside_dorm,
            COUNT(*) FILTER (WHERE is_active = TRUE AND in_dorm = FALSE) AS outside_dorm
         FROM tbl_students WHERE gender = $1`
      : `SELECT 
            COUNT(*) FILTER (WHERE is_active = TRUE) AS total_active,
            COUNT(*) FILTER (WHERE is_active = TRUE AND in_dorm = TRUE) AS inside_dorm,
            COUNT(*) FILTER (WHERE is_active = TRUE AND in_dorm = FALSE) AS outside_dorm
         FROM tbl_students`;

    // Today's Gate Exits and Entries Movements
    const gateTodaySql = isFiltered
      ? `SELECT 
            COUNT(*) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS today_exits,
            COUNT(*) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS today_entries,
            COUNT(*) FILTER (WHERE gs.result = 'DENIED') AS today_denied,
            COUNT(DISTINCT gs.student_id) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS unique_students_exited_today
         FROM tbl_gate_scans gs
         JOIN tbl_students s ON gs.student_id = s.student_id
         WHERE gs.scanned_at >= CURRENT_DATE AND s.gender = $1`
      : `SELECT 
            COUNT(*) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS today_exits,
            COUNT(*) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS today_entries,
            COUNT(*) FILTER (WHERE gs.result = 'DENIED') AS today_denied,
            COUNT(DISTINCT gs.student_id) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS unique_students_exited_today
         FROM tbl_gate_scans gs
         WHERE gs.scanned_at >= CURRENT_DATE`;

    const [students, rooms, complaints, scans, activePeriod, categoryCounts, gatePresence, gateToday] = await Promise.all([
      query(studentsSql, params),
      query(roomsSql, params),
      query(complaintsSql, complaintsParams),
      query(scansSql, params),
      query(`SELECT academic_year, semester FROM tbl_renewal_periods WHERE is_open = TRUE LIMIT 1`),
      query(categorySql, params),
      query(gatePresenceSql, params),
      query(gateTodaySql, params)
    ]);

    let teamInfo = null;

    if (req.user && req.user.role !== 'Dorm_Manager' && req.user.role !== 'Technical_Support') {
      const { rows: staffRows } = await query(
        `SELECT s.staff_id, s.team_id, t.team_name, sh.shift_name, sh.start_time, sh.end_time
         FROM tbl_staff_members s
         JOIN tbl_users u ON u.user_id = $1
         LEFT JOIN tbl_teams t ON s.team_id = t.team_id
         LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
         WHERE translate(TRIM(LOWER(s.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه') AND s.is_active = TRUE
         LIMIT 1`,
        [req.user.userId]
      );

      if (staffRows.length > 0 && staffRows[0].team_id) {
        const teamId = staffRows[0].team_id;
        const { rows: memberRows } = await query(
          `SELECT sm.staff_id, sm.full_name, sm.phone, sm.team_role, u.user_id, u.role
           FROM tbl_staff_members sm
           LEFT JOIN tbl_users u ON translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')
           WHERE sm.team_id = $1 AND sm.is_active = TRUE
           ORDER BY sm.full_name`,
          [teamId]
        );

        teamInfo = {
          teamId,
          teamName: staffRows[0].team_name,
          shiftName: staffRows[0].shift_name,
          startTime: staffRows[0].start_time,
          endTime: staffRows[0].end_time,
          members: memberRows
        };
      }
    }

    // Fetch last 7 days of gate scans grouped by date with exits, entries, and results
    const gateActivitySql = isFiltered
      ? `SELECT 
           DATE(gs.scanned_at) AS scan_date,
           COUNT(*) FILTER (WHERE gs.result = 'GRANTED') AS allowed,
           COUNT(*) FILTER (WHERE gs.result = 'DENIED') AS denied,
           COUNT(*) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS exits,
           COUNT(*) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS entries
         FROM tbl_gate_scans gs
         JOIN tbl_students s ON gs.student_id = s.student_id
         WHERE gs.scanned_at >= NOW() - INTERVAL '7 days' AND s.gender = $1
         GROUP BY DATE(gs.scanned_at)
         ORDER BY scan_date ASC`
      : `SELECT 
           DATE(scanned_at) AS scan_date,
           COUNT(*) FILTER (WHERE result = 'GRANTED') AS allowed,
           COUNT(*) FILTER (WHERE result = 'DENIED') AS denied,
           COUNT(*) FILTER (WHERE action_type = 'OUT' AND result = 'GRANTED') AS exits,
           COUNT(*) FILTER (WHERE action_type = 'IN' AND result = 'GRANTED') AS entries
         FROM tbl_gate_scans
         WHERE scanned_at >= NOW() - INTERVAL '7 days'
         GROUP BY DATE(scanned_at)
         ORDER BY scan_date ASC`;

    const gateActivityRes = await query(gateActivitySql, params);

    // Generate last 7 days array
    const last7Days = [];
    const arabicDays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toLocaleDateString('en-CA'); // YYYY-MM-DD format
      const dayName = arabicDays[d.getDay()];
      last7Days.push({
        date: dateStr,
        dayName,
        allowed: 0,
        denied: 0,
        exits: 0,
        entries: 0
      });
    }

    // Merge database query results into last7Days
    gateActivityRes.rows.forEach(row => {
      const rowDateStr = new Date(row.scan_date).toLocaleDateString('en-CA');
      const target = last7Days.find(day => day.date === rowDateStr);
      if (target) {
        target.allowed = parseInt(row.allowed, 10) || 0;
        target.denied = parseInt(row.denied, 10) || 0;
        target.exits = parseInt(row.exits, 10) || 0;
        target.entries = parseInt(row.entries, 10) || 0;
      }
    });

    const presRow = gatePresence.rows[0] || { total_active: 0, inside_dorm: 0, outside_dorm: 0 };
    const movRow = gateToday.rows[0] || { today_exits: 0, today_entries: 0, today_denied: 0, unique_students_exited_today: 0 };
    const totalAct = parseInt(presRow.total_active, 10) || 0;
    const inDorm = parseInt(presRow.inside_dorm, 10) || 0;
    const outDorm = parseInt(presRow.outside_dorm, 10) || 0;

    res.json({
      success: true,
      data: {
        students:   students.rows[0],
        rooms:      rooms.rows[0],
        complaints: complaints.rows[0],
        scansToday: scans.rows[0].today,
        activePeriod: activePeriod.rows[0] || null,
        teamInfo,
        gateActivity: last7Days,
        studentCategoryCounts: categoryCounts.rows[0],
        gateStats: {
          totalActive: totalAct,
          insideDorm: inDorm,
          outsideDorm: outDorm,
          presenceRate: totalAct > 0 ? Math.round((inDorm / totalAct) * 100) : 0,
          outsideRate: totalAct > 0 ? Math.round((outDorm / totalAct) * 100) : 0,
          todayExits: parseInt(movRow.today_exits, 10) || 0,
          todayEntries: parseInt(movRow.today_entries, 10) || 0,
          todayDenied: parseInt(movRow.today_denied, 10) || 0,
          uniqueStudentsExitedToday: parseInt(movRow.unique_students_exited_today, 10) || 0
        }
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { getStats };
