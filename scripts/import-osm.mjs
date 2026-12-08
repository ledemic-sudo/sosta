// Carica le panchine OSM (amenity=bench) nel database Supabase.
//
// Due modalità:
//  1. BENCHES_FILE=benches.geojsonseq  → legge il file prodotto da osmium
//     (è quello che fa la GitHub Action, scaricando l'estratto da Geofabrik).
//  2. senza BENCHES_FILE → interroga Overpass (OSM_AREA = nome del comune).
//     Utile per prove veloci, ma i server pubblici sono spesso saturi.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  BENCHES_FILE,
  CITY = 'paris',
  OSM_AREA = 'Paris',
  OSM_ADMIN_LEVEL = '8',
  OVERPASS_URL = 'https://overpass-api.de/api/interpreter',
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Mancano SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

// Ogni panchina come { id: 'n123' | 'w456', lon, lat, tags }
function fromFile(path) {
  const out = [];
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.replace(/^\x1e/, '').trim();
    if (!line) continue;
    const f = JSON.parse(line);
    const tags = f.properties || {};
    if (tags.amenity !== 'bench') continue;
    const id = String(f.id ?? tags['@id'] ?? '');
    if (!/^[nw]\d+$/.test(id)) continue;
    const pts = [];
    (function walk(c) { if (typeof c[0] === 'number') pts.push(c); else c.forEach(walk); })(f.geometry.coordinates);
    if (!pts.length) continue;
    const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    out.push({ id, lon, lat, tags });
  }
  return out;
}

async function fromOverpass() {
  const query = `[out:json][timeout:120];
area["boundary"="administrative"]["admin_level"="${OSM_ADMIN_LEVEL}"]["name"="${OSM_AREA}"]->.a;
(node["amenity"="bench"](area.a);way["amenity"="bench"](area.a););
out center tags;`;
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Sosta bench importer' },
    body: 'data=' + encodeURIComponent(query),
  });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) {
    console.error(`Overpass non disponibile (${res.status}): ${text.slice(0, 300)}`);
    process.exit(1);
  }
  return JSON.parse(text).elements.map(el => ({
    id: (el.type === 'way' ? 'w' : 'n') + el.id,
    lon: el.lon ?? el.center?.lon,
    lat: el.lat ?? el.center?.lat,
    tags: el.tags || {},
  })).filter(b => b.lon != null && b.lat != null);
}

const benches = BENCHES_FILE ? fromFile(BENCHES_FILE) : await fromOverpass();
if (!benches.length) {
  console.error('Nessuna panchina trovata: controlla regione e riquadro. Non cancello nulla.');
  process.exit(1);
}

// Valori salvati come codici OSM (yes/no, wood, metal…): l'app li traduce nella lingua dell'utente.
const yesNo = v => (v === 'yes' || v === 'no' ? v : null);
const startedAt = new Date().toISOString();

const seen = new Set();
const rows = [];
for (const b of benches) {
  if (seen.has(b.id)) continue;
  seen.add(b.id);
  const t = b.tags;
  const seats = parseInt(t.seats, 10);
  rows.push({
    id: b.id,
    city: CITY,
    geom: `SRID=4326;POINT(${b.lon} ${b.lat})`,
    backrest: yesNo(t.backrest),
    material: t.material || null,
    seats: Number.isFinite(seats) ? seats : null,
    covered: yesNo(t.covered),
    tags: Object.fromEntries(Object.entries(t).filter(([k]) => !k.startsWith('@'))),
    imported_at: startedAt,
  });
}

console.log(`Trovate ${rows.length} panchine. Carico nel database…`);
const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

for (let i = 0; i < rows.length; i += 1000) {
  const { error } = await sb.from('benches').upsert(rows.slice(i, i + 1000), { onConflict: 'id' });
  if (error) {
    console.error('Errore durante il caricamento:', error.message);
    process.exit(1);
  }
  console.log(`  ${Math.min(i + 1000, rows.length)} / ${rows.length}`);
}

// Le panchine sparite da OSM dall'ultimo import vengono tolte.
const { error: delError, count } = await sb
  .from('benches')
  .delete({ count: 'exact' })
  .eq('city', CITY)
  .lt('imported_at', startedAt);
if (delError) console.error('Pulizia non riuscita:', delError.message);
else console.log(`Rimosse ${count ?? 0} panchine non più presenti in OSM.`);

// Pulizia doppioni: nuove panchine segnalate che ora esistono anche in OSM.
const { data: merged, error: mErr } = await sb.rpc('merge_reported_benches', { p_radius: 10 });
if (mErr) console.warn('Pulizia doppioni saltata (hai eseguito 004-panchine-segnalate.sql?):', mErr.message);
else console.log(`Segnalazioni assorbite da OSM: ${merged}.`);

console.log('Fatto.');
