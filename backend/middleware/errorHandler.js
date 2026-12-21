'use strict';

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err && err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: { message: 'A record with these details already exists' } });
  }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  const body = { error: { message: status >= 500 ? 'Internal server error' : err.message } };
  if (err.details) body.error.details = err.details;
  return res.status(status).json(body);
}

function notFound(req, res) {
  res.status(404).json({ error: { message: `Route not found: ${req.method} ${req.originalUrl}` } });
}

/** Wrap async controllers so rejections reach errorHandler. */
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = { errorHandler, notFound, asyncHandler };
