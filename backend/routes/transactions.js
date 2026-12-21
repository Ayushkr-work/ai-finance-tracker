'use strict';

const express = require('express');
const { body, query, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/transactionsController');
const importCtrl = require('../controllers/importController');

const router = express.Router();
router.use(requireAuth);

const amount = (optional) => {
  const chain = body('amount');
  if (optional) chain.optional();
  return chain.isFloat({ gt: 0 }).withMessage('Amount must be greater than 0').toFloat();
};
const date = (field, optional) => {
  const chain = body(field);
  if (optional) chain.optional();
  return chain.isISO8601().withMessage(`${field} must be a valid date (YYYY-MM-DD)`);
};

router.get('/', [
  query('type').optional().isIn(['income', 'expense']).withMessage('type must be income or expense'),
  query('category_id').optional().isInt({ min: 1 }).withMessage('category_id must be a positive integer'),
  query('month').optional().matches(/^\d{4}-(0[1-9]|1[0-2])$/).withMessage('month must be YYYY-MM'),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('search').optional().trim().isLength({ max: 100 }),
  query('payment_method').optional().trim().isLength({ max: 50 }),
  query('wallet_id').optional().isInt({ min: 1 }),
], validate, asyncHandler(ctrl.list));

// Phase 4 CSV import (declared before /:id so 'import' is not an id).
router.get('/import/template', importCtrl.importTemplate);
router.post('/import', [
  body('csv_text').optional().isString().isLength({ max: 2200000 }),
  body('csv_base64').optional().isString().isLength({ max: 3000000 }),
], validate, asyncHandler(importCtrl.importPreview));
router.post('/import/confirm', [
  body('rows').isArray({ min: 1, max: 5000 }).withMessage('rows must be an array of 1-5000 items'),
  body('skip_duplicates').optional().isBoolean(),
], validate, asyncHandler(importCtrl.importConfirm));

router.post('/', [
  body('type').isIn(['income', 'expense']).withMessage('type must be income or expense'),
  amount(false),
  date('transaction_date', false),
  body('category_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
  body('note').optional({ nullable: true }).trim().isLength({ max: 255 }),
  body('payment_method').optional({ nullable: true }).trim().isLength({ max: 50 }),
  body('wallet_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
], validate, asyncHandler(ctrl.create));

router.put('/:id', [
  param('id').isInt({ min: 1 }),
  body('type').optional().isIn(['income', 'expense']),
  amount(true),
  date('transaction_date', true),
  body('category_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
  body('note').optional({ nullable: true }).trim().isLength({ max: 255 }),
  body('payment_method').optional({ nullable: true }).trim().isLength({ max: 50 }),
  body('wallet_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
], validate, asyncHandler(ctrl.update));

router.delete('/:id', [param('id').isInt({ min: 1 })], validate, asyncHandler(ctrl.remove));

module.exports = router;
