'use strict';

const express = require('express');
const { body } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/authController');
const { rateLimit } = require('../middleware/rateLimit');

const router = express.Router();

// Brute-force protection on credential endpoints (per IP).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX || 30),
  message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
});
router.use(['/register', '/login', '/demo'], authLimiter);

router.post('/register', [
  body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 120 }),
  body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
], validate, asyncHandler(ctrl.register));

router.post('/login', [
  body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
], validate, asyncHandler(ctrl.login));

router.post('/demo', asyncHandler(ctrl.demo));
router.get('/me', requireAuth, asyncHandler(ctrl.me));

module.exports = router;
