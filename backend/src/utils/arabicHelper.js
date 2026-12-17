/**
 * arabicHelper.js
 * ─────────────────────────────────────────────────
 * Arabic Text Helper for PDFKit.
 * Ensures clean string handling and UTF-8 normalization for PDFKit's native OpenType shaper.
 * ─────────────────────────────────────────────────
 */

/**
 * Normalizes text for PDFKit rendering.
 * PDFKit (with fontkit) handles Arabic script shaping and direction natively when provided
 * standard clean UTF-8 text strings.
 */

function cleanArabicText(text) {
  if (!text) return '';
  return String(text)
    .replace(/[\u200B-\u200F\u202A-\u202E\u061C\uFEFF]/g, '')
    .trim();
}

function bidi(text) {
  return cleanArabicText(text);
}

const hasArabic = (text) => /[\u0600-\u06FF]/.test(text);

module.exports = {
  bidi,
  cleanArabicText,
  reshape: (text) => cleanArabicText(text),
  hasArabic
};

