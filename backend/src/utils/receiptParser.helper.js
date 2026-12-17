/**
 * utils/receiptParser.helper.js
 * ─────────────────────────────────────────────────
 * Programmatic Receipt Reader (OCR + PDF Text Extraction)
 * Reads uploaded bank payment receipts (Images & PDFs) on approval and
 * extracts:
 *  - Sender Account Name (اسم صاحب الحساب المرسل)
 *  - Payment Amount (المبلغ)
 *  - Payment Date (تاريخ السداد)
 *  - Reference Number (الرقم المرجعي - optional)
 * ─────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');

// Normalize Arabic-Indic & Persian digits to standard 0-9
const normalizeDigits = (str) => {
  if (!str) return '';
  return String(str)
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
};

/**
 * Resolve raw buffer & mime/type from receiptUrl or receiptBase64
 */
function resolveReceiptBuffer({ receiptUrl, receiptBase64 }) {
  // 1. Try base64 data URL first (always available even on ephemeral disks)
  if (receiptBase64 && typeof receiptBase64 === 'string' && receiptBase64.startsWith('data:')) {
    const match = receiptBase64.match(/^data:([A-Za-z0-9\-+\/]+);base64,(.+)$/);
    if (match && match.length === 3) {
      return {
        buffer: Buffer.from(match[2], 'base64'),
        mimeType: match[1].toLowerCase()
      };
    }
  }

  // 2. Fallback to disk file via receiptUrl (/uploads/receipts/...)
  if (receiptUrl && typeof receiptUrl === 'string') {
    const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
    const cleanRel = receiptUrl.replace(/^\/uploads\//, '');
    const filePath = path.join(uploadsDir, cleanRel);
    if (fs.existsSync(filePath)) {
      const buffer = fs.readFileSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      let mimeType = 'image/jpeg';
      if (ext === '.pdf') mimeType = 'application/pdf';
      else if (ext === '.png') mimeType = 'image/png';
      else if (ext === '.webp') mimeType = 'image/webp';
      return { buffer, mimeType };
    }
  }

  return { buffer: null, mimeType: null };
}

/**
 * Extract text from a PDF buffer using pdf-parse
 */
async function extractTextFromPDF(buffer) {
  try {
    const pdfParseMod = require('pdf-parse');
    // Support pdf-parse v1 (function) and v2 (class PDFParse)
    if (typeof pdfParseMod === 'function') {
      const data = await pdfParseMod(buffer);
      return data?.text || '';
    }
    if (pdfParseMod && typeof pdfParseMod.PDFParse === 'function') {
      const parser = new pdfParseMod.PDFParse({ data: buffer });
      const data = await parser.getText();
      return data?.text || '';
    }
    return '';
  } catch (err) {
    console.warn('[ReceiptParser] PDF parse error:', err.message);
    return '';
  }
}

/**
 * Extract text from an image buffer using Tesseract.js (ara+eng) with a safe timeout
 */
async function extractTextFromImage(buffer, timeoutMs = 25000) {
  let worker = null;
  try {
    const Tesseract = require('tesseract.js');
    const recognizePromise = (async () => {
      worker = await Tesseract.createWorker(['ara', 'eng'], 1, {
        logger: () => {}
      });
      const { data } = await worker.recognize(buffer);
      return data?.text || '';
    })();

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('OCR_TIMEOUT')), timeoutMs)
    );

    return await Promise.race([recognizePromise, timeoutPromise]);
  } catch (err) {
    console.warn('[ReceiptParser] Image OCR warning:', err.message);
    return '';
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // ignore termination errors
      }
    }
  }
}

/**
 * Parse a date string in common Saudi bank formats into an ISO date string
 */
function parseFlexibleDate(dateStr) {
  if (!dateStr) return null;
  const clean = normalizeDigits(dateStr).trim();

  // YYYY-MM-DD or YYYY/MM/DD
  let m = clean.match(/\b(20\d{2})[\/\-\.](0?[1-9]|1[0-2])[\/\-\.](0?[1-9]|[12]\d|3[01])\b/);
  if (m) {
    const dt = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
    if (!isNaN(dt.getTime())) return dt.toISOString();
  }

  // DD/MM/YYYY or DD-MM-YYYY
  m = clean.match(/\b(0?[1-9]|[12]\d|3[01])[\/\-\.](0?[1-9]|1[0-2])[\/\-\.](20\d{2})\b/);
  if (m) {
    const dt = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
    if (!isNaN(dt.getTime())) return dt.toISOString();
  }

  // DD Mon YYYY (e.g., 16 Dec 2026 or 16-Dec-2026)
  m = clean.match(/\b(0?[1-9]|[12]\d|3[01])[\s\-]+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s\-,]+(20\d{2})\b/i);
  if (m) {
    const dt = new Date(`${m[2]} ${m[1]}, ${m[3]}`);
    if (!isNaN(dt.getTime())) return dt.toISOString();
  }

  return null;
}

/**
 * Clean extracted sender name from IBANs, account digits, and boilerplate
 */
function cleanSenderName(raw) {
  if (!raw) return null;
  let cleaned = normalizeDigits(raw)
    .replace(/SA\d{10,24}/gi, '')
    .replace(/\b\d{4,}\b/g, '')
    .replace(/[|•*_~`#@$%^&()\[\]{}<>\\\/]+/g, ' ')
    .replace(/^[\s:\-–—.،,]+|[\s:\-–—.،,]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Reject bank names or labels accidentally captured as sender name
  const blacklist = [
    'مصرف الراجحي', 'البنك الأهلي', 'بنك الرياض', 'مصرف الإنماء',
    'بنك البلاد', 'بنك الجزيرة', 'حساب', 'الآيبان', 'المستفيد',
    'جامعة نجران', 'alrajhi', 'snb', 'alinma', 'iban', 'account', 'sar'
  ];
  const lower = cleaned.toLowerCase();
  if (cleaned.length < 3 || cleaned.length > 80) return null;
  if (blacklist.some((b) => lower === b)) return null;
  // Must contain at least 2 letters (Arabic or Latin)
  if (!/[A-Za-z\u0600-\u06FF]{2,}/.test(cleaned)) return null;

  return cleaned;
}

/**
 * Extract structured fields from OCR/PDF text
 */
function extractReceiptFields(rawText, { defaultAmount = 0, defaultDate = null } = {}) {
  const text = normalizeDigits(rawText || '');
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // ── 1. Extract Sender Account Name ──────────────────
  let senderAccountName = null;
  const senderLabelRegexes = [
    /(?:اسم\s*صاحب\s*الحساب|اسم\s*المرسل|اسم\s*المحول|صاحب\s*الحساب|من\s*حساب\s*العميل|اسم\s*العميل|المرسل|المحول\s*من|من\s*حساب)\s*[:\-–]?\s*(.+)/i,
    /(?:Sender\s*Name|Account\s*Holder|Account\s*Name|From\s*Name|Remitter\s*Name|Payer\s*Name|Customer\s*Name|Sender|From)\s*[:\-–]?\s*(.+)/i
  ];

  for (let i = 0; i < lines.length && !senderAccountName; i++) {
    const line = lines[i];
    for (const rx of senderLabelRegexes) {
      const m = line.match(rx);
      if (m) {
        let candidate = cleanSenderName(m[1]);
        // Sometimes the value is on the very next line
        if (!candidate && i + 1 < lines.length) {
          candidate = cleanSenderName(lines[i + 1]);
        }
        if (candidate) {
          senderAccountName = candidate;
          break;
        }
      }
    }
  }

  // ── 2. Extract Amount ───────────────────────────────
  let extractedAmount = null;
  const amountRegexes = [
    /(?:المبلغ|قيمة\s*التحويل|قيمة\s*العملية|الإجمالي|مبلغ\s*التحويل|Amount|Transfer\s*Amount|Total)\s*[:\-–]?\s*(?:SAR|SR|ر\.?س\.?)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
    /([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:ريال\s*سعودي|ريال|ر\.?س\.?|SAR|SR)\b/i,
    /\b(?:SAR|SR)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i
  ];

  for (const rx of amountRegexes) {
    const m = text.match(rx);
    if (m && m[1]) {
      const val = parseFloat(m[1].replace(/,/g, ''));
      if (!isNaN(val) && val >= 50 && val <= 50000) {
        extractedAmount = val;
        break;
      }
    }
  }

  // ── 3. Extract Payment Date ─────────────────────────
  let paymentDate = null;
  const dateLabelRegexes = [
    /(?:تاريخ\s*السداد|تاريخ\s*العملية|تاريخ\s*التحويل|تاريخ\s*التنفيذ|التاريخ|Transaction\s*Date|Value\s*Date|Payment\s*Date|Date)\s*[:\-–]?\s*([^\n]{6,35})/i
  ];

  for (const rx of dateLabelRegexes) {
    const m = text.match(rx);
    if (m && m[1]) {
      paymentDate = parseFlexibleDate(m[1]);
      if (paymentDate) break;
    }
  }
  if (!paymentDate) {
    paymentDate = parseFlexibleDate(text);
  }

  // ── 4. Extract Reference Number (optional) ──────────
  let referenceNumber = null;
  const refMatch = text.match(/(?:الرقم\s*المرجعي|رقم\s*المرجع|رقم\s*العملية|Reference\s*(?:No\.?|Number)?|Ref\.?\s*No\.?)\s*[:\-#]?\s*([A-Za-z0-9\-]{5,32})/i);
  if (refMatch && refMatch[1]) {
    referenceNumber = refMatch[1].trim();
  }

  return {
    sender_account_name: senderAccountName || 'غير محدد (راجع صورة الإيصال)',
    amount_paid: extractedAmount !== null ? extractedAmount : parseFloat(defaultAmount || 0),
    payment_date: paymentDate || defaultDate || new Date().toISOString(),
    reference_number: referenceNumber,
    ocr_extracted_amount: extractedAmount,
    ocr_extracted_sender: Boolean(senderAccountName),
    ocr_extracted_date: Boolean(paymentDate)
  };
}

/**
 * Main entrypoint: parses a receipt file (PDF or Image) and returns extracted data.
 */
async function parseReceiptFile({ receiptUrl, receiptBase64, defaultAmount = 0, defaultDate = null }) {
  const { buffer, mimeType } = resolveReceiptBuffer({ receiptUrl, receiptBase64 });

  if (!buffer) {
    return {
      sender_account_name: 'غير محدد (لا يوجد ملف إيصال)',
      amount_paid: parseFloat(defaultAmount || 0),
      payment_date: defaultDate || new Date().toISOString(),
      reference_number: null,
      raw_ocr_text: '',
      ocr_status: 'no_file'
    };
  }

  const isPdf = (mimeType && mimeType.includes('pdf')) || buffer.slice(0, 4).toString() === '%PDF';
  let rawText = '';

  if (isPdf) {
    rawText = await extractTextFromPDF(buffer);
  } else {
    rawText = await extractTextFromImage(buffer);
  }

  const fields = extractReceiptFields(rawText, { defaultAmount, defaultDate });

  return {
    ...fields,
    raw_ocr_text: rawText.slice(0, 4000),
    ocr_status: rawText.trim().length > 0 ? 'parsed' : 'empty_text'
  };
}

module.exports = {
  parseReceiptFile,
  extractReceiptFields
};
