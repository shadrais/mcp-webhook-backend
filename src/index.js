'use strict';

require('dotenv').config();

const express = require('express');
const morgan = require('morgan');

const connectDB = require('./db');
const webhookRoutes = require('./routes/webhook');

const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const app = express();

app.set('trust proxy', true);

app.use(morgan('combined'));

// Preserve the raw request body so we can log it exactly as received,
// even if the client sends malformed JSON or an unexpected content-type.
const rawBodySaver = (req, _res, buf) => {
  if (buf && buf.length) {
    req.rawBody = buf.toString('utf8');
  }
};

app.use(express.json({ limit: '25mb', verify: rawBodySaver }));
app.use(express.urlencoded({ extended: true, limit: '25mb', verify: rawBodySaver }));
app.use(express.text({ limit: '25mb', type: 'text/*', verify: rawBodySaver }));
app.use(express.raw({ limit: '25mb', type: 'application/octet-stream', verify: rawBodySaver }));

app.get('/', (_req, res) => {
  res.json({
    service: 'mcp-webhook-backend',
    status: 'ok',
    message: '11Labs MCP webhook logger is running.',
    endpoints: {
      health: 'GET /health',
      webhook: 'ANY /webhook',
      namedWebhook: 'ANY /webhook/:name',
      recent: 'GET /logs/recent?limit=50',
    },
  });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() });
});

app.use('/', webhookRoutes);

app.use((err, _req, res, _next) => {
  // eslint-disable-next-line no-console
  console.error('[unhandled-error]', err);
  res.status(500).json({ error: 'internal_server_error', message: err.message });
});

async function start() {
  try {
    await connectDB();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[mongo] initial connection failed, continuing so webhook file logs still work:', err.message);
  }

  app.listen(PORT, HOST, () => {
    // eslint-disable-next-line no-console
    console.log(`[server] mcp-webhook-backend listening on http://${HOST}:${PORT}`);
  });
}

start();
