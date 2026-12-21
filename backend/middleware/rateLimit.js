'use strict';

/**
 * Tiny in-memory fixed-window rate limiter (no extra dependency).
 * Suitable for a single-instance deployment; use a shared store
 * (Redis) if you ever run multiple backend replicas.
 */
function rateLimit({ windowMs = 15 * 60 * 1000, max = 30, message } = {}) {
  const hits = new Map(); // ip -> { count, resetAt }
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test' || process.env.RATE_LIMIT_DISABLED === '1') return next();
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (hits.size > 10000) { // opportunistic cleanup
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({
        error: { message: message || 'Too many requests. Please try again in a few minutes.' },
      });
    }
    return next();
  };
}

module.exports = { rateLimit };
