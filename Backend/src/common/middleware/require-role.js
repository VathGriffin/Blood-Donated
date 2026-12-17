const { verifySessionToken } = require('../session');
const StaffUser = require('../../staff/staff.model');

const attachAliases = (req, decoded) => {
  req.auth = decoded;
  if (decoded.role === 'admin') req.admin = decoded;
  if (decoded.role === 'donor') req.user = decoded;
  if (decoded.role === 'hospital_staff') req.staff = decoded;
};

const accountChanged = () =>
  Object.assign(new Error('Your account has changed. Please sign in again.'), { name: 'SessionEndedError' });

// Staff tokens last 7 days, so the account is re-read on every request: a deleted staff member is
// signed out at once, and the role and hospital always come from the account as it is now rather
// than from the token (an admin moved to a hospital is scoped to it straight away). Someone newly
// made an admin signs in again, so their token carries the admin run id (see session.js).
async function checkStaffAccount(decoded) {
  if (decoded.role !== 'admin' && decoded.role !== 'hospital_staff') return decoded;
  const staff = await StaffUser.findById(decoded.id).select('role hospital').lean();
  if (!staff) throw accountChanged();
  if (staff.role === 'admin') {
    if (decoded.role !== 'admin') throw accountChanged();
    return decoded;
  }
  if (!staff.hospital) throw accountChanged();
  const { run, ...rest } = decoded; // eslint-disable-line no-unused-vars
  return { ...rest, role: 'hospital_staff', hospitalId: String(staff.hospital) };
}

const authenticate = async (header) => {
  if (!header || !header.startsWith('Bearer ')) return null;
  return checkStaffAccount(verifySessionToken(header.slice(7)));
};

const requireRole = (...roles) => async (req, res, next) => {
  let decoded;
  try {
    decoded = await authenticate(req.headers.authorization);
  } catch (err) {
    if (err.name === 'SessionEndedError') return res.status(401).json({ message: err.message });
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError' || err.name === 'NotBeforeError')
      return res.status(401).json({ message: 'Invalid or expired token' });
    return next(err); // database error: let the error handler answer
  }
  if (!decoded) return res.status(401).json({ message: 'Unauthorized' });
  if (roles.length && !roles.includes(decoded.role)) return res.status(403).json({ message: 'Forbidden' });
  attachAliases(req, decoded);
  next();
};

const optionalAuth = async (req, res, next) => {
  try {
    const decoded = await authenticate(req.headers.authorization);
    if (decoded) attachAliases(req, decoded);
  } catch {
    // ignore an invalid token on an optional path
  }
  next();
};

module.exports = { requireRole, optionalAuth, authenticate };
