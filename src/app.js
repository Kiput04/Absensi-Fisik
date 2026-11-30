import express from 'express';
import { PUBLIC_DIR } from './config.js';
import './db.js';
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
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(attachUser);

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/proofs', proofRoutes);

app.use(express.static(PUBLIC_DIR));
app.use('/api', (_req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan.' }));
app.use(errorHandler);

export default app;
