/**
 * routes/notifications.routes.js
 * ─────────────────────────────────────────────────
 * Routes for In-App Notifications
 * ─────────────────────────────────────────────────
 */

const express = require('express');
const router = express.Router();
const notifCtrl = require('../controllers/notifications.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);

// GET /api/notifications
router.get('/', notifCtrl.getNotifications);

// GET /api/notifications/unread-count
router.get('/unread-count', notifCtrl.getUnreadCount);

// PATCH /api/notifications/:id/read
router.patch('/:id/read', notifCtrl.markAsRead);

// PATCH /api/notifications/read-all
router.patch('/read-all', notifCtrl.markAllAsRead);

module.exports = router;
