const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { verifyToken, requireStudent, requireAdmin } = require('../middleware/auth');

// --- Student Authentication Routes ---
// POST /api/auth/student/register
router.post('/student/register', authController.registerStudent);

// POST /api/auth/student/login
router.post('/student/login', authController.loginStudent);

// GET /api/auth/student/profile (Protected for Students)
router.get('/student/profile', verifyToken, requireStudent, authController.getStudentProfile);

// --- Separate Admin Authentication Routes ---
// POST /api/auth/admin/login (Dedicated admin login)
router.post('/admin/login', authController.loginAdmin);

// GET /api/auth/admin/profile (Protected for Admins)
router.get('/admin/profile', verifyToken, requireAdmin, authController.getAdminProfile);

module.exports = router;
