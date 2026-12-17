# RandeuMusic — PWA de música local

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
│   ├── api-config.js         # URL base de tu API propia
│   ├── cloud-sync.js          # Auth + sincronización con tu backend
│   ├── db.js                    # IndexedDB: persistencia local de pistas y playlists
│   ├── library.js                # Importación de archivos + lectura de tags ID3
│   ├── player.js                   # Motor de audio + Media Session API
│   ├── playlists.js                 # CRUD de playlists (local + servidor)
│   └── app.js                         # Glue: render de UI, auth y eventos
├── icons/                # Iconos de instalación (192, 512, maskable, apple-touch, logo)
└── server/               # Backend propio (Node.js + Express + MySQL)
    ├── server.js            # Punto de entrada del API
    ├── db.js                 # Conexión a MySQL (mysql2)
    ├── schema.sql             # Tablas: users, tracks, playlists
    ├── .env.example            # Plantilla de configuración (copiar a .env)
    ├── randeumusic-api.service  # Unidad systemd para mantenerlo siempre activo
    ├── middleware/auth.js        # Verificación de JWT
    └── routes/
        ├── auth.js                # Registro / login
        ├── tracks.js                # Subida, listado y borrado de canciones
        └── playlists.js              # CRUD de playlists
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

## Sincronización en tu propio servidor (Node.js + MySQL)

La app usa un backend propio, alojado en tu servidor, con autenticación
(correo/contraseña + JWT), MySQL para los metadatos (canciones y playlists)
y el disco del propio servidor para los archivos de audio/portadas. No
depende de ningún servicio externo (ni Firebase, ni Supabase): todo vive en
tu máquina.

### 1. Instala MySQL (o MariaDB) en el servidor

```bash
sudo apt update
sudo apt install mysql-server -y
sudo mysql_secure_installation
```

Crea la base de datos y un usuario dedicado:

```bash
sudo mysql -u root -p
```
```sql
CREATE DATABASE randeumusic CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'randeumusic'@'localhost' IDENTIFIED BY 'ELIGE_UNA_CONTRASENA_SEGURA';
GRANT ALL PRIVILEGES ON randeumusic.* TO 'randeumusic'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

Carga las tablas:

```bash
mysql -u randeumusic -p randeumusic < server/schema.sql
```

### 2. Instala Node.js (si no lo tienes) y las dependencias del backend

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install nodejs -y
node -v   # comprueba que sea v20 o superior
```

Copia la carpeta `server/` a tu servidor (por ejemplo a `/opt/randeumusic-api`)
e instala las dependencias:

```bash
sudo mkdir -p /opt/randeumusic-api
sudo chown -R $USER:$USER /opt/randeumusic-api
# copia el contenido de server/ ahí (scp, rsync, git...)
cd /opt/randeumusic-api
npm install
```

### 3. Configura las variables de entorno

```bash
cp .env.example .env
nano .env
```

Rellena al menos: `DB_PASSWORD` (la que elegiste en MySQL), `JWT_SECRET`
(genera uno con `openssl rand -base64 48`), `UPLOADS_DIR` (carpeta donde se
guardarán los MP3/portadas subidos, ej. `/var/www/randeumusic-uploads`) y
`CORS_ORIGIN` (tu URL de Tailscale, ej.
`https://pirateserver.tu-tailnet.ts.net`).

### 4. Arranca el backend como servicio permanente

```bash
sudo cp randeumusic-api.service /etc/systemd/system/
sudo nano /etc/systemd/system/randeumusic-api.service   # ajusta 'User' y las rutas si son distintas
sudo systemctl daemon-reload
sudo systemctl enable --now randeumusic-api
sudo systemctl status randeumusic-api   # debe decir "active (running)"
```

### 5. Haz que nginx redirija /api y /uploads hacia el backend

Añade esto dentro del bloque `server { listen 443 ssl; ... }` de tu
configuración de nginx (la misma que sirve los archivos estáticos de la app):

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:4000/api/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    client_max_body_size 100M;   # permite subir archivos de audio grandes
}

location /uploads/ {
    proxy_pass http://127.0.0.1:4000/uploads/;
}
```

Recarga nginx:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

### Cómo funciona la sincronización

- Al importar una canción, se guarda primero en tu dispositivo (IndexedDB) y,
  si tienes sesión iniciada, se sube en segundo plano a tu servidor (audio +
  portada al disco, metadatos a MySQL).
- Al iniciar sesión en otro dispositivo, la app trae la lista de canciones y
  playlists desde tu API. Las canciones que no se han importado desde ese
  dispositivo se reproducen en **streaming** directo desde tu servidor (no
  ocupan espacio local hasta que las reproduces).
- Las playlists se sincronizan por completo en cada cambio (crear, renombrar,
  eliminar, añadir/quitar canciones).
- Si no inicias sesión, la app funciona exactamente igual: 100% local y
  privada en ese dispositivo, sin que nada salga de tu navegador.
- El botón de refrescar (icono 🔄 junto al buscador) fuerza una
  sincronización manual sin tener que cerrar sesión.

### Seguridad

Los archivos de audio se sirven bajo `/uploads/<tu-id-de-usuario>/...`. La
ruta no es adivinable al azar, pero tampoco requiere sesión para descargarse
si alguien consigue la URL exacta (igual que ocurría antes con los buckets
públicos de Supabase). Todo esto ya viaja cifrado por HTTPS gracias a
Tailscale, y solo es accesible desde dispositivos conectados a tu red
privada — no es una API abierta a todo internet.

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
