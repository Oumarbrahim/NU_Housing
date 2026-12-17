/**
 * update_settings_schema.js
 * Creates tbl_settings table in PostgreSQL and seeds initial system settings parameters.
 */
require('dotenv').config();
const { query } = require('./src/config/database');

async function migrateSettings() {
  try {
    console.log('[migrateSettings] Starting tbl_settings migration...');

    // 1. Create table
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
    console.log('[migrateSettings] tbl_settings table verified.');

    // 2. Initial default values
    const defaults = [
      { key: 'fee_double_room', value: '1200', category: 'financial', desc: 'رسوم الغرفة الثنائية بالفصل الدراسي' },
      { key: 'fee_triple_room', value: '1000', category: 'financial', desc: 'رسوم الغرفة الثلاثية بالفصل الدراسي' },
      { key: 'allow_manager_custom_pricing', value: 'true', category: 'financial', desc: 'السماح لمدير السكن بتعديل رسوم أي طالب استثنائياً' },
      { key: 'university_name', value: 'جامعة نجران', category: 'branding', desc: 'اسم الجامعة الرسمي' },
      { key: 'dorm_admin_title', value: 'عمادة شؤون الطلاب - إدارة الإسكان الطلابي', category: 'branding', desc: 'ترويسة إدارة الإسكان' },
      { key: 'qr_validity_minutes', value: '60', category: 'security', desc: 'مدة صلاحية رمز الدخول QR بالدقائق' },
      { key: 'night_curfew_time', value: '23:00', category: 'security', desc: 'وقت إغلاق البوابات والحظر الليلي' },
      { key: 'auto_violation_pdf', value: 'true', category: 'system', desc: 'التوليد الآلي لملفات PDF للمخالفات' }
    ];

    for (const item of defaults) {
      await query(`
        INSERT INTO tbl_settings (setting_key, setting_value, category, description)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (setting_key) DO NOTHING;
      `, [item.key, item.value, item.category, item.desc]);
    }

    console.log('[migrateSettings] Seed values verified.');
    process.exit(0);
  } catch (err) {
    console.error('[migrateSettings] Error:', err);
    process.exit(1);
  }
}

migrateSettings();
