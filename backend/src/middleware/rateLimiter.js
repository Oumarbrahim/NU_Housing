/**
 * rateLimiter.js
 * ─────────────────────────────────────────────────
 * Express-rate-limit configurations.
 *
 * loginLimiter  → strict: 10 attempts / 15 min per IP
 * apiLimiter    → general: 300 req / min per IP
 * ─────────────────────────────────────────────────
 */

const rateLimit = require('express-rate-limit');

// ── Login rate limiter ────────────────────────────
const loginLimiter = rateLimit({
  windowMs:         15 * 60 * 1000, // 15 minutes
  max:              10,              // max 10 attempts per window
  standardHeaders:  true,
  legacyHeaders:    false,
  skipSuccessfulRequests: true,      // only count failed attempts
  message: {
    success: false,
    message: 'تجاوزت الحد المسموح من محاولات تسجيل الدخول. حاول مجدداً بعد 15 دقيقة.',
    retryAfter: '15 minutes',
  },
  handler: (req, res, next, options) => {
    console.warn(`[RateLimit] Login blocked — IP: ${req.ip}`);
    res.status(429).json(options.message);
  },
});

// ── General API rate limiter ──────────────────────
const apiLimiter = rateLimit({
  windowMs:        60 * 1000,  // 1 minute
  max:             300,        // 300 requests per minute per IP
  standardHeaders: true,
  legacyHeaders:   false,
  message: {
    success: false,
    message: 'طلبات كثيرة جداً. حاول مجدداً بعد دقيقة.',
  },
});

// ── Gate scan limiter ─────────────────────────────
// High-frequency endpoint used by guards; more lenient
const scanLimiter = rateLimit({
  windowMs:        60 * 1000,  // 1 minute
  max:             120,        // 2 scans/second average
  standardHeaders: true,
  legacyHeaders:   false,
  message: {
    success: false,
    message: 'معدل المسح مرتفع جداً. حاول بعد قليل.',
  },
});

module.exports = { loginLimiter, apiLimiter, scanLimiter };
