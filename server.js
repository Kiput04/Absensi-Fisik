import express from 'express';
import { PORT, PUBLIC_DIR } from './src/config.js';
import './src/db.js';
import { attachUser, errorHandler } from './src/middleware.js';
import authRoutes from './src/routes/auth.js';
import userRoutes from './src/routes/users.js';
import sessionRoutes from './src/routes/sessions.js';
import attendanceRoutes from './src/routes/attendance.js';
import proofRoutes from './src/routes/proofs.js';

const app = express();

if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Aplikasi absensi berjalan di http://localhost:${PORT}`);
});
