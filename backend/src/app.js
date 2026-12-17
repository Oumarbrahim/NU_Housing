/**
 * app.js  –  Smart Dormitory API entry point
 * ─────────────────────────────────────────────────
 * Reliability improvements:
 *  - Environment validation on startup
 *  - Debug routes removed (were exposing DB schema & env vars)
 *  - Health check now verifies DB connectivity
 *  - Request IDs added for log tracing
 *  - Response compression enabled
 *  - General API rate limiter applied
 * ─────────────────────────────────────────────────
 */

require('dotenv').config();

// ── Validate critical env vars before anything else ──
const REQUIRED_ENV = ['JWT_SECRET', 'QR_SECRET'];
const missing = REQUIRED_ENV.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`[STARTUP] Missing required environment variables: ${missing.join(', ')}`);
  console.error('[STARTUP] Server will NOT start. Please set them in your .env file.');
  process.exit(1);
}

const express      = require('express');
const cors         = require('cors');
const morgan       = require('morgan');
const path         = require('path');
const compression  = require('compression');
const { v4: uuidv4 } = require('uuid');

const fs           = require('fs');
const routes              = require('./routes/index');
const errorHandler        = require('./middleware/errorHandler');
const { apiLimiter }      = require('./middleware/rateLimiter');
const { ping, query }     = require('./config/database');

const app  = express();
app.set('trust proxy', 1); // Enable trusting reverse proxies (Railway, Vercel)
const PORT = process.env.PORT || 5000;
const IS_PROD = process.env.NODE_ENV === 'production';

// ── Request ID middleware ────────────────────────
// Attaches a unique ID to every request for log tracing
app.use((req, res, next) => {
  req.id = uuidv4();
  res.setHeader('X-Request-ID', req.id);
  next();
});

// ── Core middleware ──────────────────────────────
app.use(compression());                                   // gzip/deflate responses
app.use(cors());                                          // Allow all origins to prevent CORS errors
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan(IS_PROD ? 'combined' : 'dev'));

// ── General rate limiter (all /api routes) ───────
app.use('/api', apiLimiter);

// ── Static file serving ──────────────────────────
app.use('/uploads', express.static(path.resolve(process.env.UPLOAD_DIR || './uploads')));

// ── Dynamic PDF fallback for missing violation PDFs ──
app.get('/uploads/violation_:transNum.pdf', async (req, res, next) => {
  try {
    const { transNum } = req.params;
    const fileName = `violation_${transNum}.pdf`;
    const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
    const filePath = path.join(uploadsDir, fileName);

    if (fs.existsSync(filePath)) {
      return res.sendFile(path.resolve(filePath));
    }

    const { rows: vRows } = await query(
      `SELECT * FROM tbl_violations WHERE transaction_number = $1`,
      [transNum]
    );

    if (vRows.length === 0) {
      return res.status(404).json({ success: false, message: `المسار ${req.path} غير موجود` });
    }

    const violation = vRows[0];

    const { rows: sRows } = await query(
      `SELECT s.student_id, s.full_name, s.university_id, s.apartment_number, r.room_number, s.building_id
       FROM tbl_students s
       LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
       WHERE s.student_id = $1`,
      [violation.student_id]
    );
    const student = sRows[0] || { full_name: 'طالب غير محدد' };

    const { rows: uRows } = await query(
      `SELECT full_name, role FROM tbl_users WHERE user_id = $1`,
      [violation.reported_by]
    );
    const reportedByUser = uRows[0] || { full_name: 'مشرف السكن', role: 'Supervisor' };

    const { compileViolationPDF } = require('./controllers/violations.controller');
    await compileViolationPDF(violation, student, reportedByUser);

    if (fs.existsSync(filePath)) {
      return res.sendFile(path.resolve(filePath));
    }

    res.status(500).json({ success: false, message: 'فشل توليد مستند المخالفة' });
  } catch (err) {
    next(err);
  }
});

// ── Dynamic PDF fallback for missing admission documents ──
app.get('/uploads/admission_doc_:studentId.pdf', async (req, res, next) => {
  try {
    const { studentId } = req.params;
    const fileName = `admission_doc_${studentId}.pdf`;
    const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
    const filePath = path.join(uploadsDir, fileName);

    if (fs.existsSync(filePath)) {
      return res.sendFile(path.resolve(filePath));
    }

    const { generateBothHousingDocuments } = require('./utils/housingDocuments.helper');
    await generateBothHousingDocuments(studentId);

    if (fs.existsSync(filePath)) {
      return res.sendFile(path.resolve(filePath));
    }

    res.status(404).json({ success: false, message: 'فشل إنشاء نموذج القبول والتعهد' });
  } catch (err) {
    next(err);
  }
});

// ── Dynamic PDF fallback for missing custody documents ──
app.get('/uploads/custody_doc_:studentId.pdf', async (req, res, next) => {
  try {
    const { studentId } = req.params;
    const fileName = `custody_doc_${studentId}.pdf`;
    const uploadsDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
    const filePath = path.join(uploadsDir, fileName);

    if (fs.existsSync(filePath)) {
      return res.sendFile(path.resolve(filePath));
    }

    const { generateBothHousingDocuments } = require('./utils/housingDocuments.helper');
    await generateBothHousingDocuments(studentId);

    if (fs.existsSync(filePath)) {
      return res.sendFile(path.resolve(filePath));
    }

    res.status(404).json({ success: false, message: 'فشل إنشاء نموذج استلام العهدة' });
  } catch (err) {
    next(err);
  }
});

// ── API Routes ───────────────────────────────────
app.use('/api', routes);

// ── Welcome ──────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    success:     true,
    message:     'مرحباً بك في واجهة برمجة تطبيقات السكن الطلابي الذكي (Smart Dormitory API). الخادم يعمل بنجاح!',
    healthCheck: '/health',
    docs:        '/api',
  });
});

// ── Health check (includes DB ping) ─────────────
app.get('/health', async (req, res) => {
  try {
    const dbOk = await ping();
    res.json({
      status:    'OK',
      service:   'Smart Dormitory API',
      version:   '1.1.2',
      timestamp: new Date().toISOString(),
      database:  dbOk ? 'connected' : 'unreachable',
    });
  } catch (err) {
    res.status(503).json({
      status:    'DEGRADED',
      service:   'Smart Dormitory API',
      timestamp: new Date().toISOString(),
      database:  'unreachable',
      error:     IS_PROD ? undefined : err.message,
    });
  }
});

// ── 404 handler ──────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, message: `المسار ${req.path} غير موجود` });
});

// ── Global error handler ─────────────────────────
app.use(errorHandler);

// ── Start server ─────────────────────────────────
app.listen(PORT, async () => {
  console.log(`
╔══════════════════════════════════════════════════╗
║   Smart Dormitory API  –  v1.1.2                 ║
║   Running on  http://localhost:${PORT}              ║
║   ENV: ${(process.env.NODE_ENV || 'development').padEnd(38)}║
╚══════════════════════════════════════════════════╝
  `);

  // Auto-migration (runs in all environments — all statements are IF NOT EXISTS safe)
  try {
    const { updateSchema } = require('../update_schema');
    await updateSchema();
    console.log('[DB] Schema migrations completed.');
  } catch (err) {
    console.error('[DB] Migration failed (non-fatal):', err.message);
  }
});

module.exports = app;
