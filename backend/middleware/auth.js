'use strict';

const jwt = require('jsonwebtoken');

function jwtSecret() {
  if (!process.env.JWT_SECRET) {
    console.warn('[warn] JWT_SECRET is not set — using an insecure dev fallback. Set JWT_SECRET in .env.');
    return 'dev-only-insecure-secret-change-me';
  }
  return process.env.JWT_SECRET;
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, is_demo: Boolean(user.is_demo) },
    jwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' },
  );
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: { message: 'Authentication required' } });
  }
  try {
    const payload = jwt.verify(token, jwtSecret());
    req.user = { id: payload.sub, email: payload.email, is_demo: Boolean(payload.is_demo) };
    return next();
  } catch (err) {
    return res.status(401).json({ error: { message: 'Invalid or expired token' } });
  }
}

module.exports = { requireAuth, signToken, jwtSecret };
