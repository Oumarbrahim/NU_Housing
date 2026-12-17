/**
 * notification.service.js
 * ─────────────────────────────────────────────────
 * Handles instant notification dispatch for attendance,
 * maintenance, and critical dormitory events.
 * 
 * Channels:
 * 1. In-App Notifications (stored in tbl_notifications)
 * ─────────────────────────────────────────────────
 */

const { query } = require('../config/database');

/**
 * Format time in Arabic format (e.g. "08:35 ص" / "04:15 م")
 */
const formatArabicTime = (dateInput) => {
  const d = dateInput ? new Date(dateInput) : new Date();
  const timeStr = d.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Riyadh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
  return timeStr.replace('AM', 'ص').replace('PM', 'م');
};

/**
 * Format date in YYYY-MM-DD
 */
const formatArabicDate = (dateInput) => {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    return dateInput;
  }
  const d = dateInput ? new Date(dateInput) : new Date();
  return d.toISOString().slice(0, 10);
};

/**
 * Human readable role label
 */
const getRoleLabel = (role) => {
  switch (role) {
    case 'Team_Leader':
    case 'Supervisor_Team_Leader':
    case 'قائد فريق':
      return 'قائد فريق';
    case 'Cleanliness_Officer':
    case 'Supervisor_Cleanliness':
      return 'عضو فريق (نظافة)';
    case 'Maintenance_Officer':
    case 'Supervisor_Maintenance':
      return 'عضو فريق (صيانة)';
    case 'Internal_System_Officer':
    case 'Supervisor_System':
      return 'مسؤول تقنية ونظام';
    case 'Team_Member':
    case 'عضو فريق':
      return 'عضو فريق';
    case 'Gate_Guard':
    case 'Guard':
      return 'حارس بوابة';
    case 'General_Supervisor':
    case 'Supervisor':
      return 'مشرف عام';
    case 'Dorm_Manager':
      return 'مدير السكن';
    default:
      return role || 'عضو كادر';
  }
};

/**
 * Save in-app notification for Manager and General Supervisor
 */
const saveInAppNotification = async ({ title, message, type, data = {} }) => {
  try {
    const targetRoles = ['Dorm_Manager', 'General_Supervisor'];
    for (const role of targetRoles) {
      await query(
        `INSERT INTO tbl_notifications (target_role, title, message, type, data)
         VALUES ($1, $2, $3, $4, $5)`,
        [role, title, message, type, JSON.stringify(data)]
      );
    }
  } catch (err) {
    console.error('[NotificationService] Error saving in-app notification:', err.message);
  }
};

/**
 * Notify Attendance Check-in or Check-out
 */
const notifyAttendanceEvent = async ({
  staffId,
  staffName,
  role,
  teamName,
  action, // 'check_in' | 'check_out'
  status = 'Present',
  time = new Date(),
  date = new Date(),
  operatorName = ''
}) => {
  try {
    const isCheckIn = action === 'check_in';
    const roleLabel = getRoleLabel(role);
    const formattedTime = formatArabicTime(time);
    const formattedDate = formatArabicDate(date);
    const statusLabel = status === 'Late' ? 'متأخر (Late)' : 'حاضر في الموعد (Present)';
    const teamDisplay = teamName ? teamName : 'بدون فريق محدد';

    const actionTitle = isCheckIn ? 'تسجيل حضور' : 'تسجيل انصراف';
    const actionIcon = isCheckIn ? '🟢' : '🔴';

    const title = `${actionTitle}: ${staffName} (${roleLabel})`;
    const inAppMessage = isCheckIn
      ? `سجل ${staffName} (${roleLabel} - ${teamDisplay}) حضوره الساعة ${formattedTime} كـ [${statusLabel}].`
      : `سجل ${staffName} (${roleLabel} - ${teamDisplay}) انصرافه الساعة ${formattedTime}.`;

    // 1. Save In-App Notification
    await saveInAppNotification({
      title,
      message: inAppMessage,
      type: isCheckIn ? 'attendance_check_in' : 'attendance_check_out',
      data: {
        staffId,
        staffName,
        role: roleLabel,
        teamName: teamDisplay,
        action,
        status,
        time: formattedTime,
        date: formattedDate,
        operatorName
      }
    });

  } catch (err) {
    console.error('[NotificationService] notifyAttendanceEvent failed:', err.message);
  }
};

/**
 * Notify Bulk Team Check-in or Check-out
 */
const notifyBulkTeamAttendance = async ({
  teamId,
  teamName,
  count,
  memberNames = [],
  action, // 'check_in' | 'check_out'
  time = new Date(),
  date = new Date(),
  operatorName = ''
}) => {
  try {
    const isCheckIn = action === 'check_in';
    const formattedTime = formatArabicTime(time);
    const formattedDate = formatArabicDate(date);
    const actionTitle = isCheckIn ? 'تسجيل حضور جماعي للفريق' : 'تسجيل انصراف جماعي للفريق';
    const actionIcon = isCheckIn ? '🟢' : '🔴';

    const title = `${actionTitle}: ${teamName} (${count} موظف)`;
    const inAppMessage = `تم تسجيل ${isCheckIn ? 'حضور' : 'انصراف'} ${count} من أعضاء ${teamName} الساعة ${formattedTime}.`;

    // 1. In-App Notification
    await saveInAppNotification({
      title,
      message: inAppMessage,
      type: isCheckIn ? 'team_check_in' : 'team_check_out',
      data: {
        teamId,
        teamName,
        count,
        memberNames,
        action,
        time: formattedTime,
        date: formattedDate,
        operatorName
      }
    });



  } catch (err) {
    console.error('[NotificationService] notifyBulkTeamAttendance failed:', err.message);
  }
};

module.exports = {
  notifyAttendanceEvent,
  notifyBulkTeamAttendance,
  saveInAppNotification,
  formatArabicTime,
  formatArabicDate,
  getRoleLabel
};
