/**
 * routes/violations.routes.js
 * ─────────────────────────────────────────────────
 * Defines routes for the Disciplinary Violations Management System.
 * Equipped with strict authentication and role-based access control (RBAC).
 * ─────────────────────────────────────────────────
 */

const express = require('express');
const router  = express.Router();

const violationsCtrl = require('../controllers/violations.controller');
const { authenticate, authorize } = require('../middleware/auth');
const { ROLE_GROUPS } = require('../config/constants');

// GET /api/violations -> Retrieve all violations logs
// Accessible by managers and all supervisor roles
router.get(
  '/',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  violationsCtrl.getAllViolations
);

// POST /api/violations -> Submit a new student violation (Autofills location, generates PDF)
// Accessible by managers and all supervisor roles
router.post(
  '/',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  violationsCtrl.createViolation
);

// PUT /api/violations/:violationId/review -> Mutate status safely to Reviewed or Closed
// Restricted to Dorm_Manager and General_Supervisor
router.put(
  '/:violationId/review',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  violationsCtrl.reviewViolation
);

// PUT /api/violations/:violationId -> Update violation details
router.put(
  '/:violationId',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  violationsCtrl.updateViolation
);

// DELETE /api/violations/:violationId -> Delete violation
router.delete(
  '/:violationId',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  violationsCtrl.deleteViolation
);

module.exports = router;
