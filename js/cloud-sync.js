/**
 * cloud-sync.js
 * Gestiona la autenticación (JWT propio) y la sincronización de
 * canciones/playlists contra la API propia que corre en tu servidor
 * (Node.js + MySQL, sin depender de ningún servicio externo).
 *
 * Interfaz estable (isLoggedIn, uploadTrack, fetchRemoteTracks, etc.) para
 * que el resto de la app (library.js, playlists.js, app.js) no necesite
 * cambios si en el futuro cambia el backend.
 */

const TOKEN_KEY = 'randeumusic_token';

const CloudSync = {
  currentUser: null,
  _authListeners: [],
  _token: null,

  init() {
    this._token = localStorage.getItem(TOKEN_KEY);
    if (!this._token) {
      this.currentUser = null;
      this._authListeners.forEach((cb) => cb(null));
      return;
    }

    // Valida el token contra el servidor antes de dar la sesión por buena.
    this._request('/auth/me', { method: 'GET' })
      .then((data) => {
        this.currentUser = data.user;
        this._authListeners.forEach((cb) => cb(this.currentUser));
      })
      .catch(() => {
        this._clearSession();
        this._authListeners.forEach((cb) => cb(null));
      });
  },

  onAuthChange(cb) {
    this._authListeners.push(cb);
  },

  isLoggedIn() {
    return !!this.currentUser;
  },

  uid() {
    return this.currentUser ? this.currentUser.id : null;
  },

  _clearSession() {
    this._token = null;
    this.currentUser = null;
    localStorage.removeItem(TOKEN_KEY);
  },

  _setSession(token, user) {
    this._token = token;
    this.currentUser = user;
    localStorage.setItem(TOKEN_KEY, token);
  },

  async _request(path, { method = 'GET', body, isFormData = false } = {}) {
    const headers = {};
    if (this._token) headers['Authorization'] = `Bearer ${this._token}`;
    if (!isFormData) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${window.API_BASE}${path}`, {
      method,
      headers,
      body: body ? (isFormData ? body : JSON.stringify(body)) : undefined
    });

    let data = null;
    try { data = await res.json(); } catch (e) { /* respuesta vacía */ }

    if (!res.ok) {
      const err = new Error((data && data.error) || `Error HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  },

  async signUp(email, password) {
    const data = await this._request('/auth/signup', { method: 'POST', body: { email, password } });
    this._setSession(data.token, data.user);
    this._authListeners.forEach((cb) => cb(this.currentUser));
    return data.user;
  },

  async signIn(email, password) {
    const data = await this._request('/auth/login', { method: 'POST', body: { email, password } });
    this._setSession(data.token, data.user);
    this._authListeners.forEach((cb) => cb(this.currentUser));
    return data.user;
  },

  async signOut() {
    this._clearSession();
    this._authListeners.forEach((cb) => cb(null));
  },

  /**
   * Sube el audio (y la portada si existe) a tu servidor y guarda los
   * metadatos en PostgreSQL. Devuelve las URLs para fusionarlas con el
   * registro local (audioURL, coverURL).
   */
  async uploadTrack(track) {
    if (!this.isLoggedIn()) throw new Error('No hay sesión activa');

    const form = new FormData();
    form.append('id', track.id);
    form.append('title', track.title);
    form.append('artist', track.artist || '');
    form.append('album', track.album || '');
    form.append('duration', track.duration || 0);
    form.append('addedAt', track.addedAt || Date.now());
    form.append('audio', track.blob, track.blob.name || `${track.id}.mp3`);

    if (track.cover) {
      try {
        const coverBlob = await (await fetch(track.cover)).blob();
        form.append('cover', coverBlob, `${track.id}.jpg`);
      } catch (e) {
        // Si falla la conversión de portada, seguimos sin ella (no bloqueante).
      }
    }

    const data = await this._request('/tracks', { method: 'POST', body: form, isFormData: true });
    return { audioURL: data.track.audio_url, coverURL: data.track.cover };
  },

  async fetchRemoteTracks() {
    if (!this.isLoggedIn()) return [];
    try {
      const data = await this._request('/tracks', { method: 'GET' });
      return data.tracks.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        duration: t.duration,
        cover: t.cover || null,
        remoteAudioURL: t.audio_url,
        blob: null,
        synced: true,
        addedAt: t.added_at
      }));
    } catch (e) {
      console.warn('No se pudieron cargar las pistas del servidor:', e);
      return [];
    }
  },

  async deleteRemoteTrack(id) {
    if (!this.isLoggedIn()) return;
    try {
      await this._request(`/tracks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch (e) {
      console.warn('No se pudo borrar la pista remota:', e);
    }
  },

  async syncPlaylist(playlist) {
    if (!this.isLoggedIn()) return;
    try {
      await this._request(`/playlists/${encodeURIComponent(playlist.id)}`, {
        method: 'PUT',
        body: { name: playlist.name, trackIds: playlist.trackIds, createdAt: playlist.createdAt }
      });
    } catch (e) {
      console.warn('No se pudo sincronizar la playlist:', e);
    }
  },

  async fetchRemotePlaylists() {
    if (!this.isLoggedIn()) return [];
    try {
      const data = await this._request('/playlists', { method: 'GET' });
      return data.playlists.map((p) => ({
        id: p.id,
        name: p.name,
        trackIds: p.trackIds || [],
        createdAt: p.createdAt,
        synced: true
      }));
    } catch (e) {
      console.warn('No se pudieron cargar las playlists del servidor:', e);
      return [];
    }
  },

  async deleteRemotePlaylist(id) {
    if (!this.isLoggedIn()) return;
    try {
      await this._request(`/playlists/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch (e) {
      console.warn('No se pudo borrar la playlist remota:', e);
    }
  }
};

window.CloudSync = CloudSync;
