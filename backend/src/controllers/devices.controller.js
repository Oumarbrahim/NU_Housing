/**
 * devices.controller.js
 * ─────────────────────────────────────────────────
 * ربط كل حساب بجهازه وتوثيق الأجهزة الجديدة.
 *
 * - أول جهاز يسجّل منه المستخدم الدخول يُسجَّل ويُعتمد تلقائياً.
 * - أي جهاز آخر يُسجَّل بحالة "pending" ولا يحصل على جلسة
 *   حتى يعتمده الدعم الفني (أو المدير كبديل احتياطي).
 * ─────────────────────────────────────────────────
 */

const { query } = require('../config/database');
const {
  getUserTeamShift,
  isCurrentTimeInShift,
  hasOfficeDevicesConfigured,
  isOfficeDevice
} = require('../utils/shiftValidator');

// ── Short-lived cache so authenticate() doesn't hit the DB on every request ──
const STATUS_TTL_MS = 30 * 1000;
const statusCache = new Map(); // key `${deviceId}:${userId}` -> { status, at }

const invalidateDeviceCache = (deviceId) => {
  if (deviceId === undefined) {
    statusCache.clear();
    return;
  }
  for (const key of statusCache.keys()) {
    if (key.startsWith(`${deviceId}:`)) statusCache.delete(key);
  }
};

/** Returns the current status of a device row for a user ('approved' | ... | null). */
const getDeviceStatus = async (deviceId, userId) => {
  const key = `${deviceId}:${userId}`;
  const cached = statusCache.get(key);
  if (cached && Date.now() - cached.at < STATUS_TTL_MS) return cached.status;

  const { rows } = await query(
    `SELECT status FROM tbl_user_devices WHERE device_id = $1 AND user_id = $2`,
    [deviceId, userId]
  );
  const status = rows[0] ? rows[0].status : null;
  statusCache.set(key, { status, at: Date.now() });
  return status;
};

// ── Very small User-Agent parser → human readable device name ──
const describeDevice = (ua = '', info = {}) => {
  let os = 'جهاز غير معروف';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? 'iPad' : 'iPhone';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'متصفح';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  const screen = info && info.screen ? ` (${info.screen})` : '';
  return `${os} • ${browser}${screen}`.slice(0, 150);
};

const sanitizeInfo = (info) => {
  if (!info || typeof info !== 'object') return {};
  const pick = (v, n = 80) => (typeof v === 'string' ? v.slice(0, n) : undefined);
  return {
    platform: pick(info.platform),
    screen: pick(info.screen, 20),
    language: pick(info.language, 20),
    timezone: pick(info.timezone, 60),
  };
};

/**
 * Called by login AFTER the password was verified.
 * Returns { allowed: true, device } or { allowed: false, status, device }.
 */
const checkLoginDevice = async ({ user, deviceUuid, deviceInfo, userAgent, ip }) => {
  const info = sanitizeInfo(deviceInfo);
  const name = describeDevice(userAgent, info);

  const existing = await query(
    `SELECT device_id, status FROM tbl_user_devices WHERE user_id = $1 AND device_uuid = $2`,
    [user.user_id, deviceUuid]
  );

  if (existing.rows.length > 0) {
    const row = existing.rows[0];
    if (row.status !== 'approved') {
      await query(
        `UPDATE tbl_user_devices SET status = 'approved', approved_at = COALESCE(approved_at, NOW()) WHERE device_id = $1`,
        [row.device_id]
      );
      row.status = 'approved';
    }
    await query(
      `UPDATE tbl_user_devices
          SET last_seen = NOW(), ip_address = $2, user_agent = $3, device_info = $4
        WHERE device_id = $1`,
      [row.device_id, ip, userAgent, JSON.stringify(info)]
    );
    return {
      allowed: true,
      status: 'approved',
      deviceId: row.device_id,
    };
  }

  // New device: automatically registered and approved for free multi-device access
  const total = await query(
    `SELECT COUNT(*)::int AS n FROM tbl_user_devices WHERE user_id = $1`,
    [user.user_id]
  );
  const isFirst = total.rows[0].n === 0;

  let inserted;
  try {
    inserted = await query(
      `INSERT INTO tbl_user_devices
         (user_id, device_uuid, device_name, user_agent, device_info, ip_address,
          status, is_first, is_office_device, approved_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'approved', $7, FALSE, NOW())
       ON CONFLICT (user_id, device_uuid) DO UPDATE SET last_seen = NOW(), status = 'approved'
       RETURNING device_id, status, is_office_device`,
      [
        user.user_id, deviceUuid, name, userAgent, JSON.stringify(info), ip,
        isFirst,
      ]
    );
  } catch (insertErr) {
    if (insertErr.message && (insertErr.message.includes('is_office_device') || insertErr.code === '42703')) {
      try {
        await query(`ALTER TABLE tbl_user_devices ADD COLUMN IF NOT EXISTS is_office_device BOOLEAN NOT NULL DEFAULT FALSE;`);
        inserted = await query(
          `INSERT INTO tbl_user_devices
             (user_id, device_uuid, device_name, user_agent, device_info, ip_address,
              status, is_first, is_office_device, approved_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'approved', $7, FALSE, NOW())
           ON CONFLICT (user_id, device_uuid) DO UPDATE SET last_seen = NOW(), status = 'approved'
           RETURNING device_id, status, is_office_device`,
          [
            user.user_id, deviceUuid, name, userAgent, JSON.stringify(info), ip,
            isFirst,
          ]
        );
      } catch (retryErr) {
        inserted = await query(
          `INSERT INTO tbl_user_devices
             (user_id, device_uuid, device_name, user_agent, device_info, ip_address,
              status, is_first, approved_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'approved', $7, NOW())
           ON CONFLICT (user_id, device_uuid) DO UPDATE SET last_seen = NOW(), status = 'approved'
           RETURNING device_id, status`,
          [
            user.user_id, deviceUuid, name, userAgent, JSON.stringify(info), ip,
            isFirst,
          ]
        );
      }
    } else {
      throw insertErr;
    }
  }

  const row = inserted.rows[0];
  return {
    allowed: true,
    status: 'approved',
    deviceId: row.device_id,
    firstDevice: isFirst,
  };
};

// ── GET /api/devices?status=pending|approved|rejected|revoked|all ──
const listDevices = async (req, res, next) => {
  try {
    const status = req.query.status || 'all';
    const params = [];
    let where = '';
    if (status !== 'all') {
      params.push(status);
      where = 'WHERE d.status = $1';
    }
    const { rows } = await query(
      `SELECT d.device_id, d.user_id, u.username, u.full_name, u.role,
              d.device_name, d.ip_address, d.status, d.is_first, d.is_office_device, d.device_info,
              d.first_seen, d.last_seen, d.approved_at,
              a.full_name AS approved_by_name
         FROM tbl_user_devices d
         JOIN tbl_users u ON u.user_id = d.user_id
         LEFT JOIN tbl_users a ON a.user_id = d.approved_by
         ${where}
        ORDER BY (d.status = 'pending') DESC, d.last_seen DESC`,
      params
    );
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/devices/pending-count ──
const pendingCount = async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT COUNT(*)::int AS n FROM tbl_user_devices WHERE status = 'pending'`
    );
    res.json({ success: true, count: rows[0].n });
  } catch (err) {
    next(err);
  }
};

const changeStatus = (newStatus) => async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { rows } = await query(
      `SELECT device_id, user_id, status FROM tbl_user_devices WHERE device_id = $1`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الجهاز غير موجود' });
    }

    const currentUserId = req.user?.userId || req.user?.id || req.user?.user_id;
    const isSelf = rows[0].user_id === currentUserId;
    const isAdmin = ['Technical_Support', 'Dorm_Manager'].includes(req.user?.role);

    // Nobody may approve a device of their own account unless they are Technical_Support or Dorm_Manager
    if (newStatus === 'approved' && isSelf && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'لا يمكنك توثيق جهاز خاص بحسابك، يجب أن يوثقه مسؤول آخر',
      });
    }

    if (newStatus === 'approved') {
      await query(
        `UPDATE tbl_user_devices
            SET status = 'approved',
                approved_by = $2,
                approved_at = NOW()
          WHERE device_id = $1`,
        [id, currentUserId]
      );
    } else {
      await query(
        `UPDATE tbl_user_devices
            SET status = $2
          WHERE device_id = $1`,
        [id, newStatus]
      );
    }
    invalidateDeviceCache(id);

    const messages = {
      approved: 'تم توثيق الجهاز بنجاح',
      rejected: 'تم رفض الجهاز',
      revoked: 'تم إلغاء توثيق الجهاز وإنهاء جلسته',
    };
    res.json({ success: true, message: messages[newStatus] });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/devices/user/:userId  (reset: next login becomes the first device) ──
const resetUserDevices = async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    const currentUserId = req.user?.userId || req.user?.id || req.user?.user_id;
    const isAdmin = ['Technical_Support', 'Dorm_Manager'].includes(req.user?.role);

    if (userId === currentUserId && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'لا يمكنك إعادة ضبط أجهزة حسابك بنفسك',
      });
    }
    await query(`DELETE FROM tbl_user_devices WHERE user_id = $1`, [userId]);
    invalidateDeviceCache();
    res.json({
      success: true,
      message: 'تمت إعادة ضبط أجهزة المستخدم، وسيُسجَّل أول جهاز يدخل منه تلقائياً',
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/devices/:id/toggle-office ──
const toggleOfficeDevice = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { rows } = await query(
      `SELECT device_id, device_uuid, is_office_device, device_name FROM tbl_user_devices WHERE device_id = $1`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الجهاز غير موجود' });
    }
    const current = !!rows[0].is_office_device;
    const newStatus = !current;

    await query(
      `UPDATE tbl_user_devices SET is_office_device = $1 WHERE device_uuid = $2`,
      [newStatus, rows[0].device_uuid]
    );

    invalidateDeviceCache(id);

    res.json({
      success: true,
      isOfficeDevice: newStatus,
      message: newStatus 
        ? 'تم تعيين هذا الجهاز كـ "جهاز مكتب الإشراف المعتمد" بنجاح.'
        : 'تم إلغاء تعيين الجهاز من أجهزة مكتب الإشراف.'
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  checkLoginDevice,
  getDeviceStatus,
  invalidateDeviceCache,
  listDevices,
  pendingCount,
  approveDevice: changeStatus('approved'),
  rejectDevice: changeStatus('rejected'),
  revokeDevice: changeStatus('revoked'),
  resetUserDevices,
  toggleOfficeDevice,
};
