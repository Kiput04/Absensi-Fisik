import express from 'express';
import helmet from 'helmet';
import arcjet, { detectBot, shield, slidingWindow } from '@arcjet/node';
import { PUBLIC_DIR } from './config.js';
import { DB_DRIVER } from './db.js';
import { attachUser, errorHandler } from './middleware.js';
import { createLimiter, localShield } from './local-shield.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import sessionRoutes from './routes/sessions.js';
import attendanceRoutes from './routes/attendance.js';
import proofRoutes from './routes/proofs.js';
import evaluationRoutes from './routes/evaluations.js';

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
        scriptSrc: ["'self'", "https://challenges.cloudflare.com"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'", "https://challenges.cloudflare.com"],
        frameSrc: ["https://challenges.cloudflare.com"],
        workerSrc: ["'self'", 'blob:'],
        upgradeInsecureRequests: forceHttps ? [] : null,
      },
    },
  })
);

/**
 * CORS ketat. Origin yang diizinkan: daftar eksplisit + host yang sedang
 * dipakai request (cukup untuk domain Vercel tanpa perlu env var).
 * Native app tanpa Origin tetap diperbolehkan.
 */
const configuredOrigins = new Set(
  [process.env.PUBLIC_ORIGIN, ...String(process.env.ALLOWED_ORIGINS || '').split(',')]
    .map((value) => String(value || '').trim().replace(/\/$/, ''))
    .filter(Boolean)
);
app.use((req, res, next) => {
  const origin = String(req.get('origin') || '').replace(/\/$/, '');
  const requestOrigin = `${req.protocol}://${req.get('host') || ''}`;
  const allowed = !origin || configuredOrigins.has(origin) || origin === requestOrigin;
  if (origin && allowed) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Credentials', 'true');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Device-Id');
    res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.set('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') return allowed ? res.sendStatus(204) : res.status(403).json({ message: 'Origin tidak diizinkan.' });
  next();
});

/** WAF + bot detection lokal; bekerja tanpa akun/API key eksternal. */
app.use(localShield);

/** Arcjet opsional: aktif otomatis bila ARCJET_KEY diisi. Gagal → tetap lanjut. */
const arcjetKey = process.env.ARCJET_KEY;
const aj = arcjetKey
  ? arcjet({
      key: arcjetKey,
      rules: [shield({ mode: 'LIVE' }), slidingWindow({ mode: 'LIVE', interval: 60, max: 300 })],
    })
  : null;
const ajBot = arcjetKey
  ? arcjet({ key: arcjetKey, rules: [detectBot({ mode: 'LIVE', allow: ['CATEGORY:SEARCH_ENGINE'] })] })
  : null;

async function protectWith(instance, req, res, next) {
  if (!instance) return next();
  try {
    const decision = await instance.protect(req);
    if (decision.isErrored()) return next();
    if (decision.isDenied()) {
      const status = decision.reason.isRateLimit() ? 429 : 403;
      return res.status(status).json({
        message: status === 429 ? 'Terlalu banyak permintaan. Coba lagi sebentar.' : 'Permintaan ditolak.',
      });
    }
  } catch {
    // Arcjet tidak boleh mematikan aplikasi; local shield tetap aktif.
  }
  next();
}

app.use((req, res, next) => protectWith(aj, req, res, next));
// Bot detection hanya untuk halaman web. Endpoint /api dipakai aplikasi native
// dan script (tanpa UA browser), jadi tidak boleh terkenal sebagai bot.
app.use((req, res, next) => {
  if (req.path.startsWith('/api/') || /^Bearer\s+/i.test(String(req.headers.authorization || ''))) {
    return next();
  }
  return protectWith(ajBot, req, res, next);
});

/** Rate limit dasar per IP untuk menahan spam/DoS ringan. */
app.use(createLimiter({ max: 300, windowMs: 60_000 }));

/** Endpoint sensitif: login/auth lebih ketat untuk tahan brute force. */
app.use('/api/auth/login', createLimiter({ max: 10, windowMs: 60_000, message: 'Terlalu banyak percobaan login. Coba lagi sebentar.' }));
app.use('/api/auth/refresh', createLimiter({ max: 30, windowMs: 60_000 }));
app.use('/api/auth', createLimiter({ max: 30, windowMs: 60_000 }));

/** Endpoint absensi/upload: batasi percobaan berulang. */
app.use('/api/sessions/resolve', createLimiter({ max: 60, windowMs: 60_000 }));
app.use('/api/sessions', (req, res, next) => {
  if (req.method === 'POST' && /\/(check-in|excuse|manual|decline|close|regenerate-qr)$/.test(req.path)) {
    return createLimiter({ max: 30, windowMs: 60_000, message: 'Terlalu banyak permintaan absensi. Coba lagi sebentar.' })(req, res, next);
  }
  if (req.method === 'POST' && req.path === '/') {
    return createLimiter({ max: 30, windowMs: 60_000 })(req, res, next);
  }
  next();
});
app.use('/api/proofs', (req, res, next) => {
  if (req.method === 'POST' || req.method === 'DELETE' || req.method === 'PATCH') {
    return createLimiter({ max: 30, windowMs: 60_000, message: 'Terlalu banyak permintaan unggah/perubahan bukti. Coba lagi sebentar.' })(req, res, next);
  }
  next();
});
app.use('/api/evaluations', (req, res, next) => {
  if (req.method === 'POST' || req.method === 'DELETE') {
    return createLimiter({ max: 40, windowMs: 60_000 })(req, res, next);
  }
  next();
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(attachUser);

app.get('/api/health', (_req, res) =>
  res.json({
    ok: true,
    database: DB_DRIVER,
    security: arcjetKey ? 'arcjet+local-shield' : 'local-shield',
  })
);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/proofs', proofRoutes);
app.use('/api/evaluations', evaluationRoutes);

app.use(express.static(PUBLIC_DIR));
app.use('/api', (_req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan.' }));
app.use(errorHandler);

export default app;
