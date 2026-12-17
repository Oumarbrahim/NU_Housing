/**
 * routes/index.js  –  Central router
 * ─────────────────────────────────────────────────
 * Maintainability: all business logic lives in
 * dedicated controllers — this file is pure routing.
 * ─────────────────────────────────────────────────
 */

const express = require('express');
const router  = express.Router();

const { authenticate, authorize } = require('../middleware/auth');
const { loginLimiter, scanLimiter } = require('../middleware/rateLimiter');
const { ROLE_GROUPS, ROLES } = require('../config/constants');
const { query } = require('../config/database');

// ── Controllers ───────────────────────────────────
const authCtrl      = require('../controllers/auth.controller');
const studentsCtrl  = require('../controllers/students.controller');
const gateCtrl      = require('../controllers/gate.controller');
const complaintsCtrl= require('../controllers/complaints.controller');
const buildingsCtrl = require('../controllers/buildings.controller');
const dashboardCtrl = require('../controllers/dashboard.controller');
const usersCtrl     = require('../controllers/users.controller');
const termCtrl      = require('../controllers/term.controller');
const reportsCtrl   = require('../controllers/reports.controller');
const maintenanceCtrl = require('../controllers/maintenance.controller');
const roomsCtrl  = require('../controllers/rooms.controller');
const assetsCtrl = require('../controllers/assets.controller');
const devicesCtrl = require('../controllers/devices.controller');

// Device management: Technical Support and Dorm Manager
const DEVICE_ADMINS = ['Technical_Support', 'Dorm_Manager'];

// ============================================================
// AUTH routes  (public — rate limited)
// ============================================================
router.post('/auth/login',           loginLimiter, authCtrl.login);
router.get ('/auth/me',              authenticate, authCtrl.me);
router.post('/auth/change-password', authenticate, authCtrl.changePassword);
router.get (
  '/auth/supervisor-activity',
  authenticate, authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  authCtrl.getSupervisorActivity
);

// ============================================================
// DEVICE binding / approval routes
// ============================================================
router.get   ('/devices',                 authenticate, authorize(...DEVICE_ADMINS), devicesCtrl.listDevices);
router.get   ('/devices/pending-count',   authenticate, authorize(...DEVICE_ADMINS), devicesCtrl.pendingCount);
router.post  ('/devices/:id/approve',     authenticate, authorize(...DEVICE_ADMINS), devicesCtrl.approveDevice);
router.post  ('/devices/:id/reject',      authenticate, authorize(...DEVICE_ADMINS), devicesCtrl.rejectDevice);
router.post  ('/devices/:id/revoke',      authenticate, authorize(...DEVICE_ADMINS), devicesCtrl.revokeDevice);
router.post  ('/devices/:id/toggle-office', authenticate, authorize(...DEVICE_ADMINS), devicesCtrl.toggleOfficeDevice);
router.delete('/devices/user/:userId',    authenticate, authorize(...DEVICE_ADMINS), devicesCtrl.resetUserDevices);

// ============================================================
// STUDENTS routes
// ============================================================
router.get ('/students',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.getAll);

router.get ('/students/:id',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.getById);

router.post('/students',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.create);

router.put ('/students/:id',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.update);

router.post('/students/:id/checkout',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.checkout);

router.post('/students/:id/badge',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.generateBadge);

router.get ('/students/:id/housing-documents',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.getHousingDocuments);

router.post('/students/:id/housing-documents/generate',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.generateHousingDocuments);

router.post('/students/:id/furniture-inspection',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.saveFurnitureInspection);

router.get ('/students/csv-template',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.getCSVTemplate);

router.post('/students/import-csv',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.importBuildingStudents);

router.delete('/students/:id',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.deleteStudent);

// ============================================================
// TERM routes (Manager only)
// ============================================================
router.post('/term/renew',
  authenticate, authorize(...ROLE_GROUPS.MANAGER_ONLY),
  termCtrl.renewAcademicTerm);

// ============================================================
// ROOMS routes
// ============================================================
router.use('/rooms', require('./rooms.routes'));

// ============================================================
// KEY CUSTODY routes
// ============================================================
router.post('/keys/handover', authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS), roomsCtrl.handoverRoomKey);
router.post('/keys/return',   authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS), roomsCtrl.returnRoomKey);
router.post('/keys/lost',     authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS), roomsCtrl.lostRoomKey);

// ============================================================
// RENEWALS routes
// ============================================================
router.use('/renewals', require('./renewal.routes'));

// ============================================================
// SETTINGS routes (Manager only)
// ============================================================
router.use('/settings', require('./settings.routes'));

// ============================================================
// VIOLATIONS routes
// ============================================================
router.use('/violations', require('./violations.routes'));

// ============================================================
// ATTENDANCE & ROSTER routes
// ============================================================
router.use('/attendance', require('./attendance.routes'));
router.use('/notifications', require('./notifications.routes'));



// ============================================================
// BUILDINGS routes
// ============================================================
router.get ('/buildings',
  authenticate,
  buildingsCtrl.getAll);

router.get ('/buildings/:id',
  authenticate,
  buildingsCtrl.getById);

router.get ('/buildings/:id/hierarchy',
  authenticate, authorize(...ROLE_GROUPS.ALL_STAFF),
  buildingsCtrl.getHierarchy);

router.get ('/buildings/:id/students-template',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.getCSVTemplate);

router.post('/buildings/:id/import-students',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  studentsCtrl.importBuildingStudents);

router.put ('/buildings/:id',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  buildingsCtrl.update);

router.delete('/buildings/:id',
  authenticate, authorize(...ROLE_GROUPS.MANAGER_ONLY),
  buildingsCtrl.remove);

router.get ('/facilities/:id',
  authenticate, authorize(...ROLE_GROUPS.ALL_STAFF),
  buildingsCtrl.getFacilityById);

router.post('/buildings',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  buildingsCtrl.create);

router.post('/apartments',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  buildingsCtrl.createApartment);

router.delete('/apartments/:id',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  buildingsCtrl.removeApartment);

router.get('/infrastructure/tree',
  authenticate, authorize(...ROLE_GROUPS.ALL_STAFF),
  buildingsCtrl.getInfrastructureTree);

// ============================================================
// FACILITY ASSETS routes
// ============================================================
router.get   ('/facilities/:facility_id/assets',
  authenticate, authorize(...ROLE_GROUPS.ALL_STAFF),
  assetsCtrl.getFacilityAssets);

router.post  ('/facilities/:facility_id/assets',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  assetsCtrl.addFacilityAsset);

router.put   ('/assets/:asset_id',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  assetsCtrl.updateAsset);

router.delete('/assets/:asset_id',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  assetsCtrl.deleteAsset);

// ============================================================
// GATE routes  (Guards + Management)
// ============================================================
router.post('/gate/scan',
  authenticate, scanLimiter,
  gateCtrl.scan);

router.get('/guards/verify/:university_id',
  authenticate,
  gateCtrl.verifyByUniversityId);

router.get('/gate/verify/:university_id',
  authenticate,
  gateCtrl.verifyByUniversityId);

router.get ('/gate/scans',
  authenticate, authorize(...ROLE_GROUPS.ALL_STAFF),
  gateCtrl.getScans);

router.get ('/gate/stats',
  authenticate, authorize(...ROLE_GROUPS.ALL_STAFF),
  gateCtrl.getGateStats);

router.get ('/gate/outside-students',
  authenticate, authorize(...ROLE_GROUPS.ALL_STAFF),
  gateCtrl.getOutsideStudents);

router.post('/gate/toggle-presence',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  gateCtrl.toggleStudentPresence);

// ============================================================
// COMPLAINTS routes
// ============================================================
router.get ('/complaints',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  complaintsCtrl.getAll);

router.get ('/complaints/assignees',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  complaintsCtrl.getAssignees);

router.post('/complaints',
  authenticate,
  complaintsCtrl.create);

router.patch('/complaints/:id/status',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  complaintsCtrl.updateStatus);

// ============================================================
// DASHBOARD stats
// ============================================================
router.get('/dashboard/stats',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  dashboardCtrl.getStats);

// ============================================================
// AUDIT LOGS  (Manager only)
// ============================================================
router.get('/audit-logs',
  authenticate, authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  async (req, res, next) => {
    try {
      const { action, limit = 100, page = 1 } = req.query;
      const safeLimit = Math.min(parseInt(limit), 500);
      const offset    = (Math.max(parseInt(page), 1) - 1) * safeLimit;

      const conditions = [];
      const params     = [];
      let   i          = 1;

      if (action) {
        conditions.push(`al.action ILIKE $${i}`);
        params.push(`%${action}%`);
        i++;
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

      const { rows } = await query(
        `SELECT al.*, u.username, u.full_name AS user_name
         FROM tbl_audit_logs al
         LEFT JOIN tbl_users u ON u.user_id = al.user_id
         ${where}
         ORDER BY al.created_at DESC
         LIMIT $${i} OFFSET $${i + 1}`,
        [...params, safeLimit, offset]
      );

      res.json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// REPORTS routes
// ============================================================
router.get('/reports/financial',
  authenticate, authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS, ROLES.SUPERVISOR_LEADER, 'Supervisor_Team_Leader'),
  reportsCtrl.getFinancialReport);

router.get('/reports/students',
  authenticate, authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS, ROLES.SUPERVISOR_LEADER, 'Supervisor_Team_Leader'),
  reportsCtrl.getStudentsReport);

router.get('/reports/furniture',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  reportsCtrl.getFurnitureReport);

router.get('/reports/maintenance',
  authenticate, authorize(...ROLE_GROUPS.ALL_STAFF),
  reportsCtrl.getMaintenanceReport);

router.get('/reports/behavioral',
  authenticate, authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS, ROLES.SUPERVISOR_LEADER, 'Supervisor_Team_Leader'),
  reportsCtrl.getBehavioralReport);

router.get('/reports/attendance',
  authenticate, authorize(...ROLE_GROUPS.MANAGEMENT),
  reportsCtrl.getAttendanceReport);


// ============================================================
// MAINTENANCE routes (Supervisor_Maintenance + Manager)
// ============================================================
router.post('/maintenance/requests',
  authenticate, authorize(...ROLE_GROUPS.MAINTENANCE_OPS),
  maintenanceCtrl.createMaintenanceRequest);

router.patch('/maintenance/requests/:id/status',
  authenticate, authorize(...ROLE_GROUPS.STUDENT_OPS),
  maintenanceCtrl.updateMaintenanceRequest);

router.delete('/maintenance/clear-all',
  authenticate, authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  maintenanceCtrl.clearAllMaintenanceRequests);

// ============================================================
// USERS routes (Manager only)
// ============================================================
router.get   ('/users',     authenticate, authorize(...ROLE_GROUPS.ALL_STAFF), usersCtrl.getAll);
router.post  ('/users',     authenticate, authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS), usersCtrl.create);
router.put   ('/users/:id', authenticate, authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS), usersCtrl.update);
router.delete('/users/:id', authenticate, authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS), usersCtrl.remove);

module.exports = router;
