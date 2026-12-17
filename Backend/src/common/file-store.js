const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');
const mongoose = require('mongoose');

// Uploaded photos live in two places:
//   • MongoDB (GridFS bucket "uploads") — the copy that survives a restart or redeploy; and
//   • Backend/uploads/ on disk — a cache that /uploads/<name> serves from.
// Hosts such as Render give the server a fresh, empty disk on every deploy or restart. On startup
// syncUploads() restores the disk copies from the database, and moves photos that are only on
// disk (uploaded before this existed) into it, so stored "/uploads/…" paths keep working.

const UPLOADS_DIR = path.join(__dirname, '../../uploads');
const SYNC_CONCURRENCY = 6;

const connected = () => mongoose.connection.readyState === 1;
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' });
const diskPath = (name) => path.join(UPLOADS_DIR, name);

// A stored path ("/uploads/donor-….jpg"), a bare file name or a full path → the file name, or
// null for external URLs / nothing. basename() keeps a tampered value inside the uploads folder.
function uploadName(value) {
  if (!value || typeof value !== 'string' || /^https?:\/\//i.test(value)) return null;
  const name = path.basename(value);
  return name && name !== '.gitkeep' ? name : null;
}

const restoreToDisk = (b, fileId, name) => pipeline(b.openDownloadStream(fileId), fs.createWriteStream(diskPath(name)));

// Runs `task` over `items`, at most `limit` at a time.
async function eachLimited(items, limit, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await task(queue.shift());
  }));
}

/** Copies an uploaded file from disk into the database. Upload names are unique, so it never replaces one. */
async function saveUpload(name) {
  name = uploadName(name);
  if (!name || !connected()) return;
  await pipeline(fs.createReadStream(diskPath(name)), bucket().openUploadStream(name));
}

/**
 * Deletes an uploaded file everywhere. Accepts a stored path, a file name or a full path; external
 * URLs and empty values are ignored, and it never throws. The disk copy goes at once; the database
 * copy in the background (a failure there is only logged — the photo is already unlinked).
 */
function removeUpload(value) {
  const name = uploadName(value);
  if (!name) return Promise.resolve();
  fs.rmSync(diskPath(name), { force: true });
  if (!connected()) return Promise.resolve();
  const b = bucket();
  return b.find({ filename: name }, { projection: { _id: 1 } }).toArray()
    .then((files) => Promise.all(files.map((f) => b.delete(f._id))))
    .catch((err) => console.error(`Could not delete upload ${name} from the database:`, err.message));
}

const filesCollection = () => mongoose.connection.db.collection('uploads.files');

/** Names of the files stored in the database (empty when it isn't connected). */
async function storedUploadNames() {
  if (!connected()) return new Set();
  return new Set(await filesCollection().distinct('filename'));
}

/** Whether one file is stored in the database. */
async function isStoredUpload(name) {
  return connected() && (await filesCollection().countDocuments({ filename: name }, { limit: 1 })) > 0;
}

/**
 * Serves /uploads/<name> from the database when the disk copy is missing (e.g. a request that
 * arrives before syncUploads has finished after a restart), and writes it back to disk.
 */
async function serveFromDb(req, res, next) {
  const name = uploadName(req.path);
  if (!name || !connected() || !['GET', 'HEAD'].includes(req.method)) return next();
  try {
    const b = bucket();
    const [file] = await b.find({ filename: name }).sort({ uploadDate: -1 }).limit(1).toArray();
    if (!file) return next();
    await restoreToDisk(b, file._id, name);
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(diskPath(name));
  } catch (err) {
    next(err);
  }
}

/** Startup: restore missing disk files from the database and store disk-only files in it. */
async function syncUploads() {
  if (!connected()) return { restored: 0, stored: 0 };
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const b = bucket();
  const onDisk = new Set(fs.readdirSync(UPLOADS_DIR).filter(uploadName));
  const newestFirst = await b.find({}, { projection: { _id: 1, filename: 1 } }).sort({ uploadDate: -1 }).toArray();
  const newest = new Map();
  for (const file of newestFirst) if (!newest.has(file.filename)) newest.set(file.filename, file._id);

  const toRestore = [...newest].filter(([name]) => !onDisk.has(name));
  const toStore = [...onDisk].filter((name) => !newest.has(name));
  await eachLimited(toRestore, SYNC_CONCURRENCY, ([name, id]) => restoreToDisk(b, id, name));
  await eachLimited(toStore, SYNC_CONCURRENCY, saveUpload);
  return { restored: toRestore.length, stored: toStore.length };
}

module.exports = { UPLOADS_DIR, saveUpload, removeUpload, storedUploadNames, isStoredUpload, serveFromDb, syncUploads, uploadName };
