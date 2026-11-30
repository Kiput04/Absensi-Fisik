import express from 'express';
import helmet from 'helmet';
import arcjet, { detectBot, shield, slidingWindow } from '@arcjet/node';
import { PUBLIC_DIR } from './config.js';
import { DB_DRIVER } from './db.js';
import { attachUser, errorHandler } from './middleware.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import sessionRoutes from './routes/sessions.js';
import attendanceRoutes from './routes/attendance.js';
import proofRoutes from './routes/proofs.js';

const app = express();

// Di Vercel, TLS diakhiri di proxy sehingga req.protocol harus mengikuti
// header X-Forwarded-Proto (ini juga dipakai untuk URL QR).
if (process.env.VERCEL || process.env.TRUST_PROXY) {
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
}
app.disable('x-powered-by');

const forceHttps = Boolean(process.env.VERCEL || process.env.FORCE_HTTPS === 'true');

/** Paksa HTTPS di produksi; API mobile tidak boleh lewat HTTP. */
app.use((req, res, next) => {
  if (!forceHttps) return next();
  const proto = req.get('x-forwarded-proto') || (req.secure ? 'https' : 'http');
  if (proto === 'https' || req.path === '/api/health') return next();
  if (req.path.startsWith('/api/')) {
    return res.status(403).json({ message: 'HTTPS wajib digunakan untuk API.' });
  }
  return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
});

app.use(
  helmet({
    hsts: forceHttps ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'"],
        workerSrc: ["'self'", 'blob:'],
        upgradeInsecureRequests: forceHttps ? [] : null,
      },
    },
  })
);

/** CORS ketat: web hanya boleh dari origin yang diizinkan. Native app tanpa Origin tetap diperbolehkan. */
const allowedOrigins = new Set(
  [process.env.PUBLIC_ORIGIN, ...String(process.env.ALLOWED_ORIGINS || '').split(',')]
    .map((value) => String(value || '').trim().replace(/\/$/, ''))
    .filter(Boolean)
);
app.use((req, res, next) => {
  const origin = String(req.get('origin') || '').replace(/\/$/, '');
  if (origin && allowedOrigins.has(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Credentials', 'true');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Device-Id');
    res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.set('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS' && origin && !allowedOrigins.has(origin)) {
    return res.status(403).json({ message: 'Origin tidak diizinkan.' });
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

/** Rate limiter lokal sebagai pertahanan kedua / fallback bila ARCJET_KEY belum ada. */
function memoryLimiter(max, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || '-';
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((time) => now - time < windowMs);
    if (recent.length >= max) {
      return res.status(429).json({ message: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10000) {
      for (const [ip, times] of hits) {
        if (!times.length || now - times[times.length - 1] >= windowMs) hits.delete(ip);
      }
    }
    next();
  };
}
const localLimiter = memoryLimiter(300, 60_000);
const localAuthLimiter = memoryLimiter(20, 60_000);

/** Arcjet: Shield + bot detection + rate limit. Fail-open bila layanan bermasalah. */
const arcjetKey = process.env.ARCJET_KEY;
const aj = arcjetKey
  ? arcjet({
      key: arcjetKey,
      rules: [shield({ mode: 'LIVE' }), slidingWindow({ mode: 'LIVE', interval: 60, max: 300 })],
    })
  : null;
const ajAuth = arcjetKey
  ? arcjet({
      key: arcjetKey,
      rules: [shield({ mode: 'LIVE' }), slidingWindow({ mode: 'LIVE', interval: 60, max: 20 })],
    })
  : null;
const ajWeb = arcjetKey
  ? arcjet({ key: arcjetKey, rules: [detectBot({ mode: 'LIVE', allow: ['CATEGORY:SEARCH_ENGINE'] })] })
  : null;

async function protectWith(instance, req, res, next) {
  if (!instance) return next();
  try {
    const decision = await instance.protect(req);
    if (decision.isErrored()) {
      console.warn('Arcjet error:', decision.reason.message);
      return next();
    }
    if (decision.isDenied()) {
      const status = decision.reason.isRateLimit() ? 429 : 403;
      return res.status(status).json({
        message: status === 429 ? 'Terlalu banyak permintaan. Coba lagi sebentar.' : 'Permintaan ditolak.',
      });
    }
  } catch (error) {
    console.warn('Arcjet tidak dapat dihubungi:', error.message);
  }
  next();
}

app.use(localLimiter);
app.use((req, res, next) => protectWith(aj, req, res, next));
app.use((req, res, next) => {
  // Token Bearer dipakai native app, jadi tidak perlu aturan bot browser.
  if (/^Bearer\s+/i.test(String(req.headers.authorization || ''))) return next();
  return protectWith(ajWeb, req, res, next);
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use('/api/auth', localAuthLimiter, (req, res, next) => protectWith(ajAuth, req, res, next));
app.use(attachUser);

app.get('/api/health', (_req, res) =>
  res.json({ ok: true, database: DB_DRIVER, security: arcjetKey ? 'arcjet' : 'local' })
);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/proofs', proofRoutes);

app.use(express.static(PUBLIC_DIR));
app.use('/api', (_req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan.' }));
app.use(errorHandler);

export default app;
