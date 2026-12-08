-- =====================================================================
-- Sosta · aggiornamento 3: i moderatori possono cancellare le foto
-- Incolla nel SQL Editor di Supabase e premi "Run" (una volta sola).
-- =====================================================================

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
