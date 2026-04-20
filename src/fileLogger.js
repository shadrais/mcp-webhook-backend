'use strict';

const fs = require('fs');
const path = require('path');

const LOG_DIR = path.resolve(process.env.LOG_DIR || path.join(process.cwd(), 'logs'));

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

function getDailyFilePath(date = new Date()) {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return path.join(LOG_DIR, `webhooks-${yyyy}-${mm}-${dd}.log`);
}

function getPerRequestFilePath(receivedAt, id) {
  const ts = receivedAt.toISOString().replace(/[:.]/g, '-');
  return path.join(LOG_DIR, 'requests', `${ts}_${id}.json`);
}

function formatReadable(entry) {
  const lines = [];
  const receivedAtIso =
    entry.receivedAt instanceof Date ? entry.receivedAt.toISOString() : String(entry.receivedAt);
  lines.push('==================================================================');
  lines.push(`[${receivedAtIso}] ${entry.method} ${entry.originalUrl || entry.url}`);
  lines.push(`source: ${entry.source}  id: ${entry.id}`);
  lines.push(`ip: ${entry.ip}  ua: ${entry.userAgent || '-'}`);
  lines.push(`content-type: ${entry.contentType || '-'}  content-length: ${entry.contentLength ?? '-'}`);
  lines.push('--- headers ---');
  lines.push(JSON.stringify(entry.headers, null, 2));
  if (entry.query && Object.keys(entry.query).length) {
    lines.push('--- query ---');
    lines.push(JSON.stringify(entry.query, null, 2));
  }
  if (entry.params && Object.keys(entry.params).length) {
    lines.push('--- params ---');
    lines.push(JSON.stringify(entry.params, null, 2));
  }
  lines.push('--- body (parsed) ---');
  lines.push(safeStringify(entry.body));
  if (entry.rawBody && entry.rawBody.length) {
    lines.push('--- body (raw) ---');
    lines.push(entry.rawBody);
  }
  if (entry.response) {
    lines.push('--- response ---');
    lines.push(`status: ${entry.response.status}  durationMs: ${entry.response.durationMs}`);
    lines.push(safeStringify(entry.response.body));
  }
  lines.push('');
  return lines.join('\n');
}

function safeStringify(value) {
  try {
    return JSON.stringify(value, null, 2);
  } catch (_err) {
    return String(value);
  }
}

function appendDailyLog(entry) {
  ensureLogDir();
  const filePath = getDailyFilePath(new Date(entry.receivedAt));
  const line = formatReadable(entry);
  return new Promise((resolve) => {
    fs.appendFile(filePath, line + '\n', 'utf8', (err) => {
      if (err) {
        // eslint-disable-next-line no-console
        console.error('[file-logger] daily append failed:', err.message);
      }
      resolve();
    });
  });
}

function writePerRequestFile(entry) {
  ensureLogDir();
  const dir = path.join(LOG_DIR, 'requests');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const filePath = getPerRequestFilePath(new Date(entry.receivedAt), entry.id);
  return new Promise((resolve) => {
    fs.writeFile(filePath, safeStringify(entry), 'utf8', (err) => {
      if (err) {
        // eslint-disable-next-line no-console
        console.error('[file-logger] per-request write failed:', err.message);
      }
      resolve();
    });
  });
}

async function logToFiles(entry) {
  await Promise.all([appendDailyLog(entry), writePerRequestFile(entry)]);
}

module.exports = {
  LOG_DIR,
  logToFiles,
  appendDailyLog,
  writePerRequestFile,
  getDailyFilePath,
};
