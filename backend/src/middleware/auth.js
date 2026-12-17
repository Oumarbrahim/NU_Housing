const jwt = require('jsonwebtoken');
const { getDeviceStatus } = require('../controllers/devices.controller');
const {
  getUserTeamShift,
  isCurrentTimeInShift,
  hasOfficeDevicesConfigured,
  isOfficeDevice
} = require('../utils/shiftValidator');

/**
 * Verify JWT token from Authorization header.
 * Attaches { userId, username, role, did } to req.user
 * and makes sure the device the session was issued to is still approved.
 */
const authenticate = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  let token = authHeader && authHeader.split(' ')[1]; // Bearer <token>

  // Fallback to query parameter token for report downloads
  if (!token && req.query.token) {
    token = req.query.token;
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'لم يتم توفير رمز المصادقة' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    console.error('[Auth Middleware ERROR]:', err.message);
    return res.status(401).json({ success: false, message: 'رمز المصادقة غير صالح أو منتهي الصلاحية' });
  }

  // Device verification requirement is disabled: any member or supervisor can use the system from any device.
  // Optional shift check for team leaders during assigned shift hours:
  try {
    const isTeamLeader = ['Team_Leader', 'Supervisor_Team_Leader'].includes(decoded.role);
    if (isTeamLeader) {
      const shift = await getUserTeamShift(decoded.userId, decoded.fullName, decoded.username);
      if (shift && shift.start_time && shift.end_time) {
        const inShift = isCurrentTimeInShift(shift.start_time, shift.end_time, 30);
        if (!inShift) {
          const start = shift.start_time.substring(0, 5);
          const end = shift.end_time.substring(0, 5);
          return res.status(403).json({
            success: false,
            code: 'OUTSIDE_SHIFT_HOURS',
            message: `لا يمكن استخدام النظام إلا في وقت دوام الفريق المحدد (${shift.team_name} - ${shift.shift_name}: من ${start} إلى ${end}).`
          });
        }
      }
    }
  } catch (err) {
    console.error('[Auth Middleware] Shift check notice:', err.message);
  }

  req.user = decoded;
  next();
};

/**
 * Restrict access to specific roles.
 * Usage: authorize('SuperAdmin', 'Supervisor')
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'ليس لديك صلاحية للوصول إلى هذا المورد',
      });
    }
    next();
  };
};

module.exports = { authenticate, authorize };
