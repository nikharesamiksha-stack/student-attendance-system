const express = require('express');
const { rateLimit } = require('express-rate-limit');
const Admin = require('../models/Admin');
const asyncHandler = require('../middleware/asyncHandler');
const { redirectIfAuthenticated } = require('../middleware/auth');

const router = express.Router();

// Slow down password guessing: 10 attempts per 15 minutes per IP address.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler(req, res) {
    req.flash('error', 'Too many sign-in attempts. Please wait 15 minutes and try again.');
    return res.redirect('/login');
  },
});

function getDemoCredentials() {
  if (process.env.SHOW_DEMO_CREDENTIALS !== 'true') return null;
  return {
    email: process.env.ADMIN_EMAIL || '',
    password: process.env.ADMIN_PASSWORD || '',
  };
}

// GET /login
router.get('/login', redirectIfAuthenticated, (req, res) => {
  res.render('auth/login', {
    title: 'Sign in',
    email: '',
    demoCredentials: getDemoCredentials(),
    loggedOut: req.query.loggedOut === '1',
  });
});

// POST /login
router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      req.flash('error', 'Enter your email address and password.');
      return res.redirect('/login');
    }

    // The password field has select:false in the model, so ask for it here.
    const admin = await Admin.findOne({ email }).select('+password');

    const passwordMatches = admin ? await admin.comparePassword(password) : false;

    if (!admin || !passwordMatches) {
      req.flash('error', 'Invalid email or password. Please try again.');
      return res.redirect('/login');
    }

    // A safe destination: only paths inside this website are allowed.
    const requestedPath = req.session.returnTo;
    const destination =
      requestedPath && requestedPath.startsWith('/') && !requestedPath.startsWith('//')
        ? requestedPath
        : '/dashboard';

    // Start a fresh session after login to prevent session fixation attacks.
    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => (error ? reject(error) : resolve()));
    });

    req.session.adminId = String(admin._id);
    req.session.adminName = admin.name;

    await new Promise((resolve, reject) => {
      req.session.save((error) => (error ? reject(error) : resolve()));
    });

    await Admin.updateOne({ _id: admin._id }, { $set: { lastLoginAt: new Date() } });

    req.flash('success', `Welcome back, ${admin.name.split(' ')[0]}!`);
    return res.redirect(destination);
  })
);

// POST /logout
router.post('/logout', (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('attendance.sid');
    return res.redirect('/login?loggedOut=1');
  });
});

module.exports = router;
