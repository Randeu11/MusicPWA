-- ============================================================
-- MiMúsica — Configuración de base de datos y almacenamiento
-- Ejecutar completo en Supabase: SQL Editor → New query → Run
-- ============================================================

-- Tabla de canciones (metadatos; el audio real vive en Storage)
create table if not exists public.tracks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  artist text not null default 'Artista desconocido',
  album text default '',
  duration numeric default 0,
  cover_url text,
  audio_url text not null,
  added_at bigint,
  inserted_at timestamptz default now()
);

alter table public.tracks enable row level security;

drop policy if exists "Users manage their own tracks" on public.tracks;
create policy "Users manage their own tracks"
  on public.tracks
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Tabla de playlists
create table if not exists public.playlists (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  track_ids jsonb default '[]'::jsonb,
  created_at bigint,
  inserted_at timestamptz default now()
);

alter table public.playlists enable row level security;

drop policy if exists "Users manage their own playlists" on public.playlists;
create policy "Users manage their own playlists"
  on public.playlists
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- Políticas de Storage: cada usuario solo puede subir/editar/
-- borrar dentro de su propia carpeta (nombrada con su user id).
-- La lectura es pública porque los buckets se crearon como
-- "Public bucket" (necesario para poder reproducir el audio
-- directamente desde su URL).
-- ============================================================

drop policy if exists "Users upload to own folder (audio)" on storage.objects;
create policy "Users upload to own folder (audio)"
  on storage.objects for insert
  with check (bucket_id = 'music-audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users update own files (audio)" on storage.objects;
create policy "Users update own files (audio)"
  on storage.objects for update
  using (bucket_id = 'music-audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users delete own files (audio)" on storage.objects;
create policy "Users delete own files (audio)"
  on storage.objects for delete
  using (bucket_id = 'music-audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users upload to own folder (covers)" on storage.objects;
create policy "Users upload to own folder (covers)"
  on storage.objects for insert
  with check (bucket_id = 'music-covers' and (storage.foldername(name))[1] = auth.uid()::text);

-- Políticas de lectura (SELECT): imprescindibles. Supabase Storage hace un
-- INSERT ... RETURNING * al subir un archivo, así que sin permiso de SELECT
-- sobre la fila recién creada, la subida entera falla con "row-level
-- security policy" aunque el INSERT en sí esté permitido.
drop policy if exists "Users read own files (audio)" on storage.objects;
create policy "Users read own files (audio)"
  on storage.objects for select
  using (bucket_id = 'music-audio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users read own files (covers)" on storage.objects;
create policy "Users read own files (covers)"
  on storage.objects for select
  using (bucket_id = 'music-covers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users update own files (covers)" on storage.objects;
create policy "Users update own files (covers)"
  on storage.objects for update
  using (bucket_id = 'music-covers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users delete own files (covers)" on storage.objects;
create policy "Users delete own files (covers)"
  on storage.objects for delete
  using (bucket_id = 'music-covers' and (storage.foldername(name))[1] = auth.uid()::text);
