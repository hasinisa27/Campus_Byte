/**
 * Non-destructive Admin Seed Script
 * 
 * Sets up the 3 default development canteen admin accounts if they do not exist.
 * Preserves existing admin passwords and records if they already exist.
 * 
 * Security:
 * - Admin passwords are stored strictly as bcrypt hashes.
 * - No plaintext passwords are stored or returned.
 * - Initial development credentials are documented in setup_notes.md.
 */

const { pool } = require('./config/db');

// Precomputed bcrypt hashes (cost factor 10) for initial development accounts.
// Plaintext passwords are not stored in source code. See setup_notes.md for initial credentials.
const DEFAULT_ADMINS = [
  {
    canteen_id: 1,
    name: 'Admin - Coffee Kuteera',
    email: 'admin1@canteen.edu',
    password_hash: '$2b$10$c.Pa0aOFyd4oycV2TiY6j.hwlN44FB7JLNvW9/VQ6Jx9u9e3J5D6q',
    role: 'admin'
  },
  {
    canteen_id: 2,
    name: 'Admin - Sip and Snack Cafe',
    email: 'admin2@canteen.edu',
    password_hash: '$2b$10$c.Pa0aOFyd4oycV2TiY6j.hwlN44FB7JLNvW9/VQ6Jx9u9e3J5D6q',
    role: 'admin'
  },
  {
    canteen_id: 3,
    name: 'Admin - Vidyarthi Khana',
    email: 'admin3@canteen.edu',
    password_hash: '$2b$10$c.Pa0aOFyd4oycV2TiY6j.hwlN44FB7JLNvW9/VQ6Jx9u9e3J5D6q',
    role: 'admin'
  }
];

async function seedAdmins(closePool = true) {
  console.log('--- Initializing Canteen Admin Accounts ---');
  let connection;
  try {
    connection = await pool.getConnection();

    for (const admin of DEFAULT_ADMINS) {
      const [existing] = await connection.query(
        'SELECT admin_id, name, email, canteen_id FROM admins WHERE email = ?',
        [admin.email]
      );

      if (existing.length > 0) {
        console.log(`[PRESERVED] Admin for Canteen #${admin.canteen_id} (${admin.email}) already exists. Existing password and credentials preserved.`);
      } else {
        await connection.query(
          'INSERT INTO admins (name, email, password_hash, canteen_id, role) VALUES (?, ?, ?, ?, ?)',
          [admin.name, admin.email, admin.password_hash, admin.canteen_id, admin.role]
        );
        console.log(`[CREATED] Seeded default admin for Canteen #${admin.canteen_id} (${admin.email}).`);
      }
    }

    console.log('--- Canteen Admin Initialization Complete ---');
  } catch (err) {
    console.error('Error during admin seeding:', err.message);
    if (closePool) process.exit(1);
    throw err;
  } finally {
    if (connection) connection.release();
    if (closePool) await pool.end();
  }
}

if (require.main === module) {
  seedAdmins(true);
}

module.exports = { seedAdmins };
