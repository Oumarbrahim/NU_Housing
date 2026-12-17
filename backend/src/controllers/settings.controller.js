/**
 * controllers/settings.controller.js
 * ─────────────────────────────────────────────────
 * Controller for managing system settings stored in tbl_settings
 * ─────────────────────────────────────────────────
 */

const { query, withTransaction } = require('../config/database');

/**
 * GET /api/settings
 * Fetch all system settings.
 */
exports.getAllSettings = async (req, res, next) => {
  try {
    let rows = [];
    try {
      const resQuery = await query(
        `SELECT setting_id, setting_key, setting_value, category, description, updated_at
         FROM tbl_settings
         ORDER BY category, setting_id ASC`
      );
      rows = resQuery.rows;
    } catch (dbErr) {
      console.warn('[Settings] tbl_settings table missing or uninitialized. Initializing dynamic schema...');
      await query(`
        CREATE TABLE IF NOT EXISTS tbl_settings (
          setting_id SERIAL PRIMARY KEY,
          setting_key VARCHAR(100) UNIQUE NOT NULL,
          setting_value TEXT NOT NULL,
          category VARCHAR(50) NOT NULL DEFAULT 'general',
          description TEXT,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
      `);

      const defaultSettings = [
        { key: 'fee_double_room', value: '1200', category: 'financial', desc: 'رسوم الغرفة الثنائية بالفصل الدراسي' },
        { key: 'fee_triple_room', value: '1000', category: 'financial', desc: 'رسوم الغرفة الثلاثية بالفصل الدراسي' },
        { key: 'allow_manager_custom_pricing', value: 'true', category: 'financial', desc: 'السماح لمدير السكن بتعديل رسوم أي طالب استثنائياً' },
        { key: 'university_name', value: 'جامعة نجران', category: 'branding', desc: 'اسم الجامعة الرسمي' },
        { key: 'dorm_admin_title', value: 'عمادة شؤون الطلاب - إدارة الإسكان الطلابي', category: 'branding', desc: 'ترويسة إدارة الإسكان' },
        { key: 'night_curfew_time', value: '23:00', category: 'security', desc: 'وقت إغلاق البوابات والحظر الليلي' },
        { key: 'auto_violation_pdf', value: 'true', category: 'system', desc: 'التوليد الآلي لملفات PDF للمخالفات' }
      ];

      for (const item of defaultSettings) {
        await query(`
          INSERT INTO tbl_settings (setting_key, setting_value, category, description)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (setting_key) DO NOTHING;
        `, [item.key, item.value, item.category, item.desc]);
      }

      const retryRes = await query(
        `SELECT setting_id, setting_key, setting_value, category, description, updated_at
         FROM tbl_settings
         ORDER BY category, setting_id ASC`
      );
      rows = retryRes.rows;
    }

    // Also format as key-value map for quick lookup
    const settingsMap = {};
    rows.forEach(item => {
      settingsMap[item.setting_key] = item.setting_value;
    });

    res.json({
      success: true,
      data: rows,
      settingsMap
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/settings
 * Update system settings (Manager only).
 * Body format: { settings: { fee_double_room: "1200", night_curfew_time: "23:00", ... } }
 */
exports.updateSettings = async (req, res, next) => {
  try {
    const { settings } = req.body;

    if (!settings || typeof settings !== 'object') {
      return res.status(400).json({
        success: false,
        message: 'يجب تزويد كائن الإعدادات المراد تحديثها'
      });
    }

    const updatedKeys = Object.keys(settings);
    if (updatedKeys.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'لم يتم تحديد أي إعدادات للتحديث'
      });
    }

    await withTransaction(async (client) => {
      for (const [key, value] of Object.entries(settings)) {
        await client.query(
          `UPDATE tbl_settings
           SET setting_value = $1, updated_at = CURRENT_TIMESTAMP
           WHERE setting_key = $2`,
          [String(value), key]
        );
      }

      // Record Audit Log
      await client.query(
        `INSERT INTO tbl_audit_logs (user_id, action, details)
         VALUES ($1, $2, $3)`,
        [
          req.user.user_id,
          'UPDATE_SETTINGS',
          JSON.stringify({ updatedKeys, updatedBy: req.user.username || req.user.user_id })
        ]
      );
    });

    // Fetch updated settings
    const { rows } = await query(
      `SELECT setting_id, setting_key, setting_value, category, description, updated_at
       FROM tbl_settings
       ORDER BY category, setting_id ASC`
    );

    const settingsMap = {};
    rows.forEach(item => {
      settingsMap[item.setting_key] = item.setting_value;
    });

    res.json({
      success: true,
      message: 'تم حفظ إعدادات النظام بنجاح',
      data: rows,
      settingsMap
    });
  } catch (err) {
    next(err);
  }
};
