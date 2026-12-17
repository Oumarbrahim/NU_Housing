/**
 * routes/rooms.routes.js
 * ─────────────────────────────────────────────────
 * Defines routes for dormitory room and physical key management.
 * Equipped with proper authentication and RBAC middlewares.
 * ─────────────────────────────────────────────────
 */

const express = require('express');
const router  = express.Router();

const roomsCtrl = require('../controllers/rooms.controller');
const { authenticate, authorize } = require('../middleware/auth');
const { ROLE_GROUPS } = require('../config/constants');

// GET /api/rooms -> Fetches all rooms ordered strictly by room_number (1 to 80)
// Accessible by Dorm_Manager, Supervisor, and Guard
router.get(
  '/',
  authenticate,
  authorize(...ROLE_GROUPS.ALL_STAFF),
  roomsCtrl.getAllRooms
);

// POST /api/rooms -> Creates a new room
// Restricted to Dorm_Manager and General_Supervisor
router.post(
  '/',
  authenticate,
  authorize(...ROLE_GROUPS.OPERATIONAL_MANAGERS),
  roomsCtrl.createRoom
);

// POST /api/rooms/:id/furniture -> Adds dynamic furniture items to a specific room
router.post(
  '/:id/furniture',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.addFurniture
);

// PUT /api/rooms/furniture/:furnitureId -> Updates furniture attributes (status, assigned_student_id)
router.put(
  '/furniture/:furnitureId',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.updateFurniture
);

// DELETE /api/rooms/furniture/:furnitureId -> Deletes a furniture item
router.delete(
  '/furniture/:furnitureId',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.deleteFurniture
);

// PUT /api/rooms/:id -> Updates room attributes
// Restricted to Dorm_Manager and Supervisor
router.put(
  '/:id',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.update
);

// PUT /api/rooms/:roomId/key -> Updates the physical key_code and/or status of a specific room
// Strictly restricted to Dorm_Manager and Supervisor
router.put(
  '/:roomId/key',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.updateRoomKey
);

// GET /api/rooms/:id -> Fetches unified room metadata, nested occupants, and furniture inventory
router.get(
  '/:id',
  authenticate,
  authorize(...ROLE_GROUPS.ALL_STAFF),
  roomsCtrl.getById
);

// GET /api/rooms/:id/keys -> Fetches all physical key copies for the room
router.get(
  '/:id/keys',
  authenticate,
  authorize(...ROLE_GROUPS.ALL_STAFF),
  roomsCtrl.getRoomKeys
);

// POST /api/rooms/:id/keys -> Adds a new key copy dynamically
router.post(
  '/:id/keys',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.addRoomKeyCopy
);

// POST /api/keys/handover -> Handover a key copy to a student
router.post(
  '/keys/handover',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.handoverRoomKey
);

// POST /api/keys/return -> Return a key copy back to storage
router.post(
  '/keys/return',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.returnRoomKey
);

// POST /api/keys/lost -> Mark a key copy as lost
router.post(
  '/keys/lost',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.lostRoomKey
);

// PATCH /api/rooms/:id/key -> Updates room physical key identifier live via API
router.patch(
  '/:id/key',
  authenticate,
  authorize(...ROLE_GROUPS.STUDENT_OPS),
  roomsCtrl.patchRoomKey
);

// POST /api/rooms/seed -> Re-seeds database with fresh rooms and buildings
// Strictly restricted to Dorm_Manager
router.post(
  '/seed',
  authenticate,
  authorize(...ROLE_GROUPS.MANAGER_ONLY),
  roomsCtrl.seedRooms
);

module.exports = router;
