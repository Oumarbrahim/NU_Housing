/**
 * students.controller.js
 * ─────────────────────────────────────────────────
 * Reliability fixes applied:
 *  - create: wrapped in withTransaction
 *  - checkout: wrapped in withTransaction (atomic room release)
 *  - getAll: pagination MAX_LIMIT cap enforced
 *  - audit payloads: sensitive fields stripped
 *  - generateBadge: uploads dir creation made safe
 * ─────────────────────────────────────────────────
 */

const jwt       = require('jsonwebtoken');
const QRCode    = require('qrcode');
const PDFDoc    = require('pdfkit');
const path      = require('path');
const fs        = require('fs');
const { v4: uuidv4 } = require('uuid');
const { query, withTransaction } = require('../config/database');
const { logAudit } = require('../utils/auditLogger');
const {
  generateBothHousingDocuments,
  getHousingDocumentsStatus
} = require('../utils/housingDocuments.helper');
const {
  PAGINATION,
  AUDIT_ACTION,
  SENSITIVE_FIELDS,
} = require('../config/constants');

// ── Helper: normalize Eastern Arabic numerals to standard 0-9 digits ──
const normalizeArabicDigits = (str) => {
  if (str === null || str === undefined) return '';
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(str)
    .replace(/[٠-٩]/g, (d) => arabicDigits.indexOf(d))
    .trim();
};

// ── Helper: strip sensitive fields from audit payload ──
const sanitize = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  const clean = { ...obj };
  SENSITIVE_FIELDS.forEach((f) => delete clean[f]);
  return clean;
};

// ── Helper: Save Base64 Image (Direct Database Storage for Ephemeral Cloud Filesystems) ──
const saveBase64Image = (base64Str) => {
  if (!base64Str || !base64Str.startsWith('data:image/')) return null;
  // Return the Base64 Data URL directly to be stored in the DB.
  // This guarantees 100% persistence on cloud hosting (like Railway) with ephemeral disks.
  return base64Str;
};

// ── GET /api/students ────────────────────────────
const getAll = async (req, res, next) => {
  try {
    const {
      search,
      identifier,
      national_id,
      university_id,
      is_active,
      building_id,
      room_id,
      page  = PAGINATION.DEFAULT_PAGE,
      limit = PAGINATION.DEFAULT_LIMIT,
    } = req.query;

    // Cap limit to prevent unbounded queries
    const requestedLimit = parseInt(limit, 10);
    const safeLimit = (!isNaN(requestedLimit) && requestedLimit > 0)
      ? Math.min(requestedLimit, PAGINATION.MAX_LIMIT || 10000)
      : PAGINATION.DEFAULT_LIMIT;
    const safePage   = Math.max(parseInt(page, 10) || 1, 1);
    const offset     = (safePage - 1) * safeLimit;

    const conditions = [];
    const params     = [];
    let   i          = 1;

    // Direct identification lookup (exact national_id, university_id, or student_id)
    if (identifier) {
      const rawIdent = String(identifier).trim();
      const cleanIdent = normalizeArabicDigits(rawIdent);
      conditions.push(`(
        TRIM(s.national_id) = $${i} OR TRIM(s.national_id) = $${i + 1}
        OR TRIM(s.university_id) = $${i} OR TRIM(s.university_id) = $${i + 1}
        OR s.student_id::text = $${i} OR s.student_id::text = $${i + 1}
      )`);
      params.push(rawIdent, cleanIdent);
      i += 2;
    }
    if (national_id) {
      const rawNid = String(national_id).trim();
      const cleanNid = normalizeArabicDigits(rawNid);
      conditions.push(`(TRIM(s.national_id) = $${i} OR TRIM(s.national_id) = $${i + 1})`);
      params.push(rawNid, cleanNid);
      i += 2;
    }
    if (university_id) {
      const rawUid = String(university_id).trim();
      const cleanUid = normalizeArabicDigits(rawUid);
      conditions.push(`(TRIM(s.university_id) = $${i} OR TRIM(s.university_id) = $${i + 1})`);
      params.push(rawUid, cleanUid);
      i += 2;
    }
    if (search) {
      const rawSearch = String(search).trim();
      const cleanSearch = normalizeArabicDigits(rawSearch);
      conditions.push(`(
        s.full_name ILIKE $${i} OR s.full_name ILIKE $${i + 1}
        OR s.national_id ILIKE $${i} OR s.national_id ILIKE $${i + 1}
        OR s.university_id ILIKE $${i} OR s.university_id ILIKE $${i + 1}
        OR s.room_number ILIKE $${i} OR s.room_number ILIKE $${i + 1}
      )`);
      params.push(`%${rawSearch}%`, `%${cleanSearch}%`);
      i += 2;
    }
    if (is_active !== undefined) {
      conditions.push(`s.is_active = $${i}`);
      params.push(is_active === 'true');
      i++;
    }
    if (building_id) {
      conditions.push(`(s.building_id = $${i} OR a.building_id = $${i})`);
      params.push(building_id);
      i++;
    }
    if (room_id) {
      conditions.push(`s.room_id = $${i}`);
      params.push(room_id);
      i++;
    }

    // Only apply strict gender filtering if NOT looking up by specific identifier or direct ID
    const isDirectIdLookup = Boolean(identifier || national_id || university_id);
    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }
    if (!isDirectIdLookup && (filterGender === 'male' || filterGender === 'female')) {
      conditions.push(`s.gender = $${i}`);
      params.push(filterGender);
      i++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countRes, { rows }] = await Promise.all([
      query(`SELECT COUNT(*) FROM tbl_students s 
             LEFT JOIN tbl_rooms r ON r.room_id = s.room_id
             LEFT JOIN tbl_apartments a ON a.apartment_id = r.apartment_id
             ${where}`, params),
      query(
        `SELECT s.student_id, s.national_id, s.full_name, s.photo_url, s.student_image_url,
                s.room_id,
                COALESCE(a.building_id, s.building_id) AS building_id,
                s.gender, s.in_dorm,
                COALESCE(r.room_number::text, s.room_number) AS room_number,
                s.major, s.level, s.is_active,
                s.check_in_date, s.checkout_date,
                s.university_id,
                COALESCE(a.apartment_number, s.apartment_number) AS apartment_number,
                s.nationality,
                s.student_category, s.payment_status,
                COALESCE(b_apt.name, b.name) AS building_name
         FROM tbl_students s
         LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
         LEFT JOIN tbl_rooms r ON r.room_id = s.room_id
         LEFT JOIN tbl_apartments a ON a.apartment_id = r.apartment_id
         LEFT JOIN tbl_buildings b_apt ON b_apt.building_id = a.building_id
         ${where}
         ORDER BY s.created_at DESC
         LIMIT $${i} OFFSET $${i + 1}`,
        [...params, safeLimit, offset]
      ),
    ]);

    res.json({
      success: true,
      data:    rows,
      pagination: {
        total: parseInt(countRes.rows[0].count),
        page:  safePage,
        limit: safeLimit,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/students/:id ────────────────────────
const getById = async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT s.*, 
              COALESCE(b_apt.name, b.name) AS building_name,
              COALESCE(a.building_id, s.building_id) AS building_id,
              COALESCE(r.room_number::text, s.room_number) AS room_number,
              COALESCE(r.room_number::text, s.room_number) AS room_label,
              COALESCE(a.apartment_number, s.apartment_number) AS apartment_number,
              r.key_code
       FROM tbl_students s
       LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
       LEFT JOIN tbl_rooms     r ON r.room_id     = s.room_id
       LEFT JOIN tbl_apartments a ON a.apartment_id = r.apartment_id
       LEFT JOIN tbl_buildings b_apt ON b_apt.building_id = a.building_id
       WHERE s.student_id = $1`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الطالب غير موجود' });
    }

    // Never expose the raw QR token over the API
    const student = rows[0];
    delete student.qr_token;

    // Fetch active custody keys held by this student
    const keysRes = await query(
      `SELECT k.key_copy_id, k.key_copy_number, r.room_number, r.room_id
       FROM tbl_room_keys k
       JOIN tbl_rooms r ON k.room_id = r.room_id
       WHERE k.assigned_student_id = $1 AND k.current_status = 'Assigned_To_Student'`,
      [student.student_id]
    );
    student.active_keys = keysRes.rows;

    // If no specific copy in tbl_room_keys, but student is housed in a room:
    if (student.active_keys.length === 0 && (student.room_id || student.room_number)) {
      const roomKeyVal = student.key_code || `مفتاح غرفة ${student.room_number || ''}`;
      student.active_keys = [
        {
          key_copy_id: `room-${student.room_id || student.student_id}`,
          key_copy_number: roomKeyVal,
          room_number: student.room_number,
          room_id: student.room_id,
          is_room_key: true
        }
      ];
    }

    // Housing documents (admission agreement & custody handover)
    const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
    const admissionExists = student.admission_doc_path && fs.existsSync(path.join(uploadsDir, student.admission_doc_path));
    const custodyExists = student.custody_doc_path && fs.existsSync(path.join(uploadsDir, student.custody_doc_path));

    // Check for seasonal renewal receipt (ONLY pending/unarchived receipts stay on student page;
    // once approved by supervisor, receipt is archived to Revenues page and removed from student page)
    let renewalReceiptData = null;
    try {
      const { rows: renRows } = await query(
        `SELECT r.renewal_id, r.amount_due, r.status, r.receipt_url, r.receipt_path, 
                r.room_type_preference, r.receipt_uploaded_at, COALESCE(r.archived_to_revenue, FALSE) AS archived_to_revenue,
                p.academic_year, p.semester, p.is_open AS period_is_open, p.end_date AS period_end_date
         FROM tbl_renewals r
         LEFT JOIN tbl_renewal_periods p ON r.period_id = p.period_id
         WHERE r.student_id = $1
           AND r.status != 'Paid'
           AND COALESCE(r.archived_to_revenue, FALSE) = FALSE
           AND (r.receipt_url IS NOT NULL OR r.receipt_path IS NOT NULL)
         ORDER BY r.created_at DESC LIMIT 1`,
        [student.student_id]
      );
      const ren = renRows[0];
      const receiptPathOrUrl = ren?.receipt_url || ren?.receipt_path || null;
      if (receiptPathOrUrl) {
        const roomType = student.renewal_room_type || ren?.room_type_preference || 'double';
        const roomTypeLabel = roomType === 'triple' ? 'غرفة ثلاثية' : 'غرفة ثنائية';
        const isExpired = ren?.period_end_date && new Date(ren.period_end_date) < new Date();
        const isPeriodOpen = Boolean(ren?.period_is_open) && !isExpired;
        renewalReceiptData = {
          renewalId: ren?.renewal_id || null,
          title: 'إيصال سداد رسوم تجديد السكن',
          fileName: ren?.receipt_path || path.basename(receiptPathOrUrl),
          url: receiptPathOrUrl,
          exists: true,
          roomType: roomType,
          roomTypeLabel: roomTypeLabel,
          amountDue: ren?.amount_due || (roomType === 'triple' ? 1000 : 1200),
          status: ren?.status || 'Pending',
          isPeriodOpen,
          periodEndDate: ren?.period_end_date || null,
          uploadedAt: ren?.receipt_uploaded_at || student.renewal_receipt_uploaded_at || new Date().toISOString(),
          semester: ren?.semester || 'الفصل الدراسي الثاني',
          academicYear: ren?.academic_year || '١٤٤٧هـ'
        };
      }
    } catch (renErr) {
      console.warn('[getStudentById] Renewal receipt check note:', renErr.message);
    }

    student.housing_documents = {
      hasRoom: Boolean(student.room_id),
      admissionDoc: {
        title: 'نموذج القبول والتعهد بالإسكان الطلابي',
        fileName: student.admission_doc_path || `admission_doc_${student.student_id}.pdf`,
        url: `/uploads/${student.admission_doc_path || `admission_doc_${student.student_id}.pdf`}`,
        exists: Boolean(admissionExists)
      },
      custodyDoc: {
        title: 'نموذج استلام العهدة في الإسكان الطلابي',
        fileName: student.custody_doc_path || `custody_doc_${student.student_id}.pdf`,
        url: `/uploads/${student.custody_doc_path || `custody_doc_${student.student_id}.pdf`}`,
        exists: Boolean(custodyExists)
      },
      renewalReceipt: renewalReceiptData
    };

    // If student has a room but documents are not yet on disk, auto-generate them in background
    if (student.room_id && (!admissionExists || !custodyExists)) {
      generateBothHousingDocuments(student.student_id, student.registered_by).catch((err) => {
        console.error(`[Auto Housing Docs Background Error] Student ${student.student_id}:`, err.message);
      });
    }

    res.json({ success: true, data: student });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/students ───────────────────────────
const create = async (req, res, next) => {
  try {
    const {
      national_id, full_name, building_id, room_id,
      room_number, major, level, phone, check_in_date,
      university_id, apartment_number, nationality, is_active,
      photo, student_category, gender
    } = req.body;

    if (!full_name) {
      return res.status(400).json({ success: false, message: 'اسم الطالب مطلوب' });
    }

    const cleanNationalId = normalizeArabicDigits(national_id);
    const cleanUnivId = normalizeArabicDigits(university_id);
    const cleanPhone = normalizeArabicDigits(phone);

    if (!cleanNationalId || !/^\d{10}$/.test(cleanNationalId)) {
      return res.status(400).json({ success: false, message: 'رقم الهوية يجب أن يتكون من 10 أرقام تماماً وبدون حروف أو مسافات.' });
    }

    if (!cleanUnivId || !/^\d{9}$/.test(cleanUnivId)) {
      return res.status(400).json({ success: false, message: 'الرقم الجامعي يجب أن يتكون من 9 أرقام تماماً وبدون حروف أو مسافات.' });
    }

    const VALID_GENDERS = ['male', 'female'];
    const finalGender = gender && VALID_GENDERS.includes(gender) ? gender : (req.user?.dorm_type && req.user.dorm_type !== 'both' ? req.user.dorm_type : 'male');

    let cleanBuildingId = building_id && String(building_id).trim() !== '' ? parseInt(building_id, 10) : null;
    let cleanRoomId     = room_id && String(room_id).trim() !== '' ? parseInt(room_id, 10) : null;
    const supervisorId  = (req.user && (req.user.userId || req.user.id || req.user.user_id)) ? parseInt(req.user.userId || req.user.id || req.user.user_id, 10) : null;

    let resolvedRoomNumber = room_number ? String(room_number).trim() : null;
    let resolvedBuildingId = cleanBuildingId;
    let resolvedApartmentNumber = apartment_number ? String(apartment_number).trim() : null;

    // 1. If cleanRoomId is provided, resolve and enforce its actual physical building
    if (cleanRoomId) {
      const rRes = await query(
        `SELECT r.room_id, r.room_number, a.building_id, a.apartment_number, r.room_type, r.max_capacity, r.current_occupancy, b.name AS building_name, b.gender AS building_gender
         FROM tbl_rooms r
         LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
         LEFT JOIN tbl_buildings b ON b.building_id = a.building_id
         WHERE r.room_id = $1`,
        [cleanRoomId]
      );
      if (rRes.rows.length === 0) {
        return res.status(400).json({ success: false, message: 'الغرفة المحددة غير موجودة في النظام' });
      }
      const r = rRes.rows[0];
      const nonHabitableTypes = ['storage', 'Guest_Storage', 'guest_storage', 'safe_deposit', 'non_habitable'];
      if (nonHabitableTypes.includes(r.room_type) || parseInt(r.max_capacity, 10) === 0) {
        return res.status(400).json({ success: false, message: 'عفواً، هذه الغرفة مسجلة كـ (غير قابلة للتسكين) ولا يمكن تسكين الطلاب بها' });
      }
      if (parseInt(r.current_occupancy, 10) >= parseInt(r.max_capacity, 10)) {
        return res.status(400).json({ success: false, message: `عفواً، الغرفة (${r.room_number}) ممتلئة بالكامل (${r.current_occupancy}/${r.max_capacity})` });
      }

      // Check building gender compatibility
      if (r.building_gender && r.building_gender !== finalGender) {
        return res.status(400).json({ success: false, message: 'عذراً، جنس الطالب لا يتطابق مع تصنيف المبنى المحدد للغرفة' });
      }

      // STRICT SYNC: Align building to the room's physical building
      resolvedBuildingId = r.building_id || cleanBuildingId;
      resolvedRoomNumber = String(r.room_number);
      resolvedApartmentNumber = r.apartment_number ? String(r.apartment_number) : resolvedApartmentNumber;
    } else if (cleanBuildingId && resolvedRoomNumber) {
      // 2. If room_id was NOT sent, but room_number and building_id WERE sent: try to bind the room in that building
      const rawNum = resolvedRoomNumber.replace(/^(غرفة|الغرفة)\s*/, '').trim();
      const findRes = await query(
        `SELECT r.room_id, r.room_number, a.building_id, a.apartment_number, r.room_type, r.max_capacity, r.current_occupancy
         FROM tbl_rooms r
         JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
         WHERE a.building_id = $1
           AND (r.room_number = $2 OR r.room_number = 'غرفة ' || $2 OR TRIM(REPLACE(r.room_number, 'غرفة', '')) = $2)
         ORDER BY r.room_id ASC
         LIMIT 1`,
        [cleanBuildingId, rawNum]
      );
      if (findRes.rows.length > 0) {
        const r = findRes.rows[0];
        const nonHabitableTypes = ['storage', 'Guest_Storage', 'guest_storage', 'safe_deposit', 'non_habitable'];
        if (!nonHabitableTypes.includes(r.room_type) && parseInt(r.current_occupancy, 10) < parseInt(r.max_capacity, 10)) {
          cleanRoomId = r.room_id;
          resolvedBuildingId = r.building_id;
          resolvedRoomNumber = String(r.room_number);
          resolvedApartmentNumber = r.apartment_number ? String(r.apartment_number) : resolvedApartmentNumber;
        }
      }
    }

    // Verify building gender if no room was bound
    if (resolvedBuildingId) {
      const bRes = await query('SELECT gender FROM tbl_buildings WHERE building_id = $1', [resolvedBuildingId]);
      if (bRes.rows.length > 0 && bRes.rows[0].gender && bRes.rows[0].gender !== finalGender) {
        return res.status(400).json({ success: false, message: 'عذراً، جنس الطالب لا يتطابق مع تصنيف المبنى المحدد (سكن طلاب / طالبات)' });
      }
    }

    const photoUrl = saveBase64Image(photo);
    const initialPaymentStatus = student_category === 'Scholarship_External' ? 'Exempted' : 'Paid';

    // ── Atomic: INSERT student + UPDATE room occupancy ──
    const newStudent = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO tbl_students
           (national_id, full_name, building_id, room_id, room_number,
            major, level, phone, check_in_date, registered_by,
            university_id, apartment_number, nationality, is_active, photo_url, student_image_url,
            student_category, payment_status, gender)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
         RETURNING *`,
        [
          cleanNationalId, String(full_name).trim(), resolvedBuildingId, cleanRoomId, resolvedRoomNumber,
          major ? String(major).trim() : null, level ? String(level).trim() : null, cleanPhone || null, check_in_date || new Date(), supervisorId,
          cleanUnivId, resolvedApartmentNumber, nationality ? String(nationality).trim() : null, is_active ?? true,
          photoUrl, photoUrl, student_category || 'Saudi', initialPaymentStatus,
          finalGender
        ]
      );

      if (cleanRoomId) {
        await client.query(
          `UPDATE tbl_rooms
           SET current_occupancy = current_occupancy + 1
           WHERE room_id = $1`,
          [cleanRoomId]
        );
      }

      return rows[0];
    });

    logAudit({
      userId:      supervisorId,
      action:      AUDIT_ACTION.STUDENT_CREATED,
      targetTable: 'tbl_students',
      targetId:    newStudent.student_id,
      newValue:    sanitize(newStudent),
      ipAddress:   req.ip,
    });

    // Automatically generate the 2 official housing documents when housed
    if (cleanRoomId) {
      generateBothHousingDocuments(newStudent.student_id, supervisorId).catch((err) => {
        console.error(`[Housing Docs Auto Gen Error] Student ${newStudent.student_id}:`, err.message);
      });
    }

    res.status(201).json({
      success: true,
      message: 'تم تسجيل وتسكين الطالب بنجاح وإنشاء وثائق القبول والعهدة',
      data:    newStudent,
    });
  } catch (err) {
    console.error('[Create Student Error]:', err);
    if (err.code === '23505') { // Unique constraint violation
      if (err.constraint?.includes('national_id')) {
        return res.status(400).json({ success: false, message: 'عفواً، رقم الهوية الوطنية/الإقامة مسجل مسبقاً لطالب آخر' });
      }
      if (err.constraint?.includes('university_id')) {
        return res.status(400).json({ success: false, message: 'عفواً، الرقم الجامعي مسجل مسبقاً لطالب آخر' });
      }
      return res.status(400).json({ success: false, message: 'بيانات الطالب (رقم الهوية أو الرقم الجامعي) مسجلة مسبقاً في النظام' });
    }
    if (err.code === '23514') { // Check constraint violation
      return res.status(400).json({ success: false, message: 'فئة أو بيانات الطالب المدخلة غير مسموحة في النظام' });
    }
    if (err.code === '22P02') { // Invalid integer syntax
      return res.status(400).json({ success: false, message: 'بيانات رقم المبنى أو الغرفة غير صالحة' });
    }
    return res.status(400).json({ success: false, message: err.message || 'حدث خطأ أثناء حفظ بيانات الطالب' });
  }
};

// ── PUT /api/students/:id ────────────────────────
const update = async (req, res, next) => {
  try {
    const {
      full_name, building_id, room_id, room_number,
      major, level, phone, university_id,
      apartment_number, nationality, is_active,
      photo, student_category, payment_status,
      national_id, gender
    } = req.body;
    const { id } = req.params;

    const old = await query(`SELECT * FROM tbl_students WHERE student_id = $1`, [id]);
    if (old.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الطالب غير موجود' });
    }
    const oldStudent = old.rows[0];

    let cleanNationalId = oldStudent.national_id;
    if (national_id !== undefined) {
      cleanNationalId = normalizeArabicDigits(national_id);
      if (!cleanNationalId || !/^\d{10}$/.test(cleanNationalId)) {
        return res.status(400).json({ success: false, message: 'رقم الهوية يجب أن يتكون من 10 أرقام تماماً وبدون حروف أو مسافات.' });
      }
    }

    let cleanUnivId = oldStudent.university_id;
    if (university_id !== undefined) {
      cleanUnivId = normalizeArabicDigits(university_id);
      if (!cleanUnivId || !/^\d{9}$/.test(cleanUnivId)) {
        return res.status(400).json({ success: false, message: 'الرقم الجامعي يجب أن يتكون من 9 أرقام تماماً وبدون حروف أو مسافات.' });
      }
    }

    const cleanPhone = phone !== undefined ? normalizeArabicDigits(phone) : oldStudent.phone;

    const VALID_GENDERS = ['male', 'female'];
    const finalGender = gender !== undefined && VALID_GENDERS.includes(gender) ? gender : oldStudent.gender;

    // Room & Building resolution
    let targetRoomId = oldStudent.room_id;
    let targetRoomNumber = oldStudent.room_number;
    let targetApartmentNumber = oldStudent.apartment_number;
    let targetBuildingId = oldStudent.building_id;

    const isRoomExplicitlyProvided = room_id !== undefined;
    const cleanReqRoomId = isRoomExplicitlyProvided && room_id !== null && String(room_id).trim() !== '' ? parseInt(room_id, 10) : null;
    const cleanReqBuildingId = building_id !== undefined && building_id !== null && String(building_id).trim() !== '' ? parseInt(building_id, 10) : null;

    if (isRoomExplicitlyProvided) {
      if (cleanReqRoomId) {
        // Resolve new room details
        const rRes = await query(
          `SELECT r.room_id, r.room_number, a.building_id, a.apartment_number, r.room_type, r.max_capacity, r.current_occupancy, b.gender AS building_gender
           FROM tbl_rooms r
           LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
           LEFT JOIN tbl_buildings b ON b.building_id = a.building_id
           WHERE r.room_id = $1`,
          [cleanReqRoomId]
        );
        if (rRes.rows.length === 0) {
          return res.status(400).json({ success: false, message: 'الغرفة المحددة غير موجودة' });
        }
        const r = rRes.rows[0];
        const nonHabitableTypes = ['storage', 'Guest_Storage', 'guest_storage', 'safe_deposit', 'non_habitable'];
        if (nonHabitableTypes.includes(r.room_type) || parseInt(r.max_capacity, 10) === 0) {
          return res.status(400).json({ success: false, message: 'عفواً، هذه الغرفة مسجلة كـ (غير قابلة للتسكين) ولا يمكن تسكين الطلاب بها' });
        }

        // Check capacity if moving into a different room
        if (cleanReqRoomId !== oldStudent.room_id && parseInt(r.current_occupancy, 10) >= parseInt(r.max_capacity, 10)) {
          return res.status(400).json({ success: false, message: `عفواً، الغرفة (${r.room_number}) ممتلئة بالكامل (${r.current_occupancy}/${r.max_capacity})` });
        }

        targetRoomId = cleanReqRoomId;
        targetRoomNumber = String(r.room_number);
        targetApartmentNumber = r.apartment_number ? String(r.apartment_number) : null;
        targetBuildingId = r.building_id || cleanReqBuildingId || targetBuildingId;
      } else {
        // Room was explicitly cleared (de-housed)
        targetRoomId = null;
        targetRoomNumber = null;
        targetApartmentNumber = null;
        if (cleanReqBuildingId !== null) {
          targetBuildingId = cleanReqBuildingId;
        }
      }
    } else if (cleanReqBuildingId !== null && cleanReqBuildingId !== oldStudent.building_id) {
      // Building changed without selecting a room: unbind old room to prevent cross-building corruption
      targetBuildingId = cleanReqBuildingId;
      targetRoomId = null;
      targetRoomNumber = null;
      targetApartmentNumber = null;
    }

    let photoUrl = oldStudent.photo_url;
    if (photo !== undefined) {
      photoUrl = saveBase64Image(photo);
    }

    // Atomic update of student and room occupancies
    const updatedStudent = await withTransaction(async (client) => {
      // If room changed, adjust occupancy counts
      if (oldStudent.room_id && oldStudent.room_id !== targetRoomId) {
        await client.query(
          `UPDATE tbl_rooms SET current_occupancy = GREATEST(current_occupancy - 1, 0) WHERE room_id = $1`,
          [oldStudent.room_id]
        );
      }
      if (targetRoomId && oldStudent.room_id !== targetRoomId) {
        await client.query(
          `UPDATE tbl_rooms SET current_occupancy = current_occupancy + 1 WHERE room_id = $1`,
          [targetRoomId]
        );
      }

      const { rows } = await client.query(
        `UPDATE tbl_students
         SET full_name        = COALESCE($1,  full_name),
             building_id      = $2,
             room_id          = $3,
             room_number      = $4,
             major            = COALESCE($5,  major),
             level            = COALESCE($6,  level),
             phone            = COALESCE($7,  phone),
             university_id    = COALESCE($8,  university_id),
             apartment_number = $9,
             nationality      = COALESCE($10, nationality),
             is_active        = COALESCE($11, is_active),
             photo_url        = $12,
             student_image_url = $13,
             student_category = COALESCE($14, student_category),
             payment_status   = COALESCE(
                                  $15, 
                                  CASE 
                                    WHEN $14 = 'Scholarship_External' THEN 'Exempted'::VARCHAR
                                    WHEN $14 IN ('Saudi', 'Scholarship_Internal') AND payment_status = 'Exempted' THEN 'Unpaid'::VARCHAR
                                    ELSE payment_status
                                  END
                                ),
             national_id      = COALESCE($16, national_id),
             gender           = COALESCE($17, gender),
             updated_at       = NOW()
         WHERE student_id = $18
         RETURNING *`,
        [
          full_name ? String(full_name).trim() : null,
          targetBuildingId,
          targetRoomId,
          targetRoomNumber,
          major !== undefined ? (major ? String(major).trim() : null) : oldStudent.major,
          level !== undefined ? (level ? String(level).trim() : null) : oldStudent.level,
          cleanPhone,
          cleanUnivId,
          targetApartmentNumber,
          nationality !== undefined ? (nationality ? String(nationality).trim() : null) : oldStudent.nationality,
          is_active !== undefined ? Boolean(is_active) : oldStudent.is_active,
          photoUrl,
          photoUrl,
          student_category || oldStudent.student_category,
          payment_status || oldStudent.payment_status,
          cleanNationalId,
          finalGender,
          id
        ]
      );
      return rows[0];
    });

    logAudit({
      userId:      req.user?.userId || req.user?.id,
      action:      AUDIT_ACTION.STUDENT_UPDATED,
      targetTable: 'tbl_students',
      targetId:    parseInt(id, 10),
      oldValue:    sanitize(oldStudent),
      newValue:    sanitize(updatedStudent),
      ipAddress:   req.ip,
    });

    // When student has a room, ensure official housing documents are generated/refreshed
    if (updatedStudent.room_id) {
      generateBothHousingDocuments(id, req.user?.userId || req.user?.id).catch((err) => {
        console.error(`[Housing Docs Auto Gen Error] Student ${id}:`, err.message);
      });
    }

    res.json({ success: true, message: 'تم تحديث بيانات الطالب', data: updatedStudent });
  } catch (err) {
    console.error('[Update Student Error]:', err);
    next(err);
  }
};

// ── POST /api/students/:id/checkout ─────────────
const checkout = async (req, res, next) => {
  try {
    const { id } = req.params;

    // ── Atomic: deactivate student + release room ─
    const checkedOut = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE tbl_students
         SET is_active = FALSE, checkout_date = CURRENT_DATE
         WHERE student_id = $1 AND is_active = TRUE
         RETURNING student_id, full_name, room_id`,
        [id]
      );

      if (rows.length === 0) return null;

      if (rows[0].room_id) {
        await client.query(
          `UPDATE tbl_rooms
           SET current_occupancy = GREATEST(current_occupancy - 1, 0)
           WHERE room_id = $1`,
          [rows[0].room_id]
        );
      }

      return rows[0];
    });

    if (!checkedOut) {
      return res.status(404).json({
        success: false,
        message: 'الطالب غير موجود أو تم تسجيل خروجه مسبقاً',
      });
    }

    logAudit({
      userId:      req.user.userId,
      action:      AUDIT_ACTION.STUDENT_CHECKOUT,
      targetTable: 'tbl_students',
      targetId:    parseInt(id),
      newValue:    { is_active: false, checkout_date: new Date() },
      ipAddress:   req.ip,
    });

    res.json({
      success: true,
      message: `تم تسجيل مغادرة الطالب ${checkedOut.full_name} وتعطيل بطاقته`,
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/students/:id/badge ─────────────────
const generateBadge = async (req, res, next) => {
  try {
    const { id } = req.params;

    const { rows } = await query(
      `SELECT s.*, b.name AS building_name
       FROM tbl_students s
       LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
       WHERE s.student_id = $1`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الطالب غير موجود' });
    }

    const student = rows[0];

    if (!student.is_active) {
      return res.status(400).json({
        success: false,
        message: 'لا يمكن إنشاء بطاقة لطالب غير مقيم',
      });
    }

    // 1. Create a signed QR token (JWT)
    const nonce = uuidv4();
    const qrPayload = {
      sub:   student.student_id,
      nonce,
      iat:   Math.floor(Date.now() / 1000),
    };
    const qrToken = jwt.sign(qrPayload, process.env.QR_SECRET, { algorithm: 'HS256' });

    // 2. Save token to DB
    await query(
      `UPDATE tbl_students SET qr_token = $1 WHERE student_id = $2`,
      [qrToken, student.student_id]
    );

    // 3. Generate QR image (data URL) with crisp margin and high contrast
    const qrDataUrl = await QRCode.toDataURL(qrToken, {
      errorCorrectionLevel: 'M',
      width:  400,
      margin: 4,
      color: {
        dark: '#000000',
        light: '#ffffff',
      }
    });

    // 4. Generate PDF badge
    const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
    fs.mkdirSync(uploadsDir, { recursive: true }); // safe — no-op if exists

    const pdfFileName = `badge_${student.student_id}_${Date.now()}.pdf`;
    const pdfPath     = path.join(uploadsDir, pdfFileName);

    await new Promise((resolve, reject) => {
      const doc    = new PDFDoc({ size: [226, 340], margin: 0 }); // 80×120mm
      const stream = fs.createWriteStream(pdfPath);
      doc.pipe(stream);

      // Background
      doc.rect(0, 0, 226, 340).fill('#1a3a5c');

      // Header bar
      doc.rect(0, 0, 226, 60).fill('#0d2137');
      doc.fillColor('#ffffff').fontSize(10)
         .text('نظام سكن الطلاب الذكي', 10, 15, { align: 'center', width: 206 });
      doc.fontSize(8).text('Smart Dormitory System', 10, 30, { align: 'center', width: 206 });

      // Student name
      doc.fillColor('#f0c040').fontSize(11)
         .text(student.full_name, 10, 75, { align: 'center', width: 206 });

      // Info block
      doc.fillColor('#aaccee').fontSize(8);
      doc.text(`الرقم الجامعي: ${student.university_id || '—'}`,   15, 105);
      doc.text(`رقم الهوية: ${student.national_id || '—'}`,         15, 115);
      doc.text(`التخصص: ${student.major || '—'} (${student.level || '—'})`, 15, 125);
      doc.text(`الجنسية: ${student.nationality || '—'}`,             15, 135);
      doc.text(
        `المبنى: ${student.building_name || '—'} | الشقة: ${student.apartment_number || '—'} | الغرفة: ${student.room_number || '—'}`,
        15, 145
      );

      let dateString = '—';
      if (student.check_in_date) {
        const d = student.check_in_date instanceof Date
          ? student.check_in_date
          : new Date(student.check_in_date);
        dateString = !isNaN(d.getTime()) ? d.toLocaleDateString('ar-SA') : String(student.check_in_date);
      }
      doc.text(`تاريخ السكن: ${dateString}`, 15, 155);

      // QR code
      const qrBuffer = Buffer.from(qrDataUrl.split(',')[1], 'base64');
      doc.image(qrBuffer, 63, 175, { width: 100, height: 100 });

      // Footer
      doc.rect(0, 305, 226, 35).fill('#0d2137');
      doc.fillColor('#aaaaaa').fontSize(7)
         .text(
           'هذه البطاقة ملك للمؤسسة — للاستخدام داخل الحرم الجامعي فقط',
           10, 315, { align: 'center', width: 206 }
         );

      doc.end();
      stream.on('finish', resolve);
      stream.on('error',  reject);
    });

    // 5. Save PDF path to DB
    await query(
      `UPDATE tbl_students SET badge_pdf_path = $1 WHERE student_id = $2`,
      [pdfFileName, student.student_id]
    );

    logAudit({
      userId:      req.user.userId,
      action:      AUDIT_ACTION.BADGE_GENERATED,
      targetTable: 'tbl_students',
      targetId:    student.student_id,
      details: {
        student_name: student.full_name,
        university_id: student.university_id,
        room_number: student.room_number,
        building_name: student.building_name,
      },
      ipAddress:   req.ip,
    });

    res.json({
      success: true,
      message: 'تم إنشاء البطاقة بنجاح',
      data: {
        pdfUrl:    `/uploads/${pdfFileName}`,
        qrPreview: qrDataUrl,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/students/:id ────────────────────
const deleteStudent = async (req, res, next) => {
  try {
    const { id } = req.params;

    const { rows } = await query(
      `SELECT student_id, full_name, room_id, is_active FROM tbl_students WHERE student_id = $1`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الطالب غير موجود' });
    }

    const student = rows[0];

    // Atomic: delete student + release room if active
    await withTransaction(async (client) => {
      if (student.room_id && student.is_active) {
        await client.query(
          `UPDATE tbl_rooms SET current_occupancy = GREATEST(current_occupancy - 1, 0) WHERE room_id = $1`,
          [student.room_id]
        );
      }
      // Delete dependent records from tbl_gate_scans first
      await client.query(`DELETE FROM tbl_gate_scans WHERE student_id = $1`, [id]);
      await client.query(`DELETE FROM tbl_students WHERE student_id = $1`, [id]);
    });

    logAudit({
      userId:      req.user.userId,
      action:      'STUDENT_DELETED',
      targetTable: 'tbl_students',
      targetId:    parseInt(id),
      oldValue:    sanitize(student),
      ipAddress:   req.ip,
    });

    res.json({ success: true, message: `تم حذف الطالب ${student.full_name} بنجاح` });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/students/:id/housing-documents ───────
const getHousingDocuments = async (req, res, next) => {
  try {
    const { id } = req.params;
    const status = await getHousingDocumentsStatus(id);
    if (!status) {
      return res.status(404).json({ success: false, message: 'الطالب غير موجود' });
    }
    res.json({ success: true, data: status });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/students/:id/housing-documents/generate ──
const generateHousingDocuments = async (req, res, next) => {
  try {
    const { id } = req.params;
    const supervisorId = req.user?.userId || req.user?.id;
    const result = await generateBothHousingDocuments(id, supervisorId);
    res.json({
      success: true,
      message: 'تم إنشاء نماذج التسكين والعهدة بنجاح',
      data: result
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/students/:id/furniture-inspection ──
const saveFurnitureInspection = async (req, res, next) => {
  try {
    const { id } = req.params;
    const supervisorId = req.user?.userId || req.user?.id;
    const { room_items, kitchen_items, notes, supervisor_confirmed } = req.body;

    const studentRes = await query(
      `SELECT s.*, b.name AS building_name, r.room_number 
       FROM tbl_students s
       LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
       LEFT JOIN tbl_rooms r ON r.room_id = s.room_id
       WHERE s.student_id = $1`,
      [id]
    );

    if (studentRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الطالب غير موجود' });
    }

    const student = studentRes.rows[0];
    if (!student.room_id) {
      return res.status(400).json({ success: false, message: 'لا يمكن فحص أثاث طالب غير مسكّن في غرفة' });
    }

    const inspectionData = {
      room_items: room_items || {
        'السرير': 'جيدة',
        'الكرسي/الكنب': 'جيدة',
        'الدولاب': 'جيدة',
        'الثلاجة': 'جيدة',
        'المكتب': 'جيدة',
        'الطراحة': 'جيدة'
      },
      kitchen_items: kitchen_items || {
        'الغسالة': 'جيدة',
        'الثلاجة': 'جيدة',
        'برادة المياه': 'جيدة',
        'الفرن': 'جيدة',
        'غلاية المياه': 'جيدة',
        'المايكرويف': 'جيدة'
      },
      notes: notes || '',
      supervisor_confirmed: supervisor_confirmed !== false,
      inspected_by_id: supervisorId,
      inspected_at: new Date().toISOString()
    };

    // Update student with inspection data
    await query(
      `UPDATE tbl_students 
       SET furniture_inspection = $1,
           furniture_inspected_at = NOW(),
           furniture_inspected_by = $2,
           updated_at = NOW()
       WHERE student_id = $3`,
      [JSON.stringify(inspectionData), supervisorId, id]
    );

    // Regenerate housing documents with new inspection checkmarks
    const docResult = await generateBothHousingDocuments(id, supervisorId);

    // Audit log
    logAudit({
      userId:      supervisorId,
      action:      'FURNITURE_INSPECTION_COMPLETED',
      targetTable: 'tbl_students',
      targetId:    parseInt(id, 10),
      details: {
        student_name: student.full_name,
        university_id: student.university_id || student.national_id,
        room_number: student.room_number,
        building_name: student.building_name,
        notes: inspectionData.notes || 'تم الفحص والاعتماد بنجاح',
      },
      ipAddress:   req.ip,
    });

    // Fetch updated student
    const updatedStudentRes = await query(
      `SELECT s.*, 
              COALESCE(b.name, b2.name) AS building_name,
              COALESCE(r.room_number::text, s.room_number) AS room_number,
              a.floor_number AS apt_floor,
              COALESCE(a.apartment_number, s.apartment_number) AS apartment_number,
              u.full_name AS supervisor_name
       FROM tbl_students s
       LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
       LEFT JOIN tbl_rooms r ON r.room_id = s.room_id
       LEFT JOIN tbl_apartments a ON a.apartment_id = r.apartment_id
       LEFT JOIN tbl_buildings b2 ON b2.building_id = a.building_id
       LEFT JOIN tbl_users u ON u.user_id = COALESCE(s.furniture_inspected_by, s.registered_by)
       WHERE s.student_id = $1`,
      [id]
    );

    res.json({
      success: true,
      message: 'تم فحص واعتماد سلامة الأثاث وإصدار محضر استلام العهدة بنجاح',
      data: {
        student: updatedStudentRes.rows[0],
        documents: docResult
      }
    });
  } catch (err) {
    next(err);
  }
};

// ── Helper: parse CSV string to array of objects ──
const parseCsvString = (csvText) => {
  if (!csvText || typeof csvText !== 'string') return [];
  const clean = csvText.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  const lines = clean.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const firstLine = lines[0];
  let delimiter = ',';
  if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) {
    delimiter = ';';
  } else if ((firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length) {
    delimiter = '\t';
  }

  const parseLine = (line) => {
    const values = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        values.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    values.push(current.trim());
    return values;
  };

  const rawHeaders = parseLine(lines[0]);
  
  const headerMap = {
    full_name: ['اسم الطالب', 'الاسم', 'اسم_الطالب', 'name', 'full_name', 'student_name'],
    national_id: ['رقم الهوية', 'الهوية', 'السجل المدني', 'الإقامة', 'رقم_الهوية', 'national_id', 'id_number'],
    university_id: ['الرقم الجامعي', 'رقم القيد', 'الرقم_الجامعي', 'university_id', 'student_id', 'academic_id'],
    apartment_number: ['رقم الشقة', 'الشقة', 'رقم_الشقة', 'apartment', 'apartment_number', 'apt'],
    room_number: ['رقم الغرفة', 'الغرفة', 'رقم_الغرفة', 'room', 'room_number'],
    major: ['التخصص', 'القسم', 'major', 'department'],
    level: ['المستوى', 'المستوى الدراسي', 'السنة', 'level', 'academic_level'],
    phone: ['رقم الجوال', 'الجوال', 'الهاتف', 'رقم_الجوال', 'phone', 'mobile'],
    nationality: ['الجنسية', 'nationality'],
    student_category: ['فئة الطالب', 'الفئة', 'فئة_الطالب', 'category', 'student_category'],
    gender: ['الجنس', 'النوع', 'gender']
  };

  const cleanHeader = (h) => h.replace(/["']/g, '').trim().toLowerCase();

  const columnIndices = {};
  rawHeaders.forEach((rh, idx) => {
    const norm = cleanHeader(rh);
    for (const [key, synonyms] of Object.entries(headerMap)) {
      if (synonyms.some(s => norm === s.toLowerCase() || norm.includes(s.toLowerCase()))) {
        if (columnIndices[key] === undefined) {
          columnIndices[key] = idx;
        }
        break;
      }
    }
  });

  const parsedRows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseLine(lines[i]);
    if (cols.every(c => !c)) continue;
    const rowObj = {};
    for (const [key, colIdx] of Object.entries(columnIndices)) {
      rowObj[key] = cols[colIdx] || '';
    }
    parsedRows.push(rowObj);
  }

  return parsedRows;
};

// ── POST /api/buildings/:id/import-students (or /api/students/import-csv) ──
const importBuildingStudents = async (req, res, next) => {
  try {
    const rawBuildingId = req.params.id || req.params.buildingId || req.body.building_id;
    const buildingId = rawBuildingId ? parseInt(rawBuildingId, 10) : null;

    if (!buildingId || isNaN(buildingId)) {
      return res.status(400).json({ success: false, message: 'معرف المبنى مطلوب' });
    }

    const supervisorId = (req.user && (req.user.userId || req.user.id || req.user.user_id))
      ? parseInt(req.user.userId || req.user.id || req.user.user_id, 10)
      : null;

    // 1. Verify building exists and get its details
    let bRes = await query('SELECT building_id, building_number, name, gender FROM tbl_buildings WHERE building_id = $1', [buildingId]);
    if (bRes.rows.length === 0) {
      bRes = await query('SELECT building_id, building_number, name, gender FROM tbl_buildings WHERE building_number = $1 LIMIT 1', [buildingId]);
    }
    if (bRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المبنى المحدد غير موجود في النظام' });
    }
    const building = bRes.rows[0];
    const targetBuildingId = building.building_id;
    const defaultGender = building.gender || (req.user?.dorm_type !== 'both' ? req.user?.dorm_type : 'male');

    // 2. Extract or parse students list
    let studentsToProcess = [];
    if (Array.isArray(req.body.students)) {
      studentsToProcess = req.body.students;
    } else if (req.body.csv_text) {
      studentsToProcess = parseCsvString(req.body.csv_text);
    } else if (req.file && req.file.buffer) {
      studentsToProcess = parseCsvString(req.file.buffer.toString('utf8'));
    }

    if (!studentsToProcess || studentsToProcess.length === 0) {
      return res.status(400).json({ success: false, message: 'لم يتم العثور على أي بيانات طلاب في الملف أو الطلب' });
    }

    // 3. Fetch all rooms and apartments for this building
    const roomsRes = await query(
      `SELECT r.room_id, r.room_number, r.room_type, r.max_capacity, r.current_occupancy,
              a.apartment_id, a.apartment_number
       FROM tbl_rooms r
       JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
       WHERE a.building_id = $1`,
      [targetBuildingId]
    );

    const nonHabitableTypes = ['storage', 'Guest_Storage', 'guest_storage', 'safe_deposit', 'non_habitable'];

    // Track running room occupancy in-memory
    const roomOccupancyMap = new Map();
    roomsRes.rows.forEach(r => {
      roomOccupancyMap.set(r.room_id, {
        ...r,
        running_occupancy: parseInt(r.current_occupancy || 0, 10),
        max_capacity: parseInt(r.max_capacity || 0, 10)
      });
    });

    // 4. Fetch existing national_id and university_id to prevent duplicate key crashes
    const existingIdsRes = await query(`SELECT national_id, university_id FROM tbl_students`);
    const existingNationalIds = new Set(existingIdsRes.rows.map(r => String(r.national_id).trim()));
    const existingUnivIds = new Set(existingIdsRes.rows.map(r => String(r.university_id).trim()));

    const seenBatchNationalIds = new Set();
    const seenBatchUnivIds = new Set();

    const validRowsToInsert = [];
    const errors = [];
    const roomIncrements = new Map();

    const cleanNum = (str) => {
      if (!str) return '';
      return String(str).replace(/^(غرفة|شقة|الشقة|الغرفة)\s*/, '').trim();
    };

    // 5. Validate and prepare each row
    for (let index = 0; index < studentsToProcess.length; index++) {
      const row = studentsToProcess[index];
      const rowNum = index + 1;
      const fullName = (row.full_name || row.name || '').trim();
      const nationalId = (row.national_id || '').trim();
      const univId = (row.university_id || '').trim();

      if (!fullName) {
        errors.push({ row: rowNum, name: '—', reason: 'اسم الطالب مطلوب ولا يمكن أن يكون فارغاً' });
        continue;
      }

      if (!nationalId || !/^\d{10}$/.test(nationalId)) {
        errors.push({ row: rowNum, name: fullName, reason: `رقم الهوية "${nationalId || 'فارغ'}" غير صحيح، يجب أن يتكون من 10 أرقام` });
        continue;
      }

      if (existingNationalIds.has(nationalId) || seenBatchNationalIds.has(nationalId)) {
        errors.push({ row: rowNum, name: fullName, reason: `رقم الهوية "${nationalId}" مسجل مسبقاً لطالب آخر` });
        continue;
      }

      if (!univId || !/^\d{9}$/.test(univId)) {
        errors.push({ row: rowNum, name: fullName, reason: `الرقم الجامعي "${univId || 'فارغ'}" غير صحيح، يجب أن يتكون من 9 أرقام` });
        continue;
      }

      if (existingUnivIds.has(univId) || seenBatchUnivIds.has(univId)) {
        errors.push({ row: rowNum, name: fullName, reason: `الرقم الجامعي "${univId}" مسجل مسبقاً لطالب آخر` });
        continue;
      }

      seenBatchNationalIds.add(nationalId);
      seenBatchUnivIds.add(univId);

      // Student category normalization
      let cat = 'Saudi';
      const rawCat = (row.student_category || row.category || '').trim();
      if (rawCat.includes('خارجي') || rawCat === 'Scholarship_External') {
        cat = 'Scholarship_External';
      } else if (rawCat.includes('داخلي') || rawCat === 'Scholarship_Internal') {
        cat = 'Scholarship_Internal';
      } else {
        cat = 'Saudi';
      }

      const paymentStatus = cat === 'Scholarship_External' ? 'Exempted' : 'Paid';
      const nationality = (row.nationality || (cat === 'Saudi' ? 'سعودي' : '')).trim() || 'سعودي';
      const gender = (row.gender && ['male', 'female'].includes(String(row.gender).toLowerCase())) 
        ? String(row.gender).toLowerCase() 
        : (String(row.gender).includes('أنثى') || String(row.gender).includes('طالبة') ? 'female' : defaultGender);

      // Room matching logic
      let matchedRoomId = null;
      let resolvedRoomNum = null;
      let resolvedAptNum = null;
      const targetRoomNum = cleanNum(row.room_number || row.room);
      const targetAptNum = cleanNum(row.apartment_number || row.apartment || row.apt);

      if (targetRoomNum || targetAptNum) {
        let candidates = Array.from(roomOccupancyMap.values());

        if (targetAptNum) {
          candidates = candidates.filter(r => cleanNum(r.apartment_number) === targetAptNum);
        }

        if (targetRoomNum) {
          candidates = candidates.filter(r => cleanNum(r.room_number) === targetRoomNum);
        }

        if (candidates.length === 0 && targetRoomNum) {
          candidates = Array.from(roomOccupancyMap.values()).filter(r => cleanNum(r.room_number) === targetRoomNum);
        }

        if (candidates.length > 0) {
          const roomObj = candidates[0];
          if (nonHabitableTypes.includes(roomObj.room_type) || roomObj.max_capacity === 0) {
            errors.push({ row: rowNum, name: fullName, reason: `الغرفة ${roomObj.room_number} مصنفة كـ (غير قابلة للتسكين) - تم إلغاء الصف` });
            continue;
          } else if (roomObj.running_occupancy >= roomObj.max_capacity) {
            errors.push({ row: rowNum, name: fullName, reason: `الغرفة ${roomObj.room_number} (شقة ${roomObj.apartment_number}) ممتلئة السعة (${roomObj.max_capacity}/${roomObj.max_capacity}) - تم إلغاء الصف` });
            continue;
          } else {
            matchedRoomId = roomObj.room_id;
            resolvedRoomNum = String(roomObj.room_number);
            resolvedAptNum = String(roomObj.apartment_number);

            roomObj.running_occupancy += 1;
            roomIncrements.set(matchedRoomId, (roomIncrements.get(matchedRoomId) || 0) + 1);
          }
        } else {
          errors.push({ row: rowNum, name: fullName, reason: `لم يتم العثور على الغرفة (${targetRoomNum || '—'}) / الشقة (${targetAptNum || '—'}) في هذا المبنى` });
          continue;
        }
      }

      validRowsToInsert.push({
        national_id: nationalId,
        full_name: fullName,
        building_id: targetBuildingId,
        room_id: matchedRoomId,
        room_number: resolvedRoomNum,
        major: (row.major || '').trim() || null,
        level: (row.level || '').trim() || null,
        phone: (row.phone || '').trim() || null,
        check_in_date: new Date(),
        registered_by: supervisorId,
        university_id: univId,
        apartment_number: resolvedAptNum,
        nationality: nationality,
        is_active: true,
        photo_url: null,
        student_image_url: null,
        student_category: cat,
        payment_status: paymentStatus,
        gender: gender
      });
    }

    if (validRowsToInsert.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'تعذر استيراد أي طالب. يرجى مراجعة الأخطاء المرفقة أدناه.',
        summary: {
          totalRows: studentsToProcess.length,
          importedCount: 0,
          housedCount: 0,
          unhousedCount: 0,
          errorsCount: errors.length,
          errors
        }
      });
    }

    // 6. Execute atomic batch insertion
    const insertedStudents = await withTransaction(async (client) => {
      const inserted = [];

      for (const st of validRowsToInsert) {
        const { rows } = await client.query(
          `INSERT INTO tbl_students
             (national_id, full_name, building_id, room_id, room_number,
              major, level, phone, check_in_date, registered_by,
              university_id, apartment_number, nationality, is_active, photo_url, student_image_url,
              student_category, payment_status, gender)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
           RETURNING student_id, full_name, national_id, university_id, room_id, room_number, apartment_number, building_id`,
          [
            st.national_id, st.full_name, st.building_id, st.room_id, st.room_number,
            st.major, st.level, st.phone, st.check_in_date, st.registered_by,
            st.university_id, st.apartment_number, st.nationality, st.is_active,
            st.photo_url, st.student_image_url, st.student_category, st.payment_status,
            st.gender
          ]
        );
        inserted.push(rows[0]);
      }

      for (const [roomId, count] of roomIncrements.entries()) {
        await client.query(
          `UPDATE tbl_rooms
           SET current_occupancy = current_occupancy + $1
           WHERE room_id = $2`,
          [count, roomId]
        );
      }

      return inserted;
    });

    // 7. Audit log
    logAudit({
      userId: supervisorId,
      action: AUDIT_ACTION.STUDENT_CREATED,
      targetTable: 'tbl_students',
      targetId: insertedStudents[0]?.student_id || 0,
      newValue: {
        action: 'CSV_BULK_IMPORT',
        building_id: targetBuildingId,
        building_name: building.name,
        imported_count: insertedStudents.length,
        errors_count: errors.length
      },
      ipAddress: req.ip,
    });

    // 8. Auto-generate housing documents in background for students assigned to rooms
    insertedStudents.forEach(st => {
      if (st.room_id) {
        generateBothHousingDocuments(st.student_id, supervisorId).catch(() => {});
      }
    });

    const housedCount = insertedStudents.filter(s => s.room_id).length;
    const unhousedCount = insertedStudents.length - housedCount;

    res.status(201).json({
      success: true,
      message: `تم استيراد ${insertedStudents.length} طالب بنجاح في ${building.name}!`,
      summary: {
        totalRows: studentsToProcess.length,
        importedCount: insertedStudents.length,
        housedCount,
        unhousedCount,
        errorsCount: errors.length,
        errors
      },
      data: insertedStudents
    });
  } catch (err) {
    console.error('[Import Students Error]:', err);
    next(err);
  }
};

// ── GET /api/students/csv-template (or /api/buildings/:id/csv-template) ──
const getCSVTemplate = async (req, res, next) => {
  try {
    const rawBuildingId = req.params.id || req.params.buildingId || req.query.building_id;
    let bName = 'المبنى';
    if (rawBuildingId) {
      const bRes = await query('SELECT name FROM tbl_buildings WHERE building_id = $1 OR building_number = $1', [rawBuildingId]);
      if (bRes.rows.length > 0) {
        bName = bRes.rows[0].name;
      }
    }

    const headers = 'اسم الطالب,رقم الهوية,الرقم الجامعي,رقم الشقة,رقم الغرفة,التخصص,المستوى الدراسي,رقم الجوال,الجنسية,فئة الطالب,الجنس';
    const sampleRows = [
      'محمد أحمد علي,1098765432,443200101,1,1,علوم الحاسب,الرابع,0501234567,سعودي,سعودي,ذكر',
      'سعيد خالد العتيبي,1087654321,443200102,1,1,هندسة برمجيات,الخامس,0551234568,سعودي,سعودي,ذكر',
      'عمر محمود فاروق,2198765432,443200103,1,2,نظم المعلومات,الثالث,0561234569,موريتانيا,منحة خارجية,ذكر'
    ];

    const csvContent = '\uFEFF' + [headers, ...sampleRows].join('\r\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="students_template_${encodeURIComponent(bName)}.csv"`);
    res.status(200).send(csvContent);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getAll,
  getById,
  create,
  update,
  checkout,
  generateBadge,
  deleteStudent,
  getHousingDocuments,
  generateHousingDocuments,
  saveFurnitureInspection,
  importBuildingStudents,
  getCSVTemplate,
  parseCsvString
};
