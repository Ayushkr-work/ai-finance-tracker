'use strict';

const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { pool } = require('./config/db');

const app = express();
const isProd = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
// Behind a reverse proxy / PaaS load balancer, set TRUST_PROXY=1 so
// req.ip (rate limiting) and protocol detection are correct.
if (process.env.TRUST_PROXY === '1' || isProd) app.set('trust proxy', 1);

// Lightweight security headers (helmet-style, no extra dependency).
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  if (isProd) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

const origins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    // Allow non-browser clients (no Origin), same-origin deployments and
    // configured origins. CORS_ORIGIN=* reflects any origin (dev only).
    if (!origin || origins.includes('*') || origins.includes(origin)) return callback(null, true);
    return callback(new Error('Not allowed by CORS'));
  },
}));
// 8mb: receipt scans arrive as base64 (max 5 MB image); CSV import ~2 MB.
app.use(express.json({ limit: '8mb' }));

app.get('/api/health', async (req, res) => {
  let db = 'ok';
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise((resolve, reject) => { setTimeout(() => reject(new Error('db timeout')), 3000); }),
    ]);
  } catch (err) {
    db = 'error';
  }
  res.status(db === 'ok' ? 200 : 503).json({
    status: db === 'ok' ? 'ok' : 'degraded',
    service: 'ai-finance-tracker-backend',
    database: db,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/transactions', require('./routes/transactions'));
app.use('/api/categories', require('./routes/categories'));
app.use('/api/goals', require('./routes/goals'));
app.use('/api/budgets', require('./routes/budgets'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/wallets', require('./routes/wallets'));
app.use('/api/recurring', require('./routes/recurring'));
app.use('/api/splits', require('./routes/splits'));
app.use('/api/ai', require('./routes/ai'));

// Single-container deployment: serve the built frontend when present
// (frontend/dist copied next to the backend, or ../frontend/dist in the
// monorepo). Set SERVE_FRONTEND=0 to disable.
const distCandidates = [
  process.env.FRONTEND_DIST,
  path.join(__dirname, 'public'),
  path.join(__dirname, '..', 'frontend', 'dist'),
].filter(Boolean);
const distDir = process.env.SERVE_FRONTEND === '0'
  ? null
  : distCandidates.find((d) => fs.existsSync(path.join(d, 'index.html')));
if (distDir) {
  app.use(express.static(distDir, {
    maxAge: isProd ? '7d' : 0,
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
