/**
 * playlists.js
 * Crear, renombrar, eliminar playlists y gestionar sus canciones.
 * Cada playlist guarda solo los IDs de las pistas (referencia a Library.tracks).
 * Si hay sesión activa en Supabase, cada cambio se sincroniza en la nube
 * para que la misma playlist aparezca en todos tus dispositivos.
 */

const Playlists = {
  items: [], // { id, name, trackIds: [], createdAt, synced }

  async init() {
    this.items = await DB.getAllPlaylists();
    await this.mergeRemote();
    this.items.sort((a, b) => a.createdAt - b.createdAt);
    return this.items;
  },

  async mergeRemote() {
    if (!window.CloudSync || !CloudSync.isLoggedIn()) return;
    try {
      const remote = await CloudSync.fetchRemotePlaylists();
      remote.forEach((rp) => {
        const local = this.items.find((p) => p.id === rp.id);
        if (!local) {
          this.items.push(rp);
          DB.savePlaylist(rp);
        } else if ((rp.trackIds || []).length !== (local.trackIds || []).length) {
          // La versión remota tiene más/menos canciones que la copia local: se actualiza.
          local.name = rp.name;
          local.trackIds = rp.trackIds;
          local.synced = true;
          DB.savePlaylist(local);
        }
      });
    } catch (e) {
      console.warn('No se pudieron cargar las playlists de la nube:', e);
    }
  },

  _cloudEnabled() {
    return window.CloudSync && CloudSync.isLoggedIn();
  },

  async create(name) {
    const playlist = {
      id: DB.uid(),
      name: name.trim() || 'Nueva playlist',
      trackIds: [],
      createdAt: Date.now(),
      synced: false
    };
    await DB.savePlaylist(playlist);
    this.items.push(playlist);
    if (this._cloudEnabled()) {
      playlist.synced = true;
      await CloudSync.syncPlaylist(playlist);
      await DB.savePlaylist(playlist);
    }
    return playlist;
  },

  async rename(id, newName) {
    const pl = this.getById(id);
    if (!pl || !newName.trim()) return;
    pl.name = newName.trim();
    await DB.savePlaylist(pl);
    if (this._cloudEnabled()) await CloudSync.syncPlaylist(pl);
  },

  async remove(id) {
    await DB.deletePlaylist(id);
    this.items = this.items.filter((p) => p.id !== id);
    if (this._cloudEnabled()) await CloudSync.deleteRemotePlaylist(id);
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
      if (this._cloudEnabled()) await CloudSync.syncPlaylist(pl);
    }
  },

  async removeTrack(playlistId, trackId) {
    const pl = this.getById(playlistId);
    if (!pl) return;
    pl.trackIds = pl.trackIds.filter((id) => id !== trackId);
    await DB.savePlaylist(pl);
    if (this._cloudEnabled()) await CloudSync.syncPlaylist(pl);
  },

  getTracks(playlistId) {
    const pl = this.getById(playlistId);
    if (!pl) return [];
    return pl.trackIds.map((id) => Library.getById(id)).filter(Boolean);
  }
};

window.Playlists = Playlists;
