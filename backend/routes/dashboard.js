'use strict';

const express = require('express');
const { query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const ctrl = require('../controllers/dashboardController');

const router = express.Router();
router.use(requireAuth);

router.get('/summary', [
  query('month').optional().matches(/^\d{4}-(0[1-9]|1[0-2])$/).withMessage('month must be YYYY-MM'),
], validate, asyncHandler(ctrl.summary));

module.exports = router;
