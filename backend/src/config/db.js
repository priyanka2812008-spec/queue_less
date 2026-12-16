const mongoose = require('mongoose');
const env = require('./env');

let dbMode = 'disconnected';

async function connectDatabase() {
  if (!env.mongoUri) {
    throw new Error('MONGO_URI is missing in backend/.env. Set your MongoDB Atlas URI.');
  }
  await mongoose.connect(env.mongoUri, {
    serverSelectionTimeoutMS: 8000,
  });
  dbMode = env.mongoUri.includes('mongodb+srv://') ? 'atlas' : 'mongodb';
  console.log(`[DB] Connected to MongoDB (${dbMode})`);
  return { mode: dbMode };
}

async function disconnectDatabase() {
  await mongoose.disconnect();
  dbMode = 'disconnected';
}

function getDbMode() {
  return dbMode;
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  getDbMode,
};
