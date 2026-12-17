const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads');

// Guarda cada archivo en /uploads/<userId>/<trackId>-audio.<ext> o -cover.<ext>
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOADS_DIR, req.userId);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const trackId = req.body.id || 'track-' + Date.now();
    const ext = (file.originalname.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const kind = file.fieldname === 'cover' ? 'cover' : 'audio';
    cb(null, `${trackId}-${kind}.${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 } // 100 MB por archivo, ajustable
});

function toPublicUrl(req, relPath) {
  if (!relPath) return null;
  return `${req.protocol}://${req.get('host')}/uploads/${relPath}`;
}

function rowToTrack(req, row) {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    album: row.album,
    duration: Number(row.duration) || 0,
    cover: toPublicUrl(req, row.cover_path),
    audio_url: toPublicUrl(req, row.audio_path),
    added_at: row.added_at !== null ? Number(row.added_at) : null
  };
}

router.get('/', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM tracks WHERE user_id = ? ORDER BY title ASC', [req.userId]);
    res.json({ tracks: rows.map((r) => rowToTrack(req, r)) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudieron obtener las canciones' });
  }
});

router.post('/', requireAuth, upload.fields([{ name: 'audio', maxCount: 1 }, { name: 'cover', maxCount: 1 }]), async (req, res) => {
  try {
    const { id, title, artist, album, duration, addedAt } = req.body;
    if (!id || !title || !req.files?.audio?.[0]) {
      return res.status(400).json({ error: 'Faltan campos obligatorios (id, title, audio)' });
    }

    const audioFile = req.files.audio[0];
    const coverFile = req.files.cover?.[0];

    const audioPath = `${req.userId}/${audioFile.filename}`;
    const coverPath = coverFile ? `${req.userId}/${coverFile.filename}` : null;

    await pool.query(
      `INSERT INTO tracks (id, user_id, title, artist, album, duration, cover_path, audio_path, added_at)
       VALUES (?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         title = VALUES(title), artist = VALUES(artist), album = VALUES(album),
         duration = VALUES(duration), cover_path = VALUES(cover_path),
         audio_path = VALUES(audio_path), added_at = VALUES(added_at)`,
      [id, req.userId, title, artist || 'Artista desconocido', album || '', duration || 0, coverPath, audioPath, addedAt || Date.now()]
    );

    const [rows] = await pool.query('SELECT * FROM tracks WHERE id = ? AND user_id = ?', [id, req.userId]);
    res.json({ track: rowToTrack(req, rows[0]) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo guardar la canción' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM tracks WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Canción no encontrada' });

    const row = rows[0];
    await pool.query('DELETE FROM tracks WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);

    // Borra los archivos físicos (best-effort, no bloqueante si falla)
    for (const relPath of [row.audio_path, row.cover_path]) {
      if (!relPath) continue;
      const fullPath = path.join(UPLOADS_DIR, relPath);
      fs.unlink(fullPath, () => {});
    }

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo borrar la canción' });
  }
});

module.exports = router;
