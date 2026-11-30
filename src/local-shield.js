/**
 * Proteksi request lokal (pengganti Arcjet Shield + bot detection).
 * Berjalan di memori process, tanpa akun/API key, tapi tetap bisa di-upgrade
 * ke Arcjet later dengan menambah ARCJET_KEY bila tersedia.
 */

// Pola yang umum dipakai SQL injection, XSS, dan path traversal.
const SUSPICIOUS = [
  /(?:\bunion\b\s+\bselect\b|\bselect\b[\s\S]*\bfrom\b\s+information_schema|\bor\b\s+\d+\s*=\s*\d+|;\s*(?:drop|update|delete)\b)/i,
  /<script\b|javascript:|onerror\s*=|onload\s*=|%3cscript/i,
  /(?:\.\.\/|\.\.%2f|%2e%2e[/\\]|\.\.[\\/]|\/etc\/passwd|wp-config\.php|\.env\b)/i,
];

// Mobile native memakai OkHttp/axios/undici, jadi tidak boleh ikut diblokir.
const AUTOMATED_UA = /^(?:curl|wget|python-requests|python-urllib|scrapy|httpie)/i;
const MOBILE_UA = /(?:android|iphone|ipad|ios|absensifisik|dart\/|flutter)/i;

/** Periksa bagian request yang tidak memakai body (body sudah divalidasi rute). */
export function suspiciousRequest(req) {
  const target = `${req.originalUrl || req.url || ''} ${JSON.stringify(req.query || {})} ${req.get('referer') || ''}`;
  return SUSPICIOUS.some((pattern) => pattern.test(target));
}

/** Bot yang jelas otomatis dan bukan aplikasi mobile native. */
export function isAutomated(req) {
  const ua = String(req.get('user-agent') || '');
  if (!ua) return false; // native app boleh tanpa UA standar
  if (MOBILE_UA.test(ua)) return false;
  return AUTOMATED_UA.test(ua);
}

/** IP klien: percaya X-Forwarded-For hanya bila app set trust proxy. */
export function clientKey(req) {
  const forwarded = req.app?.get('trust proxy') ? String(req.get('x-forwarded-for') || '').split(',')[0].trim() : '';
  return forwarded || req.ip || req.socket.remoteAddress || '-';
}

/** Rate limiter per IP/kunci dengan pembersihan otomatis. */
export function createLimiter({ max, windowMs, key = clientKey, message = 'Terlalu banyak permintaan. Coba lagi sebentar.' }) {
  const hits = new Map();
  return function limiter(req, res, next) {
    const id = key(req);
    const now = Date.now();
    const recent = (hits.get(id) || []).filter((time) => now - time < windowMs);
    if (recent.length >= max) return res.status(429).json({ message });
    recent.push(now);
    hits.set(id, recent);
    if (hits.size > 10000) {
      for (const [k, times] of hits) {
        if (!times.length || now - times[times.length - 1] >= windowMs) hits.delete(k);
      }
    }
    next();
  };
}

/** Middleware WAF + bot ringan. */
export function localShield(req, res, next) {
  if (req.path === '/api/health') return next();
  if (suspiciousRequest(req)) {
    return res.status(403).json({ message: 'Permintaan ditolak karena pola mencurigakan.' });
  }
  if (isAutomated(req)) {
    return res.status(403).json({ message: 'Permintaan otomatis tidak diizinkan.' });
  }
  next();
}
