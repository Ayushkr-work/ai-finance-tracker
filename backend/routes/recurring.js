'use strict';
const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/recurringController');

const router = express.Router();
router.use(requireAuth);

router.get('/', asyncHandler(ctrl.list));
router.post('/', [
  body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 150 }),
  body('amount').isFloat({ gt: 0 }).withMessage('Amount must be greater than 0').toFloat(),
  body('next_due_date').isISO8601().withMessage('next_due_date must be YYYY-MM-DD'),
  body('frequency').optional().isIn(['weekly', 'monthly']),
  body('category_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
  body('wallet_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
  body('payment_method').optional({ nullable: true }).trim().isLength({ max: 50 }),
  body('auto_add').optional().isBoolean().toBoolean(),
], validate, asyncHandler(ctrl.create));
router.put('/:id', [
  param('id').isInt({ min: 1 }),
  body('name').optional().trim().notEmpty().isLength({ max: 150 }),
  body('amount').optional().isFloat({ gt: 0 }).toFloat(),
  body('next_due_date').optional().isISO8601(),
  body('frequency').optional().isIn(['weekly', 'monthly']),
  body('category_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
  body('wallet_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
  body('payment_method').optional({ nullable: true }).trim().isLength({ max: 50 }),
  body('auto_add').optional().isBoolean().toBoolean(),
  body('is_active').optional().isBoolean().toBoolean(),
], validate, asyncHandler(ctrl.update));
router.post('/:id/run', [param('id').isInt({ min: 1 })], validate, asyncHandler(ctrl.runNow));
router.delete('/:id', [param('id').isInt({ min: 1 })], validate, asyncHandler(ctrl.remove));

module.exports = router;
