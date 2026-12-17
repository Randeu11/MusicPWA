const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function parseTrackIds(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (e) { return []; }
  }
  return [];
}

function rowToPlaylist(row) {
  return {
    id: row.id,
    name: row.name,
    trackIds: parseTrackIds(row.track_ids),
    createdAt: row.created_at !== null ? Number(row.created_at) : null
  };
}

router.get('/', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM playlists WHERE user_id = ? ORDER BY created_at ASC', [req.userId]);
    res.json({ playlists: rows.map(rowToPlaylist) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudieron obtener las playlists' });
  }
});

// Crea o actualiza (upsert) una playlist completa: id, name, trackIds, createdAt
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const { name, trackIds, createdAt } = req.body;
    if (!name) return res.status(400).json({ error: 'Falta el nombre de la playlist' });

    await pool.query(
      `INSERT INTO playlists (id, user_id, name, track_ids, created_at)
       VALUES (?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name), track_ids = VALUES(track_ids)`,
      [req.params.id, req.userId, name, JSON.stringify(trackIds || []), createdAt || Date.now()]
    );

    const [rows] = await pool.query('SELECT * FROM playlists WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
    res.json({ playlist: rowToPlaylist(rows[0]) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo guardar la playlist' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM playlists WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo borrar la playlist' });
  }
});

module.exports = router;
