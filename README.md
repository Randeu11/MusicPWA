# MiMúsica — PWA de música local

Reproductor de música local (MP3, WAV, FLAC) con tema oscuro estilo Spotify,
biblioteca con lectura de metadatos ID3, playlists personalizadas y controles
en pantalla de bloqueo vía Media Session API. Funciona offline como PWA
instalada, tanto en Windows/desktop como en iPhone (Safari).

## Estructura del proyecto

```
music-pwa/
├── index.html          # Marcado principal (sidebar, vistas, reproductor)
├── manifest.json        # Manifest de instalación PWA
├── sw.js                 # Service Worker (cache offline del app shell)
├── css/
│   └── style.css         # Tema oscuro, layout responsive (Grid/Flexbox)
├── js/
│   ├── db.js              # IndexedDB: persistencia de pistas y playlists
│   ├── library.js          # Importación de archivos + lectura de tags ID3
│   ├── player.js            # Motor de audio + Media Session API
│   ├── playlists.js          # CRUD de playlists
│   └── app.js                  # Glue: render de UI y eventos
└── icons/                # Iconos de instalación (192, 512, maskable, apple-touch)
```

## Cómo probarlo

Los navegadores exigen HTTPS (o `localhost`) para Service Workers y para el
Media Session API, así que no basta con abrir `index.html` con doble clic.
Sirve la carpeta con cualquier servidor estático:

```bash
cd music-pwa
python3 -m http.server 8080
# abre http://localhost:8080 en el navegador
```

O con Node:

```bash
npx serve music-pwa
```

Para probarlo en un iPhone real, despliega la carpeta en cualquier hosting
con HTTPS (GitHub Pages, Netlify, Vercel...) y abre la URL en Safari.

## Instalación en pantalla de inicio

- **Windows (Chrome/Edge):** icono de instalación en la barra de direcciones,
  o botón "Instalar aplicación" en Configuración dentro de la app.
- **iPhone/iPad (Safari):** botón **Compartir** → **"Añadir a pantalla de
  inicio"**. iOS no soporta el evento `beforeinstallprompt`, por eso la app
  muestra esta instrucción automáticamente al detectar Safari/iOS.

Una vez instalada, la app carga desde el Service Worker (offline) y los
controles de reproducción/carátula aparecen en la pantalla de bloqueo y el
centro de control.

## Funcionalidades incluidas

1. **Selección de música local**
   - "Añadir carpeta" usa `webkitdirectory` (Windows/Android/desktop) para
     importar una carpeta completa.
   - "Añadir archivos" es el respaldo compatible con iOS Safari, donde la
     selección de carpetas no está soportada de forma universal.
2. **Metadatos y carátulas (ID3)**
   - `jsmediatags` (CDN) extrae título, artista, álbum y portada embebida.
   - Si no hay portada, se usa una ilustración vectorial por defecto.
   - Las canciones y sus metadatos/blobs se guardan en **IndexedDB**, así que
     la biblioteca persiste entre sesiones sin volver a pedir los archivos.
3. **Playlists**
   - Crear, renombrar y eliminar desde la barra lateral o la vista Playlists.
   - Añadir canciones a una playlist con clic derecho (o mantener pulsado en
     móvil) sobre cualquier pista, o desde el botón de "guardar" del reproductor.
4. **Reproducción en segundo plano**
   - `navigator.mediaSession` expone metadata (título, artista, carátula) y
     handlers de `play`, `pause`, `previoustrack`, `nexttrack`, `seekto`,
     `seekbackward/forward` para que la pantalla de bloqueo y el centro de
     notificaciones controlen la reproducción, incluso con la pantalla apagada
     al estar instalada como PWA en iOS.

## Notas técnicas y limitaciones conocidas

- Los archivos de audio se reproducen mediante `HTMLAudioElement` (no Web
  Audio API pura) porque Safari/iOS reproduce de forma más fiable así,
  incluyendo la app en segundo plano; Web Audio API se puede añadir encima
  para efectos (ecualizador, visualizador) si se necesita en el futuro.
- iOS Safari no permite `showDirectoryPicker` (File System Access API), por
  eso se usa `<input type="file">` con `webkitdirectory` cuando está disponible
  y un selector múltiple de archivos como alternativa universal.
- El tamaño de la biblioteca está limitado por la cuota de IndexedDB del
  navegador (varios GB en la mayoría de casos, pero variable en iOS).
- `jsmediatags` se carga desde CDN; el Service Worker lo cachea en la primera
  visita para que siga funcionando offline después.
