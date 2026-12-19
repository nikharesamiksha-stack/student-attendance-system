require('dotenv').config({ quiet: true });

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const flash = require('connect-flash');
const methodOverride = require('method-override');

const csrfProtection = require('./middleware/csrf');
const { requireAuth } = require('./middleware/auth');
const { icon } = require('./utils/icons');
const format = require('./utils/format');
const { DEPARTMENTS, SECTIONS } = require('./models/Student');

const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const studentRoutes = require('./routes/students');
const classRoutes = require('./routes/classes');
const reportRoutes = require('./routes/reports');
const settingsRoutes = require('./routes/settings');

function activeNavFor(pathname) {
  if (pathname.startsWith('/dashboard')) return 'dashboard';
  if (pathname.startsWith('/students')) return 'students';
  if (pathname.startsWith('/classes')) return 'classes';
  if (pathname.startsWith('/reports')) return 'reports';
  if (pathname.startsWith('/settings')) return 'settings';
  return '';
}

/**
 * Builds and returns the Express application.
 * Called after the database connection is ready (see server.js).
 */
function createApp() {
  const app = express();
  const isProduction = process.env.NODE_ENV === 'production';

  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters long. Check your .env file.');
  }
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is missing. Check your .env file.');
  }

  // Render, Railway and similar hosts put the app behind a proxy.
  if (process.env.TRUST_PROXY === '1') {
    app.set('trust proxy', 1);
  }

  app.disable('x-powered-by');
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  if (isProduction) app.set('view cache', true);

  // ---------- Security headers ----------
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: isProduction ? [] : null,
        },
      },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );

  // ---------- Performance & static files ----------
  app.use(compression());
  app.use(
    express.static(path.join(__dirname, 'public'), {
      maxAge: isProduction ? '7d' : 0,
    })
  );

  // ---------- Request parsing ----------
  app.use(express.urlencoded({ extended: false, limit: '256kb', parameterLimit: 5000 }));
  app.use(express.json({ limit: '64kb' }));
  // HTML forms can only send GET or POST, so edit forms include a hidden
  // `_method=PUT` field. This reads it from the parsed form body and lets
  // Express treat the request as PUT (see routes/students.js and classes.js).
  app.use(
    methodOverride((req) => (req.body && typeof req.body === 'object' ? req.body._method : undefined))
  );

  // ---------- Sessions ----------
  const sessionTtlSeconds = 8 * 60 * 60; // 8 hours

  const sessionOptions = {
    name: 'attendance.sid',
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: process.env.MONGODB_URI,
      collectionName: 'sessions',
      ttl: sessionTtlSeconds,
      autoRemove: 'native',
      crypto: { secret: process.env.SESSION_SECRET },
    }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      maxAge: sessionTtlSeconds * 1000,
    },
  };

  app.use(session(sessionOptions));
  app.use(flash());

  app.use(csrfProtection);

  // ---------- View helpers ----------
  app.locals.icon = icon;
  app.locals.formatDate = format.formatDate;
  app.locals.formatTime = format.formatTime;
  app.locals.formatTimeRange = format.formatTimeRange;
  app.locals.formatDateTime = format.formatDateTime;
  app.locals.initials = format.initials;
  app.locals.avatarTone = format.avatarTone;
  app.locals.attendanceLabel = format.attendanceLabel;
  app.locals.classStatusLabel = format.classStatusLabel;
  app.locals.pluralize = format.pluralize;
  app.locals.buildQueryString = format.buildQueryString;
  app.locals.performance = format.performance;
  app.locals.departments = DEPARTMENTS;
  app.locals.sections = SECTIONS;
  app.locals.years = [1, 2, 3, 4];
  app.locals.currentYear = new Date().getFullYear();

  app.use((req, res, next) => {
    // Convert connect-flash arrays into simple readable locals.
    res.locals.messages = {
      success: req.flash('success'),
      error: req.flash('error'),
      info: req.flash('info'),
    };
    res.locals.currentPath = req.path;
    res.locals.query = req.query || {};
    res.locals.activeNav = activeNavFor(req.path);
    res.locals.admin = res.locals.admin || req.admin || null;
    next();
  });

  // ---------- Health check (useful for hosting platforms) ----------
  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', time: new Date().toISOString() });
  });

  // ---------- Public routes ----------
  app.get('/', (req, res) => {
    res.redirect(req.session.adminId ? '/dashboard' : '/login');
  });
  app.use('/', authRoutes);

  // ---------- Protected admin routes ----------
  app.use(requireAuth);
  app.use('/dashboard', dashboardRoutes);
  app.use('/students', studentRoutes);
  app.use('/classes', classRoutes);
  app.use('/reports', reportRoutes);
  app.use('/settings', settingsRoutes);

  // ---------- 404 handler ----------
  app.use((req, res, next) => {
    next(format.httpError(404, 'The page you are looking for does not exist.'));
  });

  // ---------- Central error handler ----------
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    let status = Number(error.status) || 500;
    let message = error.message || 'Something went wrong.';

    if (error.name === 'CastError') {
      status = 404;
      message = 'The requested record could not be found.';
    } else if (error.code === 11000) {
      status = 409;
      message = 'A record with those unique details already exists.';
    } else if (error.name === 'ValidationError') {
      status = 400;
      const firstField = Object.values(error.errors)[0];
      message = firstField ? firstField.message : 'Please check the submitted details.';
    } else if (status >= 500) {
      message = 'Something went wrong on our side. Please try again in a moment.';
    }

    if (status >= 500) {
      console.error(`[${new Date().toISOString()}] ${error.stack || error}`);
    }

    const viewData = {
      title: status === 404 ? 'Page not found' : status === 403 ? 'Request blocked' : 'Something went wrong',
      status,
      message,
      isAuthenticated: Boolean(req.session && req.session.adminId),
    };

    return res.status(status).render('error', viewData, (renderError, html) => {
      if (renderError) {
        console.error(renderError);
        return res.type('text/plain').send(`${status} — ${message}`);
      }
      return res.send(html);
    });
  });

  return app;
}

module.exports = createApp;
