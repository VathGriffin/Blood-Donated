const fs = require('fs');
const path = require('path');
const { UPLOADS_DIR, uploadName, storedUploadNames, isStoredUpload } = require('./file-store');

// A stored photo path ("/uploads/donor-….jpg") whose file exists neither on disk nor in the database
// (see file-store.js) — e.g. a photo uploaded before database storage, from a disk since wiped —
// would make every browser request it and get a 404. Report such a photo as missing (null) so pages
// show initials instead. The database record is not changed. External URLs pass through untouched.
// The database copy counts, so photos still show while a restarted server refills its disk.

function checkPhoto(photo, exists) {
  if (!photo || typeof photo !== 'string') return null;
  if (!photo.startsWith('/uploads/')) return photo;
  const name = uploadName(photo);
  return name && exists(name) ? photo : null;
}

async function uploadedNames() {
  const [onDisk, inDb] = await Promise.all([
    fs.promises.readdir(UPLOADS_DIR).catch(() => []),
    storedUploadNames().catch(() => new Set()),
  ]);
  return new Set([...onDisk, ...inDb]);
}

/** One photo (single-record routes). */
async function liveUpload(photo) {
  const name = typeof photo === 'string' && photo.startsWith('/uploads/') ? uploadName(photo) : null;
  if (!name) return checkPhoto(photo, () => false); // empty → null, external URL → unchanged
  if (fs.existsSync(path.join(UPLOADS_DIR, name))) return photo;
  return (await isStoredUpload(name).catch(() => false)) ? photo : null;
}

/**
 * The same check for a whole list (e.g. the donor directory): the folder and the database are
 * listed once instead of once per record. Returns a `liveUpload`-like (synchronous) function.
 */
async function liveUploadChecker(photos = []) {
  if (!photos.some((p) => typeof p === 'string' && p.startsWith('/uploads/'))) return (photo) => checkPhoto(photo, () => false);
  const names = await uploadedNames();
  return (photo) => checkPhoto(photo, (name) => names.has(name));
}

module.exports = { liveUpload, liveUploadChecker };
