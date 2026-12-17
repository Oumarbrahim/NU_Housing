/**
 * routes/renewal.routes.js
 * ─────────────────────────────────────────────────
 * Defines routes for the Seasonal Student Renewal system.
 * Equipped with proper authentication and RBAC middlewares.
 * ─────────────────────────────────────────────────
 */

const express = require('express');
const router  = express.Router();

const renewalCtrl = require('../controllers/renewal.controller');
const { authenticate, authorize } = require('../middleware/auth');
const { ROLES, ROLE_GROUPS } = require('../config/constants');

// GET /api/renewals/status -> Public/Bot check for whether a renewal period is currently open
router.get(
  '/status',
  renewalCtrl.getRenewalPeriodStatus
);

// POST /api/renewals/open -> Open a new renewal period and bulk generate records
// Restricted to Dorm_Manager and General_Supervisor
router.post(
  '/open',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  renewalCtrl.openPeriod
);

// POST /api/renewals/close -> Close/End the active renewal period
// Restricted to Dorm_Manager and General_Supervisor
router.post(
  '/close',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  renewalCtrl.closePeriod
);

// POST /api/renewals/:renewalId/pay -> Confirm receipt & complete student renewal
router.post(
  '/:renewalId/pay',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  renewalCtrl.processPayment
);

// DELETE /api/renewals/:renewalId/receipt -> Supervisor deletes/rejects an uploaded receipt
router.delete(
  '/:renewalId/receipt',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGEMENT),
  renewalCtrl.deleteRenewalReceipt
);

// POST /api/renewals/:studentId/promote -> Manual level promotion by supervisor
router.post(
  '/:studentId/promote',
  authenticate,
  authorize(
    ...ROLE_GROUPS.OPERATIONAL_MANAGERS,
    ROLES.SUPERVISOR_SYSTEM,
    ROLES.SUPERVISOR_LEADER
  ),
  renewalCtrl.promoteStudent
);

// POST /api/renewals/:studentId/transfer-room -> Transfer student to another room
router.post(
  '/:studentId/transfer-room',
  authenticate,
  authorize(
    ...ROLE_GROUPS.OPERATIONAL_MANAGERS,
    ROLES.SUPERVISOR_SYSTEM,
    ROLES.SUPERVISOR_LEADER
  ),
  renewalCtrl.transferStudentRoom
);

// GET /api/renewals/current/stats -> Real-time KPI Dashboard for current open period
// Accessible by Managers and Supervisors (STUDENT_OPS group)
router.get(
  '/current/stats',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  renewalCtrl.getCurrentPeriodStats
);

// GET /api/renewals/ -> Fetch renewals list for the current open period
// Accessible by Managers and Supervisors (STUDENT_OPS group)
router.get(
  '/',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  renewalCtrl.getRenewals
);

// PUT /api/renewals/:renewalId/amount -> Update amount due for student renewal
router.put(
  '/:renewalId/amount',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  renewalCtrl.updateRenewalAmount
);

// POST /api/renewals/submit-receipt -> Student / Telegram Bot submits room preference & payment receipt
router.post(
  '/submit-receipt',
  renewalCtrl.submitRenewalReceipt
);

// ── Dorm Manager ONLY: Revenues Archive & Semesters ──
const DORM_MANAGER_ONLY = [ROLES.MANAGER, 'Admin', 'SuperAdmin'];

// GET /api/renewals/revenues/periods -> List all semesters (open + archived) with revenue totals
router.get(
  '/revenues/periods',
  authenticate,
  authorize(...DORM_MANAGER_ONLY),
  renewalCtrl.getRevenuePeriods
);

// GET /api/renewals/revenues -> Fetch archived revenue records for a selected semester
router.get(
  '/revenues',
  authenticate,
  authorize(...DORM_MANAGER_ONLY),
  renewalCtrl.getRevenuesByPeriod
);

// GET /api/renewals/revenues/:revenueId/receipt -> Serve archived receipt image/PDF (disk or DB backup)
router.get(
  '/revenues/:revenueId/receipt',
  authenticate,
  authorize(...DORM_MANAGER_ONLY),
  renewalCtrl.getRevenueReceiptFile
);

// PUT /api/renewals/revenues/:revenueId -> Edit extracted receipt fields if needed
router.put(
  '/revenues/:revenueId',
  authenticate,
  authorize(...DORM_MANAGER_ONLY),
  renewalCtrl.updateRevenueRecord
);

// DELETE /api/renewals/revenues/periods/:periodId -> Delete all revenues of a semester (and hide if closed)
router.delete(
  '/revenues/periods/:periodId',
  authenticate,
  authorize(...DORM_MANAGER_ONLY),
  renewalCtrl.deleteRevenuePeriod
);

// DELETE /api/renewals/revenues/:revenueId -> Delete a single archived revenue record
router.delete(
  '/revenues/:revenueId',
  authenticate,
  authorize(...DORM_MANAGER_ONLY),
  renewalCtrl.deleteRevenueRecord
);

module.exports = router;
