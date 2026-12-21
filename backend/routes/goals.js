'use strict';

const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/goalsController');

const router = express.Router();
router.use(requireAuth);

router.get('/', asyncHandler(ctrl.list));

router.post('/', [
  body('title').trim().notEmpty().withMessage('Title is required').isLength({ max: 150 }),
  body('target_amount').isFloat({ gt: 0 }).withMessage('target_amount must be greater than 0').toFloat(),
  body('current_amount').optional().isFloat({ min: 0 }).withMessage('current_amount cannot be negative').toFloat(),
  body('target_date').isISO8601().withMessage('target_date must be a valid date (YYYY-MM-DD)'),
  body('color').optional({ nullable: true }).trim().isLength({ max: 20 }),
], validate, asyncHandler(ctrl.create));

router.put('/:id', [
  param('id').isInt({ min: 1 }),
  body('title').optional().trim().notEmpty().isLength({ max: 150 }),
  body('target_amount').optional().isFloat({ gt: 0 }).toFloat(),
  body('current_amount').optional().isFloat({ min: 0 }).toFloat(),
  body('target_date').optional().isISO8601(),
  body('color').optional({ nullable: true }).trim().isLength({ max: 20 }),
], validate, asyncHandler(ctrl.update));

router.delete('/:id', [param('id').isInt({ min: 1 })], validate, asyncHandler(ctrl.remove));

router.post('/:id/contributions', [
  param('id').isInt({ min: 1 }),
  body('amount').isFloat({ gt: 0 }).withMessage('Amount must be greater than 0').toFloat(),
  body('note').optional({ nullable: true }).trim().isLength({ max: 255 }),
], validate, asyncHandler(ctrl.addContribution));

router.get('/:id/contributions', [param('id').isInt({ min: 1 })], validate, asyncHandler(ctrl.listContributions));

module.exports = router;
