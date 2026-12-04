/**
 * Non-destructive Database Initialization Script (Local or Hosted MySQL)
 *
 * - Ensures all tables and indexes from database/schema.sql exist on the configured target DB.
 * - Upserts the 3 campus canteens and syncs verified menu items (preserving order history).
 * - Seeds default admin accounts only if missing (never resets existing passwords).
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { buildDbConfig, pool } = require('./config/db');
const { runMigration } = require('./update_canteens_menus');
const { seedAdmins } = require('./seed_admins');

async function initDatabase() {
  const dbConfig = buildDbConfig();
  const schemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
  const rawSql = fs.readFileSync(schemaPath, 'utf8');

  // Remove CREATE DATABASE / USE lines so managed MySQL hosts (e.g. Aiven/Railway/TiDB) work directly on the assigned DB
  const cleanedSql = rawSql
    .replace(/^\s*CREATE\s+DATABASE\b[^;]*;/gim, '')
    .replace(/^\s*USE\s+\w+\s*;/gim, '');

  const schemaConn = await mysql.createConnection({
    ...dbConfig,
    multipleStatements: true
  });

  try {
    console.log(`Initializing schema on MySQL database '${dbConfig.database}' (${dbConfig.host})...`);
    await schemaConn.query(cleanedSql);
    console.log('✅ Schema tables and indexes verified.');
  } finally {
    await schemaConn.end();
  }

  await runMigration(false);
  await seedAdmins(false);
  await pool.end();
  console.log('✅ Production/local MySQL initialization complete.');
}

initDatabase().catch((err) => {
  console.error('❌ Database initialization failed:', err.message);
  process.exit(1);
});
