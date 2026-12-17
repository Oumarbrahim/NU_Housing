/**
 * shiftValidator.js
 * ─────────────────────────────────────────────────────────────
 * التحقق من صلاحيات جهاز مكتب الإشراف وتوقيت دوام ورديات الفرق.
 * ─────────────────────────────────────────────────────────────
 */

const { query } = require('../config/database');

/**
 * الحصول على التوقيت الحالي لمدينة الرياض (توقيت المملكة العربية السعودية UTC+3)
 */
const getRiyadhTime = () => {
  const d = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Riyadh',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false
  }).formatToParts(d);

  let hour = 0, minute = 0, second = 0;
  for (const p of parts) {
    if (p.type === 'hour') hour = parseInt(p.value, 10);
    if (p.type === 'minute') minute = parseInt(p.value, 10);
    if (p.type === 'second') second = parseInt(p.value, 10);
  }
  return { hour, minute, second, totalMinutes: hour * 60 + minute };
};

/**
 * تحويل صيغة الوقت "HH:MM:SS" أو "HH:MM" إلى دقائق من منتصف الليل
 */
const parseTimeToMinutes = (timeStr) => {
  if (!timeStr) return null;
  const parts = timeStr.toString().trim().split(':');
  if (parts.length < 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
};

/**
 * التحقق مما إذا كان التوقيت الحالي ضمن وقت الوردية
 * يدعم الورديات النهارية والورديات الليلية التي تتجاوز منتصف الليل
 * مع هامش زمني سماحي (buffer) الافتراضي 30 دقيقة قبل وبعد الوردية
 */
const isCurrentTimeInShift = (startTimeStr, endTimeStr, bufferMinutes = 30) => {
  const startMin = parseTimeToMinutes(startTimeStr);
  const endMin = parseTimeToMinutes(endTimeStr);
  if (startMin === null || endMin === null) return true; // لا يوجد قيد إذا لم تُحدد ساعات

  const { totalMinutes } = getRiyadhTime();

  // وردية عادية (نفس اليوم) مثل: 08:00 إلى 16:00
  if (startMin <= endMin) {
    const minAllowed = Math.max(0, startMin - bufferMinutes);
    const maxAllowed = Math.min(1440, endMin + bufferMinutes);
    return totalMinutes >= minAllowed && totalMinutes <= maxAllowed;
  } else {
    // وردية ليلية تتجاوز منتصف الليل مثل: 22:00 إلى 06:00
    const minAllowed = (startMin - bufferMinutes + 1440) % 1440;
    const maxAllowed = (endMin + bufferMinutes) % 1440;
    return totalMinutes >= minAllowed || totalMinutes <= maxAllowed;
  }
};

/**
 * جلب بيانات وردية الفريق لمستخدم معين
 */
const getUserTeamShift = async (userId, fullName, username) => {
  const sql = `
    SELECT t.team_id, t.team_name, sh.shift_id, sh.shift_name, sh.start_time, sh.end_time
    FROM tbl_staff_members s
    JOIN tbl_teams t ON s.team_id = t.team_id
    JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
    WHERE (
      translate(TRIM(LOWER(s.full_name)), 'أإآة', 'اااه') = translate(TRIM(LOWER($1)), 'أإآة', 'اااه')
      OR s.phone = $2
    ) AND s.is_active = TRUE
    LIMIT 1
  `;
  const { rows } = await query(sql, [fullName || '', username || '']);
  return rows[0] || null;
};

/**
 * جلب بيانات وردية الفريق بواسطة team_id
 */
const getTeamShift = async (teamId) => {
  const sql = `
    SELECT t.team_id, t.team_name, sh.shift_id, sh.shift_name, sh.start_time, sh.end_time
    FROM tbl_teams t
    JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
    WHERE t.team_id = $1
    LIMIT 1
  `;
  const { rows } = await query(sql, [teamId]);
  return rows[0] || null;
};

/**
 * جلب بيانات وردية الفريق لعضو كادر بواسطة staff_id
 */
const getStaffMemberShift = async (staffId) => {
  const sql = `
    SELECT s.staff_id, s.full_name, t.team_id, t.team_name, sh.shift_id, sh.shift_name, sh.start_time, sh.end_time
    FROM tbl_staff_members s
    JOIN tbl_teams t ON s.team_id = t.team_id
    JOIN tbl_roster_shifts sh ON t.shift_id = sh.shift_id
    WHERE s.staff_id = $1 AND s.is_active = TRUE
    LIMIT 1
  `;
  const { rows } = await query(sql, [staffId]);
  return rows[0] || null;
};

/**
 * التحقق مما إذا كان هناك جهاز معتمد لمكتب الإشراف بالنظام
 */
const hasOfficeDevicesConfigured = async () => {
  try {
    const { rows } = await query(
      `SELECT 1 FROM tbl_user_devices WHERE is_office_device = TRUE AND status = 'approved' LIMIT 1`
    );
    return rows.length > 0;
  } catch (err) {
    // If column doesn't exist yet during migration, fail open/safe
    return false;
  }
};

/**
 * التحقق مما إذا كان الجهاز يمثل جهاز مكتب الإشراف المعتمد
 */
const isOfficeDevice = async ({ deviceId, deviceUuid }) => {
  try {
    if (deviceId) {
      const { rows } = await query(
        `SELECT is_office_device, device_uuid FROM tbl_user_devices WHERE device_id = $1`,
        [deviceId]
      );
      if (rows.length > 0 && rows[0].is_office_device) return true;
      if (rows.length > 0 && rows[0].device_uuid) {
        const { rows: uuidRows } = await query(
          `SELECT 1 FROM tbl_user_devices WHERE device_uuid = $1 AND is_office_device = TRUE AND status = 'approved' LIMIT 1`,
          [rows[0].device_uuid]
        );
        if (uuidRows.length > 0) return true;
      }
    }

    if (deviceUuid) {
      const { rows } = await query(
        `SELECT 1 FROM tbl_user_devices WHERE device_uuid = $1 AND is_office_device = TRUE AND status = 'approved' LIMIT 1`,
        [deviceUuid]
      );
      if (rows.length > 0) return true;
    }

    return false;
  } catch (err) {
    return false;
  }
};

module.exports = {
  getRiyadhTime,
  parseTimeToMinutes,
  isCurrentTimeInShift,
  getUserTeamShift,
  getTeamShift,
  getStaffMemberShift,
  hasOfficeDevicesConfigured,
  isOfficeDevice
};
