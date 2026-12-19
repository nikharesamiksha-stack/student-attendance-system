const Admin = require('../models/Admin');

/** Blocks dashboard pages until an admin is signed in. */
async function requireAuth(req, res, next) {
  try {
    if (!req.session.adminId) {
      // Remember where the admin wanted to go after signing in.
      if (req.method === 'GET' && req.originalUrl.startsWith('/') && !req.originalUrl.startsWith('//')) {
        req.session.returnTo = req.originalUrl;
      }
      req.flash('error', 'Please sign in to continue.');
      return res.redirect('/login');
    }

    const admin = await Admin.findById(req.session.adminId).lean();

    // The account may have been removed since the session was created.
    if (!admin) {
      return req.session.destroy(() => res.redirect('/login'));
    }

    req.admin = admin;
    res.locals.admin = admin;
    return next();
  } catch (error) {
    return next(error);
  }
}

/** Sends an already signed-in admin straight to the dashboard. */
function redirectIfAuthenticated(req, res, next) {
  if (req.session.adminId) {
    return res.redirect('/dashboard');
  }
  return next();
}

module.exports = { requireAuth, redirectIfAuthenticated };
