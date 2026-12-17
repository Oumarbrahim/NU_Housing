const jwt     = require('jsonwebtoken');
const { query } = require('../config/database');

const QRCode = require('qrcode');

const normalizeArabicDigits = (str) => {
  if (str === null || str === undefined) return '';
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(str).replace(/[٠-٩]/g, (d) => arabicDigits.indexOf(d)).trim();
};

const STUDENT_FIELDS_SELECT = `
  s.student_id, s.full_name, s.photo_url, s.student_image_url, s.room_number,
  s.apartment_number, s.major, s.level, s.nationality,
  s.is_active, s.qr_token, s.payment_status, s.gender, s.university_id, s.national_id,
  s.in_dorm, s.check_in_date,
  b.name AS building_name,
  (SELECT COUNT(*) FROM tbl_violations WHERE student_id = s.student_id AND status != 'Closed') AS active_violations_count
`;

const formatStudentData = async (student, nextInDormState) => {
  if (!student) return null;
  let qrPreview = null;
  try {
    const qrPayload = student.qr_token || String(student.university_id || student.student_id || '');
    if (qrPayload) {
      qrPreview = await QRCode.toDataURL(qrPayload, {
        errorCorrectionLevel: 'M',
        width: 320,
        margin: 1,
        color: { dark: '#000000', light: '#ffffff' }
      });
    }
  } catch (err) {
    // Ignore QR generation failure
  }

  return {
    id: student.student_id,
    student_id: student.student_id,
    universityId: student.university_id,
    university_id: student.university_id,
    nationalId: student.national_id,
    national_id: student.national_id,
    fullName: student.full_name,
    full_name: student.full_name,
    photoUrl: student.photo_url || student.student_image_url || null,
    photo_url: student.photo_url || student.student_image_url || null,
    studentImageUrl: student.student_image_url || student.photo_url || null,
    student_image_url: student.student_image_url || student.photo_url || null,
    room: student.room_number,
    room_number: student.room_number,
    apartment: student.apartment_number,
    apartment_number: student.apartment_number,
    building: student.building_name,
    building_name: student.building_name,
    major: student.major,
    level: student.level,
    nationality: student.nationality,
    gender: student.gender,
    isActive: student.is_active,
    is_active: student.is_active,
    paymentStatus: student.payment_status,
    payment_status: student.payment_status,
    checkInDate: student.check_in_date,
    check_in_date: student.check_in_date,
    qrPreview,
    qr_preview: qrPreview,
    inDorm: nextInDormState !== undefined ? nextInDormState : student.in_dorm,
    in_dorm: nextInDormState !== undefined ? nextInDormState : student.in_dorm,
  };
};

// ── POST /api/gate/scan ──────────────────────────────────────
// Called by the Guard PWA / App every time a QR/Barcode is scanned.
// Must respond in < 150ms as per NFR.
const scan = async (req, res, next) => {
  const startTime = Date.now();

  try {
    const { mode = 'toggle' } = req.body;
    const rawToken = String(req.body.qr_token || req.body.token || req.body.barcode || req.body.university_id || '').trim();
    // Strip control characters, quotes, asterisks, brackets, newlines
    const cleanToken = rawToken.replace(/^[\x00-\x1F"'*$\s]+/, '').replace(/[\x00-\x1F"'*$\r\n\s]+$/, '');
    const qr_token = cleanToken;

    if (!cleanToken) {
      return res.status(400).json({ success: false, result: 'DENIED', reason: 'MISSING_TOKEN', message: 'لم يتم استلام رمز البطاقة' });
    }

    // 1. Try to verify JWT signature & expiry
    let decoded;
    let student = null;
    let isJwt = false;
    try {
      decoded = jwt.verify(cleanToken, process.env.QR_SECRET);
      isJwt = true;
    } catch (jwtErr) {
      // Fallback: This might be a physical card barcode containing university_id or national_id
    }

    if (isJwt && decoded && decoded.sub) {
      // 2. Fetch student from DB with multi-tier check data using decoded student_id
      const { rows } = await query(
        `SELECT ${STUDENT_FIELDS_SELECT}
         FROM tbl_students s
         LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
         WHERE s.student_id = $1`,
        [decoded.sub]
      );
      if (rows.length > 0) {
        student = rows[0];
      }
    }

    // Fallback: If not JWT or student not found by JWT, check if the token matches university_id or national_id directly
    if (!student) {
      const normalizedToken = normalizeArabicDigits(cleanToken);
      const { rows } = await query(
        `SELECT ${STUDENT_FIELDS_SELECT}
         FROM tbl_students s
         LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
         WHERE TRIM(s.university_id) = $1 OR TRIM(s.university_id) = $2 
            OR TRIM(s.national_id) = $1 OR TRIM(s.national_id) = $2 
            OR s.qr_token = $1 OR (CAST(s.student_id AS VARCHAR) = $1) OR (CAST(s.student_id AS VARCHAR) = $2)`,
        [cleanToken, normalizedToken]
      );
      if (rows.length > 0) {
        student = rows[0];
        isJwt = false; // Bypasses the token revocation check
      }
    }

    if (!student) {
      await recordScan({ qrToken: qr_token, guardId: req.user?.userId, result: 'DENIED', reason: 'STUDENT_NOT_FOUND' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'STUDENT_NOT_FOUND',
        message: 'الطالب غير موجود في السكن (الرقم أو الرمز غير مسجل)',
        student: null,
        processingMs: Date.now() - startTime,
      });
    }

    // 3. Check token matches the one stored in DB ONLY if it was scanned as a digital JWT badge
    // (prevents old/replaced badges)
    if (isJwt && student.qr_token && student.qr_token !== qr_token) {
      await recordScan({ qrToken: qr_token, guardId: req.user?.userId, studentId: student.student_id, result: 'DENIED', reason: 'TOKEN_REVOKED' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'TOKEN_REVOKED',
        message: 'هذه البطاقة تم استبدالها بنسخة أحدث ملغاة',
        student: await formatStudentData(student),
        processingMs: Date.now() - startTime,
      });
    }

    // 4. Multi-tier integrity check
    // 4.0. Check if student's gender matches the guard's dorm type
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both' && student.gender !== req.user.dorm_type) {
      await recordScan({ qrToken: qr_token, guardId: req.user?.userId, studentId: student.student_id, result: 'DENIED', reason: 'DORM_MISMATCH' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'DORM_MISMATCH',
        message: req.user.dorm_type === 'male' ? 'هذا الطالب مسجل في سكن الطالبات وغير مصرح له هنا' : 'هذه الطالبة مسجلة في سكن الطلاب وغير مصرح لها هنا',
        student: await formatStudentData(student),
        processingMs: Date.now() - startTime,
      });
    }

    // 4.1. Account Activity Status == True
    if (!student.is_active) {
      await recordScan({ qrToken: qr_token, guardId: req.user?.userId, studentId: student.student_id, result: 'DENIED', reason: 'STUDENT_INACTIVE' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'STUDENT_INACTIVE',
        message: 'الطالب غير مقيم حالياً في السكن (تم تسجيل خروجه النهائي)',
        student: await formatStudentData(student),
        processingMs: Date.now() - startTime,
      });
    }

    // 4.2. Payment Status Code == 'Paid' or 'Exempted'
    if (student.payment_status !== 'Paid' && student.payment_status !== 'Exempted') {
      await recordScan({ qrToken: qr_token, guardId: req.user?.userId, studentId: student.student_id, result: 'DENIED', reason: 'UNPAID_FEES' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'UNPAID_FEES',
        message: 'رسوم السكن غير مسددة (يرجى مراجعة إدارة الإسكان)',
        student: await formatStudentData(student),
        processingMs: Date.now() - startTime,
      });
    }

    // 4.3. Count of Active/Unresolved Violations == 0
    if (parseInt(student.active_violations_count, 10) > 0) {
      await recordScan({ qrToken: qr_token, guardId: req.user?.userId, studentId: student.student_id, result: 'DENIED', reason: 'ACTIVE_VIOLATIONS' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'ACTIVE_VIOLATIONS',
        message: 'توجد مخالفات سلوكية نشطة معلقة على الطالب',
        student: await formatStudentData(student),
        processingMs: Date.now() - startTime,
      });
    }

    // 5. ✅ ACCESS GRANTED (Toggle presence state and record scan)
    let nextInDormState;
    let actionType;
    let responseMsg;

    if (mode === 'verify') {
      nextInDormState = student.in_dorm;
      actionType = 'VERIFY';
      responseMsg = 'طالب مقيم في السكن ومصرح له بالدخول';
    } else if (mode === 'checkout') {
      nextInDormState = false;
      actionType = 'OUT';
      responseMsg = 'تم تسجيل الخروج بنجاح. رافقتك السلامة!';
    } else if (mode === 'checkin') {
      nextInDormState = true;
      actionType = 'IN';
      responseMsg = 'تم تسجيل الدخول بنجاح. أهلاً بك في السكن!';
    } else {
      nextInDormState = !student.in_dorm;
      actionType = student.in_dorm ? 'OUT' : 'IN';
      responseMsg = actionType === 'OUT' 
        ? 'تم تسجيل الخروج من السكن بنجاح' 
        : 'تم تسجيل الدخول إلى السكن بنجاح';
    }
    
    if (mode !== 'verify') {
      await query(`UPDATE tbl_students SET in_dorm = $1 WHERE student_id = $2`, [nextInDormState, student.student_id]);
    }
    await recordScan({ qrToken: qr_token, guardId: req.user?.userId, studentId: student.student_id, result: 'GRANTED', reason: null, actionType });

    return res.json({
      success: true,
      result: 'GRANTED',
      action: actionType,
      message: responseMsg,
      student: await formatStudentData(student, nextInDormState),
      processingMs: Date.now() - startTime,
    });

  } catch (err) {
    next(err);
  }
};

// ── GET /api/guards/verify/:university_id ──────────────────────────────────────
const verifyByUniversityId = async (req, res, next) => {
  const startTime = Date.now();

  try {
    const mode = req.query.mode || req.body?.mode || 'toggle';
    const rawId = String(req.params.university_id || '').trim();
    const cleanId = rawId.replace(/^[\x00-\x1F"'*$\s]+/, '').replace(/[\x00-\x1F"'*$\r\n\s]+$/, '');

    if (!cleanId) {
      return res.status(400).json({ success: false, result: 'DENIED', reason: 'MISSING_ID', message: 'يرجى إدخال الرقم الجامعي أو الهوية' });
    }

    // Fetch student from DB by university_id or national_id
    const normalizedId = normalizeArabicDigits(cleanId);
    const { rows } = await query(
      `SELECT ${STUDENT_FIELDS_SELECT}
       FROM tbl_students s
       LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
       WHERE TRIM(s.university_id) = $1 OR TRIM(s.university_id) = $2
          OR TRIM(s.national_id) = $1 OR TRIM(s.national_id) = $2
          OR s.qr_token = $1 OR (CAST(s.student_id AS VARCHAR) = $1) OR (CAST(s.student_id AS VARCHAR) = $2)`,
      [cleanId, normalizedId]
    );

    if (rows.length === 0) {
      await recordScan({ guardId: req.user?.userId, result: 'DENIED', reason: 'STUDENT_NOT_FOUND' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'STUDENT_NOT_FOUND',
        message: 'الطالب غير موجود في السكن (الرقم غير مسجل في النظام)',
        student: null,
        processingMs: Date.now() - startTime,
      });
    }

    const student = rows[0];

    // Check student's gender matches guard's dorm type
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both' && student.gender !== req.user.dorm_type) {
      await recordScan({ guardId: req.user?.userId, studentId: student.student_id, result: 'DENIED', reason: 'DORM_MISMATCH' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'DORM_MISMATCH',
        message: req.user.dorm_type === 'male' ? 'هذا الطالب مسجل في سكن الطالبات وغير مصرح له هنا' : 'هذه الطالبة مسجلة في سكن الطلاب وغير مصرح لها هنا',
        student: await formatStudentData(student),
        processingMs: Date.now() - startTime,
      });
    }

    // Check student active status
    if (!student.is_active) {
      await recordScan({ guardId: req.user?.userId, studentId: student.student_id, result: 'DENIED', reason: 'STUDENT_INACTIVE' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'STUDENT_INACTIVE',
        message: 'الطالب غير مقيم حالياً في السكن (تم تسجيل خروجه النهائي)',
        student: await formatStudentData(student),
        processingMs: Date.now() - startTime,
      });
    }

    // Check payment status
    if (student.payment_status !== 'Paid' && student.payment_status !== 'Exempted') {
      await recordScan({ guardId: req.user?.userId, studentId: student.student_id, result: 'DENIED', reason: 'UNPAID_FEES' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'UNPAID_FEES',
        message: 'رسوم السكن غير مسددة (يرجى مراجعة الإدارة)',
        student: await formatStudentData(student),
        processingMs: Date.now() - startTime,
      });
    }

    // Check active violations count
    if (parseInt(student.active_violations_count, 10) > 0) {
      await recordScan({ guardId: req.user?.userId, studentId: student.student_id, result: 'DENIED', reason: 'ACTIVE_VIOLATIONS' });
      return res.json({
        success: true,
        result: 'DENIED',
        reason: 'ACTIVE_VIOLATIONS',
        message: 'توجد مخالفات سلوكية نشطة معلقة على الطالب',
        student: await formatStudentData(student),
        processingMs: Date.now() - startTime,
      });
    }

    // ✅ ACCESS GRANTED (Toggle presence state and record scan)
    let nextInDormState;
    let actionType;
    let responseMsg;

    if (mode === 'verify') {
      nextInDormState = student.in_dorm;
      actionType = 'VERIFY';
      responseMsg = 'طالب مقيم في السكن ومصرح له بالدخول';
    } else if (mode === 'checkout') {
      nextInDormState = false;
      actionType = 'OUT';
      responseMsg = 'تم تسجيل الخروج بنجاح. رافقتك السلامة!';
    } else if (mode === 'checkin') {
      nextInDormState = true;
      actionType = 'IN';
      responseMsg = 'تم تسجيل الدخول بنجاح. أهلاً بك في السكن!';
    } else {
      nextInDormState = !student.in_dorm;
      actionType = student.in_dorm ? 'OUT' : 'IN';
      responseMsg = actionType === 'OUT' 
        ? 'تم تسجيل الخروج من السكن بنجاح' 
        : 'تم تسجيل الدخول إلى السكن بنجاح';
    }
    
    if (mode !== 'verify') {
      await query(`UPDATE tbl_students SET in_dorm = $1 WHERE student_id = $2`, [nextInDormState, student.student_id]);
    }
    await recordScan({ guardId: req.user?.userId, studentId: student.student_id, result: 'GRANTED', reason: null, actionType });

    return res.json({
      success: true,
      result: 'GRANTED',
      action: actionType,
      message: responseMsg,
      student: await formatStudentData(student, nextInDormState),
      processingMs: Date.now() - startTime,
    });

  } catch (err) {
    next(err);
  }
};

// ── GET /api/gate/scans ──────────────────────────────────────
const getScans = async (req, res, next) => {
  try {
    const { result, limit = 50 } = req.query;
    const conditions = [];
    const params = [];
    let i = 1;

    if (result) {
      conditions.push(`gs.result = $${i}`);
      params.push(result.toUpperCase());
      i++;
    }

    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      conditions.push(`s.gender = $${i}`);
      params.push(req.user.dorm_type);
      i++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await query(
      `SELECT gs.scan_id, gs.result, gs.deny_reason, gs.scanned_at, gs.action_type,
              s.full_name AS student_name,
              u.full_name AS guard_name
       FROM tbl_gate_scans gs
       LEFT JOIN tbl_students s ON s.student_id = gs.student_id
       LEFT JOIN tbl_users    u ON u.user_id    = gs.guard_id
       ${where}
       ORDER BY gs.scanned_at DESC
       LIMIT $${i}`,
      [...params, limit]
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/gate/stats ──────────────────────────────────────
const getGateStats = async (req, res, next) => {
  try {
    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }
    const isFiltered = filterGender === 'male' || filterGender === 'female';
    const params = isFiltered ? [filterGender] : [];

    // 1. Current student presence in dormitory
    const presenceSql = isFiltered
      ? `SELECT 
            COUNT(*) FILTER (WHERE is_active = TRUE) AS total_active,
            COUNT(*) FILTER (WHERE is_active = TRUE AND in_dorm = TRUE) AS inside_dorm,
            COUNT(*) FILTER (WHERE is_active = TRUE AND in_dorm = FALSE) AS outside_dorm
         FROM tbl_students
         WHERE gender = $1`
      : `SELECT 
            COUNT(*) FILTER (WHERE is_active = TRUE) AS total_active,
            COUNT(*) FILTER (WHERE is_active = TRUE AND in_dorm = TRUE) AS inside_dorm,
            COUNT(*) FILTER (WHERE is_active = TRUE AND in_dorm = FALSE) AS outside_dorm
         FROM tbl_students`;

    // 2. Today's movements (since start of current calendar day)
    const todayMovementsSql = isFiltered
      ? `SELECT 
            COUNT(*) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS today_exits,
            COUNT(*) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS today_entries,
            COUNT(*) FILTER (WHERE gs.result = 'DENIED') AS today_denied,
            COUNT(DISTINCT gs.student_id) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS unique_students_exited_today,
            COUNT(DISTINCT gs.student_id) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS unique_students_entered_today,
            COUNT(*) AS today_total_scans
         FROM tbl_gate_scans gs
         JOIN tbl_students s ON gs.student_id = s.student_id
         WHERE gs.scanned_at >= CURRENT_DATE AND s.gender = $1`
      : `SELECT 
            COUNT(*) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS today_exits,
            COUNT(*) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS today_entries,
            COUNT(*) FILTER (WHERE gs.result = 'DENIED') AS today_denied,
            COUNT(DISTINCT gs.student_id) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS unique_students_exited_today,
            COUNT(DISTINCT gs.student_id) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS unique_students_entered_today,
            COUNT(*) AS today_total_scans
         FROM tbl_gate_scans gs
         WHERE gs.scanned_at >= CURRENT_DATE`;

    // 3. Daily history for the last 14 days
    const dailyHistorySql = isFiltered
      ? `SELECT 
            DATE(gs.scanned_at) AS scan_date,
            COUNT(*) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS exits,
            COUNT(*) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS entries,
            COUNT(*) FILTER (WHERE gs.result = 'DENIED') AS denied,
            COUNT(DISTINCT gs.student_id) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS unique_exited
         FROM tbl_gate_scans gs
         JOIN tbl_students s ON gs.student_id = s.student_id
         WHERE gs.scanned_at >= CURRENT_DATE - INTERVAL '13 days' AND s.gender = $1
         GROUP BY DATE(gs.scanned_at)
         ORDER BY scan_date ASC`
      : `SELECT 
            DATE(gs.scanned_at) AS scan_date,
            COUNT(*) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS exits,
            COUNT(*) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS entries,
            COUNT(*) FILTER (WHERE gs.result = 'DENIED') AS denied,
            COUNT(DISTINCT gs.student_id) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS unique_exited
         FROM tbl_gate_scans gs
         WHERE gs.scanned_at >= CURRENT_DATE - INTERVAL '13 days'
         GROUP BY DATE(gs.scanned_at)
         ORDER BY scan_date ASC`;

    // 4. Hourly distribution today (0..23)
    const hourlySql = isFiltered
      ? `SELECT 
            EXTRACT(HOUR FROM gs.scanned_at) AS hour_num,
            COUNT(*) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS exits,
            COUNT(*) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS entries
         FROM tbl_gate_scans gs
         JOIN tbl_students s ON gs.student_id = s.student_id
         WHERE gs.scanned_at >= CURRENT_DATE AND s.gender = $1
         GROUP BY EXTRACT(HOUR FROM gs.scanned_at)
         ORDER BY hour_num ASC`
      : `SELECT 
            EXTRACT(HOUR FROM gs.scanned_at) AS hour_num,
            COUNT(*) FILTER (WHERE gs.action_type = 'OUT' AND gs.result = 'GRANTED') AS exits,
            COUNT(*) FILTER (WHERE gs.action_type = 'IN' AND gs.result = 'GRANTED') AS entries
         FROM tbl_gate_scans gs
         WHERE gs.scanned_at >= CURRENT_DATE
         GROUP BY EXTRACT(HOUR FROM gs.scanned_at)
         ORDER BY hour_num ASC`;

    const [presenceRes, todayRes, dailyRes, hourlyRes] = await Promise.all([
      query(presenceSql, params),
      query(todayMovementsSql, params),
      query(dailyHistorySql, params),
      query(hourlySql, params)
    ]);

    const presence = presenceRes.rows[0] || { total_active: 0, inside_dorm: 0, outside_dorm: 0 };
    const today = todayRes.rows[0] || { today_exits: 0, today_entries: 0, today_denied: 0, unique_students_exited_today: 0, unique_students_entered_today: 0, today_total_scans: 0 };

    // Format last 14 days array
    const last14Days = [];
    const arabicDays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toLocaleDateString('en-CA');
      const dayName = arabicDays[d.getDay()];
      last14Days.push({
        date: dateStr,
        dayName,
        exits: 0,
        entries: 0,
        denied: 0,
        unique_exited: 0
      });
    }

    dailyRes.rows.forEach(r => {
      const rDate = new Date(r.scan_date).toLocaleDateString('en-CA');
      const target = last14Days.find(d => d.date === rDate);
      if (target) {
        target.exits = parseInt(r.exits, 10) || 0;
        target.entries = parseInt(r.entries, 10) || 0;
        target.denied = parseInt(r.denied, 10) || 0;
        target.unique_exited = parseInt(r.unique_exited, 10) || 0;
      }
    });

    const totalActive = parseInt(presence.total_active, 10) || 0;
    const insideDorm = parseInt(presence.inside_dorm, 10) || 0;
    const outsideDorm = parseInt(presence.outside_dorm, 10) || 0;
    const presenceRate = totalActive > 0 ? Math.round((insideDorm / totalActive) * 100) : 0;
    const outsideRate = totalActive > 0 ? Math.round((outsideDorm / totalActive) * 100) : 0;

    res.json({
      success: true,
      data: {
        summary: {
          totalActiveStudents: totalActive,
          insideDormCount: insideDorm,
          outsideDormCount: outsideDorm,
          presenceRate,
          outsideRate,
          todayExits: parseInt(today.today_exits, 10) || 0,
          todayEntries: parseInt(today.today_entries, 10) || 0,
          todayDenied: parseInt(today.today_denied, 10) || 0,
          uniqueStudentsExitedToday: parseInt(today.unique_students_exited_today, 10) || 0,
          uniqueStudentsEnteredToday: parseInt(today.unique_students_entered_today, 10) || 0,
          todayTotalScans: parseInt(today.today_total_scans, 10) || 0
        },
        dailyMovements: last14Days,
        hourlyActivity: hourlyRes.rows.map(h => ({
          hour: parseInt(h.hour_num, 10),
          exits: parseInt(h.exits, 10) || 0,
          entries: parseInt(h.entries, 10) || 0
        }))
      }
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/gate/outside-students ───────────────────────────
const getOutsideStudents = async (req, res, next) => {
  try {
    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }
    const isFiltered = filterGender === 'male' || filterGender === 'female';
    const scope = req.query.scope || 'all_outside'; // 'all_outside' | 'today_exits' | 'all'

    let scopeCondition = 'AND s.in_dorm = FALSE';
    if (scope === 'today_exits') {
      scopeCondition = `AND EXISTS (
        SELECT 1 FROM tbl_gate_scans gs2 
        WHERE gs2.student_id = s.student_id 
          AND gs2.action_type = 'OUT' 
          AND gs2.result = 'GRANTED' 
          AND gs2.scanned_at >= CURRENT_DATE
      )`;
    } else if (scope === 'all') {
      scopeCondition = `AND (
        s.in_dorm = FALSE 
        OR EXISTS (
          SELECT 1 FROM tbl_gate_scans gs2 
          WHERE gs2.student_id = s.student_id 
            AND gs2.action_type = 'OUT' 
            AND gs2.result = 'GRANTED' 
            AND gs2.scanned_at >= CURRENT_DATE
        )
      )`;
    }

    const params = isFiltered ? [filterGender] : [];

    const sql = `
      SELECT 
          s.student_id,
          s.full_name,
          s.university_id,
          s.national_id,
          s.gender,
          s.phone,
          s.student_category,
          s.in_dorm,
          b.name AS building_name,
          COALESCE(s.apartment_number, apt.apartment_number) AS apartment_number,
          COALESCE(s.room_number, CAST(r.room_number AS VARCHAR)) AS room_number,
          last_scan.scanned_at AS exit_time,
          last_scan.guard_name,
          CASE 
            WHEN last_scan.scanned_at IS NOT NULL 
            THEN ROUND(EXTRACT(EPOCH FROM (NOW() - last_scan.scanned_at)) / 3600, 1)
            ELSE NULL 
          END AS hours_outside,
          CASE 
            WHEN last_scan.scanned_at >= CURRENT_DATE THEN TRUE 
            ELSE FALSE 
          END AS exited_today
      FROM tbl_students s
      LEFT JOIN tbl_buildings b ON s.building_id = b.building_id
      LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
      LEFT JOIN tbl_apartments apt ON apt.apartment_id = r.apartment_id
      LEFT JOIN LATERAL (
          SELECT gs.scanned_at, u.full_name AS guard_name
          FROM tbl_gate_scans gs
          LEFT JOIN tbl_users u ON gs.guard_id = u.user_id
          WHERE gs.student_id = s.student_id 
            AND (gs.action_type = 'OUT' OR gs.action_type IS NULL) 
            AND gs.result = 'GRANTED'
          ORDER BY gs.scanned_at DESC
          LIMIT 1
      ) last_scan ON TRUE
      WHERE s.is_active = TRUE 
        ${scopeCondition}
        ${isFiltered ? 'AND s.gender = $1' : ''}
      ORDER BY last_scan.scanned_at DESC NULLS LAST, s.full_name ASC
    `;

    let rows;
    try {
      ({ rows } = await query(sql, params));
    } catch (primaryErr) {
      console.error('[getOutsideStudents] primary query failed, using fallback:', primaryErr.message);
      const fallbackSql = `
        SELECT s.student_id, s.full_name, s.university_id, s.national_id, s.gender, s.phone,
               s.in_dorm, b.name AS building_name, s.room_number, s.apartment_number,
               NULL::timestamptz AS exit_time, NULL::text AS guard_name,
               NULL::numeric AS hours_outside, FALSE AS exited_today
        FROM tbl_students s
        LEFT JOIN tbl_buildings b ON s.building_id = b.building_id
        WHERE s.is_active = TRUE AND s.in_dorm = FALSE
        ${isFiltered ? 'AND s.gender = $1' : ''}
        ORDER BY s.full_name ASC`;
      ({ rows } = await query(fallbackSql, params));
    }
    res.json({
      success: true,
      count: rows.length,
      data: rows
    });
  } catch (err) {
    console.error('[getOutsideStudents Error]:', err);
    next(err);
  }
};

// ── POST /api/gate/toggle-presence ───────────────────────────
const toggleStudentPresence = async (req, res, next) => {
  try {
    const { student_id, in_dorm, reason } = req.body;
    if (!student_id || in_dorm === undefined) {
      return res.status(400).json({ success: false, message: 'معرف الطالب وحالة التواجد مطلوبان' });
    }

    const { rows: stRows } = await query(
      `SELECT student_id, full_name, in_dorm FROM tbl_students WHERE student_id = $1`,
      [student_id]
    );
    if (stRows.length === 0) {
      return res.status(404).json({ success: false, message: 'الطالب غير موجود' });
    }

    const newInDorm = Boolean(in_dorm);
    const actionType = newInDorm ? 'IN' : 'OUT';

    await query(`UPDATE tbl_students SET in_dorm = $1 WHERE student_id = $2`, [newInDorm, student_id]);

    await recordScan({
      guardId: req.user?.userId || req.user?.id,
      studentId: student_id,
      result: 'GRANTED',
      reason: reason || (newInDorm ? 'تسجيل دخول يدوي' : 'تسجيل خروج يدوي'),
      actionType
    });

    res.json({
      success: true,
      message: newInDorm ? 'تم تسجيل الطالب كمتواجد داخل السكن' : 'تم تسجيل الطالب كخارج السكن',
      in_dorm: newInDorm
    });
  } catch (err) {
    next(err);
  }
};

// ── helper ───────────────────────────────────────────────────
async function recordScan({ qrToken, guardId, studentId = null, result, reason, actionType = null }) {
  try {
    await query(
      `INSERT INTO tbl_gate_scans (student_id, guard_id, result, deny_reason, action_type)
       VALUES ($1, $2, $3, $4, $5)`,
      [studentId, guardId || null, result, reason, actionType]
    );
  } catch (err) {
    console.error('[Gate] Failed to record scan:', err.message);
  }
}

module.exports = { 
  scan, 
  getScans, 
  verifyByUniversityId,
  getGateStats,
  getOutsideStudents,
  toggleStudentPresence
};
