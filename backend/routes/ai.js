'use strict';
const express = require('express');
const { body, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/aiController');

const router = express.Router();
router.use(requireAuth);

router.post('/chat', [
  body('message').trim().notEmpty().withMessage('message is required').isLength({ max: 2000 }),
  body('history').optional().isArray({ max: 20 }),
], validate, asyncHandler(ctrl.chat));

router.post('/parse-quick-add', [
  body('text').trim().notEmpty().withMessage('text is required').isLength({ max: 500 }),
], validate, asyncHandler(ctrl.parseQuickAddEndpoint));

// ---- Phase 3 ----
router.post('/suggest-category', [
  body('note').trim().notEmpty().withMessage('note is required').isLength({ max: 255 }),
  body('type').optional().isIn(['income', 'expense']),
], validate, asyncHandler(ctrl.suggestCategoryEndpoint));

router.post('/receipt-scan', [
  body('image_base64').isString().notEmpty().withMessage('image_base64 is required'),
  body('mime_type').isIn(['image/jpeg', 'image/png', 'image/webp'])
    .withMessage('mime_type must be image/jpeg, image/png or image/webp'),
], validate, asyncHandler(ctrl.receiptScan));

router.post('/affordability', [
  body('amount').isFloat({ gt: 0 }).withMessage('amount must be greater than 0'),
  body('item_name').optional({ nullable: true }).trim().isLength({ max: 80 }),
], validate, asyncHandler(ctrl.affordabilityEndpoint));

router.get('/money-story', [
  query('month').optional().matches(/^\d{4}-(0[1-9]|1[0-2])$/).withMessage('month must be YYYY-MM'),
], validate, asyncHandler(ctrl.moneyStory));

router.get('/anomalies', asyncHandler(ctrl.anomalies));

router.post('/anomalies/dismiss', [
  body('key').trim().notEmpty().withMessage('key is required').isLength({ max: 191 }),
], validate, asyncHandler(ctrl.dismissAnomaly));

router.get('/challenges', asyncHandler(ctrl.challenges));
router.get('/export/transactions.csv', asyncHandler(ctrl.exportCsv));
router.get('/export/monthly-report', asyncHandler(ctrl.exportMonthlyReport));
router.get('/export/monthly-report.pdf', [
  query('month').optional().matches(/^\d{4}-(0[1-9]|1[0-2])$/).withMessage('month must be YYYY-MM'),
], validate, asyncHandler(ctrl.exportMonthlyPdf));

module.exports = router;
