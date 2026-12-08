// Importa le panchine (amenity=bench) da OpenStreetMap nel database Supabase.
// Lo lancia la GitHub Action ogni notte; si può anche lanciare a mano:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... OSM_AREA=Paris CITY=paris node scripts/import-osm.mjs
import { createClient } from '@supabase/supabase-js';

const {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  OSM_AREA = 'Paris',
  OSM_ADMIN_LEVEL = '8',
  CITY = 'paris',
  OVERPASS_URL,
} = process.env;

// Server Overpass pubblici, provati a turno se uno è saturo.
const SERVERS = OVERPASS_URL
  ? [OVERPASS_URL]
  : [
      'https://overpass-api.de/api/interpreter',
      'https://overpass.private.coffee/api/interpreter',
      'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter',
    ];
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Mancano SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const query = `[out:json][timeout:300];
area["boundary"="administrative"]["admin_level"="${OSM_ADMIN_LEVEL}"]["name"="${OSM_AREA}"]->.a;
(node["amenity"="bench"](area.a);way["amenity"="bench"](area.a););
out center tags;`;

// Fino a 8 tentativi, alternando i server, con attesa crescente (15 s, 30 s, 60 s… max 5 min).
async function overpass() {
  let wait = 15000;
  for (let attempt = 1; attempt <= 8; attempt++) {
    const url = SERVERS[(attempt - 1) % SERVERS.length];
    console.log(`Tentativo ${attempt}: ${new URL(url).host}`);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Sosta bench importer (github.com)' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(330000),
      });
      if (res.ok) return await res.json();
      console.warn(`  risposta ${res.status}: ${(await res.text()).split('\n').find(l => l.trim()) || ''}`);
    } catch (e) {
      console.warn(`  errore di rete: ${e.message}`);
    }
    if (attempt < 8) {
      console.log(`  riprovo tra ${wait / 1000} s…`);
      await sleep(wait);
      wait = Math.min(wait * 2, 300000);
    }
  }
  console.error('Tutti i server Overpass sono occupati. Riprova più tardi.');
  process.exit(1);
}

console.log(`Scarico le panchine di "${OSM_AREA}" da Overpass…`);
const { elements = [] } = await overpass();
if (!elements.length) {
  console.error('Nessuna panchina trovata: controlla OSM_AREA e OSM_ADMIN_LEVEL. Non cancello nulla.');
  process.exit(1);
}

const yesNo = v => (v === 'yes' ? 'sì' : v === 'no' ? 'no' : null);
const MATERIALS = { wood: 'legno', metal: 'metallo', stone: 'pietra', concrete: 'cemento', plastic: 'plastica' };
const startedAt = new Date().toISOString();

const rows = elements
  .map(el => {
    const lon = el.lon ?? el.center?.lon;
    const lat = el.lat ?? el.center?.lat;
    if (lon == null || lat == null) return null;
    const t = el.tags || {};
    const seats = parseInt(t.seats, 10);
    return {
      id: (el.type === 'way' ? 'w' : 'n') + el.id,
      city: CITY,
      geom: `SRID=4326;POINT(${lon} ${lat})`,
      backrest: yesNo(t.backrest),
      material: t.material ? MATERIALS[t.material] || t.material : null,
      seats: Number.isFinite(seats) ? seats : null,
      covered: yesNo(t.covered),
      tags: t,
      imported_at: startedAt,
    };
  })
  .filter(Boolean);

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

console.log('Fatto.');
