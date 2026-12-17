/**
 * routes/settings.routes.js
 * ─────────────────────────────────────────────────
 * Routes for reading and managing system settings (tbl_settings).
 * Protected and restricted to Dorm_Manager.
 * ─────────────────────────────────────────────────
 */

const express = require('express');
const router  = express.Router();

const settingsCtrl = require('../controllers/settings.controller');
const { authenticate, authorize } = require('../middleware/auth');
const { ROLE_GROUPS } = require('../config/constants');

// GET /api/settings -> Fetch system settings
router.get(
  '/',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGER_ONLY),
  settingsCtrl.getAllSettings
);

// PUT /api/settings -> Update system settings
router.put(
  '/',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGER_ONLY),
  settingsCtrl.updateSettings
);

module.exports = router;
