/**
 * rooms.controller.js
 * ─────────────────────────────────────────────────
 * Handles all room-related operations, including strict
 * numbering validation and physical key management capabilities.
 * ─────────────────────────────────────────────────
 */

const { query, withTransaction } = require('../config/database');

// ── GET /api/rooms ───────────────────────────────
// Keep original getAll method updated for backwards compatibility
const getAll = async (req, res, next) => {
  try {
    const { building_id, status, room_type, available_only } = req.query;
    const conditions = [];
    const params     = [];
    let   i          = 1;

    if (building_id) {
      conditions.push(`a.building_id = $${i}`);
      params.push(parseInt(building_id, 10));
      i++;
    }
    if (status) {
      conditions.push(`r.status = $${i}`);
      params.push(status);
      i++;
    }
    if (room_type) {
      conditions.push(`r.room_type = $${i}`);
      params.push(room_type);
      i++;
    }
    // Exclude non-habitable rooms (storage, safe_deposit, etc.) when listing available rooms for assignment
    if (available_only === 'true') {
      conditions.push(`LOWER(r.room_type) NOT IN ('storage', 'guest_storage', 'safe_deposit', 'non_habitable')`);
      conditions.push(`r.max_capacity > 0`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await query(
      `SELECT r.*,
              a.building_id,
              b.name AS building_name,
              a.apartment_number,
              a.floor_number AS floor,
              COALESCE((SELECT COUNT(*) FROM tbl_students s WHERE s.room_id = r.room_id AND s.is_active = true), 0)::int AS student_count
       FROM tbl_rooms r
       LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
       LEFT JOIN tbl_buildings b ON b.building_id = a.building_id
       ${where}
       ORDER BY b.name, a.floor_number, r.room_number ASC`,
      params
    );

    // Set current_occupancy to real student count for accuracy
    const enriched = rows.map(r => ({
      ...r,
      current_occupancy: r.student_count ?? r.current_occupancy ?? 0
    }));

    res.json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/rooms/all (Or whatever endpoint routes.js maps to) ────
// Fetches all rooms joined with tbl_buildings and orders strictly by room_number (1 to 80)
const getAllRooms = async (req, res, next) => {
  try {
    const { building_id, status, room_type, available_only } = req.query;
    const conditions = [];
    const params     = [];
    let   i          = 1;

    if (building_id) {
      conditions.push(`a.building_id = $${i}`);
      params.push(parseInt(building_id, 10));
      i++;
    }
    if (status) {
      conditions.push(`r.status = $${i}`);
      params.push(status);
      i++;
    }
    if (room_type) {
      conditions.push(`r.room_type = $${i}`);
      params.push(room_type);
      i++;
    }
    // Exclude non-habitable rooms when listing available rooms for student assignment
    if (available_only === 'true') {
      conditions.push(`LOWER(r.room_type) NOT IN ('storage', 'guest_storage', 'safe_deposit', 'non_habitable')`);
      conditions.push(`r.max_capacity > 0`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await query(
      `SELECT r.*,
              a.building_id,
              b.name AS building_name,
              a.apartment_number,
              a.floor_number AS floor,
              COALESCE((SELECT COUNT(*) FROM tbl_students s WHERE s.room_id = r.room_id AND s.is_active = true), 0)::int AS student_count
       FROM tbl_rooms r
       LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
       LEFT JOIN tbl_buildings b ON b.building_id = a.building_id
       ${where}
       ORDER BY r.room_number ASC`,
      params
    );

    // Set current_occupancy to real student count for accuracy
    const enriched = rows.map(r => ({
      ...r,
      current_occupancy: r.student_count ?? r.current_occupancy ?? 0
    }));

    res.json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/rooms ──────────────────────────────
const create = async (req, res, next) => {
  try {
    const {
      building_id, room_number, floor,
      capacity, key_code, room_type, apartment_number
    } = req.body;

    if (!building_id || !room_number) {
      return res.status(400).json({
        success: false,
        message: 'رقم المبنى ورقم الغرفة مطلوبان',
      });
    }

    // Convert room_number to int and validate 1 to 80 constraint
    const parsedRoomNumber = parseInt(room_number);
    if (isNaN(parsedRoomNumber) || parsedRoomNumber < 1 || parsedRoomNumber > 80) {
      return res.status(400).json({
        success: false,
        message: 'يجب أن يكون رقم الغرفة رقماً صحيحاً بين 1 و 80',
      });
    }

    if (!key_code) {
      return res.status(400).json({
        success: false,
        message: 'رمز المفتاح الفيزيائي للغرفة مطلوب',
      });
    }

    const VALID_TYPES = ['Single', 'Triple', 'Quad', 'Guest', 'Guest_Storage', 'storage', 'safe_deposit', 'guest_storage'];
    if (room_type && !VALID_TYPES.includes(room_type)) {
      return res.status(400).json({
        success: false,
        message: `نوع الغرفة غير صحيح. القيم المقبولة: ${VALID_TYPES.join(', ')}`,
      });
    }

    const { rows } = await query(
      `INSERT INTO tbl_rooms
         (building_id, room_number, floor, capacity, key_code, room_type, apartment_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        building_id,
        parsedRoomNumber,
        floor    || 1,
        capacity || 2,
        key_code,
        room_type  || 'Single',
        apartment_number || null
      ]
    );

    res.status(201).json({
      success: true,
      message: 'تم إنشاء الغرفة بنجاح',
      data:    rows[0],
    });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/rooms/:id ───────────────────────────
const update = async (req, res, next) => {
  try {
    const { room_number, max_capacity, key_code, room_type } = req.body;
    const { id } = req.params;

    const VALID_TYPES = [
      'single', 'Single',
      'double', 'Double',
      'triple', 'Triple',
      'quad', 'Quad', 'quadruple',
      'storage', 'Storage',
      'safe_deposit', 'Safe_Deposit',
      'guest_storage', 'Guest_Storage',
      'Guest',
      'non_habitable'
    ];
    if (room_type && !VALID_TYPES.includes(room_type)) {
      return res.status(400).json({
        success: false,
        message: 'نوع الغرفة يجب أن يكون فردية (single) أو ثنائية (double) أو ثلاثية (triple) أو رباعية (quad) أو مستودع (storage) أو غرفة الأمانات (safe_deposit) أو غير قابلة للتسكين (non_habitable)',
      });
    }

    let calculatedCap = (max_capacity !== undefined && max_capacity !== null && !isNaN(parseInt(max_capacity, 10))) 
      ? parseInt(max_capacity, 10) 
      : null;

    if (calculatedCap === null && room_type) {
      const rt = String(room_type).toLowerCase();
      if (['storage', 'safe_deposit', 'guest_storage', 'non_habitable'].includes(rt)) {
        calculatedCap = 0;
      } else if (rt === 'single') {
        calculatedCap = 1;
      } else if (rt === 'double') {
        calculatedCap = 2;
      } else if (rt === 'triple') {
        calculatedCap = 3;
      } else if (rt === 'quad' || rt === 'quadruple') {
        calculatedCap = 4;
      }
    }

    const { rows } = await query(
      `UPDATE tbl_rooms
       SET room_number      = COALESCE($1, room_number),
           max_capacity     = COALESCE($2, max_capacity),
           key_code         = COALESCE($3, key_code),
           room_type        = COALESCE($4, room_type)
       WHERE room_id = $5
       RETURNING *`,
      [
        room_number || null,
        calculatedCap,
        key_code || null,
        room_type || null,
        id
      ]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الغرفة غير موجودة' });
    }

    // Sync room furniture with the updated room_type so excess C/D items are removed and missing items added
    const updatedRoom = rows[0];
    if (updatedRoom.room_type) {
      const rt = String(updatedRoom.room_type).toLowerCase();
      let excess = [];
      let required = [];
      if (rt === 'single') {
        excess = ['B', 'C', 'D'];
        required = ['سرير A', 'طاولة مكتب A', 'كرسي مكتب A', 'دولاب ملابس A', 'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'];
      } else if (rt === 'double') {
        excess = ['C', 'D'];
        required = ['سرير A', 'سرير B', 'طاولة مكتب A', 'طاولة مكتب B', 'كرسي مكتب A', 'كرسي مكتب B', 'دولاب ملابس A', 'دولاب ملابس B', 'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'];
      } else if (rt === 'triple') {
        excess = ['D'];
        required = ['سرير A', 'سرير B', 'سرير C', 'طاولة مكتب A', 'طاولة مكتب B', 'طاولة مكتب C', 'كرسي مكتب A', 'كرسي مكتب B', 'كرسي مكتب C', 'دولاب ملابس A', 'دولاب ملابس B', 'دولاب ملابس C', 'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'];
      } else if (rt === 'quad' || rt === 'quadruple') {
        required = ['سرير A', 'سرير B', 'سرير C', 'سرير D', 'طاولة مكتب A', 'طاولة مكتب B', 'طاولة مكتب C', 'طاولة مكتب D', 'كرسي مكتب A', 'كرسي مكتب B', 'كرسي مكتب C', 'كرسي مكتب D', 'دولاب ملابس A', 'دولاب ملابس B', 'دولاب ملابس C', 'دولاب ملابس D', 'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'];
      }
      if (excess.length > 0) {
        await query(
          `DELETE FROM tbl_room_furniture WHERE room_id = $1 AND asset_name LIKE ANY($2::text[])`,
          [id, excess.map(s => `% ${s}`)]
        );
      }
      if (required.length > 0) {
        const existingRes = await query(`SELECT asset_name FROM tbl_room_furniture WHERE room_id = $1`, [id]);
        const existingSet = new Set(existingRes.rows.map(r => r.asset_name));
        for (const itemName of required) {
          if (!existingSet.has(itemName)) {
            await query(`INSERT INTO tbl_room_furniture (room_id, asset_name, status) VALUES ($1, $2, 'Good')`, [id, itemName]);
          }
        }
      }
    }

    res.json({ success: true, message: 'تم تحديث بيانات الغرفة بنجاح', data: rows[0] });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/rooms/:roomId/key ───────────────────
// Updates key_code of a specific room, logging action securely in tbl_audit_logs
const updateRoomKey = async (req, res, next) => {
  try {
    const { roomId } = req.params;
    const { key_code } = req.body;

    if (key_code === undefined) {
      return res.status(400).json({
        success: false,
        message: 'يجب توفير رمز المفتاح الجديد (key_code) للتحديث',
      });
    }

    // Retrieve original room data before modification
    const originalRes = await query(
      `SELECT key_code FROM tbl_rooms WHERE room_id = $1`,
      [roomId]
    );

    if (originalRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'الغرفة المحددة غير موجودة',
      });
    }

    const originalRoom = originalRes.rows[0];

    const { rows } = await query(
      `UPDATE tbl_rooms SET key_code = $1 WHERE room_id = $2 RETURNING *`,
      [key_code, roomId]
    );

    // Securely log action into tbl_audit_logs
    await query(
      `INSERT INTO tbl_audit_logs (user_id, action, target_table, target_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        req.user.id || req.user.userId,
        'UPDATE_ROOM_KEY',
        'tbl_rooms',
        roomId,
        JSON.stringify({ key_code: { old: originalRoom.key_code, new: key_code } }),
        req.ip
      ]
    );

    res.json({
      success: true,
      message: 'تم تحديث مفتاح الغرفة بنجاح وتم تسجيل العملية في سجل التدقيق',
      data: rows[0]
    });
  } catch (err) {
    next(err);
  }
};

const seedRooms = async (req, res, next) => {
  try {
    // 1. Ensure columns exist in schema
    await query(`ALTER TABLE tbl_rooms ADD COLUMN IF NOT EXISTS apartment_number VARCHAR(50);`);
    await query(`ALTER TABLE tbl_buildings ADD COLUMN IF NOT EXISTS apartments INT DEFAULT 0;`);
    await query(`ALTER TABLE tbl_buildings ADD COLUMN IF NOT EXISTS total_rooms INT DEFAULT 0;`);

    // 2. Truncate tables to insert fresh structured data
    await query(`TRUNCATE tbl_buildings, tbl_rooms, tbl_students, tbl_shifts, tbl_audit_logs, tbl_gate_scans, tbl_complaints, tbl_violations RESTART IDENTITY CASCADE;`);

    const capacities = [2, 3, 4];
    const createdRooms = [];

    // 3. Generate 6 buildings and 80 rooms each
    for (let b = 1; b <= 6; b++) {
      const bRes = await query(
        `INSERT INTO tbl_buildings (name, address, floors, apartments) VALUES ($1, $2, $3, $4) RETURNING building_id`,
        [`المبنى رقم ${b}`, 'الحرم الجامعي', 5, 20]
      );
      const buildingId = bRes.rows[0].building_id;

      let roomSeq = 1;
      for (let floor = 0; floor <= 4; floor++) {
        for (let apt = 1; apt <= 4; apt++) {
          const aptNumber = `${floor}${apt}`;
          for (let r = 1; r <= 4; r++) {
            const roomNumber = roomSeq++;
            const capacity = capacities[Math.floor(Math.random() * capacities.length)];
            const keyCode = `KEY-B${b}-R${roomNumber}`;

            const roomRes = await query(
              `INSERT INTO tbl_rooms (building_id, room_number, floor, apartment_number, capacity, key_code)
               VALUES ($1, $2, $3, $4, $5, $6) RETURNING room_id, building_id, room_number, apartment_number, capacity`,
              [buildingId, roomNumber, floor, aptNumber, capacity, keyCode]
            );
            createdRooms.push(roomRes.rows[0]);
          }
        }
      }
    }

    // Update building totals
    await query(`
      UPDATE tbl_buildings b
      SET total_rooms = (SELECT COUNT(*) FROM tbl_rooms r JOIN tbl_apartments a ON r.apartment_id = a.apartment_id WHERE a.building_id = b.building_id)
    `);

    // Fetch user IDs for references
    const supervisorRes = await query("SELECT user_id FROM tbl_users WHERE role = 'Supervisor' LIMIT 2");
    const guardRes = await query("SELECT user_id FROM tbl_users WHERE role = 'Guard' LIMIT 1");
    const managerRes = await query("SELECT user_id FROM tbl_users WHERE role = 'Dorm_Manager' LIMIT 1");

    const super1Id = supervisorRes.rows[0]?.user_id || 1;
    const super2Id = supervisorRes.rows[1]?.user_id || super1Id;
    const guardId = guardRes.rows[0]?.user_id || 1;
    const managerId = managerRes.rows[0]?.user_id || 1;

    // 4. Seed 30 students
    const arabicNames = [
      'عبدالرحمن محمد العتيبي', 'أحمد خالد الحربي', 'فيصل سليمان المطيري', 'يوسف عبدالله الشمري',
      'خالد وليد القحطاني', 'عمر صالح الدوسري', 'سعود عبدالعزيز العنزي', 'عبدالمجيد فهد الشمراني',
      'محمد علي الغامدي', 'نواف حمد الزهراني', 'تركي ماجد العسيري', 'بدر سلطان البقمي',
      'سليمان داود السبيعي', 'عبدالإله طارق الفضلي', 'رائد مساعد الخالدي', 'فارس نايف الرشيدي',
      'سعد مشعل السهلي', 'مهند منير الحارثي', 'مشاري خليفة الجابري', 'وليد عادل الثبيتي',
      'زياد أحمد الزعبي', 'حسن علي المصري', 'مصطفى محمد إبراهيم', 'أنس محمود الخطيب',
      'محمد عبدالكريم اليماني', 'عبدالله صالح الأحمري', 'ياسر فوزي الشهري', 'طارق محمد العمري',
      'باسل رياض الحربي', 'عادل أحمد العوفي'
    ];

    const majors = ['علوم الحاسب', 'هندسة البرمجيات', 'تقنية المعلومات', 'هندسة الحاسب', 'نظم المعلومات', 'الأمن السيبراني', 'الذكاء الاصطناعي', 'الهندسة الكهربائية', 'الهندسة الميكانيكية', 'إدارة الأعمال'];
    const nationalities = ['سعودي', 'سعودي', 'سعودي', 'سعودي', 'مصري', 'يمني', 'أردني', 'سوداني'];

    const studentIds = [];
    const studentRooms = {}; // maps room_id to student count

    for (let i = 0; i < arabicNames.length; i++) {
      // Pick a random room with remaining capacity
      let room = null;
      let attempts = 0;
      while (attempts < 100) {
        const candidate = createdRooms[Math.floor(Math.random() * createdRooms.length)];
        const currentCount = studentRooms[candidate.room_id] || 0;
        if (currentCount < candidate.capacity) {
          room = candidate;
          break;
        }
        attempts++;
      }

      if (!room) {
        // fallback to first room
        room = createdRooms[0];
      }

      studentRooms[room.room_id] = (studentRooms[room.room_id] || 0) + 1;

      const nationalId = `109283${7000 + i}`;
      const universityId = `441092${800 + i}`;
      const phone = `05012345${10 + i}`;
      const qrToken = `QR-TOKEN-STUDENT-HASH-${i}-${Date.now()}`;
      const major = majors[Math.floor(Math.random() * majors.length)];
      const nationality = nationalities[Math.floor(Math.random() * nationalities.length)];

      const stdRes = await query(
        `INSERT INTO tbl_students 
          (national_id, full_name, building_id, room_id, room_number, major, level, phone, qr_token, registered_by, university_id, apartment_number, nationality)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING student_id`,
        [
          nationalId,
          arabicNames[i],
          room.building_id,
          room.room_id,
          String(room.room_number),
          major,
          'المستوى الخامس',
          phone,
          qrToken,
          managerId,
          universityId,
          room.apartment_number,
          nationality
        ]
      );
      studentIds.push(stdRes.rows[0].student_id);
    }

    // Sync room current_occupancy with active students
    for (const [roomId, count] of Object.entries(studentRooms)) {
      await query(
        `UPDATE tbl_rooms SET current_occupancy = $1 WHERE room_id = $2`,
        [count, roomId]
      );
    }

    // 5. Seed 6 Complaints
    const complaintTemplates = [
      { category: 'Plumbing', desc: 'هناك تسريب مياه مستمر في صنبور دورة المياه الخاصة بالغرفة.', priority: 'Medium', status: 'Pending' },
      { category: 'Electrical', desc: 'مصباح الإضاءة الرئيسي في الغرفة لا يعمل ويحتاج إلى استبدال.', priority: 'High', status: 'In Progress' },
      { category: 'Furniture', desc: 'السرير الأيمن مكسور في القفل الجانبي ويحتاج إلى صيانة.', priority: 'Medium', status: 'Resolved', resolver: super1Id },
      { category: 'Cleaning', desc: 'تراكم الغبار والملوثات في ممر الطابق بسبب أعمال الصيانة الخارجية.', priority: 'Low', status: 'Pending' },
      { category: 'Plumbing', desc: 'انسداد في بالوعة تصريف المياه في شاور الحمام.', priority: 'High', status: 'Resolved', resolver: super2Id },
      { category: 'Electrical', desc: 'مكيف الغرفة يصدر صوتاً مرتفعاً جداً ولا يبرد بالشكل المطلوب.', priority: 'Critical', status: 'Pending' }
    ];

    for (let i = 0; i < complaintTemplates.length; i++) {
      const template = complaintTemplates[i];
      const studentId = studentIds[Math.floor(Math.random() * studentIds.length)];
      await query(
        `INSERT INTO tbl_complaints (student_id, category, description, status, priority, resolved_by, resolved_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          studentId,
          template.category,
          template.desc,
          template.status,
          template.priority,
          template.resolver || null,
          template.resolver ? new Date() : null
        ]
      );
    }

    // 6. Seed 5 Violations
    const violationTemplates = [
      { type: 'التأخر خارج السكن', desc: 'تأخر الطالب في العودة إلى السكن الجامعي بعد الساعة 12 منتصف الليل بدون عذر مقبول.', severity: 'Low' },
      { type: 'مخالفة الهدوء', desc: 'إصدار أصوات صاخبة وإزعاج الطلاب الآخرين في وقت متأخر من الليل.', severity: 'Medium' },
      { type: 'إتلاف ممتلكات', desc: 'إتلاف متعمد لمحتويات الغرفة المشتركة وتكسير مقبض الباب الخارجي.', severity: 'High' },
      { type: 'إدخال زوار بدون تصريح', desc: 'السماح لشخص خارجي بالدخول والمبيت داخل الغرفة دون إذن رسمي من الإدارة.', severity: 'High' },
      { type: 'التدخين داخل المبنى', desc: 'التدخين في الممرات الداخلية للمبنى مما يهدد سلامة الطلاب الآخرين ويعطل أجهزة الإنذار.', severity: 'Medium' }
    ];

    for (let i = 0; i < violationTemplates.length; i++) {
      const template = violationTemplates[i];
      const studentId = studentIds[Math.floor(Math.random() * studentIds.length)];
      const supervisorId = i % 2 === 0 ? super1Id : super2Id;
      
      // Fetch student details to get building/room/apartment
      const stdRes = await query(`
        SELECT building_id, room_number, apartment_number 
        FROM tbl_students WHERE student_id = $1
      `, [studentId]);
      const std = stdRes.rows[0];
      
      const txNum = `VIO-SEED-${1000 + i}-${Math.floor(Math.random() * 9000 + 1000)}`;
      
      await query(
        `INSERT INTO tbl_violations (transaction_number, student_id, building_number, room_number, apartment_number, violation_details, reported_by, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'Submitted')`,
        [
          txNum,
          studentId,
          std ? std.building_id : null,
          std ? parseInt(std.room_number, 10) || null : null,
          std ? std.apartment_number : null,
          `${template.type}: ${template.desc}`,
          supervisorId
        ]
      );
    }

    // 7. Seed 12 Gate Scans
    const scanResults = [
      { result: 'GRANTED', reason: null },
      { result: 'GRANTED', reason: null },
      { result: 'GRANTED', reason: null },
      { result: 'GRANTED', reason: null },
      { result: 'DENIED', reason: 'خارج أوقات الدخول المصرح بها' },
      { result: 'GRANTED', reason: null },
      { result: 'GRANTED', reason: null },
      { result: 'DENIED', reason: 'تصريح المرور منتهي الصلاحية' },
      { result: 'GRANTED', reason: null },
      { result: 'GRANTED', reason: null }
    ];

    for (let i = 0; i < 12; i++) {
      const template = scanResults[i % scanResults.length];
      const studentId = studentIds[Math.floor(Math.random() * studentIds.length)];
      await query(
        `INSERT INTO tbl_gate_scans (student_id, guard_id, result, deny_reason, scanned_at)
         VALUES ($1, $2, $3, $4, NOW() - INTERVAL '${i * 2} hours')`,
        [studentId, guardId, template.result, template.reason]
      );
    }

    // 8. Seed 2 Shifts
    await query(
      `INSERT INTO tbl_shifts (user_id, start_time, end_time, is_completed)
       VALUES ($1, NOW() - INTERVAL '8 hours', NOW() - INTERVAL '2 hours', true)`,
      [guardId]
    );
    await query(
      `INSERT INTO tbl_shifts (user_id, start_time, is_completed)
       VALUES ($1, NOW() - INTERVAL '30 minutes', false)`,
      [guardId]
    );

    res.json({
      success: true,
      message: 'تم توليد كافة بيانات النظام بنجاح (المباني، الغرف، الطلاب، البلاغات، المخالفات، وحركات البوابة!)'
    });
  } catch (err) {
    next(err);
  }
};

const getById = async (req, res, next) => {
  try {
    const { id } = req.params;
    
    // Fetch room details + apartment details + building details
    const roomQuery = await query(
      `SELECT r.*, a.apartment_number, a.floor_number, b.name AS building_name, b.address AS building_address
       FROM tbl_rooms r
       LEFT JOIN tbl_apartments a ON a.apartment_id = r.apartment_id
       LEFT JOIN tbl_buildings b ON b.building_id = a.building_id
       WHERE r.room_id = $1`,
      [id]
    );

    if (roomQuery.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الغرفة المحددة غير موجودة' });
    }

    const room = roomQuery.rows[0];

    // Fetch assigned students
    const studentsQuery = await query(
      `SELECT student_id, national_id, full_name, photo_url, major, level, phone, university_id, nationality, payment_status, is_active
       FROM tbl_students
       WHERE room_id = $1`,
      [id]
    );

    // Fetch room furniture
    const furnitureQuery = await query(
      `SELECT rf.furniture_id, rf.asset_name, rf.status, rf.assigned_student_id, s.full_name AS assigned_student_name
       FROM tbl_room_furniture rf
       LEFT JOIN tbl_students s ON rf.assigned_student_id = s.student_id
       WHERE rf.room_id = $1
       ORDER BY rf.asset_name ASC`,
      [id]
    );

    const rtLower = String(room.room_type || 'double').toLowerCase();
    const disallowedSuffixes = rtLower === 'single' ? ['B', 'C', 'D']
      : rtLower === 'double' ? ['C', 'D']
      : rtLower === 'triple' ? ['D']
      : [];

    room.students = studentsQuery.rows;
    room.furniture = disallowedSuffixes.length === 0
      ? furnitureQuery.rows
      : furnitureQuery.rows.filter(it => {
          const m = String(it.asset_name || '').trim().match(/\s+([A-D])$/i);
          return !(m && disallowedSuffixes.includes(m[1].toUpperCase()));
        });

    res.json({
      success: true,
      data: room
    });
  } catch (err) {
    next(err);
  }
};

const patchRoomKey = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { key_code } = req.body;

    if (key_code === undefined || key_code.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'يجب توفير رمز المفتاح الجديد (key_code) للتحديث',
      });
    }

    // Retrieve original room data before modification
    const originalRes = await query(
      `SELECT key_code, room_number FROM tbl_rooms WHERE room_id = $1`,
      [id]
    );

    if (originalRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'الغرفة المحددة غير موجودة',
      });
    }

    const originalRoom = originalRes.rows[0];

    const { rows } = await query(
      `UPDATE tbl_rooms
       SET key_code = $1
       WHERE room_id = $2
       RETURNING *`,
      [key_code, id]
    );

    // Securely log action into tbl_audit_logs
    await query(
      `INSERT INTO tbl_audit_logs (user_id, action, target_table, target_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        req.user.id || req.user.userId,
        'UPDATE_ROOM_KEY_CODE',
        'tbl_rooms',
        id,
        JSON.stringify({
          key_code: {
            old: originalRoom.key_code,
            new: key_code
          }
        }),
        req.ip
      ]
    );

    res.json({
      success: true,
      message: 'تم تحديث مفتاح الغرفة بنجاح',
      data: rows[0]
    });
  } catch (err) {
    next(err);
  }
};

const createRoom = async (req, res, next) => {
  try {
    const { apartment_id, room_number, room_type, max_capacity, key_code } = req.body;

    if (!apartment_id || !room_number || max_capacity === undefined || max_capacity === null) {
      return res.status(400).json({
        success: false,
        message: 'مطلوب معرّف الشقة ورقم الغرفة والسعة القصوى للغرفة',
      });
    }

    const VALID_TYPES = [
      'single', 'Single',
      'double', 'Double',
      'triple', 'Triple',
      'quad', 'Quad', 'quadruple',
      'storage', 'Storage',
      'safe_deposit', 'Safe_Deposit',
      'guest_storage', 'Guest_Storage',
      'Guest',
      'non_habitable'
    ];
    if (room_type && !VALID_TYPES.includes(room_type)) {
      return res.status(400).json({
        success: false,
        message: 'نوع الغرفة غير صحيح',
      });
    }

    const result = await withTransaction(async (client) => {
      // Check if apartment exists
      const aptRes = await client.query("SELECT building_id FROM tbl_apartments WHERE apartment_id = $1", [apartment_id]);
      if (aptRes.rows.length === 0) {
        throw { status: 404, message: 'الشقة المحددة غير موجودة' };
      }

      // Check if room number already exists in this apartment
      const roomCheck = await client.query(
        "SELECT room_id FROM tbl_rooms WHERE apartment_id = $1 AND room_number = $2",
        [apartment_id, room_number]
      );
      if (roomCheck.rows.length > 0) {
        throw { status: 400, message: 'الغرفة مسجلة بالفعل في هذه الشقة' };
      }

      const { rows } = await client.query(
        `INSERT INTO tbl_rooms (apartment_id, room_number, room_type, max_capacity, key_code)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [
          apartment_id,
          room_number,
          room_type || 'double',
          parseInt(max_capacity),
          key_code || 'NOT_SET'
        ]
      );
      const room = rows[0];

      // Auto-populate 3 initial key copies dynamically
      const defaultCopies = ['Copy #1', 'Copy #2', 'Copy #3'];
      for (const copyNum of defaultCopies) {
        await client.query(
          `INSERT INTO tbl_room_keys (room_id, key_copy_number, current_status)
           VALUES ($1, $2, 'In_Storage')`,
          [room.room_id, copyNum]
        );
      }

      // Auto-populate default baseline furniture based on room type
      const defaultFurnitureItems = [];
      const actualType = room_type || 'double';
      
      if (actualType === 'double') {
        defaultFurnitureItems.push(
          { name: 'سرير A' }, { name: 'سرير B' },
          { name: 'طاولة مكتب A' }, { name: 'طاولة مكتب B' },
          { name: 'كرسي مكتب A' }, { name: 'كرسي مكتب B' },
          { name: 'دولاب ملابس A' }, { name: 'دولاب ملابس B' },
          { name: 'تكييف الغرفة' }, { name: 'ثلاجة الغرفة' }, { name: 'ستارة نافذة' }
        );
      } else if (actualType === 'triple') {
        defaultFurnitureItems.push(
          { name: 'سرير A' }, { name: 'سرير B' }, { name: 'سرير C' },
          { name: 'طاولة مكتب A' }, { name: 'طاولة مكتب B' }, { name: 'طاولة مكتب C' },
          { name: 'كرسي مكتب A' }, { name: 'كرسي مكتب B' }, { name: 'كرسي مكتب C' },
          { name: 'دولاب ملابس A' }, { name: 'دولاب ملابس B' }, { name: 'دولاب ملابس C' },
          { name: 'تكييف الغرفة' }, { name: 'ثلاجة الغرفة' }, { name: 'ستارة نافذة' }
        );
      } else if (actualType === 'quad') {
        defaultFurnitureItems.push(
          { name: 'سرير A' }, { name: 'سرير B' }, { name: 'سرير C' }, { name: 'سرير D' },
          { name: 'طاولة مكتب A' }, { name: 'طاولة مكتب B' }, { name: 'طاولة مكتب C' }, { name: 'طاولة مكتب D' },
          { name: 'كرسي مكتب A' }, { name: 'كرسي مكتب B' }, { name: 'كرسي مكتب C' }, { name: 'كرسي مكتب D' },
          { name: 'دولاب ملابس A' }, { name: 'دولاب ملابس B' }, { name: 'دولاب ملابس C' }, { name: 'دولاب ملابس D' },
          { name: 'تكييف الغرفة' }, { name: 'ثلاجة الغرفة' }, { name: 'ستارة نافذة' }
        );
      } else if (actualType === 'storage') {
        defaultFurnitureItems.push(
          { name: 'أرفف تخزين حديدية' }, { name: 'أرفف تخزين خشبية' },
          { name: 'تكييف الغرفة' }
        );
      }

      for (const item of defaultFurnitureItems) {
        await client.query(
          `INSERT INTO tbl_room_furniture (room_id, asset_name, status)
           VALUES ($1, $2, 'Good')`,
          [room.room_id, item.name]
        );
      }

      return room;
    });

    res.status(201).json({
      success: true,
      message: 'تم إضافة الغرفة وتوليد نسخ المفاتيح وتسكين الأصول تلقائياً بنجاح',
      data: result
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

const addFurniture = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { asset_name } = req.body;

    if (!asset_name) {
      return res.status(400).json({ success: false, message: 'اسم قطعة الأثاث مطلوب' });
    }

    // Check if room exists
    const roomCheck = await query("SELECT room_id FROM tbl_rooms WHERE room_id = $1", [id]);
    if (roomCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الغرفة المحددة غير موجودة' });
    }

    const { rows } = await query(
      `INSERT INTO tbl_room_furniture (room_id, asset_name, status)
       VALUES ($1, $2, 'Good')
       RETURNING *`,
      [id, asset_name]
    );

    res.status(201).json({
      success: true,
      message: 'تم إضافة قطعة الأثاث بنجاح للغرفة',
      data: rows[0]
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/rooms/:id/keys ──────────────────────
const getRoomKeys = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { rows } = await query(
      `SELECT k.*, s.full_name AS assigned_student_name
       FROM tbl_room_keys k
       LEFT JOIN tbl_students s ON k.assigned_student_id = s.student_id
       WHERE k.room_id = $1
       ORDER BY k.key_copy_number ASC`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/rooms/:id/keys ─────────────────────
const addRoomKeyCopy = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { key_copy_number } = req.body;

    if (!key_copy_number) {
      return res.status(400).json({ success: false, message: 'رقم/اسم نسخة المفتاح مطلوب' });
    }

    const { rows } = await query(
      `INSERT INTO tbl_room_keys (room_id, key_copy_number, current_status)
       VALUES ($1, $2, 'In_Storage')
       RETURNING *`,
      [id, key_copy_number]
    );

    res.status(201).json({
      success: true,
      message: 'تم إضافة نسخة مفتاح جديدة بنجاح',
      data: rows[0]
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/keys/handover ──────────────────────
const handoverRoomKey = async (req, res, next) => {
  try {
    const { key_copy_id, student_id, notes } = req.body;
    const userId = req.user.userId || req.user.id;

    if (!key_copy_id || !student_id) {
      return res.status(400).json({ success: false, message: 'مطلوب معرّف نسخة المفتاح ومعرّف الطالب' });
    }

    const result = await withTransaction(async (client) => {
      // Check if student exists
      const studentRes = await client.query("SELECT student_id, room_id FROM tbl_students WHERE student_id = $1", [student_id]);
      if (studentRes.rows.length === 0) {
        throw { status: 404, message: 'الطالب غير موجود' };
      }

      // Update key copy
      const { rows } = await client.query(
        `UPDATE tbl_room_keys
         SET current_status = 'Assigned_To_Student',
             assigned_student_id = $1,
             last_updated_by = $2,
             updated_at = NOW()
         WHERE key_copy_id = $3
         RETURNING *`,
        [student_id, userId, key_copy_id]
      );

      if (rows.length === 0) {
        throw { status: 404, message: 'نسخة المفتاح غير موجودة' };
      }

      // Log transaction
      await client.query(
        `INSERT INTO tbl_key_transactions_log (key_copy_id, student_id, action_type, performed_by, notes)
         VALUES ($1, $2, 'Handover', $3, $4)`,
        [key_copy_id, student_id, userId, notes || 'تم تسليم عهدة المفتاح']
      );

      return rows[0];
    });

    res.json({
      success: true,
      message: 'تم تسليم نسخة المفتاح للطالب وتسجيل العهدة بنجاح',
      data: result
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

// ── POST /api/keys/return ────────────────────────
const returnRoomKey = async (req, res, next) => {
  try {
    const { key_copy_id, notes } = req.body;
    const userId = req.user.userId || req.user.id;

    if (!key_copy_id) {
      return res.status(400).json({ success: false, message: 'مطلوب معرّف نسخة المفتاح' });
    }

    const result = await withTransaction(async (client) => {
      // Find current assignment
      const keyRes = await client.query("SELECT assigned_student_id FROM tbl_room_keys WHERE key_copy_id = $1", [key_copy_id]);
      if (keyRes.rows.length === 0) {
        throw { status: 404, message: 'نسخة المفتاح غير موجودة' };
      }
      const studentId = keyRes.rows[0].assigned_student_id;

      // Update key copy status
      const { rows } = await client.query(
        `UPDATE tbl_room_keys
         SET current_status = 'In_Storage',
             assigned_student_id = NULL,
             last_updated_by = $1,
             updated_at = NOW()
         WHERE key_copy_id = $2
         RETURNING *`,
        [userId, key_copy_id]
      );

      // Log transaction
      await client.query(
        `INSERT INTO tbl_key_transactions_log (key_copy_id, student_id, action_type, performed_by, notes)
         VALUES ($1, $2, 'Return', $3, $4)`,
        [key_copy_id, studentId || null, userId, notes || 'تم إرجاع المفتاح للمستودع']
      );

      return rows[0];
    });

    res.json({
      success: true,
      message: 'تم إرجاع نسخة المفتاح للمستودع وإلغاء العهدة بنجاح',
      data: result
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

// ── POST /api/keys/lost ──────────────────────────
const lostRoomKey = async (req, res, next) => {
  try {
    const { key_copy_id, notes } = req.body;
    const userId = req.user.userId || req.user.id;

    if (!key_copy_id) {
      return res.status(400).json({ success: false, message: 'مطلوب معرّف نسخة المفتاح' });
    }

    const result = await withTransaction(async (client) => {
      // Find current assignment
      const keyRes = await client.query("SELECT assigned_student_id FROM tbl_room_keys WHERE key_copy_id = $1", [key_copy_id]);
      if (keyRes.rows.length === 0) {
        throw { status: 404, message: 'نسخة المفتاح غير موجودة' };
      }
      const studentId = keyRes.rows[0].assigned_student_id;

      // Update key copy status
      const { rows } = await client.query(
        `UPDATE tbl_room_keys
         SET current_status = 'Lost',
             assigned_student_id = NULL,
             last_updated_by = $1,
             updated_at = NOW()
         WHERE key_copy_id = $2
         RETURNING *`,
        [userId, key_copy_id]
      );

      // Log transaction
      await client.query(
        `INSERT INTO tbl_key_transactions_log (key_copy_id, student_id, action_type, performed_by, notes)
         VALUES ($1, $2, 'Mark_As_Lost', $3, $4)`,
        [key_copy_id, studentId || null, userId, notes || 'تم الإبلاغ عن فقدان المفتاح']
      );

      return rows[0];
    });

    res.json({
      success: true,
      message: 'تم تسجيل فقدان نسخة المفتاح وتحديث العهدة بنجاح',
      data: result
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

const updateFurniture = async (req, res, next) => {
  try {
    const { furnitureId } = req.params;
    const { status, assigned_student_id } = req.body;
    
    // Check if furniture exists
    const furnCheck = await query("SELECT furniture_id FROM tbl_room_furniture WHERE furniture_id = $1", [furnitureId]);
    if (furnCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'قطعة الأثاث غير موجودة' });
    }
    
    const { rows } = await query(
      `UPDATE tbl_room_furniture
       SET status = COALESCE($1, status),
           assigned_student_id = $2
       WHERE furniture_id = $3
       RETURNING *`,
      [
        status,
        assigned_student_id === undefined ? null : (assigned_student_id === '' || assigned_student_id === 'null' ? null : parseInt(assigned_student_id)),
        furnitureId
      ]
    );
    
    res.json({
      success: true,
      message: 'تم تحديث قطعة الأثاث بنجاح',
      data: rows[0]
    });
  } catch (err) {
    next(err);
  }
};

const deleteFurniture = async (req, res, next) => {
  try {
    const { furnitureId } = req.params;
    const furnCheck = await query("SELECT furniture_id FROM tbl_room_furniture WHERE furniture_id = $1", [furnitureId]);
    if (furnCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'قطعة الأثاث غير موجودة' });
    }
    
    await query("DELETE FROM tbl_room_furniture WHERE furniture_id = $1", [furnitureId]);
    res.json({ success: true, message: 'تم حذف قطعة الأثاث بنجاح' });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getAll,
  getAllRooms,
  create,
  update,
  updateRoomKey,
  seedRooms,
  getById,
  patchRoomKey,
  createRoom,
  addFurniture,
  getRoomKeys,
  addRoomKeyCopy,
  handoverRoomKey,
  returnRoomKey,
  lostRoomKey,
  updateFurniture,
  deleteFurniture
};
