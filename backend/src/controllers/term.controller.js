const { withTransaction } = require('../config/database');

/**
 * Helper function to increment student level dynamically.
 * Supports:
 * - English text: 'Level X' -> 'Level X+1'
 * - Arabic text: 'المستوى X' -> 'المستوى X+1'
 * - Arabic ordinal text: 'المستوى الأول' -> 'المستوى الثاني'
 * - Plain numeric text: 'X' -> 'X+1'
 * Past level 8 triggers graduation.
 */
function getMaxLevelForMajor(majorStr) {
  if (!majorStr) return 8;
  const lower = String(majorStr).toLowerCase();
  
  const is10Levels = 
    lower.includes('حاسب') || lower.includes('حاسوب') || lower.includes('برمجيات') || 
    lower.includes('تقنية المعلومات') || lower.includes('نظم المعلومات') || lower.includes('سيبراني') || 
    lower.includes('ذكاء') || lower.includes('computer') || lower.includes('software') || lower.includes('cyber') ||
    lower.includes('هندس') || lower.includes('engineer') ||
    lower.includes('طب') || lower.includes('صيدل') || lower.includes('تمريض') || 
    lower.includes('صحة') || lower.includes('علاج') || lower.includes('medic') || lower.includes('pharma');

  return is10Levels ? 10 : 8;
}

function incrementLevel(levelStr, majorStr) {
  const maxLevel = getMaxLevelForMajor(majorStr);
  if (!levelStr) return { level: 'المستوى الأول', graduated: false };

  const trimmed = levelStr.trim();

  // 1. Arabic Ordinal Text mapping
  const arabicLevels = {
    'المستوى الأول': 1, 'المستوى الثاني': 2, 'المستوى الثالث': 3, 'المستوى الرابع': 4,
    'المستوى الخامس': 5, 'المستوى السادس': 6, 'المستوى السابع': 7, 'المستوى الثامن': 8,
    'المستوى التاسع': 9, 'المستوى العاشر': 10
  };
  const arabicLevelsRev = {
    1: 'المستوى الأول', 2: 'المستوى الثاني', 3: 'المستوى الثالث', 4: 'المستوى الرابع',
    5: 'المستوى الخامس', 6: 'المستوى السادس', 7: 'المستوى السابع', 8: 'المستوى الثامن',
    9: 'المستوى التاسع', 10: 'المستوى العاشر'
  };

  const levelVal = arabicLevels[trimmed];
  if (levelVal) {
    const nextNum = levelVal + 1;
    if (nextNum > maxLevel) {
      return { level: 'Graduated', graduated: true };
    }
    return { level: arabicLevelsRev[nextNum], graduated: false };
  }

  // 2. Alphanumeric / Digits Extraction (e.g. 'Level 1', 'المستوى 1', or plain '1')
  const match = trimmed.match(/\d+/);
  if (match) {
    const currentNum = parseInt(match[0], 10);
    const nextNum = currentNum + 1;
    if (nextNum > maxLevel) {
      return { level: 'Graduated', graduated: true };
    }
    const prefix = trimmed.substring(0, match.index);
    const suffix = trimmed.substring(match.index + match[0].length);
    return { level: `${prefix}${nextNum}${suffix}`, graduated: false };
  }

  return { level: 'المستوى الثاني', graduated: false };
}

/**
 * Handle seasonal renewal of students at the end of each academic term inside a database transaction.
 */
const renewAcademicTerm = async (req, res, next) => {
  try {
    const newTerm = req.body.new_term || 'Second_Term_2026';
    const managerId = req.user.userId;

    const result = await withTransaction(async (client) => {
      // 1. Fetch all active students
      const { rows: students } = await client.query(
        `SELECT student_id, full_name, level, major, student_category, room_id, is_active, payment_status, academic_term 
         FROM tbl_students 
         WHERE is_active = TRUE`
      );

      let promotedCount = 0;
      let graduatedCount = 0;

      for (const student of students) {
        const { level: nextLevel, graduated } = incrementLevel(student.level, student.major);

        let finalIsActive = true;
        let finalLevel = nextLevel;

        if (graduated) {
          finalIsActive = false;
          finalLevel = 'Graduated';
          graduatedCount++;

          // Release room bed space (decrement occupancy) if student is in a room
          if (student.room_id) {
            await client.query(
              `UPDATE tbl_rooms 
               SET current_occupancy = GREATEST(current_occupancy - 1, 0) 
               WHERE room_id = $1`,
              [student.room_id]
            );
          }
        } else {
          promotedCount++;
        }

        // Determine next payment status
        let nextPaymentStatus = student.payment_status;
        if (student.student_category === 'Regular_Double' || student.student_category === 'Regular_Triple' || student.student_category === 'Saudi' || student.student_category === 'Scholarship_Internal') {
          nextPaymentStatus = 'Unpaid';
        } else if (student.student_category === 'Scholarship_External') {
          nextPaymentStatus = 'Exempted';
        } else {
          // Default fallback for uncategorized students
          nextPaymentStatus = 'Unpaid';
        }

        // Update student record
        await client.query(
          `UPDATE tbl_students 
           SET level = $1, 
               is_active = $2, 
               payment_status = $3, 
               academic_term = $4, 
               updated_at = NOW() 
           WHERE student_id = $5`,
          [finalLevel, finalIsActive, nextPaymentStatus, newTerm, student.student_id]
        );
      }

      // 2. Log massive transaction in tbl_audit_logs
      await client.query(
        `INSERT INTO tbl_audit_logs (user_id, action, target_table, target_id, details)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          managerId,
          'TERM_RENEWAL_EXECUTED',
          'tbl_students',
          null,
          JSON.stringify({
            executedAt: new Date(),
            studentsProcessed: students.length,
            promoted: promotedCount,
            graduated: graduatedCount,
            newTerm: newTerm,
            ipAddress: req.ip
          })
        ]
      );

      return {
        totalProcessed: students.length,
        promoted: promotedCount,
        graduated: graduatedCount,
        newTerm: newTerm
      };
    });

    res.json({
      success: true,
      message: `تم تجديد الفصل الدراسي بنجاح وترقية الطلاب للفصل الدراسي الجديد: ${result.newTerm}`,
      data: {
        totalProcessed: result.totalProcessed,
        promoted: result.promoted,
        graduated: result.graduated,
        newTerm: result.newTerm
      }
    });

  } catch (err) {
    next(err);
  }
};

module.exports = { renewAcademicTerm };
