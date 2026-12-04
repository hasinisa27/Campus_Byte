const express = require('express');
const router = express.Router();
const canteenController = require('../controllers/canteenController');
const { verifyToken, requireAdmin, requireCanteenAccess } = require('../middleware/auth');

// Public / Student endpoints
// GET /api/canteens - list all 3 canteens with live status and waiting times
router.get('/', canteenController.getAllCanteens);

// GET /api/canteens/:id - get single canteen + menu items from MySQL
router.get('/:id', canteenController.getCanteenById);

// Protected Admin Menu Management Endpoints (Derived strictly from req.user.canteen_id)
router.get('/admin/menu', verifyToken, requireAdmin, canteenController.getAdminMenu);
router.post('/admin/menu', verifyToken, requireAdmin, canteenController.addFoodItem);
router.put('/admin/menu/:foodId', verifyToken, requireAdmin, canteenController.updateFoodItem);
router.patch('/admin/menu/:foodId/availability', verifyToken, requireAdmin, canteenController.toggleFoodAvailability);
router.delete('/admin/menu/:foodId', verifyToken, requireAdmin, canteenController.deleteFoodItem);

// Protected Admin Reports Endpoint (Scoped to req.user.canteen_id)
router.get('/admin/reports', verifyToken, requireAdmin, canteenController.getAdminReports);

// Protected Admin Endpoints with Canteen-Level Authorization
// GET /api/canteens/:id/admin - view assigned canteen management data
router.get(
  '/:id/admin',
  verifyToken,
  requireAdmin,
  requireCanteenAccess,
  canteenController.getAdminCanteenDetails
);

// PATCH /api/canteens/:id/status - update canteen open/closed status
router.patch(
  '/:id/status',
  verifyToken,
  requireAdmin,
  requireCanteenAccess,
  canteenController.updateCanteenStatus
);

// PATCH /api/canteens/:id/location-image - replace only assigned canteen's location image
router.patch(
  '/:id/location-image',
  verifyToken,
  requireAdmin,
  requireCanteenAccess,
  canteenController.updateCanteenLocationImage
);

module.exports = router;
