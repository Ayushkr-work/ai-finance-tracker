'use strict';
const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/walletsController');

const router = express.Router();
router.use(requireAuth);

router.get('/', asyncHandler(ctrl.list));
router.post('/', [
  body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 100 }),
  body('type').optional().isIn(['cash', 'bank', 'upi', 'card']),
  body('opening_balance').optional().isFloat().toFloat(),
  body('is_default').optional().isBoolean().toBoolean(),
], validate, asyncHandler(ctrl.create));
router.put('/:id', [
  param('id').isInt({ min: 1 }),
  body('name').optional().trim().notEmpty().isLength({ max: 100 }),
  body('type').optional().isIn(['cash', 'bank', 'upi', 'card']),
  body('opening_balance').optional().isFloat().toFloat(),
  body('is_default').optional().isBoolean().toBoolean(),
], validate, asyncHandler(ctrl.update));
router.delete('/:id', [param('id').isInt({ min: 1 })], validate, asyncHandler(ctrl.remove));

module.exports = router;
