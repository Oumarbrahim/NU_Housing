const crypto = require('crypto');
const { query } = require('../config/database');
const { logAudit } = require('../utils/auditLogger');
const { findMorningFollowUpTeam, ensureComplaintColumns } = require('./complaints.controller');

/**
 * Generate a cryptographically unique transaction number formatted as 'MNT-2026-XXXXX'.
 * XXXXX is a random 5-character uppercase alphanumeric sequence.
 */
const generateTransactionNumber = () => {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let result = '';
  for (let i = 0; i < 5; i++) {
    result += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return `MNT-2026-${result}`;
};

/**
 * Create a new facility maintenance request (ticket) inside the database.
 */
const createMaintenanceRequest = async (req, res, next) => {
  try {
    const facilityId = req.body.facilityId || req.body.facility_id;
    const assetId = req.body.assetId || req.body.asset_id;
    const issueDescription = req.body.issueDescription || req.body.issue_description;
    const supervisorId = req.user.userId || req.user.id;

    if (!facilityId || !assetId || !issueDescription) {
      return res.status(400).json({
        success: false,
        message: 'يجب توفير جميع الحقول: facilityId, assetId, issueDescription'
      });
    }

    // Generate unique transaction number with collision check
    let transactionNumber;
    let isUnique = false;
    let retries = 5;

    while (!isUnique && retries > 0) {
      transactionNumber = generateTransactionNumber();
      const checkRes = await query(
        'SELECT maintenance_id FROM tbl_maintenance_requests WHERE transaction_number = $1',
        [transactionNumber]
      );
      if (checkRes.rows.length === 0) {
        isUnique = true;
      }
      retries--;
    }

    if (!isUnique) {
      throw new Error('فشل توليد رقم معاملة فريد لصيانة المرفق. يرجى المحاولة لاحقاً.');
    }

    // Insert request
    const insertSql = `
      INSERT INTO tbl_maintenance_requests (transaction_number, facility_id, asset_id, issue_description, reported_by, status)
      VALUES ($1, $2, $3, $4, $5, 'Pending')
      RETURNING *
    `;
    const { rows } = await query(insertSql, [
      transactionNumber,
      parseInt(facilityId, 10),
      parseInt(assetId, 10),
      issueDescription.trim(),
      supervisorId
    ]);

    const ticket = rows[0];

    // Log the creation in audit logs
    logAudit({
      userId:      supervisorId,
      action:      'MAINTENANCE_REQUEST_CREATED',
      targetTable: 'tbl_maintenance_requests',
      targetId:    ticket.maintenance_id,
      details:     ticket,
      ipAddress:   req.ip,
    });

    res.status(201).json({
      success: true,
      message: `تم إنشاء تذكرة الصيانة بنجاح برقم المعاملة: ${ticket.transaction_number}`,
      data: ticket
    });

  } catch (err) {
    next(err);
  }
};

/**
 * Clear/reset all maintenance requests and complaints in the system.
 * Authorized for Dorm_Manager, General_Supervisor, Technical_Support.
 */
const clearAllMaintenanceRequests = async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;

    await query('TRUNCATE TABLE tbl_maintenance_requests, tbl_complaints RESTART IDENTITY CASCADE;');
    await query("UPDATE tbl_facility_assets SET status = 'Functional';");

    logAudit({
      userId,
      action:      'ALL_MAINTENANCE_REQUESTS_CLEARED',
      targetTable: 'tbl_maintenance_requests',
      targetId:    null,
      details:     { message: 'All maintenance requests and complaints zeroed out' },
      ipAddress:   req.ip,
    });

    res.json({
      success: true,
      message: 'تم تصفير وحذف جميع طلبات وبلاغات الصيانة من النظام بنجاح.'
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Update facility maintenance request (status, notes, assigned_to, transaction_number)
 */
const updateMaintenanceRequest = async (req, res, next) => {
  try {
    await ensureComplaintColumns();
    const { id } = req.params;
    const { status, notes, assigned_to, transaction_number } = req.body;
    const userId = req.user?.userId || req.user?.id;

    const { rows: existing } = await query('SELECT * FROM tbl_maintenance_requests WHERE maintenance_id = $1', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'طلب الصيانة غير موجود' });
    }
    const current = existing[0];

    const incomingTransNum = transaction_number !== undefined && transaction_number !== null
      ? String(transaction_number).trim()
      : undefined;

    const finalTransNum = incomingTransNum && incomingTransNum.length > 0
      ? incomingTransNum
      : current.transaction_number;

    const isNewEnjazNum = Boolean(incomingTransNum && incomingTransNum !== current.transaction_number);

    let finalEnjazBy = current.enjaz_submitted_by;
    let finalEnjazAt = current.enjaz_submitted_at;
    let finalAssignedTeamId = current.assigned_team_id;

    if (isNewEnjazNum || (finalTransNum && !String(finalTransNum).startsWith('MNT-'))) {
      if (!finalEnjazBy || isNewEnjazNum) {
        finalEnjazBy = userId;
        finalEnjazAt = new Date().toISOString();
      }
      const morningTeam = await findMorningFollowUpTeam(req.user?.dorm_type);
      if (morningTeam && !finalAssignedTeamId) {
        finalAssignedTeamId = morningTeam.team_id;
      }
    }

    let newStatus = status || current.status;
    let finalAssignedTo = current.assigned_to;
    if (assigned_to !== undefined && assigned_to !== null && assigned_to !== '') {
      finalAssignedTo = parseInt(assigned_to, 10);
    } else if (assigned_to === null || assigned_to === '') {
      finalAssignedTo = null;
    }

    if (newStatus === 'Pending' && (isNewEnjazNum || finalAssignedTo) && (!status || status === 'Pending')) {
      newStatus = 'In Progress';
    }

    const { rows } = await query(
      `UPDATE tbl_maintenance_requests
       SET status             = $1,
           notes              = COALESCE($2, notes),
           assigned_to        = $3,
           assigned_team_id   = $4,
           transaction_number = $5,
           enjaz_submitted_by = $6,
           enjaz_submitted_at = $7
       WHERE maintenance_id = $8
       RETURNING *`,
      [
        newStatus,
        notes !== undefined ? notes.trim() : current.notes,
        finalAssignedTo,
        finalAssignedTeamId,
        finalTransNum,
        finalEnjazBy,
        finalEnjazAt,
        id
      ]
    );

    await logAudit({
      userId,
      action: 'MAINTENANCE_REQUEST_UPDATED',
      targetTable: 'tbl_maintenance_requests',
      targetId: parseInt(id, 10),
      newValue: {
        status: newStatus,
        transaction_number: finalTransNum,
        assigned_to: finalAssignedTo,
        assigned_team_id: finalAssignedTeamId,
        notes
      },
      ipAddress: req.ip,
    });

    const msg = isNewEnjazNum
      ? `تم حفظ رقم المعاملة من منصة إنجاز (${finalTransNum}) وتحويل الطلب إلى فريق الدوام الصباحي (8ص - 15م) لمتابعته مع مهندسي الصيانة`
      : 'تم تحديث طلب الصيانة بنجاح';

    res.json({ success: true, message: msg, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createMaintenanceRequest,
  updateMaintenanceRequest,
  clearAllMaintenanceRequests
};

