/**
 * app.js
 * Punto de entrada: conecta Library, Playlists y Player con la interfaz,
 * gestiona la navegación entre vistas, modales, importación de archivos
 * y registro del Service Worker.
 */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const state = {
  currentView: 'library',
  currentPlaylistId: null,
  searchQuery: ''
};

/* ---------------- Utilidades ---------------- */

function formatTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function toast(msg) {
  const container = $('#toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function switchView(view) {
  state.currentView = view;
  $$('.view').forEach((v) => v.classList.remove('active'));
  $$('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === view));
  const target = document.getElementById(`view-${view}`);
  if (target) target.classList.add('active');
}

/* ---------------- Render: Biblioteca ---------------- */

function filteredTracks() {
  const q = state.searchQuery.trim().toLowerCase();
  if (!q) return Library.tracks;
  return Library.tracks.filter(
    (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
  );
}

function trackRowHTML(track, index, playlistId) {
  const cover = track.cover || DEFAULT_COVER;
  const isPlaying = Player.getCurrentTrack() && Player.getCurrentTrack().id === track.id;
  const cloudBadge = track.synced ? '<span class="cloud-badge" title="Sincronizada en la nube"></span>' : '';
  const removeBtn = playlistId
    ? `<button class="track-remove-btn" data-remove="${track.id}" title="Quitar de esta playlist">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>`
    : '';
  return `
    <div class="track-row ${isPlaying ? 'playing' : ''} ${playlistId ? 'track-row-in-playlist' : ''}" data-id="${track.id}">
      <div class="track-idx">
        <span class="track-idx-num">${index + 1}</span>
        <svg class="track-idx-play" viewBox="0 0 24 24"><path d="M8 5v14l11-7Z"/></svg>
      </div>
      <div class="track-main">
        <img class="track-cover" src="${cover}" alt="">
        <div class="track-titles">
          <div class="track-title">${escapeHTML(track.title)}${cloudBadge}</div>
          <div class="track-artist">${escapeHTML(track.artist)}</div>
        </div>
      </div>
      <div class="track-album">${escapeHTML(track.album || '—')}</div>
      <div class="track-duration">${formatTime(track.duration)}</div>
      ${removeBtn}
    </div>
  `;
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function renderLibrary() {
  const tracks = filteredTracks();
  $('#library-subtitle').textContent = `${Library.tracks.length} canción${Library.tracks.length === 1 ? '' : 'es'}`;
  $('#settings-track-count').textContent = `${Library.tracks.length} canción${Library.tracks.length === 1 ? '' : 'es'}`;

  const empty = $('#library-empty');
  const table = $('#library-table');

  if (Library.tracks.length === 0) {
    empty.style.display = 'flex';
    table.style.display = 'none';
    return;
  }
  empty.style.display = 'none';
  table.style.display = 'block';

  $('#library-rows').innerHTML = tracks.map((t, i) => trackRowHTML(t, i)).join('');
  attachTrackRowEvents('#library-rows', tracks);
}

function attachTrackRowEvents(containerSel, list, playlistId) {
  $$(`${containerSel} .track-row`).forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-remove]')) return;
      Player.playTrackById(row.dataset.id, list);
    });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openAddToPlaylistModal(row.dataset.id);
    });
    const removeBtn = row.querySelector('[data-remove]');
    if (removeBtn) {
      removeBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await Playlists.removeTrack(playlistId, row.dataset.id);
        toast('Canción quitada de la playlist.');
        openPlaylistDetail(playlistId);
        renderPlaylists();
      });
    }
  });
}

/* ---------------- Render: Playlists ---------------- */

function playlistCardHTML(pl) {
  const tracks = Playlists.getTracks(pl.id);
  const covers = tracks.slice(0, 4).map((t) => t.cover).filter(Boolean);
  let coverHTML = '';
  if (covers.length > 0) {
    coverHTML = covers.map((c) => `<img src="${c}" alt="">`).join('');
  } else {
    coverHTML = `<div class="pl-cover-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"/></svg></div>`;
  }
  return `
    <button class="pl-card" data-id="${pl.id}">
      <div class="pl-card-cover">${coverHTML}</div>
      <div class="pl-card-name">${escapeHTML(pl.name)}</div>
      <div class="pl-card-count">${tracks.length} canción${tracks.length === 1 ? '' : 'es'}</div>
      <div class="pl-card-play" data-play="${pl.id}">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7Z"/></svg>
      </div>
    </button>
  `;
}

function renderPlaylists() {
  const grid = $('#playlists-grid');
  const empty = $('#playlists-empty');
  if (Playlists.items.length === 0) {
    empty.style.display = 'flex';
    grid.style.display = 'none';
    return;
  }
  empty.style.display = 'none';
  grid.style.display = 'grid';
  grid.innerHTML = Playlists.items.map(playlistCardHTML).join('');

  $$('#playlists-grid .pl-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      const playBtn = e.target.closest('[data-play]');
      const id = card.dataset.id;
      if (playBtn) {
        const tracks = Playlists.getTracks(id);
        if (tracks.length) Player.loadQueue(tracks, 0);
        e.stopPropagation();
        return;
      }
      openPlaylistDetail(id);
    });
  });

  renderSidebarPlaylists();
}

function renderSidebarPlaylists() {
  const el = $('#sidebar-playlist-list');
  el.innerHTML = Playlists.items
    .map(
      (pl) => `
      <button class="playlist-item ${state.currentPlaylistId === pl.id ? 'active' : ''}" data-id="${pl.id}">
        <span class="playlist-dot"></span><span>${escapeHTML(pl.name)}</span>
      </button>`
    )
    .join('');
  $$('#sidebar-playlist-list .playlist-item').forEach((btn) => {
    btn.addEventListener('click', () => openPlaylistDetail(btn.dataset.id));
  });
}

function openPlaylistDetail(id) {
  state.currentPlaylistId = id;
  const pl = Playlists.getById(id);
  if (!pl) return;
  switchView('playlist-detail');
  const tracks = Playlists.getTracks(id);
  $('#pl-detail-name').textContent = pl.name;
  $('#pl-detail-count').textContent = `${tracks.length} canción${tracks.length === 1 ? '' : 'es'}`;

  const empty = $('#pl-detail-empty');
  const table = $('#pl-detail-table');
  if (tracks.length === 0) {
    empty.style.display = 'flex';
    table.style.display = 'none';
  } else {
    empty.style.display = 'none';
    table.style.display = 'block';
    $('#pl-detail-rows').innerHTML = tracks.map((t, i) => trackRowHTML(t, i, id)).join('');
    attachTrackRowEvents('#pl-detail-rows', tracks, id);
  }
  renderSidebarPlaylists();
}

/* ---------------- Reproductor: sincronización UI ---------------- */

function updateNowPlayingUI(track) {
  if (!track) {
    $('#np-title').textContent = 'Ninguna canción';
    $('#np-artist').textContent = '—';
    $('#np-cover').src = DEFAULT_COVER;
    return;
  }
  $('#np-title').textContent = track.title;
  $('#np-artist').textContent = track.artist;
  $('#np-cover').src = track.cover || DEFAULT_COVER;
  document.title = `${track.title} · ${track.artist} — RandeuMusic`;

  // refresca la fila activa en la vista actual
  if (state.currentView === 'library') renderLibrary();
  if (state.currentView === 'playlist-detail') openPlaylistDetail(state.currentPlaylistId);
}

function setPlayIcon(isPlaying) {
  $('#icon-play').style.display = isPlaying ? 'none' : 'block';
  $('#icon-pause').style.display = isPlaying ? 'block' : 'none';
}

let seekDragging = false;

function bindPlayerEvents() {
  Player.on('trackchange', updateNowPlayingUI);
  Player.on('play', () => setPlayIcon(true));
  Player.on('pause', () => setPlayIcon(false));
  Player.on('queueended', () => setPlayIcon(false));
  Player.on('timeupdate', ({ currentTime, duration }) => {
    if (seekDragging) return;
    $('#time-current').textContent = formatTime(currentTime);
    $('#time-duration').textContent = formatTime(duration);
    const pct = duration ? (currentTime / duration) * 100 : 0;
    $('#seek-slider').value = pct;
  });
  Player.on('shufflechange', (on) => $('#btn-shuffle').classList.toggle('active', on));
  Player.on('repeatchange', (on) => $('#btn-repeat').classList.toggle('active', on));

  $('#btn-play').addEventListener('click', () => Player.togglePlay());
  $('#btn-next').addEventListener('click', () => Player.next());
  $('#btn-prev').addEventListener('click', () => Player.previous());
  $('#btn-shuffle').addEventListener('click', () => Player.toggleShuffle());
  $('#btn-repeat').addEventListener('click', () => Player.toggleRepeat());

  const seekSlider = $('#seek-slider');
  seekSlider.addEventListener('input', () => {
    seekDragging = true;
    const track = Player.getCurrentTrack();
    if (track) {
      const duration = Player.audio.duration || track.duration || 0;
      $('#time-current').textContent = formatTime((seekSlider.value / 100) * duration);
    }
  });
  seekSlider.addEventListener('change', () => {
    const duration = Player.audio.duration || 0;
    Player.seekTo((seekSlider.value / 100) * duration);
    seekDragging = false;
  });

  $('#volume-slider').addEventListener('input', (e) => {
    Player.setVolume(parseFloat(e.target.value));
  });

  $('#btn-like').addEventListener('click', () => {
    const track = Player.getCurrentTrack();
    if (track) openAddToPlaylistModal(track.id);
  });
}

/* ---------------- Importación de archivos ---------------- */

function bindImportEvents() {
  const folderInput = $('#file-input');
  const fallbackInput = $('#file-input-fallback');

  $('#btn-add-folder').addEventListener('click', () => folderInput.click());
  $('#btn-add-files-fallback').addEventListener('click', () => fallbackInput.click());
  $('#btn-empty-add').addEventListener('click', () => folderInput.click());

  folderInput.addEventListener('change', (e) => handleImport(e.target.files));
  fallbackInput.addEventListener('change', (e) => handleImport(e.target.files));
}

async function handleImport(fileList) {
  if (!fileList || fileList.length === 0) return;
  const progressEl = $('#import-progress');
  progressEl.textContent = 'Analizando archivos…';

  try {
    await Library.importFiles(fileList, (current, total) => {
      progressEl.textContent = `Importando ${current}/${total}…`;
    });
    progressEl.textContent = '';
    toast(`Se importaron ${fileList.length} archivo(s) a tu biblioteca.`);
    renderLibrary();
  } catch (err) {
    progressEl.textContent = '';
    toast('Ocurrió un error al importar algunos archivos.');
    console.error(err);
  }
}

/* ---------------- Modal genérico ---------------- */

let modalMode = null; // 'new-playlist' | 'rename-playlist' | 'add-to-playlist'
let modalTargetId = null;

function openModal({ title, placeholder = '', value = '', mode, targetId = null, showPicker = false }) {
  modalMode = mode;
  modalTargetId = targetId;
  $('#modal-title').textContent = title;
  const input = $('#modal-input');
  input.placeholder = placeholder;
  input.value = value;
  input.style.display = showPicker ? 'none' : 'block';

  const picker = $('#modal-playlist-picker');
  if (showPicker) {
    picker.style.display = 'block';
    picker.innerHTML = Playlists.items.length
      ? Playlists.items
          .map(
            (pl) => `<button class="playlist-item" style="width:100%;" data-pl="${pl.id}">
              <span class="playlist-dot"></span><span>${escapeHTML(pl.name)}</span>
            </button>`
          )
          .join('')
      : `<p style="color:var(--text-muted); font-size:13px;">No tienes playlists todavía. Crea una primero.</p>`;
    $$('#modal-playlist-picker [data-pl]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await Playlists.addTrack(btn.dataset.pl, modalTargetId);
        toast('Canción añadida a la playlist.');
        renderPlaylists();
        closeModal();
      });
    });
  } else {
    picker.style.display = 'none';
  }

  $('#modal-overlay').classList.add('open');
  if (!showPicker) input.focus();
}

function closeModal() {
  $('#modal-overlay').classList.remove('open');
  modalMode = null;
  modalTargetId = null;
}

function openAddToPlaylistModal(trackId) {
  openModal({ title: 'Añadir a playlist', mode: 'add-to-playlist', targetId: trackId, showPicker: true });
}

function bindModalEvents() {
  $('#modal-cancel').addEventListener('click', closeModal);
  $('#modal-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });

  $('#modal-confirm').addEventListener('click', async () => {
    const value = $('#modal-input').value.trim();
    if (modalMode === 'new-playlist') {
      if (!value) return;
      await Playlists.create(value);
      renderPlaylists();
      toast('Playlist creada.');
      closeModal();
    } else if (modalMode === 'rename-playlist') {
      if (!value) return;
      await Playlists.rename(modalTargetId, value);
      renderPlaylists();
      if (state.currentPlaylistId === modalTargetId) openPlaylistDetail(modalTargetId);
      toast('Playlist renombrada.');
      closeModal();
    } else {
      closeModal();
    }
  });

  $('#btn-new-playlist').addEventListener('click', () => openModal({ title: 'Nueva playlist', placeholder: 'Ej. Mis favoritas', mode: 'new-playlist' }));
  $('#btn-empty-new-playlist').addEventListener('click', () => openModal({ title: 'Nueva playlist', placeholder: 'Ej. Mis favoritas', mode: 'new-playlist' }));
  $('#btn-new-playlist-sidebar').addEventListener('click', () => openModal({ title: 'Nueva playlist', placeholder: 'Ej. Mis favoritas', mode: 'new-playlist' }));

  $('#btn-pl-rename').addEventListener('click', () => {
    const pl = Playlists.getById(state.currentPlaylistId);
    if (!pl) return;
    openModal({ title: 'Renombrar playlist', value: pl.name, mode: 'rename-playlist', targetId: pl.id });
  });

  $('#btn-pl-delete').addEventListener('click', async () => {
    if (!state.currentPlaylistId) return;
    if (!confirm('¿Eliminar esta playlist? Esta acción no se puede deshacer.')) return;
    await Playlists.remove(state.currentPlaylistId);
    switchView('playlists');
    renderPlaylists();
    toast('Playlist eliminada.');
  });

  $('#btn-pl-back').addEventListener('click', () => switchView('playlists'));

  $('#btn-pl-play').addEventListener('click', () => {
    const tracks = Playlists.getTracks(state.currentPlaylistId);
    if (tracks.length) Player.loadQueue(tracks, 0);
    else toast('Esta playlist no tiene canciones.');
  });
}

/* ---------------- Navegación y varios ---------------- */

function bindNavEvents() {
  $$('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('#search-input').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderLibrary();
  });

  $('#btn-play-all').addEventListener('click', () => {
    if (Library.tracks.length) Player.loadQueue(Library.tracks, 0);
  });

  $('#btn-shuffle-all').addEventListener('click', () => {
    if (!Library.tracks.length) return;
    if (!Player.isShuffle) Player.toggleShuffle();
    Player.loadQueue(Library.tracks, Math.floor(Math.random() * Library.tracks.length));
  });

  $('#btn-clear-library').addEventListener('click', async () => {
    if (!confirm('¿Vaciar toda la biblioteca? Se eliminarán todas las canciones importadas.')) return;
    await Library.clearAll();
    renderLibrary();
    toast('Biblioteca vaciada.');
  });

  $('#btn-refresh-sync').addEventListener('click', async () => {
    if (!window.CloudSync || !CloudSync.isLoggedIn()) {
      toast('Inicia sesión para sincronizar con la nube.');
      return;
    }
    const btn = $('#btn-refresh-sync');
    btn.style.opacity = '0.5';
    try {
      await Library.mergeRemote();
      await Playlists.mergeRemote();
      Library.tracks.sort((a, b) => a.title.localeCompare(b.title, 'es'));
      renderLibrary();
      renderPlaylists();
      toast('Biblioteca actualizada.');
    } catch (e) {
      toast('No se pudo actualizar desde la nube.');
      console.error(e);
    } finally {
      btn.style.opacity = '1';
    }
  });

  $('#toggle-repeat-settings').addEventListener('click', (e) => {
    Player.toggleRepeat();
    e.currentTarget.classList.toggle('on', Player.isRepeat);
  });
  $('#toggle-resume').addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('on');
  });
}

/* ---------------- Autenticación / sincronización en la nube ---------------- */

let authMode = 'signin'; // 'signin' | 'signup'

function bindAuthEvents() {
  const emailInput = $('#auth-email');
  const passInput = $('#auth-password');
  const errorBox = $('#auth-error');
  const submitBtn = $('#auth-submit');
  const toggleBtn = $('#auth-toggle-btn');
  const toggleText = $('#auth-toggle-text');

  function setAuthMode(mode) {
    authMode = mode;
    if (mode === 'signup') {
      $('#auth-title').textContent = 'Crea tu cuenta';
      submitBtn.textContent = 'Crear cuenta';
      toggleText.textContent = '¿Ya tienes cuenta?';
      toggleBtn.textContent = 'Iniciar sesión';
    } else {
      $('#auth-title').textContent = 'Inicia sesión';
      submitBtn.textContent = 'Iniciar sesión';
      toggleText.textContent = '¿No tienes cuenta?';
      toggleBtn.textContent = 'Crear cuenta';
    }
    errorBox.style.display = 'none';
  }

  toggleBtn.addEventListener('click', () => setAuthMode(authMode === 'signin' ? 'signup' : 'signin'));

  async function submitAuth() {
    const email = emailInput.value.trim();
    const password = passInput.value;
    errorBox.style.display = 'none';

    if (!email || !password) {
      errorBox.textContent = 'Introduce correo y contraseña.';
      errorBox.style.display = 'block';
      return;
    }

    submitBtn.disabled = true;
    const originalLabel = submitBtn.textContent;
    submitBtn.textContent = 'Un momento…';

    try {
      if (authMode === 'signup') {
        await CloudSync.signUp(email, password);
      } else {
        await CloudSync.signIn(email, password);
      }
      // onAuthChange se encarga de ocultar la pantalla y sincronizar.
    } catch (e) {
      errorBox.textContent = translateAuthError(e);
      errorBox.style.display = 'block';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  }

  submitBtn.addEventListener('click', submitAuth);
  passInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAuth(); });

  $('#auth-skip').addEventListener('click', () => {
    $('#auth-screen').style.display = 'none';
    showApp();
  });
}

function translateAuthError(e) {
  // Nuestra propia API devuelve mensajes de error ya en español (e.message),
  // así que los mostramos directamente. Solo cubrimos aparte el caso de que
  // no haya conexión con el servidor en absoluto (fetch falla antes de
  // llegar a la API, sin status ni mensaje del backend).
  if (!e || !e.status) {
    return 'No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.';
  }
  return e.message || 'No se pudo completar la operación. Inténtalo de nuevo.';
}

function updateAccountUI(user) {
  const emailEl = $('#account-email');
  const statusEl = $('#account-status');
  const actionBtn = $('#btn-account-action');

  if (user) {
    emailEl.textContent = user.email;
    statusEl.textContent = 'Sincronizando tu biblioteca y playlists en todos tus dispositivos.';
    actionBtn.textContent = 'Cerrar sesión';
  } else {
    emailEl.textContent = 'Sin sesión iniciada';
    statusEl.textContent = 'Tu música solo se guarda en este dispositivo.';
    actionBtn.textContent = 'Iniciar sesión';
  }
}

function bindAccountSettingsEvents() {
  $('#btn-account-action').addEventListener('click', async () => {
    if (CloudSync.isLoggedIn()) {
      if (!confirm('¿Cerrar sesión? Tu música seguirá disponible en este dispositivo, pero dejará de sincronizarse.')) return;
      await CloudSync.signOut();
      toast('Sesión cerrada.');
    } else {
      $('#auth-screen').style.display = 'flex';
    }
  });
}

let firstAuthCheck = true;

function showApp() {
  $('#app').style.display = '';
}

async function onAuthStateResolved(user) {
  updateAccountUI(user);

  if (user) {
    $('#auth-screen').style.display = 'none';
    showApp();
    if (!firstAuthCheck) {
      // El usuario acaba de iniciar sesión en este dispositivo: trae lo que
      // tenga guardado en la nube y refresca la interfaz.
      toast('Sincronizando tu biblioteca…');
      await Library.mergeRemote();
      await Playlists.mergeRemote();
      Library.tracks.sort((a, b) => a.title.localeCompare(b.title, 'es'));
      renderLibrary();
      renderPlaylists();
      toast('Biblioteca sincronizada.');
    }
  }
  firstAuthCheck = false;
}

/* ---------------- Instalación PWA ---------------- */

let deferredPrompt = null;

function bindInstallEvents() {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  if (isIOS && !isStandalone) {
    $('#install-hint-ios').style.display = 'block';
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
  });

  $('#btn-install-app').addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
    } else if (isIOS) {
      toast('Usa el botón Compartir de Safari → "Añadir a pantalla de inicio".');
    } else {
      toast('Tu navegador no soporta instalación automática. Usa el menú del navegador para "Instalar app".');
    }
  });
}

/* ---------------- Init ---------------- */

async function initApp() {
  Player.init();
  bindPlayerEvents();
  bindImportEvents();
  bindModalEvents();
  bindNavEvents();
  bindInstallEvents();
  bindAuthEvents();
  bindAccountSettingsEvents();

  // CloudSync necesita conocer el estado de sesión ANTES de cargar la
  // biblioteca, para poder fusionar las pistas/playlists remotas ya en la
  // primera carga (evita una condición de carrera con la validación de sesión).
  if (window.CloudSync) {
    const firstResolution = new Promise((resolve) => {
      CloudSync.onAuthChange((user) => {
        onAuthStateResolved(user);
        resolve();
      });
    });
    CloudSync.init();
    await firstResolution;
  } else {
    $('#auth-screen').style.display = 'none';
    showApp();
  }

  await Library.init();
  await Playlists.init();

  renderLibrary();
  renderPlaylists();

  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('sw.js');
    } catch (e) {
      console.warn('No se pudo registrar el Service Worker:', e);
    }
  }
}

document.addEventListener('DOMContentLoaded', initApp);
