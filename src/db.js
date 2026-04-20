'use strict';

const mongoose = require('mongoose');

let connectPromise = null;

async function connectDB() {
  if (connectPromise) return connectPromise;

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set');
  }

  const dbName = process.env.MONGODB_DB_NAME || undefined;

  mongoose.connection.on('connected', () => {
    // eslint-disable-next-line no-console
    console.log('[mongo] connected');
  });
  mongoose.connection.on('error', (err) => {
    // eslint-disable-next-line no-console
    console.error('[mongo] error:', err.message);
  });
  mongoose.connection.on('disconnected', () => {
    // eslint-disable-next-line no-console
    console.warn('[mongo] disconnected');
  });

  connectPromise = mongoose.connect(uri, {
    dbName,
    serverSelectionTimeoutMS: 10000,
  });

  return connectPromise;
}

function isConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = connectDB;
module.exports.isConnected = isConnected;
