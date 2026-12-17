const path = require('path');
const fs = require('fs');
const { bidi } = require('./arabicHelper');

const FONT_REGULAR = path.join(__dirname, '..', 'assets', 'fonts', 'Tajawal-Regular.ttf');
const FONT_BOLD = path.join(__dirname, '..', 'assets', 'fonts', 'Tajawal-Bold.ttf');
const FALLBACK_REGULAR = path.join(__dirname, '..', 'assets', 'fonts', 'Amiri-Regular.ttf');
const FALLBACK_BOLD = path.join(__dirname, '..', 'assets', 'fonts', 'Amiri-Bold.ttf');

/**
 * Registers modern Arabic fonts into any PDFKit document instance.
 * Aliases both Tajawal and Amiri names to the modern font for backward compatibility.
 */
const setupPdfFonts = (doc) => {
  const regularPath = fs.existsSync(FONT_REGULAR) ? FONT_REGULAR : FALLBACK_REGULAR;
  const boldPath = fs.existsSync(FONT_BOLD) ? FONT_BOLD : FALLBACK_BOLD;

  try {
    doc.registerFont('Tajawal-Regular', regularPath);
    doc.registerFont('Tajawal-Bold', boldPath);
    // Backward compatibility aliases
    doc.registerFont('Amiri-Regular', regularPath);
    doc.registerFont('Amiri-Bold', boldPath);
  } catch (err) {
    console.error('Error registering PDF fonts:', err);
  }
};

/**
 * Common margins and dimensions for Najran University official letterhead PDFs
 */
const PDF_CONFIG = {
  size: 'A4',
  margins: {
    top: 140,    // Leaves absolute empty space for official header
    bottom: 120, // Leaves absolute empty space for official footer
    left: 40,
    right: 40
  }
};

/**
 * Draws Najran University official header and footer on the active page of a PDFDoc.
 * Leaves the middle A4 region safe for standard content flow.
 * 
 * @param {Object} doc - PDFKit document instance
 * @param {String} transactionId - Dynamic ID / Reference code
 * @param {String} dateContext - Gregorian & Hijri Date details
 * @param {String} attachmentsText - Attached items count
 */
const drawHeaderAndFooter = (doc, transactionId, dateContext, attachmentsText = 'لا يوجد') => {
  doc.save();

  // Save the current y-coordinate so header/footer drawing doesn't affect standard text flow
  const currentY = doc.y;

  // Disable auto page break and zero out margins temporarily to avoid recursive page breaks
  const originalAutoPageBreak = doc.options.autoPageBreak;
  const originalMargins = { ...doc.page.margins };
  doc.options.autoPageBreak = false;
  doc.page.margins = { top: 0, bottom: 0, left: 0, right: 0 };

  // Ensure modern font is registered and used
  setupPdfFonts(doc);
  doc.font('Tajawal-Bold');

  // --- Right Aligned Institutional Info (Arabic) ---
  doc.fillColor('#000000').fontSize(10);
  doc.text('المملكة العربية السعودية', 400, 30, { align: 'right', features: ['rtla'], width: 155 });
  doc.text('وزارة التعليم', 400, 45, { align: 'right', features: ['rtla'], width: 155 });
  doc.text('جامعة نجران', 400, 60, { align: 'right', features: ['rtla'], width: 155 });
  doc.text('عمادة شؤون الطلاب', 400, 75, { align: 'right', features: ['rtla'], width: 155 });
  doc.fillColor('#B59410').text('إدارة الإسكان الطلابي', 400, 90, { align: 'right', features: ['rtla'], width: 155 });

  // --- Center Node Najran Logo (Same as Browser Tab LogoL.png) ---
  const possiblePaths = [
    path.join(__dirname, '..', 'assets', 'logo.png'),
    path.resolve(path.join(__dirname, '..', '..', '..', 'dorm-panel', 'public', 'LogoL.png')),
    path.resolve(path.join(__dirname, '..', '..', '..', 'dorm-panel', 'public', 'logo.png'))
  ];
  const logoPath = possiblePaths.find(p => fs.existsSync(p));

  if (logoPath) {
    // A4 width is 595.28, logo width is 65 -> x = (595.28 - 65) / 2 = 265.14
    doc.image(logoPath, 265.14, 22, { width: 65 });
  } else {
    doc.fillColor('#7B1113').fontSize(13).text('جامعة نجران', 247, 45, { align: 'center', features: ['rtla'], width: 100 });
  }

  // --- Left Aligned Metadata Block ---
  doc.fillColor('#000000').fontSize(8.5);
  doc.text(transactionId || '—', 40, 35, { align: 'left', width: 180 });
  doc.font('Tajawal-Bold').text('الرقم:', 40, 35, { align: 'right', features: ['rtla'], width: 180 });

  doc.font('Tajawal-Regular').text(dateContext || '—', 40, 52, { align: 'left', width: 180 });
  doc.font('Tajawal-Bold').text('التاريخ:', 40, 52, { align: 'right', features: ['rtla'], width: 180 });

  doc.font('Tajawal-Regular').text(attachmentsText, 40, 69, { align: 'left', features: ['rtla'], width: 180 });
  doc.font('Tajawal-Bold').text('المرفقات:', 40, 69, { align: 'right', features: ['rtla'], width: 180 });

  // --- Solid gold header separator line ---
  doc.moveTo(40, 115).lineTo(555, 115).stroke('#B59410');

  // --- Footer Section (Y-Coordinates Locked) ---
  // Solid thin grey separator line above footer at Y = 750
  doc.moveTo(40, 750).lineTo(555, 750).stroke('#D0D0D0');

  // Centered Vision Statement (Gold) at Y = 755
  doc.font('Tajawal-Bold').fillColor('#B59410').fontSize(10.5).text('تعليمنا يُحقق الرؤية', 40, 755, { align: 'center', features: ['rtla'], width: 515 });

  // Running Footer institutional metadata at Y = 776
  doc.font('Tajawal-Regular').fillColor('#777777').fontSize(7.5);
  doc.text('الفاكس: ٠١٧ - ٥٤١٧٦٦٤', 40, 776, { align: 'right', features: ['rtla'], width: 150 });
  doc.text('تويتر: @Najran_Univers', 220, 776, { align: 'center', width: 150 });
  doc.text('www.nu.edu.sa', 405, 776, { align: 'left', width: 150 });
  doc.text('الموقع الإلكتروني:', 405, 776, { align: 'right', features: ['rtla'], width: 150 });

  // Restore original auto page break options and margins
  doc.page.margins = originalMargins;
  doc.options.autoPageBreak = originalAutoPageBreak;

  // Restore the y-coordinate so standard text flow is unaffected
  doc.y = currentY;

  doc.restore();
};

module.exports = {
  PDF_CONFIG,
  setupPdfFonts,
  drawHeaderAndFooter
};

