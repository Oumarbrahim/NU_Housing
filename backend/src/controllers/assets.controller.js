/**
 * assets.controller.js
 * ─────────────────────────────────────────────────
 * Manages facility asset CRUD for shared facilities
 * inside dormitory apartments (Kitchen, Bathroom, Shaft).
 * ─────────────────────────────────────────────────
 */

const { query } = require('../config/database');

// ── GET /api/facilities/:facility_id/assets ────────
const getFacilityAssets = async (req, res, next) => {
  try {
    const { facility_id } = req.params;

    const facCheck = await query(
      'SELECT facility_id, facility_name FROM tbl_shared_facilities WHERE facility_id = $1',
      [facility_id]
    );
    if (facCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المرفق غير موجود' });
    }

    const { rows } = await query(
      `SELECT * FROM tbl_facility_assets WHERE facility_id = $1 ORDER BY asset_name ASC`,
      [facility_id]
    );

    res.json({ success: true, data: rows, facility: facCheck.rows[0] });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/facilities/:facility_id/assets ───────
const addFacilityAsset = async (req, res, next) => {
  try {
    const { facility_id } = req.params;
    const { asset_name, asset_status } = req.body;

    if (!asset_name) {
      return res.status(400).json({ success: false, message: 'اسم الأصل مطلوب' });
    }

    const facCheck = await query(
      'SELECT facility_id FROM tbl_shared_facilities WHERE facility_id = $1',
      [facility_id]
    );
    if (facCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المرفق غير موجود' });
    }

    const { rows } = await query(
      `INSERT INTO tbl_facility_assets (facility_id, asset_name, status)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [facility_id, asset_name, asset_status || 'Functional']
    );

    res.status(201).json({
      success: true,
      message: `تم إضافة الأصل "${asset_name}" للمرفق بنجاح`,
      data: rows[0]
    });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/assets/:asset_id ─────────────────────
const updateAsset = async (req, res, next) => {
  try {
    const { asset_id } = req.params;
    const { asset_name, asset_status } = req.body;

    const VALID_STATUSES = ['Functional', 'Maintenance_Required', 'Damaged'];
    if (asset_status && !VALID_STATUSES.includes(asset_status)) {
      return res.status(400).json({
        success: false,
        message: `حالة غير صالحة. القيم المسموحة: ${VALID_STATUSES.join(', ')}`
      });
    }

    const check = await query(
      'SELECT asset_id FROM tbl_facility_assets WHERE asset_id = $1',
      [asset_id]
    );
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الأصل غير موجود' });
    }

    const { rows } = await query(
      `UPDATE tbl_facility_assets
       SET asset_name = COALESCE($1, asset_name),
           status     = COALESCE($2, status)
       WHERE asset_id = $3
       RETURNING *`,
      [asset_name, asset_status, asset_id]
    );

    res.json({
      success: true,
      message: 'تم تحديث حالة الأصل',
      data: rows[0]
    });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/assets/:asset_id ──────────────────
const deleteAsset = async (req, res, next) => {
  try {
    const { asset_id } = req.params;

    const check = await query(
      'SELECT asset_id, asset_name FROM tbl_facility_assets WHERE asset_id = $1',
      [asset_id]
    );
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الأصل غير موجود' });
    }

    await query('DELETE FROM tbl_facility_assets WHERE asset_id = $1', [asset_id]);

    res.json({
      success: true,
      message: `تم حذف الأصل "${check.rows[0].asset_name}" بنجاح`
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { getFacilityAssets, addFacilityAsset, updateAsset, deleteAsset };
