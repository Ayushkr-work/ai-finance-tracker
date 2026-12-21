'use strict';
const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/splitsController');

const router = express.Router();
router.use(requireAuth);

router.get('/', asyncHandler(ctrl.list));
router.post('/', [
  body('title').trim().notEmpty().withMessage('Title is required').isLength({ max: 150 }),
  body('total_amount').isFloat({ gt: 0 }).withMessage('Total must be greater than 0').toFloat(),
  body('split_date').isISO8601().withMessage('split_date must be YYYY-MM-DD'),
  body('note').optional({ nullable: true }).trim().isLength({ max: 255 }),
  body('participants').isArray({ min: 1 }).withMessage('Add at least one person'),
  body('participants.*.name').trim().notEmpty().isLength({ max: 100 }),
  body('participants.*.share_amount').optional().isFloat({ gt: 0 }).toFloat(),
], validate, asyncHandler(ctrl.create));
router.put('/:id/participants/:participantId', [
  param('id').isInt({ min: 1 }),
  param('participantId').isInt({ min: 1 }),
  body('settled').optional().isBoolean().toBoolean(),
], validate, asyncHandler(ctrl.settle));
router.delete('/:id', [param('id').isInt({ min: 1 })], validate, asyncHandler(ctrl.remove));

module.exports = router;
