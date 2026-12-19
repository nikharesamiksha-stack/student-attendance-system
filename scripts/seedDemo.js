/**
 * Seeds demo students, classes and attendance into the database in .env.
 *
 * Usage:
 *   npm run seed:demo            (only when the database has no students)
 *   npm run seed:demo -- --reset (clears students/classes/attendance first)
 */
require('dotenv').config();

const { connectDB, disconnectDB } = require('../config/db');
const seedAdmin = require('../utils/seedAdmin');
const seedDemo = require('../utils/seedDemo');

async function main() {
  const force = process.argv.includes('--reset');

  try {
    await connectDB();
    await seedAdmin();
    await seedDemo({ force });
  } catch (error) {
    console.error('Demo seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}

main();
