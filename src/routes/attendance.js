import { Router } from 'express';
import { one, isAdmin } from '../db.js';
import { requireAuth } from '../middleware.js';
import { summaryFor, isMyChild } from '../helpers.js';

const router = Router();

router.get('/me/summary', requireAuth, async (req, res) => {
  if (req.user.role !== 'anggota') {
    return res.status(403).json({ message: 'Ringkasan ini hanya untuk anggota.' });
  }
  res.json({ summary: await summaryFor(req.user.id) });
});

router.get('/members/:id/summary', requireAuth, async (req, res) => {
  const memberId = Number(req.params.id);
  const member = await one("SELECT id, full_name FROM users WHERE id = ? AND role = 'anggota'", memberId);
  if (!member) return res.status(404).json({ message: 'Anggota tidak ditemukan.' });

  const allowed =
    isAdmin(req.user) ||
    (req.user.role === 'pembina' && (await isMyChild(req.user, memberId))) ||
    (req.user.role === 'anggota' && req.user.id === memberId);
  if (!allowed) return res.status(403).json({ message: 'Akses ditolak.' });

  res.json({ member, summary: await summaryFor(memberId) });
});

export default router;
