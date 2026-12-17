/**
 * buildings.controller.js
 * ─────────────────────────────────────────────────
 * Extracted from routes/index.js for maintainability.
 * Handles all building-related operations.
 * ─────────────────────────────────────────────────
 */

const { query, withTransaction } = require('../config/database');

// ── GET /api/buildings ───────────────────────────
const getAll = async (req, res, next) => {
  try {
    let sql = `
      SELECT b.*,
             (SELECT COUNT(*) FROM tbl_rooms r JOIN tbl_apartments a ON r.apartment_id = a.apartment_id WHERE a.building_id = b.building_id) AS total_rooms,
             COALESCE((
               SELECT COUNT(*) 
               FROM tbl_students s 
               LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
               LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
               WHERE (
                  s.building_id = b.building_id 
                  OR (s.building_id IS NULL AND a.building_id = b.building_id)
                )
               AND (s.is_active IS NOT FALSE)
             ), 0)::int AS student_count,
             COALESCE((
               SELECT COUNT(*) 
               FROM tbl_students s 
               LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
               LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
               WHERE (
                  s.building_id = b.building_id 
                  OR (s.building_id IS NULL AND a.building_id = b.building_id)
                )
               AND (s.is_active IS NOT FALSE)
               AND s.in_dorm = true
             ), 0)::int AS students_in_dorm,
             COALESCE((
               SELECT COUNT(*) 
               FROM tbl_students s 
               LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
               LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
               WHERE (
                  s.building_id = b.building_id 
                  OR (s.building_id IS NULL AND a.building_id = b.building_id)
                )
               AND (s.is_active IS NOT FALSE)
               AND (s.in_dorm = false OR s.in_dorm IS NULL)
             ), 0)::int AS students_outside_dorm,
             COALESCE((
               SELECT SUM(r.max_capacity) 
               FROM tbl_rooms r 
               JOIN tbl_apartments a ON r.apartment_id = a.apartment_id 
               WHERE a.building_id = b.building_id
                 AND r.room_type NOT IN ('storage', 'guest_storage', 'safe_deposit', 'Guest_Storage', 'non_habitable')
             ), 0)::int AS total_capacity
       FROM tbl_buildings b
    `;
    const params = [];
    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }
    
    if (filterGender === 'male' || filterGender === 'female') {
      sql += ` WHERE b.gender = $1`;
      params.push(filterGender);
    }
    
    sql += ` ORDER BY b.building_number ASC`;
    const { rows } = await query(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/buildings/:id ────────────────────────
const getById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const numericId = parseInt(id, 10);
    if (isNaN(numericId)) {
      return res.status(404).json({ success: false, message: 'المبنى غير موجود' });
    }

    const { rows } = await query(
      `SELECT b.*,
              (SELECT COUNT(*) FROM tbl_rooms r JOIN tbl_apartments a ON r.apartment_id = a.apartment_id WHERE a.building_id = b.building_id) AS total_rooms,
              COALESCE((
                SELECT COUNT(*) 
                FROM tbl_students s 
                LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
                LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
                WHERE (
                  s.building_id = b.building_id 
                  OR (s.building_id IS NULL AND a.building_id = b.building_id)
                )
                AND (s.is_active IS NOT FALSE)
              ), 0)::int AS student_count,
              COALESCE((
                SELECT COUNT(*) 
                FROM tbl_students s 
                LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
                LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
                WHERE (
                  s.building_id = b.building_id 
                  OR (s.building_id IS NULL AND a.building_id = b.building_id)
                )
                AND (s.is_active IS NOT FALSE)
                AND s.in_dorm = true
              ), 0)::int AS students_in_dorm,
              COALESCE((
                SELECT COUNT(*) 
                FROM tbl_students s 
                LEFT JOIN tbl_rooms r ON s.room_id = r.room_id
                LEFT JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
                WHERE (
                  s.building_id = b.building_id 
                  OR (s.building_id IS NULL AND a.building_id = b.building_id)
                )
                AND (s.is_active IS NOT FALSE)
                AND (s.in_dorm = false OR s.in_dorm IS NULL)
              ), 0)::int AS students_outside_dorm,
              COALESCE((
                SELECT SUM(r.max_capacity) 
                FROM tbl_rooms r 
                JOIN tbl_apartments a ON r.apartment_id = a.apartment_id 
                WHERE a.building_id = b.building_id
                  AND r.room_type NOT IN ('storage', 'guest_storage', 'safe_deposit', 'Guest_Storage', 'non_habitable')
              ), 0)::int AS total_capacity
       FROM tbl_buildings b
       WHERE b.building_id = $1 OR b.building_number = $1
       ORDER BY (b.building_id = $1) DESC
       LIMIT 1`,
      [numericId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المبنى غير موجود' });
    }

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/buildings ───────────────────────────
const create = async (req, res, next) => {
  try {
    const { building_number, name, address, gender } = req.body;

    if (!building_number) {
      return res.status(400).json({ success: false, message: 'رقم المبنى مطلوب' });
    }

    const VALID_GENDERS = ['male', 'female'];
    const finalGender = gender && VALID_GENDERS.includes(gender) ? gender : 'male';

    // Check if building_number already exists for this dorm section (male / female)
    const checkExist = await query(
      "SELECT building_id FROM tbl_buildings WHERE building_number = $1 AND gender = $2",
      [building_number, finalGender]
    );
    if (checkExist.rows.length > 0) {
      return res.status(400).json({ success: false, message: 'مبنى بهذا الرقم موجود بالفعل في هذا القسم' });
    }

    const { rows } = await query(
      `INSERT INTO tbl_buildings (building_number, name, address, gender)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [building_number, name || `مبنى رقم ${building_number}`, address || 'الحرم الجامعي', finalGender]
    );

    res.status(201).json({ success: true, message: 'تم إضافة المبنى بنجاح', data: rows[0] });
  } catch (err) {
    next(err);
  }
};

const getHierarchy = async (req, res, next) => {
  try {
    const { id } = req.params;
    const numericId = parseInt(id, 10);
    if (isNaN(numericId)) {
      return res.status(404).json({ success: false, message: 'المبنى غير موجود' });
    }

    // Fetch the building details by building_id first, then building_number
    let buildingRes = await query(
      `SELECT * FROM tbl_buildings WHERE building_id = $1`,
      [numericId]
    );

    if (buildingRes.rows.length === 0) {
      buildingRes = await query(
        `SELECT * FROM tbl_buildings WHERE building_number = $1 LIMIT 1`,
        [numericId]
      );
    }

    if (buildingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المبنى غير موجود' });
    }

    const building = buildingRes.rows[0];
    const targetBuildingId = building.building_id;

    // Fetch all apartments in this building
    let apartmentsRes = { rows: [] };
    try {
      apartmentsRes = await query(
        `SELECT * FROM tbl_apartments WHERE building_id = $1 ORDER BY floor_number, apartment_number ASC`,
        [targetBuildingId]
      );
    } catch (aptErr) {
      console.warn('Warning: Could not fetch apartments:', aptErr.message);
    }

    // Fetch all rooms in this building
    let roomsRes = { rows: [] };
    try {
      roomsRes = await query(
        `SELECT r.*, 
                (SELECT COUNT(*) FROM tbl_students s WHERE s.room_id = r.room_id) AS occupant_count
         FROM tbl_rooms r
         JOIN tbl_apartments a ON r.apartment_id = a.apartment_id
         WHERE a.building_id = $1
         ORDER BY r.room_number ASC`,
        [targetBuildingId]
      );
    } catch (roomErr) {
      console.warn('Warning: Could not fetch rooms:', roomErr.message);
    }

    // Fetch all shared facilities in this building
    let facilitiesRes = { rows: [] };
    try {
      facilitiesRes = await query(
        `SELECT sf.*, a.apartment_number
         FROM tbl_shared_facilities sf
         JOIN tbl_apartments a ON sf.apartment_id = a.apartment_id
         WHERE a.building_id = $1
         ORDER BY a.apartment_number, sf.facility_name ASC`,
        [targetBuildingId]
      );
    } catch (facErr) {
      console.warn('Warning: Could not fetch facilities:', facErr.message);
    }

    // Group rooms by apartment
    const roomsByApartment = {};
    for (const r of roomsRes.rows) {
      if (!roomsByApartment[r.apartment_id]) {
        roomsByApartment[r.apartment_id] = [];
      }
      roomsByApartment[r.apartment_id].push(r);
    }

    // Group facilities by apartment
    const facilitiesByApartment = {};
    for (const f of facilitiesRes.rows) {
      if (!facilitiesByApartment[f.apartment_id]) {
        facilitiesByApartment[f.apartment_id] = [];
      }
      facilitiesByApartment[f.apartment_id].push(f);
    }

    // Structure floors -> apartments
    const floorsMap = {};
    for (const apt of apartmentsRes.rows) {
      if (apt.apartment_number && String(apt.apartment_number).startsWith('إستراحة')) continue;
      const fl = apt.floor_number !== undefined && apt.floor_number !== null ? parseInt(apt.floor_number, 10) : 0;
      if (!floorsMap[fl]) {
        floorsMap[fl] = {
          apartments: []
        };
      }

      // Attach rooms and facilities
      apt.rooms = (roomsByApartment[apt.apartment_id] || []).sort((a, b) => {
        const numA = parseInt(String(a.room_number).replace(/\D/g, ''), 10) || 0;
        const numB = parseInt(String(b.room_number).replace(/\D/g, ''), 10) || 0;
        return numA - numB;
      });
      apt.facilities = facilitiesByApartment[apt.apartment_id] || [];
      floorsMap[fl].apartments.push(apt);
    }

    // Convert floorsMap to array and sort apartments numerically
    const floors = Object.keys(floorsMap).map(flNum => ({
      floor_number: parseInt(flNum, 10),
      apartments: floorsMap[flNum].apartments.sort((a, b) => {
        const numA = parseInt(String(a.apartment_number).replace(/\D/g, ''), 10) || 0;
        const numB = parseInt(String(b.apartment_number).replace(/\D/g, ''), 10) || 0;
        return numA - numB;
      })
    })).sort((a, b) => a.floor_number - b.floor_number);

    res.json({
      success: true,
      data: {
        building,
        floors
      }
    });

  } catch (err) {
    next(err);
  }
};

const getFacilityById = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Fetch facility + apartment + building
    const facilityRes = await query(
      `SELECT sf.*, a.apartment_number, a.floor_number, b.name AS building_name
       FROM tbl_shared_facilities sf
       LEFT JOIN tbl_apartments a ON a.apartment_id = sf.apartment_id
       LEFT JOIN tbl_buildings b ON b.building_id = a.building_id
       WHERE sf.facility_id = $1`,
      [id]
    );

    if (facilityRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المرفق غير موجود' });
    }

    const facility = facilityRes.rows[0];

    // Fetch assets in this facility
    const assetsRes = await query(
      `SELECT * FROM tbl_facility_assets WHERE facility_id = $1 ORDER BY asset_name ASC`,
      [id]
    );

    // Fetch maintenance requests history
    const maintenanceRes = await query(
      `SELECT mr.*, u.full_name AS reported_by_name
       FROM tbl_maintenance_requests mr
       LEFT JOIN tbl_users u ON u.user_id = mr.reported_by
       WHERE mr.facility_id = $1
       ORDER BY mr.created_at DESC`,
      [id]
    );

    facility.assets = assetsRes.rows;
    facility.maintenance_history = maintenanceRes.rows;

    res.json({ success: true, data: facility });
  } catch (err) {
    next(err);
  }
};

const createApartment = async (req, res, next) => {
  try {
    const { building_id, floor_number, apartment_number } = req.body;

    if (!building_id || floor_number === undefined || !apartment_number) {
      return res.status(400).json({ success: false, message: 'مطلوب معرّف المبنى ورقم الدور ورقم الشقة' });
    }

    const result = await withTransaction(async (client) => {
      // 1. Check if building exists
      const bCheck = await client.query(
        "SELECT building_id FROM tbl_buildings WHERE building_id = $1",
        [building_id]
      );
      if (bCheck.rows.length === 0) {
        throw { status: 404, message: 'المبنى المحدد غير موجود' };
      }

      // 2. Check if apartment already exists for this building+floor combination
      const aptCheck = await client.query(
        "SELECT apartment_id FROM tbl_apartments WHERE building_id = $1 AND floor_number = $2 AND apartment_number = $3",
        [building_id, floor_number, apartment_number]
      );
      if (aptCheck.rows.length > 0) {
        throw { status: 400, message: 'الشقة مسجلة بالفعل في هذا الدور' };
      }

      // 3. Create apartment
      const { rows: aptRows } = await client.query(
        `INSERT INTO tbl_apartments (building_id, floor_number, apartment_number)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [building_id, floor_number, apartment_number]
      );
      const apartment = aptRows[0];

      apartment.facilities = [];
      return apartment;
    });

    res.status(201).json({
      success: true,
      message: 'تم إضافة الشقة السكنية بنجاح',
      data: result
    });

  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    next(err);
  }
};

const getInfrastructureTree = async (req, res, next) => {
  try {
    // 1. Fetch all buildings
    let buildingsQuery = "SELECT * FROM tbl_buildings";
    const params = [];
    let filterGender = req.query.gender;
    if (req.user && req.user.dorm_type && req.user.dorm_type !== 'both') {
      filterGender = req.user.dorm_type;
    }
    
    if (filterGender === 'male' || filterGender === 'female') {
      buildingsQuery += " WHERE gender = $1";
      params.push(filterGender);
    }
    buildingsQuery += " ORDER BY building_number ASC";
    
    const buildingsRes = await query(buildingsQuery, params);
    const buildings = buildingsRes.rows;

    // 2. Fetch all apartments
    const apartmentsRes = await query("SELECT * FROM tbl_apartments ORDER BY floor_number, apartment_number ASC");
    const apartments = apartmentsRes.rows;

    // 3. Fetch all rooms (with occupant counts)
    const roomsRes = await query(
      `SELECT r.*, 
              (SELECT COUNT(*) FROM tbl_students s WHERE s.room_id = r.room_id) AS occupant_count
       FROM tbl_rooms r
       ORDER BY r.room_number ASC`
    );
    const rooms = roomsRes.rows;

    // 4. Fetch all shared facilities
    const facilitiesRes = await query("SELECT * FROM tbl_shared_facilities ORDER BY facility_name ASC");
    const facilities = facilitiesRes.rows;

    // Map rooms and facilities to apartments
    const roomsByApartment = {};
    for (const r of rooms) {
      if (!roomsByApartment[r.apartment_id]) {
        roomsByApartment[r.apartment_id] = [];
      }
      roomsByApartment[r.apartment_id].push(r);
    }

    const facilitiesByApartment = {};
    for (const f of facilities) {
      if (!facilitiesByApartment[f.apartment_id]) {
        facilitiesByApartment[f.apartment_id] = [];
      }
      facilitiesByApartment[f.apartment_id].push(f);
    }

    // Attach rooms and facilities to apartments
    for (const apt of apartments) {
      apt.rooms = roomsByApartment[apt.apartment_id] || [];
      apt.facilities = facilitiesByApartment[apt.apartment_id] || [];
    }

    // Group apartments by building and floor
    const apartmentsByBuilding = {};
    for (const apt of apartments) {
      if (!apartmentsByBuilding[apt.building_id]) {
        apartmentsByBuilding[apt.building_id] = {};
      }
      const fl = apt.floor_number;
      if (!apartmentsByBuilding[apt.building_id][fl]) {
        apartmentsByBuilding[apt.building_id][fl] = [];
      }
      apartmentsByBuilding[apt.building_id][fl].push(apt);
    }

    // Structure each building's floors
    for (const b of buildings) {
      const bApts = apartmentsByBuilding[b.building_id] || {};
      b.floors = Object.keys(bApts).map(flNum => ({
        floor_number: parseInt(flNum),
        apartments: bApts[flNum]
      })).sort((a, b) => a.floor_number - b.floor_number);
    }

    res.json({
      success: true,
      data: buildings
    });
  } catch (err) {
    next(err);
  }
};

// ── PUT /api/buildings/:id ────────────────────────
const update = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { building_number, name, address, gender } = req.body;

    const check = await query('SELECT * FROM tbl_buildings WHERE building_id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المبنى غير موجود' });
    }

    const VALID_GENDERS = ['male', 'female'];
    const updatedGender = gender !== undefined && VALID_GENDERS.includes(gender) ? gender : check.rows[0].gender;

    const { rows } = await query(
      `UPDATE tbl_buildings
       SET building_number = COALESCE($1, building_number),
           name            = COALESCE($2, name),
           address         = COALESCE($3, address),
           gender          = COALESCE($4, gender)
       WHERE building_id = $5
       RETURNING *`,
      [building_number, name, address, updatedGender, id]
    );

    res.json({ success: true, message: 'تم تحديث بيانات المبنى', data: rows[0] });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/buildings/:id ─────────────────────
const remove = async (req, res, next) => {
  try {
    const { id } = req.params;

    const check = await query('SELECT building_id, name FROM tbl_buildings WHERE building_id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'المبنى غير موجود' });
    }

    // CASCADE will handle apartments -> rooms -> keys etc.
    await query('DELETE FROM tbl_buildings WHERE building_id = $1', [id]);

    res.json({ success: true, message: `تم حذف المبنى "${check.rows[0].name}" وجميع محتوياته` });
  } catch (err) {
    next(err);
  }
};

// ── DELETE /api/apartments/:id ────────────────────
const removeApartment = async (req, res, next) => {
  try {
    const { id } = req.params;

    const check = await query('SELECT apartment_id, apartment_number FROM tbl_apartments WHERE apartment_id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'الشقة غير موجودة' });
    }

    await query('DELETE FROM tbl_apartments WHERE apartment_id = $1', [id]);

    res.json({ success: true, message: `تم حذف الشقة ${check.rows[0].apartment_number} وجميع غرفها` });
  } catch (err) {
    next(err);
  }
};

module.exports = { 
  getAll, 
  getById, 
  create,
  update,
  remove,
  getHierarchy, 
  getFacilityById, 
  createApartment,
  removeApartment,
  getInfrastructureTree 
};
