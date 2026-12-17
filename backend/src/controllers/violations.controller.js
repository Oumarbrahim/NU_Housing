const crypto = require('crypto');
const PDFDoc = require('pdfkit');
const fs = require('fs');
const path = require('path');
const { query, withTransaction } = require('../config/database');
const { logAudit } = require('../utils/auditLogger');
const { bidi } = require('../utils/arabicHelper');
const { PDF_CONFIG, setupPdfFonts, drawHeaderAndFooter } = require('../utils/pdfHelper');

/**
 * Generate cryptographically unique date-based transaction number
 * Format: 'VIO-YYYYMMDD-XXXX' or 'INC-YYYYMMDD-XXXX'
 */
const generateViolationTransactionNumber = (recordType = 'violation') => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars.charAt(crypto.randomInt(0, chars.length));
  }
  const prefix = recordType === 'incident' ? 'INC' : 'VIO';
  return `${prefix}-${year}${month}${day}-${rand}`;
};

let violationSchemaEnsured = false;
const ensureViolationColumns = async () => {
  if (violationSchemaEnsured) return;
  try {
    await query(`
      ALTER TABLE tbl_violations ALTER COLUMN student_id DROP NOT NULL;
      ALTER TABLE tbl_violations ADD COLUMN IF NOT EXISTS record_type VARCHAR(30) NOT NULL DEFAULT 'violation';
      ALTER TABLE tbl_violations ADD COLUMN IF NOT EXISTS incident_title VARCHAR(255);
      ALTER TABLE tbl_violations ADD COLUMN IF NOT EXISTS incident_location VARCHAR(255);
    `);
    violationSchemaEnsured = true;
  } catch (err) {
    console.warn('[ensureViolationColumns] non-critical warning:', err.message);
  }
};

/**
 * Map system role to Arabic job title for official Incident Reports
 */
const getArabicRoleTitle = (role) => {
  switch (role) {
    case 'Dorm_Manager': return 'مدير السكن الطلابي';
    case 'General_Supervisor': return 'المشرف العام';
    case 'Team_Leader':
    case 'Supervisor_Team_Leader': return 'قائد فريق إشرافي';
    case 'Team_Member': return 'مشرف ميداني';
    case 'Maintenance_Officer':
    case 'Supervisor_Maintenance': return 'مسؤول الصيانة';
    case 'Cleanliness_Officer':
    case 'Supervisor_Cleanliness': return 'مسؤول النظافة';
    case 'Internal_System_Officer':
    case 'Supervisor_System': return 'مسؤول النظام الداخلي';
    case 'Gate_Guard': return 'حارس أمن البوابة';
    case 'Technical_Support': return 'الدعم الفني';
    case 'Data_Entry': return 'مدخل بيانات';
    default: return 'مشرف السكن الطلابي';
  }
};

/**
 * Compile institutional A4 PDF report matching official templates (Najran University branding)
 */
const compileViolationPDF = (violation, student, reportedByUser) => {
  return new Promise((resolve, reject) => {
    try {
      const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
      fs.mkdirSync(uploadsDir, { recursive: true });

      const isIncident = violation.record_type === 'incident';
      const fileName = `${isIncident ? 'incident' : 'violation'}_${violation.transaction_number}.pdf`;
      const filePath = path.join(uploadsDir, fileName);

      // Create PDFDoc with official config margins
      const doc = new PDFDoc({ 
        size: PDF_CONFIG.size, 
        margins: PDF_CONFIG.margins 
      });
      
      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      // Register modern Arabic fonts
      setupPdfFonts(doc);
      doc.font('Tajawal-Regular');

      // Date context formatting
      const hijriYear = 1447;
      const gregorianYear = new Date(violation.violation_time).getFullYear();
      const dateContext = `${gregorianYear} م / ${hijriYear} هـ`;

      // Helper draw for first page
      drawHeaderAndFooter(doc, violation.transaction_number, dateContext, 'لا يوجد');

      // Listen to additional page additions
      doc.on('pageAdded', () => {
        drawHeaderAndFooter(doc, violation.transaction_number, dateContext, 'لا يوجد');
      });

      if (isIncident) {
        // ══════════════════════════════════════════════════════════════════
        // OFFICIAL NAJRAN UNIVERSITY INCIDENT REPORT TEMPLATE (محضر واقعة)
        // Matches the printed paper form:
        //   - Outer frame around the body
        //   - Centered dark grey/black box with white text "محضر واقعة"
        //   - 4-column, 2-row table:
        //       Row 1: اليوم / التاريخ | [Value] | اسم المقر ورقمه | [Value]
        //       Row 2: اسم المحرر     | [Value] | الصفة الوظيفية  | [Value]
        //   - Centered bold underlined heading "تفاصيل الواقعة"
        //   - Incident body text
        // ══════════════════════════════════════════════════════════════════
        const frameX = 40;
        const frameY = 122;
        const frameW = 515;
        const frameH = 615;

        // Outer border frame
        doc.save();
        doc.lineWidth(0.9).strokeColor('#222222');
        doc.rect(frameX, frameY, frameW, frameH).stroke();

        // Title Box: "محضر واقعة"
        const titleBoxW = 175;
        const titleBoxH = 34;
        const titleBoxX = frameX + (frameW - titleBoxW) / 2;
        const titleBoxY = frameY + 14;

        doc.rect(titleBoxX, titleBoxY, titleBoxW, titleBoxH).fillAndStroke('#3f3f46', '#18181b');
        doc.font('Tajawal-Bold').fontSize(15).fillColor('#ffffff').text(
          'محضر واقعة',
          titleBoxX,
          titleBoxY + 7,
          { width: titleBoxW, align: 'center', features: ['rtla'] }
        );

        // 2-Row x 4-Column Metadata Table (RTL order from right to left):
        // Col 4 (Rightmost label): width 95  (x: 450 -> 545)
        // Col 3 (Right value):     width 162 (x: 288 -> 450)
        // Col 2 (Middle label):    width 105 (x: 183 -> 288)
        // Col 1 (Leftmost value):  width 133 (x: 50  -> 183)
        const tableX = 50;
        const tableY = titleBoxY + titleBoxH + 16;
        const tableW = 495;
        const rowH = 30;
        const col1W = 133; // Leftmost value (اسم المقر ورقمه / الصفة الوظيفية)
        const col2W = 105; // Middle label
        const col3W = 162; // Right value (اليوم/التاريخ / اسم المحرر)
        const col4W = 95;  // Rightmost label

        const xCol1 = tableX;
        const xCol2 = xCol1 + col1W;
        const xCol3 = xCol2 + col2W;
        const xCol4 = xCol3 + col3W;

        // Draw light background for label cells
        doc.rect(xCol4, tableY, col4W, rowH * 2).fill('#f4f4f5');
        doc.rect(xCol2, tableY, col2W, rowH * 2).fill('#f4f4f5');

        // Draw outer table border and grid lines
        doc.lineWidth(0.8).strokeColor('#222222');
        doc.rect(tableX, tableY, tableW, rowH * 2).stroke();
        // Horizontal middle line
        doc.moveTo(tableX, tableY + rowH).lineTo(tableX + tableW, tableY + rowH).stroke();
        // Vertical column dividers
        doc.moveTo(xCol2, tableY).lineTo(xCol2, tableY + rowH * 2).stroke();
        doc.moveTo(xCol3, tableY).lineTo(xCol3, tableY + rowH * 2).stroke();
        doc.moveTo(xCol4, tableY).lineTo(xCol4, tableY + rowH * 2).stroke();

        // Format values
        const incidentDate = new Date(violation.violation_time || Date.now());
        let dayAndDateStr = incidentDate.toLocaleDateString('ar-SA', {
          weekday: 'long',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        });
        const locationVal = violation.incident_location
          || (violation.building_number ? `مبنى ${violation.building_number}${violation.room_number ? ` - غرفة ${violation.room_number}` : ''}` : 'السكن الطلابي');
        const editorName = reportedByUser.full_name || 'مشرف السكن';
        const jobTitle = violation.incident_title || getArabicRoleTitle(reportedByUser.role);

        // Row 1 Labels & Values
        doc.font('Tajawal-Bold').fontSize(10.5).fillColor('#000000');
        doc.text('اليوم / التاريخ', xCol4 + 4, tableY + 8, { width: col4W - 8, align: 'center', features: ['rtla'] });
        doc.text('اسم المقر ورقمه', xCol2 + 4, tableY + 8, { width: col2W - 8, align: 'center', features: ['rtla'] });

        doc.font('Tajawal-Regular').fontSize(10).fillColor('#111111');
        doc.text(dayAndDateStr, xCol3 + 6, tableY + 8, { width: col3W - 12, align: 'center', features: ['rtla'] });
        doc.text(locationVal, xCol1 + 6, tableY + 8, { width: col1W - 12, align: 'center', features: ['rtla'] });

        // Row 2 Labels & Values
        const row2Y = tableY + rowH;
        doc.font('Tajawal-Bold').fontSize(10.5).fillColor('#000000');
        doc.text('اسم المحرر', xCol4 + 4, row2Y + 8, { width: col4W - 8, align: 'center', features: ['rtla'] });
        doc.text('الصفة الوظيفية', xCol2 + 4, row2Y + 8, { width: col2W - 8, align: 'center', features: ['rtla'] });

        doc.font('Tajawal-Regular').fontSize(10).fillColor('#111111');
        doc.text(editorName, xCol3 + 6, row2Y + 8, { width: col3W - 12, align: 'center', features: ['rtla'] });
        doc.text(jobTitle, xCol1 + 6, row2Y + 8, { width: col1W - 12, align: 'center', features: ['rtla'] });

        // Centered Bold Underlined Heading: "تفاصيل الواقعة"
        const headingY = tableY + rowH * 2 + 28;
        doc.font('Tajawal-Bold').fontSize(17).fillColor('#000000').text(
          'تفاصيل الواقعة',
          frameX,
          headingY,
          { width: frameW, align: 'center', features: ['rtla'] }
        );
        // Thick underline beneath "تفاصيل الواقعة"
        const underlineW = 120;
        const underlineX = frameX + (frameW - underlineW) / 2;
        doc.lineWidth(2).strokeColor('#000000')
          .moveTo(underlineX, headingY + 24)
          .lineTo(underlineX + underlineW, headingY + 24)
          .stroke();

        let bodyStartY = headingY + 42;

        // If a student is linked to this incident, show their name and university ID at the top of the details
        if (student && student.full_name) {
          doc.font('Tajawal-Bold').fontSize(10.5).fillColor('#111111').text(
            `الطالب المعني: ${student.full_name}   |   الرقم الجامعي: ${student.university_id || '—'}`,
            58,
            bodyStartY,
            { width: 479, align: 'right', features: ['rtla'] }
          );
          bodyStartY += 22;
        }

        // Incident Details Body Text
        doc.font('Tajawal-Regular').fontSize(11.5).fillColor('#111111').text(
          violation.violation_details,
          58,
          bodyStartY,
          {
            align: 'right',
            features: ['rtla'],
            width: 479,
            lineGap: 6
          }
        );

        doc.restore();
      } else {
        // --- STANDARD DISCIPLINARY VIOLATION PDF CONTENT AREA ---
        doc.font('Amiri-Bold').fontSize(16).fillColor('#7B1113').text('محضر إثبات مخالفة سلوكية وانضباطية', { align: 'center', features: ['rtla'] });
        doc.font('Amiri-Regular').fontSize(11).fillColor('#666666').text('Official Disciplinary Violation Incident Report', { align: 'center' });
        doc.moveDown(1);

        // Separator
        doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke('#dddddd');
        doc.moveDown(0.8);

        // Info Grid
        let currentY = doc.y;
        doc.fontSize(10).fillColor('#000000');

        // Row 1: Transaction ID & Date
        doc.text(violation.transaction_number, 40, currentY, { align: 'left', width: 240 });
        doc.text('رقم المعاملة:', 40, currentY, { align: 'right', features: ['rtla'], width: 240 });

        const dateStr = new Date(violation.violation_time).toLocaleString('ar-SA').replace(/م$/, 'م').replace(/ص$/, 'ص');
        doc.text(dateStr, 300, currentY, { align: 'left', width: 255 });
        doc.text('تاريخ ووقت المخالفة:', 300, currentY, { align: 'right', features: ['rtla'], width: 255 });
        currentY += 25;

        // Row 2: Student Name & University ID
        if (student && student.full_name) {
          doc.text(student.full_name, 40, currentY, { align: 'left', features: ['rtla'], width: 240 });
          doc.text('اسم الطالب الكامل:', 40, currentY, { align: 'right', features: ['rtla'], width: 240 });

          doc.text(student.university_id || '—', 300, currentY, { align: 'left', features: ['rtla'], width: 255 });
          doc.text('الرقم الجامعي:', 300, currentY, { align: 'right', features: ['rtla'], width: 255 });
          currentY += 25;
        }

        // Row 3: Housing Building & Room
        const buildingLabel = `مبنى رقم ${violation.building_number || '—'}`;
        doc.text(buildingLabel, 40, currentY, { align: 'left', features: ['rtla'], width: 240 });
        doc.text('المبنى / الموقع:', 40, currentY, { align: 'right', features: ['rtla'], width: 240 });

        const roomLabel = `شقة ${violation.apartment_number || '—'} / غرفة ${violation.room_number || '—'}`;
        doc.text(roomLabel, 300, currentY, { align: 'left', features: ['rtla'], width: 255 });
        doc.text('موقع الغرفة:', 300, currentY, { align: 'right', features: ['rtla'], width: 255 });
        currentY += 25;

        // Row 4: Reporter & Status
        const reporterRoleLabel = reportedByUser.role === 'Dorm_Manager' ? 'مدير السكن' : 'مشرف';
        const reporterText = `${reportedByUser.full_name} - ${reporterRoleLabel}`;
        doc.text(reporterText, 40, currentY, { align: 'left', features: ['rtla'], width: 240 });
        doc.text('المشرف المبلّغ:', 40, currentY, { align: 'right', features: ['rtla'], width: 240 });

        const statusText = violation.status === 'Submitted' ? 'قيد المراجعة' : (violation.status === 'Reviewed' ? 'تمت المراجعة والاعتماد' : 'مغلقة ومسواة');
        doc.text(statusText, 300, currentY, { align: 'left', features: ['rtla'], width: 255 });
        doc.text('حالة المخالفة:', 300, currentY, { align: 'right', features: ['rtla'], width: 255 });
        currentY += 30;

        doc.moveTo(40, currentY).lineTo(555, currentY).stroke('#dddddd');
        currentY += 15;

        // Incident Details
        doc.font('Amiri-Bold').fontSize(11).fillColor('#7B1113').text(
          'تفاصيل المحضر والمخالفة المسلكية:',
          40,
          currentY,
          { align: 'right', features: ['rtla'], width: 515 }
        );
        currentY += 20;

        doc.font('Amiri-Regular').fontSize(10).fillColor('#222222').text(violation.violation_details, 40, currentY, { 
          align: 'right', 
          features: ['rtla'],
          width: 515, 
          lineGap: 4 
        });
      }

      doc.end();
      stream.on('finish', () => resolve(fileName));
      stream.on('error', (err) => reject(err));
    } catch (err) {
      reject(err);
    }
  });
};

/**
 * ── POST /api/violations ─────────────────────────
 * Create a new disciplinary violation, autofill vectors, compile A4 PDF
 */
const createViolation = async (req, res, next) => {
  try {
    await ensureViolationColumns();
    const {
      studentId,
      violationDetails,
      violationTime,
      recordType,
      incidentTitle,
      incidentLocation
    } = req.body;
    const reportedByUserId = req.user.userId || req.user.id;
    const normalizedType = recordType === 'incident' ? 'incident' : 'violation';

    if (!violationDetails || (normalizedType === 'violation' && !studentId)) {
      return res.status(400).json({
        success: false,
        message: normalizedType === 'incident'
          ? 'يجب توفير تفاصيل محضر الواقعة'
          : 'يجب توفير حقل الطالب وتفاصيل المخالفة المسلكية'
      });
    }

    const result = await withTransaction(async (client) => {
      // 1. Fetch student & room information if studentId is provided
      let student = null;
      if (studentId) {
        const studentSql = `
          SELECT s.student_id, s.full_name, s.university_id, s.apartment_number,
                 r.room_number, s.building_id
          FROM tbl_students s
          LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
          WHERE s.student_id = $1
        `;
        const { rows: studentRows } = await client.query(studentSql, [studentId]);
        if (studentRows.length === 0) {
          throw { status: 404, message: 'لم يتم العثور على سجل الطالب' };
        }
        student = studentRows[0];
      }

      // 2. Fetch reported_by user metadata
      const userSql = `SELECT full_name, role FROM tbl_users WHERE user_id = $1`;
      const { rows: userRows } = await client.query(userSql, [reportedByUserId]);
      const reportedByUser = userRows[0] || { full_name: 'مشرف السكن', role: 'Supervisor' };

      // 3. Generate strict unique transaction number with collision retry loop
      let transactionNumber;
      let isUnique = false;
      let retries = 5;
      while (!isUnique && retries > 0) {
        transactionNumber = generateViolationTransactionNumber(normalizedType);
        const checkRes = await client.query(
          'SELECT violation_id FROM tbl_violations WHERE transaction_number = $1',
          [transactionNumber]
        );
        if (checkRes.rowCount === 0) {
          isUnique = true;
        }
        retries--;
      }

      if (!isUnique) {
        throw { status: 500, message: 'فشل في إنشاء رقم معاملة فريد' };
      }

      // 4. Insert violation / incident report
      const insertSql = `
        INSERT INTO tbl_violations 
          (transaction_number, student_id, building_number, room_number, apartment_number, violation_details, violation_time, reported_by, status, record_type, incident_title, incident_location)
        VALUES 
          ($1, $2, $3, $4, $5, $6, $7, $8, 'Submitted', $9, $10, $11)
        RETURNING *
      `;
      const { rows: violationRows } = await client.query(insertSql, [
        transactionNumber,
        student ? student.student_id : null,
        student ? student.building_id : null,
        student ? (parseInt(student.room_number, 10) || 0) : 0,
        student ? student.apartment_number : null,
        violationDetails.trim(),
        violationTime || new Date(),
        reportedByUserId,
        normalizedType,
        incidentTitle ? String(incidentTitle).trim() : null,
        incidentLocation ? String(incidentLocation).trim() : null
      ]);

      const violation = violationRows[0];

      // 5. Compile PDF in the background
      const pdfFileName = await compileViolationPDF(violation, student, reportedByUser);
      const pdfPathUrl = `/uploads/${pdfFileName}`;

      // 6. Update pdf_report_path in DB
      const updatePdfSql = `UPDATE tbl_violations SET pdf_report_path = $1 WHERE violation_id = $2 RETURNING *`;
      const { rows: updatedRows } = await client.query(updatePdfSql, [pdfPathUrl, violation.violation_id]);

      // 7. Audit log (non-blocking)
      logAudit({
        userId: reportedByUserId,
        action: normalizedType === 'incident' ? 'INCIDENT_REPORT_SUBMITTED' : 'VIOLATION_SUBMITTED',
        targetTable: 'tbl_violations',
        targetId: violation.violation_id,
        newValue: updatedRows[0],
        ipAddress: req.ip
      });

      return updatedRows[0];
    });

    res.status(201).json({
      success: true,
      message: normalizedType === 'incident'
        ? `تم تسجيل محضر الواقعة بنجاح وتوليد المعاملة: ${result.transaction_number}`
        : `تم تسجيل المخالفة بنجاح وتوليد المعاملة: ${result.transaction_number}`,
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
 * ── PUT /api/violations/:violationId/review ──────
 * Safe state mutation from 'Submitted' -> 'Reviewed' or 'Closed' (Restricted to Dorm_Manager)
 */
const reviewViolation = async (req, res, next) => {
  try {
    const { violationId } = req.params;
    const { status } = req.body;
    const userId = req.user.userId || req.user.id;

    if (!['Reviewed', 'Closed'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'الحالة المطلوبة للمراجعة غير صالحة. يجب أن تكون Reviewed أو Closed'
      });
    }

    const result = await withTransaction(async (client) => {
      // 1. Fetch old violation details with lock
      const checkSql = `SELECT * FROM tbl_violations WHERE violation_id = $1 FOR UPDATE`;
      const { rows } = await client.query(checkSql, [violationId]);
      if (rows.length === 0) {
        throw { status: 404, message: 'مستند المخالفة غير موجود' };
      }
      const oldViolation = rows[0];

      // 2. Update status
      const updateSql = `
        UPDATE tbl_violations 
        SET status = $1, created_at = NOW() 
        WHERE violation_id = $2 
        RETURNING *
      `;
      const { rows: updatedRows } = await client.query(updateSql, [status, violationId]);
      const newViolation = updatedRows[0];

      // 3. Log audit
      logAudit({
        userId,
        action: `VIOLATION_STATUS_${status.toUpperCase()}`,
        targetTable: 'tbl_violations',
        targetId: violationId,
        oldValue: oldViolation,
        newValue: newViolation,
        ipAddress: req.ip
      });

      return newViolation;
    });

    res.json({
      success: true,
      message: `تم تحديث حالة المعاملة بنجاح إلى: ${status}`,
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
 * ── GET /api/violations ──────────────────────────
 * Retrieve all violation incidents with student roster name and university ID
 */
const getAllViolations = async (req, res, next) => {
  try {
    await ensureViolationColumns();
    let sql = `
      SELECT v.*,
             COALESCE(s.full_name, v.incident_title, 'محضر واقعة عامة') AS student_name,
             s.university_id,
             COALESCE(u.full_name, 'مشرف سابق') AS reporter_name
      FROM tbl_violations v
      LEFT JOIN tbl_students s ON v.student_id = s.student_id
      LEFT JOIN tbl_users u ON v.reported_by = u.user_id
    `;
    const params = [];
    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }
    if (filterGender === 'male' || filterGender === 'female') {
      sql += ` WHERE (s.gender = $1 OR v.student_id IS NULL)`;
      params.push(filterGender);
    }
    sql += ` ORDER BY v.created_at DESC`;
    const { rows } = await query(sql, params);

    res.json({
      success: true,
      data: rows
    });
  } catch (err) {
    next(err);
  }
};

/**
 * ── PUT /api/violations/:violationId ──────────────
 * Update violation details, re-compile PDF report (Accessible by managers and supervisors)
 */
const updateViolation = async (req, res, next) => {
  try {
    await ensureViolationColumns();
    const { violationId } = req.params;
    const { violationDetails, violationTime, status, incidentTitle, incidentLocation } = req.body;
    const userId = req.user.userId || req.user.id;

    const result = await withTransaction(async (client) => {
      // 1. Fetch old violation details with lock
      const checkSql = `SELECT * FROM tbl_violations WHERE violation_id = $1 FOR UPDATE`;
      const { rows } = await client.query(checkSql, [violationId]);
      if (rows.length === 0) {
        throw { status: 404, message: 'المخالفة غير موجودة' };
      }
      const oldViolation = rows[0];

      // 2. Fetch student & room information to re-compile location vector (if linked to a student)
      let student = null;
      if (oldViolation.student_id) {
        const studentSql = `
          SELECT s.student_id, s.full_name, s.university_id, s.apartment_number,
                 r.room_number, s.building_id
          FROM tbl_students s
          LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
          WHERE s.student_id = $1
        `;
        const { rows: studentRows } = await client.query(studentSql, [oldViolation.student_id]);
        student = studentRows[0] || null;
      }

      // 3. Fetch reported_by user metadata
      const userSql = `SELECT full_name, role FROM tbl_users WHERE user_id = $1`;
      const { rows: userRows } = await client.query(userSql, [oldViolation.reported_by]);
      const reportedByUser = userRows[0] || { full_name: 'مشرف السكن', role: 'Supervisor' };

      // 4. Update
      const updateSql = `
        UPDATE tbl_violations 
        SET violation_details = COALESCE($1, violation_details),
            violation_time    = COALESCE($2, violation_time),
            status            = COALESCE($3, status),
            incident_title    = COALESCE($4, incident_title),
            incident_location = COALESCE($5, incident_location),
            created_at        = NOW() 
        WHERE violation_id = $6 
        RETURNING *
      `;
      const { rows: updatedRows } = await client.query(updateSql, [
        violationDetails ? violationDetails.trim() : null,
        violationTime || null,
        status || null,
        incidentTitle !== undefined ? (incidentTitle ? String(incidentTitle).trim() : null) : null,
        incidentLocation !== undefined ? (incidentLocation ? String(incidentLocation).trim() : null) : null,
        violationId
      ]);
      const updatedViolation = updatedRows[0];

      // 5. Re-compile PDF report
      const pdfFileName = await compileViolationPDF(updatedViolation, student, reportedByUser);
      const pdfPathUrl = `/uploads/${pdfFileName}`;

      await client.query(`UPDATE tbl_violations SET pdf_report_path = $1 WHERE violation_id = $2`, [pdfPathUrl, violationId]);
      updatedViolation.pdf_report_path = pdfPathUrl;

      // 6. Log audit
      logAudit({
        userId,
        action: 'VIOLATION_UPDATED',
        targetTable: 'tbl_violations',
        targetId: violationId,
        oldValue: oldViolation,
        newValue: updatedViolation,
        ipAddress: req.ip
      });

      return updatedViolation;
    });

    res.json({
      success: true,
      message: 'تم تعديل تفاصيل المخالفة وتحديث ملف PDF بنجاح',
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
 * ── DELETE /api/violations/:violationId ───────────
 * Delete violation record and clean up associated PDF report files (Restricted to Dorm_Manager)
 */
const deleteViolation = async (req, res, next) => {
  try {
    const { violationId } = req.params;
    const userId = req.user.userId || req.user.id;

    const result = await withTransaction(async (client) => {
      // 1. Fetch old violation details with lock
      const checkSql = `SELECT * FROM tbl_violations WHERE violation_id = $1 FOR UPDATE`;
      const { rows } = await client.query(checkSql, [violationId]);
      if (rows.length === 0) {
        throw { status: 404, message: 'المخالفة غير موجودة' };
      }
      const oldViolation = rows[0];

      // 2. Delete database record
      await client.query(`DELETE FROM tbl_violations WHERE violation_id = $1`, [violationId]);

      // 3. Delete physical PDF report
      if (oldViolation.pdf_report_path) {
        const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
        const fileName = path.basename(oldViolation.pdf_report_path);
        const filePath = path.join(uploadsDir, fileName);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }

      // 4. Log audit
      logAudit({
        userId,
        action: 'VIOLATION_DELETED',
        targetTable: 'tbl_violations',
        targetId: violationId,
        oldValue: oldViolation,
        ipAddress: req.ip
      });

      return oldViolation;
    });

    res.json({
      success: true,
      message: 'تم حذف المخالفة السلوكية وإلغاء المعاملة المرتبطة بها بنجاح',
      data: result
    });

  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

module.exports = {
  createViolation,
  reviewViolation,
  getAllViolations,
  updateViolation,
  deleteViolation,
  compileViolationPDF
};
