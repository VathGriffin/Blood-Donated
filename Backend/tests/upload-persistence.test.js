// Uploaded photos are also stored in the database, so a host that wipes the disk on every restart
// or deploy (Render) doesn't lose them: they're served from the database and restored on startup.
const request = require('supertest');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const app = require('../src/app');
const { syncUploads, removeUpload } = require('../src/common/file-store');
const { createAdmin } = require('./helpers');

const uploadsDir = path.join(__dirname, '../uploads');
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const fileOf = (photoUrl) => path.join(uploadsDir, path.basename(photoUrl));
const inDb = (photoUrl) => mongoose.connection.db.collection('uploads.files').countDocuments({ filename: path.basename(photoUrl) });

async function uploadStaffPhoto() {
  const { token } = await createAdmin();
  const res = await request(app).post('/api/staff/me/photo').set('Authorization', `Bearer ${token}`)
    .attach('photo', png, { filename: 'me.png', contentType: 'image/png' });
  expect(res.status).toBe(200);
  return { token, photo: res.body.photo };
}

// Files this suite creates are removed by tests/setup.js, which deletes only what wasn't in the
// uploads folder before the suite started — real photos already there are never touched.

test('an upload is stored in the database as well as on disk', async () => {
  const { photo } = await uploadStaffPhoto();
  expect(fs.existsSync(fileOf(photo))).toBe(true);
  expect(await inDb(photo)).toBe(1);
});

test('after the disk is wiped the photo is still served, and written back to disk', async () => {
  const { photo } = await uploadStaffPhoto();
  fs.rmSync(fileOf(photo));
  const res = await request(app).get(photo);
  expect(res.status).toBe(200);
  expect(Buffer.from(res.body).equals(png)).toBe(true);
  expect(fs.existsSync(fileOf(photo))).toBe(true);
});

test('startup sync restores wiped files and stores disk-only (older) files', async () => {
  const { photo } = await uploadStaffPhoto();
  fs.rmSync(fileOf(photo));
  const legacy = `legacy-test-${Date.now()}.png`; // only on disk, like a photo uploaded before this change
  fs.writeFileSync(path.join(uploadsDir, legacy), png);

  const { restored, stored } = await syncUploads();
  expect(restored).toBeGreaterThanOrEqual(1);
  expect(stored).toBeGreaterThanOrEqual(1);
  expect(fs.existsSync(fileOf(photo))).toBe(true);
  expect(await inDb(legacy)).toBe(1);
});

test('deleting a photo removes both copies', async () => {
  const { token, photo } = await uploadStaffPhoto();
  expect((await request(app).delete('/api/staff/me/photo').set('Authorization', `Bearer ${token}`)).status).toBe(200);
  await removeUpload(photo); // wait for the background database delete
  expect(fs.existsSync(fileOf(photo))).toBe(false);
  expect(await inDb(photo)).toBe(0);
});

test('an unknown file is still a 404', async () => {
  expect((await request(app).get('/uploads/nope-123.png')).status).toBe(404);
});
