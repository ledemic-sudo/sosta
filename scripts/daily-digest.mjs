// Riepilogo giornaliero per i moderatori: nuove segnalazioni delle ultime 24 ore
// e quante sono ancora da verificare. Lo lancia la GitHub Action "Riepilogo giornaliero".
//
// Variabili: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY,
//            APP_URL (indirizzo dell'app), MAIL_FROM (facoltativa).
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const {
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY,
  APP_URL = '', MAIL_FROM,
  SEND_IF_EMPTY = 'false',
} = process.env;

for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY })) {
  if (!v) { console.error(`Manca ${k}`); process.exit(1); }
}

const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const CITIES = JSON.parse(readFileSync(new URL('../cities.json', import.meta.url), 'utf8'));
const cityOf = r => CITIES.find(c => r.lon >= c.bbox[0] && r.lat >= c.bbox[1] && r.lon <= c.bbox[2] && r.lat <= c.bbox[3])?.names.it || 'Altro';
const TYPES = { nuova: 'Nuove panchine', conferma: 'Conferme', rotta: 'Danneggiate', rimossa: 'Non più presenti' };

const since = new Date(Date.now() - 24 * 3600e3).toISOString();
const [{ data: fresh, error: e1 }, { count: pending, error: e2 }, { data: mods, error: e3 }] = await Promise.all([
  sb.from('reports').select('type, lon, lat, status, note, created_at').gte('created_at', since).order('created_at'),
  sb.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'verifica'),
  sb.from('moderators').select('user_id'),
]);
const err = e1 || e2 || e3;
if (err) { console.error('Errore di lettura:', err.message); process.exit(1); }

if (!fresh.length && SEND_IF_EMPTY !== 'true') {
  console.log(`Nessuna nuova segnalazione nelle ultime 24 ore (${pending} in attesa): nessuna email inviata.`);
  process.exit(0);
}

// Email dei moderatori
const emails = [];
for (const m of mods) {
  const { data, error } = await sb.auth.admin.getUserById(m.user_id);
  if (!error && data.user?.email) emails.push(data.user.email);
}
if (!emails.length) { console.log('Nessun moderatore con email: niente da inviare.'); process.exit(0); }

// Conteggi per città e tipo
const byCity = {};
for (const r of fresh) {
  const c = cityOf(r);
  byCity[c] ??= {};
  byCity[c][r.type] = (byCity[c][r.type] || 0) + 1;
}
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const rows = Object.entries(byCity).map(([city, types]) =>
  `<tr><td style="padding:6px 12px 6px 0"><b>${esc(city)}</b></td><td style="padding:6px 0">${
    Object.entries(types).map(([t, n]) => `${TYPES[t] || t}: ${n}`).join(' · ')}</td></tr>`).join('');

const date = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const subject = `Sosta · ${fresh.length} nuove segnalazioni, ${pending} da verificare`;
const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#14211c;max-width:560px">
  <div style="display:inline-block;background:#1f3c78;color:#fff;border:3px solid #2f6b45;border-radius:6px;padding:4px 12px;font-weight:bold;font-size:20px">Sosta</div>
  <h2 style="margin:16px 0 4px">Riepilogo di ${esc(date)}</h2>
  <p style="margin:0 0 12px">Nelle ultime 24 ore sono arrivate <b>${fresh.length}</b> segnalazioni.
  In totale ce ne sono <b>${pending}</b> in attesa di verifica.</p>
  <table style="border-collapse:collapse">${rows}</table>
  ${APP_URL ? `<p style="margin:20px 0"><a href="${esc(APP_URL)}" style="background:#f2a900;color:#14211c;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">Apri la moderazione</a></p>` : ''}
  <p style="color:#5b6a62;font-size:13px">Ricevi questa email perché sei moderatore di Sosta.</p>
</div>`;

// Un'email per moderatore, così nessuno vede gli indirizzi degli altri.
let sent = 0;
for (const to of emails) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: MAIL_FROM || 'Sosta <onboarding@resend.dev>', to: [to], subject, html }),
  });
  if (res.ok) sent++;
  else console.error(`Invio a ${to.replace(/(.).*@/, '$1…@')} non riuscito (${res.status}): ${await res.text()}`);
}
console.log(`Inviate ${sent} email su ${emails.length}.`);
if (!sent) process.exit(1);
