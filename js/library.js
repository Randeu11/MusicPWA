/**
 * library.js
 * Selección de carpeta/archivos locales (MP3, WAV, FLAC), lectura de etiquetas ID3
 * (título, artista, álbum, portada embebida) con jsmediatags, y guardado en IndexedDB.
 */

const SUPPORTED_EXT = ['mp3', 'wav', 'flac', 'm4a', 'ogg'];

const Library = {
  tracks: [], // cache en memoria: { id, title, artist, album, cover(dataURL|null), duration, blob }

  async init() {
    this.tracks = await DB.getAllTracks();
    await this.mergeRemote();
    this.tracks.sort((a, b) => a.title.localeCompare(b.title, 'es'));
    return this.tracks;
  },

  /** Trae las pistas guardadas en la nube (otros dispositivos) y las añade
   *  a la biblioteca local si no existen ya. No descarga el audio hasta
   *  que el usuario le da a reproducir (se transmite desde su URL remota). */
  async mergeRemote() {
    if (!window.CloudSync || !CloudSync.isLoggedIn()) return;
    try {
      const remoteTracks = await CloudSync.fetchRemoteTracks();
      const localIds = new Set(this.tracks.map((t) => t.id));
      remoteTracks.forEach((rt) => {
        if (!localIds.has(rt.id)) this.tracks.push(rt);
      });
    } catch (e) {
      console.warn('No se pudieron cargar las pistas de la nube:', e);
    }
  },

  isSupportedFile(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    return SUPPORTED_EXT.includes(ext) || file.type.startsWith('audio/');
  },

  /**
   * Lee metadatos ID3 (título, artista, álbum, portada) usando jsmediatags.
   * Si falla o no existen, usa valores de respaldo derivados del nombre de archivo.
   */
  readTags(file) {
    return new Promise((resolve) => {
      const fallback = () => {
        const base = file.name.replace(/\.[^/.]+$/, '');
        resolve({ title: base, artist: 'Artista desconocido', album: '', cover: null });
      };

      if (typeof jsmediatags === 'undefined') {
        fallback();
        return;
      }

      try {
        jsmediatags.read(file, {
          onSuccess: (tag) => {
            const tags = tag.tags || {};
            let cover = null;
            if (tags.picture) {
              const { data, format } = tags.picture;
              try {
                let base64 = '';
                const chunk = 8192;
                for (let i = 0; i < data.length; i += chunk) {
                  base64 += String.fromCharCode.apply(null, data.slice(i, i + chunk));
                }
                cover = `data:${format};base64,${btoa(base64)}`;
              } catch (e) {
                cover = null;
              }
            }
            resolve({
              title: (tags.title && tags.title.trim()) || file.name.replace(/\.[^/.]+$/, ''),
              artist: (tags.artist && tags.artist.trim()) || 'Artista desconocido',
              album: (tags.album && tags.album.trim()) || '',
              cover
            });
          },
          onError: fallback
        });
      } catch (e) {
        fallback();
      }
    });
  },

  getAudioDuration(file) {
    return new Promise((resolve) => {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const url = URL.createObjectURL(file);
      audio.src = url;
      audio.onloadedmetadata = () => {
        resolve(isFinite(audio.duration) ? audio.duration : 0);
        URL.revokeObjectURL(url);
      };
      audio.onerror = () => {
        resolve(0);
        URL.revokeObjectURL(url);
      };
    });
  },

  /**
   * Importa una lista de archivos: lee tags + duración, guarda en IndexedDB
   * y, si hay sesión activa, sube el audio y la portada a tu servidor para que
   * estén disponibles en el resto de tus dispositivos. onProgress(current, total)
   * reporta avance, y onSyncProgress(current, total) el estado de subida a la nube.
   */
  async importFiles(fileList, onProgress, onSyncProgress) {
    const files = Array.from(fileList).filter((f) => this.isSupportedFile(f));
    const added = [];
    const loggedIn = window.CloudSync && CloudSync.isLoggedIn();

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const [tags, duration] = await Promise.all([this.readTags(file), this.getAudioDuration(file)]);
      const track = {
        id: DB.uid(),
        title: tags.title,
        artist: tags.artist,
        album: tags.album,
        cover: tags.cover,
        duration,
        blob: file,
        addedAt: Date.now(),
        synced: false
      };
      await DB.addTrack(track);
      this.tracks.push(track);
      added.push(track);
      if (onProgress) onProgress(i + 1, files.length, track);
    }
    this.tracks.sort((a, b) => a.title.localeCompare(b.title, 'es'));

    if (loggedIn) {
      this._syncTracksToCloud(added, onSyncProgress);
    }
    return added;
  },

  /** Sube en segundo plano las pistas recién importadas a tu servidor. */
  async _syncTracksToCloud(tracks, onSyncProgress) {
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      try {
        const { audioURL, coverURL } = await CloudSync.uploadTrack(track);
        track.synced = true;
        track.remoteAudioURL = audioURL;
        if (coverURL) track.cover = coverURL;
        await DB.addTrack(track);
      } catch (e) {
        console.warn('No se pudo sincronizar la pista con la nube:', track.title, e);
      }
      if (onSyncProgress) onSyncProgress(i + 1, tracks.length);
    }
  },

  getById(id) {
    return this.tracks.find((t) => t.id === id);
  },

  async removeTrack(id) {
    const track = this.getById(id);
    await DB.deleteTrack(id);
    this.tracks = this.tracks.filter((t) => t.id !== id);
    if (track && track.synced && window.CloudSync && CloudSync.isLoggedIn()) {
      CloudSync.deleteRemoteTrack(id);
    }
  },

  async clearAll() {
    await DB.clearTracks();
    this.tracks = [];
  }
};

window.Library = Library;
