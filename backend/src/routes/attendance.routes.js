/**
 * routes/attendance.routes.js
 * ─────────────────────────────────────────────────
 * Routing module for Dynamic Team Roster & Attendance System.
 * Secured with JWT authentication & explicit Role-Based Access Control (RBAC).
 * ─────────────────────────────────────────────────
 */

const express = require('express');
const router  = express.Router();

const attendanceCtrl = require('../controllers/attendance.controller');
const { authenticate, authorize } = require('../middleware/auth');
const { ROLE_GROUPS, ROLES } = require('../config/constants');

// ============================================================
// ATTENDANCE LOGGING & ROSTERS
// ============================================================

// GET /api/attendance/daily -> Fetch daily attendance log (Supervisors + Manager)
router.get(
  '/daily',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  attendanceCtrl.getDailyAttendance
);

// POST /api/attendance/check-in -> Log employee check-in (Supervisors + Manager)
router.post(
  '/check-in',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  attendanceCtrl.checkInEmployee
);

// POST /api/attendance/check-out -> Log employee check-out (Supervisors + Manager)
router.post(
  '/check-out',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  attendanceCtrl.checkOutEmployee
);

// POST /api/attendance/team-check-in -> Bulk check-in team members
router.post(
  '/team-check-in',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  attendanceCtrl.checkInTeam
);

// POST /api/attendance/team-check-out -> Bulk check-out team members
router.post(
  '/team-check-out',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  attendanceCtrl.checkOutTeam
);

// GET /api/attendance/team-qr/:teamId -> Get dynamic team attendance QR code (Team Leader / Management)
router.get(
  '/team-qr/:teamId',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  attendanceCtrl.getTeamAttendanceQR
);

// POST /api/attendance/scan-qr -> Process scanned attendance QR code for member
router.post(
  '/scan-qr',
  authenticate,
  authorize(...ROLE_GROUPS.ALL_STAFF),
  attendanceCtrl.scanAttendanceQR
);

// ============================================================
// SHIFTS CRUD (Manager & General Supervisor)
// ============================================================

router.get(
  '/shifts',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  attendanceCtrl.getAllShifts
);

router.post(
  '/shifts',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  attendanceCtrl.createShift
);

router.put(
  '/shifts/:id',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  attendanceCtrl.updateShift
);

router.delete(
  '/shifts/:id',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  attendanceCtrl.deleteShift
);

// ============================================================
// TEAMS CRUD (Manager & General Supervisor)
// ============================================================

router.get(
  '/teams',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  attendanceCtrl.getAllTeams
);

router.post(
  '/teams',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  attendanceCtrl.createTeam
);

router.put(
  '/teams/:id',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  attendanceCtrl.updateTeam
);

router.delete(
  '/teams/:id',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  attendanceCtrl.deleteTeam
);

// ============================================================
// STAFF MEMBERS CRUD (Manager & General Supervisor)
// ============================================================

router.get(
  '/staff',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  attendanceCtrl.getAllStaff
);

router.get(
  '/staff/:id',
  authenticate,
  authorize(...ROLE_GROUPS.ALL_STAFF),
  attendanceCtrl.getStaffMemberDetails
);

router.post(
  '/staff',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  attendanceCtrl.createStaff
);

router.put(
  '/staff/:id',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  attendanceCtrl.updateStaff
);

router.delete(
  '/staff/:id',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  attendanceCtrl.deleteStaff
);

module.exports = router;
