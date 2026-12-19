const express = require('express');
const Admin = require('../models/Admin');
const asyncHandler = require('../middleware/asyncHandler');
const { EMAIL_PATTERN } = require('../utils/validation');

const router = express.Router();

// GET /settings
router.get('/', (req, res) => {
  res.render('settings/index', {
    title: 'Settings',
    activeNav: 'settings',
    admin: req.admin,
  });
});

// POST /settings/profile
router.post(
  '/profile',
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || '').trim().replace(/\s+/g, ' ');
    const email = String(req.body.email || '').trim().toLowerCase();

    if (name.length < 2 || name.length > 80) {
      req.flash('error', 'Your name must be between 2 and 80 characters.');
      return res.redirect('/settings');
    }
    if (!EMAIL_PATTERN.test(email) || email.length > 120) {
      req.flash('error', 'Enter a valid email address.');
      return res.redirect('/settings');
    }

    const duplicate = await Admin.findOne({
      email,
      _id: { $ne: req.session.adminId },
    }).lean();

    if (duplicate) {
      req.flash('error', 'That email address is already used by another admin.');
      return res.redirect('/settings');
    }

    const updated = await Admin.findByIdAndUpdate(
      req.session.adminId,
      { $set: { name, email } },
      { new: true, runValidators: true }
    ).lean();

    req.session.adminName = updated.name;
    req.flash('success', 'Your profile has been updated.');
    return res.redirect('/settings');
  })
);

// POST /settings/password
router.post(
  '/password',
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');
    const confirmPassword = String(req.body.confirmPassword || '');

    if (!currentPassword || !newPassword || !confirmPassword) {
      req.flash('error', 'Fill in all three password fields.');
      return res.redirect('/settings');
    }
    if (newPassword.length < 8 || newPassword.length > 72) {
      req.flash('error', 'The new password must be between 8 and 72 characters.');
      return res.redirect('/settings');
    }
    if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      req.flash('error', 'Use at least one letter and one number in the new password.');
      return res.redirect('/settings');
    }
    if (newPassword !== confirmPassword) {
      req.flash('error', 'The new password and confirmation do not match.');
      return res.redirect('/settings');
    }

    const admin = await Admin.findById(req.session.adminId).select('+password');
    if (!admin) {
      return req.session.destroy(() => res.redirect('/login'));
    }

    const currentMatches = await admin.comparePassword(currentPassword);
    if (!currentMatches) {
      req.flash('error', 'Your current password is incorrect.');
      return res.redirect('/settings');
    }

    const sameAsOld = await admin.comparePassword(newPassword);
    if (sameAsOld) {
      req.flash('error', 'Choose a new password that is different from your current one.');
      return res.redirect('/settings');
    }

    admin.password = newPassword;
    await admin.save();

    // Issue a new session ID after a password change.
    const adminId = String(admin._id);
    const adminName = admin.name;
    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => (error ? reject(error) : resolve()));
    });
    req.session.adminId = adminId;
    req.session.adminName = adminName;
    await new Promise((resolve, reject) => {
      req.session.save((error) => (error ? reject(error) : resolve()));
    });

    req.flash('success', 'Your password has been changed successfully.');
    return res.redirect('/settings');
  })
);

module.exports = router;
