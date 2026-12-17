const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');
const { query } = require('../config/database');
const { bidi } = require('../utils/arabicHelper');
const { PDF_CONFIG, setupPdfFonts, drawHeaderAndFooter } = require('../utils/pdfHelper');

// pdfkit has no bidi support: it lays words out left-to-right and reverses multi-digit numbers
// inside RTL runs. This helper orders words itself (right-to-left when the text contains Arabic),
// shapes each Arabic word as its own RTL run and keeps numbers / Latin words as plain LTR.
const createRtlCell = (doc) => {
  const isLtrWord = (w) => !/[\u0600-\u06FF()]/.test(w);
  return (text, x, y, width, align = 'right') => {
    const words = String(text).split(/\s+/).filter(Boolean);
    const visual = words.some(w => !isLtrWord(w)) ? words.slice().reverse() : words;
    const optsFor = (w) => (isLtrWord(w) ? {} : { features: ['rtla'] });
    const spaceW = doc.widthOfString(' ');
    const widths = visual.map(w => doc.widthOfString(w, optsFor(w)));
    const total = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(visual.length - 1, 0);
    let cx = align === 'right' ? x + width - total : align === 'center' ? x + (width - total) / 2 : x;
    if (cx < x) cx = x;
    visual.forEach((w, i) => {
      doc.text(w, cx, y, { lineBreak: false, ...optsFor(w) });
      cx += widths[i] + spaceW;
    });
  };
};

// Helper to determine fee based on category
const calculateFee = (category) => {
  if (category === 'Regular_Double') return 1200;
  if (category === 'Regular_Triple') return 1000;
  if (category === 'Saudi') return 1000;
  if (category === 'Scholarship_Internal') return 1000;
  return 0; // Scholarship_External or others
};

// ── GET /api/reports/financial ─────────────────────────
const getFinancialReport = async (req, res, next) => {
  try {
    const { term, format } = req.query;

    // 1. Fetch raw student data for aggregation
    const sql = `
      SELECT 
          academic_term,
          student_category,
          payment_status,
          COUNT(*) as student_count
      FROM tbl_students
      WHERE ($1::VARCHAR IS NULL OR academic_term = $1)
      GROUP BY academic_term, student_category, payment_status
      ORDER BY academic_term DESC, student_category, payment_status
    `;
    const { rows } = await query(sql, [term || null]);

    // 2. Aggregate and calculate stats
    let totalCollected = 0;
    let totalOutstanding = 0;
    let totalPotential = 0;

    const detailedRows = rows.map(r => {
      const perStudentFee = calculateFee(r.student_category);
      const rowTotal = perStudentFee * parseInt(r.student_count, 10);

      totalPotential += rowTotal;
      if (r.payment_status === 'Paid') {
        totalCollected += rowTotal;
      } else if (r.payment_status === 'Unpaid') {
        totalOutstanding += rowTotal;
      }

      return {
        term: r.academic_term,
        category: r.student_category || 'Unspecified',
        status: r.payment_status || 'Unpaid',
        count: parseInt(r.student_count, 10),
        fee: perStudentFee,
        total: rowTotal
      };
    });

    const reportData = {
      summary: {
        totalPotential,
        totalCollected,
        totalOutstanding,
        termFiltered: term || 'All Terms'
      },
      details: detailedRows
    };

    // 3. EXCEL EXPORT FORMAT
    if (format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Financial Report');

      // Styles
      sheet.views = [{ rightToLeft: true }]; // Arabic alignment

      // Title Block
      sheet.mergeCells('A1:F1');
      const titleCell = sheet.getCell('A1');
      titleCell.value = 'التقرير المالي لإيرادات السكن الطلابي';
      titleCell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FFFFFF' } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1F4E79' } };
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(1).height = 40;

      // Summary Block
      sheet.getCell('A3').value = 'إجمالي الإيرادات المتوقعة:';
      sheet.getCell('B3').value = totalPotential;
      sheet.getCell('C3').value = 'إجمالي المبالغ المحصلة:';
      sheet.getCell('D3').value = totalCollected;
      sheet.getCell('E3').value = 'المبالغ المتأخرة / المعلقة:';
      sheet.getCell('F3').value = totalOutstanding;

      ['A3', 'C3', 'E3'].forEach(cellRef => {
        sheet.getCell(cellRef).font = { bold: true };
      });
      ['B3', 'D3', 'F3'].forEach(cellRef => {
        sheet.getCell(cellRef).numFmt = '#,##0 "SAR"';
      });

      sheet.addRow([]); // Blank spacer row

      // Headers
      const headerRow = sheet.addRow(['الفصل الدراسي', 'فئة السكن والسرير', 'حالة الدفع', 'عدد الطلاب', 'رسوم الفرد', 'المجموع الفرعي']);
      headerRow.font = { bold: true, color: { argb: 'FFFFFF' } };
      headerRow.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '2F5597' } };
        cell.border = { top: { style: 'thin' }, bottom: { style: 'medium' } };
        cell.alignment = { horizontal: 'center' };
      });

      // Data Rows
      detailedRows.forEach(row => {
        const added = sheet.addRow([row.term, row.category, row.status, row.count, row.fee, row.total]);
        added.getCell(5).numFmt = '#,##0 "SAR"';
        added.getCell(6).numFmt = '#,##0 "SAR"';
        added.eachCell(c => {
          c.border = { bottom: { style: 'thin', color: { argb: 'D9D9D9' } } };
          c.alignment = { horizontal: 'center' };
        });
      });

      // Adjust columns
      sheet.columns.forEach(col => {
        col.width = 22;
      });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename=financial_report_${term || 'all'}.xlsx`);
      await workbook.xlsx.write(res);
      return res.end();
    }

    // 4. PDF EXPORT FORMAT
    if (format === 'pdf') {
      const doc = new PDFDocument({
        size: PDF_CONFIG.size,
        margins: PDF_CONFIG.margins
      });
      setupPdfFonts(doc);
      doc.font('Tajawal-Regular');

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=financial_report_${term || 'all'}.pdf`);
      doc.pipe(res);

      // Date and ID contexts
      const dateContext = `${new Date().getFullYear()} م / ١٤٤٧ هـ`;
      const reportId = `FIN-${term || 'ALL'}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

      drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      doc.on('pageAdded', () => {
        drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      });

      // Title & Header inside safe zone
      doc.font('Amiri-Bold').fillColor('#7B1113').fontSize(14).text(bidi('التقرير المالي للسكن الطلابي'), { align: 'center' });
      doc.font('Amiri-Regular').fontSize(11).fillColor('#666666').text('Student Housing Financial Report', { align: 'center' });
      doc.moveDown(1);

      // Summary Stats Box
      let currentY = doc.y;
      doc.font('Amiri-Regular').fillColor('#000000').fontSize(11);
      doc.rect(40, currentY, 515, 65).fill('#F2F2F2').stroke('#B59410');
      doc.font('Amiri-Bold').fillColor('#7B1113').text(bidi('ملخص الأرقام المالية (Financial Summary)'), 55, currentY + 10);
      doc.font('Amiri-Regular').fillColor('#000000').fontSize(9)
        .text(`Total Potential Revenue: SAR ${totalPotential}`, 55, currentY + 30)
        .text(`Total Collected Fees: SAR ${totalCollected}`, 55, currentY + 45)
        .text(`Total Outstanding Arrears: SAR ${totalOutstanding}`, 300, currentY + 30)
        .text(`Active Filter Term: ${term || 'All Terms'}`, 300, currentY + 45);

      currentY += 85;

      // Table Header
      doc.rect(40, currentY, 515, 20).fill('#7B1113');
      doc.fillColor('#ffffff').fontSize(9)
        .text(bidi('الفصل الدراسي'), 45, currentY + 5, { width: 90, align: 'right' })
        .text(bidi('فئة السكن'), 145, currentY + 5, { width: 130, align: 'right' })
        .text(bidi('حالة الدفع'), 285, currentY + 5, { width: 90, align: 'right' })
        .text(bidi('الطلاب'), 385, currentY + 5, { width: 50, align: 'center' })
        .text(bidi('المجموع (SAR)'), 445, currentY + 5, { width: 105, align: 'left' });

      // Rows
      doc.fillColor('#000000');
      detailedRows.forEach(row => {
        currentY += 20;

        // Page break check (safe zone is up to y = 780)
        if (currentY > 740) {
          doc.addPage();
          currentY = 150; // starts below header
          doc.rect(40, currentY, 515, 20).fill('#7B1113');
          doc.fillColor('#ffffff').fontSize(9)
            .text(bidi('الفصل الدراسي'), 45, currentY + 5, { width: 90, align: 'right' })
            .text(bidi('فئة السكن'), 145, currentY + 5, { width: 130, align: 'right' })
            .text(bidi('حالة الدفع'), 285, currentY + 5, { width: 90, align: 'right' })
            .text(bidi('الطلاب'), 385, currentY + 5, { width: 50, align: 'center' })
            .text(bidi('المجموع (SAR)'), 445, currentY + 5, { width: 105, align: 'left' });
          currentY += 20;
        }

        // Strip line
        if ((currentY / 20) % 2 === 0) {
          doc.rect(40, currentY, 515, 20).fill('#F9F9F9');
          doc.fillColor('#000000');
        }

        const categoryLabel =
          row.category === 'Regular_Double' ? 'ثنائي منتظم' :
            row.category === 'Regular_Triple' ? 'ثلاثي منتظم' :
              row.category === 'Saudi' ? 'سعودي' :
                row.category === 'Scholarship_Internal' ? 'منحة داخلية' :
                  row.category === 'Scholarship_External' ? 'منحة خارجية' : row.category;

        doc.text(bidi(row.term), 45, currentY + 5, { width: 90, align: 'right' })
          .text(bidi(categoryLabel), 145, currentY + 5, { width: 130, align: 'right' })
          .text(bidi(row.status === 'Paid' ? 'مدفوع' : 'غير مدفوع'), 285, currentY + 5, { width: 90, align: 'right' })
          .text(String(row.count), 385, currentY + 5, { width: 50, align: 'center' })
          .text(`SAR ${row.total}`, 445, currentY + 5, { width: 105, align: 'left' });
      });

      doc.end();
      return;
    }

    // Default JSON
    return res.json({ success: true, data: reportData });

  } catch (err) {
    next(err);
  }
};

// ── GET /api/reports/students ──────────────────────────
const getStudentsReport = async (req, res, next) => {
  try {
    const { format } = req.query;

    // 1. Fetch Student Roster and Room Assignments
    const studentSql = `
      SELECT 
          s.student_id,
          s.national_id,
          s.full_name,
          s.phone,
          s.major,
          s.level,
          s.is_active,
          s.university_id,
          s.nationality,
          s.check_in_date,
          s.apartment_number,
          s.room_number,
          b.name AS building_name
      FROM tbl_students s
      LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
      ORDER BY s.full_name
    `;
    const { rows: students } = await query(studentSql);

    const reportData = {
      roster: students
    };

    // Group students by building (one section / sheet per building), natural-sorted
    const NO_BUILDING = 'بدون مبنى';
    const naturalCmp = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'ar', { numeric: true });
    const buildingMap = new Map();
    students.forEach(s => {
      const key = s.building_name || NO_BUILDING;
      if (!buildingMap.has(key)) buildingMap.set(key, []);
      buildingMap.get(key).push(s);
    });
    const buildingGroups = [...buildingMap.entries()]
      .sort((a, b) => {
        if (a[0] === NO_BUILDING) return 1;
        if (b[0] === NO_BUILDING) return -1;
        return naturalCmp(a[0], b[0]);
      })
      .map(([name, list]) => ({
        name,
        students: list.sort((x, y) =>
          naturalCmp(x.apartment_number, y.apartment_number) ||
          naturalCmp(x.room_number, y.room_number) ||
          naturalCmp(x.full_name, y.full_name))
      }));

    // 2. EXCEL EXPORT FORMAT
    if (format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      const usedNames = new Set();

      buildingGroups.forEach((group, gi) => {
        // Excel sheet names: max 31 chars, no []:*?/\ and must be unique
        let sheetName = group.name.replace(/[\[\]:*?/\\]/g, ' ').trim().slice(0, 28) || `مبنى ${gi + 1}`;
        while (usedNames.has(sheetName)) sheetName = `${sheetName.slice(0, 26)} ${gi + 1}`;
        usedNames.add(sheetName);

        const sheet = workbook.addWorksheet(sheetName);
        // Right-to-left sheet: first column (numbering) is the right-most one
        sheet.views = [{ rightToLeft: true }];

        const headerRow = sheet.addRow(['م', 'الاسم الكامل', 'الرقم الجامعي', 'رقم الهوية', 'الجنسية', 'الجوال', 'التخصص', 'المستوى', 'حالة السكن', 'الشقة', 'الغرفة']);
        headerRow.font = { bold: true };
        headerRow.alignment = { horizontal: 'center' };

        group.students.forEach((s, idx) => {
          sheet.addRow([
            idx + 1, s.full_name, s.university_id || '—', s.national_id || '—', s.nationality || '—',
            s.phone || '—', s.major || '—', s.level || '—',
            s.is_active ? 'نشط (مقيم)' : 'مغادر',
            s.apartment_number || '—', s.room_number || '—'
          ]);
        });
        sheet.columns.forEach(col => col.width = 20);
        sheet.getColumn(1).width = 8;
      });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename=student_roster.xlsx');
      await workbook.xlsx.write(res);
      return res.end();
    }

    // 4. PDF EXPORT FORMAT
    if (format === 'pdf') {
      const doc = new PDFDocument({
        size: PDF_CONFIG.size,
        margins: PDF_CONFIG.margins
      });
      setupPdfFonts(doc);
      doc.font('Tajawal-Regular');

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename=student_roster.pdf');
      doc.pipe(res);

      // Date & Report context
      const dateContext = `${new Date().getFullYear()} م / ١٤٤٧ هـ`;
      const reportId = `STU-RST-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

      drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      doc.on('pageAdded', () => {
        drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      });

      // pdfkit has no bidi support: it lays words out left-to-right, and multi-digit numbers
      // inside an RTL run come out reversed. So we order the words ourselves (right-to-left),
      // shape each Arabic word as its own RTL run, and keep numbers/Latin words as plain LTR.
      const isLtrWord = (w) => !/[\u0600-\u06FF()]/.test(w);
      const cell = (text, x, y, width, align = 'right') => {
        const words = String(text).split(/\s+/).filter(Boolean);
        // Pure Latin/number text keeps its natural order; text containing Arabic reads right-to-left,
        // so every word (numbers included) is placed in reverse order, e.g. 'building 1 - 151 students'.
        const visual = words.some(w => !isLtrWord(w)) ? words.slice().reverse() : words;
        const optsFor = (w) => (isLtrWord(w) ? {} : { features: ['rtla'] });
        const spaceW = doc.widthOfString(' ');
        const widths = visual.map(w => doc.widthOfString(w, optsFor(w)));
        const total = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(visual.length - 1, 0);
        let cx = align === 'right' ? x + width - total : align === 'center' ? x + (width - total) / 2 : x;
        if (cx < x) cx = x;
        visual.forEach((w, i) => {
          doc.text(w, cx, y, { lineBreak: false, ...optsFor(w) });
          cx += widths[i] + spaceW;
        });
      };

      // Columns laid out right-to-left: numbering is the right-most column
      const COLS = {
        num: { x: 525, w: 30 },
        name: { x: 315, w: 205 },
        uid: { x: 215, w: 95 },
        apt: { x: 135, w: 75 },
        room: { x: 40, w: 90 }
      };
      const PAGE_BOTTOM_LIMIT = 696; // keep rows inside the bottom margin so no blank auto-pages appear
      let currentY = 0;

      const drawTableHeader = () => {
        doc.rect(40, currentY, 515, 20).fill('#7B1113');
        doc.font('Tajawal-Bold').fillColor('#ffffff').fontSize(9);
        cell('م', COLS.num.x, currentY + 5, COLS.num.w, 'center');
        cell('اسم الطالب الكامل', COLS.name.x, currentY + 5, COLS.name.w, 'right');
        cell('الرقم الجامعي', COLS.uid.x, currentY + 5, COLS.uid.w, 'center');
        cell('الشقة', COLS.apt.x, currentY + 5, COLS.apt.w, 'center');
        cell('الغرفة', COLS.room.x, currentY + 5, COLS.room.w, 'center');
        currentY += 20;
        doc.fillColor('#000000');
      };

      const drawBuildingBanner = (group) => {
        doc.rect(40, currentY, 515, 24).fill('#F3E6E6');
        doc.rect(551, currentY, 4, 24).fill('#7B1113');
        doc.font('Tajawal-Bold').fillColor('#7B1113').fontSize(11);
        cell(`${group.name} - ${group.students.length} طالب`, 45, currentY + 6, 500, 'right');
        currentY += 30;
        doc.fillColor('#000000');
      };

      // Title block (first page only)
      currentY = doc.y;
      doc.font('Tajawal-Bold').fillColor('#7B1113').fontSize(14);
      cell('تقرير كشوفات توزيع ووصول الطلاب', 40, currentY, 515, 'center');
      currentY += 24;
      doc.font('Tajawal-Regular').fontSize(11).fillColor('#666666');
      cell('Dormitory Student Roster & Room Assignments', 40, currentY, 515, 'center');
      currentY += 26;
      doc.font('Tajawal-Bold').fontSize(11).fillColor('#000000');
      cell(`إجمالي الطلاب المسجلين بالمنظومة: ${students.length}`, 40, currentY, 515, 'right');
      currentY += 28;

      buildingGroups.forEach((group, gi) => {
        // Every building starts on its own page
        if (gi > 0) {
          doc.addPage();
          currentY = 150;
        }
        drawBuildingBanner(group);
        drawTableHeader();

        group.students.forEach((s, idx) => {
          if (currentY > PAGE_BOTTOM_LIMIT) {
            doc.addPage();
            currentY = 150; // starts below header
            drawBuildingBanner(group);
            drawTableHeader();
          }

          // Alternating row background
          if (idx % 2 === 0) {
            doc.rect(40, currentY, 515, 18).fill('#F9F9F9');
          }
          doc.font('Tajawal-Regular').fontSize(8.5).fillColor('#000000');
          cell(idx + 1, COLS.num.x, currentY + 4, COLS.num.w, 'center');
          cell(s.full_name || '—', COLS.name.x, currentY + 4, COLS.name.w, 'right');
          cell(s.university_id || '—', COLS.uid.x, currentY + 4, COLS.uid.w, 'center');
          cell(s.apartment_number || '—', COLS.apt.x, currentY + 4, COLS.apt.w, 'center');
          cell(s.room_number || '—', COLS.room.x, currentY + 4, COLS.room.w, 'center');

          currentY += 18;
        });
      });

      doc.end();
      return;
    }

    return res.json({ success: true, data: reportData });

  } catch (err) {
    next(err);
  }
};

// ── GET /api/reports/furniture ──────────────────────────
// ── GET /api/reports/furniture ──────────────────────────
const getFurnitureReport = async (req, res, next) => {
  try {
    const { format, building_id, room_id } = req.query;

    const bId = building_id && !isNaN(parseInt(building_id, 10)) ? parseInt(building_id, 10) : null;
    const rId = room_id && !isNaN(parseInt(room_id, 10)) ? parseInt(room_id, 10) : null;

    // 1. Build dynamic parameters and conditions for furniture query
    const furnConditions = [];
    const furnValues = [];
    if (bId) {
      furnValues.push(bId);
      furnConditions.push(`b.building_id = $${furnValues.length}`);
    }
    if (rId) {
      furnValues.push(rId);
      furnConditions.push(`r.room_id = $${furnValues.length}`);
    }
    const furnWhere = furnConditions.length ? `WHERE ${furnConditions.join(' AND ')}` : '';

    const furnitureSql = `
      SELECT 
          rf.furniture_id,
          rf.asset_name,
          rf.status,
          rf.assigned_student_id,
          r.*,
          COALESCE(a.apartment_number, '—') AS apt_display,
          COALESCE(a.floor_number, 0) AS floor_display,
          COALESCE(b.name, 'المبنى') AS building_display,
          s.full_name AS assigned_student_name,
          s.university_id AS assigned_student_university_id,
          s.phone AS assigned_student_phone
      FROM tbl_room_furniture rf
      JOIN tbl_rooms r ON r.room_id = rf.room_id
      LEFT JOIN tbl_apartments a ON a.apartment_id = r.apartment_id
      LEFT JOIN tbl_buildings b ON b.building_id = a.building_id
      LEFT JOIN tbl_students s ON s.student_id = rf.assigned_student_id
      ${furnWhere}
      ORDER BY r.room_id ASC, rf.asset_name ASC
    `;
    const { rows: furnitureRows } = await query(furnitureSql, furnValues);

    // 2. Fetch all rooms in scope for room-level summary aggregation
    const roomConditions = [];
    const roomValues = [];
    if (bId) {
      roomValues.push(bId);
      roomConditions.push(`b.building_id = $${roomValues.length}`);
    }
    if (rId) {
      roomValues.push(rId);
      roomConditions.push(`r.room_id = $${roomValues.length}`);
    }
    const roomWhere = roomConditions.length ? `WHERE ${roomConditions.join(' AND ')}` : '';

    const roomsSql = `
      SELECT 
          r.*,
          COALESCE(a.apartment_number, '—') AS apt_display,
          COALESCE(a.floor_number, 0) AS floor_display,
          COALESCE(b.name, 'المبنى') AS building_display
      FROM tbl_rooms r
      LEFT JOIN tbl_apartments a ON a.apartment_id = r.apartment_id
      LEFT JOIN tbl_buildings b ON b.building_id = a.building_id
      ${roomWhere}
      ORDER BY r.room_id ASC
    `;
    const { rows: roomRows } = await query(roomsSql, roomValues);

    // 3. Fetch Furniture complaints safely (so complaint query issues never block inventory)
    let furnitureComplaints = [];
    try {
      const compConditions = [`c.category = 'Furniture'`];
      const compValues = [];
      if (bId) {
        compValues.push(bId);
        compConditions.push(`(b.building_id = $${compValues.length} OR s.building_id = $${compValues.length})`);
      }
      if (rId) {
        compValues.push(rId);
        compConditions.push(`(r.room_id = $${compValues.length} OR (c.room_id IS NULL AND s.room_id = $${compValues.length}))`);
      }
      const compWhere = `WHERE ${compConditions.join(' AND ')}`;

      const complaintsSql = `
        SELECT 
            c.complaint_id,
            c.category,
            c.description,
            c.status,
            c.priority,
            c.created_at,
            s.full_name AS student_name,
            s.university_id,
            COALESCE(r.room_number, s.room_number, '—') AS room_number,
            COALESCE(a.apartment_number, s.apartment_number, '—') AS apartment_number,
            COALESCE(b.name, 'المبنى') AS building_name
        FROM tbl_complaints c
        LEFT JOIN tbl_students s ON s.student_id = c.student_id
        LEFT JOIN tbl_rooms r ON r.room_id = c.room_id OR (c.room_id IS NULL AND s.room_id = r.room_id)
        LEFT JOIN tbl_apartments a ON a.apartment_id = r.apartment_id
        LEFT JOIN tbl_buildings b ON (b.building_id = a.building_id OR b.building_id = s.building_id)
        ${compWhere}
        ORDER BY c.created_at DESC
      `;
      const compRes = await query(complaintsSql, compValues);
      furnitureComplaints = compRes.rows;
    } catch (compErr) {
      console.warn('[getFurnitureReport] Warning fetching furniture complaints:', compErr.message);
      furnitureComplaints = [];
    }

    // Helpers
    const formatRoomType = (type) => {
      const t = String(type || '').toLowerCase();
      if (t === 'double') return 'ثنائية';
      if (t === 'triple') return 'ثلاثية';
      if (t === 'quad') return 'رباعية';
      if (t === 'single') return 'فردية';
      if (t === 'guest') return 'ضيافة';
      if (t.includes('storage') || t.includes('safe')) return 'مستودع / أمانات';
      return type || '—';
    };

    const formatFurnitureStatus = (status) => {
      const s = String(status || '').toLowerCase();
      if (s === 'good' || s === 'functional') return 'سليم / ممتاز';
      if (s.includes('maintenance') || s.includes('repair')) return 'يحتاج صيانة';
      if (s.includes('broken') || s.includes('damaged')) return 'تالف';
      return status || 'سليم';
    };

    const natCmpF = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'ar', { numeric: true });
    const floorLabelF = (f) => (f === 0 || f === '0' ? 'الدور الأرضي' : (f ? `الدور ${f}` : ''));
    const aptLabelF = (n) => (String(n).startsWith('شقة') ? String(n) : `شقة ${n}`);
    const roomLabelF = (n) => (String(n).startsWith('غرفة') ? String(n) : `غرفة ${n}`);
    const roomCapacityF = (r) => r.max_capacity || r.capacity || 2;

    // 5. Students currently housed in each room
    const occupantsByRoom = {};
    let occupantsLoaded = false;
    try {
      const roomIds = roomRows.map(r => r.room_id);
      if (roomIds.length) {
        const occRes = await query(
          `SELECT s.student_id, s.full_name, s.university_id, s.phone, s.room_id
             FROM tbl_students s
            WHERE s.room_id = ANY($1::int[]) AND s.is_active = true
            ORDER BY s.full_name`,
          [roomIds]
        );
        occRes.rows.forEach(s => {
          (occupantsByRoom[s.room_id] = occupantsByRoom[s.room_id] || []).push(s);
        });
      }
      occupantsLoaded = true;
    } catch (occErr) {
      console.warn('[getFurnitureReport] Warning fetching room occupants:', occErr.message);
    }

    // Helper: filter room furniture items so lettered items (A/B/C/D) never exceed room_type capacity
    const filterItemsByRoomType = (items, roomType) => {
      const rt = String(roomType || 'double').toLowerCase();
      let disallowed = [];
      if (rt === 'single') disallowed = ['B', 'C', 'D'];
      else if (rt === 'double') disallowed = ['C', 'D'];
      else if (rt === 'triple') disallowed = ['D'];
      else if (rt.includes('storage') || rt.includes('safe')) disallowed = ['A', 'B', 'C', 'D'];
      if (disallowed.length === 0) return items;
      return items.filter(it => {
        const m = String(it.asset_name || '').trim().match(/\s+([A-D])$/i);
        return !(m && disallowed.includes(m[1].toUpperCase()));
      });
    };

    // Helper: resolve custody holder for a furniture item (personal A/B/C/D -> room occupant, shared -> مشتركة)
    const resolveFurnitureCustody = (it, occupants = []) => {
      if (it.assigned_student_name) {
        return {
          name: it.assigned_student_name,
          university_id: it.assigned_student_university_id || '—',
          phone: it.assigned_student_phone || '—'
        };
      }
      const m = String(it.asset_name || '').trim().match(/\s+([A-D])$/i);
      if (m) {
        const slotIdx = ['A', 'B', 'C', 'D'].indexOf(m[1].toUpperCase());
        const occ = slotIdx >= 0 ? occupants[slotIdx] : null;
        if (occ) {
          return {
            name: occ.full_name || '—',
            university_id: occ.university_id || '—',
            phone: occ.phone || '—'
          };
        }
        return { name: 'غير مسكن (شاغر)', university_id: '—', phone: '—' };
      }
      return { name: 'مشتركة', university_id: '—', phone: '—' };
    };

    const roomTypeById = {};
    roomRows.forEach(r => { roomTypeById[r.room_id] = r.room_type; });

    const furnitureByRoomId = {};
    furnitureRows.forEach(item => {
      const occs = occupantsByRoom[item.room_id] || [];
      const custody = resolveFurnitureCustody(item, occs);
      item.resolved_custody_name = custody.name;
      item.resolved_custody_university_id = custody.university_id;
      item.resolved_custody_phone = custody.phone;
      if (!item.assigned_student_name) {
        item.assigned_student_name = custody.name;
        item.assigned_student_university_id = custody.university_id !== '—' ? custody.university_id : null;
        item.assigned_student_phone = custody.phone !== '—' ? custody.phone : null;
      }
      (furnitureByRoomId[item.room_id] = furnitureByRoomId[item.room_id] || []).push(item);
    });
    Object.keys(furnitureByRoomId).forEach(rid => {
      furnitureByRoomId[rid] = filterItemsByRoomType(furnitureByRoomId[rid], roomTypeById[rid]);
    });

    // 6. Only rooms that actually have residents (if occupants could not be loaded, keep all rooms)
    const occupiedRoomRows = occupantsLoaded
      ? roomRows.filter(r => (occupantsByRoom[r.room_id] || []).length > 0)
      : roomRows;

    // 7. Building -> Room type -> Rooms (each room carries its apartment, students and furniture)
    const typeRankF = (t) => {
      const i = ['single', 'double', 'triple', 'quad'].indexOf(String(t || '').toLowerCase());
      return i === -1 ? 99 : i;
    };
    const buildingMapF = new Map();
    occupiedRoomRows.forEach(r => {
      const bName = r.building_display || 'المبنى';
      const tKey = String(r.room_type || '—');
      if (!buildingMapF.has(bName)) buildingMapF.set(bName, new Map());
      const typeMap = buildingMapF.get(bName);
      if (!typeMap.has(tKey)) typeMap.set(tKey, { typeKey: tKey, typeLabel: formatRoomType(r.room_type), rooms: [] });
      typeMap.get(tKey).rooms.push({
        room: r,
        aptNumber: String(r.apt_display ?? '—'),
        floor: r.floor_display,
        occupants: occupantsByRoom[r.room_id] || [],
        items: furnitureByRoomId[r.room_id] || []
      });
    });
    const furnitureTree = [...buildingMapF.entries()]
      .sort((a, b) => natCmpF(a[0], b[0]))
      .map(([name, typeMap]) => {
        const types = [...typeMap.values()].sort((a, b) => typeRankF(a.typeKey) - typeRankF(b.typeKey) || natCmpF(a.typeLabel, b.typeLabel));
        types.forEach(t => {
          t.rooms.sort((x, y) => natCmpF(x.aptNumber, y.aptNumber) || natCmpF(x.room.room_number, y.room.room_number));
          t.studentCount = t.rooms.reduce((n, rm) => n + rm.occupants.length, 0);
          t.itemCount = t.rooms.reduce((n, rm) => n + rm.items.length, 0);
        });
        const allRooms = types.flatMap(t => t.rooms);
        return {
          name,
          types,
          roomCount: allRooms.length,
          apartmentCount: new Set(allRooms.map(rm => rm.aptNumber)).size,
          studentCount: allRooms.reduce((n, rm) => n + rm.occupants.length, 0),
          itemCount: allRooms.reduce((n, rm) => n + rm.items.length, 0)
        };
      });
    const furnitureStatusColor = (statusAr) => (
      statusAr.includes('تالف') ? '#B91C1C' : statusAr.includes('صيانة') ? '#B45309' : '#166534'
    );

    // 4. EXCEL EXPORT FORMAT
    if (format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'نظام إدارة السكن الطلابي الذكي';
      workbook.created = new Date();

      // ── SHEETS 1..N: one sheet per building, grouped Apartment -> Room -> Students + Furniture ──
      const usedFurnSheetNames = new Set();
      const thinBorder = {
        top: { style: 'thin', color: { argb: 'E2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
        left: { style: 'thin', color: { argb: 'E2E8F0' } },
        right: { style: 'thin', color: { argb: 'E2E8F0' } }
      };

      if (furnitureTree.length === 0) {
        const emptySheet = workbook.addWorksheet('كشف الأثاث');
        emptySheet.views = [{ rightToLeft: true }];
        emptySheet.addRow(['لا توجد غرف مسكونة ضمن نطاق التقرير']);
      }

      furnitureTree.forEach((bld, bi) => {
        let sheetName = String(bld.name).replace(/[\[\]:*?/\\]/g, ' ').trim().slice(0, 28) || `مبنى ${bi + 1}`;
        while (usedFurnSheetNames.has(sheetName)) sheetName = `${sheetName.slice(0, 26)} ${bi + 1}`;
        usedFurnSheetNames.add(sheetName);

        const ws = workbook.addWorksheet(sheetName);
        ws.views = [{ rightToLeft: true }];
        ws.columns = [
          { width: 7 },   // م
          { width: 32 },  // البند / اسم الطالب / قطعة الأثاث
          { width: 16 },  // الحالة
          { width: 28 },  // الطالب المستلم
          { width: 18 },  // الرقم الجامعي
          { width: 18 }   // الجوال
        ];

        const styleRow = (row, { fill, font, align = 'center', border = true } = {}) => {
          for (let i = 1; i <= 6; i++) {
            const c = row.getCell(i);
            if (fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
            if (font) c.font = font;
            c.alignment = { horizontal: align, vertical: 'middle', wrapText: true };
            if (border) c.border = thinBorder;
          }
        };
        const banner = (text, fill, fontColor, size, height, align = 'center') => {
          const row = ws.addRow([text]);
          ws.mergeCells(`A${row.number}:F${row.number}`);
          row.height = height;
          styleRow(row, { fill, font: { name: 'Arial', size, bold: true, color: { argb: fontColor } }, align, border: false });
          return row;
        };
        const note = (text) => {
          const row = ws.addRow([text]);
          ws.mergeCells(`A${row.number}:F${row.number}`);
          row.height = 20;
          styleRow(row, { font: { name: 'Arial', size: 10, italic: true, color: { argb: '64748B' } }, align: 'right', border: false });
        };

        banner(
          `${bld.name}  |  ${bld.apartmentCount} شقة  |  ${bld.roomCount} غرفة مسكونة  |  ${bld.studentCount} طالب  |  ${bld.itemCount} قطعة أثاث`,
          '065F46', 'FFFFFF', 14, 36
        );
        // Summary per room type
        bld.types.forEach(t => {
          note(`نوع الغرفة ${t.typeLabel}: ${t.rooms.length} غرفة - ${t.studentCount} طالب - ${t.itemCount} قطعة أثاث`);
        });
        ws.addRow([]);

        bld.types.forEach(typeGroup => {
          banner(
            `نوع الغرفة: ${typeGroup.typeLabel}  |  ${typeGroup.rooms.length} غرفة  |  ${typeGroup.studentCount} طالب  |  ${typeGroup.itemCount} قطعة أثاث`,
            '1E3A8A', 'FFFFFF', 13, 30, 'right'
          );

          typeGroup.rooms.forEach(rm => {
            const cap = roomCapacityF(rm.room);
            const floorText = floorLabelF(rm.floor);
            banner(
              `${roomLabelF(rm.room.room_number)}  |  ${aptLabelF(rm.aptNumber)}${floorText ? ' - ' + floorText : ''}  |  نوع الغرفة: ${typeGroup.typeLabel}  |  الإشغال ${rm.occupants.length} من ${cap}  |  قطع الأثاث: ${rm.items.length}`,
              'D1FAE5', '064E3B', 11, 26, 'right'
            );

            // Students living in the room
            const sHead = ws.addRow(['م', 'اسم الطالب', 'الصفة', '', 'الرقم الجامعي', 'الجوال']);
            ws.mergeCells(`C${sHead.number}:D${sHead.number}`);
            sHead.height = 22;
            styleRow(sHead, { fill: 'EFF6FF', font: { name: 'Arial', size: 10, bold: true, color: { argb: '1E3A8A' } } });
            if (rm.occupants.length === 0) {
              note('لا يوجد طلاب مقيمون بالغرفة');
            } else {
              rm.occupants.forEach((s, si) => {
                const row = ws.addRow([si + 1, s.full_name, 'طالب مقيم', '', s.university_id || '—', s.phone || '—']);
                ws.mergeCells(`C${row.number}:D${row.number}`);
                row.height = 22;
                styleRow(row, { fill: si % 2 === 0 ? 'F8FAFC' : undefined, font: { name: 'Arial', size: 10 } });
              });
            }

            // Furniture inside the room
            const fHead = ws.addRow(['م', 'قطعة الأثاث', 'الحالة', 'الطالب المستلم للعهدة', 'الرقم الجامعي', 'الجوال']);
            fHead.height = 22;
            styleRow(fHead, { fill: 'F1F5F9', font: { name: 'Arial', size: 10, bold: true, color: { argb: '334155' } } });
            if (rm.items.length === 0) {
              note('لا توجد قطع أثاث مسجلة بالغرفة');
            } else {
              rm.items.forEach((it, ii) => {
                const statusAr = formatFurnitureStatus(it.status);
                const row = ws.addRow([
                  ii + 1,
                  it.asset_name,
                  statusAr,
                  it.resolved_custody_name || it.assigned_student_name || 'مشتركة',
                  it.resolved_custody_university_id || it.assigned_student_university_id || '—',
                  it.resolved_custody_phone || it.assigned_student_phone || '—'
                ]);
                row.height = 22;
                styleRow(row, { fill: ii % 2 === 0 ? 'F8FAFC' : undefined, font: { name: 'Arial', size: 10 } });
                const statusCell = row.getCell(3);
                if (statusAr.includes('تالف')) {
                  statusCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: '991B1B' } };
                  statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEE2E2' } };
                } else if (statusAr.includes('صيانة')) {
                  statusCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: '92400E' } };
                  statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEF3C7' } };
                } else {
                  statusCell.font = { name: 'Arial', size: 10, color: { argb: '166534' } };
                }
              });
            }
            ws.addRow([]); // spacer between rooms
          });
        });
      });


      // ── SHEET 2: ملخص الأثاث حسب الغرف ────────────────────
      const sheet2 = workbook.addWorksheet('ملخص الأثاث حسب الغرف');
      sheet2.views = [{ rightToLeft: true }];

      sheet2.mergeCells('A1:J1');
      const title2 = sheet2.getCell('A1');
      title2.value = 'ملخص جرد وتوزيع الأثاث المجمع حسب كل غرفة';
      title2.font = { name: 'Arial', size: 15, bold: true, color: { argb: 'FFFFFF' } };
      title2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1E3A8A' } }; // Navy Blue
      title2.alignment = { horizontal: 'center', vertical: 'middle' };
      sheet2.getRow(1).height = 40;

      sheet2.addRow([]); // Blank spacer

      const headers2 = [
        'م',
        'المبنى',
        'الدور',
        'الشقة',
        'رقم الغرفة',
        'نوع الغرفة',
        'السعة',
        'الطلاب المقيمون',
        'إجمالي قطع الأثاث',
        'تفاصيل القطع المسجلة بالغرفة'
      ];
      const headerRow2 = sheet2.addRow(headers2);
      headerRow2.height = 30;
      headerRow2.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFF' } };
      headerRow2.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '2563EB' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'CBD5E1' } },
          bottom: { style: 'medium', color: { argb: '1E40AF' } },
          left: { style: 'thin', color: { argb: 'CBD5E1' } },
          right: { style: 'thin', color: { argb: 'CBD5E1' } }
        };
      });

      // Map furniture items grouped by room_id
      const furnitureByRoom = {};
      furnitureRows.forEach(item => {
        if (!furnitureByRoom[item.room_id]) {
          furnitureByRoom[item.room_id] = [];
        }
        furnitureByRoom[item.room_id].push(item);
      });

      occupiedRoomRows.forEach((r, idx) => {
        const roomItems = furnitureByRoomId[r.room_id] || [];
        const floorText = r.floor_display === 0 ? 'الدور الأرضي' : (r.floor_display ? `الدور ${r.floor_display}` : '—');
        const aptText = r.apt_display ? (String(r.apt_display).startsWith('شقة') ? r.apt_display : `شقة ${r.apt_display}`) : '—';
        const roomText = r.room_number ? (String(r.room_number).startsWith('غرفة') ? r.room_number : `غرفة ${r.room_number}`) : '—';
        const roomCapacity = r.max_capacity || r.capacity || 2;
        const roomOccupancy = (occupantsByRoom[r.room_id] || []).length;

        // Count categories (e.g. 2 سرير، 2 مكتب...)
        const countsByName = {};
        roomItems.forEach(it => {
          // Group simple base name
          const base = (it.asset_name || '').replace(/\s+[A-Z0-9#_]+$/i, '').trim();
          countsByName[base] = (countsByName[base] || 0) + 1;
        });
        const detailsString = Object.entries(countsByName)
          .map(([name, count]) => `${count} ${name}`)
          .join(' ، ') || 'لا يوجد أثاث مسجل';

        const row2 = sheet2.addRow([
          idx + 1,
          r.building_display || '—',
          floorText,
          aptText,
          roomText,
          formatRoomType(r.room_type),
          `${roomCapacity} طلاب`,
          `${roomOccupancy} طالب`,
          roomItems.length,
          detailsString
        ]);
        row2.height = 24;

        const isEven = idx % 2 === 0;
        row2.eachCell((cell, colNum) => {
          cell.alignment = { horizontal: colNum === 10 ? 'right' : 'center', vertical: 'middle' };
          cell.font = { name: 'Arial', size: 10 };
          if (isEven) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8FAFC' } };
          }
          cell.border = {
            bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
            left: { style: 'thin', color: { argb: 'E2E8F0' } },
            right: { style: 'thin', color: { argb: 'E2E8F0' } }
          };
          if (colNum === 9) {
            cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: '1E3A8A' } };
          }
        });
      });

      sheet2.columns = [
        { width: 6 },   // م
        { width: 22 },  // المبنى
        { width: 14 },  // الدور
        { width: 14 },  // الشقة
        { width: 14 },  // رقم الغرفة
        { width: 14 },  // نوع الغرفة
        { width: 12 },  // السعة
        { width: 14 },  // المقيمون
        { width: 16 },  // إجمالي الأثاث
        { width: 45 }   // تفاصيل القطع
      ];


      // ── SHEET 3: سجل بلاغات وتلفيات الأثاث ───────────────
      const sheet3 = workbook.addWorksheet('سجل بلاغات وتلفيات الأثاث');
      sheet3.views = [{ rightToLeft: true }];

      sheet3.mergeCells('A1:H1');
      const title3 = sheet3.getCell('A1');
      title3.value = 'سجل بلاغات وتلفيات الأثاث المسجلة من الطلاب';
      title3.font = { name: 'Arial', size: 15, bold: true, color: { argb: 'FFFFFF' } };
      title3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '991B1B' } }; // Burgundy
      title3.alignment = { horizontal: 'center', vertical: 'middle' };
      sheet3.getRow(1).height = 40;

      sheet3.addRow([]); // Blank spacer

      const headers3 = [
        'رقم البلاغ',
        'المبنى',
        'الغرفة والشقة',
        'اسم الطالب',
        'الرقم الجامعي',
        'تفاصيل البلاغ / التلف',
        'درجة الأهمية',
        'حالة المعالجة',
        'تاريخ التقديم'
      ];
      const headerRow3 = sheet3.addRow(headers3);
      headerRow3.height = 30;
      headerRow3.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFF' } };
      headerRow3.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'DC2626' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'CBD5E1' } },
          bottom: { style: 'medium', color: { argb: '7F1D1D' } },
          left: { style: 'thin', color: { argb: 'CBD5E1' } },
          right: { style: 'thin', color: { argb: 'CBD5E1' } }
        };
      });

      furnitureComplaints.forEach((fc, idx) => {
        const row3 = sheet3.addRow([
          fc.complaint_id,
          fc.building_name || '—',
          `${fc.apartment_number || '—'} / ${fc.room_number || '—'}`,
          fc.student_name || '—',
          fc.university_id || '—',
          fc.description,
          fc.priority === 'High' ? 'عالية' : fc.priority === 'Critical' ? 'حرجة' : 'متوسطة',
          fc.status === 'Resolved' ? 'تم الحل' : fc.status === 'Pending' ? 'قيد الانتظار' : fc.status,
          new Date(fc.created_at).toLocaleDateString('ar-SA')
        ]);
        row3.height = 24;

        const isEven = idx % 2 === 0;
        row3.eachCell(cell => {
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          cell.font = { name: 'Arial', size: 10 };
          if (isEven) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8FAFC' } };
          }
          cell.border = {
            bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
            left: { style: 'thin', color: { argb: 'E2E8F0' } },
            right: { style: 'thin', color: { argb: 'E2E8F0' } }
          };
        });
      });

      sheet3.columns = [
        { width: 12 },  // رقم البلاغ
        { width: 22 },  // المبنى
        { width: 18 },  // الغرفة والشقة
        { width: 24 },  // اسم الطالب
        { width: 18 },  // الرقم الجامعي
        { width: 40 },  // تفاصيل التلف
        { width: 14 },  // الأهمية
        { width: 14 },  // حالة المعالجة
        { width: 16 }   // تاريخ التقديم
      ];

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      const filenameSuffix = rId ? `room_${rId}` : bId ? `building_${bId}` : 'all_rooms';
      res.setHeader('Content-Disposition', `attachment; filename=furniture_inventory_${filenameSuffix}.xlsx`);
      await workbook.xlsx.write(res);
      return res.end();
    }

    // 5. PDF EXPORT FORMAT (building -> apartment -> room, with students and furniture)
    if (format === 'pdf') {
      const doc = new PDFDocument({ size: PDF_CONFIG.size, margins: PDF_CONFIG.margins });
      setupPdfFonts(doc);
      doc.font('Tajawal-Regular');

      const pdfSuffix = rId ? `room_${rId}` : bId ? `building_${bId}` : 'all_rooms';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=furniture_inventory_${pdfSuffix}.pdf`);
      doc.pipe(res);

      const dateContext = `${new Date().getFullYear()} م / ١٤٤٧ هـ`;
      const reportId = `FUR-INV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
      drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      doc.on('pageAdded', () => {
        drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      });

      const cell = createRtlCell(doc);
      const COL = {
        num: { x: 525, w: 30 },
        name: { x: 300, w: 220 },
        mid: { x: 190, w: 105 },
        last: { x: 40, w: 145 }
      };
      const PAGE_LIMIT = 700;
      let y = doc.y;
      const ctx = { building: '', apartment: '' };

      const newPage = () => {
        doc.addPage();
        y = 150;
        if (ctx.building) {
          doc.font('Tajawal-Regular').fontSize(8.5).fillColor('#666666');
          cell(`${ctx.building}${ctx.apartment ? ' - ' + ctx.apartment : ''} (تابع)`, 40, y, 515, 'right');
          y += 16;
        }
        doc.fillColor('#000000');
      };
      const ensure = (h) => { if (y + h > PAGE_LIMIT) newPage(); };

      const bar = (h, fill, accent) => {
        doc.rect(40, y, 515, h).fill(fill);
        if (accent) doc.rect(551, y, 4, h).fill(accent);
      };

      // Title block
      doc.font('Tajawal-Bold').fillColor('#7B1113').fontSize(14);
      cell('تقرير عهدة الأثاث وجرد الغرف', 40, y, 515, 'center');
      y += 24;
      doc.font('Tajawal-Regular').fontSize(11).fillColor('#666666');
      cell('Furniture Custody & Room Inventory', 40, y, 515, 'center');
      y += 26;
      const totalStudents = furnitureTree.reduce((n, b) => n + b.studentCount, 0);
      doc.font('Tajawal-Bold').fontSize(11).fillColor('#000000');
      cell(`إجمالي الغرف المسكونة: ${occupiedRoomRows.length} - إجمالي الطلاب المقيمين: ${totalStudents} - إجمالي قطع الأثاث: ${furnitureTree.reduce((n, b) => n + b.itemCount, 0)}`, 40, y, 515, 'right');
      y += 28;

      if (furnitureTree.length === 0) {
        doc.font('Tajawal-Regular').fontSize(11).fillColor('#666666');
        cell('لا توجد غرف مسكونة ضمن نطاق التقرير', 40, y, 515, 'center');
      }

      furnitureTree.forEach((bld, bi) => {
        if (bi > 0) {
          doc.addPage();
          y = 150;
        }
        ctx.building = bld.name;
        ctx.apartment = '';

        // Building banner
        bar(26, '#F3E6E6', '#7B1113');
        doc.font('Tajawal-Bold').fillColor('#7B1113').fontSize(12);
        cell(`${bld.name} - ${bld.roomCount} غرفة مسكونة - ${bld.studentCount} طالب - ${bld.itemCount} قطعة أثاث`, 45, y + 6, 500, 'right');
        y += 34;

        // Summary line per room type
        doc.font('Tajawal-Regular').fontSize(9).fillColor('#334155');
        bld.types.forEach(t => {
          cell(`نوع الغرفة ${t.typeLabel}: ${t.rooms.length} غرفة - ${t.studentCount} طالب - ${t.itemCount} قطعة أثاث`, 45, y, 505, 'right');
          y += 13;
        });
        y += 8;

        bld.types.forEach(typeGroup => {
          ctx.apartment = `نوع الغرفة ${typeGroup.typeLabel}`;
          ensure(24 + 100);

          // Room type bar
          bar(24, '#1E3A8A');
          doc.font('Tajawal-Bold').fillColor('#FFFFFF').fontSize(12);
          cell(`نوع الغرفة: ${typeGroup.typeLabel}`, 45, y + 5, 500, 'right');
          doc.font('Tajawal-Regular').fontSize(9);
          cell(`${typeGroup.rooms.length} غرفة - ${typeGroup.studentCount} طالب`, 45, y + 7, 250, 'left');
          y += 30;

          typeGroup.rooms.forEach(rm => {
            const cap = roomCapacityF(rm.room);
            const floorText = floorLabelF(rm.floor);
            ensure(26 + 14 + 14 + 14 + 16 + 14);

            // Room header
            bar(22, '#ECFDF5', '#047857');
            doc.font('Tajawal-Bold').fillColor('#064E3B').fontSize(10.5);
            cell(`${roomLabelF(rm.room.room_number)} - ${aptLabelF(rm.aptNumber)}${floorText ? ' - ' + floorText : ''}`, 45, y + 5, 500, 'right');
            doc.font('Tajawal-Regular').fontSize(9).fillColor('#065F46');
            cell(`${typeGroup.typeLabel} - الإشغال ${rm.occupants.length} من ${cap} - ${rm.items.length} قطعة`, 45, y + 6, 250, 'left');
            y += 26;

            // Students in the room
            doc.font('Tajawal-Bold').fontSize(9).fillColor('#1E3A8A');
            cell('الطلاب المقيمون في الغرفة', 40, y, 510, 'right');
            y += 14;
            if (rm.occupants.length === 0) {
              doc.font('Tajawal-Regular').fontSize(8.5).fillColor('#888888');
              cell('لا يوجد طلاب مقيمون بالغرفة', 40, y, 510, 'right');
              y += 14;
            } else {
              doc.rect(40, y, 515, 14).fill('#EFF6FF');
              doc.font('Tajawal-Bold').fontSize(8.5).fillColor('#1E3A8A');
              cell('م', COL.num.x, y + 3, COL.num.w, 'center');
              cell('اسم الطالب', COL.name.x, y + 3, COL.name.w, 'right');
              cell('الرقم الجامعي', COL.mid.x, y + 3, COL.mid.w, 'center');
              cell('الجوال', COL.last.x, y + 3, COL.last.w, 'center');
              y += 14;
              rm.occupants.forEach((s, si) => {
                ensure(14);
                if (si % 2 === 0) doc.rect(40, y, 515, 14).fill('#F9FAFB');
                doc.font('Tajawal-Regular').fontSize(8.5).fillColor('#000000');
                cell(si + 1, COL.num.x, y + 3, COL.num.w, 'center');
                cell(s.full_name || '—', COL.name.x, y + 3, COL.name.w, 'right');
                cell(s.university_id || '—', COL.mid.x, y + 3, COL.mid.w, 'center');
                cell(s.phone || '—', COL.last.x, y + 3, COL.last.w, 'center');
                y += 14;
              });
            }
            y += 4;

            // Furniture in the room
            ensure(14 + 14 + 14);
            doc.font('Tajawal-Bold').fontSize(9).fillColor('#334155');
            cell('محتويات الأثاث وعهدتها', 40, y, 510, 'right');
            y += 14;
            if (rm.items.length === 0) {
              doc.font('Tajawal-Regular').fontSize(8.5).fillColor('#888888');
              cell('لا توجد قطع أثاث مسجلة بالغرفة', 40, y, 510, 'right');
              y += 14;
            } else {
              doc.rect(40, y, 515, 14).fill('#F1F5F9');
              doc.font('Tajawal-Bold').fontSize(8.5).fillColor('#334155');
              cell('م', COL.num.x, y + 3, COL.num.w, 'center');
              cell('قطعة الأثاث', COL.name.x, y + 3, COL.name.w, 'right');
              cell('الحالة', COL.mid.x, y + 3, COL.mid.w, 'center');
              cell('الطالب المستلم للعهدة', COL.last.x, y + 3, COL.last.w, 'center');
              y += 14;
              rm.items.forEach((it, ii) => {
                ensure(14);
                if (ii % 2 === 0) doc.rect(40, y, 515, 14).fill('#F9FAFB');
                const statusAr = formatFurnitureStatus(it.status);
                doc.font('Tajawal-Regular').fontSize(8.5).fillColor('#000000');
                cell(ii + 1, COL.num.x, y + 3, COL.num.w, 'center');
                cell(it.asset_name || '—', COL.name.x, y + 3, COL.name.w, 'right');
                doc.fillColor(furnitureStatusColor(statusAr));
                cell(statusAr, COL.mid.x, y + 3, COL.mid.w, 'center');
                doc.fillColor('#000000');
                cell(it.resolved_custody_name || it.assigned_student_name || 'مشتركة', COL.last.x, y + 3, COL.last.w, 'center');
                y += 14;
              });
            }
            y += 12; // gap between rooms
          });
          y += 4;
        });
      });

      doc.end();
      return;
    }

    return res.json({
      success: true,
      data: {
        totalItems: furnitureRows.length,
        totalRooms: roomRows.length,
        detailedInventory: furnitureRows,
        reportedIssues: furnitureComplaints
      }
    });

  } catch (err) {
    console.error('[getFurnitureReport Error]:', err);
    return res.status(500).json({
      success: false,
      message: err.message || 'حدث خطأ أثناء استخراج تقرير الأثاث'
    });
  }
};

// ── GET /api/reports/maintenance ───────────────────────
const getMaintenanceReport = async (req, res, next) => {
  try {
    const { ensureComplaintColumns, getUserTeam } = require('./complaints.controller');
    await ensureComplaintColumns();

    const { format, startDate, endDate, category } = req.query;

    const start = startDate && !isNaN(Date.parse(startDate)) ? new Date(startDate) : null;
    const end = endDate && !isNaN(Date.parse(endDate)) ? new Date(new Date(endDate).setHours(23, 59, 59, 999)) : null;

    const userRole = req.user?.role;
    const userId = req.user?.userId || req.user?.id;

    const isManager = ['Dorm_Manager', 'Admin', 'SuperAdmin', 'Technical_Support'].includes(userRole);
    const isGeneralSupervisor = ['General_Supervisor', 'Supervisor'].includes(userRole);
    const isTeamLeader = ['Team_Leader', 'Supervisor_Team_Leader'].includes(userRole);
    const isMaintenanceOfficer = ['Maintenance_Officer', 'Supervisor_Maintenance'].includes(userRole);

    // Build dynamic conditions to avoid untyped NULL timestamp issues in Postgres
    const mntWhereParts = ['1=1'];
    const compWhereParts = ['1=1'];
    const queryParams = [];
    let pIdx = 1;

    if (start) {
      mntWhereParts.push(`mr.created_at >= $${pIdx}`);
      compWhereParts.push(`c.created_at >= $${pIdx}`);
      queryParams.push(start);
      pIdx++;
    }
    if (end) {
      mntWhereParts.push(`mr.created_at <= $${pIdx}`);
      compWhereParts.push(`c.created_at <= $${pIdx}`);
      queryParams.push(end);
      pIdx++;
    }

    // Workflow Visibility:
    // 1. المدير، المشرف العام، قادة الفرق (Team_Leader)، ومسؤولو الصيانة: يظهر لهم جميع البلاغات (قائد الفريق يرفع البلاغ في منصة إنجاز ويضع رقم المعاملة)
    // 2. الفريق المناوب من 8ص - 15م (أعضاء الفريق الصباحي): تظهر لهم جميع الطلبات التي لها رقم معاملة في منصة إنجاز لمتابعتها مع مهندسي الصيانة
    // 3. أعضاء الفرق الأخرى: يظهر لهم فقط ما تم تكليفهم به أو تكليف فريقهم به
    if (!isManager && !isGeneralSupervisor && !isTeamLeader && !isMaintenanceOfficer) {
      const userTeam = await getUserTeam(userId);
      const isMorningShiftMember = Boolean(userTeam?.is_morning_team);
      const uParam = `$${pIdx}`;
      const tParam = `$${pIdx + 1}`;
      queryParams.push(userId, userTeam?.team_id || -1);
      pIdx += 2;

      if (isMorningShiftMember) {
        mntWhereParts.push(`(
          (mr.transaction_number IS NOT NULL AND TRIM(mr.transaction_number) <> '')
          OR mr.assigned_team_id = ${tParam}
          OR mr.assigned_to = ${uParam}
        )`);
        compWhereParts.push(`(
          (c.transaction_number IS NOT NULL AND TRIM(c.transaction_number) <> '')
          OR c.assigned_team_id = ${tParam}
          OR c.assigned_to = ${uParam}
        )`);
      } else {
        mntWhereParts.push(`(mr.assigned_to = ${uParam} OR mr.assigned_team_id = ${tParam})`);
        compWhereParts.push(`(c.assigned_to = ${uParam} OR c.assigned_team_id = ${tParam})`);
      }
    }

    // 1. Fetch formal Maintenance Requests (System/Supervisor source)
    const sqlRequests = `
      SELECT 
          mr.maintenance_id,
          mr.transaction_number,
          mr.issue_description,
          mr.status,
          mr.created_at,
          mr.assigned_to,
          mr.assigned_team_id,
          mr.enjaz_submitted_by,
          mr.enjaz_submitted_at,
          mr.notes,
          f.type AS facility_type,
          f.apartment_number,
          fa.asset_name,
          fa.status AS asset_status,
          u.full_name AS reporter_name,
          u_enjaz.full_name AS enjaz_submitted_by_name,
          COALESCE(u_assign.full_name, sm.full_name) AS assignee_name,
          COALESCE(u_assign.role, sm.team_role) AS assignee_role,
          COALESCE(t_assigned.team_name, t.team_name) AS assignee_team,
          sh_assigned.shift_name AS assigned_shift_name,
          sh_assigned.start_time AS assigned_shift_start,
          sh_assigned.end_time AS assigned_shift_end,
          b.name AS building_name
      FROM tbl_maintenance_requests mr
      LEFT JOIN tbl_facilities f ON f.facility_id = mr.facility_id
      LEFT JOIN tbl_facility_assets fa ON fa.asset_id = mr.asset_id
      LEFT JOIN tbl_buildings b ON b.building_id = f.building_id
      LEFT JOIN tbl_users u ON u.user_id = mr.reported_by
      LEFT JOIN tbl_users u_enjaz ON u_enjaz.user_id = mr.enjaz_submitted_by
      LEFT JOIN tbl_users u_assign ON u_assign.user_id = mr.assigned_to
      LEFT JOIN tbl_staff_members sm ON (sm.staff_id = mr.assigned_to OR (u_assign.full_name IS NOT NULL AND translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u_assign.full_name)), 'أإآة', 'اااه')))
      LEFT JOIN tbl_teams t ON COALESCE(u_assign.team_id, sm.team_id) = t.team_id
      LEFT JOIN tbl_teams t_assigned ON t_assigned.team_id = mr.assigned_team_id
      LEFT JOIN tbl_roster_shifts sh_assigned ON sh_assigned.shift_id = t_assigned.shift_id
      WHERE ${mntWhereParts.join(' AND ')}
      ORDER BY mr.created_at DESC
    `;
    const { rows: mrRows } = await query(sqlRequests, queryParams);

    // 2. Fetch Complaints (Telegram Student source)
    const sqlComplaints = `
      SELECT 
          c.complaint_id,
          c.transaction_number AS enjaz_transaction_number,
          c.enjaz_submitted_by,
          c.enjaz_submitted_at,
          c.assigned_team_id,
          c.category AS facility_type,
          c.description AS issue_description,
          c.status,
          c.created_at,
          c.assigned_to,
          c.notes,
          c.priority,
          s.full_name AS reporter_name,
          s.room_number,
          s.apartment_number,
          b.name AS building_name,
          u_enjaz.full_name AS enjaz_submitted_by_name,
          COALESCE(u.full_name, sm.full_name) AS assignee_name,
          COALESCE(u.role, sm.team_role) AS assignee_role,
          COALESCE(t_assigned.team_name, t.team_name) AS assignee_team,
          sh_assigned.shift_name AS assigned_shift_name,
          sh_assigned.start_time AS assigned_shift_start,
          sh_assigned.end_time AS assigned_shift_end
      FROM tbl_complaints c
      LEFT JOIN tbl_students s ON s.student_id = c.student_id
      LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
      LEFT JOIN tbl_users u ON u.user_id = c.assigned_to
      LEFT JOIN tbl_users u_enjaz ON u_enjaz.user_id = c.enjaz_submitted_by
      LEFT JOIN tbl_staff_members sm ON (sm.staff_id = c.assigned_to OR (u.full_name IS NOT NULL AND translate(TRIM(LOWER(sm.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER(u.full_name)), 'أإآة', 'اااه')))
      LEFT JOIN tbl_teams t ON COALESCE(u.team_id, sm.team_id) = t.team_id
      LEFT JOIN tbl_teams t_assigned ON t_assigned.team_id = c.assigned_team_id
      LEFT JOIN tbl_roster_shifts sh_assigned ON sh_assigned.shift_id = t_assigned.shift_id
      WHERE ${compWhereParts.join(' AND ')}
      ORDER BY c.created_at DESC
    `;
    const { rows: compRows } = await query(sqlComplaints, queryParams);

    // Helper for classifying maintenance item by category
    const categorizeItem = (item) => {
      const type = String(item.facility_type || '').toLowerCase();
      const desc = String(item.issue_description || '').toLowerCase();
      const asset = String(item.asset_name || '').toLowerCase();
      const combined = `${type} ${desc} ${asset}`;

      if (
        type === 'ac' ||
        type === 'airconditioning' ||
        combined.includes('مكيف') ||
        combined.includes('تكييف') ||
        combined.includes('تبريد') ||
        combined.includes('فريون') ||
        combined.includes('فرايون') ||
        combined.includes('مكيّف') ||
        combined.includes(' ac') ||
        combined.includes('ac ') ||
        combined.includes('air condition')
      ) {
        return 'AC';
      }

      if (
        type === 'electrical' ||
        combined.includes('كهرباء') ||
        combined.includes('كهربا') ||
        combined.includes('إضاءة') ||
        combined.includes('اضاءة') ||
        combined.includes('لمبة') ||
        combined.includes('فيش') ||
        combined.includes('قاطع') ||
        combined.includes('أسلاك') ||
        combined.includes('مصباح') ||
        combined.includes('انارة') ||
        combined.includes('إينارة') ||
        combined.includes('light') ||
        combined.includes('electric')
      ) {
        return 'Electrical';
      }

      if (
        type === 'plumbing' ||
        combined.includes('سباكة') ||
        combined.includes('سباكه') ||
        combined.includes('تسريب') ||
        combined.includes('تسرب') ||
        combined.includes('حنفية') ||
        combined.includes('صنبور') ||
        combined.includes('مغسلة') ||
        combined.includes('مرحاض') ||
        combined.includes('سيفون') ||
        combined.includes('ماسورة') ||
        combined.includes('مواسير') ||
        combined.includes('سخان') ||
        combined.includes('مجاري') ||
        combined.includes('انسداد') ||
        combined.includes('leak') ||
        combined.includes('water') ||
        combined.includes('pipe') ||
        combined.includes('faucet') ||
        combined.includes('sink') ||
        combined.includes('toilet') ||
        combined.includes('plumb')
      ) {
        return 'Plumbing';
      }

      return 'Other';
    };

    // Unify both datasets into a single array sorted by date and categorized
    const mappedMaintenance = mrRows.map(mr => ({
      ...mr,
      raw_id: mr.maintenance_id,
      source_type: 'maintenance',
      room_number: null,
      has_enjaz_number: Boolean(mr.transaction_number && !String(mr.transaction_number).startsWith('MNT-')),
      source: 'النظام'
    }));

    const mappedComplaints = compRows.map(c => {
      const hasEnjaz = Boolean(c.enjaz_transaction_number && String(c.enjaz_transaction_number).trim() !== '');
      return {
        maintenance_id: `C-${c.complaint_id}`,
        raw_id: c.complaint_id,
        complaint_id: c.complaint_id,
        transaction_number: hasEnjaz ? String(c.enjaz_transaction_number).trim() : '',
        has_enjaz_number: hasEnjaz,
        enjaz_submitted_by: c.enjaz_submitted_by,
        enjaz_submitted_by_name: c.enjaz_submitted_by_name,
        enjaz_submitted_at: c.enjaz_submitted_at,
        assigned_team_id: c.assigned_team_id,
        assigned_shift_name: c.assigned_shift_name,
        assigned_shift_start: c.assigned_shift_start,
        assigned_shift_end: c.assigned_shift_end,
        issue_description: c.issue_description,
        status: c.status,
        created_at: c.created_at,
        facility_type: c.facility_type,
        apartment_number: c.apartment_number || null,
        asset_name: '—',
        asset_status: null,
        reporter_name: c.reporter_name,
        building_name: c.building_name,
        room_number: c.room_number,
        assigned_to: c.assigned_to,
        assignee_name: c.assignee_name,
        assignee_role: c.assignee_role,
        assignee_team: c.assignee_team,
        notes: c.notes,
        priority: c.priority,
        source: 'تيليجرام / طالب',
        source_type: 'complaint'
      };
    });

    const allRows = [...mappedMaintenance, ...mappedComplaints].map(item => ({
      ...item,
      category_type: categorizeItem(item)
    })).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    // Normalize category parameter
    let normalizedCategory = null;
    if (category) {
      const catLower = String(category).trim().toLowerCase();
      if (catLower === 'plumbing' || catLower === 'سباكة' || catLower === 'سباكه') {
        normalizedCategory = 'Plumbing';
      } else if (catLower === 'electrical' || catLower === 'كهرباء' || catLower === 'كهربا') {
        normalizedCategory = 'Electrical';
      } else if (catLower === 'ac' || catLower === 'hvac' || catLower === 'تكييف' || catLower === 'مكيفات') {
        normalizedCategory = 'AC';
      }
    }

    const CATEGORY_CONFIG = {
      Plumbing: {
        titleAr: 'تقرير صيانة أعمال السباكة وشبكات المياه',
        titleEn: 'Plumbing & Water Systems Maintenance Report',
        sheetName: 'صيانة السباكة',
        filename: 'maintenance_plumbing_report',
        badgeText: 'أعمال السباكة والمياه',
        themeColor: '#0D9488', // Teal / Cyan
        lightBg: '#F0FDFA'
      },
      Electrical: {
        titleAr: 'تقرير صيانة الأعمال الكهربائية والإنارة',
        titleEn: 'Electrical & Lighting Maintenance Report',
        sheetName: 'صيانة الكهرباء',
        filename: 'maintenance_electrical_report',
        badgeText: 'أعمال الكهرباء والإنارة',
        themeColor: '#D97706', // Amber / Gold
        lightBg: '#FFFBEB'
      },
      AC: {
        titleAr: 'تقرير صيانة أجهزة التكييف والتبريد',
        titleEn: 'HVAC & Air Conditioning Maintenance Report',
        sheetName: 'صيانة التكييف',
        filename: 'maintenance_ac_report',
        badgeText: 'أجهزة التكييف والتبريد',
        themeColor: '#0284C7', // Sky Blue
        lightBg: '#F0F9FF'
      },
      ALL: {
        titleAr: 'تقرير وطلبات صيانة مرافق السكن الطلابي',
        titleEn: 'Comprehensive Facility Maintenance Tickets & Requests',
        sheetName: 'كافة طلبات الصيانة',
        filename: 'maintenance_comprehensive_report',
        badgeText: 'كافة التخصصات',
        themeColor: '#7B1113', // Maroon
        lightBg: '#F8FAFC'
      }
    };

    const activeConfig = normalizedCategory ? CATEGORY_CONFIG[normalizedCategory] : CATEGORY_CONFIG.ALL;
    const targetRows = normalizedCategory
      ? allRows.filter(item => item.category_type === normalizedCategory)
      : allRows;

    // Filter requests into intervals
    const now = new Date();
    const oneDay = 24 * 60 * 60 * 1000;

    const daily = [];
    const weekly = [];
    const monthly = [];
    const termInterval = [];

    targetRows.forEach(item => {
      const createdDate = new Date(item.created_at);
      const diffTime = Math.abs(now - createdDate);

      if (diffTime <= oneDay) {
        daily.push(item);
      }
      if (diffTime <= 7 * oneDay) {
        weekly.push(item);
      }
      if (diffTime <= 30 * oneDay) {
        monthly.push(item);
      }

      termInterval.push(item);
    });

    const electricalCount = allRows.filter(i => i.category_type === 'Electrical').length;
    const plumbingCount = allRows.filter(i => i.category_type === 'Plumbing').length;
    const acCount = allRows.filter(i => i.category_type === 'AC').length;
    const otherCount = allRows.filter(i => i.category_type === 'Other').length;

    const reportData = {
      intervals: {
        dailyCount: daily.length,
        weeklyCount: weekly.length,
        monthlyCount: monthly.length,
        termCount: termInterval.length,
        totalCount: targetRows.length,
        electricalCount,
        plumbingCount,
        acCount,
        otherCount,
        telegramCount: compRows.length,
        telegramACCount: acCount,
        telegramPlumbingCount: plumbingCount,
        telegramElectricalCount: electricalCount
      },
      details: {
        daily,
        weekly,
        monthly,
        all: targetRows
      }
    };

    // 3. EXCEL EXPORT FORMAT
    if (format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet(activeConfig.sheetName);
      sheet.views = [{ rightToLeft: true }];

      // Title Banner
      sheet.mergeCells('A1:I1');
      const titleCell = sheet.getCell('A1');
      titleCell.value = `${activeConfig.titleAr} - السكن الطلابي بجامعة نجران`;
      titleCell.font = { name: 'Arial', size: 15, bold: true, color: { argb: 'FFFFFF' } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: activeConfig.themeColor.replace('#', '') } };
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(1).height = 38;

      // Stats Summary
      sheet.addRow([]);
      if (normalizedCategory) {
        const pendingCount = targetRows.filter(r => r.status === 'Pending').length;
        const progressCount = targetRows.filter(r => r.status === 'In Progress' || r.status === 'Assigned').length;
        const resolvedCount = targetRows.filter(r => r.status === 'Resolved' || r.status === 'Completed').length;

        sheet.getCell('A3').value = 'إجمالي البلاغات:';
        sheet.getCell('B3').value = targetRows.length;
        sheet.getCell('C3').value = 'قيد الانتظار:';
        sheet.getCell('D3').value = pendingCount;
        sheet.getCell('E3').value = 'قيد المعالجة:';
        sheet.getCell('F3').value = progressCount;
        sheet.getCell('G3').value = 'المكتملة:';
        sheet.getCell('H3').value = resolvedCount;
      } else {
        sheet.getCell('A3').value = 'إجمالي البلاغات:';
        sheet.getCell('B3').value = allRows.length;
        sheet.getCell('C3').value = 'طلبات الكهرباء:';
        sheet.getCell('D3').value = electricalCount;
        sheet.getCell('E3').value = 'طلبات السباكة:';
        sheet.getCell('F3').value = plumbingCount;
        sheet.getCell('G3').value = 'طلبات التكييف:';
        sheet.getCell('H3').value = acCount;
      }
      ['A3', 'C3', 'E3', 'G3'].forEach(c => {
        sheet.getCell(c).font = { bold: true };
      });
      sheet.addRow([]);

      const headerRow = sheet.addRow([
        'رقم المعاملة',
        'تصنيف العطل',
        'المرفق / الأصل المتأثر',
        'المبنى / الموقع',
        'وصف المشكلة وعطل الصيانة',
        'حالة الطلب',
        'المُبلغ',
        'تاريخ الطلب',
        'المصدر'
      ]);
      headerRow.font = { bold: true, color: { argb: 'FFFFFF' } };
      headerRow.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: activeConfig.themeColor.replace('#', '') } };
        cell.alignment = { horizontal: 'center' };
        cell.border = { top: { style: 'thin' }, bottom: { style: 'medium' } };
      });

      targetRows.forEach(mr => {
        let categoryDisplay = mr.category_type === 'Electrical' ? 'كهرباء' :
          mr.category_type === 'Plumbing' ? 'سباكة' :
            mr.category_type === 'AC' ? 'تكييف' : 'أخرى';

        let locDisplay = mr.building_name || '—';
        if (mr.source === 'النظام') {
          if (mr.apartment_number) {
            locDisplay += ` / شقة ${mr.apartment_number}`;
          }
        } else {
          if (mr.room_number) {
            locDisplay += ` / غرفة ${mr.room_number}`;
          }
        }

        const added = sheet.addRow([
          mr.transaction_number,
          categoryDisplay,
          mr.asset_name && mr.asset_name !== '—' ? mr.asset_name : (mr.facility_type || 'مرفق'),
          locDisplay,
          mr.issue_description,
          mr.status === 'Pending' ? 'معلق' :
            mr.status === 'Assigned' ? 'تم التعيين' :
              mr.status === 'In Progress' ? 'قيد الإصلاح' :
                mr.status === 'Resolved' || mr.status === 'Completed' ? 'تم الحل' : mr.status,
          mr.reporter_name || '—',
          new Date(mr.created_at).toLocaleDateString('ar-SA'),
          mr.source
        ]);
        added.eachCell(c => {
          c.border = { bottom: { style: 'thin', color: { argb: 'E2E8F0' } } };
          c.alignment = { horizontal: 'center' };
        });
      });
      sheet.columns.forEach(col => col.width = 22);

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename=${activeConfig.filename}.xlsx`);
      await workbook.xlsx.write(res);
      return res.end();
    }

    // 4. PDF EXPORT FORMAT (Modern Tajawal font)
    if (format === 'pdf') {
      const doc = new PDFDocument({
        size: PDF_CONFIG.size,
        margins: PDF_CONFIG.margins
      });
      setupPdfFonts(doc);
      doc.font('Tajawal-Regular');

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=${activeConfig.filename}.pdf`);
      doc.pipe(res);

      const dateContext = `${new Date().getFullYear()} م / ١٤٤٧ هـ`;
      const prefix = normalizedCategory ? normalizedCategory.substring(0, 3).toUpperCase() : 'MNT';
      const reportId = `${prefix}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

      drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      doc.on('pageAdded', () => {
        drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      });

      // Title & Subtitle with Modern Typography
      doc.font('Tajawal-Bold').fillColor(activeConfig.themeColor).fontSize(14).text(bidi(activeConfig.titleAr), { align: 'center', features: ['rtla'] });
      doc.font('Tajawal-Regular').fontSize(9).fillColor('#64748B').text(activeConfig.titleEn, { align: 'center' });
      doc.moveDown(0.7);

      let currentY = doc.y;

      if (normalizedCategory) {
        const pendingCount = targetRows.filter(r => r.status === 'Pending').length;
        const progressCount = targetRows.filter(r => r.status === 'In Progress' || r.status === 'Assigned').length;
        const resolvedCount = targetRows.filter(r => r.status === 'Resolved' || r.status === 'Completed').length;

        doc.rect(40, currentY, 515, 60).fill(activeConfig.lightBg).stroke(activeConfig.themeColor);
        doc.rect(40, currentY, 515, 20).fill(activeConfig.themeColor);
        doc.font('Tajawal-Bold').fillColor('#FFFFFF').fontSize(9.5).text(bidi(`ملخص مؤشرات ${activeConfig.badgeText}:`), 50, currentY + 5, { align: 'right', features: ['rtla'], width: 495 });

        doc.font('Tajawal-Regular').fillColor('#1E293B').fontSize(9);
        doc.text(bidi(`• إجمالي البلاغات المسجلة: ${targetRows.length}`), 55, currentY + 26, { align: 'right', features: ['rtla'], width: 220 });
        doc.text(bidi(`• بلاغات قيد الانتظار: ${pendingCount}`), 55, currentY + 42, { align: 'right', features: ['rtla'], width: 220 });
        doc.text(bidi(`• جاري العمل / تم التعيين: ${progressCount}`), 300, currentY + 26, { align: 'right', features: ['rtla'], width: 240 });
        doc.text(bidi(`• البلاغات المنجزة / تم الحل: ${resolvedCount}`), 300, currentY + 42, { align: 'right', features: ['rtla'], width: 240 });

        currentY += 75;
      } else {
        doc.rect(40, currentY, 515, 75).fill('#F8FAFC').stroke('#7B1113');
        doc.rect(40, currentY, 515, 22).fill('#7B1113');
        doc.font('Tajawal-Bold').fillColor('#FFFFFF').fontSize(9.5).text(bidi('ملخص مؤشرات طلبات الصيانة حسب التخصص:'), 50, currentY + 6, { align: 'right', features: ['rtla'], width: 495 });

        doc.font('Tajawal-Regular').fillColor('#1E293B').fontSize(9);
        doc.text(bidi(`• طلبات الكهرباء والإنارة: ${electricalCount}`), 55, currentY + 30, { align: 'right', features: ['rtla'], width: 220 });
        doc.text(bidi(`• طلبات السباكة والمياه: ${plumbingCount}`), 55, currentY + 46, { align: 'right', features: ['rtla'], width: 220 });
        doc.text(bidi(`• طلبات التكييف والتبريد: ${acCount}`), 55, currentY + 60, { align: 'right', features: ['rtla'], width: 220 });

        doc.text(bidi(`• طلبات صيانة أخرى: ${otherCount}`), 300, currentY + 30, { align: 'right', features: ['rtla'], width: 240 });
        doc.text(bidi(`• إجمالي الطلبات والبلاغات: ${allRows.length}`), 300, currentY + 46, { align: 'right', features: ['rtla'], width: 240 });

        currentY += 90;
      }

      // Render Table Header Helper
      const renderTableHeader = (yPos) => {
        doc.rect(40, yPos, 515, 22).fill(activeConfig.themeColor);
        doc.font('Tajawal-Bold').fillColor('#FFFFFF').fontSize(8.5);
        doc.text(bidi('رقم المعاملة'), 45, yPos + 6, { width: 75, align: 'right', features: ['rtla'] });
        doc.text(bidi('التصنيف'), 120, yPos + 6, { width: 55, align: 'right', features: ['rtla'] });
        doc.text(bidi('الأصل / المرفق'), 175, yPos + 6, { width: 95, align: 'right', features: ['rtla'] });
        doc.text(bidi('وصف العطل'), 270, yPos + 6, { width: 145, align: 'right', features: ['rtla'] });
        doc.text(bidi('الموقع'), 415, yPos + 6, { width: 75, align: 'right', features: ['rtla'] });
        doc.text(bidi('الحالة'), 490, yPos + 6, { width: 60, align: 'center', features: ['rtla'] });
      };

      renderTableHeader(currentY);
      currentY += 22;

      targetRows.forEach((mr, idx) => {
        if (currentY > 720) {
          doc.addPage();
          currentY = 150;
          renderTableHeader(currentY);
          currentY += 22;
        }

        if (idx % 2 === 0) {
          doc.rect(40, currentY, 515, 22).fill('#F8FAFC');
        } else {
          doc.rect(40, currentY, 515, 22).fill('#FFFFFF');
        }

        doc.lineWidth(0.5).strokeColor('#E2E8F0').rect(40, currentY, 515, 22).stroke();

        let categoryAr = mr.category_type === 'Electrical' ? 'كهرباء' :
          mr.category_type === 'Plumbing' ? 'سباكة' :
            mr.category_type === 'AC' ? 'تكييف' : 'أخرى';

        let assetDisplay = mr.asset_name && mr.asset_name !== '—'
          ? mr.asset_name
          : (mr.facility_type === 'Kitchen' ? 'مطبخ مشترك' : mr.facility_type === 'Bathroom' ? 'حمام مشترك' : mr.facility_type || 'مرفق');

        let locDisplay = mr.building_name || 'المبنى الرئيسي';
        if (mr.source === 'النظام') {
          if (mr.apartment_number) locDisplay += ` / شقة ${mr.apartment_number}`;
        } else {
          if (mr.room_number) locDisplay += ` / غرفة ${mr.room_number}`;
        }

        const statusAr = mr.status === 'Pending' ? 'معلق' :
          mr.status === 'Assigned' ? 'تم التعيين' :
            mr.status === 'In Progress' ? 'قيد الإصلاح' :
              mr.status === 'Resolved' || mr.status === 'Completed' ? 'تم الحل' : mr.status;

        const issueText = (mr.issue_description || '').replace(/[\r\n]+/g, ' ').substring(0, 34);

        doc.font('Tajawal-Regular').fillColor('#0F172A').fontSize(8);
        doc.text(mr.transaction_number, 45, currentY + 6, { width: 75, align: 'right' });
        doc.text(bidi(categoryAr), 120, currentY + 6, { width: 55, align: 'right', features: ['rtla'] });
        doc.text(bidi(assetDisplay), 175, currentY + 6, { width: 95, align: 'right', features: ['rtla'] });
        doc.text(bidi(issueText), 270, currentY + 6, { width: 145, align: 'right', features: ['rtla'] });
        doc.text(bidi(locDisplay), 415, currentY + 6, { width: 75, align: 'right', features: ['rtla'] });

        if (mr.status === 'Pending') {
          doc.fillColor('#D97706');
        } else if (mr.status === 'In Progress') {
          doc.fillColor('#2563EB');
        } else {
          doc.fillColor('#059669');
        }
        doc.font('Tajawal-Bold').text(bidi(statusAr), 490, currentY + 6, { width: 60, align: 'center', features: ['rtla'] });

        currentY += 22;
      });

      doc.end();
      return;
    }

    return res.json({ success: true, data: reportData });

  } catch (err) {
    next(err);
  }
};

const getBehavioralReport = async (req, res, next) => {
  try {
    const { format } = req.query;

    // 1. Fetch count stats
    const statsSql = `
      SELECT 
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE status = 'Submitted') AS submitted_count,
          COUNT(*) FILTER (WHERE status = 'Reviewed') AS reviewed_count,
          COUNT(*) FILTER (WHERE status = 'Closed') AS closed_count
      FROM tbl_violations
    `;
    const { rows: statsRows } = await query(statsSql);
    const summary = statsRows[0];

    // 2. Fetch frequent building locations
    const buildingSql = `
      SELECT building_number, COUNT(*) as violation_count
      FROM tbl_violations
      WHERE building_number IS NOT NULL
      GROUP BY building_number
      ORDER BY violation_count DESC
    `;
    const { rows: buildingRows } = await query(buildingSql);

    // 3. Fetch frequent apartment locations
    const apartmentSql = `
      SELECT building_number, apartment_number, COUNT(*) as violation_count
      FROM tbl_violations
      GROUP BY building_number, apartment_number
      ORDER BY violation_count DESC
      LIMIT 10
    `;
    const { rows: apartmentRows } = await query(apartmentSql);

    // 4. Fetch recent raw list of violations
    const violationsListSql = `
      SELECT v.*, s.full_name AS student_name, s.university_id, COALESCE(u.full_name, 'مشرف سابق') AS reporter_name
      FROM tbl_violations v
      JOIN tbl_students s ON v.student_id = s.student_id
      LEFT JOIN tbl_users u ON v.reported_by = u.user_id
      ORDER BY v.created_at DESC
    `;
    const { rows: listRows } = await query(violationsListSql);

    const reportData = {
      summary: {
        total: parseInt(summary.total || 0, 10),
        submitted: parseInt(summary.submitted_count || 0, 10),
        reviewed: parseInt(summary.reviewed_count || 0, 10),
        closed: parseInt(summary.closed_count || 0, 10)
      },
      topBuildings: buildingRows.map(r => ({
        building_number: r.building_number,
        count: parseInt(r.violation_count, 10)
      })),
      topApartments: apartmentRows.map(r => ({
        building_number: r.building_number,
        apartment_number: r.apartment_number,
        count: parseInt(r.violation_count, 10)
      })),
      details: listRows
    };

    // 5. EXCEL FORMAT
    if (format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Disciplinary Report');
      sheet.views = [{ rightToLeft: true }];

      // Title Block
      sheet.mergeCells('A1:G1');
      const titleCell = sheet.getCell('A1');
      titleCell.value = 'تقرير المخالفات السلوكية والانضباطية بالسكن';
      titleCell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FFFFFF' } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '7B1113' } }; // Dark Red branding color
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(1).height = 40;

      // Summary
      sheet.addRow([]);
      sheet.addRow(['إجمالي البلاغات المقدمة:', reportData.summary.total, 'قيد الدراسة:', reportData.summary.submitted, 'تمت مراجعتها:', reportData.summary.reviewed, 'مغلقة / تمت تسويتها:', reportData.summary.closed]).font = { bold: true };
      sheet.addRow([]);

      // Headers
      const headerRow = sheet.addRow(['رقم المعاملة', 'اسم الطالب', 'الرقم الجامعي', 'المبنى / الغرفة / الشقة', 'تفاصيل المخالفة المسلكية', 'المشرف المبلغ', 'حالة الطلب']);
      headerRow.font = { bold: true, color: { argb: 'FFFFFF' } };
      headerRow.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '9F1D22' } };
        cell.border = { top: { style: 'thin' }, bottom: { style: 'medium' } };
        cell.alignment = { horizontal: 'center' };
      });

      // Data Rows
      listRows.forEach(row => {
        const added = sheet.addRow([
          row.transaction_number,
          row.student_name,
          row.university_id || '—',
          `مبنى ${row.building_number || '—'} / شقة ${row.apartment_number || '—'} / غرفة ${row.room_number || '—'}`,
          row.violation_details,
          row.reporter_name,
          row.status
        ]);
        added.eachCell(c => {
          c.border = { bottom: { style: 'thin', color: { argb: 'D9D9D9' } } };
          c.alignment = { horizontal: 'center' };
        });
      });

      sheet.columns.forEach(col => col.width = 20);

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename=disciplinary_report.xlsx');
      await workbook.xlsx.write(res);
      return res.end();
    }

    // 6. PDF FORMAT
    if (format === 'pdf') {
      const doc = new PDFDocument({
        size: PDF_CONFIG.size,
        margins: PDF_CONFIG.margins
      });
      setupPdfFonts(doc);
      doc.font('Tajawal-Regular');

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename=disciplinary_report.pdf');
      doc.pipe(res);

      const dateContext = `${new Date().getFullYear()} م / ١٤٤٧ هـ`;
      const reportId = `DIS-RST-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

      drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      doc.on('pageAdded', () => {
        drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
      });

      // Title & Header inside safe zone
      doc.font('Amiri-Bold').fillColor('#7B1113').fontSize(14).text(bidi('تقرير المخالفات السلوكية والانضباطية العام'), { align: 'center' });
      doc.font('Amiri-Regular').fontSize(11).fillColor('#666666').text('Dormitory Disciplinary Violations Report', { align: 'center' });
      doc.moveDown(1);

      // Summary Stats Box
      let currentY = doc.y;
      doc.font('Amiri-Regular').fillColor('#000000').fontSize(11);
      doc.rect(40, currentY, 515, 65).fill('#F9F2F2').stroke('#9F1D22');
      doc.font('Amiri-Bold').fillColor('#7B1113').text(bidi('ملخص المؤشرات المسلكية والرقابية (Behavioral Metrics Summary)'), 55, currentY + 10);
      doc.font('Amiri-Regular').fillColor('#000000').fontSize(9)
        .text(bidi(`إجمالي المخالفات المسجلة: ${reportData.summary.total}`), 55, currentY + 30)
        .text(bidi(`قيد المتابعة والدراسة: ${reportData.summary.submitted}`), 55, currentY + 45)
        .text(bidi(`تمت مراجعتها واعتمادها: ${reportData.summary.reviewed}`), 300, currentY + 30)
        .text(bidi(`مغلقة / تمت تسويتها: ${reportData.summary.closed}`), 300, currentY + 45);

      currentY += 85;

      // List recent violations
      doc.font('Amiri-Bold').fontSize(11).fillColor('#7B1113').text(bidi('سجل المخالفات المسلكية التفصيلي (Disciplinary Records Logs):'), 40, currentY);
      currentY += 20;

      listRows.slice(0, 15).forEach((row, idx) => {
        if (currentY > 710) {
          doc.addPage();
          currentY = 150; // starts below header

          doc.font('Amiri-Bold').fontSize(11).fillColor('#7B1113').text(bidi('سجل المخالفات المسلكية التفصيلي (تتمة):'), 40, currentY);
          currentY += 20;
        }

        // Card background
        doc.rect(40, currentY, 515, 30).fill('#FDFDFD').stroke('#E8E8E8');
        doc.fillColor('#000000');

        doc.font('Amiri-Regular').fontSize(8)
          .text(row.transaction_number, 45, currentY + 6, { width: 90, align: 'right' })
          .text(bidi(`اسم الطالب: ${row.student_name} (${row.university_id || '—'})`), 140, currentY + 6, { width: 180, align: 'right' })
          .text(bidi(`الموقع: مبنى ${row.building_number} / شقة ${row.apartment_number} / غ ${row.room_number}`), 325, currentY + 6, { width: 140, align: 'right' })
          .text(bidi(row.status === 'Submitted' ? 'قيد الدراسة' : row.status === 'Reviewed' ? 'معتمد' : 'مغلق'), 470, currentY + 6, { width: 80, align: 'center' })
          .text(bidi(`تفاصيل: ${row.violation_details.substring(0, 75)}...`), 45, currentY + 18, { width: 505, align: 'right', color: '#666666' });

        currentY += 35;
      });

      doc.end();
      return;
    }

    return res.json({ success: true, data: reportData });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/reports/attendance ─────────────────────────
const getAttendanceReport = async (req, res, next) => {
  try {
    const date = req.query.date || new Date().toISOString().split('T')[0];

    const sql = `
      SELECT 
          da.attendance_id,
          da.attendance_date,
          da.check_in_time,
          da.check_out_time,
          da.status,
          s.staff_id,
          s.full_name AS staff_name,
          s.phone AS staff_phone,
          t.team_id,
          t.team_name,
          sh.shift_name,
          sh.start_time,
          sh.end_time
      FROM tbl_daily_attendance da
      JOIN tbl_staff_members s ON da.staff_id = s.staff_id
      LEFT JOIN tbl_teams t ON s.team_id = t.team_id
      LEFT JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
      WHERE da.attendance_date = $1
      ORDER BY t.team_name NULLS LAST, s.full_name
    `;
    const { rows } = await query(sql, [date]);

    // Group by team
    const teamsMap = {};
    rows.forEach(r => {
      const teamName = r.team_name || 'كادر مستقل / Unassigned Staff';
      if (!teamsMap[teamName]) {
        teamsMap[teamName] = [];
      }
      teamsMap[teamName].push(r);
    });

    const summary = {
      total: rows.length,
      present: rows.filter(r => r.status === 'Present').length,
      absent: rows.filter(r => r.status === 'Absent').length,
      late: rows.filter(r => r.status === 'Late').length
    };

    const { format } = req.query;

    // Excel Export Format
    if (format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Attendance Report');
      sheet.views = [{ rightToLeft: true }];

      // Title block
      sheet.mergeCells('A1:G1');
      const titleCell = sheet.getCell('A1');
      titleCell.value = `تقرير الحضور والانصراف اليومي لكادر السكن - تاريخ ${date}`;
      titleCell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FFFFFF' } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '7B1113' } }; // Dark Red
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(1).height = 40;

      sheet.addRow([]);
      sheet.addRow(['إجمالي الكادر:', summary.total, 'حاضر:', summary.present, 'متأخر:', summary.late, 'غائب:', summary.absent]).font = { bold: true };
      sheet.addRow([]);

      const headerRow = sheet.addRow(['اسم الموظف', 'رقم الهاتف', 'المجموعة / الفريق', 'الفترة (Shift)', 'وقت تسجيل الحضور', 'وقت تسجيل الانصراف', 'الحالة']);
      headerRow.font = { bold: true, color: { argb: 'FFFFFF' } };
      headerRow.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '9F1D22' } };
        cell.border = { top: { style: 'thin' }, bottom: { style: 'medium' } };
        cell.alignment = { horizontal: 'center' };
      });

      rows.forEach(staff => {
        const shiftStr = staff.start_time && staff.end_time
          ? `${staff.start_time.substring(0, 5)} - ${staff.end_time.substring(0, 5)}`
          : 'غير محدد';

        const inStr = staff.check_in_time
          ? new Date(staff.check_in_time).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit', hour12: false })
          : '—';

        const outStr = staff.check_out_time
          ? new Date(staff.check_out_time).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit', hour12: false })
          : '—';

        let statusAr = 'غائب';
        if (staff.status === 'Present') statusAr = 'حاضر';
        else if (staff.status === 'Late') statusAr = 'متأخر';

        const added = sheet.addRow([
          staff.staff_name,
          staff.staff_phone || '—',
          staff.team_name || 'كادر مستقل',
          shiftStr,
          inStr,
          outStr,
          statusAr
        ]);

        added.eachCell(c => {
          c.border = { bottom: { style: 'thin', color: { argb: 'D9D9D9' } } };
          c.alignment = { horizontal: 'center' };
        });
      });

      sheet.columns.forEach(col => col.width = 20);

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename=attendance_report_${date}.xlsx`);
      await workbook.xlsx.write(res);
      return res.end();
    }

    // Compile PDF
    const doc = new PDFDocument({
      size: PDF_CONFIG.size,
      margins: PDF_CONFIG.margins
    });
    setupPdfFonts(doc);
    doc.font('Tajawal-Regular');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=attendance_report_${date}.pdf`);
    doc.pipe(res);

    const reportId = `ATT-${date.replace(/-/g, '')}`;
    const dateContext = `${date} م / ١٤٤٧ هـ`;

    drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
    doc.on('pageAdded', () => {
      drawHeaderAndFooter(doc, reportId, dateContext, 'لا يوجد');
    });

    // Title & Header inside safe region
    doc.font('Amiri-Bold').fillColor('#7B1113').fontSize(14).text(bidi('تقرير الحضور والانضباط اليومي للكادر'), { align: 'center' });
    doc.font('Amiri-Regular').fontSize(11).fillColor('#666666').text('Staff Daily Roster Attendance Report', { align: 'center' });
    doc.moveDown(1);

    // KPI Summary Box
    let currentY = doc.y;
    doc.font('Amiri-Regular').fillColor('#000000').fontSize(11);
    doc.rect(40, currentY, 515, 60).fill('#F9F2F2').stroke('#9F1D22');

    doc.font('Amiri-Bold').fillColor('#7B1113').fontSize(11).text(bidi('ملخص المؤشرات اليومية الحية (Roster Attendance Summary)'), 55, currentY + 10);
    doc.font('Amiri-Regular').fillColor('#000000').fontSize(9)
      .text(bidi(`إجمالي الكادر (Total Staff): ${summary.total}`), 55, currentY + 30)
      .text(bidi(`حاضر (Present): ${summary.present}`), 185, currentY + 30)
      .text(bidi(`متأخر (Late): ${summary.late}`), 300, currentY + 30)
      .text(bidi(`غائب (Absent): ${summary.absent}`), 425, currentY + 30);

    currentY += 80;

    // Render grouped teams checklist
    doc.font('Amiri-Bold').fontSize(11).fillColor('#7B1113').text(bidi('بيانات حضور المجموعات والفرق (Team-based Daily Roster):'), 40, currentY);
    currentY += 20;

    Object.keys(teamsMap).forEach((teamName) => {
      const teamStaff = teamsMap[teamName];

      // Page break check
      if (currentY > 720) {
        doc.addPage();
        currentY = 150; // starts below header
      }

      // Team Header Block
      doc.rect(40, currentY, 515, 20).fill('#F0F0F0');
      doc.font('Amiri-Bold').fillColor('#7B1113').fontSize(9).text(bidi(`الفريق: ${teamName} (${teamStaff.length} موظفين)`), 45, currentY + 5);
      currentY += 25;

      // Table Header
      doc.font('Amiri-Bold').fillColor('#333333').fontSize(8);
      doc.text(bidi('اسم الموظف (Staff Name)'), 45, currentY);
      doc.text(bidi('ساعات الدوام (Shift)'), 190, currentY);
      doc.text(bidi('حضور (Check-In)'), 320, currentY);
      doc.text(bidi('انصراف (Check-Out)'), 410, currentY);
      doc.text(bidi('الحالة (Status)'), 500, currentY);

      doc.moveTo(40, currentY + 10).lineTo(555, currentY + 10).stroke('#D0D0D0');
      currentY += 15;

      // Staff rows
      teamStaff.forEach((staff) => {
        if (currentY > 740) {
          doc.addPage();
          currentY = 150; // starts below header

          // Reprint table headers on new page
          doc.rect(40, currentY, 515, 20).fill('#F0F0F0');
          doc.font('Amiri-Bold').fillColor('#7B1113').fontSize(9).text(bidi(`الفريق: ${teamName} (تتمة)`), 45, currentY + 5);
          currentY += 25;
          doc.font('Amiri-Bold').fillColor('#333333').fontSize(8);
          doc.text(bidi('اسم الموظف (Staff Name)'), 45, currentY);
          doc.text(bidi('ساعات الدوام (Shift)'), 190, currentY);
          doc.text(bidi('حضور (Check-In)'), 320, currentY);
          doc.text(bidi('انصراف (Check-Out)'), 410, currentY);
          doc.text(bidi('الحالة (Status)'), 500, currentY);
          doc.moveTo(40, currentY + 10).lineTo(555, currentY + 10).stroke('#D0D0D0');
          currentY += 15;
        }

        const shiftStr = staff.start_time && staff.end_time
          ? `${staff.start_time.substring(0, 5)} - ${staff.end_time.substring(0, 5)}`
          : 'غير محدد';

        const inStr = staff.check_in_time
          ? new Date(staff.check_in_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
          : '—';

        const outStr = staff.check_out_time
          ? new Date(staff.check_out_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
          : '—';

        doc.font('Amiri-Regular').fillColor('#000000').fontSize(8);
        doc.text(bidi(staff.staff_name), 45, currentY);
        doc.text(bidi(shiftStr), 190, currentY);
        doc.text(bidi(inStr), 320, currentY);
        doc.text(bidi(outStr), 410, currentY);

        // Color code status
        if (staff.status === 'Present') {
          doc.fillColor('#10B981').text(staff.status, 500, currentY); // Green
        } else if (staff.status === 'Late') {
          doc.fillColor('#F59E0B').text(staff.status, 500, currentY); // Amber
        } else {
          doc.fillColor('#EF4444').text(staff.status, 500, currentY); // Red
        }

        doc.moveTo(40, currentY + 10).lineTo(555, currentY + 10).stroke('#EFEFEF');
        currentY += 16;
      });

      currentY += 10; // Spacing after team
    });

    // Signature Area
    if (currentY > 650) {
      doc.addPage();
      currentY = 150; // starts below header
    }
    currentY += 30;
    doc.moveTo(40, currentY).lineTo(555, currentY).stroke('#7B1113');
    currentY += 15;
    doc.fillColor('#777777').fontSize(8)
      .text(bidi('نظام إدارة حضور وانضباط الكادر البشري الذكي بجامعة نجران - مستند رسمي معتمد وموثق إلكترونياً.'), 40, currentY, { align: 'center' });

    doc.end();
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getFinancialReport,
  getStudentsReport,
  getMaintenanceReport,
  getFurnitureReport,
  getBehavioralReport,
  getAttendanceReport
};
