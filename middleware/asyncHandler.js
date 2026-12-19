/**
 * Express 4 does not automatically forward rejected promises to the error
 * handler. Wrapping async route functions with this helper does that for us.
 */
function asyncHandler(handler) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
