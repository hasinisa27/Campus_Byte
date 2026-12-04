const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { getJwtSecret } = require('../config/jwt');

// Helper to generate JWT
const generateToken = (payload) => {
  return jwt.sign(
    payload,
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
};

// 1. STUDENT REGISTRATION
exports.registerStudent = async (req, res) => {
  try {
    const { name, usn, email, phone, password } = req.body;

    // Validate required fields
    if (!name || !usn || !email || !phone || !password) {
      return res.status(400).json({
        success: false,
        message: 'All fields (name, USN, email, phone, password) are required.'
      });
    }

    const trimmedUSN = usn.trim().toUpperCase();
    const trimmedEmail = email.trim().toLowerCase();

    // Check if USN or Email already exists
    const [existing] = await pool.query(
      'SELECT student_id, usn, email FROM students WHERE usn = ? OR email = ?',
      [trimmedUSN, trimmedEmail]
    );

    if (existing.length > 0) {
      if (existing[0].usn === trimmedUSN) {
        return res.status(409).json({
          success: false,
          message: 'A student with this USN is already registered.'
        });
      }
      return res.status(409).json({
        success: false,
        message: 'A student with this email is already registered.'
      });
    }

    // Hash password with bcrypt
    const saltRounds = 10;
    const password_hash = await bcrypt.hash(password, saltRounds);

    // Insert student
    const [result] = await pool.query(
      'INSERT INTO students (name, usn, email, phone, password_hash) VALUES (?, ?, ?, ?, ?)',
      [name.trim(), trimmedUSN, trimmedEmail, phone.trim(), password_hash]
    );

    const student_id = result.insertId;

    // Generate JWT token
    const token = generateToken({
      id: student_id,
      name: name.trim(),
      usn: trimmedUSN,
      email: trimmedEmail,
      role: 'student'
    });

    res.status(201).json({
      success: true,
      message: 'Student registered successfully!',
      token,
      user: {
        student_id,
        name: name.trim(),
        usn: trimmedUSN,
        email: trimmedEmail,
        phone: phone.trim(),
        role: 'student'
      }
    });
  } catch (err) {
    console.error('Registration Error:', err);
    res.status(500).json({
      success: false,
      message: 'Server error during registration. Please try again later.'
    });
  }
};

// 2. STUDENT LOGIN
exports.loginStudent = async (req, res) => {
  try {
    const { identifier, password } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'USN / Email and password are required.'
      });
    }

    const trimmed = identifier.trim();

    // Search by USN or email
    const [students] = await pool.query(
      'SELECT student_id, name, usn, email, phone, password_hash, created_at FROM students WHERE usn = ? OR email = ?',
      [trimmed.toUpperCase(), trimmed.toLowerCase()]
    );

    if (students.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid USN/Email or password.'
      });
    }

    const student = students[0];

    // Verify password with bcrypt
    const isMatch = await bcrypt.compare(password, student.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid USN/Email or password.'
      });
    }

    // Generate JWT
    const token = generateToken({
      id: student.student_id,
      name: student.name,
      usn: student.usn,
      email: student.email,
      role: 'student'
    });

    res.status(200).json({
      success: true,
      message: 'Login successful!',
      token,
      user: {
        student_id: student.student_id,
        name: student.name,
        usn: student.usn,
        email: student.email,
        phone: student.phone,
        created_at: student.created_at,
        role: 'student'
      }
    });
  } catch (err) {
    console.error('Student Login Error:', err);
    res.status(500).json({
      success: false,
      message: 'Server error during login. Please try again later.'
    });
  }
};

// 3. STUDENT PROFILE
exports.getStudentProfile = async (req, res) => {
  try {
    const [students] = await pool.query(
      'SELECT student_id, name, usn, email, phone, created_at FROM students WHERE student_id = ?',
      [req.user.id]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student record not found.'
      });
    }

    res.status(200).json({
      success: true,
      user: {
        ...students[0],
        role: 'student'
      }
    });
  } catch (err) {
    console.error('Profile Error:', err);
    res.status(500).json({
      success: false,
      message: 'Server error fetching student profile.'
    });
  }
};

// 4. SEPARATE ADMIN LOGIN
exports.loginAdmin = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Admin email and password are required.'
      });
    }

    const trimmedEmail = email.trim().toLowerCase();

    // Query admin and their assigned canteen info
    const [admins] = await pool.query(
      `SELECT a.admin_id, a.name, a.email, a.password_hash, a.canteen_id, a.role,
              c.canteen_name, c.location, c.opening_time, c.closing_time, c.status AS canteen_status
       FROM admins a
       JOIN canteens c ON a.canteen_id = c.canteen_id
       WHERE a.email = ?`,
      [trimmedEmail]
    );

    if (admins.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid admin credentials or account not found.'
      });
    }

    const admin = admins[0];

    // Verify password with bcrypt
    const isMatch = await bcrypt.compare(password, admin.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid admin credentials.'
      });
    }

    // Generate JWT token with canteen_id embedded
    const token = generateToken({
      id: admin.admin_id,
      name: admin.name,
      email: admin.email,
      canteen_id: admin.canteen_id,
      role: 'admin'
    });

    res.status(200).json({
      success: true,
      message: `Welcome, ${admin.name}! Authenticated for Canteen #${admin.canteen_id}.`,
      token,
      user: {
        admin_id: admin.admin_id,
        name: admin.name,
        email: admin.email,
        canteen_id: admin.canteen_id,
        canteen_name: admin.canteen_name,
        canteen_location: admin.location,
        canteen_status: admin.canteen_status,
        role: 'admin'
      }
    });
  } catch (err) {
    console.error('Admin Login Error:', err);
    res.status(500).json({
      success: false,
      message: 'Server error during admin login.'
    });
  }
};

// 5. ADMIN PROFILE
exports.getAdminProfile = async (req, res) => {
  try {
    const [admins] = await pool.query(
      `SELECT a.admin_id, a.name, a.email, a.canteen_id, a.role,
              c.canteen_name, c.location AS canteen_location, c.opening_time, c.closing_time, c.status AS canteen_status, c.location_image
       FROM admins a
       JOIN canteens c ON a.canteen_id = c.canteen_id
       WHERE a.admin_id = ?`,
      [req.user.id]
    );

    if (admins.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Admin account not found.'
      });
    }

    res.status(200).json({
      success: true,
      user: admins[0]
    });
  } catch (err) {
    console.error('Admin Profile Error:', err);
    res.status(500).json({
      success: false,
      message: 'Server error fetching admin profile.'
    });
  }
};
