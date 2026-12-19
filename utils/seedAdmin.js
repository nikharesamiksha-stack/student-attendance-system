const Admin = require('../models/Admin');
const { EMAIL_PATTERN } = require('./validation');

/**
 * Creates the first admin account from .env when the database has no admins.
 * Existing admins are never overwritten.
 */
async function seedAdmin() {
  const adminCount = await Admin.countDocuments();
  if (adminCount > 0) return null;

  const name = (process.env.ADMIN_NAME || 'Administrator').trim();
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!email || !password) {
    throw new Error(
      'No admin exists yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env, then start the app again.'
    );
  }
  if (!EMAIL_PATTERN.test(email)) {
    throw new Error('ADMIN_EMAIL in .env is not a valid email address.');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD in .env must be at least 8 characters long.');
  }

  const admin = await Admin.create({ name, email, password });
  console.log(`First admin account created: ${admin.email}`);
  return admin;
}

module.exports = seedAdmin;
