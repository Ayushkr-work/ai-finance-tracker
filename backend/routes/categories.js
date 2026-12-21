'use strict';

const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/categoriesController');

const router = express.Router();
router.use(requireAuth);

const fields = (optional) => [
  optional
    ? body('name').optional().trim().notEmpty().isLength({ max: 100 })
    : body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 100 }),
  optional
    ? body('type').optional().isIn(['income', 'expense', 'both'])
    : body('type').isIn(['income', 'expense', 'both']).withMessage('type must be income, expense or both'),
  body('color').optional({ nullable: true }).trim().isLength({ max: 20 }),
  body('icon').optional({ nullable: true }).trim().isLength({ max: 60 }),
];

router.get('/', asyncHandler(ctrl.list));
router.post('/', fields(false), validate, asyncHandler(ctrl.create));
router.put('/:id', [param('id').isInt({ min: 1 }), ...fields(true)], validate, asyncHandler(ctrl.update));
router.delete('/:id', [param('id').isInt({ min: 1 })], validate, asyncHandler(ctrl.remove));

module.exports = router;
