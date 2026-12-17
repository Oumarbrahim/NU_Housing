const { Client } = require('pg');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const seed = async () => {
  const connectionConfig = process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } }
    : {
        host: process.env.DB_HOST || '127.0.0.1',
        port: process.env.DB_PORT || 5432,
        database: process.env.DB_NAME || 'dorm_db',
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD,
      };

  const client = new Client(connectionConfig);

  try {
    await client.connect();
    console.log("Connected to DB. Starting seed process...");

    // 1. Add apartments and total_rooms columns to tbl_buildings if they don't exist (v1 migrations helper compatibility)
    await client.query(`ALTER TABLE tbl_buildings ADD COLUMN IF NOT EXISTS apartments INT DEFAULT 0;`);
    await client.query(`ALTER TABLE tbl_buildings ADD COLUMN IF NOT EXISTS total_rooms INT DEFAULT 0;`);

    // 2. Truncate tables to insert fresh structured data
    await client.query(`TRUNCATE tbl_buildings, tbl_students, tbl_shifts, tbl_audit_logs, tbl_gate_scans, tbl_roster_shifts, tbl_teams, tbl_staff_members, tbl_users RESTART IDENTITY CASCADE;`);
    console.log("Cleared old data.");

    // 3. Seed supervisor and manager user accounts
    console.log("Seeding user accounts...");
    const managerHash = await bcrypt.hash('p_manager', 10);
    const adminHash = await bcrypt.hash('p_admin', 10);
    const amarHash = await bcrypt.hash('p_amar', 10);
    const cleanHash = await bcrypt.hash('p_clean', 10);
    const guardHash = await bcrypt.hash('p_guard1', 10);

    const users = [
      { username: 'manager', password_hash: managerHash, full_name: 'مدير السكن العام', role: 'Dorm_Manager' },
      { username: 'admin', password_hash: adminHash, full_name: 'مدير النظام', role: 'Dorm_Manager' },
      { username: 'amar', password_hash: amarHash, full_name: 'عمار ابراهيم', role: 'Cleanliness_Officer' },
      { username: 'clean_super', password_hash: cleanHash, full_name: 'مشرف النظافة', role: 'Cleanliness_Officer' },
      { username: 'guard1', password_hash: guardHash, full_name: 'حارس البوابة الرئيسية', role: 'Gate_Guard' }
    ];

    for (const u of users) {
      await client.query(
        `INSERT INTO tbl_users (username, password_hash, full_name, role)
         VALUES ($1, $2, $3, $4)`,
        [u.username, u.password_hash, u.full_name, u.role]
      );
    }
    console.log("User accounts seeded successfully.");

    // 4. Seed dynamic roster shifts
    console.log("Seeding roster shifts...");
    const shiftMorningRes = await client.query(
      `INSERT INTO tbl_roster_shifts (shift_name, start_time, end_time)
       VALUES ('الفترة الصباحية', '08:00:00', '16:00:00') RETURNING shift_id`
    );
    const shiftMorningId = shiftMorningRes.rows[0].shift_id;

    const shiftEveningRes = await client.query(
      `INSERT INTO tbl_roster_shifts (shift_name, start_time, end_time)
       VALUES ('الفترة المسائية', '19:00:00', '22:00:00') RETURNING shift_id`
    );
    const shiftEveningId = shiftEveningRes.rows[0].shift_id;

    // 5. Seed dynamic teams
    console.log("Seeding work teams...");
    const team1Res = await client.query(
      `INSERT INTO tbl_teams (team_name, shift_id)
       VALUES ('الفريق الأول', $1) RETURNING team_id`,
      [shiftMorningId]
    );
    const team1Id = team1Res.rows[0].team_id;

    const team2Res = await client.query(
      `INSERT INTO tbl_teams (team_name, shift_id)
       VALUES ('الفريق الثاني', $1) RETURNING team_id`,
      [shiftEveningId]
    );
    const team2Id = team2Res.rows[0].team_id;

    // 6. Seed staff members
    console.log("Seeding staff roster members...");
    const staffData = [
      { name: 'عبد الرحمن عبد الوهاب الحميقاتي', phone: '0512345678', teamId: team2Id, role: 'Cleanliness_Officer' },
      { name: 'عبد السلام سامي مخزوم', phone: '0512345678', teamId: team2Id, role: 'Cleanliness_Officer' },
      { name: 'عبد المجيد محمد باكثير', phone: '0512345678', teamId: team2Id, role: 'Cleanliness_Officer' },
      { name: 'عمار ابراهيم', phone: '0534262704', teamId: team2Id, role: 'Cleanliness_Officer' },
      { name: 'مشرف النظافة', phone: '0555555555', teamId: team2Id, role: 'Cleanliness_Officer' },
      { name: 'حارس البوابة الرئيسية', phone: '0566666666', teamId: team1Id, role: 'Gate_Guard' }
    ];

    for (const sm of staffData) {
      await client.query(
        `INSERT INTO tbl_staff_members (full_name, phone, team_id, team_role, is_active)
         VALUES ($1, $2, $3, $4, TRUE)`,
        [sm.name, sm.phone, sm.teamId, sm.role]
      );
    }
    console.log("Staff roster members seeded.");

    // Capacities to randomly pick from
    const capacities = [2, 3, 4];
    const capacityTypes = {
      2: 'double',
      3: 'triple',
      4: 'quad'
    };

    // 7. Generate 6 buildings
    console.log("Seeding buildings and rooms...");
    for (let b = 1; b <= 6; b++) {
      const bRes = await client.query(
        `INSERT INTO tbl_buildings (building_number, name, address) VALUES ($1, $2, $3) RETURNING building_id`,
        [b, `المبنى رقم ${b}`, 'الحرم الجامعي']
      );
      const buildingId = bRes.rows[0].building_id;

      // 5 floors: Ground (0) to 4
      for (let floor = 0; floor <= 4; floor++) {
        // Create Floor Lounge
        const loungeAptNumber = `إستراحة - الدور ${floor}`;
        const loungeAptRes = await client.query(
          `INSERT INTO tbl_apartments (building_id, floor_number, apartment_number) VALUES ($1, $2, $3) RETURNING apartment_id`,
          [buildingId, floor, loungeAptNumber]
        );
        const loungeAptId = loungeAptRes.rows[0].apartment_id;

        const loungeFacRes = await client.query(
          `INSERT INTO tbl_shared_facilities (apartment_id, facility_name, status) VALUES ($1, $2, 'Functional') RETURNING facility_id`,
          [loungeAptId, 'إستراحة']
        );
        const loungeFacId = loungeFacRes.rows[0].facility_id;

        const defaultLoungeAssets = ['TV', 'Sofa', 'Air_Conditioner', 'Tables'];
        for (const assetName of defaultLoungeAssets) {
          await client.query(
            `INSERT INTO tbl_facility_assets (facility_id, asset_name, status) VALUES ($1, $2, 'Functional')`,
            [loungeFacId, assetName]
          );
        }

        // 4 apartments per floor
        for (let apt = 1; apt <= 4; apt++) {
          const aptNumber = `شقة ${floor}${apt}`;
          const aptRes = await client.query(
            `INSERT INTO tbl_apartments (building_id, floor_number, apartment_number) VALUES ($1, $2, $3) RETURNING apartment_id`,
            [buildingId, floor, aptNumber]
          );
          const apartmentId = aptRes.rows[0].apartment_id;

          // Create default shared facilities for this apartment
          const defaultFacilities = [
            { name: 'مطبخ الشقة',                        assets: ['Fridge', 'Oven', 'Microwave', 'Water_Boiler'] },
            { name: 'دورات المياه والمغاسل',              assets: ['Water_Heater', 'Lighting', 'Exhaust_Fan'] },
            { name: 'منور الصيانة والتوصيالت الفنية',     assets: ['Ventilation_Fan', 'Main_Pipes'] }
          ];

          for (const df of defaultFacilities) {
            const facRes = await client.query(
              `INSERT INTO tbl_shared_facilities (apartment_id, facility_name, status) VALUES ($1, $2, 'Functional') RETURNING facility_id`,
              [apartmentId, df.name]
            );
            const facilityId = facRes.rows[0].facility_id;

            for (const assetName of df.assets) {
              await client.query(
                `INSERT INTO tbl_facility_assets (facility_id, asset_name, status) VALUES ($1, $2, 'Functional')`,
                [facilityId, assetName]
              );
            }
          }

          // 4 rooms per apartment
          for (let r = 1; r <= 4; r++) {
            const roomNumber = `غرفة ${floor}${apt}${r}`;
            const capacity = capacities[Math.floor(Math.random() * capacities.length)];
            const roomType = capacityTypes[capacity];
            const keyCode = `KEY-B${b}-F${floor}-A${apt}-R${r}`;

            const roomRes = await client.query(
              `INSERT INTO tbl_rooms (apartment_id, room_number, room_type, max_capacity, key_code)
               VALUES ($1, $2, $3, $4, $5) RETURNING room_id`,
              [apartmentId, roomNumber, roomType, capacity, keyCode]
            );
            const roomId = roomRes.rows[0].room_id;

            // Generate baseline furniture checklist for this room
            const defaultFurnitureItems = [];
            if (roomType === 'double') {
              defaultFurnitureItems.push(
                'سرير A', 'سرير B',
                'طاولة مكتب A', 'طاولة مكتب B',
                'كرسي مكتب A', 'كرسي مكتب B',
                'دولاب ملابس A', 'دولاب ملابس B',
                'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'
              );
            } else if (roomType === 'triple') {
              defaultFurnitureItems.push(
                'سرير A', 'سرير B', 'سرير C',
                'طاولة مكتب A', 'طاولة مكتب B', 'طاولة مكتب C',
                'كرسي مكتب A', 'كرسي مكتب B', 'كرسي مكتب C',
                'دولاب ملابس A', 'دولاب ملابس B', 'دولاب ملابس C',
                'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'
              );
            } else if (roomType === 'quad') {
              defaultFurnitureItems.push(
                'سرير A', 'سرير B', 'سرير C', 'سرير D',
                'طاولة مكتب A', 'طاولة مكتب B', 'طاولة مكتب C', 'طاولة مكتب D',
                'كرسي مكتب A', 'كرسي مكتب B', 'كرسي مكتب C', 'كرسي مكتب D',
                'دولاب ملابس A', 'دولاب ملابس B', 'دولاب ملابس C', 'دولاب ملابس D',
                'تكييف الغرفة', 'ثلاجة الغرفة', 'ستارة نافذة'
              );
            }

            for (const item of defaultFurnitureItems) {
              await client.query(
                `INSERT INTO tbl_room_furniture (room_id, asset_name, status)
                 VALUES ($1, $2, 'Good')`,
                [roomId, item]
              );
            }

            // Generate 3 room key copies in tbl_room_keys
            for (let k = 1; k <= 3; k++) {
              await client.query(
                `INSERT INTO tbl_room_keys (room_id, key_copy_number, current_status)
                 VALUES ($1, $2, 'In_Storage')`,
                [roomId, `Copy #${k}`]
              );
            }
          }
        }
      }
      console.log(`Generated Building ${b} with 5 floors, 20 apartments, 80 rooms, and all associated keys, facilities, assets, and furniture.`);
    }

    // Update the building totals
    await client.query(`
      UPDATE tbl_buildings b
      SET total_rooms = (
        SELECT COUNT(*) 
        FROM tbl_rooms r 
        JOIN tbl_apartments a ON r.apartment_id = a.apartment_id 
        WHERE a.building_id = b.building_id
      )
    `);

    await client.query(`
      UPDATE tbl_buildings b
      SET apartments = (
        SELECT COUNT(*) 
        FROM tbl_apartments a 
        WHERE a.building_id = b.building_id
      )
    `);

    console.log("Seed completed successfully! 6 Buildings, 120 Apartments, 480 Rooms, 1440 Keys generated in dynamic v7 schema layout.");
  } catch (err) {
    console.error("Error seeding data:", err);
  } finally {
    await client.end();
  }
};

seed();
