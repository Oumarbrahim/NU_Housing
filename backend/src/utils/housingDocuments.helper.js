/**
 * housingDocuments.helper.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Institutional PDF generation for Najran University Student Housing:
 *  1. Admission & Undertaking Agreement Form (نموذج القبول والتعهد بالإسكان الطلابي)
 *  2. Custody & Assets Handover Form (نموذج استلام العهدة في الإسكان الطلابي)
 * ─────────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');
const PDFDoc = require('pdfkit');
const { query } = require('../config/database');

const { cleanArabicText } = require('./arabicHelper');

const tajawalRegular = path.resolve(__dirname, '..', 'assets', 'fonts', 'Tajawal-Regular.ttf');
const tajawalBold = path.resolve(__dirname, '..', 'assets', 'fonts', 'Tajawal-Bold.ttf');
const amiriRegular = path.resolve(__dirname, '..', 'assets', 'fonts', 'Amiri-Regular.ttf');
const amiriBold = path.resolve(__dirname, '..', 'assets', 'fonts', 'Amiri-Bold.ttf');

const fontRegular = fs.existsSync(tajawalRegular) ? tajawalRegular : amiriRegular;
const fontBold = fs.existsSync(tajawalBold) ? tajawalBold : amiriBold;
const logoPath = path.resolve(__dirname, '..', 'assets', 'logo.png');

const toArabicDigits = (num) => String(num).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

/**
 * Format Hijri date cleanly without invisible directional control marks (\u200f)
 */
const formatHijriDate = (date = new Date()) => {
  try {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return '١٤٤٧/٠٧/١٥ هـ';

    const parts = new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);

    const year = parts.find(p => p.type === 'year')?.value || '1447';
    const month = parts.find(p => p.type === 'month')?.value || '07';
    const day = parts.find(p => p.type === 'day')?.value || '15';

    return `${toArabicDigits(year)}/${toArabicDigits(month)}/${toArabicDigits(day)} هـ`;
  } catch {
    return '١٤٤٧/٠٧/١٥ هـ';
  }
};

/**
 * Format Arabic floor label
 */
const formatFloorName = (floorNum) => {
  if (floorNum === 0 || floorNum === '0' || String(floorNum).toLowerCase().includes('ground') || String(floorNum).includes('أرضي')) {
    return 'الدور الأرضي';
  }
  const f = parseInt(floorNum, 10);
  if (f === 1) return 'الدور الأول';
  if (f === 2) return 'الدور الثاني';
  if (f === 3) return 'الدور الثالث';
  if (f === 4) return 'الدور الرابع';
  if (f === 5) return 'الدور الخامس';
  return floorNum ? `الدور ${floorNum}` : '—';
};

/**
 * Draw official Najran University letterhead header
 */
const drawOfficialHeader = (doc, transId, hijriDateStr) => {
  // Top right institutional text (Arabic)
  doc.font('Amiri-Bold').fontSize(10).fillColor('#000000');
  doc.text('المملكة العربية السعودية', 390, 28, { align: 'right', features: ['rtla'], width: 165 });
  doc.text('وزارة التعليم', 390, 42, { align: 'right', features: ['rtla'], width: 165 });
  doc.text('جامعة نجران', 390, 56, { align: 'right', features: ['rtla'], width: 165 });
  doc.text('عمادة شؤون الطلاب', 390, 70, { align: 'right', features: ['rtla'], width: 165 });
  doc.text('إدارة الإسكان الطلابي', 390, 84, { align: 'right', features: ['rtla'], width: 165 });

  // Center university logo
  if (fs.existsSync(logoPath)) {
    doc.image(logoPath, 265, 22, { width: 65 });
  }

  // Top left metadata
  doc.font('Tajawal-Bold').fontSize(9).fillColor('#000000');
  doc.text(cleanArabicText(transId || '—'), 40, 36, { align: 'left', width: 160 });
  doc.text('الرقم:', 40, 36, { align: 'right', features: ['rtla'], width: 160 });

  doc.text(cleanArabicText(hijriDateStr || formatHijriDate()), 40, 54, { align: 'left', width: 160 });
  doc.text('التاريخ:', 40, 54, { align: 'right', features: ['rtla'], width: 160 });

  doc.text('لا يوجد', 40, 72, { align: 'left', features: ['rtla'], width: 160 });
  doc.text('المرفقات:', 40, 72, { align: 'right', features: ['rtla'], width: 160 });
};

/**
 * Draw official Najran University letterhead footer
 */
const drawOfficialFooter = (doc) => {
  doc.moveTo(40, 804).lineTo(555, 804).strokeColor('#000000').lineWidth(0.8).stroke();
  doc.font('Amiri-Bold').fontSize(10).fillColor('#333333');
  doc.text('تعليمنا يُحقق الرؤية', 40, 796, { align: 'center', features: ['rtla'], width: 515 });

  doc.font('Amiri-Regular').fontSize(8).fillColor('#444444');
  doc.text('الفاكس: ٠١٧ - ٥٤١٧٦٦٤', 40, 814, { align: 'right', features: ['rtla'], width: 150 });
  doc.text('تويتر: @Najran_Univers', 200, 814, { align: 'center', width: 195 });
  doc.text('www.nu.edu.sa', 405, 814, { align: 'left', width: 150 });
  doc.text('الموقع الإلكتروني:', 405, 814, { align: 'right', features: ['rtla'], width: 150 });
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Document 1: نموذج القبول في الإسكان الطلابي
 * ─────────────────────────────────────────────────────────────────────────────
 */
const generateAdmissionAgreementPDF = async (studentData) => {
  return new Promise((resolve, reject) => {
    try {
      const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
      if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

      const fileName = `admission_doc_${studentData.student_id}.pdf`;
      const filePath = path.join(uploadsDir, fileName);

      const doc = new PDFDoc({ size: 'A4', margin: 0 });
      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      doc.registerFont('Tajawal-Regular', fontRegular);
      doc.registerFont('Tajawal-Bold', fontBold);
      doc.registerFont('Amiri-Regular', fontRegular);
      doc.registerFont('Amiri-Bold', fontBold);
      doc.font('Tajawal-Regular');

      const transId = `ADM-${studentData.university_id || studentData.student_id}`;
      const hijriDate = formatHijriDate(studentData.check_in_date);

      drawOfficialHeader(doc, transId, hijriDate);

      // Outer Box
      const boxX = 40;
      const boxY = 106;
      const boxW = 515;
      const boxH = 680;
      doc.rect(boxX, boxY, boxW, boxH).lineWidth(1).strokeColor('#000000').stroke();

      // Form Title
      doc.font('Amiri-Bold').fontSize(12.5).fillColor('#000000');
      const admissionTitle = studentData.activeSemester
        ? `نموذج القبول في الإسكان الطلابي لـ${studentData.activeSemester} للعام الدراسي ${studentData.activeYear}`
        : 'نموذج القبول في الإسكان الطلابي';
      doc.text(admissionTitle, boxX, boxY + 14, {
        align: 'center',
        features: ['rtla'],
        width: boxW
      });

      // Underline title
      doc.moveTo(boxX + 45, boxY + 34).lineTo(boxX + boxW - 45, boxY + 34).strokeColor('#000000').lineWidth(1).stroke();

      // Student statement line
      doc.font('Amiri-Bold').fontSize(11).fillColor('#000000');
      const introText = `أتعهد أنا الطالب /  ${studentData.full_name || '....................................'}   بالالتزام بالآتي:`;
      doc.text(introText, boxX + 15, boxY + 45, { align: 'right', features: ['rtla'], width: boxW - 30 });

      // Clauses list matching official paper
      const clauses = [
        'أتعهد بالتقيد بكافة لوائح وأنظمة الإسكان الطلابي.',
        'أتعهد بتسديد رسوم ومستحقات سكني بالإسكان الطلابي.',
        'أتعهد بأن لدي مواد دراسية عملية يتطلب حضوري في الكلية لدراستها خلال هذا الفصل، وفي حال حذفي لها أتعهد بالخروج من الإسكان الطلابي.',
        'أتعهد بالتعاون مع وحدة الإشراف بالإسكان الطلابي فيما يخص الامور المتعلقة بالإسكان.',
        'أتعهد بعدم السماح لأي شخص من خارج السكن بدخول غرفتي أو المبيت فيها أو التجمع داخل الغرفة.',
        'أتعهد بالمحافظة على أثاث الغرفة وكافة محتوياتها من (سرير- طاولات ومكاتب- دواليب- كراسي- كمدينة- ثلاجة- مراتب ... الخ).',
        'أتعهد بالمحافظة على الهدوء في الغرفة وأروقة الإسكان الطلابي.',
        'أتعهد على نظافة غرفتي أول بأول وعدم تراكم الأوساخ فيها.',
        'أتعهد على عدم العبث بأجهزة ومحتويات المطبخ، والمحافظة على نظافته اول بأول في حال قيامي بالطبخ فيه.',
        'أتعهد بعدم إدخالي أي من المواد المحظور دخولها إلى مباني الإسكان الطلابي مثل (شاشات التلفاز وملحقاتها- البلايستيشن- الشيشة والمعسل- الدخان ... الخ).',
        'أتعهد بالقيام بإخلاء طرفي من الإسكان الطلابي وتسليم المفتاح وأخذ جميع أغراضي الشخصية فور انتهائي من الاختبارات النهائية في نهاية الفصل الحالي أو في حال اعتذاري عن فصل او حذفي للفصل أو انسحابي من الجامعة لأي سبب كان، وفي حالة تأخري يحق لإدارة الإسكان الطلابي إتلاف جميع ما بداخل الغرفة من متعلقات شخصية ونحوه وإيقاف خدماتي التعليمية في الجامعة من إيقاف للجدول الدراسي وطباعة شهادة التخرج حسب النظام المتبع للإدارة.'
      ];

      let currY = boxY + 70;
      doc.font('Amiri-Regular').fontSize(9.5).fillColor('#000000');

      clauses.forEach((cl) => {
        const bullet = '- ';
        doc.text(bullet + cl, boxX + 15, currY, {
          align: 'right',
          features: ['rtla'],
          width: boxW - 30,
          lineGap: 1.5
        });
        const textH = doc.heightOfString(bullet + cl, { width: boxW - 30, lineGap: 1.5 });
        currY += textH + 5;
      });

      // Warning shaded box
      const warnY = currY + 6;
      const warnText = '❖ وفي حال مخالفتي لأي لائحة أو أي بند من البنود المذكورة يحق لوحدة الإشراف بالإسكان الطلابي، أو إدارة الإسكان الطلابي، أو عمادة شؤون الطلاب باتخاذ أي اجراء أو عقاب مناسب لي، وفي حال قيامي بتلف أي من الأثاث و الأجهزة الكهربائية أو العبث بالمرافق العامة فإنني أتعهد بتصليحها وتسليمها مثل ما كان، وفي حال رفضي يحق لوحدة الإشراف إخلاء طرفي ومطالبتي بقيمة إصلاح الأضرار، وتقييم الأضرار ورفعها للمجلس التأديبي بالجامعة. وعلى ذلك أوقع.';

      const warnBoxH = 68;
      doc.rect(boxX + 10, warnY, boxW - 20, warnBoxH).fillAndStroke('#F1F3F5', '#888888');

      doc.font('Amiri-Bold').fontSize(8.5).fillColor('#111111');
      doc.text(warnText, boxX + 18, warnY + 8, {
        align: 'right',
        features: ['rtla'],
        width: boxW - 36,
        lineGap: 3
      });

      // Signatures row
      const sigY = boxY + boxH - 65;
      doc.font('Amiri-Bold').fontSize(10).fillColor('#000000');

      doc.text(studentData.full_name || '....................................', boxX + 250, sigY, { align: 'left', features: ['rtla'], width: 170 });
      doc.text('الاسم /', boxX + 250, sigY, { align: 'right', features: ['rtla'], width: 250 });

      doc.text(studentData.university_id || '—', boxX + 20, sigY, { align: 'left', width: 140 });
      doc.text('الرقم الجامعي:', boxX + 20, sigY, { align: 'right', features: ['rtla'], width: 220 });

      const sigY2 = sigY + 30;
      doc.text(hijriDate, boxX + 20, sigY2, { align: 'left', width: 140 });
      doc.text('التاريخ:', boxX + 20, sigY2, { align: 'right', features: ['rtla'], width: 220 });

      doc.text('........................................', boxX + 250, sigY2, { align: 'left', width: 170 });
      doc.text('التوقيع /', boxX + 250, sigY2, { align: 'right', features: ['rtla'], width: 250 });

      drawOfficialFooter(doc);
      doc.end();

      stream.on('finish', () => resolve(fileName));
      stream.on('error', (err) => reject(err));
    } catch (err) {
      reject(err);
    }
  });
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Document 2: نموذج استلام العهدة في الإسكان الطلابي
 * ─────────────────────────────────────────────────────────────────────────────
 */
const generateCustodyHandoverPDF = async (studentData) => {
  return new Promise((resolve, reject) => {
    try {
      const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
      if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

      const fileName = `custody_doc_${studentData.student_id}.pdf`;
      const filePath = path.join(uploadsDir, fileName);

      const doc = new PDFDoc({ size: 'A4', margin: 0 });
      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      doc.registerFont('Tajawal-Regular', fontRegular);
      doc.registerFont('Tajawal-Bold', fontBold);
      doc.registerFont('Amiri-Regular', fontRegular);
      doc.registerFont('Amiri-Bold', fontBold);
      doc.font('Tajawal-Regular');

      const transId = `CUS-${studentData.university_id || studentData.student_id}`;
      const hijriDate = formatHijriDate(studentData.check_in_date);

      drawOfficialHeader(doc, transId, hijriDate);

      const cBoxX = 40;
      const cBoxY = 106;
      const cBoxW = 515;
      const cBoxH = 680;
      doc.rect(cBoxX, cBoxY, cBoxW, cBoxH).lineWidth(1).strokeColor('#000000').stroke();

      // Title
      doc.font('Amiri-Bold').fontSize(13).fillColor('#000000');
      doc.text('نموذج استلام العهدة في الإسكان الطلابي', cBoxX, cBoxY + 10, {
        align: 'center',
        features: ['rtla'],
        width: cBoxW
      });
      doc.moveTo(cBoxX + 130, cBoxY + 28).lineTo(cBoxX + cBoxW - 130, cBoxY + 28).strokeColor('#000000').lineWidth(1).stroke();

      let tableY = cBoxY + 36;
      const totalW = cBoxW - 12; // 503

      // Helper for headers
      const drawTableHeader = (title, y, height = 18) => {
        doc.rect(cBoxX + 6, y, totalW, height).fillAndStroke('#E9ECEF', '#000000');
        doc.font('Amiri-Bold').fontSize(10).fillColor('#000000');
        doc.text(title, cBoxX + 6, y + 4, { align: 'center', features: ['rtla'], width: totalW });
        return y + height;
      };

      // Helper for row cells
      const drawGridRow = (cells, y, height = 19) => {
        let currentX = cBoxX + cBoxW - 6;
        for (const cell of cells) {
          const cellW = cell.width;
          const cellX = currentX - cellW;
          doc.rect(cellX, y, cellW, height).fillAndStroke(cell.isLabel ? '#F8F9FA' : '#FFFFFF', '#000000');
          doc.font(cell.isBold || cell.isLabel ? 'Amiri-Bold' : 'Amiri-Regular')
             .fontSize(cell.fontSize || 9)
             .fillColor('#000000');
          
          const align = cell.align || 'center';
          const safeText = cleanArabicText(cell.text || '');
          doc.text(safeText, cellX + 3, y + (height - 11) / 2 + 1, {
            align,
            features: ['rtla'],
            width: cellW - 6
          });
          currentX -= cellW;
        }
        return y + height;
      };

      // 1. Personal Info Table
      tableY = drawTableHeader('المعلومات الشخصية', tableY, 18);

      // Row 1: اسم الطالب
      tableY = drawGridRow([
        { text: 'اسم الطالب', width: 90, isLabel: true },
        { text: studentData.full_name || '—', width: totalW - 90, isLabel: false, isBold: true }
      ], tableY, 19);

      // Row 2: رقم الهوية & الرقم الجامعي
      tableY = drawGridRow([
        { text: 'رقم الهوية', width: 90, isLabel: true },
        { text: studentData.national_id || '—', width: 160, isLabel: false },
        { text: 'الرقم الجامعي', width: 90, isLabel: true },
        { text: studentData.university_id || '—', width: totalW - 340, isLabel: false }
      ], tableY, 19);

      // Row 3: التخصص & المستوى
      tableY = drawGridRow([
        { text: 'التخصص', width: 90, isLabel: true },
        { text: studentData.major || '—', width: 160, isLabel: false },
        { text: 'المستوى', width: 90, isLabel: true },
        { text: studentData.level || '—', width: totalW - 340, isLabel: false }
      ], tableY, 19);

      // Row 4: الجوال & المدينة
      const cityDisplay = studentData.student_category === 'Saudi' 
        ? 'سعودي - نجران' 
        : (studentData.nationality ? `${studentData.nationality}` : 'نجران');

      tableY = drawGridRow([
        { text: 'الجوال', width: 90, isLabel: true },
        { text: studentData.phone || '—', width: 160, isLabel: false },
        { text: 'المدينة', width: 90, isLabel: true },
        { text: cityDisplay, width: totalW - 340, isLabel: false }
      ], tableY, 19);

      tableY += 4;

      // 2. Housing Info Table
      tableY = drawTableHeader('بيانات التسكين', tableY, 18);

      const bName = studentData.building_name || (studentData.building_id ? `مبنى ${studentData.building_id}` : '—');
      const floorStr = formatFloorName(studentData.apt_floor ?? studentData.room_floor);
      const aptStr = studentData.apartment_number ? `شقة ${studentData.apartment_number}` : '—';
      const roomStr = studentData.room_number ? `غرفة ${studentData.room_number}` : '—';
      const keyStr = studentData.key_copy_number || studentData.key_code || '—';
      const termDateStr = studentData.activeSemester
        ? `${studentData.activeSemester} ${studentData.activeYear} / ${hijriDate}`
        : hijriDate;

      tableY = drawGridRow([
        { text: 'المبنى', width: 90, isLabel: true },
        { text: bName, width: 160, isLabel: false, isBold: true },
        { text: 'الدور', width: 90, isLabel: true },
        { text: floorStr, width: totalW - 340, isLabel: false }
      ], tableY, 19);

      tableY = drawGridRow([
        { text: 'الشقة', width: 90, isLabel: true },
        { text: aptStr, width: 160, isLabel: false },
        { text: 'الغرفة', width: 90, isLabel: true },
        { text: roomStr, width: totalW - 340, isLabel: false, isBold: true }
      ], tableY, 19);

      tableY = drawGridRow([
        { text: 'رقم المفتاح', width: 90, isLabel: true },
        { text: keyStr, width: 160, isLabel: false },
        { text: 'الفصل الدراسي/ تاريخ التسكين', width: 130, isLabel: true, fontSize: 8 },
        { text: termDateStr, width: totalW - 380, isLabel: false, fontSize: 8 }
      ], tableY, 19);

      tableY += 4;

      // 3. Room Custody Checklist Table
      tableY = drawTableHeader('تقيم عهد الغرفة', tableY, 18);
      tableY = drawGridRow([
        { text: 'العهدة', width: 95, isLabel: true },
        { text: 'جيدة', width: 45, isLabel: true },
        { text: 'غير جيدة', width: 55, isLabel: true },
        { text: 'العهدة', width: 95, isLabel: true },
        { text: 'جيدة', width: 45, isLabel: true },
        { text: 'غير جيدة', width: totalW - 335, isLabel: true }
      ], tableY, 18);

      const insp = studentData.furniture_inspection || {};
      const roomInsp = insp.room_items || {};
      const kitchenInsp = insp.kitchen_items || {};

      const roomItems = [
        { name1: 'السرير', name2: 'الكرسي/الكنب' },
        { name1: 'الدولاب', name2: 'الثلاجة' },
        { name1: 'المكتب', name2: 'الطراحة' }
      ];

      roomItems.forEach(item => {
        const isGood1 = (roomInsp[item.name1] || 'جيدة') === 'جيدة';
        const isGood2 = (roomInsp[item.name2] || 'جيدة') === 'جيدة';
        tableY = drawGridRow([
          { text: item.name1, width: 95, isLabel: false },
          { text: isGood1 ? '✓' : '', width: 45, isLabel: false, isBold: true },
          { text: !isGood1 ? '✓' : '', width: 55, isLabel: false, isBold: true },
          { text: item.name2, width: 95, isLabel: false },
          { text: isGood2 ? '✓' : '', width: 45, isLabel: false, isBold: true },
          { text: !isGood2 ? '✓' : '', width: totalW - 335, isLabel: false, isBold: true }
        ], tableY, 18);
      });

      tableY += 4;

      // 4. Kitchen Custody Checklist Table
      tableY = drawTableHeader('تقيم عهد المطبخ', tableY, 18);
      tableY = drawGridRow([
        { text: 'العهدة', width: 95, isLabel: true },
        { text: 'جيدة', width: 45, isLabel: true },
        { text: 'غير جيدة', width: 55, isLabel: true },
        { text: 'العهدة', width: 95, isLabel: true },
        { text: 'جيدة', width: 45, isLabel: true },
        { text: 'غير جيدة', width: totalW - 335, isLabel: true }
      ], tableY, 18);

      const kitchenItems = [
        { name1: 'الغسالة', name2: 'الثلاجة' },
        { name1: 'برادة المياه', name2: 'الفرن' },
        { name1: 'غلاية المياه', name2: 'المايكرويف' }
      ];

      kitchenItems.forEach(item => {
        const isGood1 = (kitchenInsp[item.name1] || 'جيدة') === 'جيدة';
        const isGood2 = (kitchenInsp[item.name2] || 'جيدة') === 'جيدة';
        tableY = drawGridRow([
          { text: item.name1, width: 95, isLabel: false },
          { text: isGood1 ? '✓' : '', width: 45, isLabel: false, isBold: true },
          { text: !isGood1 ? '✓' : '', width: 55, isLabel: false, isBold: true },
          { text: item.name2, width: 95, isLabel: false },
          { text: isGood2 ? '✓' : '', width: 45, isLabel: false, isBold: true },
          { text: !isGood2 ? '✓' : '', width: totalW - 335, isLabel: false, isBold: true }
        ], tableY, 18);
      });

      tableY += 6;

      // 5. Declaration Text
      const decBuilding = bName !== '—' ? bName : 'مبنى الإسكان';
      const decFloorText = floorStr !== '—' ? floorStr : 'المحدد';
      const decAptText = studentData.apartment_number ? `شقة ${studentData.apartment_number}` : 'الشقة المحددة';

      const decText = `أتعهد أنا الطالب الموضح بياناتي أعلاه بأنني قد استلمت الغرفة والمطبخ في مبنى ( ${decBuilding} )، الدور ( ${decFloorText} )، الشقة ( ${decAptText} )، وأتعهد بأنني سأكون المسؤول عنها في تنظيفها وترتيبها والمحافظة على محتوياتها والإبلاغ عن أي مشكلة تحدث فيها، إذا وجد - في أي وقت - أن الغرفة ليست نظيفه، أو غير مرتبه، او تلف في العهد المذكورة أعلاه، أو حصل أي تقصير مني، فإن لوحدة الإشراف بالإسكان الجامعي الحق في إخلاء طرفي، وليس لي الحق بالعودة، ويقام علي أي إجراء تتخذه إدارة الإسكان بحقي، وعلى ذلك أوقع. والله ولي التوفيق..`;

      doc.font('Amiri-Bold').fontSize(8.5).fillColor('#000000');
      doc.text(decText, cBoxX + 10, tableY, {
        align: 'right',
        features: ['rtla'],
        width: totalW,
        lineGap: 2.5
      });

      const decH = doc.heightOfString(decText, { width: totalW, lineGap: 2.5 });
      tableY += decH + 8;

      // 6. Signatures Box
      const supervisorName = studentData.supervisor_name || 'مشرف الإسكان الطلابي';

      tableY = drawGridRow([
        { text: 'اسم الطالب', width: 95, isLabel: true },
        { text: studentData.full_name || '—', width: 155, isLabel: false, isBold: true },
        { text: 'توقيعه', width: 75, isLabel: true },
        { text: '............................................', width: totalW - 325, isLabel: false }
      ], tableY, 21);

      tableY = drawGridRow([
        { text: 'مشرف الإسكان', width: 95, isLabel: true },
        { text: supervisorName, width: 155, isLabel: false, isBold: true },
        { text: 'توقيعه', width: 75, isLabel: true },
        { text: '............................................', width: totalW - 325, isLabel: false }
      ], tableY, 21);

      drawOfficialFooter(doc);
      doc.end();

      stream.on('finish', () => resolve(fileName));
      stream.on('error', (err) => reject(err));
    } catch (err) {
      reject(err);
    }
  });
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Generate both housing documents for a given student ID
 * ─────────────────────────────────────────────────────────────────────────────
 */
const generateBothHousingDocuments = async (studentId, supervisorId = null) => {
  try {
    // 1. Fetch comprehensive student and room data
    const { rows } = await query(
      `SELECT 
         s.*,
         COALESCE(b.name, b2.name) AS building_name,
         COALESCE(r.room_number::text, s.room_number) AS room_number,
         a.floor_number AS apt_floor,
         COALESCE(a.apartment_number, s.apartment_number) AS apartment_number,
         COALESCE(
           r.key_code,
           (
             SELECT rm.key_code 
             FROM tbl_rooms rm 
             JOIN tbl_apartments ap ON ap.apartment_id = rm.apartment_id 
             WHERE ap.building_id = s.building_id 
               AND (rm.room_number = s.room_number OR rm.room_number = 'غرفة ' || s.room_number) 
             LIMIT 1
           )
         ) AS key_code,
         u.full_name AS supervisor_name
       FROM tbl_students s
       LEFT JOIN tbl_buildings b ON b.building_id = s.building_id
       LEFT JOIN tbl_rooms r     ON r.room_id     = s.room_id
       LEFT JOIN tbl_apartments a ON a.apartment_id = r.apartment_id
       LEFT JOIN tbl_buildings b2 ON b2.building_id = a.building_id
       LEFT JOIN tbl_users u     ON u.user_id     = COALESCE($2, s.registered_by)
       WHERE s.student_id = $1`,
      [studentId, supervisorId]
    );

    if (rows.length === 0) {
      throw new Error(`الطالب رقم ${studentId} غير موجود`);
    }

    const studentData = rows[0];

    // 1b. Fetch active renewal period for dynamic semester label in PDFs
    try {
      const periodRes = await query(
        `SELECT semester, academic_year FROM tbl_renewal_periods WHERE is_open = TRUE ORDER BY period_id DESC LIMIT 1`
      );
      if (periodRes.rows.length > 0) {
        studentData.activeSemester = periodRes.rows[0].semester;
        studentData.activeYear     = periodRes.rows[0].academic_year;
      }
    } catch (_) {
      // If period table doesn't exist yet, skip silently
    }

    // Fetch active custody key if exists
    const keyRes = await query(
      `SELECT key_copy_number FROM tbl_room_keys 
       WHERE assigned_student_id = $1 AND current_status = 'Assigned_To_Student' 
       ORDER BY updated_at DESC LIMIT 1`,
      [studentId]
    );
    if (keyRes.rows.length > 0) {
      studentData.key_copy_number = keyRes.rows[0].key_copy_number;
    }

    // Generate both PDFs
    const [admissionFile, custodyFile] = await Promise.all([
      generateAdmissionAgreementPDF(studentData),
      generateCustodyHandoverPDF(studentData)
    ]);

    // Update student record with paths
    await query(
      `UPDATE tbl_students 
       SET admission_doc_path = $1, custody_doc_path = $2, updated_at = NOW() 
       WHERE student_id = $3`,
      [admissionFile, custodyFile, studentId]
    );

    return {
      success: true,
      admissionDoc: {
        fileName: admissionFile,
        url: `/uploads/${admissionFile}`,
        title: 'نموذج القبول في الإسكان الطلابي'
      },
      custodyDoc: {
        fileName: custodyFile,
        url: `/uploads/${custodyFile}`,
        title: 'نموذج استلام العهدة في الإسكان الطلابي'
      }
    };
  } catch (err) {
    console.error(`[Housing Documents Error] Student ${studentId}:`, err);
    throw err;
  }
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Check or return documents info for student
 * ─────────────────────────────────────────────────────────────────────────────
 */
const getHousingDocumentsStatus = async (studentId) => {
  const { rows } = await query(
    `SELECT s.student_id, s.room_id, s.admission_doc_path, s.custody_doc_path,
            s.renewal_receipt_path, s.renewal_room_type, s.renewal_receipt_uploaded_at
     FROM tbl_students s WHERE s.student_id = $1`,
    [studentId]
  );

  if (rows.length === 0) return null;

  const s = rows[0];
  const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');

  const admissionExists = s.admission_doc_path && fs.existsSync(path.join(uploadsDir, s.admission_doc_path));
  const custodyExists = s.custody_doc_path && fs.existsSync(path.join(uploadsDir, s.custody_doc_path));

  // If student is housed in a room but documents don't exist yet, auto-generate them
  if (s.room_id && (!admissionExists || !custodyExists)) {
    return await generateBothHousingDocuments(studentId);
  }

  // Check for seasonal renewal receipt (ONLY pending/unarchived receipts stay on student page)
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
      [studentId]
    );
    const ren = renRows[0];
    const receiptPathOrUrl = ren?.receipt_url || ren?.receipt_path || null;
    if (receiptPathOrUrl) {
      const roomType = s.renewal_room_type || ren?.room_type_preference || 'double';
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
        uploadedAt: ren?.receipt_uploaded_at || s.renewal_receipt_uploaded_at || new Date().toISOString(),
        semester: ren?.semester || 'الفصل الدراسي الثاني',
        academicYear: ren?.academic_year || '١٤٤٧هـ'
      };
    }
  } catch (renErr) {
    console.warn('[getHousingDocumentsStatus] Renewal check warning:', renErr.message);
  }

  return {
    success: true,
    admissionDoc: {
      fileName: s.admission_doc_path || `admission_doc_${studentId}.pdf`,
      url: `/uploads/${s.admission_doc_path || `admission_doc_${studentId}.pdf`}`,
      title: 'نموذج القبول والتعهد بالإسكان الطلابي',
      exists: Boolean(admissionExists)
    },
    custodyDoc: {
      fileName: s.custody_doc_path || `custody_doc_${studentId}.pdf`,
      url: `/uploads/${s.custody_doc_path || `custody_doc_${studentId}.pdf`}`,
      title: 'نموذج استلام العهدة في الإسكان الطلابي',
      exists: Boolean(custodyExists)
    },
    renewalReceipt: renewalReceiptData,
    hasRoom: Boolean(s.room_id)
  };
};

module.exports = {
  generateAdmissionAgreementPDF,
  generateCustodyHandoverPDF,
  generateBothHousingDocuments,
  getHousingDocumentsStatus
};
