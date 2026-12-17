/**
 * cloud-sync.js
 * Gestiona la autenticación y la sincronización de canciones/playlists con
 * Supabase (tabla "tracks"/"playlists" en Postgres para metadatos, y los
 * buckets "music-audio"/"music-covers" en Storage para los archivos reales).
 * Cuando el usuario inicia sesión con el mismo correo en cualquier
 * dispositivo, ve la misma biblioteca y playlists.
 *
 * Expone una API estable (isLoggedIn, uploadTrack, fetchRemoteTracks, etc.)
 * así que el resto de la app (library.js, playlists.js, app.js) no necesita
 * cambios.
 */

const CloudSync = {
  currentUser: null,
  _authListeners: [],

  init() {
    // Comprueba si ya existe una sesión persistida (localStorage) antes de
    // suscribirse a cambios futuros, para no perder el primer estado.
    sb.auth.getSession().then(({ data }) => {
      this.currentUser = data.session ? data.session.user : null;
      this._authListeners.forEach((cb) => cb(this.currentUser));
    });

    sb.auth.onAuthStateChange((_event, session) => {
      this.currentUser = session ? session.user : null;
      this._authListeners.forEach((cb) => cb(this.currentUser));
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

  async signUp(email, password) {
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) throw error;
    return data.user;
  },

  async signIn(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data.user;
  },

  async signOut() {
    await sb.auth.signOut();
  },

  /**
   * Sube el audio (y la portada si existe) al Storage de Supabase y guarda
   * los metadatos en la tabla "tracks". Devuelve las URLs públicas para
   * fusionarlas con el registro local (audioURL, coverURL).
   */
  async uploadTrack(track) {
    const uid = this.uid();
    if (!uid) throw new Error('No hay sesión activa');

    const ext = (track.blob.name || 'audio').split('.').pop().toLowerCase();
    const audioPath = `${uid}/${track.id}.${ext}`;
    const { error: audioErr } = await sb.storage
      .from('music-audio')
      .upload(audioPath, track.blob, {
        contentType: track.blob.type || 'audio/mpeg',
        upsert: true
      });
    if (audioErr) throw audioErr;
    const { data: audioData } = sb.storage.from('music-audio').getPublicUrl(audioPath);
    const audioURL = audioData.publicUrl;

    let coverURL = null;
    if (track.cover) {
      try {
        const coverBlob = await (await fetch(track.cover)).blob();
        const coverPath = `${uid}/${track.id}.jpg`;
        const { error: coverErr } = await sb.storage
          .from('music-covers')
          .upload(coverPath, coverBlob, {
            contentType: coverBlob.type || 'image/jpeg',
            upsert: true
          });
        if (!coverErr) {
          const { data: coverData } = sb.storage.from('music-covers').getPublicUrl(coverPath);
          coverURL = coverData.publicUrl;
        }
      } catch (e) {
        coverURL = null;
      }
    }

    const { error: dbErr } = await sb.from('tracks').upsert({
      id: track.id,
      user_id: uid,
      title: track.title,
      artist: track.artist,
      album: track.album || '',
      duration: track.duration || 0,
      cover_url: coverURL,
      audio_url: audioURL,
      added_at: track.addedAt || Date.now()
    });
    if (dbErr) throw dbErr;

    return { audioURL, coverURL };
  },

  async fetchRemoteTracks() {
    if (!this.isLoggedIn()) return [];
    const { data, error } = await sb.from('tracks').select('*').eq('user_id', this.uid());
    if (error) {
      console.warn('No se pudieron cargar las pistas de la nube:', error);
      return [];
    }
    return data.map((d) => ({
      id: d.id,
      title: d.title,
      artist: d.artist,
      album: d.album,
      duration: d.duration,
      cover: d.cover_url || null,
      remoteAudioURL: d.audio_url,
      blob: null,
      synced: true,
      addedAt: d.added_at
    }));
  },

  async deleteRemoteTrack(id) {
    if (!this.isLoggedIn()) return;
    const uid = this.uid();
    try {
      await sb.from('tracks').delete().eq('id', id).eq('user_id', uid);
      // Best-effort: limpia también los archivos en Storage (no bloqueante).
      sb.storage.from('music-audio').list(uid).then(({ data }) => {
        if (!data) return;
        const matches = data.filter((f) => f.name.startsWith(id + '.')).map((f) => `${uid}/${f.name}`);
        if (matches.length) sb.storage.from('music-audio').remove(matches);
      }).catch(() => {});
      sb.storage.from('music-covers').remove([`${uid}/${id}.jpg`]).catch(() => {});
    } catch (e) {
      console.warn('No se pudo borrar la pista remota:', e);
    }
  },

  async syncPlaylist(playlist) {
    if (!this.isLoggedIn()) return;
    const { error } = await sb.from('playlists').upsert({
      id: playlist.id,
      user_id: this.uid(),
      name: playlist.name,
      track_ids: playlist.trackIds,
      created_at: playlist.createdAt
    });
    if (error) console.warn('No se pudo sincronizar la playlist:', error);
  },

  async fetchRemotePlaylists() {
    if (!this.isLoggedIn()) return [];
    const { data, error } = await sb.from('playlists').select('*').eq('user_id', this.uid());
    if (error) {
      console.warn('No se pudieron cargar las playlists de la nube:', error);
      return [];
    }
    return data.map((d) => ({
      id: d.id,
      name: d.name,
      trackIds: d.track_ids || [],
      createdAt: d.created_at,
      synced: true
    }));
  },

  async deleteRemotePlaylist(id) {
    if (!this.isLoggedIn()) return;
    const { error } = await sb.from('playlists').delete().eq('id', id).eq('user_id', this.uid());
    if (error) console.warn('No se pudo borrar la playlist remota:', error);
  }
};

window.CloudSync = CloudSync;
