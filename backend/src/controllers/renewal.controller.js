const fs = require('fs');
const path = require('path');
const { query, withTransaction } = require('../config/database');
const { logAudit } = require('../utils/auditLogger');
const { generateBothHousingDocuments } = require('../utils/housingDocuments.helper');
const { parseReceiptFile } = require('../utils/receiptParser.helper');

function getMaxLevelForMajor(majorStr) {
  if (!majorStr) return 8;
  const lower = String(majorStr).toLowerCase();

  const is10Levels =
    lower.includes('حاسب') || lower.includes('حاسوب') || lower.includes('برمجيات') ||
    lower.includes('تقنية المعلومات') || lower.includes('نظم المعلومات') || lower.includes('سيبراني') ||
    lower.includes('ذكاء') || lower.includes('computer') || lower.includes('software') || lower.includes('cyber') ||
    lower.includes('هندس') || lower.includes('engineer') ||
    lower.includes('طب') || lower.includes('صيدل') || lower.includes('تمريض') ||
    lower.includes('صحة') || lower.includes('علاج') || lower.includes('medic') || lower.includes('pharma');

  return is10Levels ? 10 : 8;
}

function incrementLevel(levelStr, majorStr) {
  const maxLevel = getMaxLevelForMajor(majorStr);
  if (!levelStr) return { level: 'المستوى الأول', graduated: false };

  const trimmed = levelStr.trim();

  // 1. Arabic Ordinal Text mapping
  const arabicLevels = {
    'المستوى الأول': 1, 'المستوى الثاني': 2, 'المستوى الثالث': 3, 'المستوى الرابع': 4,
    'المستوى الخامس': 5, 'المستوى السادس': 6, 'المستوى السابع': 7, 'المستوى الثامن': 8,
    'المستوى التاسع': 9, 'المستوى العاشر': 10
  };
  const arabicLevelsRev = {
    1: 'المستوى الأول', 2: 'المستوى الثاني', 3: 'المستوى الثالث', 4: 'المستوى الرابع',
    5: 'المستوى الخامس', 6: 'المستوى السادس', 7: 'المستوى السابع', 8: 'المستوى الثامن',
    9: 'المستوى التاسع', 10: 'المستوى العاشر'
  };

  const levelVal = arabicLevels[trimmed];
  if (levelVal) {
    const nextNum = levelVal + 1;
    if (nextNum > maxLevel) {
      return { level: 'Graduated', graduated: true };
    }
    return { level: arabicLevelsRev[nextNum], graduated: false };
  }

  // 2. Alphanumeric / Digits Extraction (e.g. 'Level 1', 'المستوى 1', or plain '1')
  const match = trimmed.match(/\d+/);
  if (match) {
    const currentNum = parseInt(match[0], 10);
    const nextNum = currentNum + 1;
    if (nextNum > maxLevel) {
      return { level: 'Graduated', graduated: true };
    }
    const prefix = trimmed.substring(0, match.index);
    const suffix = trimmed.substring(match.index + match[0].length);
    return { level: `${prefix}${nextNum}${suffix}`, graduated: false };
  }

  return { level: 'المستوى الثاني', graduated: false };
}

/**
 * ── POST /api/renewals/open ─────────────────────────
 * Open a new renewal period and bulk generate renewal records.
 */
const openPeriod = async (req, res, next) => {
  try {
    const { academic_year, semester, end_date } = req.body;

    if (!academic_year || !semester) {
      return res.status(400).json({ success: false, message: 'السنة الأكاديمية والفصل الدراسي مطلوبان.' });
    }

    let parsedEndDate = null;
    if (end_date) {
      const dt = new Date(end_date);
      if (isNaN(dt.getTime())) {
        return res.status(400).json({ success: false, message: 'تاريخ انتهاء الفترة غير صالح.' });
      }
      if (dt <= new Date()) {
        return res.status(400).json({ success: false, message: 'يجب أن يكون تاريخ انتهاء فترة التجديد في المستقبل.' });
      }
      parsedEndDate = dt.toISOString();
    }

    await ensureRenewalTables();

    const result = await withTransaction(async (client) => {
      // 1. Close all previous periods
      await client.query('UPDATE tbl_renewal_periods SET is_open = FALSE, closed_at = COALESCE(closed_at, NOW()) WHERE is_open = TRUE');

      // 2. Insert new period
      const { rows: periodRows } = await client.query(
        `INSERT INTO tbl_renewal_periods (academic_year, semester, is_open, end_date, show_in_revenues) 
         VALUES ($1, $2, TRUE, $3, TRUE) RETURNING period_id, academic_year, semester, is_open, end_date, show_in_revenues, created_at`,
        [academic_year, semester, parsedEndDate]
      );
      const newPeriodId = periodRows[0].period_id;

      // 3. Fetch active students with room capacity details
      const { rows: students } = await client.query(
        `SELECT s.student_id, s.student_category, s.room_id, 
                rm.max_capacity, rm.room_type
         FROM tbl_students s
         LEFT JOIN tbl_rooms rm ON s.room_id = rm.room_id
         WHERE s.is_active = TRUE`
      );

      let insertedCount = 0;

      // 4. Bulk insert renewals with strict room pricing rules:
      // - Exempt (Scholarship_External) -> 0 SAR
      // - Triple Room (capacity = 3) -> 1000 SAR
      // - Double Room (capacity = 2 or default) -> 1200 SAR
      for (const student of students) {
        let amountDue = 1200;
        let status = 'Pending';

        const isExempt = student.student_category === 'Scholarship_External' || student.student_category === 'Exempt';
        if (isExempt) {
          amountDue = 0;
          status = 'Exempt';
        } else {
          const roomCap = parseInt(student.max_capacity || 2, 10);
          const isTriple = roomCap === 3 ||
            student.student_category === 'Regular_Triple' ||
            (student.room_type && String(student.room_type).includes('ثلاثية'));
          if (isTriple) {
            amountDue = 1000;
          } else {
            amountDue = 1200;
          }
        }

        const insertRes = await client.query(
          `INSERT INTO tbl_renewals (student_id, period_id, amount_due, status) 
           VALUES ($1, $2, $3, $4) 
           ON CONFLICT (student_id, period_id) DO NOTHING 
           RETURNING renewal_id`,
          [student.student_id, newPeriodId, amountDue, status]
        );

        if (insertRes.rowCount > 0) insertedCount++;
      }

      return { newPeriodId, studentsCount: students.length, insertedCount };
    });

    res.json({
      success: true,
      message: 'New renewal period opened successfully.',
      data: result
    });
  } catch (err) {
    next(err);
  }
};

/**
 * ── POST /api/renewals/close ────────────────────────
 * Close/End the active renewal period (Dorm Manager / General Supervisor).
 * Once closed, no student can upload receipts or be renewed.
 */
const closePeriod = async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    await ensureRenewalTables();

    const { rows } = await query(
      `UPDATE tbl_renewal_periods
       SET is_open = FALSE, closed_at = NOW()
       WHERE is_open = TRUE
       RETURNING period_id, academic_year, semester, closed_at`
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'لا توجد فترة تجديد مفتوحة حالياً لإغلاقها.' });
    }

    logAudit({
      userId,
      action: 'RENEWAL_PERIOD_CLOSED',
      targetTable: 'tbl_renewal_periods',
      targetId: rows[0].period_id.toString(),
      newValue: rows[0],
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: 'تم إغلاق وإنهاء فترة التجديد بنجاح. لن يتمكن أي طالب من التجديد أو رفع الإيصالات بعد الآن.',
      data: rows[0]
    });
  } catch (err) {
    next(err);
  }
};

/**
 * ── GET /api/renewals/status ────────────────────────
 * Check whether a renewal period is currently open (used by Telegram Bot & UI).
 */
const getRenewalPeriodStatus = async (req, res, next) => {
  try {
    const activePeriod = await getActiveOpenPeriod();
    res.json({
      success: true,
      data: {
        is_open: Boolean(activePeriod),
        period: activePeriod || null
      }
    });
  } catch (err) {
    next(err);
  }
};

/**
 * ── POST /api/renewals/:renewalId/pay ───────────────
 * Process payment / Confirm student renewal — updates renewal status to 'Paid'.
 * Programmatically reads the receipt (OCR / PDF) to extract sender account name,
 * amount, and payment date, archives the record & receipt into tbl_revenues for
 * Dorm Manager, and removes the receipt from the student's profile page.
 * Only allowed while the renewal period is open and not expired.
 */
const processPayment = async (req, res, next) => {
  try {
    const { renewalId } = req.params;
    const userId = req.user.userId || req.user.id;

    await ensureRenewalTables();

    // Pre-fetch renewal outside transaction so OCR does not hold a DB row lock
    const { rows: preRows } = await query(
      `SELECT r.*, s.level, s.major, s.student_id, s.full_name, s.university_id, s.national_id,
              p.is_open AS period_is_open, p.end_date AS period_end_date
       FROM tbl_renewals r
       JOIN tbl_students s ON r.student_id = s.student_id
       JOIN tbl_renewal_periods p ON r.period_id = p.period_id
       WHERE r.renewal_id = $1`,
      [renewalId]
    );

    if (preRows.length === 0) {
      return res.status(404).json({ success: false, message: 'سجل التجديد غير موجود.' });
    }

    const preRecord = preRows[0];
    const preExpired = preRecord.period_end_date && new Date(preRecord.period_end_date) < new Date();
    if (!preRecord.period_is_open || preExpired) {
      if (preRecord.period_is_open && preExpired) {
        await query(`UPDATE tbl_renewal_periods SET is_open = FALSE, closed_at = NOW() WHERE period_id = $1`, [preRecord.period_id]);
      }
      return res.status(403).json({
        success: false,
        message: 'عذراً، انتهت فترة التجديد أو تم إغلاقها ولا يمكن تجديد السكن لأي طالب بعد انتهاء الفترة.'
      });
    }
    if (preRecord.status === 'Paid') {
      return res.status(400).json({ success: false, message: 'تم تأكيد التجديد والدفع مسبقاً لهذا الطالب.' });
    }
    if (preRecord.status === 'Exempt') {
      return res.status(400).json({ success: false, message: 'الطالب معفى من السداد.' });
    }

    // Run programmatic receipt reader (OCR / PDF parser) if receipt exists
    let parsedReceipt = {
      sender_account_name: 'غير محدد (دفع يدوي)',
      amount_paid: parseFloat(preRecord.amount_due || 0),
      payment_date: preRecord.receipt_uploaded_at || new Date().toISOString(),
      reference_number: null,
      raw_ocr_text: '',
      ocr_status: 'no_file'
    };

    if (preRecord.receipt_url || preRecord.receipt_base64) {
      try {
        parsedReceipt = await parseReceiptFile({
          receiptUrl: preRecord.receipt_url,
          receiptBase64: preRecord.receipt_base64,
          defaultAmount: preRecord.amount_due,
          defaultDate: preRecord.receipt_uploaded_at || new Date().toISOString()
        });
      } catch (ocrErr) {
        console.warn('[processPayment] Receipt OCR fallback:', ocrErr.message);
      }
    }

    const finalAmountPaid = parseFloat(parsedReceipt.amount_paid || preRecord.amount_due || 0);
    const roomTypeLabel = preRecord.room_type_preference === 'triple' ? 'غرفة ثلاثية' : 'غرفة ثنائية';

    const result = await withTransaction(async (client) => {
      // 1. Lock renewal row
      const { rows: renewalRows } = await client.query(
        `SELECT r.*, s.level, s.major, s.student_id, s.full_name, s.university_id, s.national_id,
                p.is_open AS period_is_open, p.end_date AS period_end_date
         FROM tbl_renewals r 
         JOIN tbl_students s ON r.student_id = s.student_id 
         JOIN tbl_renewal_periods p ON r.period_id = p.period_id
         WHERE r.renewal_id = $1 
         FOR UPDATE OF r`,
        [renewalId]
      );

      if (renewalRows.length === 0) {
        throw { status: 404, message: 'سجل التجديد غير موجود.' };
      }

      const record = renewalRows[0];

      const isExpired = record.period_end_date && new Date(record.period_end_date) < new Date();
      if (!record.period_is_open || isExpired) {
        throw { status: 403, message: 'عذراً، انتهت فترة التجديد أو تم إغلاقها ولا يمكن تجديد السكن لأي طالب بعد انتهاء الفترة.' };
      }
      if (record.status === 'Paid') {
        throw { status: 400, message: 'تم تأكيد التجديد والدفع مسبقاً لهذا الطالب.' };
      }
      if (record.status === 'Exempt') {
        throw { status: 400, message: 'الطالب معفى من السداد.' };
      }

      // 2. Mark renewal as Paid & archived_to_revenue = TRUE
      const { rows: updatedRenewal } = await client.query(
        `UPDATE tbl_renewals 
         SET status = 'Paid', 
             amount_paid = $1, 
             paid_at = NOW(), 
             processed_by = $2,
             archived_to_revenue = TRUE
         WHERE renewal_id = $3 
         RETURNING *`,
        [finalAmountPaid, userId, renewalId]
      );

      // 3. Archive receipt & extracted OCR data permanently into tbl_revenues (Dorm Manager only)
      const { rows: revenueRows } = await client.query(
        `INSERT INTO tbl_revenues (
            period_id, renewal_id, student_id, student_name, university_id, national_id,
            room_type, sender_account_name, amount_paid, payment_date, reference_number,
            receipt_url, receipt_base64, raw_ocr_text, ocr_status, approved_by, approved_at
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
         ON CONFLICT (renewal_id) DO UPDATE SET
            sender_account_name = EXCLUDED.sender_account_name,
            amount_paid = EXCLUDED.amount_paid,
            payment_date = EXCLUDED.payment_date,
            reference_number = EXCLUDED.reference_number,
            receipt_url = EXCLUDED.receipt_url,
            receipt_base64 = EXCLUDED.receipt_base64,
            raw_ocr_text = EXCLUDED.raw_ocr_text,
            ocr_status = EXCLUDED.ocr_status,
            approved_by = EXCLUDED.approved_by,
            approved_at = NOW()
         RETURNING revenue_id, student_name, sender_account_name, amount_paid, payment_date, reference_number, ocr_status`,
        [
          record.period_id,
          record.renewal_id,
          record.student_id,
          record.full_name,
          record.university_id || null,
          record.national_id || null,
          roomTypeLabel,
          parsedReceipt.sender_account_name,
          finalAmountPaid,
          parsedReceipt.payment_date,
          parsedReceipt.reference_number || null,
          record.receipt_url || null,
          record.receipt_base64 || null,
          parsedReceipt.raw_ocr_text || null,
          parsedReceipt.ocr_status || 'parsed',
          userId
        ]
      );

      // 4. Update student payment_status = 'Paid' AND remove receipt from student's profile page
      await client.query(
        `UPDATE tbl_students 
         SET payment_status = 'Paid',
             renewal_receipt_path = NULL,
             renewal_receipt_uploaded_at = NULL,
             updated_at = NOW()
         WHERE student_id = $1`,
        [record.student_id]
      );

      // 5. Audit Log
      await client.query(
        `INSERT INTO tbl_audit_logs (user_id, action, target_table, target_id, details) VALUES ($1, $2, $3, $4, $5)`,
        [userId, 'RENEWAL_PAID', 'tbl_renewals', renewalId.toString(),
          JSON.stringify({
            amount_paid: finalAmountPaid,
            student_id: record.student_id,
            student_name: record.full_name,
            sender_account_name: parsedReceipt.sender_account_name,
            archived_revenue_id: revenueRows[0]?.revenue_id
          })]
      );

      return { renewal: updatedRenewal[0], revenue: revenueRows[0] };
    });

    res.json({
      success: true,
      message: 'تم تأكيد الإيصال وتجديد السكن للطالب بنجاح، وتمت قراءة الإيصال وأرشفته في صفحة الإيرادات وحذفه من صفحة الطالب.',
      data: result
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    next(err);
  }
};

/**
 * ── DELETE /api/renewals/:renewalId/receipt ─────────
 * Supervisor deletes/rejects an uploaded renewal receipt after review.
 * Clears the receipt from tbl_renewals and tbl_students so the student can re-upload.
 */
const deleteRenewalReceipt = async (req, res, next) => {
  try {
    const { renewalId } = req.params;
    const userId = req.user.userId || req.user.id;

    const result = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT r.*, s.full_name, s.renewal_receipt_path
         FROM tbl_renewals r
         JOIN tbl_students s ON r.student_id = s.student_id
         WHERE r.renewal_id = $1
         FOR UPDATE OF r`,
        [renewalId]
      );

      if (rows.length === 0) {
        throw { status: 404, message: 'سجل التجديد غير موجود.' };
      }

      const record = rows[0];

      if (record.status === 'Paid') {
        throw { status: 400, message: 'لا يمكن حذف إيصال تم تأكيده واعتماد التجديد به مسبقاً.' };
      }

      // Remove file from disk if present
      const fileToDelete = record.receipt_path || (record.receipt_url && record.receipt_url.startsWith('/uploads/') ? path.basename(record.receipt_url) : null);
      if (fileToDelete) {
        try {
          const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
          const filePath = path.join(uploadsDir, 'receipts', path.basename(fileToDelete));
          if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
          }
        } catch (fsErr) {
          console.warn('[deleteRenewalReceipt] Could not remove receipt file from disk:', fsErr.message);
        }
      }

      // Clear receipt fields on tbl_renewals
      await client.query(
        `UPDATE tbl_renewals
         SET receipt_url = NULL,
             receipt_path = NULL,
             receipt_uploaded_at = NULL
         WHERE renewal_id = $1`,
        [renewalId]
      );

      // Clear receipt fields on tbl_students
      await client.query(
        `UPDATE tbl_students
         SET renewal_receipt_path = NULL,
             renewal_receipt_uploaded_at = NULL,
             updated_at = NOW()
         WHERE student_id = $1`,
        [record.student_id]
      );

      // Audit Log
      await client.query(
        `INSERT INTO tbl_audit_logs (user_id, action, target_table, target_id, details) VALUES ($1, $2, $3, $4, $5)`,
        [
          userId,
          'RENEWAL_RECEIPT_DELETED',
          'tbl_renewals',
          renewalId.toString(),
          JSON.stringify({ student_id: record.student_id, student_name: record.full_name, deleted_receipt: record.receipt_url })
        ]
      );

      return { renewal_id: record.renewal_id, student_id: record.student_id, student_name: record.full_name };
    });

    res.json({ success: true, message: 'تم حذف الإيصال بنجاح.', data: result });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    next(err);
  }
};

/**
 * ── POST /api/renewals/:studentId/promote ───────────
 * Manual promotion: supervisor promotes student level after payment verification.
 */
const promoteStudent = async (req, res, next) => {
  try {
    const { studentId } = req.params;
    const userId = req.user.userId || req.user.id;

    const result = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT student_id, level, major, room_id, is_active FROM tbl_students WHERE student_id = $1 FOR UPDATE`,
        [studentId]
      );

      if (rows.length === 0) throw { status: 404, message: 'الطالب غير موجود.' };

      const student = rows[0];
      const { level: nextLevel, graduated } = incrementLevel(student.level, student.major);

      let finalIsActive = true;
      if (graduated) {
        finalIsActive = false;
        if (student.room_id) {
          await client.query(
            `UPDATE tbl_rooms SET current_occupancy = GREATEST(current_occupancy - 1, 0) WHERE room_id = $1`,
            [student.room_id]
          );
        }
      }

      await client.query(
        `UPDATE tbl_students SET level = $1, is_active = $2, updated_at = NOW() WHERE student_id = $3`,
        [graduated ? 'Graduated' : nextLevel, finalIsActive, studentId]
      );

      await client.query(
        `INSERT INTO tbl_audit_logs (user_id, action, target_table, target_id, details) VALUES ($1, $2, $3, $4, $5)`,
        [userId, 'STUDENT_PROMOTED', 'tbl_students', studentId.toString(),
          JSON.stringify({ previous_level: student.level, new_level: graduated ? 'Graduated' : nextLevel, graduated })]
      );

      return { previous_level: student.level, new_level: graduated ? 'Graduated' : nextLevel, graduated, is_active: finalIsActive };
    });

    res.json({ success: true, message: result.graduated ? 'تم تخريج الطالب وإخلاء غرفته.' : `تمت الترقية بنجاح إلى ${result.new_level}.`, data: result });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    next(err);
  }
};

/**
 * ── POST /api/renewals/:studentId/transfer-room ─────
 * Transfer student from current room to a new room.
 */
const transferStudentRoom = async (req, res, next) => {
  try {
    const { studentId } = req.params;
    const { new_room_id } = req.body;
    const userId = req.user?.userId || req.user?.id || null;

    if (!new_room_id) {
      return res.status(400).json({ success: false, message: 'new_room_id مطلوب.' });
    }

    const result = await withTransaction(async (client) => {
      // Fetch student current room
      const { rows: stuRows } = await client.query(
        `SELECT student_id, full_name, room_id, building_id FROM tbl_students WHERE student_id = $1 FOR UPDATE`,
        [studentId]
      );
      if (stuRows.length === 0) throw { status: 404, message: 'الطالب غير موجود.' };
      const student = stuRows[0];

      // Fetch new room info
      const { rows: roomRows } = await client.query(
        `SELECT room_id, room_number, max_capacity, current_occupancy, apartment_id FROM tbl_rooms WHERE room_id = $1 FOR UPDATE`,
        [new_room_id]
      );
      if (roomRows.length === 0) throw { status: 404, message: 'الغرفة الجديدة غير موجودة.' };
      const newRoom = roomRows[0];

      if (newRoom.current_occupancy >= newRoom.max_capacity) {
        throw { status: 400, message: `الغرفة ${newRoom.room_number} ممتلئة (${newRoom.current_occupancy}/${newRoom.max_capacity}).` };
      }

      const oldRoomId = student.room_id;
      if (oldRoomId && Number(oldRoomId) === Number(new_room_id)) {
        throw { status: 400, message: 'الطالب مسكّن بالفعل في هذه الغرفة.' };
      }

      // Release old room
      if (oldRoomId) {
        await client.query(
          `UPDATE tbl_rooms SET current_occupancy = GREATEST(current_occupancy - 1, 0) WHERE room_id = $1`,
          [oldRoomId]
        );
      }

      // Fetch building_id and apartment_number from tbl_apartments for the new room
      let buildingId = null;
      let apartmentNumber = null;
      if (newRoom.apartment_id) {
        const { rows: aptRows } = await client.query(
          `SELECT building_id, apartment_number FROM tbl_apartments WHERE apartment_id = $1`,
          [newRoom.apartment_id]
        );
        if (aptRows.length > 0) {
          buildingId = aptRows[0].building_id;
          apartmentNumber = aptRows[0].apartment_number;
        }
      }

      // Assign new room
      await client.query(
        `UPDATE tbl_rooms SET current_occupancy = current_occupancy + 1 WHERE room_id = $1`,
        [new_room_id]
      );

      await client.query(
        `UPDATE tbl_students 
         SET room_id = $1, 
             room_number = $2, 
             building_id = COALESCE($3, building_id), 
             apartment_number = COALESCE($4, apartment_number), 
             updated_at = NOW() 
         WHERE student_id = $5`,
        [new_room_id, newRoom.room_number, buildingId, apartmentNumber, studentId]
      );

      await client.query(
        `INSERT INTO tbl_audit_logs (user_id, action, target_table, target_id, details) VALUES ($1, $2, $3, $4, $5)`,
        [userId, 'STUDENT_ROOM_TRANSFER', 'tbl_students', studentId.toString(),
          JSON.stringify({ student_name: student.full_name, old_room_id: oldRoomId, new_room_id, new_room_number: newRoom.room_number })]
      );

      return { student_name: student.full_name, old_room_id: oldRoomId, new_room_id, new_room_number: newRoom.room_number };
    });

    // Auto-update official housing documents in background
    generateBothHousingDocuments(studentId, userId).catch((err) => {
      console.error(`[Housing Docs Auto Gen Error on Transfer] Student ${studentId}:`, err.message);
    });

    res.json({ success: true, message: `تم نقل الطالب ${result.student_name} إلى غرفة ${result.new_room_number} بنجاح.`, data: result });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    console.error('[transferStudentRoom ERROR]:', err);
    next(err);
  }
};


async function ensureRenewalTables() {
  await query(`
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
  await query(`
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

    CREATE TABLE IF NOT EXISTS tbl_system_migrations (
      migration_key VARCHAR(100) PRIMARY KEY,
      applied_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // One-time cleanup: hide old pre-revenues closed test periods that have 0 receipts,
  // keeping ONLY the currently open semester and all new semesters opened from now on.
  const migCheck = await query(
    `SELECT migration_key FROM tbl_system_migrations WHERE migration_key = 'hide_legacy_test_renewal_periods_v1'`
  );
  if (migCheck.rows.length === 0) {
    await query(`
      UPDATE tbl_renewal_periods p
      SET show_in_revenues = FALSE
      WHERE p.is_open = FALSE
        AND NOT EXISTS (SELECT 1 FROM tbl_revenues rv WHERE rv.period_id = p.period_id)
    `);
    await query(
      `INSERT INTO tbl_system_migrations (migration_key) VALUES ('hide_legacy_test_renewal_periods_v1') ON CONFLICT DO NOTHING`
    );
  }
}

/**
 * Helper: returns the currently open renewal period, automatically closing it if end_date has passed.
 */
async function getActiveOpenPeriod() {
  let rows = [];
  try {
    const res = await query(
      `SELECT period_id, academic_year, semester, is_open, end_date, created_at
       FROM tbl_renewal_periods
       WHERE is_open = TRUE
       ORDER BY period_id DESC
       LIMIT 1`
    );
    rows = res.rows;
  } catch (err) {
    await ensureRenewalTables();
    const res = await query(
      `SELECT period_id, academic_year, semester, is_open, end_date, created_at
       FROM tbl_renewal_periods
       WHERE is_open = TRUE
       ORDER BY period_id DESC
       LIMIT 1`
    );
    rows = res.rows;
  }

  if (rows.length === 0) return null;

  const period = rows[0];
  if (period.end_date && new Date(period.end_date) < new Date()) {
    await query(
      `UPDATE tbl_renewal_periods SET is_open = FALSE, closed_at = NOW() WHERE period_id = $1`,
      [period.period_id]
    );
    return null;
  }

  return period;
}

const syncActiveStudentsToPeriod = async (periodId) => {
  if (!periodId) return 0;
  try {
    const { rows: missingStudents } = await query(
      `SELECT s.student_id, s.student_category, s.room_id, 
              rm.max_capacity, rm.room_type
       FROM tbl_students s
       LEFT JOIN tbl_rooms rm ON s.room_id = rm.room_id
       WHERE s.is_active = TRUE
         AND s.student_id NOT IN (
           SELECT student_id FROM tbl_renewals WHERE period_id = $1
         )`,
      [periodId]
    );

    if (missingStudents.length === 0) return 0;

    for (const student of missingStudents) {
      let amountDue = 1200;
      let status = 'Pending';

      const isExempt = student.student_category === 'Scholarship_External' || student.student_category === 'Exempt';
      if (isExempt) {
        amountDue = 0;
        status = 'Exempt';
      } else {
        const roomCap = parseInt(student.max_capacity || 2, 10);
        const isTriple = roomCap === 3 ||
          student.student_category === 'Regular_Triple' ||
          (student.room_type && String(student.room_type).includes('ثلاثية'));
        if (isTriple) {
          amountDue = 1000;
        } else {
          amountDue = 1200;
        }
      }

      await query(
        `INSERT INTO tbl_renewals (student_id, period_id, amount_due, status) 
         VALUES ($1, $2, $3, $4) 
         ON CONFLICT (student_id, period_id) DO NOTHING`,
        [student.student_id, periodId, amountDue, status]
      );
    }
    return missingStudents.length;
  } catch (err) {
    console.error('[syncActiveStudentsToPeriod] Error:', err);
    return 0;
  }
};

/**
 * ── GET /api/renewals/current/stats ─────────────────
 * Real-time KPI Dashboard for the current open period.
 */
const getCurrentPeriodStats = async (req, res, next) => {
  try {
    const currentPeriod = await getActiveOpenPeriod();

    if (!currentPeriod) {
      return res.status(404).json({ success: false, message: 'لا توجد فترة تجديد مفتوحة حالياً.' });
    }

    await syncActiveStudentsToPeriod(currentPeriod.period_id);

    // 2. Aggregate stats
    let sql = `
      SELECT 
        COUNT(*) AS total_students,
        COUNT(*) FILTER (WHERE status = 'Paid') AS paid_count,
        COUNT(*) FILTER (WHERE status = 'Pending') AS pending_count,
        COUNT(*) FILTER (WHERE status = 'Exempt') AS exempt_count,
        COALESCE(SUM(amount_paid), 0) AS collected_amount,
        COALESCE(SUM(amount_due) FILTER (WHERE status != 'Exempt'), 0) AS expected_amount
      FROM tbl_renewals r
      JOIN tbl_students s ON r.student_id = s.student_id
      WHERE r.period_id = $1
    `;

    const params = [currentPeriod.period_id];
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      sql += ` AND s.gender = $2`;
      params.push(req.user.dorm_type);
    }

    const { rows: statsRows } = await query(sql, params);
    const stats = statsRows[0];

    res.json({
      success: true,
      data: {
        period: currentPeriod,
        kpis: {
          total_students: parseInt(stats.total_students || 0, 10),
          paid_count: parseInt(stats.paid_count || 0, 10),
          pending_count: parseInt(stats.pending_count || 0, 10),
          exempt_count: parseInt(stats.exempt_count || 0, 10),
          collected_amount: parseFloat(stats.collected_amount || 0),
          expected_amount: parseFloat(stats.expected_amount || 0)
        }
      }
    });

  } catch (err) {
    next(err);
  }
};

const getRenewals = async (req, res, next) => {
  try {
    const activePeriod = await getActiveOpenPeriod();

    if (!activePeriod) {
      return res.status(404).json({ success: false, message: 'لا توجد فترة تجديد مفتوحة حالياً.' });
    }
    const periodId = activePeriod.period_id;
    await syncActiveStudentsToPeriod(periodId);

    let sql = `
      SELECT r.*, s.full_name, s.national_id, s.level, s.student_category,
             COALESCE(rm.max_capacity, 2) AS room_capacity, rm.room_type
      FROM tbl_renewals r
      JOIN tbl_students s ON r.student_id = s.student_id
      LEFT JOIN tbl_rooms rm ON s.room_id = rm.room_id
      WHERE r.period_id = $1
    `;
    const params = [periodId];
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      sql += ` AND s.gender = $2`;
      params.push(req.user.dorm_type);
    }
    sql += ` ORDER BY s.full_name ASC`;
    const { rows } = await query(sql, params);

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

/**
 * ── PUT /api/renewals/:renewalId/amount ─────────────
 * Update amount due for a student's renewal (Restricted to Dorm_Manager)
 */
const updateRenewalAmount = async (req, res, next) => {
  try {
    const { renewalId } = req.params;
    const { amount_due } = req.body;
    const userId = req.user.userId || req.user.id;

    if (amount_due === undefined || amount_due === null || isNaN(amount_due) || amount_due < 0) {
      return res.status(400).json({ success: false, message: 'المبلغ المحدد غير صحيح.' });
    }

    const newAmount = parseFloat(amount_due);

    const { rows } = await query(
      `UPDATE tbl_renewals 
       SET amount_due = $1, 
           status = CASE WHEN $1 = 0 THEN 'Exempt' ELSE CASE WHEN status = 'Exempt' THEN 'Pending' ELSE status END END
       WHERE renewal_id = $2 
       RETURNING *`,
      [newAmount, renewalId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'سجل التجديد غير موجود.' });
    }

    logAudit({
      userId,
      action: 'RENEWAL_AMOUNT_UPDATED',
      targetTable: 'tbl_renewals',
      targetId: renewalId,
      newValue: rows[0],
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: 'تم تعديل المبلغ المطلوب بنجاح.',
      data: rows[0]
    });
  } catch (err) {
    next(err);
  }
};

/**
 * ── POST /api/renewals/submit-receipt ───────────────
 * Student / Telegram Bot submits renewal request:
 *  - Chooses room type: 'double' (1200 SAR) or 'triple' (1000 SAR)
 *  - Uploads payment receipt (base64 image or PDF)
 *  - Immediately links receipt to student housing documents and tbl_renewals
 */
const submitRenewalReceipt = async (req, res, next) => {
  try {
    const {
      student_id,
      university_id,
      national_id,
      room_type,
      receipt_data,
      file_name
    } = req.body;

    if (!student_id && !university_id && !national_id) {
      return res.status(400).json({
        success: false,
        message: 'يرجى تقديم معرّف الطالب أو الرقم الجامعي أو رقم الهوية.'
      });
    }

    if (!receipt_data) {
      return res.status(400).json({
        success: false,
        message: 'ملف الإيصال مطلوب لإتمام طلب التجديد.'
      });
    }

    await ensureRenewalTables();

    // 1. Find the student
    let findSql = `SELECT * FROM tbl_students WHERE `;
    const findParams = [];
    if (student_id) {
      findSql += `student_id = $1`;
      findParams.push(student_id);
    } else if (university_id) {
      findSql += `university_id = $1 OR national_id = $1`;
      findParams.push(university_id);
    } else {
      findSql += `national_id = $1`;
      findParams.push(national_id);
    }

    const { rows: studentRows } = await query(findSql, findParams);
    if (studentRows.length === 0) {
      return res.status(404).json({ success: false, message: 'لم يتم العثور على سجل الطالب في النظام.' });
    }
    const student = studentRows[0];

    // 2. Strictly require an active open renewal period opened by Dorm Manager
    const activePeriod = await getActiveOpenPeriod();
    if (!activePeriod) {
      return res.status(403).json({
        success: false,
        code: 'RENEWAL_PERIOD_CLOSED',
        message: 'عذراً، فترة تجديد السكن مغلقة حالياً. لا يمكن رفع الإيصال أو التجديد إلا خلال الفترة التي يفتحها مدير السكن.'
      });
    }

    // Prevent overwriting an already confirmed/paid renewal for this period
    const { rows: existingRen } = await query(
      `SELECT renewal_id, status FROM tbl_renewals WHERE student_id = $1 AND period_id = $2 LIMIT 1`,
      [student.student_id, activePeriod.period_id]
    );
    if (existingRen.length > 0 && existingRen[0].status === 'Paid') {
      return res.status(400).json({
        success: false,
        message: 'تم تأكيد وتجديد سكنك مسبقاً لهذا الفصل الدراسي ولا يلزم رفع إيصال جديد.'
      });
    }

    // 3. Process & Save Receipt File to disk
    const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
    const receiptsDir = path.join(uploadsDir, 'receipts');
    if (!fs.existsSync(receiptsDir)) {
      fs.mkdirSync(receiptsDir, { recursive: true });
    }

    let savedReceiptUrl = '';
    let savedReceiptFileName = '';

    if (typeof receipt_data === 'string' && receipt_data.startsWith('data:')) {
      const matches = receipt_data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        const mimeType = matches[1];
        const buffer = Buffer.from(matches[2], 'base64');
        let ext = 'jpg';
        if (mimeType.includes('pdf')) ext = 'pdf';
        else if (mimeType.includes('png')) ext = 'png';
        else if (mimeType.includes('webp')) ext = 'webp';

        savedReceiptFileName = `receipt_${student.student_id}_${Date.now()}.${ext}`;
        const filePath = path.join(receiptsDir, savedReceiptFileName);
        fs.writeFileSync(filePath, buffer);
        savedReceiptUrl = `/uploads/receipts/${savedReceiptFileName}`;
      } else {
        savedReceiptUrl = receipt_data;
      }
    } else if (typeof receipt_data === 'string' && receipt_data.startsWith('/uploads')) {
      savedReceiptUrl = receipt_data;
      savedReceiptFileName = path.basename(receipt_data);
    } else {
      savedReceiptUrl = receipt_data;
      savedReceiptFileName = file_name || `receipt_${student.student_id}.jpg`;
    }

    // 4. Calculate amount based on room_type preference and student category
    const isTriple = String(room_type || '').toLowerCase().includes('triple') || String(room_type || '').includes('ثلاث');
    const normalizedRoomType = isTriple ? 'triple' : 'double';
    const roomTypeDisplay = isTriple ? 'غرفة ثلاثية' : 'غرفة ثنائية';

    let amountDue = isTriple ? 1000 : 1200;
    let initialStatus = 'Pending';

    const isExempt = student.student_category === 'Scholarship_External' || student.student_category === 'Exempt';
    if (isExempt) {
      amountDue = 0;
      initialStatus = 'Exempt';
    }

    // 5. Upsert renewal record (also store base64 backup for ephemeral cloud disk persistence)
    const receiptBase64Backup = (typeof receipt_data === 'string' && receipt_data.startsWith('data:') && receipt_data.length <= 7 * 1024 * 1024)
      ? receipt_data
      : null;

    const { rows: renewalRows } = await query(
      `INSERT INTO tbl_renewals (student_id, period_id, amount_due, status, receipt_url, receipt_path, receipt_base64, archived_to_revenue, room_type_preference, receipt_uploaded_at, submission_channel)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8, NOW(), 'telegram')
       ON CONFLICT (student_id, period_id) DO UPDATE
       SET receipt_url = EXCLUDED.receipt_url,
           receipt_path = EXCLUDED.receipt_path,
           receipt_base64 = EXCLUDED.receipt_base64,
           archived_to_revenue = FALSE,
           room_type_preference = EXCLUDED.room_type_preference,
           amount_due = EXCLUDED.amount_due,
           receipt_uploaded_at = NOW(),
           submission_channel = 'telegram'
       RETURNING *`,
      [student.student_id, activePeriod.period_id, amountDue, initialStatus, savedReceiptUrl, savedReceiptFileName, receiptBase64Backup, normalizedRoomType]
    );

    // 6. Update student record so it shows immediately with student profile documents
    await query(
      `UPDATE tbl_students 
       SET renewal_receipt_path = $1,
           renewal_room_type = $2,
           renewal_receipt_uploaded_at = NOW()
       WHERE student_id = $3`,
      [savedReceiptUrl, normalizedRoomType, student.student_id]
    );

    // 7. Audit log & In-app staff alert
    try {
      await query(
        `INSERT INTO tbl_audit_logs (user_id, action, target_table, target_id, details)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          req.user?.userId || null,
          'RENEWAL_RECEIPT_SUBMITTED',
          'tbl_renewals',
          renewalRows[0].renewal_id.toString(),
          JSON.stringify({
            student_id: student.student_id,
            student_name: student.full_name,
            room_type: roomTypeDisplay,
            amount_due: amountDue,
            receipt_url: savedReceiptUrl,
            source: 'telegram_bot'
          })
        ]
      );

      await query(
        `INSERT INTO tbl_notifications (target_role, title, message, type, data)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          'Dorm_Manager',
          'إيصال تجديد فصل جديد',
          `قام الطالب ${student.full_name} (${roomTypeDisplay}) برفع إيصال سداد التجديد بمبلغ ${amountDue} ر.س.`,
          'renewal',
          JSON.stringify({ student_id: student.student_id, renewal_id: renewalRows[0].renewal_id, receipt_url: savedReceiptUrl })
        ]
      );
    } catch (notifErr) {
      console.warn('[submitRenewalReceipt] Notification/Audit error:', notifErr.message);
    }

    return res.json({
      success: true,
      message: 'تم استلام وتوثيق إيصال التجديد بنجاح',
      data: {
        student_id: student.student_id,
        full_name: student.full_name,
        room_type: roomTypeDisplay,
        amount_due: amountDue,
        receipt_url: savedReceiptUrl,
        renewal_id: renewalRows[0].renewal_id,
        period: activePeriod
      }
    });

  } catch (err) {
    console.error('[submitRenewalReceipt ERROR]:', err);
    next(err);
  }
};

/**
 * ── GET /api/renewals/revenues/periods ──────────────
 * Dorm Manager ONLY: List all renewal periods (current + archived) with revenue totals.
 */
const getRevenuePeriods = async (req, res, next) => {
  try {
    await ensureRenewalTables();
    // Auto-close expired period if needed
    await getActiveOpenPeriod();

    const { rows } = await query(`
      SELECT
        p.period_id,
        p.academic_year,
        p.semester,
        p.is_open,
        p.end_date,
        p.closed_at,
        p.created_at,
        COUNT(rv.revenue_id)::int AS receipts_count,
        COALESCE(SUM(rv.amount_paid), 0)::numeric(12,2) AS total_revenue
      FROM tbl_renewal_periods p
      LEFT JOIN tbl_revenues rv ON rv.period_id = p.period_id
      WHERE COALESCE(p.show_in_revenues, TRUE) = TRUE
      GROUP BY p.period_id
      ORDER BY p.is_open DESC, p.period_id DESC
    `);

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

/**
 * ── GET /api/renewals/revenues?period_id=X ──────────
 * Dorm Manager ONLY: Get all archived revenue records for a specific semester period.
 */
const getRevenuesByPeriod = async (req, res, next) => {
  try {
    await ensureRenewalTables();
    let { period_id } = req.query;

    let periodRow = null;
    if (period_id) {
      const pRes = await query(`SELECT * FROM tbl_renewal_periods WHERE period_id = $1 AND COALESCE(show_in_revenues, TRUE) = TRUE`, [period_id]);
      periodRow = pRes.rows[0] || null;
    } else {
      const pRes = await query(`SELECT * FROM tbl_renewal_periods WHERE COALESCE(show_in_revenues, TRUE) = TRUE ORDER BY is_open DESC, period_id DESC LIMIT 1`);
      periodRow = pRes.rows[0] || null;
    }

    if (!periodRow) {
      return res.json({
        success: true,
        data: { period: null, summary: { total_revenue: 0, receipts_count: 0 }, records: [] }
      });
    }

    const { rows: records } = await query(
      `SELECT
         rv.revenue_id,
         rv.period_id,
         rv.renewal_id,
         rv.student_id,
         rv.student_name,
         rv.university_id,
         rv.national_id,
         rv.room_type,
         rv.sender_account_name,
         rv.amount_paid,
         rv.payment_date,
         rv.reference_number,
         rv.receipt_url,
         (rv.receipt_url IS NOT NULL OR rv.receipt_base64 IS NOT NULL) AS has_receipt,
         rv.ocr_status,
         rv.approved_by,
         u.full_name AS approved_by_name,
         rv.approved_at,
         rv.created_at
       FROM tbl_revenues rv
       LEFT JOIN tbl_users u ON rv.approved_by = u.user_id
       WHERE rv.period_id = $1
       ORDER BY rv.approved_at DESC, rv.revenue_id DESC`,
      [periodRow.period_id]
    );

    const totalRevenue = records.reduce((acc, r) => acc + parseFloat(r.amount_paid || 0), 0);

    res.json({
      success: true,
      data: {
        period: periodRow,
        summary: {
          total_revenue: totalRevenue,
          receipts_count: records.length
        },
        records
      }
    });
  } catch (err) {
    next(err);
  }
};

/**
 * ── GET /api/renewals/revenues/:revenueId/receipt ───
 * Dorm Manager ONLY: Serve the archived receipt file (from disk or DB base64 backup).
 */
const getRevenueReceiptFile = async (req, res, next) => {
  try {
    const { revenueId } = req.params;
    const { rows } = await query(
      `SELECT revenue_id, receipt_url, receipt_base64, student_name FROM tbl_revenues WHERE revenue_id = $1`,
      [revenueId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'سجل الإيراد غير موجود.' });
    }

    const rev = rows[0];

    // 1. Try disk file first
    if (rev.receipt_url && rev.receipt_url.startsWith('/uploads/')) {
      const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
      const rel = rev.receipt_url.replace(/^\/uploads\//, '');
      const fullPath = path.join(uploadsDir, rel);
      if (fs.existsSync(fullPath)) {
        return res.sendFile(fullPath);
      }
    }

    // 2. Fallback to DB base64 backup (survives ephemeral cloud restarts)
    if (rev.receipt_base64 && rev.receipt_base64.startsWith('data:')) {
      const match = rev.receipt_base64.match(/^data:([A-Za-z0-9\-+\/]+);base64,(.+)$/);
      if (match && match.length === 3) {
        const mimeType = match[1];
        const buffer = Buffer.from(match[2], 'base64');
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Disposition', `inline; filename="revenue_receipt_${revenueId}.${mimeType.includes('pdf') ? 'pdf' : 'jpg'}"`);
        return res.send(buffer);
      }
    }

    return res.status(404).json({ success: false, message: 'ملف الإيصال غير متوفر لهذا السجل.' });
  } catch (err) {
    next(err);
  }
};

/**
 * ── PUT /api/renewals/revenues/:revenueId ───────────
 * Dorm Manager ONLY: Allow editing extracted OCR fields (sender name, amount, date, ref).
 */
const updateRevenueRecord = async (req, res, next) => {
  try {
    const { revenueId } = req.params;
    const { sender_account_name, amount_paid, payment_date, reference_number } = req.body;
    const userId = req.user.userId || req.user.id;

    const { rows } = await query(
      `UPDATE tbl_revenues
       SET sender_account_name = COALESCE($1, sender_account_name),
           amount_paid = COALESCE($2, amount_paid),
           payment_date = COALESCE($3, payment_date),
           reference_number = COALESCE($4, reference_number)
       WHERE revenue_id = $5
       RETURNING revenue_id, student_name, sender_account_name, amount_paid, payment_date, reference_number`,
      [
        sender_account_name !== undefined ? String(sender_account_name).trim() : null,
        amount_paid !== undefined && !isNaN(amount_paid) ? parseFloat(amount_paid) : null,
        payment_date ? new Date(payment_date).toISOString() : null,
        reference_number !== undefined ? String(reference_number).trim() : null,
        revenueId
      ]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'سجل الإيراد غير موجود.' });
    }

    logAudit({
      userId,
      action: 'REVENUE_RECORD_UPDATED',
      targetTable: 'tbl_revenues',
      targetId: revenueId.toString(),
      newValue: rows[0],
      ipAddress: req.ip
    });

    res.json({ success: true, message: 'تم تحديث بيانات الإيراد بنجاح.', data: rows[0] });
  } catch (err) {
    next(err);
  }
};

/**
 * ── DELETE /api/renewals/revenues/:revenueId ────────
 * Dorm Manager ONLY: Delete a single archived revenue record and its receipt file.
 */
const deleteRevenueRecord = async (req, res, next) => {
  try {
    const { revenueId } = req.params;
    const userId = req.user.userId || req.user.id;

    const { rows } = await query(
      `DELETE FROM tbl_revenues
       WHERE revenue_id = $1
       RETURNING revenue_id, period_id, student_id, student_name, amount_paid, receipt_url`,
      [revenueId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'سجل الإيراد غير موجود.' });
    }

    const deleted = rows[0];

    // Remove local file from disk if present
    if (deleted.receipt_url && deleted.receipt_url.startsWith('/uploads/')) {
      try {
        const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
        const fullPath = path.join(uploadsDir, deleted.receipt_url.replace(/^\/uploads\//, ''));
        if (fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
        }
      } catch (fsErr) {
        console.warn('[deleteRevenueRecord] Could not delete receipt file from disk:', fsErr.message);
      }
    }

    logAudit({
      userId,
      action: 'REVENUE_RECORD_DELETED',
      targetTable: 'tbl_revenues',
      targetId: revenueId.toString(),
      oldValue: {
        student_name: deleted.student_name,
        amount_paid: deleted.amount_paid,
        period_id: deleted.period_id
      },
      ipAddress: req.ip
    });

    res.json({ success: true, message: 'تم حذف سجل الإيراد بنجاح.', data: deleted });
  } catch (err) {
    next(err);
  }
};

/**
 * ── DELETE /api/renewals/revenues/periods/:periodId ─
 * Dorm Manager ONLY: Delete all revenue records for a semester (and hide the semester if closed).
 */
const deleteRevenuePeriod = async (req, res, next) => {
  try {
    const { periodId } = req.params;
    const userId = req.user.userId || req.user.id;

    const { rows: pRows } = await query(
      `SELECT period_id, academic_year, semester, is_open FROM tbl_renewal_periods WHERE period_id = $1`,
      [periodId]
    );

    if (pRows.length === 0) {
      return res.status(404).json({ success: false, message: 'الفصل الدراسي غير موجود.' });
    }

    const period = pRows[0];

    const { rows: deletedRevs } = await query(
      `DELETE FROM tbl_revenues WHERE period_id = $1 RETURNING revenue_id, receipt_url`,
      [periodId]
    );

    // Clean up local files
    const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
    for (const r of deletedRevs) {
      if (r.receipt_url && r.receipt_url.startsWith('/uploads/')) {
        try {
          const fullPath = path.join(uploadsDir, r.receipt_url.replace(/^\/uploads\//, ''));
          if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
        } catch {
          // ignore fs errors
        }
      }
    }

    // If period is closed, also hide it from Revenues archive
    if (!period.is_open) {
      await query(`UPDATE tbl_renewal_periods SET show_in_revenues = FALSE WHERE period_id = $1`, [periodId]);
    }

    logAudit({
      userId,
      action: 'REVENUE_PERIOD_DELETED',
      targetTable: 'tbl_renewal_periods',
      targetId: periodId.toString(),
      oldValue: {
        semester: period.semester,
        academic_year: period.academic_year,
        deleted_count: deletedRevs.length
      },
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: period.is_open
        ? `تم حذف جميع إيرادات الفصل الحالي (${deletedRevs.length} سجل) بنجاح.`
        : `تم حذف سجل وإيرادات ${period.semester} (${period.academic_year}) من الأرشيف بنجاح.`,
      data: { period_id: period.period_id, deleted_count: deletedRevs.length }
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  openPeriod,
  closePeriod,
  getRenewalPeriodStatus,
  processPayment,
  deleteRenewalReceipt,
  promoteStudent,
  transferStudentRoom,
  getCurrentPeriodStats,
  getRenewals,
  updateRenewalAmount,
  submitRenewalReceipt,
  getRevenuePeriods,
  getRevenuesByPeriod,
  getRevenueReceiptFile,
  updateRevenueRecord,
  deleteRevenueRecord,
  deleteRevenuePeriod
};
