/**
 * errorHandler.js
 * ─────────────────────────────────────────────────
 * Global Express error handler.
 *
 * - Hides internal details (stack / SQL) in production
 * - Tags each error with a unique requestId for tracing
 * - Handles known PostgreSQL error codes
 * ─────────────────────────────────────────────────
 */

const { v4: uuidv4 } = require('uuid');

const IS_PROD = process.env.NODE_ENV === 'production';

const errorHandler = (err, req, res, next) => {
  // Unique ID so ops can cross-reference logs with client reports
  const requestId = req.id || uuidv4();

  // ── Structured log ────────────────────────────
  const logPayload = {
    requestId,
    method:  req.method,
    path:    req.path,
    status:  err.status || err.statusCode || 500,
    message: err.message,
    code:    err.code,
    // Only expose stack in development
    ...(IS_PROD ? {} : { stack: err.stack }),
  };
  console.error('[ERROR]', JSON.stringify(logPayload));

  // ── PostgreSQL: unique violation (23505) ──────
  if (err.code === '23505') {
    return res.status(409).json({
      success:   false,
      requestId,
      message:   'البيانات موجودة مسبقاً',
      detail:    IS_PROD ? undefined : err.detail,
    });
  }

  // ── PostgreSQL: foreign key violation (23503) ─
  if (err.code === '23503') {
    const isDelete = req.method === 'DELETE';
    return res.status(400).json({
      success:   false,
      requestId,
      message:   isDelete
        ? 'لا يمكن حذف هذا السجل لوجود بيانات وسجلات أخرى مرتبطة به في النظام'
        : 'مرجع غير صالح في البيانات',
      detail:    IS_PROD ? undefined : err.detail,
    });
  }

  // ── PostgreSQL: check constraint (23514) ──────
  if (err.code === '23514') {
    return res.status(400).json({
      success:  false,
      requestId,
      message:  'قيمة غير مسموح بها في أحد الحقول',
      detail:   IS_PROD ? undefined : err.detail,
    });
  }

  // ── JWT errors ────────────────────────────────
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success:  false,
      requestId,
      message:  'رمز المصادقة غير صالح أو منتهي الصلاحية',
    });
  }

  // ── Generic error ─────────────────────────────
  const status  = err.status || err.statusCode || 500;
  const message = (IS_PROD && status === 500)
    ? 'حدث خطأ داخلي في الخادم'
    : (err.message || 'حدث خطأ داخلي في الخادم');

  res.status(status).json({
    success: false,
    requestId,
    message,
    ...(IS_PROD ? {} : { stack: err.stack }),
  });
};

module.exports = errorHandler;
