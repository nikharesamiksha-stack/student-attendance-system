const crypto = require('crypto');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Simple synchroniser-token CSRF protection.
 *
 * 1. Every visitor gets a random token stored in their session.
 * 2. Every non-GET form includes the token in a hidden `_csrf` field.
 * 3. On submit, both tokens must match.
 *
 * An attacker on another website cannot read the token, so they cannot forge
 * a request that changes data.
 */
function csrfProtection(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  res.locals.csrfToken = req.session.csrfToken;

  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const submittedToken = req.body && typeof req.body._csrf === 'string' ? req.body._csrf : '';
  const sessionToken = req.session.csrfToken;

  const submittedBuffer = Buffer.from(submittedToken);
  const sessionBuffer = Buffer.from(sessionToken);

  const tokensMatch =
    submittedBuffer.length === sessionBuffer.length &&
    crypto.timingSafeEqual(submittedBuffer, sessionBuffer);

  if (!tokensMatch) {
    const error = new Error('Your session form token is invalid or expired. Please go back and try again.');
    error.status = 403;
    return next(error);
  }

  return next();
}

module.exports = csrfProtection;
