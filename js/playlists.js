/**
 * playlists.js
 * Crear, renombrar, eliminar playlists y gestionar sus canciones.
 * Cada playlist guarda solo los IDs de las pistas (referencia a Library.tracks).
 */

const Playlists = {
  items: [], // { id, name, trackIds: [], createdAt }

  async init() {
    this.items = await DB.getAllPlaylists();
    this.items.sort((a, b) => a.createdAt - b.createdAt);
    return this.items;
  },

  async create(name) {
    const playlist = {
      id: DB.uid(),
      name: name.trim() || 'Nueva playlist',
      trackIds: [],
      createdAt: Date.now()
    };
    await DB.savePlaylist(playlist);
    this.items.push(playlist);
    return playlist;
  },

  async rename(id, newName) {
    const pl = this.getById(id);
    if (!pl || !newName.trim()) return;
    pl.name = newName.trim();
    await DB.savePlaylist(pl);
  },

  async remove(id) {
    await DB.deletePlaylist(id);
    this.items = this.items.filter((p) => p.id !== id);
  },

  getById(id) {
    return this.items.find((p) => p.id === id);
  },

  async addTrack(playlistId, trackId) {
    const pl = this.getById(playlistId);
    if (!pl) return;
    if (!pl.trackIds.includes(trackId)) {
      pl.trackIds.push(trackId);
      await DB.savePlaylist(pl);
    }
  },

  async removeTrack(playlistId, trackId) {
    const pl = this.getById(playlistId);
    if (!pl) return;
    pl.trackIds = pl.trackIds.filter((id) => id !== trackId);
    await DB.savePlaylist(pl);
  },

  getTracks(playlistId) {
    const pl = this.getById(playlistId);
    if (!pl) return [];
    return pl.trackIds.map((id) => Library.getById(id)).filter(Boolean);
  }
};

window.Playlists = Playlists;
