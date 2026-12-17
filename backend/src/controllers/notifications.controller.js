/**
 * notifications.controller.js
 * ─────────────────────────────────────────────────
 * REST API Controller for In-App Notifications
 * ─────────────────────────────────────────────────
 */

const { query } = require('../config/database');

/**
 * GET /api/notifications
 * Retrieves recent notifications for the logged-in user
 */
const getNotifications = async (req, res, next) => {
  try {
    const userRole = req.user?.role;
    const userId = req.user?.userId || req.user?.id;
    const limit = parseInt(req.query.limit || '40', 10);

    const { rows } = await query(
      `SELECT notification_id, target_role, title, message, type, data, is_read, created_at
       FROM tbl_notifications
       WHERE (target_role = $1 OR target_role = 'all' OR target_user_id = $2)
       ORDER BY created_at DESC
       LIMIT $3`,
      [userRole, userId, limit]
    );

    const { rows: countRows } = await query(
      `SELECT COUNT(*)::int AS count
       FROM tbl_notifications
       WHERE (target_role = $1 OR target_role = 'all' OR target_user_id = $2)
         AND is_read = FALSE`,
      [userRole, userId]
    );

    res.json({
      success: true,
      data: rows,
      unreadCount: countRows[0]?.count || 0
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/notifications/unread-count
 * Fast endpoint for badge polling
 */
const getUnreadCount = async (req, res, next) => {
  try {
    const userRole = req.user?.role;
    const userId = req.user?.userId || req.user?.id;

    const { rows } = await query(
      `SELECT COUNT(*)::int AS count
       FROM tbl_notifications
       WHERE (target_role = $1 OR target_role = 'all' OR target_user_id = $2)
         AND is_read = FALSE`,
      [userRole, userId]
    );

    res.json({
      success: true,
      unreadCount: rows[0]?.count || 0
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/notifications/:id/read
 * Mark single notification as read
 */
const markAsRead = async (req, res, next) => {
  try {
    const { id } = req.params;
    await query(
      `UPDATE tbl_notifications SET is_read = TRUE WHERE notification_id = $1`,
      [id]
    );
    res.json({ success: true, message: 'تم تحديد الإشعار كمقروء' });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/notifications/read-all
 * Mark all notifications as read for current user
 */
const markAllAsRead = async (req, res, next) => {
  try {
    const userRole = req.user?.role;
    const userId = req.user?.userId || req.user?.id;

    await query(
      `UPDATE tbl_notifications 
       SET is_read = TRUE 
       WHERE (target_role = $1 OR target_role = 'all' OR target_user_id = $2)
         AND is_read = FALSE`,
      [userRole, userId]
    );

    res.json({ success: true, message: 'تم تحديد جميع الإشعارات كمقروءة' });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead
};
