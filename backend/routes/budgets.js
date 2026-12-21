'use strict';

const express = require('express');
const { body, query, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/budgetsController');

const router = express.Router();
router.use(requireAuth);

router.get('/', asyncHandler(ctrl.list));

// Must be registered before /:id routes.
router.get('/status', [
  query('month').optional().matches(/^\d{4}-(0[1-9]|1[0-2])$/).withMessage('month must be YYYY-MM'),
], validate, asyncHandler(ctrl.status));

router.post('/', [
  body('category_id').isInt({ min: 1 }).withMessage('category_id is required').toInt(),
  body('monthly_limit').isFloat({ gt: 0 }).withMessage('monthly_limit must be greater than 0').toFloat(),
], validate, asyncHandler(ctrl.create));

router.put('/:id', [
  param('id').isInt({ min: 1 }),
  body('monthly_limit').optional().isFloat({ gt: 0 }).toFloat(),
], validate, asyncHandler(ctrl.update));

router.delete('/:id', [param('id').isInt({ min: 1 })], validate, asyncHandler(ctrl.remove));

module.exports = router;
