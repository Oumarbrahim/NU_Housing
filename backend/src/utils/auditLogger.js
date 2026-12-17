const { query } = require('../config/database');

/**
 * Write a record to tbl_audit_logs.
 *
 * @param {object} params
 * @param {number}  params.userId       – user performing the action
 * @param {string}  params.action       – e.g. 'STUDENT_CHECKOUT'
 * @param {string}  params.targetTable  – e.g. 'tbl_students'
 * @param {number}  params.targetId     – PK of the affected row
 * @param {object}  params.oldValue     – snapshot before change
 * @param {object}  params.newValue     – snapshot after change
 * @param {string}  params.ipAddress    – client IP
 */
const logAudit = async ({
  userId,
  action,
  targetTable = null,
  targetId = null,
  oldValue = null,
  newValue = null,
  ipAddress = null,
  details = null,
}) => {
  try {
    await query(
      `INSERT INTO tbl_audit_logs
         (user_id, action, target_table, target_id, old_value, new_value, ip_address, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        userId,
        action,
        targetTable,
        targetId,
        oldValue ? JSON.stringify(oldValue) : null,
        newValue ? JSON.stringify(newValue) : null,
        ipAddress,
        details ? JSON.stringify(details) : null,
      ]
    );
  } catch (err) {
    // Non-critical – log to console only, don't crash the request
    console.error('[AuditLogger] Failed to write audit log:', err.message);
  }
};

module.exports = { logAudit };
