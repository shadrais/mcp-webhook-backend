'use strict';

const mongoose = require('mongoose');

const WebhookLogSchema = new mongoose.Schema(
  {
    requestId: { type: String, index: true, unique: true },
    receivedAt: { type: Date, default: Date.now, index: true },
    source: { type: String, default: 'unknown', index: true },
    method: { type: String },
    url: { type: String },
    originalUrl: { type: String },
    path: { type: String },
    baseUrl: { type: String },
    protocol: { type: String },
    httpVersion: { type: String },
    ip: { type: String },
    ips: { type: [String], default: [] },
    hostname: { type: String },
    query: { type: mongoose.Schema.Types.Mixed },
    params: { type: mongoose.Schema.Types.Mixed },
    headers: { type: mongoose.Schema.Types.Mixed },
    contentType: { type: String },
    contentLength: { type: Number },
    userAgent: { type: String },
    body: { type: mongoose.Schema.Types.Mixed },
    rawBody: { type: String },
    cookies: { type: mongoose.Schema.Types.Mixed },
    response: {
      status: { type: Number },
      body: { type: mongoose.Schema.Types.Mixed },
      durationMs: { type: Number },
    },
  },
  {
    timestamps: true,
    minimize: false,
    strict: false,
  }
);

module.exports = mongoose.model('WebhookLog', WebhookLogSchema);
