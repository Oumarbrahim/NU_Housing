import { useState, useEffect, useCallback, Component } from 'react';
import axios from 'axios';
import { createPortal } from 'react-dom';
import { 
  Activity as ActivityIcon, Clock, ShieldAlert, X, Eye, User, 
  RotateCcw, 
  FileText, CheckCircle2, AlertTriangle, ArrowRightLeft,
  LogIn, UserPlus, UserCheck, UserX, Trash2, IdCard
} from 'lucide-react';
import { API_BASE_URL } from '../config';

// Audit columns may arrive as JSON text (or double-encoded); always normalize to real values
const parseMaybeJson = (v) => {
  let cur = v;
  for (let i = 0; i < 2; i++) {
    if (typeof cur !== 'string') break;
    const t = cur.trim();
    if (!t || !(t.startsWith('{') || t.startsWith('[') || t.startsWith('"'))) break;
    try { cur = JSON.parse(t); } catch { break; }
  }
  return cur;
};

const normalizeLog = (log) => ({
  ...log,
  details: parseMaybeJson(log.details),
  old_value: parseMaybeJson(log.old_value),
  new_value: parseMaybeJson(log.new_value),
});

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const toEntries = (v) => {
  if (v === null || v === undefined || v === '') return [];
  if (isPlainObject(v)) {
    return Object.entries(v).filter(([k, val]) => !IGNORED_PAYLOAD_KEYS.has(k) && val !== null && val !== undefined && val !== '');
  }
  if (Array.isArray(v)) return v.map((x, i) => [`#${i + 1}`, x]);
  return [['details', v]];
};

const getActivitySummary = (log) => {
  if (!log) return '';
  const meta = getActionMeta(log.action);
  const supervisor = log.full_name || 'المشرف';
  const student = log.target_student_name
    ? `للطالب ${log.target_student_name}${log.target_university_id ? ` (الرقم الجامعي: ${log.target_university_id})` : ''}`
    : '';
  const locationParts = [];
  if (log.target_building_name) locationParts.push(log.target_building_name);
  if (log.target_apartment_number) locationParts.push(`شقة ${log.target_apartment_number}`);
  if (log.target_room_number) locationParts.push(`غرفة ${log.target_room_number}`);
  const location = locationParts.length > 0 ? `في ${locationParts.join(' - ')}` : '';

  switch (log.action) {
    case 'USER_LOGIN':
      return `قام ${supervisor} (${getRoleLabel(log.user_role)}) بتسجيل الدخول إلى النظام بنجاح.`;
    case 'PASSWORD_CHANGED':
      return `قام ${supervisor} بتغيير كلمة المرور الخاصة بحسابه.`;
    case 'STUDENT_CREATED':
      return `قام ${supervisor} بتسجيل وإضافة بيانات جديدة ${student} ${location}.`.replace(/\s+/g, ' ').trim();
    case 'STUDENT_UPDATED':
      return `قام ${supervisor} بتحديث بيانات السجل السكني ${student} ${location}.`.replace(/\s+/g, ' ').trim();
    case 'STUDENT_CHECKOUT':
      return `قام ${supervisor} بتسجيل إخلاء طرف ${student} ${location}.`.replace(/\s+/g, ' ').trim();
    case 'STUDENT_DELETED':
      return `قام ${supervisor} بحذف سجل ${student || 'طالب'} ${location} من النظام.`.replace(/\s+/g, ' ').trim();
    case 'STUDENT_ROOM_TRANSFER':
      return `قام ${supervisor} بنقل ${student || 'الطالب'} إلى ${location || 'غرفة جديدة'}.`.replace(/\s+/g, ' ').trim();
    case 'BADGE_GENERATED':
      return `قام ${supervisor} بإصدار وطباعة البطاقة الذكية (QR) ${student} ${location}.`.replace(/\s+/g, ' ').trim();
    case 'FURNITURE_INSPECTION_COMPLETED':
      return `قام ${supervisor} بفحص واعتماد سلامة عهدة الأثاث ${student} ${location}.`.replace(/\s+/g, ' ').trim();
    case 'COMPLAINT_CREATED':
      return `قام ${supervisor} بتسجيل بلاغ/شكوى ${student} ${location}${log.target_description ? `: "${log.target_description}"` : ''}.`.replace(/\s+/g, ' ').trim();
    case 'COMPLAINT_STATUS_CHANGED':
      return `قام ${supervisor} بتحديث حالة البلاغ/الشكوى ${student} ${location}${log.target_status ? ` إلى (${formatFieldValue('status', log.target_status)})` : ''}.`.replace(/\s+/g, ' ').trim();
    case 'VIOLATION_SUBMITTED':
    case 'VIOLATION_RECORDED':
      return `قام ${supervisor} بتسجيل مخالفة سلوكية ${student} ${location}${log.target_description ? ` (${log.target_description})` : ''}.`.replace(/\s+/g, ' ').trim();
    case 'VIOLATION_STATUS_REVIEWED':
    case 'VIOLATION_STATUS_CLOSED':
    case 'VIOLATION_UPDATED':
      return `قام ${supervisor} بمراجعة وتحديث حالة المخالفة ${student} ${location}${log.target_status ? ` إلى (${formatFieldValue('status', log.target_status)})` : ''}.`.replace(/\s+/g, ' ').trim();
    case 'VIOLATION_DELETED':
      return `قام ${supervisor} بحذف المخالفة المسجلة ${student} ${location}.`.replace(/\s+/g, ' ').trim();
    case 'RENEWAL_PAID':
      return `قام ${supervisor} بتوثيق سداد رسوم التجديد ${student}${log.target_amount_paid ? ` بمبلغ ${log.target_amount_paid} ر.س` : ''}.`.replace(/\s+/g, ' ').trim();
    case 'STAFF_CHECK_IN':
    case 'STAFF_QR_CHECK_IN':
    case 'ATTENDANCE_CHECKIN':
      return `تم تسجيل حضور ${log.target_user_name ? `الموظف ${log.target_user_name}` : supervisor}${log.target_team_name ? ` (${log.target_team_name})` : ''}.`;
    case 'STAFF_CHECK_OUT':
    case 'STAFF_QR_CHECK_OUT':
    case 'ATTENDANCE_CHECKOUT':
      return `تم تسجيل انصراف ${log.target_user_name ? `الموظف ${log.target_user_name}` : supervisor}${log.target_team_name ? ` (${log.target_team_name})` : ''}.`;
    case 'TEAM_BULK_CHECK_IN':
      return `قام ${supervisor} بتسجيل التحضير الجماعي لأعضاء ${log.target_team_name || 'الفريق الميداني'}.`;
    case 'UPDATE_ROOM_KEY':
    case 'UPDATE_ROOM_KEY_CODE':
      return `قام ${supervisor} بتحديث بيانات مفتاح ${location || 'الغرفة'}.`;
    default:
      return `قام ${supervisor} بتنفيذ عملية (${meta.label})${student ? ` ${student}` : ''}${ log.target_user_name ? ` للمستخدم ${log.target_user_name}` : ''}${log.target_team_name ? ` (${log.target_team_name})` : ''}${location ? ` ${location}` : ''}.`;
  }
};

const getRoleLabel = (role) => {
  switch (role) {
    case 'Dorm_Manager': return 'مدير السكن';
    case 'Supervisor': case 'General_Supervisor': return 'مشرف عام';
    case 'Supervisor_Team_Leader': case 'Team_Leader': return 'قائد فريق';
    case 'Team_Member': return 'عضو فريق';
    case 'Guard': case 'Gate_Guard': return 'حارس بوابة';
    case 'Technical_Support': return 'الدعم الفني';
    case 'Supervisor_System': case 'Internal_System_Officer': return 'مشرف التقنية والنظام';
    case 'Supervisor_Cleanliness': case 'Cleanliness_Officer': return 'مشرف النظافة';
    case 'Supervisor_Maintenance': case 'Maintenance_Officer': return 'مشرف الصيانة';
    case 'Data_Entry': return 'مدخل بيانات';
    default: return role || 'مشرف';
  }
};

const getTableLabel = (table) => {
  switch (table) {
    case 'tbl_students': return 'سجلات الطلاب';
    case 'tbl_users': return 'حسابات المشرفين والمستخدمين';
    case 'tbl_violations': return 'المخالفات الانضباطية';
    case 'tbl_maintenance_requests': return 'طلبات الصيانة';
    case 'tbl_daily_attendance': return 'سجل الحضور والانصراف';
    case 'tbl_rooms': return 'بيانات الغرف والتسكين';
    case 'tbl_buildings': return 'المباني السكنية';
    case 'tbl_gate_scans': return 'سجلات البوابة';
    case 'tbl_renewals': return 'طلبات التجديد';
    case 'tbl_room_keys': return 'مفاتيح الغرف';
    case 'tbl_room_furniture': return 'أثاث الغرف';
    case 'tbl_apartments': return 'الشقق السكنية';
    case 'tbl_complaints': return 'الشكاوى والبلاغات';
    case 'tbl_teams': return 'الفرق الميدانية';
    case 'tbl_roster_shifts': return 'جدول المناوبات والورديات';
    case 'tbl_staff_members': return 'أعضاء الكادر الميداني';
    case 'tbl_settings': return 'إعدادات النظام';
    default: return table || 'النظام الإداري العام';
  }
};

const IGNORED_PAYLOAD_KEYS = new Set([
  'student_id',
  'room_id',
  'building_id',
  'apartment_id',
  'user_id',
  'registered_by',
  'photo_url',
  'student_image_url',
  'photo',
  'qr_token',
  'password_hash',
  'password',
  'badge_pdf_path',
  'admission_doc_path',
  'custody_doc_path',
  'pdf_report_path',
  'created_at',
  'updated_at',
  'device_id',
  'device_info',
  'userAgent',
  'ip_address',
  'teamId',
  'team_id',
  'leaderId',
  'shift_id',
  'staff_id',
  'attendance_id',
  'verified_by_supervisor_id',
  'violation_id',
  'complaint_id',
  'maintenance_id',
  'renewal_id',
  'period_id',
  'facility_id',
  'asset_id',
  'reported_by',
  'assigned_to',
  'resolved_by',
  'old_room_id',
  'new_room_id',
  'furniture_inspection',
  'furniture_inspected_by',
  'furniture_inspected_at',
  'academic_term',
  'assigned_team_id',
  'enjaz_submitted_by',
  'enjaz_submitted_at'
]);

const getFieldLabel = (field) => {
  const map = {
    full_name: 'الاسم الكامل',
    national_id: 'رقم الهوية الوطنية/الإقامة',
    university_id: 'الرقم الجامعي',
    gender: 'الجنس',
    phone: 'رقم الجوال',
    major: 'التخصص',
    level: 'المستوى الأكاديمي',
    nationality: 'الجنسية',
    student_category: 'فئة الطالب',
    building_name: 'المبنى',
    building_number: 'رقم المبنى',
    room_number: 'رقم الغرفة',
    apartment_number: 'رقم الشقة',
    payment_status: 'حالة السداد',
    is_active: 'حالة الحساب / التسكين',
    isActive: 'حالة الحساب',
    in_dorm: 'التواجد بالسكن',
    check_in_date: 'تاريخ الدخول للسكن',
    checkout_date: 'تاريخ الإخلاء',
    notes: 'ملاحظات',
    role: 'الدور الإداري',
    team_role: 'الدور بالفريق',
    username: 'اسم المستخدم',
    status: 'الحالة',
    severity: 'مستوى الخطورة',
    priority: 'درجة الأهمية',
    description: 'الوصف / التفاصيل',
    violation_details: 'تفاصيل المخالفة',
    violation_time: 'وقت المخالفة',
    issue_description: 'وصف العطل / الصيانة',
    transaction_number: 'رقم المعاملة (منصة إنجاز)',
    assigned_team_name: 'الفريق المكلف بالمتابعة (8ص - 15م)',
    device_id: 'معرّف الجهاز',
    device_info: 'معلومات الجهاز',
    userAgent: 'المتصفح والنظام',
    reason: 'السبب',
    amount_paid: 'المبلغ المدفوع',
    amount_due: 'المبلغ المستحق',
    amount: 'المبلغ',
    paid_at: 'تاريخ السداد',
    period_id: 'رقم فترة التجديد',
    previous_level: 'المستوى السابق',
    new_level: 'المستوى الجديد',
    graduated: 'حالة التخرج',
    student_name: 'اسم الطالب',
    old_room_id: 'الغرفة السابقة',
    new_room_id: 'معرّف الغرفة الجديدة',
    new_room_number: 'رقم الغرفة الجديدة',
    imported_count: 'عدد الطلاب المستوردين',
    errors_count: 'عدد الأخطاء',
    attendance_date: 'تاريخ الحضور',
    check_in_time: 'وقت الحضور',
    check_out_time: 'وقت الانصراف',
    verified_by_supervisor_id: 'معرّف المشرف الموثّق',
    team_name: 'اسم الفريق',
    teamId: 'رقم الفريق',
    team_id: 'رقم الفريق',
    leaderId: 'معرّف قائد الفريق',
    shift_name: 'اسم الوردية / المناوبة',
    shift_id: 'رقم الوردية',
    start_time: 'وقت البداية',
    end_time: 'وقت النهاية',
    dorm_type: 'نوع السكن',
    work_hours: 'ساعات العمل',
    workHours: 'ساعات العمل',
    count: 'العدد',
    targetDate: 'التاريخ المستهدف',
    updatedKeys: 'الإعدادات المعدّلة',
    updatedBy: 'تم التعديل بواسطة',
    executedAt: 'وقت التنفيذ',
    studentsProcessed: 'إجمالي الطلاب المعالجين',
    promoted: 'عدد المرقّين',
    newTerm: 'الفصل الدراسي الجديد',
    facility_id: 'رقم المرفق',
    asset_id: 'رقم الأصل / القطعة',
    assigned_to: 'مسند إلى (معرّف الموظف)',
    resolved_by: 'تم الحل بواسطة',
    resolved_at: 'تاريخ الحل',
    reported_by: 'بلّغ عنه (معرّف المشرف)',
    complaint_id: 'رقم الشكوى',
    maintenance_id: 'رقم طلب الصيانة',
    violation_id: 'رقم المخالفة',
    renewal_id: 'رقم طلب التجديد',
    attendance_id: 'رقم سجل الحضور',
    staff_id: 'رقم الموظف',
    details: 'التفاصيل',
    ip_address: 'عنوان IP',
    old_value: 'القيمة السابقة',
    new_value: 'القيمة الجديدة',
    key: 'المفتاح',
    value: 'القيمة',
    email: 'البريد الإلكتروني',
    room_type: 'نوع الغرفة',
    max_capacity: 'السعة القصوى',
    key_code: 'رمز المفتاح',
    name: 'الاسم',
    title: 'العنوان',
    category: 'التصنيف',
    message: 'الرسالة',
  };
  return map[field] || field;
};

const formatFieldValueRaw = (key, val) => {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') {
    if (key === 'is_active' || key === 'isActive') return val ? 'نشط (مفعل)' : 'غير نشط (معطل)';
    if (key === 'in_dorm') return val ? 'داخل السكن' : 'خارج السكن';
    if (key === 'graduated') return val ? 'نعم (متخرج)' : 'لا';
    return val ? 'نعم (مفعل)' : 'لا (غير مفعل)';
  }

  if (key === 'gender' || key === 'dorm_type') {
    if (val === 'male') return 'طلاب (ذكور)';
    if (val === 'female') return 'طالبات (إناث)';
    if (val === 'both') return 'مشترك (الكل)';
  }
  if (key === 'payment_status' || (key === 'status' && ['Paid', 'Unpaid', 'Exempted', 'Exempt'].includes(val))) {
    if (val === 'Paid') return 'مسدد';
    if (val === 'Unpaid') return 'غير مسدد';
    if (val === 'Exempted' || val === 'Exempt') return 'معفى من الرسوم';
  }
  if (key === 'status') {
    const statusMap = {
      Pending: 'قيد الانتظار',
      'In Progress': 'قيد المعالجة',
      Resolved: 'تم الحل',
      Closed: 'مغلق',
      Submitted: 'مرفوعة للمراجعة',
      Reviewed: 'تمت المراجعة',
      Present: 'حاضر',
      Late: 'متأخر',
      Absent: 'غائب',
      Functional: 'يعمل بحالة جيدة',
    };
    if (statusMap[val]) return statusMap[val];
  }
  if (key === 'priority' || key === 'severity') {
    const prioMap = {
      Low: 'منخفضة',
      Medium: 'متوسطة',
      High: 'عالية',
      Critical: 'حرجة / طارئة',
    };
    if (prioMap[val]) return prioMap[val];
  }
  if (key === 'category') {
    const catMap = {
      Plumbing: 'سباكة',
      Electrical: 'كهرباء',
      Furniture: 'أثاث وعهدة',
      Cleaning: 'نظافة',
      AC: 'تكييف وتبريد',
      Other: 'أخرى',
    };
    if (catMap[val]) return catMap[val];
  }
  if (key === 'student_category') {
    if (val === 'Saudi') return 'طالب سعودي';
    if (val === 'Scholarship_Internal') return 'منحة داخلية';
    if (val === 'Scholarship_External') return 'منحة خارجية';
    if (val === 'Regular_Double') return 'منتظم (غرفة ثنائية)';
    if (val === 'Regular_Triple') return 'منتظم (غرفة ثلاثية)';
  }
  if (key === 'role' || key === 'team_role') {
    return getRoleLabel(val);
  }
  if (key === 'room_number' || key === 'room_id' || key === 'new_room_number' || key === 'old_room_id' || key === 'new_room_id') {
    return String(val).startsWith('غرفة') ? String(val) : `غرفة ${val}`;
  }
  if (key === 'apartment_number') {
    return String(val).startsWith('شقة') ? String(val) : `شقة ${val}`;
  }
  if (key === 'amount_paid' || key === 'amount_due' || key === 'amount') {
    return `${val} ر.س`;
  }
  if (key === 'key_code' && isPlainObject(val) && ('old' in val || 'new' in val)) {
    return `من (${val.old || '—'}) إلى (${val.new || '—'})`;
  }

  if (Array.isArray(val)) return val.join(' ، ');
  if (typeof val === 'object') return JSON.stringify(val, null, 2);
  if ((key === 'created_at' || key === 'updated_at' || /_date$|_at$|_time$|Time$/.test(key)) && typeof val === 'string' && val.length >= 8 && !isNaN(Date.parse(val))) {
    return new Date(val).toLocaleString('ar-SA');
  }
  return String(val);
};

const getCleanPayloadEntries = (payload, log = {}) => {
  if (!payload || typeof payload !== 'object') return [];
  
  const entries = [];
  const processedKeys = new Set();

  const roomNum = payload.room_number || (payload.room_id ? log?.target_room_number : null);
  const buildingName = payload.building_name || (payload.building_id ? log?.target_building_name : null);
  const apartmentNum = payload.apartment_number || log?.target_apartment_number;

  const priorityOrder = [
    'full_name', 'national_id', 'university_id', 'gender',
    'student_category', 'payment_status', 'phone', 'major', 'level', 'nationality'
  ];

  priorityOrder.forEach(k => {
    if (k in payload && !IGNORED_PAYLOAD_KEYS.has(k)) {
      entries.push([k, payload[k]]);
      processedKeys.add(k);
    }
  });

  if (buildingName) {
    entries.push(['building_name', buildingName]);
  }
  if (apartmentNum) {
    entries.push(['apartment_number', apartmentNum]);
  }
  if (roomNum) {
    entries.push(['room_number', roomNum]);
  }

  Object.entries(payload).forEach(([k, v]) => {
    if (!processedKeys.has(k) && !IGNORED_PAYLOAD_KEYS.has(k) && k !== 'building_name' && k !== 'apartment_number' && k !== 'room_number') {
      entries.push([k, v]);
    }
  });

  return entries;
};

const getActionMeta = (action) => {
  const actions = {
    'USER_LOGIN': { 
      label: 'تسجيل دخول للنظام', 
      icon: <LogIn size={15} />, 
      color: '#10b981', 
      bg: 'rgba(16, 185, 129, 0.15)', 
      border: 'rgba(16, 185, 129, 0.3)' 
    },
    'PASSWORD_CHANGED': { 
      label: 'تغيير كلمة المرور', 
      icon: <CheckCircle2 size={15} />, 
      color: '#f59e0b', 
      bg: 'rgba(245, 158, 11, 0.15)', 
      border: 'rgba(245, 158, 11, 0.3)' 
    },
    'STUDENT_CREATED': { 
      label: 'إضافة طالب جديد', 
      icon: <UserPlus size={15} />, 
      color: '#10b981', 
      bg: 'rgba(16, 185, 129, 0.15)', 
      border: 'rgba(16, 185, 129, 0.3)' 
    },
    'STUDENT_UPDATED': { 
      label: 'تحديث بيانات طالب', 
      icon: <ArrowRightLeft size={15} />, 
      color: '#3b82f6', 
      bg: 'rgba(59, 130, 246, 0.15)', 
      border: 'rgba(59, 130, 246, 0.3)' 
    },
    'STUDENT_CHECKOUT': { 
      label: 'تسجيل إخلاء طرف طالب', 
      icon: <UserX size={15} />, 
      color: '#f59e0b', 
      bg: 'rgba(245, 158, 11, 0.15)', 
      border: 'rgba(245, 158, 11, 0.3)' 
    },
    'STUDENT_DELETED': { 
      label: 'حذف طالب نهائياً', 
      icon: <Trash2 size={15} />, 
      color: '#ef4444', 
      bg: 'rgba(239, 68, 68, 0.15)', 
      border: 'rgba(239, 68, 68, 0.3)' 
    },
    'BADGE_GENERATED': { 
      label: 'إصدار / طباعة بطاقة QR', 
      icon: <IdCard size={15} />, 
      color: '#8b5cf6', 
      bg: 'rgba(139, 92, 246, 0.15)', 
      border: 'rgba(139, 92, 246, 0.3)' 
    },
    'VIOLATION_RECORDED': { 
      label: 'تسجيل مخالفة انضباطية', 
      icon: <AlertTriangle size={15} />, 
      color: '#ef4444', 
      bg: 'rgba(239, 68, 68, 0.15)', 
      border: 'rgba(239, 68, 68, 0.3)' 
    },
    'VIOLATION_UPDATED': { 
      label: 'تحديث حالة مخالفة', 
      icon: <ArrowRightLeft size={15} />, 
      color: '#f59e0b', 
      bg: 'rgba(245, 158, 11, 0.15)', 
      border: 'rgba(245, 158, 11, 0.3)' 
    },
    'ATTENDANCE_CHECKIN': { 
      label: 'تسجيل حضور شفت', 
      icon: <UserCheck size={15} />, 
      color: '#10b981', 
      bg: 'rgba(16, 185, 129, 0.15)', 
      border: 'rgba(16, 185, 129, 0.3)' 
    },
    'ATTENDANCE_CHECKOUT': { 
      label: 'تسجيل انصراف شفت', 
      icon: <UserX size={15} />, 
      color: '#f59e0b', 
      bg: 'rgba(245, 158, 11, 0.15)', 
      border: 'rgba(245, 158, 11, 0.3)' 
    },
    'MAINTENANCE_CREATED': { 
      label: 'رفع بلاغ صيانة', 
      icon: <ActivityIcon size={15} />, 
      color: '#3b82f6', 
      bg: 'rgba(59, 130, 246, 0.15)', 
      border: 'rgba(59, 130, 246, 0.3)' 
    },
    'USER_CREATED': { 
      label: 'إنشاء حساب مستخدم', 
      icon: <UserPlus size={15} />, 
      color: '#10b981', 
      bg: 'rgba(16, 185, 129, 0.15)', 
      border: 'rgba(16, 185, 129, 0.3)' 
    },
    'USER_UPDATED': { 
      label: 'تعديل حساب مستخدم', 
      icon: <ArrowRightLeft size={15} />, 
      color: '#3b82f6', 
      bg: 'rgba(59, 130, 246, 0.15)', 
      border: 'rgba(59, 130, 246, 0.3)' 
    },
    'USER_DELETED': { 
      label: 'حذف حساب مستخدم', 
      icon: <Trash2 size={15} />, 
      color: '#ef4444', 
      bg: 'rgba(239, 68, 68, 0.15)', 
      border: 'rgba(239, 68, 68, 0.3)' 
    },
  };
  if (!actions[action]) {
    const generic = {
      RENEWAL_PAID: 'تسجيل سداد تجديد',
      RENEWAL_APPROVED: 'اعتماد طلب تجديد',
      RENEWAL_REJECTED: 'رفض طلب تجديد',
      RENEWAL_UPGRADED: 'ترقية طالب بعد التجديد',
      RENEWAL_AMOUNT_UPDATED: 'تعديل رسوم التجديد',
      STUDENT_PROMOTED: 'ترقية المستوى الأكاديمي لطالب',
      STUDENT_ROOM_TRANSFER: 'نقل طالب إلى غرفة أخرى',
      FURNITURE_INSPECTION_COMPLETED: 'فحص واعتماد عهدة الأثاث',
      TERM_RENEWAL_EXECUTED: 'تجديد وترقية الفصل الدراسي',
      COMPLAINT_CREATED: 'تسجيل شكوى / بلاغ طالب',
      COMPLAINT_STATUS_CHANGED: 'تحديث حالة شكوى',
      MAINTENANCE_REQUEST_CREATED: 'رفع طلب صيانة مرافق',
      MAINTENANCE_REQUEST_UPDATED: 'تحديث حالة طلب صيانة',
      ALL_MAINTENANCE_REQUESTS_CLEARED: 'تصفير سجلات الصيانة والشكاوى',
      VIOLATION_SUBMITTED: 'تسجيل مخالفة سلوكية',
      VIOLATION_STATUS_REVIEWED: 'مراجعة مخالفة انضباطية',
      VIOLATION_STATUS_CLOSED: 'إغلاق مخالفة انضباطية',
      VIOLATION_DELETED: 'حذف مخالفة سلوكية',
      STAFF_CHECK_IN: 'تسجيل حضور موظف',
      STAFF_CHECK_OUT: 'تسجيل انصراف موظف',
      STAFF_QR_CHECK_IN: 'تسجيل حضور عبر رمز QR',
      STAFF_QR_CHECK_OUT: 'تسجيل انصراف عبر رمز QR',
      TEAM_BULK_CHECK_IN: 'تحضير جماعي لأعضاء فريق',
      TEAM_BULK_CHECK_OUT: 'انصراف جماعي لأعضاء فريق',
      SHIFT_CREATED: 'إضافة وردية / مناوبة',
      SHIFT_UPDATED: 'تعديل وردية / مناوبة',
      SHIFT_DELETED: 'حذف وردية / مناوبة',
      TEAM_CREATED: 'إنشاء فريق ميداني',
      TEAM_UPDATED: 'تعديل بيانات فريق',
      TEAM_DELETED: 'حذف فريق ميداني',
      STAFF_CREATED: 'إضافة عضو كادر ميداني',
      STAFF_UPDATED: 'تعديل بيانات عضو كادر',
      STAFF_DELETED: 'حذف عضو كادر ميداني',
      USER_DEACTIVATED: 'تعطيل حساب مستخدم',
      UPDATE_ROOM_KEY: 'تحديث مفتاح الغرفة',
      UPDATE_ROOM_KEY_CODE: 'تحديث رمز مفتاح الغرفة',
      UPDATE_SETTINGS: 'تحديث إعدادات النظام',
    };
    if (generic[action]) {
      return { label: generic[action], icon: <ActivityIcon size={15} />, color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.15)', border: 'rgba(56, 189, 248, 0.3)' };
    }
  }
  return actions[action] || { 
    label: action, 
    icon: <ActivityIcon size={15} />, 
    color: '#38bdf8', 
    bg: 'rgba(56, 189, 248, 0.15)', 
    border: 'rgba(56, 189, 248, 0.3)' 
  };
};

// Always returns a renderable string (never an object) so one odd value can't crash the modal
const formatFieldValue = (key, val) => {
  try {
    const out = formatFieldValueRaw(key, val);
    if (typeof out === 'string') return out;
    if (out === null || out === undefined) return '—';
    return typeof out === 'object' ? JSON.stringify(out, null, 2) : String(out);
  } catch {
    return typeof val === 'object' ? JSON.stringify(val) : String(val);
  }
};

// If anything inside the details modal throws, still show the raw data plus the error
class DetailsErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    console.error('[Activity details modal]', error);
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const { log, onClose } = this.props;
    return (
      <div
        role="dialog"
        aria-modal="true"
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 99999, padding: '1rem' }}
        onClick={onClose}
      >
        <div
          className="glass-card"
          style={{ width: '100%', maxWidth: '780px', maxHeight: '90vh', overflowY: 'auto', padding: '1.75rem', borderRadius: '16px', border: '1px solid rgba(59,130,246,0.4)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <h2 style={{ marginTop: 0, color: '#fff' }}>تفاصيل النشاط</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>{getActivitySummary(log)}</p>
          <button className="btn btn-primary" onClick={onClose}>إغلاق</button>
        </div>
      </div>
    );
  }
}

const Activity = () => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedLog, setSelectedLog] = useState(null);

  // Details modal: close with Escape and lock background scroll while open
  useEffect(() => {
    if (!selectedLog) return undefined;
    const onKeyDown = (e) => { if (e.key === 'Escape') setSelectedLog(null); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [selectedLog]);

  const fetchActivity = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/auth/supervisor-activity?limit=2000`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success && Array.isArray(res.data.data)) {
        setLogs(res.data.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      await Promise.resolve();
      if (!active) return;
      fetchActivity();
    };
    load();
    return () => { active = false; };
  }, [fetchActivity]);

  return (
    <div className="fade-in" style={{ paddingBottom: '3rem' }}>
      {/* ── Topbar ── */}
      <div className="topbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', margin: 0 }}>
            <ActivityIcon size={28} style={{ color: 'var(--accent-primary)' }} />
            نشاط المشرفين والعمليات
          </h1>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <button 
            className="btn btn-secondary" 
            onClick={() => fetchActivity()}
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}
          >
            <RotateCcw size={16} className={loading ? 'spin' : ''} />
            تحديث السجل
          </button>
          <div className="status-badge" style={{ background: 'rgba(139, 92, 246, 0.2)', color: '#a78bfa', border: '1px solid rgba(139, 92, 246, 0.3)' }}>
            <ShieldAlert size={16} /> التدقيق والرقابة الإدارية
          </div>
        </div>
      </div>

      {/* ── Activity Table ── */}
      <div className="glass-card slide-up" style={{ transform: 'none' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={20} style={{ color: '#60a5fa' }} />
            سجل العمليات
          </h2>
          <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.05)', padding: '0.3rem 0.6rem', borderRadius: '6px' }}>
            💡 اضغط على أي سطر لعرض كامل التفاصيل
          </span>
        </div>

        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '60px' }}>#</th>
                <th>المشرف المنفذ</th>
                <th>نوع العملية</th>
                <th>السجل المستهدف</th>
                <th>التاريخ والوقت</th>
                <th style={{ textAlign: 'center' }}>التفاصيل</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '3.5rem' }}>
                    <div className="spinner" style={{ margin: '0 auto' }}></div>
                    <p style={{ marginTop: '1rem', color: 'var(--text-muted)' }}>جاري تحميل سجل النشاطات...</p>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '3.5rem', color: 'var(--text-muted)' }}>
                    لا توجد عمليات مسجلة حالياً
                  </td>
                </tr>
              ) : (
                logs.map((log, index) => {
                  const actionMeta = getActionMeta(log.action);
                  return (
                    <tr 
                      key={log.log_id || index}
                      onClick={() => {
                        setSelectedLog(normalizeLog(log));
                      }}
                      style={{ cursor: 'pointer', transition: 'background 0.15s ease' }}
                      className="hover-row"
                    >
                      <td style={{ color: 'var(--text-muted)', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                        {log.log_id || index + 1}
                      </td>

                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <div style={{
                            width: '32px', height: '32px', borderRadius: '50%',
                            background: 'linear-gradient(135deg, rgba(59,130,246,0.2), rgba(147,51,234,0.2))',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: '#93c5fd', fontWeight: 'bold', fontSize: '0.85rem', flexShrink: 0
                          }}>
                            {log.full_name ? log.full_name.charAt(0) : 'م'}
                          </div>
                          <div>
                            <div style={{ fontWeight: '600', color: '#ffffff' }}>{log.full_name}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {getRoleLabel(log.user_role)}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span 
                          style={{ 
                            display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                            padding: '0.3rem 0.65rem', borderRadius: '8px', fontSize: '0.82rem',
                            fontWeight: '600', color: actionMeta.color, background: actionMeta.bg,
                            border: `1px solid ${actionMeta.border}`
                          }}
                        >
                          {actionMeta.icon}
                          {actionMeta.label}
                        </span>
                      </td>

                      <td>
                        {log.target_student_name ? (
                          <div>
                            <div style={{ fontWeight: '600', color: '#93c5fd' }}>{log.target_student_name}</div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              رقم جامعي: {log.target_university_id || '—'}
                              {log.target_room_number ? ` • غرفة ${log.target_room_number}` : ''}
                            </div>
                          </div>
                        ) : log.target_user_name ? (
                          <div>
                            <div style={{ fontWeight: '600', color: '#c084fc' }}>
                              {log.target_user_name}
                            </div>
                            {log.target_team_name && (
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                {log.target_team_name}
                              </div>
                            )}
                          </div>
                        ) : log.target_team_name ? (
                          <div style={{ fontWeight: '600', color: '#38bdf8' }}>
                            فريق: {log.target_team_name}
                          </div>
                        ) : log.target_shift_name ? (
                          <div style={{ fontWeight: '600', color: '#fbbf24' }}>
                            وردية: {log.target_shift_name}
                          </div>
                        ) : log.target_room_number ? (
                          <div>
                            <div style={{ fontWeight: '600', color: '#34d399' }}>غرفة {log.target_room_number}</div>
                            {log.target_building_name && (
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{log.target_building_name}</div>
                            )}
                          </div>
                        ) : log.target_transaction_number ? (
                          <span style={{ fontFamily: 'monospace', color: '#fbbf24', fontWeight: '600' }}>
                            معاملة: {log.target_transaction_number}
                          </span>
                        ) : log.target_table ? (
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                            {getTableLabel(log.target_table)}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>

                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                          <Clock size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                          {new Date(log.created_at).toLocaleString('ar-SA')}
                        </div>
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        <button
                          className="btn btn-secondary"
                          style={{ padding: '0.35rem 0.7rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLog(normalizeLog(log));
                          }}
                        >
                          <Eye size={14} /> تفاصيل
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Operation Details Modal ── */}
      {selectedLog && createPortal(
        <DetailsErrorBoundary key={selectedLog.log_id} log={selectedLog} onClose={() => setSelectedLog(null)}>
        <div 
          className="details-overlay-anim"
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0, 0, 0, 0.85)', backdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 99999, padding: '1rem'
          }}
          onClick={() => setSelectedLog(null)}
        >
          <div 
            className="glass-card details-panel-anim"
            style={{
              width: '100%', maxWidth: '780px', overscrollBehavior: 'contain', maxHeight: '90vh', overflowY: 'auto',
              border: '1px solid rgba(59, 130, 246, 0.4)', borderRadius: '16px',
              padding: '1.75rem', position: 'relative', boxShadow: '0 20px 50px rgba(0,0,0,0.6)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '1.25rem', marginBottom: '1.5rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.4rem' }}>
                  <span
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                      padding: '0.4rem 0.8rem', borderRadius: '8px', fontSize: '0.9rem',
                      fontWeight: 'bold', color: getActionMeta(selectedLog.action).color,
                      background: getActionMeta(selectedLog.action).bg,
                      border: `1px solid ${getActionMeta(selectedLog.action).border}`
                    }}
                  >
                    {getActionMeta(selectedLog.action).icon}
                    {getActionMeta(selectedLog.action).label}
                  </span>
                </div>
                <h2 style={{ margin: 0, fontSize: '1.35rem', color: '#ffffff' }}>تفاصيل نشاط المشرف</h2>
              </div>
              <button 
                className="btn btn-secondary" 
                style={{ padding: '0.4rem', borderRadius: '50%' }}
                onClick={() => setSelectedLog(null)}
                aria-label="إغلاق"
              >
                <X size={20} />
              </button>
            </div>

            {/* Info Cards Grid: Supervisor Info & Date/Time */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
              {/* Supervisor Info */}
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#60a5fa', marginBottom: '0.6rem', fontSize: '0.9rem', fontWeight: 'bold' }}>
                  <User size={16} /> معلومات المشرف المنفذ
                </div>
                <div style={{ fontWeight: 'bold', fontSize: '1.1rem', color: '#ffffff' }}>{selectedLog.full_name || '—'}</div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.3rem' }}>
                  المسمى الوظيفي: <strong style={{ color: '#93c5fd' }}>{getRoleLabel(selectedLog.user_role)}</strong>
                </div>
              </div>

              {/* Timing Info */}
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#34d399', marginBottom: '0.6rem', fontSize: '0.9rem', fontWeight: 'bold' }}>
                  <Clock size={16} /> التاريخ والتوقيت
                </div>
                <div style={{ fontWeight: 'bold', color: '#ffffff', fontSize: '0.95rem' }}>
                  {new Date(selectedLog.created_at).toLocaleDateString('ar-SA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                </div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.3rem' }}>
                  التوقيت: <strong style={{ color: '#34d399' }}>{new Date(selectedLog.created_at).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</strong>
                </div>
              </div>
            </div>

            {/* Activity Narrative Summary Card */}
            <div style={{ background: 'rgba(16, 185, 129, 0.06)', border: '1px solid rgba(16, 185, 129, 0.25)', borderRadius: '12px', padding: '1rem 1.25rem', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#34d399', marginBottom: '0.5rem', fontWeight: 'bold', fontSize: '0.95rem' }}>
                <ActivityIcon size={16} /> تفاصيل النشاط المنفذ
              </div>
              <div style={{ color: '#ffffff', fontSize: '1rem', fontWeight: '600', lineHeight: 1.7 }}>
                {getActivitySummary(selectedLog)}
              </div>
            </div>

            {/* Target Information Card (if applicable) */}
            {(selectedLog.target_student_name ||
              selectedLog.target_user_name ||
              selectedLog.target_team_name ||
              selectedLog.target_shift_name ||
              selectedLog.target_transaction_number ||
              selectedLog.target_description ||
              selectedLog.target_status ||
              selectedLog.target_room_number ||
              selectedLog.target_building_name) && (
              <div style={{ background: 'rgba(59, 130, 246, 0.05)', border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: '12px', padding: '1rem', marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#93c5fd', marginBottom: '0.75rem', fontWeight: 'bold', fontSize: '0.95rem' }}>
                  <FileText size={16} /> البيانات المرتبطة بالنشاط
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                  {selectedLog.target_table && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>القسم الإداري:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem' }}>
                        {getTableLabel(selectedLog.target_table)}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_student_name && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>الطالب المعني:</span>
                      <div style={{ fontWeight: 'bold', color: '#60a5fa', marginTop: '0.15rem' }}>
                        {selectedLog.target_student_name}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_university_id && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>الرقم الجامعي:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem' }}>
                        {selectedLog.target_university_id}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_building_name && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>المبنى:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem' }}>
                        {selectedLog.target_building_name}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_apartment_number && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>رقم الشقة:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem' }}>
                        شقة {selectedLog.target_apartment_number}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_room_number && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>رقم الغرفة:</span>
                      <div style={{ fontWeight: 'bold', color: '#34d399', marginTop: '0.15rem' }}>
                        غرفة {selectedLog.target_room_number}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_user_name && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>الموظف / المستخدم المعني:</span>
                      <div style={{ fontWeight: 'bold', color: '#c084fc', marginTop: '0.15rem' }}>
                        {selectedLog.target_user_name}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_team_name && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>الفريق الميداني:</span>
                      <div style={{ fontWeight: 'bold', color: '#38bdf8', marginTop: '0.15rem' }}>
                        {selectedLog.target_team_name}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_shift_name && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>الوردية / المناوبة:</span>
                      <div style={{ fontWeight: 'bold', color: '#fbbf24', marginTop: '0.15rem' }}>
                        {selectedLog.target_shift_name}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_transaction_number && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>رقم المعاملة:</span>
                      <div style={{ fontWeight: 'bold', color: '#fbbf24', marginTop: '0.15rem' }}>
                        {selectedLog.target_transaction_number}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_status && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>الحالة الحالية:</span>
                      <div style={{ fontWeight: 'bold', color: '#34d399', marginTop: '0.15rem' }}>
                        {formatFieldValue('status', selectedLog.target_status)}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_complaint_category && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>تصنيف البلاغ:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem' }}>
                        {formatFieldValue('category', selectedLog.target_complaint_category)}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_complaint_priority && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>درجة الأهمية:</span>
                      <div style={{ fontWeight: '600', color: '#fbbf24', marginTop: '0.15rem' }}>
                        {formatFieldValue('priority', selectedLog.target_complaint_priority)}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_amount_due != null && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>المبلغ المستحق:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem' }}>
                        {formatFieldValue('amount_due', selectedLog.target_amount_due)}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_amount_paid != null && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>المبلغ المدفوع:</span>
                      <div style={{ fontWeight: 'bold', color: '#34d399', marginTop: '0.15rem' }}>
                        {formatFieldValue('amount_paid', selectedLog.target_amount_paid)}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_attendance_date && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>تاريخ التحضير:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem' }}>
                        {formatFieldValue('attendance_date', selectedLog.target_attendance_date)}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_check_in_time && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>وقت الحضور:</span>
                      <div style={{ fontWeight: '600', color: '#34d399', marginTop: '0.15rem' }}>
                        {formatFieldValue('check_in_time', selectedLog.target_check_in_time)}
                      </div>
                    </div>
                  )}
                  {selectedLog.target_check_out_time && (
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>وقت الانصراف:</span>
                      <div style={{ fontWeight: '600', color: '#f59e0b', marginTop: '0.15rem' }}>
                        {formatFieldValue('check_out_time', selectedLog.target_check_out_time)}
                      </div>
                    </div>
                  )}
                </div>
                {selectedLog.target_description && (
                  <div style={{ marginTop: '0.85rem', paddingTop: '0.75rem', borderTop: '1px solid rgba(59, 130, 246, 0.2)' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>وصف النشاط / البلاغ / المخالفة:</span>
                    <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.25rem', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                      {selectedLog.target_description}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Additional human-readable details (if any exist after filtering programmatic keys) */}
            {toEntries(selectedLog.details).length > 0 && (
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '1rem', marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#fbbf24', marginBottom: '0.75rem', fontWeight: 'bold', fontSize: '0.95rem' }}>
                  <FileText size={16} /> إيضاحات إضافية للنشاط
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                  {toEntries(selectedLog.details).map(([key, val]) => (
                    <div key={key}>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>{getFieldLabel(key)}:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem', wordBreak: 'break-word', fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>
                        {formatFieldValue(key, val, selectedLog)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Changes Comparison (Update: old_value vs new_value) */}
            {isPlainObject(selectedLog.old_value) && isPlainObject(selectedLog.new_value) && (
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '1rem', marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#60a5fa', marginBottom: '0.75rem', fontWeight: 'bold', fontSize: '0.95rem' }}>
                  <ArrowRightLeft size={16} /> التغييرات التي تمت في النشاط
                </div>
                <div className="table-container" style={{ maxHeight: '250px', overflowY: 'auto' }}>
                  <table className="data-table" style={{ fontSize: '0.85rem' }}>
                    <thead>
                      <tr>
                        <th>البيان</th>
                        <th style={{ color: 'var(--accent-warning)' }}>قبل التعديل</th>
                        <th style={{ color: 'var(--accent-active)' }}>بعد التعديل</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.keys({ ...(typeof selectedLog.new_value === 'object' ? selectedLog.new_value : {}), ...(typeof selectedLog.old_value === 'object' ? selectedLog.old_value : {}) })
                        .filter(key => !IGNORED_PAYLOAD_KEYS.has(key))
                        .map((key) => {
                          const oldVal = selectedLog.old_value ? selectedLog.old_value[key] : undefined;
                          const newVal = selectedLog.new_value ? selectedLog.new_value[key] : undefined;
                          const isChanged = JSON.stringify(oldVal) !== JSON.stringify(newVal);
                          return (
                            <tr key={key} style={{ background: isChanged ? 'rgba(59,130,246,0.07)' : 'transparent' }}>
                              <td style={{ fontWeight: '600', color: '#ffffff' }}>{getFieldLabel(key)}</td>
                              <td style={{ color: 'var(--accent-warning)' }}>
                                {formatFieldValue(key, oldVal, selectedLog)}
                              </td>
                              <td style={{ color: 'var(--accent-active)', fontWeight: 'bold' }}>
                                {formatFieldValue(key, newVal, selectedLog)}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* New Value (for Creations / Registrations) */}
            {!selectedLog.old_value && selectedLog.new_value && typeof selectedLog.new_value === 'object' && getCleanPayloadEntries(selectedLog.new_value, selectedLog).length > 0 && (
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '1rem', marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#34d399', marginBottom: '0.75rem', fontWeight: 'bold', fontSize: '0.95rem' }}>
                  <CheckCircle2 size={16} /> البيانات المسجلة في النشاط
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                  {getCleanPayloadEntries(selectedLog.new_value, selectedLog).map(([key, val]) => (
                    <div key={key}>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>{getFieldLabel(key)}:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem', wordBreak: 'break-word', fontSize: '0.9rem' }}>
                        {formatFieldValue(key, val, selectedLog)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Old Value (for Deletions) */}
            {selectedLog.old_value && !selectedLog.new_value && typeof selectedLog.old_value === 'object' && getCleanPayloadEntries(selectedLog.old_value, selectedLog).length > 0 && (
              <div style={{ background: 'rgba(239, 68, 68, 0.05)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '12px', padding: '1rem', marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#f87171', marginBottom: '0.75rem', fontWeight: 'bold', fontSize: '0.95rem' }}>
                  <Trash2 size={16} /> بيانات السجل المحذوف
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                  {getCleanPayloadEntries(selectedLog.old_value, selectedLog).map(([key, val]) => (
                    <div key={key}>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>{getFieldLabel(key)}:</span>
                      <div style={{ fontWeight: '600', color: '#ffffff', marginTop: '0.15rem', wordBreak: 'break-word', fontSize: '0.9rem' }}>
                        {formatFieldValue(key, val, selectedLog)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Modal Footer */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '1.25rem', marginTop: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#10b981', fontSize: '0.85rem' }}>
                <CheckCircle2 size={16} />
                نشاط موثق بتاريخ وتوقيت العملية
              </div>
              <button
                className="btn btn-primary"
                onClick={() => setSelectedLog(null)}
                style={{ padding: '0.5rem 1.5rem' }}
              >
                إغلاق النافذة
              </button>
            </div>
          </div>
        </div>
        </DetailsErrorBoundary>,
        document.body
      )}
    </div>
  );
};

export default Activity;
