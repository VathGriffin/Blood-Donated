process.env.JWT_SECRET = 'test-jwt-secret';
process.env.QR_JWT_SECRET = 'test-qr-jwt-secret';
process.env.NODE_ENV = 'test';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const { connect } = require('../src/config/database');

// Upload tests write real files into Backend/uploads. Remember what was there before this test
// file started and delete only what it added, so runs don't pile up files (and never touch
// anything that was already in the folder, e.g. real photos from a dev database).
const uploadsDir = path.join(__dirname, '../uploads');
const listUploads = () => (fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir) : []);
let uploadsBefore;

let mongod;

beforeAll(async () => {
  uploadsBefore = new Set(listUploads());
  mongod = await MongoMemoryServer.create();
  // MongoDB driver 7 loads `os` with a dynamic import(), which Jest blocks; without it the
  // handshake has no client info and the server refuses the connection. Pass it in directly.
  await connect(mongod.getUri(), { runtimeAdapters: { os } });
  // Each test file gets a fresh database whose indexes Mongoose builds in the background. Wait for
  // them, so tests that rely on a unique index (duplicate emails, parallel inventory writes) can't
  // race it on a slow machine such as the CI runner. Test files load their models before this runs.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

afterEach(async () => {
  const collections = await mongoose.connection.db.collections();
  for (const collection of collections) await collection.deleteMany({});
});

afterAll(async () => {
  for (const name of listUploads()) {
    if (name !== '.gitkeep' && !uploadsBefore.has(name)) {
      try { fs.unlinkSync(path.join(uploadsDir, name)); } catch { /* already removed */ }
    }
  }
  await mongoose.disconnect();
  await mongod.stop();
});
