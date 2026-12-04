const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

// Explicitly load .env from backend directory
dotenv.config({ path: path.join(__dirname, '.env') });

const { pool, testConnection } = require('./config/db');
const { corsOptions } = require('./config/cors');
const { initSocket } = require('./sockets/socketManager');
const authRoutes = require('./routes/authRoutes');
const canteenRoutes = require('./routes/canteenRoutes');
const orderRoutes = require('./routes/orderRoutes');
const aiRoutes = require('./routes/aiRoutes');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 5000;

app.set('trust proxy', 1);

// Initialize Socket.IO
initSocket(server);

// Enable CORS for configured frontend origins
app.use(cors({
  origin: [
    "https://campus-byte-liart.vercel.app"
  ],
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

// Parse JSON and URL-encoded bodies
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    const [result] = await pool.query('SELECT 1 + 1 AS solution');
    res.status(200).json({
      status: 'OK',
      system: 'College Canteen – Smart Food Ordering System (Phase 1, 2 & 3)',
      database: 'Connected',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({
      status: 'ERROR',
      database: 'Disconnected',
      error: err.message
    });
  }
});

// Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/canteens', canteenRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/ai', aiRoutes);

// Root route
app.get('/', (req, res) => {
  res.json({
    message: 'College Canteen Smart Food Ordering API - Phase 3 Active',
    endpoints: {
      health: '/api/health',
      canteens: '/api/canteens',
      orders: '/api/orders',
      studentAuth: '/api/auth/student/login, /api/auth/student/register, /api/auth/student/profile',
      adminAuth: '/api/auth/admin/login, /api/auth/admin/profile'
    }
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Endpoint ${req.originalUrl} not found`
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

// Start Server only if executed directly
if (require.main === module) {
  server.listen(PORT, async () => {
    console.log(`🚀 Canteen Backend Server & Socket.IO listening on port ${PORT}`);
    await testConnection();
  });
}

// Keep the Express app as the default export for the existing Phase 1/2 tests
// and consumers that call app.listen(). Expose the Socket.IO HTTP server too.
app.app = app;
app.server = server;
module.exports = app;
