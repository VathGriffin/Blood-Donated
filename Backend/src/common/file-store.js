const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

// Uploaded photos live in two places:
//   • Backend/uploads/ on disk — what /uploads/<name> serves and live-upload.js checks; and
//   • MongoDB (GridFS bucket "uploads") — the copy that survives a restart or redeploy.
// Hosts such as Render give the server a fresh, empty disk on every deploy or restart. On startup
// syncUploads() restores the disk copies from the database, and moves photos that are only on
// disk (uploaded before this existed) into it, so stored "/uploads/…" paths keep working.

const UPLOADS_DIR = path.join(__dirname, '../../uploads');
const BUCKET = 'uploads';

const connected = () => mongoose.connection.readyState === 1;
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET });

// A stored path ("/uploads/donor-….jpg"), a bare file name or a full path → the file name, or
// null for external URLs / nothing. basename() keeps a tampered value inside the uploads folder.
function uploadName(value) {
  if (!value || typeof value !== 'string' || /^https?:\/\//i.test(value)) return null;
  const name = path.basename(value);
  return name && name !== '.gitkeep' ? name : null;
}

async function removeFromDb(name) {
  const files = await bucket().find({ filename: name }, { projection: { _id: 1 } }).toArray();
  await Promise.all(files.map((f) => bucket().delete(f._id)));
}

/** Copies an uploaded file from disk into the database (replacing any older copy of that name). */
async function saveUpload(name) {
  name = uploadName(name);
  if (!name || !connected()) return;
  await removeFromDb(name);
  await new Promise((resolve, reject) => {
    fs.createReadStream(path.join(UPLOADS_DIR, name))
      .on('error', reject)
      .pipe(bucket().openUploadStream(name))
      .on('error', reject)
      .on('finish', resolve);
  });
}

/**
 * Deletes an uploaded file everywhere. Accepts a stored path, a file name or a full path; external
 * URLs and empty values are ignored. The disk copy goes at once; the database copy in the
 * background (a failure there is only logged — the photo is already unlinked from its record).
 */
function removeUpload(value) {
  const name = uploadName(value);
  if (!name) return Promise.resolve();
  fs.rmSync(path.join(UPLOADS_DIR, name), { force: true });
  if (!connected()) return Promise.resolve();
  return removeFromDb(name).catch((err) => console.error(`Could not delete upload ${name} from the database:`, err.message));
}

/**
 * Serves /uploads/<name> from the database when the disk copy is missing (e.g. a request that
 * arrives before syncUploads has finished after a restart), and writes it back to disk.
 */
async function serveFromDb(req, res, next) {
  const name = uploadName(req.path);
  if (!name || !connected() || !['GET', 'HEAD'].includes(req.method)) return next();
  try {
    const [file] = await bucket().find({ filename: name }).sort({ uploadDate: -1 }).limit(1).toArray();
    if (!file) return next();
    await new Promise((resolve, reject) => {
      bucket().openDownloadStream(file._id).on('error', reject)
        .pipe(fs.createWriteStream(path.join(UPLOADS_DIR, name))).on('error', reject).on('finish', resolve);
    });
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(path.join(UPLOADS_DIR, name));
  } catch (err) {
    next(err);
  }
}

/** Startup: restore missing disk files from the database and store disk-only files in it. */
async function syncUploads() {
  if (!connected()) return { restored: 0, stored: 0 };
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const onDisk = new Set(fs.readdirSync(UPLOADS_DIR).filter(uploadName));
  const inDb = await bucket().find({}, { projection: { _id: 1, filename: 1 } }).sort({ uploadDate: -1 }).toArray();
  const dbNames = new Set();
  let restored = 0;
  let stored = 0;
  for (const file of inDb) {
    if (dbNames.has(file.filename)) continue; // newest copy of each name only
    dbNames.add(file.filename);
    if (onDisk.has(file.filename)) continue;
    await new Promise((resolve, reject) => {
      bucket().openDownloadStream(file._id).on('error', reject)
        .pipe(fs.createWriteStream(path.join(UPLOADS_DIR, file.filename))).on('error', reject).on('finish', resolve);
    });
    restored += 1;
  }
  for (const name of onDisk) {
    if (dbNames.has(name)) continue;
    await saveUpload(name);
    stored += 1;
  }
  return { restored, stored };
}

module.exports = { UPLOADS_DIR, saveUpload, removeUpload, serveFromDb, syncUploads, uploadName };
