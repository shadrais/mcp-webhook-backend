'use strict';

const crypto = require('crypto');
const express = require('express');

const WebhookLog = require('../models/WebhookLog');
const { isConnected } = require('../db');
const { logToFiles } = require('../fileLogger');

const router = express.Router();

function buildEntry(req, extra = {}) {
  const receivedAt = new Date();
  const id = crypto.randomUUID();
  const headers = { ...req.headers };

  return {
    id,
    receivedAt,
    source: extra.source || req.params.name || 'default',
    method: req.method,
    url: req.url,
    originalUrl: req.originalUrl,
    path: req.path,
    baseUrl: req.baseUrl,
    protocol: req.protocol,
    httpVersion: req.httpVersion,
    ip: req.ip,
    ips: req.ips || [],
    hostname: req.hostname,
    query: req.query || {},
    params: req.params || {},
    headers,
    contentType: req.headers['content-type'] || null,
    contentLength: req.headers['content-length'] ? Number(req.headers['content-length']) : null,
    userAgent: req.headers['user-agent'] || null,
    body: req.body,
    rawBody: req.rawBody || null,
    cookies: req.cookies || {},
  };
}

async function persistEntry(entry, response) {
  const payload = { ...entry, response };

  // eslint-disable-next-line no-console
  console.log(
    `[webhook] ${payload.receivedAt.toISOString()} ${payload.method} ${payload.originalUrl} source=${payload.source} id=${payload.id}`
  );

  try {
    await logToFiles(payload);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[webhook] file log error:', err.message);
  }

  if (isConnected()) {
    try {
      await WebhookLog.create({
        requestId: payload.id,
        receivedAt: payload.receivedAt,
        source: payload.source,
        method: payload.method,
        url: payload.url,
        originalUrl: payload.originalUrl,
        path: payload.path,
        baseUrl: payload.baseUrl,
        protocol: payload.protocol,
        httpVersion: payload.httpVersion,
        ip: payload.ip,
        ips: payload.ips,
        hostname: payload.hostname,
        query: payload.query,
        params: payload.params,
        headers: payload.headers,
        contentType: payload.contentType,
        contentLength: payload.contentLength,
        userAgent: payload.userAgent,
        body: payload.body,
        rawBody: payload.rawBody,
        cookies: payload.cookies,
        response,
      });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[webhook] mongo write error:', err.message);
    }
  } else {
    // eslint-disable-next-line no-console
    console.warn('[webhook] mongo not connected; skipped DB persistence for id=' + payload.id);
  }
}

function handleWebhook(req, res) {
  const start = process.hrtime.bigint();
  const entry = buildEntry(req);

  const responseBody = {
    ok: true,
    received: true,
    id: entry.id,
    receivedAt: entry.receivedAt.toISOString(),
    source: entry.source,
  };

  res.status(200).json(responseBody);

  const durationMs = Number(process.hrtime.bigint() - start) / 1e6;

  // Persist after responding so the sender never waits on disk / DB.
  persistEntry(entry, {
    status: 200,
    body: responseBody,
    durationMs: Math.round(durationMs * 1000) / 1000,
  }).catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[webhook] persist error:', err);
  });
}

// Accept every HTTP verb so we capture anything the provider throws at us.
router.all('/webhook', handleWebhook);
router.all('/webhook/:name', handleWebhook);

// Convenience: also expose a completely open catch-all under /w/* so any path
// shape the provider uses gets logged. Remove later once payload shape is known.
router.all('/w/*', handleWebhook);

router.get('/logs/recent', async (req, res) => {
  if (!isConnected()) {
    return res.status(503).json({ error: 'mongo_unavailable' });
  }
  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 500);
  const source = req.query.source;
  const filter = {};
  if (source) filter.source = source;

  try {
    const logs = await WebhookLog.find(filter).sort({ receivedAt: -1 }).limit(limit).lean();
    res.json({ count: logs.length, logs });
  } catch (err) {
    res.status(500).json({ error: 'query_failed', message: err.message });
  }
});

router.get('/logs/:id', async (req, res) => {
  if (!isConnected()) {
    return res.status(503).json({ error: 'mongo_unavailable' });
  }
  try {
    const { id } = req.params;
    // Accept either our UUID (requestId) or Mongo's ObjectId _id.
    const or = [{ requestId: id }];
    if (/^[a-f0-9]{24}$/i.test(id)) {
      or.push({ _id: id });
    }
    const log = await WebhookLog.findOne({ $or: or }).lean();
    if (!log) return res.status(404).json({ error: 'not_found' });
    res.json(log);
  } catch (err) {
    res.status(500).json({ error: 'query_failed', message: err.message });
  }
});

module.exports = router;
