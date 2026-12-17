const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();
const Donor = require('./donor.model');
const { requireRole, optionalAuth, authenticate } = require('../common/middleware/require-role');
const { computeEligibility } = require('../common/eligibility');
const { createImageUpload } = require('../common/upload');
const { removeUpload } = require('../common/file-store');
const { sendError } = require('../common/middleware/error-handler');
const { JWT_ALGORITHMS } = require('../common/session');
const { liveUpload, liveUploadChecker } = require('../common/live-upload');

const PUBLIC_FIELDS = 'fullName bloodType location available photo donationCount lastDonation createdAt';
const isStaff = (req) => ['admin', 'hospital_staff'].includes(req.auth?.role);

// Registration is anonymous (no login), so the just-created donor id is
// otherwise guessable/enumerable from the public list — this token proves the
// caller is the same request that just created this donor, scoped to nothing else.
const PHOTO_UPLOAD_TOKEN_TYPE = 'donor_photo_upload';
const signPhotoUploadToken = (donorId) =>
  jwt.sign({ sub: donorId, type: PHOTO_UPLOAD_TOKEN_TYPE }, process.env.JWT_SECRET, { expiresIn: '15m' });

const isPhotoUploadToken = (token, donorId) => {
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: JWT_ALGORITHMS });
    return decoded.type === PHOTO_UPLOAD_TOKEN_TYPE && String(decoded.sub) === String(donorId);
  } catch {
    return false;
  }
};

// The upload token for this donor, or a signed-in staff member (checked like any staff request).
const canUploadPhoto = async (req, donorId) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return false;
  if (isPhotoUploadToken(header.slice(7), donorId)) return true;
  try {
    return isStaff({ auth: await authenticate(header) });
  } catch {
    return false;
  }
};

const upload = createImageUpload('donor');

router.post('/', async (req, res) => {
  try {
    const email = (req.body.email || '').toLowerCase().trim();
    const existing = await Donor.findOne({ email }).select('_id').lean();
    if (existing)
      return res.status(409).json({ message: 'This email is already registered as a donor.' });
    // Only the fields the registration form has: counts, history and photo are set by staff
    // and check-ins, never by a public request.
    const { fullName, phone, bloodType, location, available, lastDonation } = req.body;
    const donor = await new Donor({
      fullName, email, phone, bloodType, location, available, lastDonation,
      reportedLastDonation: lastDonation || null,
    }).save();
    res.status(201).json({ ...donor.toObject(), photoUploadToken: signPhotoUploadToken(donor._id) });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/', optionalAuth, async (req, res) => {
  try {
    const query = Donor.find().sort({ createdAt: -1 });
    if (!isStaff(req)) query.select(PUBLIC_FIELDS);
    const donors = await query.lean();
    const livePhoto = await liveUploadChecker(donors.map((d) => d.photo));
    res.json(donors.map((d) => ({ ...d, photo: livePhoto(d.photo) })));
  } catch (err) {
    sendError(res, err, req);
  }
});

// "Is my account also registered as a donor?" — for the signed-in donor about themselves only.
// Public access would let anyone test whether an email belongs to a donor and read their details.
router.get('/lookup', requireRole('donor'), async (req, res) => {
  const email = req.query.email || req.user.email;
  if (String(email).toLowerCase().trim() !== req.user.email.toLowerCase())
    return res.status(403).json({ message: 'You can only look up your own donor record' });
  try {
    const donor = await Donor.findOne({ email: email.toLowerCase().trim() })
      // Registration date and donation history feed the donor's own profile history.
      .select('fullName bloodType available lastDonation reportedLastDonation location createdAt donationCount donationHistory')
      .lean();
    if (!donor) return res.json({ found: false });
    res.json({ found: true, ...donor });
  } catch (err) {
    sendError(res, err, req);
  }
});

// Lets the signed-in donor flip their own availability — scoped to their own record by
// email the same way /lookup is, so nobody can toggle another donor's status.
router.patch('/me/availability', requireRole('donor'), async (req, res) => {
  try {
    const { available } = req.body;
    if (typeof available !== 'boolean')
      return res.status(400).json({ message: 'available must be a boolean' });
    const donor = await Donor.findOneAndUpdate(
      { email: req.user.email.toLowerCase().trim() },
      { available },
      { returnDocument: 'after' }
    ).select('available');
    if (!donor) return res.status(404).json({ message: 'You are not registered as a donor yet.' });
    res.json({ available: donor.available });
  } catch (err) {
    sendError(res, err, req);
  }
});

router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const query = Donor.findById(req.params.id);
    if (!isStaff(req)) query.select(PUBLIC_FIELDS);
    const donor = await query.lean();
    if (!donor) return res.status(404).json({ message: 'Donor not found' });
    res.json({ ...donor, photo: liveUpload(donor.photo) });
  } catch (err) {
    sendError(res, err, req);
  }
});

// Issues a signed, opaque token embedding only a donor id — the QR code encodes this,
// never raw claims, so nothing about a scan can be forged client-side.
router.get('/:id/qr-token', requireRole('donor'), async (req, res) => {
  try {
    const donor = await Donor.findById(req.params.id).lean();
    if (!donor) return res.status(404).json({ message: 'Donor not found' });
    if (donor.email.toLowerCase() !== req.user.email.toLowerCase())
      return res.status(403).json({ message: 'You can only generate a QR code for your own donor profile.' });
    const token = jwt.sign(
      { sub: donor._id, email: donor.email, type: 'donor_qr' },
      process.env.QR_JWT_SECRET,
      { expiresIn: '180d' }
    );
    res.json({ token });
  } catch (err) {
    sendError(res, err, req);
  }
});

// Staff-only: scans a donor QR token and returns the donor's live record — never
// trusts anything from the QR payload beyond the id it was signed with.
router.post('/verify-qr', requireRole('admin', 'hospital_staff'), async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ message: 'token is required' });
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.QR_JWT_SECRET, { algorithms: JWT_ALGORITHMS });
  } catch (err) {
    const reason = err.name === 'TokenExpiredError' ? 'expired' : 'invalid';
    return res.status(400).json({ valid: false, reason });
  }
  if (decoded.type !== 'donor_qr')
    return res.status(400).json({ valid: false, reason: 'invalid' });
  try {
    const donor = await Donor.findById(decoded.sub).lean();
    if (!donor) return res.status(404).json({ valid: false, reason: 'not_found' });
    res.json({
      valid: true,
      donor: {
        id: donor._id,
        fullName: donor.fullName,
        email: donor.email,
        phone: donor.phone,
        bloodType: donor.bloodType,
        location: donor.location,
        available: donor.available,
        lastDonation: donor.lastDonation,
        donationCount: donor.donationCount,
        photo: liveUpload(donor.photo),
      },
      eligibility: computeEligibility(donor.lastDonation),
    });
  } catch (err) {
    sendError(res, err, req);
  }
});

// The fields staff may edit. Anything else in the body (donationCount, donationHistory, photo,
// timestamps …) is ignored, so the donation record can only change through check-ins.
const EDITABLE_FIELDS = ['fullName', 'email', 'phone', 'bloodType', 'location', 'lastDonation', 'available'];

router.put('/:id', requireRole('admin', 'hospital_staff'), async (req, res) => {
  try {
    const changes = Object.fromEntries(EDITABLE_FIELDS.filter((f) => f in req.body).map((f) => [f, req.body[f]]));
    const updated = await Donor.findByIdAndUpdate(req.params.id, changes, { returnDocument: 'after', runValidators: true });
    if (!updated) return res.status(404).json({ message: 'Donor not found.' });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.post('/:id/photo', (req, res, next) => {
  upload.single('photo')(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message });
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    if (!(await canUploadPhoto(req, req.params.id))) {
      removeUpload(req.file.filename); // already gone is fine — don't turn a 401/403 into a 500
      return res.status(401).json({ message: 'Unauthorized' });
    }
    const donor = await Donor.findById(req.params.id);
    if (!donor) return res.status(404).json({ message: 'Donor not found' });
    if (donor.photo) {
      removeUpload(donor.photo);
    }
    res.json(await Donor.findByIdAndUpdate(req.params.id, { photo: `/uploads/${req.file.filename}` }, { returnDocument: 'after' }));
  } catch (err) {
    sendError(res, err, req);
  }
});

router.delete('/:id/photo', requireRole('admin'), async (req, res) => {
  try {
    const donor = await Donor.findById(req.params.id);
    if (!donor) return res.status(404).json({ message: 'Donor not found' });
    if (donor.photo) {
      removeUpload(donor.photo);
    }
    res.json(await Donor.findByIdAndUpdate(req.params.id, { photo: null }, { returnDocument: 'after' }));
  } catch (err) {
    sendError(res, err, req);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    const donor = await Donor.findByIdAndDelete(req.params.id);
    if (!donor) return res.status(404).json({ message: 'Donor not found' });
    if (donor.photo) {
      removeUpload(donor.photo);
    }
    res.json({ message: 'Donor deleted', id: req.params.id });
  } catch (err) {
    sendError(res, err, req);
  }
});

module.exports = router;
