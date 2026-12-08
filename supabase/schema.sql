-- =====================================================================
-- Sosta · schema del database (Supabase / Postgres + PostGIS)
-- Incolla tutto nel SQL Editor di Supabase e premi "Run".
-- Si può rieseguire senza danni: crea solo ciò che manca.
-- =====================================================================

create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------
-- PANCHINE (importate da OpenStreetMap dallo script scripts/import-osm.mjs)
-- ---------------------------------------------------------------------
create table if not exists public.benches (
  id          text primary key,                 -- es. "n123456" (nodo OSM) o "w789" (way OSM)
  city        text not null,                    -- es. "paris"
  geom        extensions.geography(Point, 4326) not null,
  backrest    text,                             -- 'sì' | 'no' | null
  material    text,
  seats       int,
  covered     text,
  tags        jsonb,
  imported_at timestamptz not null default now()
);
create index if not exists benches_geom_idx on public.benches using gist (geom);
create index if not exists benches_city_idx on public.benches (city);

alter table public.benches enable row level security;
drop policy if exists "panchine leggibili da tutti" on public.benches;
create policy "panchine leggibili da tutti" on public.benches for select using (true);
-- Nessuna policy di scrittura: scrive solo lo script di import con la chiave service_role.

-- ---------------------------------------------------------------------
-- MODERATORI
-- ---------------------------------------------------------------------
create table if not exists public.moderators (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.moderators enable row level security;

create or replace function public.is_moderator()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.moderators where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- SEGNALAZIONI
-- ---------------------------------------------------------------------
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  type        text not null check (type in ('nuova', 'conferma', 'rotta', 'rimossa')),
  lon         float8 not null,                  -- dove l'utente ha messo il segnaposto
  lat         float8 not null,
  gps_lon     float8 not null,                  -- dove diceva il GPS al momento dello scatto
  gps_lat     float8 not null,
  accuracy    real   not null,                  -- precisione GPS in metri
  gap_m       real,                             -- distanza segnaposto-GPS (calcolata dal database)
  bench_id    text references public.benches (id) on delete set null,
  attrs       jsonb,
  note        text check (char_length(note) <= 280),
  photo_path  text not null,
  status      text not null default 'verifica' check (status in ('verifica', 'verificata', 'scartata')),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
create index if not exists reports_status_idx on public.reports (status, created_at desc);
create index if not exists reports_user_idx   on public.reports (user_id, created_at desc);

-- Controlli antifrode lato server: valgono anche se qualcuno aggira l'app.
create or replace function public.reports_before_insert()
returns trigger language plpgsql set search_path = public, extensions as $$
declare d float8; n int;
begin
  new.user_id     := auth.uid();
  new.status      := 'verifica';
  new.created_at  := now();
  new.reviewed_at := null;
  new.reviewed_by := null;
  if new.user_id is null then
    raise exception 'Accesso richiesto';
  end if;
  if new.accuracy > 50 then
    raise exception 'Segnale GPS troppo impreciso (±% m)', round(new.accuracy);
  end if;
  d := st_distance(
         st_setsrid(st_makepoint(new.lon, new.lat), 4326)::geography,
         st_setsrid(st_makepoint(new.gps_lon, new.gps_lat), 4326)::geography);
  if d > greatest(30, 2 * new.accuracy) then
    raise exception 'Segnaposto troppo lontano dalla tua posizione (% m)', round(d);
  end if;
  new.gap_m := round(d);
  if new.photo_path not like auth.uid()::text || '/%' then
    raise exception 'Foto non valida';
  end if;
  select count(*) into n from public.reports
   where user_id = auth.uid() and created_at > now() - interval '1 day';
  if n >= 20 then
    raise exception 'Hai raggiunto il limite di 20 segnalazioni al giorno';
  end if;
  return new;
end $$;

drop trigger if exists reports_before_insert on public.reports;
create trigger reports_before_insert before insert on public.reports
  for each row execute function public.reports_before_insert();

-- I moderatori possono cambiare solo lo stato.
create or replace function public.reports_before_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_moderator() then
    raise exception 'Solo i moderatori possono modificare una segnalazione';
  end if;
  if row(new.type, new.lon, new.lat, new.gps_lon, new.gps_lat, new.accuracy, new.photo_path, new.user_id, new.created_at)
     is distinct from
     row(old.type, old.lon, old.lat, old.gps_lon, old.gps_lat, old.accuracy, old.photo_path, old.user_id, old.created_at) then
    raise exception 'Si può modificare solo lo stato';
  end if;
  new.reviewed_at := now();
  new.reviewed_by := auth.uid();
  return new;
end $$;

drop trigger if exists reports_before_update on public.reports;
create trigger reports_before_update before update on public.reports
  for each row execute function public.reports_before_update();

alter table public.reports enable row level security;

-- Le segnalazioni in verifica (con foto che possono ritrarre persone) le vedono
-- solo l'autore e i moderatori; quelle verificate le vedono tutti.
drop policy if exists "segnalazioni: lettura" on public.reports;
create policy "segnalazioni: lettura" on public.reports for select
  using (status = 'verificata' or user_id = auth.uid() or public.is_moderator());

drop policy if exists "segnalazioni: invio" on public.reports;
create policy "segnalazioni: invio" on public.reports for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "segnalazioni: moderazione" on public.reports;
create policy "segnalazioni: moderazione" on public.reports for update to authenticated
  using (public.is_moderator()) with check (public.is_moderator());

drop policy if exists "segnalazioni: cancellazione" on public.reports;
create policy "segnalazioni: cancellazione" on public.reports for delete to authenticated
  using (public.is_moderator() or (user_id = auth.uid() and status = 'verifica'));

-- ---------------------------------------------------------------------
-- FUNZIONI CHIAMATE DALL'APP
-- ---------------------------------------------------------------------
create or replace function public.benches_in_bbox(
  min_lon float8, min_lat float8, max_lon float8, max_lat float8, max_rows int default 4000)
returns table (id text, lon float8, lat float8, backrest text, material text, seats int, covered text)
language sql stable set search_path = public, extensions as $$
  select b.id, st_x(b.geom::geometry), st_y(b.geom::geometry), b.backrest, b.material, b.seats, b.covered
    from public.benches b
   where b.geom && st_makeenvelope(min_lon, min_lat, max_lon, max_lat, 4326)::geography
   limit least(max_rows, 5000);
$$;

create or replace function public.nearest_bench(p_lon float8, p_lat float8, radius_m float8 default 12)
returns table (id text, lon float8, lat float8, backrest text, material text, dist_m float8)
language sql stable set search_path = public, extensions as $$
  select b.id, st_x(b.geom::geometry), st_y(b.geom::geometry), b.backrest, b.material,
         st_distance(b.geom, st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography)
    from public.benches b
   where st_dwithin(b.geom, st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography, least(radius_m, 100))
   order by b.geom <-> st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography
   limit 1;
$$;

-- Panchina più vicina (anche in 002-panchina-vicina.sql per chi ha già il database)

create or replace function public.nearest_benches(
  p_lon float8, p_lat float8, max_m float8 default 3000, n int default 1)
returns table (id text, lon float8, lat float8, backrest text, material text, seats int, covered text, dist_m float8)
language sql stable set search_path = public, extensions as $$
  select b.id, st_x(b.geom::geometry), st_y(b.geom::geometry),
         b.backrest, b.material, b.seats, b.covered,
         st_distance(b.geom, p.g)
    from public.benches b,
         (select st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography as g) p
   where st_dwithin(b.geom, p.g, least(max_m, 10000))
   order by b.geom <-> p.g
   limit least(n, 20);
$$;

-- ---------------------------------------------------------------------
-- FOTO (Storage): cartella privata per utente
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "foto: caricamento" on storage.objects;
create policy "foto: caricamento" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "foto: lettura" on storage.objects;
create policy "foto: lettura" on storage.objects for select
  using (bucket_id = 'photos' and (
         (storage.foldername(name))[1] = auth.uid()::text
      or public.is_moderator()
      or exists (select 1 from public.reports r where r.photo_path = storage.objects.name and r.status = 'verificata')));

drop policy if exists "foto: cancellazione" on storage.objects;
create policy "foto: cancellazione" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- PER DIVENTARE MODERATORE (dopo aver fatto login nell'app con la tua email):
--   insert into public.moderators (user_id)
--   select id from auth.users where email = 'tua@email.it';
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- FOTO CANCELLABILI DAI MODERATORI (anche in 003-foto-e-notifiche.sql)
-- ---------------------------------------------------------------------

-- La foto diventa facoltativa *dopo* l'invio (all'invio resta obbligatoria).
alter table public.reports alter column photo_path drop not null;
alter table public.reports add column if not exists photo_deleted_at timestamptz;

-- All'invio: la foto deve esserci ed essere nella cartella dell'utente.
create or replace function public.reports_before_insert()
returns trigger language plpgsql set search_path = public, extensions as $$
declare d float8; n int;
begin
  new.user_id          := auth.uid();
  new.status           := 'verifica';
  new.created_at       := now();
  new.reviewed_at      := null;
  new.reviewed_by      := null;
  new.photo_deleted_at := null;
  if new.user_id is null then
    raise exception 'Accesso richiesto';
  end if;
  if new.accuracy > 50 then
    raise exception 'Segnale GPS troppo impreciso (±% m)', round(new.accuracy);
  end if;
  d := st_distance(
         st_setsrid(st_makepoint(new.lon, new.lat), 4326)::geography,
         st_setsrid(st_makepoint(new.gps_lon, new.gps_lat), 4326)::geography);
  if d > greatest(30, 2 * new.accuracy) then
    raise exception 'Segnaposto troppo lontano dalla tua posizione (% m)', round(d);
  end if;
  new.gap_m := round(d);
  if new.photo_path is null or new.photo_path not like auth.uid()::text || '/%' then
    raise exception 'Foto non valida';
  end if;
  select count(*) into n from public.reports
   where user_id = auth.uid() and created_at > now() - interval '1 day';
  if n >= 20 then
    raise exception 'Hai raggiunto il limite di 20 segnalazioni al giorno';
  end if;
  return new;
end $$;

-- I moderatori possono cambiare lo stato e cancellare la foto (photo_path → null), nient'altro.
create or replace function public.reports_before_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_moderator() then
    raise exception 'Solo i moderatori possono modificare una segnalazione';
  end if;
  if row(new.type, new.lon, new.lat, new.gps_lon, new.gps_lat, new.accuracy, new.user_id, new.created_at)
     is distinct from
     row(old.type, old.lon, old.lat, old.gps_lon, old.gps_lat, old.accuracy, old.user_id, old.created_at) then
    raise exception 'Si può modificare solo lo stato';
  end if;
  if new.photo_path is distinct from old.photo_path then
    if new.photo_path is not null then
      raise exception 'Si può modificare solo lo stato';
    end if;
    new.photo_deleted_at := now();
  end if;
  if new.status is distinct from old.status then
    new.reviewed_at := now();
    new.reviewed_by := auth.uid();
  end if;
  return new;
end $$;

-- I moderatori possono cancellare le foto dallo Storage.
drop policy if exists "foto: cancellazione moderatori" on storage.objects;
create policy "foto: cancellazione moderatori" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.is_moderator());
