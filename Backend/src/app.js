const express      = require('express');
const helmet       = require('helmet');
const compression  = require('compression');
const cors         = require('cors');
const morgan       = require('morgan');
const rateLimit    = require('express-rate-limit');
const fs           = require('fs');
const mongoose     = require('mongoose');

const userRoutes        = require('./users/user.routes');
const staffRoutes       = require('./staff/staff.routes');
const passwordResetRoutes = require('./staff/password-reset.routes');
const hospitalRoutes    = require('./hospital/hospital.routes');
const donorRoutes       = require('./donor/donor.routes');
const appointmentRoutes = require('./appointments/appointment.routes');
const requestRoutes     = require('./requests/blood-request.routes');
const messageRoutes     = require('./notification/message.routes');
const notificationRoutes = require('./notification/notification.routes');
const contactRoutes     = require('./contact/contact.routes');
const chatRoutes        = require('./chatbot/chat.routes');
const statsRoutes       = require('./dashboard/stats.routes');
const homepageRoutes    = require('./homepage/homepage.routes');
const aboutRoutes       = require('./about/about.routes');
const inventoryRoutes   = require('./inventory/inventory.routes');
const analyticsRoutes   = require('./analytics/analytics.routes');
const nearbyRoutes      = require('./nearby/nearby.routes');
const { notFound, errorHandler } = require('./common/middleware/error-handler');
const { corsOrigin } = require('./common/cors');
const { normalizeBody, requireTextFields } = require('./common/middleware/body-guard');

const app = express();

// Behind a host's reverse proxy (Render, Railway, Fly …) every request appears to come from the
// proxy, so without this all visitors would share ONE rate-limit bucket and get 429s within
// minutes. TRUST_PROXY overrides the number of proxy hops (default 1 in production).
const isProduction = process.env.NODE_ENV === 'production';
if (process.env.TRUST_PROXY) {
  const hops = Number(process.env.TRUST_PROXY);
  app.set('trust proxy', Number.isNaN(hops) ? process.env.TRUST_PROXY : hops);
} else if (isProduction) {
  app.set('trust proxy', 1);
}

// Ensure uploads directory exists
const { UPLOADS_DIR: uploadsDir, serveFromDb } = require('./common/file-store');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// Security & compression
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(compression());

// Request logging
if (process.env.NODE_ENV !== 'test') app.use(morgan('combined'));

// CORS — localhost in development plus FRONTEND_URL (comma-separated, "*" wildcards allowed)
app.use(cors({ origin: corsOrigin(process.env.FRONTEND_URL) }));

// Rate limiting per IP. Pages poll every ~8 s (about 110 requests per open page per 15 minutes),
// so the production ceiling has to leave room for that; logins have their own, much stricter limiter.
// RATE_LIMIT_MAX overrides it. Relaxed in development.
const isDev = !isProduction;
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isDev ? 10000 : Number(process.env.RATE_LIMIT_MAX) || 1500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});
app.use('/api', limiter);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Always a plain object, and text fields really are text (see body-guard.js)
app.use(normalizeBody);
app.use(requireTextFields);

// NoSQL injection sanitization — strips $ and . from req.body, req.params, req.query
// Express 5 makes req.query a getter-only property, so we sanitize in place
// instead of using the package's middleware, which reassigns req.query directly.
const mongoSanitize = require('express-mongo-sanitize');
app.use((req, res, next) => {
  if (req.body) mongoSanitize.sanitize(req.body);
  if (req.params) mongoSanitize.sanitize(req.params);
  if (req.query) mongoSanitize.sanitize(req.query);
  next();
});

// Every upload gets a new unique filename (see common/upload.js), so a file never changes once
// written and browsers can keep it for a year instead of re-downloading photos on every visit.
app.use('/uploads', express.static(uploadsDir, { maxAge: '365d', immutable: true }));
// A photo not on disk yet (fresh disk after a restart) is served from its database copy.
app.use('/uploads', serveFromDb);

// Health checks. Both answer 200 while the process is up, so a database outage doesn't make the host
// restart the API in a loop; /health also reports whether MongoDB is connected.
app.get('/', (req, res) => res.json({ status: 'ok', service: 'BloodLife API', version: '2.0.0' }));
app.get('/health', (req, res) => res.json({
  status: 'ok',
  database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  uptimeSeconds: Math.round(process.uptime()),
}));

// Chat and nearby-hospital lookup — no DB required
app.use('/api/chat', chatRoutes);
app.use('/api/nearby', nearbyRoutes);

// Block other API calls when DB is unavailable
app.use('/api', (req, res, next) => {
  if (mongoose.connection.readyState !== 1)
    return res.status(503).json({ error: 'Database unavailable', message: 'MongoDB is not connected.' });
  next();
});

// Routes
app.use('/api/staff/password-reset', passwordResetRoutes);
app.use('/api/staff',        staffRoutes);
app.use('/api/user',         userRoutes);
app.use('/api/hospitals',    hospitalRoutes);
app.use('/api/donors',       donorRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/requests',     requestRoutes);
app.use('/api/messages',     messageRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/contacts',     contactRoutes);
app.use('/api/stats',        statsRoutes);
app.use('/api/homepage',     homepageRoutes);
app.use('/api/about',        aboutRoutes);
app.use('/api/inventory',    inventoryRoutes);
app.use('/api/analytics',    analyticsRoutes);

// Unknown routes get JSON (Express's default is an HTML page), then the global handler
app.use(notFound);
app.use(errorHandler);

module.exports = app;
