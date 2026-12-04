const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../config/jwt');

// Verify JWT token from Authorization header
const verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];

  if (!authHeader) {
    return res.status(401).json({
      success: false,
      message: 'Access denied: No token provided'
    });
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return res.status(401).json({
      success: false,
      message: 'Access denied: Invalid token format. Expected "Bearer <token>"'
    });
  }

  const token = parts[1];

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = decoded; // { id, role, email, canteen_id (if admin), usn (if student) }
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token has expired. Please log in again.'
      });
    }
    return res.status(403).json({
      success: false,
      message: 'Invalid or malformed token'
    });
  }
};

// Check if user is a student
const requireStudent = (req, res, next) => {
  if (!req.user || req.user.role !== 'student') {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Student access required'
    });
  }
  next();
};

// Check if user is an admin
const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Admin access required'
    });
  }
  next();
};

// Ensure admin only accesses their assigned canteen
const requireCanteenAccess = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Admin authorization required'
    });
  }

  // Target canteen ID can come from URL params (:canteenId or :id) or request body
  const targetCanteenId = Number(req.params.canteenId || req.params.id || (req.body && req.body.canteen_id));

  if (!targetCanteenId) {
    return res.status(400).json({
      success: false,
      message: 'Canteen ID is required for verification'
    });
  }

  if (Number(req.user.canteen_id) !== targetCanteenId) {
    return res.status(403).json({
      success: false,
      message: `Access denied: You are only authorized to manage Canteen #${req.user.canteen_id}. You cannot view or modify Canteen #${targetCanteenId}.`
    });
  }

  next();
};

module.exports = {
  verifyToken,
  requireStudent,
  requireAdmin,
  requireCanteenAccess
};
