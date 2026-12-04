const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { verifyToken, requireStudent, requireAdmin } = require('../middleware/auth');

// Public or student check for canteen waiting time & queue
router.get('/canteen/:canteenId/waiting-time', orderController.getWaitingEstimation);

// Student Order Placement Endpoints (Protected by JWT)
router.post('/place', verifyToken, requireStudent, orderController.placeOrder);

// Razorpay Test Mode Endpoints
router.post('/create-razorpay-order', verifyToken, requireStudent, orderController.createRazorpayOrder);
router.post('/verify-razorpay-payment', verifyToken, requireStudent, orderController.verifyAndPlaceRazorpayOrder);
router.post('/razorpay-attempt/status', verifyToken, requireStudent, orderController.updateRazorpayAttemptStatus);
router.post('/razorpay-order/:razorpayOrderId/verify-status', verifyToken, requireStudent, orderController.checkRazorpayOrderStatus);

// Student Order History Endpoint (Protected by JWT, before :orderId)
router.get('/my-orders', verifyToken, requireStudent, orderController.getStudentOrderHistory);

// Receipt retrieval (Protected)
router.get('/:orderId', verifyToken, requireStudent, orderController.getOrderReceipt);

// Admin Order Management Endpoints (Derived strictly from req.user.canteen_id)
router.get('/admin/orders', verifyToken, requireAdmin, orderController.getAdminOrders);
router.get('/admin/stats', verifyToken, requireAdmin, orderController.getAdminDashboardStats);
router.patch('/admin/:orderId/status', verifyToken, requireAdmin, orderController.updateOrderStatus);

module.exports = router;
