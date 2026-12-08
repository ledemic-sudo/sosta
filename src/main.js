import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import {
  configured, sb, ensureSession, isModerator, moderatorLogin, logout,
  benchesInBbox, nearestBench, nearestBenchFar, listReports, sendReport, moderate, photoUrl,
} from './api.js';
import { createMap, MIN_BENCH_ZOOM } from './map.js';
import { Camera, getFix, haversine, maxGap } from './capture.js';
import CITIES from '../cities.json';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TYPES = { nuova: 'Nuova panchina', conferma: 'Panchina confermata', rotta: 'Danneggiata', rimossa: 'Non c’è più' };
const STATUS = { verifica: 'In verifica', verificata: 'Verificata', scartata: 'Scartata' };
const DUP_RADIUS = 12;

let user = null, mod = false, reports = [], F = null, map = null;
let lastFix = null; // ultima posizione nota { lon, lat, acc, at }
const cam = new Camera();
const NEAR_MAX_M = 3000;

/* ---------------- città ---------------- */
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* niente */ } },
};
const cityById = id => CITIES.find(c => c.id === id);
const cityAt = ([lon, lat]) => CITIES.find(c => lon >= c.bbox[0] && lat >= c.bbox[1] && lon <= c.bbox[2] && lat <= c.bbox[3]);
let currentCity = cityById(store.get('sosta-city')) || cityById(import.meta.env.VITE_DEFAULT_CITY) || CITIES[0];

function setupCitySelect() {
  const sel = $('#city');
  sel.innerHTML = CITIES.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  sel.value = currentCity.id;
  sel.addEventListener('change', () => {
    currentCity = cityById(sel.value);
    store.set('sosta-city', currentCity.id);
    sheet(null);
    map.clearRoute();
    map.fitBbox(currentCity.bbox);
  });
  // Se l'utente sposta la mappa in un'altra città, il menu si aggiorna da solo.
  map.onMoveEnd(() => {
    const c = cityAt(map.center());
    if (c && c.id !== currentCity.id) {
      currentCity = c;
      sel.value = c.id;
      store.set('sosta-city', c.id);
    }
  });
}

/* ---------------- navigazione esterna ---------------- */
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
const googleNav = (lat, lon) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`;
const appleNav = (lat, lon) => `https://maps.apple.com/?daddr=${lat},${lon}&dirflg=w`;
const navLinks = (lat, lon) => isApple
  ? `<a class="btn pri" href="${appleNav(lat, lon)}" target="_blank" rel="noopener">Portami qui</a>
     <a class="btn" href="${googleNav(lat, lon)}" target="_blank" rel="noopener">Google Maps</a>`
  : `<a class="btn pri" href="${googleNav(lat, lon)}" target="_blank" rel="noopener">Portami qui</a>`;
const fmtDist = m => (m < 1000 ? `${Math.round(m / 5) * 5} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const walkMin = m => Math.max(1, Math.round((m * 1.3) / 80)); // ~4,8 km/h, percorso ~30% più lungo della linea d'aria
const freshFix = () => (lastFix && Date.now() - lastFix.at < 5 * 60e3 ? lastFix : null);

async function nearest(btn) {
  const label = btn.querySelector('span');
  btn.disabled = true;
  label.textContent = 'Cerco…';
  try {
    const fix = await getFix({ timeout: 10000, good: 25, maxAcc: 150 });
    lastFix = { ...fix, at: Date.now() };
    map.showMe(fix.lon, fix.lat);
    const b = await nearestBenchFar(fix.lon, fix.lat, NEAR_MAX_M);
    if (!b) {
      map.clearRoute();
      map.flyTo(fix.lon, fix.lat, 16);
      toast(`Nessuna panchina entro ${NEAR_MAX_M / 1000} km da te`);
      return;
    }
    map.rememberBench(b);
    map.showRoute([fix.lon, fix.lat], [b.lon, b.lat]);
    benchSheet(b, { nearest: true });
  } catch (e) {
    toast(e.message || 'Ricerca non riuscita');
  } finally {
    btn.disabled = false;
    label.textContent = 'Più vicina';
  }
}

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});

async function init() {
  map = createMap($('#map'), {
    bbox: currentCity.bbox,
    loadBenches: benchesInBbox,
    onBench: benchSheet,
    onReport: r => r && repSheet(r),
    onEmpty: () => { sheet(null); map.clearRoute(); },
    onZoom: z => { $('#zoomHint').hidden = z >= MIN_BENCH_ZOOM; },
  });
  setupCitySelect();
  try {
    user = await ensureSession();
    mod = await isModerator();
  } catch (e) {
    toast('Accesso non riuscito. Nel README: "Abilita gli accessi anonimi".');
    console.error(e);
  }
  sb.auth.onAuthStateChange(async (event, session) => {
    if (!session || session.user.id === user?.id) return;
    user = session.user;
    mod = await isModerator();
    refreshReports();
  });
  refreshReports();
}

async function refreshReports() {
  try {
    reports = await listReports();
  } catch (e) {
    console.error(e);
  }
  map.setReports(reports);
  const pending = reports.filter(r => r.status === 'verifica' && (mod || r.user_id === user?.id)).length;
  $('#nPend').textContent = pending;
  $('#nPend').hidden = !pending;
  drawPanel();
}

/* ---------------- pannello segnalazioni ---------------- */
const when = t => {
  const d = (Date.now() - new Date(t)) / 6e4;
  return d < 1 ? 'adesso' : d < 60 ? `${Math.round(d)} min fa` : d < 1440 ? `${Math.round(d / 60)} h fa` : new Date(t).toLocaleDateString('it-IT');
};
const thumb = r => `<img data-photo="${esc(r.photo_path)}" alt="Foto della segnalazione">`;
async function fillPhotos(root) {
  for (const img of root.querySelectorAll('img[data-photo]')) {
    const u = await photoUrl(img.dataset.photo);
    if (u) img.src = u;
  }
}

function drawPanel() {
  const isAnon = !user || user.is_anonymous;
  const list = mod
    ? [...reports].sort((a, b) => (a.status === 'verifica' ? 0 : 1) - (b.status === 'verifica' ? 0 : 1))
    : reports.filter(r => r.user_id === user?.id);
  const count = s => reports.filter(r => r.status === s).length;
  const p = $('#panel');
  p.innerHTML = `
    <h2>${mod ? 'Moderazione' : 'Le tue segnalazioni'}</h2>
    <p class="hint">${mod
      ? 'Controlla foto e posizione: solo le segnalazioni approvate diventano visibili a tutti.'
      : 'Ogni segnalazione viene controllata prima di comparire sulla mappa di tutti.'}</p>
    ${mod ? `<div class="stats"><div><b>${count('verifica')}</b><span>Da verificare</span></div><div><b>${count('verificata')}</b><span>Verificate</span></div></div>` : ''}
    ${list.length ? list.map(r => `
      <div class="rep">${thumb(r)}<div>
        <span class="tag t-${r.status}">${STATUS[r.status]}</span><b>${TYPES[r.type]}</b>
        <div class="hint tight">${when(r.created_at)} · GPS ±${Math.round(r.accuracy)} m · scarto ${Math.round(r.gap_m ?? 0)} m</div>
        ${r.note ? `<div>${esc(r.note)}</div>` : ''}
        <div class="row"><button class="btn" data-act="goto" data-id="${r.id}">Mostra</button>
        ${mod && r.status === 'verifica' ? `<button class="btn pri" data-act="mod" data-s="verificata" data-id="${r.id}">Approva</button><button class="btn red" data-act="mod" data-s="scartata" data-id="${r.id}">Scarta</button>` : ''}</div>
      </div></div>`).join('') : '<p class="empty">Nessuna segnalazione per ora.</p>'}
    <div class="note">
      ${isAnon
        ? `<details><summary>Sei un moderatore? Accedi</summary>
             <form id="login" class="row"><input type="email" id="email" required placeholder="la tua email" autocomplete="email"><button class="btn pri">Invia link</button></form></details>`
        : `Accesso come ${esc(user.email)}${mod ? ' (moderatore)' : ''}. <button class="link" data-act="logout">Esci</button>`}
      <p>Dati delle panchine © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.</p>
    </div>`;
  fillPhotos(p);
}

/* ---------------- schede sulla mappa ---------------- */
function sheet(html) {
  const s = $('#sheet');
  s.innerHTML = html ? `<button class="x" data-act="sheet-x" aria-label="Chiudi">×</button>${html}` : '';
  s.classList.toggle('on', Boolean(html));
  if (html) fillPhotos(s);
}

function benchSheet(b, { nearest = false } = {}) {
  if (!b) return;
  const kv = (k, v) => (v != null && v !== '' ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '');
  const fix = freshFix();
  const d = fix ? haversine([fix.lon, fix.lat], [b.lon, b.lat]) : null;
  if (!nearest) { if (fix) map.showRoute([fix.lon, fix.lat], [b.lon, b.lat]); else map.showRoute(null, [b.lon, b.lat]); }
  sheet(`<h3>${nearest ? 'La panchina più vicina' : 'Panchina'}</h3>
    ${d != null ? `<div class="dist">${fmtDist(d)} · circa ${walkMin(d)} min a piedi</div>` : ''}
    <dl class="kv">
    ${kv('Schienale', b.backrest)}${kv('Posti', b.seats)}${kv('Materiale', b.material)}${kv('Coperta', b.covered)}
    <dt>Fonte</dt><dd><a href="https://www.openstreetmap.org/${b.id[0] === 'w' ? 'way' : 'node'}/${b.id.slice(1)}" target="_blank" rel="noopener">OpenStreetMap</a></dd></dl>
    <div class="row">${navLinks(b.lat, b.lon)}</div>
    <div class="row"><button class="btn amb" data-act="problem" data-k="rotta">È danneggiata</button>
    <button class="btn" data-act="problem" data-k="rimossa">Non c’è più</button>
    <button class="btn" data-act="problem" data-k="conferma">C’è ancora</button></div>`);
  sheet.bench = b;
}

function repSheet(r) {
  const a = r.attrs || {};
  sheet(`<div class="rep flat">${thumb(r)}<div><span class="tag t-${r.status}">${STATUS[r.status]}</span>
    <h3>${TYPES[r.type]}</h3><div class="hint tight">${when(r.created_at)} · GPS ±${Math.round(r.accuracy)} m</div></div></div>
    ${r.attrs ? `<dl class="kv"><dt>Schienale</dt><dd>${esc(a.backrest)}</dd><dt>Posti</dt><dd>${esc(a.seats)}</dd><dt>Materiale</dt><dd>${esc(a.material)}</dd><dt>All’ombra</dt><dd>${esc(a.shade)}</dd></dl>` : ''}
    ${r.note ? `<p>${esc(r.note)}</p>` : ''}
    ${r.status === 'verificata' && r.type !== 'rimossa' ? `<div class="row">${navLinks(r.lat, r.lon)}</div>` : ''}`);
}

/* ---------------- flusso di segnalazione ---------------- */
const modal = html => { $('#mcard').innerHTML = `<button class="x" data-act="close" aria-label="Chiudi">×</button>${html}`; $('#modal').classList.add('on'); };
const closeModal = () => { $('#modal').classList.remove('on'); cam.close(); };
const steps = () => (F.type === 'nuova' ? 3 : 2);

function start(type, bench = null) {
  if (!user) return toast('Accesso non riuscito: ricarica la pagina');
  sheet(null);
  F = { type, bench, attrs: { backrest: 'sì', seats: '2–3', material: 'legno', shade: 'no' }, note: '' };
  photoStep();
}

async function photoStep() {
  F.photo = null;
  modal(`<div class="step">Passo 1 di ${steps()}</div>
    <h2>${F.bench ? 'Fotografa la panchina' : 'Scatta una foto alla panchina'}</h2>
    <div class="cam"><video id="video" playsinline muted></video><img id="preview" alt="Foto scattata" hidden></div>
    <p class="hint" id="gpsMsg">Cerco la tua posizione…</p>
    <div class="row" id="camBtns"><button class="btn amb big" id="shoot" data-act="shoot" disabled>Scatta</button></div>`);
  F.fixP = getFix({ onUpdate: acc => { const m = $('#gpsMsg'); if (m) m.textContent = `Posizione trovata, precisione ±${acc} m`; } });
  F.fixP.catch(() => {});
  try {
    await cam.open($('#video'));
    $('#shoot').disabled = false;
  } catch (e) {
    $('#camBtns').innerHTML = `<p class="bad">${esc(e.message)}</p>`;
  }
}

async function shoot() {
  const video = $('#video');
  F.photo = await cam.shot(video);
  cam.close();
  const img = $('#preview');
  img.src = URL.createObjectURL(F.photo);
  img.hidden = false;
  video.hidden = true;
  $('#camBtns').innerHTML = `<button class="btn pri" data-act="photo-ok">Avanti</button><button class="btn" data-act="reshoot">Rifai</button>`;
}

async function photoOk(btn) {
  btn.disabled = true;
  btn.textContent = 'Attendo il GPS…';
  try {
    F.gps = await F.fixP;
    lastFix = { ...F.gps, at: Date.now() };
  } catch (e) {
    modal(`<h2>Posizione non disponibile</h2><p>${esc(e.message)}</p><div class="row"><button class="btn pri" data-act="restart">Riprova</button></div>`);
    return;
  }
  if (F.type === 'nuova') {
    closeModal();
    enterPlace();
    return;
  }
  const d = haversine([F.gps.lon, F.gps.lat], [F.bench.lon, F.bench.lat]);
  if (d > maxGap(F.gps.acc)) {
    modal(`<h2>Sei troppo lontano</h2><p>Sei a circa ${Math.round(d)} m dalla panchina. Avvicinati e riprova.</p><div class="row"><button class="btn" data-act="close">Chiudi</button></div>`);
    return;
  }
  F.pos = [F.bench.lon, F.bench.lat];
  detailsStep();
}

function placeCheck() {
  const d = Math.round(haversine(map.center(), [F.gps.lon, F.gps.lat]));
  const ok = d <= maxGap(F.gps.acc);
  $('#placeMsg').innerHTML = `GPS ±${F.gps.acc} m · segnaposto a ${d} m: ${ok ? '<span class="ok">ok</span>' : `<span class="bad">troppo lontano (max ${maxGap(F.gps.acc)} m)</span>`}`;
  $('#pinOk').disabled = !ok;
}

function enterPlace() {
  map.setPlacing(true);
  map.jumpTo(F.gps.lon, F.gps.lat, 19);
  map.showAccuracy(F.gps.lon, F.gps.lat, F.gps.acc);
  map.onMove(placeCheck);
  $('#place').classList.add('on');
  $('.actions').hidden = true;
  placeCheck();
}

function exitPlace() {
  map.offMove(placeCheck);
  map.setPlacing(false);
  map.clearAccuracy();
  $('#place').classList.remove('on');
  $('.actions').hidden = false;
}

async function pinOk(btn) {
  F.pos = map.center();
  btn.disabled = true;
  let near = null;
  try { near = await nearestBench(F.pos[0], F.pos[1], DUP_RADIUS); } catch (e) { console.error(e); }
  btn.disabled = false;
  exitPlace();
  if (!near) return detailsStep();
  F.cand = near;
  modal(`<div class="step">Controllo doppioni</div>
    <h2>C’è già una panchina a ${Math.round(near.dist_m)} m. È questa?</h2>
    <dl class="kv"><dt>Schienale</dt><dd>${esc(near.backrest || '—')}</dd><dt>Materiale</dt><dd>${esc(near.material || '—')}</dd></dl>
    <div class="row"><button class="btn pri" data-act="dup-yes">Sì, è questa</button><button class="btn" data-act="dup-no">No, è un’altra</button></div>`);
}

const chips = (k, label, opts) => `<fieldset><legend>${label}</legend><div class="chips">${opts
  .map(o => `<button type="button" data-act="chip" data-k="${k}" data-v="${o}" aria-pressed="${F.attrs[k] === o}">${o}</button>`).join('')}</div></fieldset>`;

function detailsStep() {
  const n = steps();
  const body = F.type === 'nuova'
    ? chips('backrest', 'Schienale', ['sì', 'no']) + chips('seats', 'Posti', ['1', '2–3', '4+'])
      + chips('material', 'Materiale', ['legno', 'metallo', 'pietra', 'altro']) + chips('shade', 'All’ombra', ['sì', 'no', 'in parte'])
    : F.type === 'conferma'
      ? '<p>La panchina c’è ancora: la tua foto ne conferma presenza e stato.</p>'
      : `<p>${F.type === 'rotta' ? 'Cosa non va?' : 'Cosa c’è ora al suo posto?'}</p>`;
  modal(`<div class="step">Passo ${n} di ${n}</div><h2>${TYPES[F.type]}</h2>${body}
    <fieldset><legend>Nota (facoltativa)</legend><textarea id="note" maxlength="280"
      placeholder="${F.type === 'rotta' ? 'Es. doghe spezzate, manca un bracciolo' : 'Es. vicino alla fontana'}"></textarea></fieldset>
    <div class="row"><button class="btn amb big" data-act="send">Invia segnalazione</button></div>`);
}

async function send(btn) {
  btn.disabled = true;
  btn.textContent = 'Invio…';
  const report = {
    type: F.type,
    lon: F.pos[0], lat: F.pos[1],
    gps_lon: F.gps.lon, gps_lat: F.gps.lat, accuracy: F.gps.acc,
    bench_id: F.bench?.id || (F.type === 'conferma' ? F.cand?.id : null) || null,
    attrs: F.type === 'nuova' ? F.attrs : null,
    note: $('#note').value.trim() || null,
  };
  try {
    await sendReport(report, F.photo, user.id);
    closeModal();
    F = null;
    toast('Segnalazione inviata: ora è in verifica');
    refreshReports();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = 'Riprova';
    toast(e.message || 'Invio non riuscito');
  }
}

/* ---------------- eventi ---------------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const a = t.dataset.act;
  if (a === 'report') start('nuova');
  else if (a === 'nearest') nearest(t);
  else if (a === 'problem') start(t.dataset.k, sheet.bench);
  else if (a === 'shoot') shoot();
  else if (a === 'reshoot' || a === 'restart') photoStep();
  else if (a === 'photo-ok') photoOk(t);
  else if (a === 'pin-ok') pinOk(t);
  else if (a === 'pin-cancel') { exitPlace(); F = null; }
  else if (a === 'dup-yes') { F.type = 'conferma'; F.bench = { id: F.cand.id }; F.pos = [F.cand.lon, F.cand.lat]; detailsStep(); }
  else if (a === 'dup-no') { F.cand = null; detailsStep(); }
  else if (a === 'chip') { F.attrs[t.dataset.k] = t.dataset.v; for (const b of t.parentNode.children) b.setAttribute('aria-pressed', b === t); }
  else if (a === 'send') send(t);
  else if (a === 'close') { closeModal(); F = null; }
  else if (a === 'sheet-x') { sheet(null); map.clearRoute(); }
  else if (a === 'tab-map' || a === 'tab-list') showTab(a === 'tab-list');
  else if (a === 'goto') {
    const r = reports.find(x => x.id === t.dataset.id);
    if (!r) return;
    showTab(false);
    map.flyTo(r.lon, r.lat, 18);
    repSheet(r);
  } else if (a === 'mod') {
    t.disabled = true;
    try { await moderate(t.dataset.id, t.dataset.s); refreshReports(); } catch (err) { toast(err.message); t.disabled = false; }
  } else if (a === 'logout') { await logout(); user = await ensureSession(); mod = false; refreshReports(); }
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'login') return;
  e.preventDefault();
  try { await moderatorLogin($('#email').value); toast('Controlla la posta: ti abbiamo mandato un link'); } catch (err) { toast(err.message); }
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('#modal').classList.contains('on')) { closeModal(); F = null; } else sheet(null);
});

function showTab(list) {
  $('#main').classList.toggle('list', list);
  $('#tMap').setAttribute('aria-pressed', !list);
  $('#tList').setAttribute('aria-pressed', list);
  if (!list) setTimeout(() => map.resize(), 0);
}

let tt;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.style.display = 'block';
  clearTimeout(tt);
  tt = setTimeout(() => { el.style.display = 'none'; }, 3200);
}

/* ---------------- avvio (in fondo: tutte le costanti sono già definite) ---------------- */
if (!configured) {
  document.body.innerHTML = `<div class="setup"><h2>Manca la configurazione</h2>
    <p>Imposta le variabili <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code>
    (in un file <code>.env</code> o nelle impostazioni di Vercel) e ripubblica. Istruzioni nel README.</p></div>`;
} else {
  init();
}
