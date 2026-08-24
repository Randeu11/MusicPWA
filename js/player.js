/**
 * player.js
 * Motor de reproducción sobre HTMLAudioElement (compatible con streaming de Blobs
 * grandes en iOS Safari, a diferencia de decodificar todo con Web Audio API),
 * más integración con la Media Session API para controles en pantalla de bloqueo
 * y notificaciones (funcional al instalar la app como PWA en iOS).
 */

const DEFAULT_COVER = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <rect width="200" height="200" fill="#1a1a1d"/>
  <g fill="#3a3a3f">
    <circle cx="100" cy="100" r="46"/>
    <circle cx="100" cy="100" r="10" fill="#1a1a1d"/>
  </g>
</svg>`);

const Player = {
  audio: new Audio(),
  queue: [],          // array de track objects, orden de reproducción actual
  originalQueue: [],  // orden original antes de shuffle
  currentIndex: -1,
  isShuffle: false,
  isRepeat: false,    // repetir la cola completa al llegar al final
  listeners: {},       // eventos internos: play, pause, trackchange, timeupdate, ended

  init() {
    this.audio.preload = 'metadata';
    this.audio.addEventListener('timeupdate', () => {
      this._emit('timeupdate', { currentTime: this.audio.currentTime, duration: this.audio.duration });
      this._updatePositionState();
    });
    this.audio.addEventListener('play', () => { this._emit('play'); this._updateMediaSessionState('playing'); });
    this.audio.addEventListener('pause', () => { this._emit('pause'); this._updateMediaSessionState('paused'); });
    this.audio.addEventListener('ended', () => this.next(true));
    this.audio.addEventListener('loadedmetadata', () => this._updatePositionState());

    this._setupMediaSession();
  },

  on(event, cb) {
    (this.listeners[event] = this.listeners[event] || []).push(cb);
  },
  _emit(event, payload) {
    (this.listeners[event] || []).forEach((cb) => cb(payload));
  },

  /** Carga una cola de canciones y comienza a reproducir desde startIndex */
  loadQueue(tracks, startIndex = 0) {
    this.originalQueue = [...tracks];
    this.queue = this.isShuffle ? this._shuffleArray([...tracks]) : [...tracks];
    const startTrack = tracks[startIndex];
    const idx = this.queue.findIndex((t) => t.id === startTrack.id);
    this.currentIndex = idx >= 0 ? idx : 0;
    this._loadCurrent(true);
  },

  _shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  },

  toggleShuffle() {
    this.isShuffle = !this.isShuffle;
    const current = this.queue[this.currentIndex];
    if (this.isShuffle) {
      this.queue = this._shuffleArray([...this.originalQueue]);
    } else {
      this.queue = [...this.originalQueue];
    }
    if (current) this.currentIndex = this.queue.findIndex((t) => t.id === current.id);
    this._emit('shufflechange', this.isShuffle);
  },

  toggleRepeat() {
    this.isRepeat = !this.isRepeat;
    this._emit('repeatchange', this.isRepeat);
  },

  _loadCurrent(autoplay) {
    const track = this.queue[this.currentIndex];
    if (!track) return;
    if (this._currentUrl) {
      URL.revokeObjectURL(this._currentUrl);
      this._currentUrl = null;
    }
    if (track.blob) {
      // Pista disponible localmente (importada u ofrecida en este dispositivo).
      this._currentUrl = URL.createObjectURL(track.blob);
      this.audio.src = this._currentUrl;
    } else if (track.remoteAudioURL) {
      // Pista sincronizada desde otro dispositivo: se transmite directamente
      // desde Supabase Storage (soporta seek/streaming por HTTP range).
      this.audio.src = track.remoteAudioURL;
    } else {
      return;
    }
    if (autoplay) {
      this.audio.play().catch(() => {});
    }
    this._emit('trackchange', track);
    this._updateMediaSessionMetadata(track);
  },

  playTrackById(id, listContext) {
    const list = listContext || this.originalQueue;
    const idx = list.findIndex((t) => t.id === id);
    if (idx === -1) return;
    this.loadQueue(list, idx);
  },

  play() {
    this.audio.play().catch(() => {});
  },
  pause() {
    this.audio.pause();
  },
  togglePlay() {
    if (this.audio.paused) this.play();
    else this.pause();
  },
  isPlaying() {
    return !this.audio.paused && !this.audio.ended;
  },

  next(fromEnded = false) {
    if (this.queue.length === 0) return;
    if (this.currentIndex < this.queue.length - 1) {
      this.currentIndex++;
      this._loadCurrent(true);
    } else if (this.isRepeat) {
      this.currentIndex = 0;
      this._loadCurrent(true);
    } else if (fromEnded) {
      this._emit('queueended');
    }
  },

  previous() {
    if (this.queue.length === 0) return;
    // Si llevamos más de 3s reproducidos, reinicia la pista actual (comportamiento estándar)
    if (this.audio.currentTime > 3) {
      this.audio.currentTime = 0;
      return;
    }
    if (this.currentIndex > 0) {
      this.currentIndex--;
      this._loadCurrent(true);
    } else {
      this.audio.currentTime = 0;
    }
  },

  seekTo(seconds) {
    if (isFinite(seconds)) this.audio.currentTime = seconds;
  },

  seekRelative(deltaSeconds) {
    this.seekTo(this.audio.currentTime + deltaSeconds);
  },

  setVolume(v) {
    this.audio.volume = Math.min(1, Math.max(0, v));
  },

  getCurrentTrack() {
    return this.queue[this.currentIndex] || null;
  },

  /* ---------------- Media Session API ---------------- */
  _setupMediaSession() {
    if (!('mediaSession' in navigator)) return;

    navigator.mediaSession.setActionHandler('play', () => this.play());
    navigator.mediaSession.setActionHandler('pause', () => this.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => this.previous());
    navigator.mediaSession.setActionHandler('nexttrack', () => this.next());

    try {
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        this.seekRelative(-(details.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        this.seekRelative(details.seekOffset || 10);
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.fastSeek && 'fastSeek' in this.audio) {
          this.audio.fastSeek(details.seekTime);
          return;
        }
        this.seekTo(details.seekTime);
      });
    } catch (e) {
      // Algunas acciones pueden no estar soportadas en Safari; se ignoran de forma segura.
    }

    try {
      navigator.mediaSession.setActionHandler('stop', () => this.pause());
    } catch (e) {}
  },

  _updateMediaSessionMetadata(track) {
    if (!('mediaSession' in navigator)) return;
    const artwork = track.cover
      ? [
          { src: track.cover, sizes: '512x512', type: 'image/png' },
          { src: track.cover, sizes: '256x256', type: 'image/png' },
          { src: track.cover, sizes: '96x96', type: 'image/png' }
        ]
      : [
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }
        ];

    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album || 'Biblioteca local',
      artwork
    });
  },

  _updateMediaSessionState(state) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = state;
  },

  _updatePositionState() {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    const duration = this.audio.duration;
    if (!isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: this.audio.playbackRate,
        position: Math.min(this.audio.currentTime, duration)
      });
    } catch (e) {}
  }
};

window.Player = Player;
window.DEFAULT_COVER = DEFAULT_COVER;
