/**
 * db.js
 * Capa de persistencia local con IndexedDB.
 * Guarda los blobs de audio + metadatos (ID3) y las playlists,
 * para que la biblioteca sobreviva a recargas y funcione offline como PWA instalada.
 */
const DB_NAME = 'MusicPWA_DB';
const DB_VERSION = 1;
const STORE_TRACKS = 'tracks';
const STORE_PLAYLISTS = 'playlists';

let dbInstance = null;

function openDB() {
  if (dbInstance) return Promise.resolve(dbInstance);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_TRACKS)) {
        const trackStore = db.createObjectStore(STORE_TRACKS, { keyPath: 'id' });
        trackStore.createIndex('title', 'title', { unique: false });
        trackStore.createIndex('artist', 'artist', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) {
        db.createObjectStore(STORE_PLAYLISTS, { keyPath: 'id' });
      }
    };

    req.onsuccess = (event) => {
      dbInstance = event.target.result;
      resolve(dbInstance);
    };
    req.onerror = (event) => reject(event.target.error);
  });
}

function tx(storeName, mode) {
  return openDB().then((db) => db.transaction(storeName, mode).objectStore(storeName));
}

function uid() {
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
}

const DB = {
  uid,

  async addTrack(track) {
    const store = await tx(STORE_TRACKS, 'readwrite');
    return new Promise((resolve, reject) => {
      const req = store.put(track);
      req.onsuccess = () => resolve(track);
      req.onerror = (e) => reject(e.target.error);
    });
  },

  async getAllTracks() {
    const store = await tx(STORE_TRACKS, 'readonly');
    return new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = (e) => reject(e.target.error);
    });
  },

  async deleteTrack(id) {
    const store = await tx(STORE_TRACKS, 'readwrite');
    return new Promise((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = (e) => reject(e.target.error);
    });
  },

  async clearTracks() {
    const store = await tx(STORE_TRACKS, 'readwrite');
    return new Promise((resolve, reject) => {
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = (e) => reject(e.target.error);
    });
  },

  async savePlaylist(playlist) {
    const store = await tx(STORE_PLAYLISTS, 'readwrite');
    return new Promise((resolve, reject) => {
      const req = store.put(playlist);
      req.onsuccess = () => resolve(playlist);
      req.onerror = (e) => reject(e.target.error);
    });
  },

  async getAllPlaylists() {
    const store = await tx(STORE_PLAYLISTS, 'readonly');
    return new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = (e) => reject(e.target.error);
    });
  },

  async deletePlaylist(id) {
    const store = await tx(STORE_PLAYLISTS, 'readwrite');
    return new Promise((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = (e) => reject(e.target.error);
    });
  }
};

window.DB = DB;
