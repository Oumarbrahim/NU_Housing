/**
 * constants.js
 * ─────────────────────────────────────────────────
 * Single source of truth for magic values used
 * across controllers, routes, and middleware.
 * ─────────────────────────────────────────────────
 */

// ── User Roles ───────────────────────────────────
const ROLES = Object.freeze({
  SUPERADMIN:             'Dorm_Manager',
  MANAGER:                'Dorm_Manager',
  SUPERVISOR:             'General_Supervisor',
  SUPERVISOR_LEADER:      'Team_Leader',
  TEAM_MEMBER:            'Team_Member',
  GUARD:                  'Gate_Guard',
  TECHNICAL_SUPPORT:      'Technical_Support',
  // Backwards compatibility / legacy roles
  SUPERVISOR_SYSTEM:      'Internal_System_Officer',
  SUPERVISOR_CLEAN:       'Cleanliness_Officer',
  SUPERVISOR_MAINTENANCE: 'Maintenance_Officer',
  DATA_ENTRY:             'Data_Entry',
});

// ── Role Groups (for authorize() calls) ──────────
const ROLE_GROUPS = Object.freeze({
  /** Manager only (System settings, root config) */
  MANAGER_ONLY: [
    ROLES.SUPERADMIN, ROLES.MANAGER, 
    'Admin', 'SuperAdmin',
    ROLES.TECHNICAL_SUPPORT
  ],

  /** Operational Managers: Dorm_Manager + General_Supervisor + Technical_Support (Near-complete permissions) */
  OPERATIONAL_MANAGERS: [
    ROLES.SUPERADMIN, ROLES.MANAGER, 'Admin', 'SuperAdmin',
    ROLES.SUPERVISOR, 'Supervisor',
    ROLES.TECHNICAL_SUPPORT
  ],

  /** Manager + Supervisor + Staff */
  MANAGEMENT: [
    ROLES.SUPERADMIN, ROLES.MANAGER, 'Admin', 'SuperAdmin',
    ROLES.SUPERVISOR, 'Supervisor', 
    ROLES.SUPERVISOR_LEADER, 'Supervisor_Team_Leader', 
    ROLES.TEAM_MEMBER,
    ROLES.SUPERVISOR_SYSTEM, 'Supervisor_System', 
    ROLES.SUPERVISOR_CLEAN, 'Supervisor_Cleanliness', 
    ROLES.SUPERVISOR_MAINTENANCE, 'Supervisor_Maintenance', 
    ROLES.TECHNICAL_SUPPORT
  ],

  /** All staff (Manager + Supervisor + Guard + Member) */
  ALL_STAFF: [
    ROLES.SUPERADMIN, ROLES.MANAGER, 'Admin', 'SuperAdmin',
    ROLES.SUPERVISOR, 'Supervisor', 
    ROLES.SUPERVISOR_LEADER, 'Supervisor_Team_Leader', 
    ROLES.TEAM_MEMBER,
    ROLES.SUPERVISOR_SYSTEM, 'Supervisor_System', 
    ROLES.SUPERVISOR_CLEAN, 'Supervisor_Cleanliness', 
    ROLES.SUPERVISOR_MAINTENANCE, 'Supervisor_Maintenance', 
    ROLES.GUARD, 'Guard',
    ROLES.TECHNICAL_SUPPORT, ROLES.DATA_ENTRY
  ],

  /** Roles that can manage students / rooms */
  STUDENT_OPS: [
    ROLES.SUPERADMIN, ROLES.MANAGER, 'Admin', 'SuperAdmin',
    ROLES.SUPERVISOR, 'Supervisor', 
    ROLES.SUPERVISOR_LEADER, 'Supervisor_Team_Leader', 
    ROLES.TEAM_MEMBER,
    ROLES.SUPERVISOR_SYSTEM, 'Supervisor_System', 
    ROLES.SUPERVISOR_CLEAN, 'Supervisor_Cleanliness', 
    ROLES.SUPERVISOR_MAINTENANCE, 'Supervisor_Maintenance', 
    ROLES.TECHNICAL_SUPPORT, ROLES.DATA_ENTRY
  ],

  /** Roles that can create/manage maintenance requests */
  MAINTENANCE_OPS: [
    ROLES.SUPERADMIN, ROLES.MANAGER, 'Admin', 'SuperAdmin',
    ROLES.SUPERVISOR_MAINTENANCE, 'Supervisor_Maintenance', 
    ROLES.SUPERVISOR_CLEAN, 'Supervisor_Cleanliness',
    ROLES.SUPERVISOR, 'Supervisor',
    ROLES.SUPERVISOR_LEADER, 'Supervisor_Team_Leader',
    ROLES.TEAM_MEMBER,
    ROLES.TECHNICAL_SUPPORT,
    'Cleanliness_Officer', 'Maintenance_Officer', 'Internal_System_Officer'
  ]
});

// ── Pagination ────────────────────────────────────
const PAGINATION = Object.freeze({
  DEFAULT_PAGE:  1,
  DEFAULT_LIMIT: 20,
  MAX_LIMIT:     10000,   // upper cap — prevents SELECT * abuse while allowing complete dorm roster queries
});

// ── Gate Scan Results ─────────────────────────────
const SCAN_RESULT = Object.freeze({
  GRANTED: 'GRANTED',
  DENIED:  'DENIED',
});

// ── Scan Deny Reasons ─────────────────────────────
const DENY_REASON = Object.freeze({
  MISSING_TOKEN:    'MISSING_TOKEN',
  INVALID_TOKEN:    'INVALID_TOKEN',
  STUDENT_NOT_FOUND:'STUDENT_NOT_FOUND',
  TOKEN_REVOKED:    'TOKEN_REVOKED',
  STUDENT_INACTIVE: 'STUDENT_INACTIVE',
});

// ── Audit Actions ─────────────────────────────────
const AUDIT_ACTION = Object.freeze({
  USER_LOGIN:              'USER_LOGIN',
  PASSWORD_CHANGED:        'PASSWORD_CHANGED',
  STUDENT_CREATED:         'STUDENT_CREATED',
  STUDENT_UPDATED:         'STUDENT_UPDATED',
  STUDENT_CHECKOUT:        'STUDENT_CHECKOUT',
  BADGE_GENERATED:         'BADGE_GENERATED',
  COMPLAINT_CREATED:       'COMPLAINT_CREATED',
  COMPLAINT_STATUS_CHANGED:'COMPLAINT_STATUS_CHANGED',
  USER_CREATED:            'USER_CREATED',
  USER_UPDATED:            'USER_UPDATED',
  USER_DELETED:            'USER_DELETED',
});

// ── Room Statuses ─────────────────────────────────
const ROOM_STATUS = Object.freeze({
  AVAILABLE:   'Available',
  FULL:        'Full',
  MAINTENANCE: 'Maintenance',
});

// ── Sensitive Fields (stripped from audit logs) ───
const SENSITIVE_FIELDS = Object.freeze([
  'password_hash',
  'qr_token',
  'password',
]);

module.exports = {
  ROLES,
  ROLE_GROUPS,
  PAGINATION,
  SCAN_RESULT,
  DENY_REASON,
  AUDIT_ACTION,
  ROOM_STATUS,
  SENSITIVE_FIELDS,
};
