const path = require('path');
const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

// Explicitly load .env from backend directory when present
dotenv.config({ path: path.join(__dirname, '..', '.env') });

function resolveSslOptions(connectionUrl = '') {
  const sslFlag = (process.env.DB_SSL || '').trim().toLowerCase();
  const urlRequiresSsl = /ssl(-?mode)?=(require|required|verify_ca|verify_identity|true)/i.test(connectionUrl);
  if (sslFlag !== 'true' && sslFlag !== '1' && !urlRequiresSsl) {
    return undefined;
  }

  const sslConfig = {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: (process.env.DB_SSL_REJECT_UNAUTHORIZED || 'true').trim().toLowerCase() !== 'false'
  };

  if (process.env.DB_CA_CERT) {
    sslConfig.ca = process.env.DB_CA_CERT.replace(/\\n/g, '\n');
  }

  return sslConfig;
}

function buildDbConfig() {
  const connectionUrl = (process.env.DATABASE_URL || process.env.MYSQL_URL || '').trim();
  if (connectionUrl) {
    const parsed = new URL(connectionUrl);
    const ssl = resolveSslOptions(connectionUrl);
    return {
      host: parsed.hostname,
      port: Number(parsed.port) || 3306,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\/+/, '') || process.env.DB_NAME || 'collegecanteen',
      ...(ssl ? { ssl } : {}),
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000
    };
  }

  const ssl = resolveSslOptions();
  return {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'collegecanteen',
    port: Number(process.env.DB_PORT) || 3306,
    ...(ssl ? { ssl } : {}),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000
  };
}

const dbConfig = buildDbConfig();
const pool = mysql.createPool(dbConfig);

// Test connection helper
async function testConnection() {
  try {
    const connection = await pool.getConnection();
    console.log('✅ Connected to MySQL Database:', dbConfig.database);
    connection.release();
    return true;
  } catch (err) {
    console.error('❌ Failed to connect to MySQL database:', err.message);
    return false;
  }
}

module.exports = {
  pool,
  testConnection,
  buildDbConfig
};
