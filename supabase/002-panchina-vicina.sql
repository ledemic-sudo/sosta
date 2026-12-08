-- =====================================================================
-- Sosta · aggiornamento 2: ricerca della panchina più vicina
-- Incolla nel SQL Editor di Supabase e premi "Run" (una volta sola).
-- =====================================================================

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
