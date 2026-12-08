import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import {
  configured, sb, ensureSession, isModerator, moderatorLogin, logout,
  benchesInBbox, nearestBench, nearestBenchFar, listReports, sendReport, moderate, deletePhoto, photoUrl,
} from './api.js';
import { createMap, MIN_BENCH_ZOOM } from './map.js';
import { Camera, getFix, watchPosition, haversine, maxGap } from './capture.js';
import { t, tv, lang, applyStatic, errText, fmtNumber, fmtDate } from './i18n.js';
import { preloadDetector, autoBlurFaces, attachBrush } from './privacy.js';
import CITIES from '../cities.json';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DUP_RADIUS = 12;
const NEAR_MAX_M = 3000;
const ME_ZOOM = 16;

let user = null, mod = false, reports = [], F = null, map = null;
let lastFix = null; // ultima posizione nota { lon, lat, acc, at }
const cam = new Camera();

/* ---------------- città ---------------- */
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* niente */ } },
};
const cityById = id => CITIES.find(c => c.id === id);
const cityAt = ([lon, lat]) => CITIES.find(c => lon >= c.bbox[0] && lat >= c.bbox[1] && lon <= c.bbox[2] && lat <= c.bbox[3]);
const cityName = c => c.names?.[lang] || c.names?.en || c.id;
let currentCity = cityById(store.get('sosta-city')) || cityById(import.meta.env.VITE_DEFAULT_CITY) || CITIES[0];

function selectCity(c) {
  currentCity = c;
  $('#city').value = c.id;
  store.set('sosta-city', c.id);
}

function setupCitySelect() {
  const sel = $('#city');
  sel.innerHTML = CITIES.map(c => `<option value="${c.id}">${esc(cityName(c))}</option>`).join('');
  sel.value = currentCity.id;
  sel.addEventListener('change', () => {
    selectCity(cityById(sel.value));
    sheet(null);
    map.clearRoute();
    map.goTo(currentCity.center, currentCity.zoom);
  });
  // Se l'utente sposta la mappa in un'altra città, il menu si aggiorna da solo.
  map.onMoveEnd(() => {
    const c = cityAt(map.center());
    if (c && c.id !== currentCity.id) selectCity(c);
  });
}

/* ---------------- posizione dell'utente ---------------- */
function setFix(fix) {
  lastFix = { ...fix, at: Date.now() };
  map.showMe(fix.lon, fix.lat);
}
let watching = false;
function startWatching() {
  if (watching) return;
  watching = true;
  watchPosition(setFix);
}

// All'apertura: se l'utente è in una delle città, la seleziona e centra la mappa su di lui.
async function locateAtStart() {
  try {
    const fix = await getFix({ timeout: 10000, good: 50, maxAcc: 500 });
    setFix(fix);
    const c = cityAt([fix.lon, fix.lat]);
    if (c) {
      selectCity(c);
      map.goTo([fix.lon, fix.lat], ME_ZOOM);
    }
    startWatching();
  } catch {
    // Permesso negato o GPS assente: resta sulla città scelta, senza pallino.
  }
}

async function locateMe() {
  const fix = freshFix();
  if (fix) { map.goTo([fix.lon, fix.lat], Math.max(ME_ZOOM, 16)); return; }
  try {
    const f = await getFix({ timeout: 10000, good: 30, maxAcc: 500 });
    setFix(f);
    map.goTo([f.lon, f.lat], ME_ZOOM);
    startWatching();
  } catch (e) {
    toast(errText(e, 'err.noFix'));
  }
}

/* ---------------- navigazione esterna ---------------- */
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
const googleNav = (lat, lon) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking&hl=${lang}`;
const appleNav = (lat, lon) => `https://maps.apple.com/?daddr=${lat},${lon}&dirflg=w`;
const navLinks = (lat, lon) => isApple
  ? `<a class="btn pri" href="${appleNav(lat, lon)}" target="_blank" rel="noopener">${t('nav.go')}</a>
     <a class="btn" href="${googleNav(lat, lon)}" target="_blank" rel="noopener">Google Maps</a>`
  : `<a class="btn pri" href="${googleNav(lat, lon)}" target="_blank" rel="noopener">${t('nav.go')}</a>`;
const fmtDist = m => (m < 1000 ? `${Math.round(m / 5) * 5} m` : `${fmtNumber(m / 1000, 1)} km`);
const walkMin = m => Math.max(1, Math.round((m * 1.3) / 80)); // ~4,8 km/h, percorso ~30% più lungo della linea d'aria
const freshFix = () => (lastFix && Date.now() - lastFix.at < 5 * 60e3 ? lastFix : null);

async function nearest(btn) {
  const label = btn.querySelector('span');
  btn.disabled = true;
  label.textContent = t('btn.searching');
  try {
    let fix = freshFix();
    if (!fix || fix.acc > 150) {
      fix = await getFix({ timeout: 10000, good: 25, maxAcc: 150 });
      setFix(fix);
    }
    const b = await nearestBenchFar(fix.lon, fix.lat, NEAR_MAX_M);
    if (!b) {
      map.clearRoute();
      map.goTo([fix.lon, fix.lat], ME_ZOOM);
      toast(t('near.none', { km: NEAR_MAX_M / 1000 }));
      return;
    }
    map.rememberBench(b);
    map.showRoute([fix.lon, fix.lat], [b.lon, b.lat]);
    benchSheet(b, { nearest: true });
  } catch (e) {
    toast(errText(e, 'near.fail'));
  } finally {
    btn.disabled = false;
    label.textContent = t('btn.nearest');
  }
}

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});

async function init() {
  applyStatic();
  map = createMap($('#map'), {
    center: currentCity.center,
    zoom: currentCity.zoom,
    lang,
    loadBenches: benchesInBbox,
    onBench: benchSheet,
    onReport: r => r && repSheet(r),
    onEmpty: () => { sheet(null); map.clearRoute(); },
    onZoom: z => { $('#zoomHint').hidden = z >= MIN_BENCH_ZOOM; },
    onLocate: locateMe,
  });
  setupCitySelect();
  locateAtStart();
  try {
    user = await ensureSession();
    mod = await isModerator();
  } catch (e) {
    toast(t('auth.fail'));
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
  // Stato delle panchine nate da segnalazioni: ultima segnalazione verificata collegata.
  const kids = {};
  for (const r of reports) {
    if (!r.parent_report_id || r.status !== 'verificata') continue;
    (kids[r.parent_report_id] ??= []).push(r);
  }
  for (const r of reports) {
    if (r.type !== 'nuova') continue;
    const list = (kids[r.id] || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    r.state = list.find(k => ['conferma', 'rotta', 'rimossa'].includes(k.type))?.type || null;
    r.dividersNow = list.find(k => k.attrs?.dividers)?.attrs.dividers || r.attrs?.dividers;
  }
  // Sulla mappa: le nuove panchine (non ancora assorbite da OSM) e le segnalazioni in attesa.
  // Le segnalazioni verificate su una panchina si vedono come stato della panchina stessa.
  map.setReports(reports.filter(r => (r.type === 'nuova' && !r.merged_bench_id) || r.status === 'verifica'));
  const pending = reports.filter(r => r.status === 'verifica' && (mod || r.user_id === user?.id)).length;
  $('#nPend').textContent = pending;
  $('#nPend').hidden = !pending;
  drawPanel();
}

/* ---------------- pannello segnalazioni ---------------- */
const when = d0 => {
  const d = (Date.now() - new Date(d0)) / 6e4;
  return d < 1 ? t('time.now') : d < 60 ? t('time.min', { n: Math.round(d) }) : d < 1440 ? t('time.h', { n: Math.round(d / 60) }) : fmtDate(d0);
};
const thumb = r => (r.photo_path
  ? `<img data-photo="${esc(r.photo_path)}" alt="${t('photo.alt')}">`
  : `<div class="nophoto">${t('photo.deleted')}</div>`);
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
    <h2>${t(mod ? 'panel.mod' : 'panel.mine')}</h2>
    <p class="hint">${t(mod ? 'panel.modHint' : 'panel.hint')}</p>
    ${mod ? `<div class="stats"><div><b>${count('verifica')}</b><span>${t('panel.toReview')}</span></div><div><b>${count('verificata')}</b><span>${t('panel.verified')}</span></div></div>` : ''}
    ${list.length ? list.map(r => `
      <div class="rep">${thumb(r)}<div>
        <span class="tag t-${r.status}">${t('status.' + r.status)}</span>${r.merged_bench_id ? `<span class="tag t-verificata">${t('status.merged')}</span>` : ''}<b>${t('type.' + r.type)}</b>
        <div class="hint tight">${t('panel.meta', { when: when(r.created_at), acc: Math.round(r.accuracy), gap: Math.round(r.gap_m ?? 0) })}</div>
        ${r.note ? `<div>${esc(r.note)}</div>` : ''}
        <div class="row"><button class="btn" data-act="goto" data-id="${r.id}">${t('panel.show')}</button>
        ${mod && r.status === 'verifica' ? `<button class="btn pri" data-act="mod" data-s="verificata" data-del="1" data-id="${r.id}">${t('panel.approveDel')}</button>
          <button class="btn" data-act="mod" data-s="verificata" data-id="${r.id}">${t('panel.approve')}</button>
          <button class="btn red" data-act="mod" data-s="scartata" data-del="1" data-id="${r.id}">${t('panel.reject')}</button>` : ''}
        ${mod && r.status === 'verificata' && r.photo_path ? `<button class="btn red" data-act="delphoto" data-id="${r.id}">${t('panel.delPhoto')}</button>` : ''}</div>
      </div></div>`).join('') : `<p class="empty">${t('panel.empty')}</p>`}
    <div class="note">
      ${isAnon
        ? `<details><summary>${t('login.q')}</summary>
             <form id="login" class="row"><input type="email" id="email" required placeholder="${t('login.ph')}" autocomplete="email"><button class="btn pri">${t('login.send')}</button></form></details>`
        : `${t('login.as', { email: esc(user.email) })} ${mod ? t('login.modTag') : ''} · <button class="link" data-act="logout">${t('logout')}</button>`}
      <p>${t('credits')} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.</p>
    </div>`;
  fillPhotos(p);
}

/* ---------------- schede sulla mappa ---------------- */
function sheet(html) {
  const s = $('#sheet');
  s.innerHTML = html ? `<button class="x" data-act="sheet-x" aria-label="${t('close')}">×</button>${html}` : '';
  s.classList.toggle('on', Boolean(html));
  if (html) fillPhotos(s);
}

const kv = (k, v) => (v != null && v !== '' ? `<dt>${t(k)}</dt><dd>${esc(tv(v))}</dd>` : '');

// Azioni proposte in base all'ultimo stato verificato della panchina.
function benchActions(state) {
  const btn = (k, label, cls = '') => `<button class="btn ${cls}" data-act="problem" data-k="${k}">${t(label)}</button>`;
  if (state === 'rimossa') return btn('conferma', 'act.back', 'pri') + btn('rotta', 'act.backDamaged');
  if (state === 'rotta') return btn('conferma', 'act.repaired', 'pri') + btn('rimossa', 'act.gone');
  return btn('rotta', 'act.damaged', 'amb') + btn('rimossa', 'act.gone') + btn('conferma', 'act.still');
}

function benchSheet(b, { nearest = false } = {}) {
  if (!b) return;
  // Panchina nata da una segnalazione verificata (non ancora in OpenStreetMap)
  const fromReport = b.source === 'report' || String(b.id).startsWith('r:');
  const fix = freshFix();
  const d = fix ? haversine([fix.lon, fix.lat], [b.lon, b.lat]) : null;
  if (!nearest) map.showRoute(fix ? [fix.lon, fix.lat] : null, [b.lon, b.lat]);
  sheet(`<h3>${t(nearest ? 'bench.nearest' : 'bench.title')}</h3>
    ${b.state === 'rotta' || b.state === 'rimossa' ? `<div class="state state-${b.state}">${t('state.' + b.state)}</div>` : ''}
    ${d != null ? `<div class="dist">${t('bench.dist', { d: fmtDist(d), min: walkMin(d) })}</div>` : ''}
    <dl class="kv">
    ${kv('attr.backrest', b.backrest)}${kv('attr.armrest', b.armrest)}${kv('attr.dividers', b.dividers)}${kv('attr.seats', b.seats)}${kv('attr.material', b.material)}${kv('attr.covered', b.covered)}
    <dt>${t('attr.source')}</dt><dd>${fromReport
      ? t('attr.sourceReport')
      : `<a href="https://www.openstreetmap.org/${b.id[0] === 'w' ? 'way' : 'node'}/${b.id.slice(1)}" target="_blank" rel="noopener">OpenStreetMap</a>`}</dd></dl>
    ${b.state === 'rimossa' ? '' : `<div class="row">${navLinks(b.lat, b.lon)}</div>`}
    <div class="row">${benchActions(b.state)}</div>`);
  sheet.bench = fromReport ? { ...b, reportId: String(b.id).slice(2) } : b;
}

function repSheet(r) {
  const a = { ...(r.attrs || {}), dividers: r.dividersNow ?? r.attrs?.dividers };
  const isBench = r.type === 'nuova' && r.status === 'verificata' && !r.merged_bench_id;
  const head = `<span class="tag t-${r.status}">${t('status.' + r.status)}</span>
    <h3>${t('type.' + r.type)}</h3><div class="hint tight">${when(r.created_at)} · GPS ±${Math.round(r.accuracy)} m</div>`;
  // Senza foto (cancellata dal moderatore) la scheda mostra solo i dati, senza riquadro vuoto.
  sheet(`${r.photo_path ? `<div class="rep flat">${thumb(r)}<div>${head}</div></div>` : head}
    ${isBench && (r.state === 'rotta' || r.state === 'rimossa') ? `<div class="state state-${r.state}">${t('state.' + r.state)}</div>` : ''}
    ${r.attrs ? `<dl class="kv">${kv('attr.backrest', a.backrest)}${kv('attr.armrest', a.armrest)}${kv('attr.dividers', a.dividers)}${kv('attr.seats', a.seats)}${kv('attr.material', a.material)}${kv('attr.shade', a.shade)}</dl>` : ''}
    ${r.note ? `<p>${esc(r.note)}</p>` : ''}
    ${isBench && r.state !== 'rimossa' ? `<div class="row">${navLinks(r.lat, r.lon)}</div>` : ''}
    ${isBench ? `<div class="row">${benchActions(r.state)}</div>` : ''}`);
  // Le azioni ("È danneggiata"…) si collegano alla segnalazione che ha creato la panchina.
  sheet.bench = isBench ? { id: 'r:' + r.id, reportId: r.id, lon: r.lon, lat: r.lat } : null;
}

/* ---------------- flusso di segnalazione ---------------- */
const modal = html => { $('#mcard').innerHTML = `<button class="x" data-act="close" aria-label="${t('close')}">×</button>${html}`; $('#modal').classList.add('on'); };
const closeModal = () => { $('#modal').classList.remove('on'); cam.close(); };
const steps = () => (F.type === 'nuova' ? 3 : 2);

function start(type, bench = null) {
  if (!user) return toast(t('auth.fail'));
  sheet(null);
  // Valori salvati come codici neutri (yes/no, wood…): si traducono in visualizzazione.
  F = { type, bench, attrs: { backrest: 'yes', armrest: 'no', dividers: 'no', seats: '2-3', material: 'wood', shade: 'no' }, note: '' };
  if (type === 'conferma') F.attrs = {}; // per le conferme i divisori sono facoltativi
  photoStep();
}

async function photoStep() {
  F.photo = null;
  F.canvas = null;
  preloadDetector();
  modal(`<div class="step">${t('step', { i: 1, n: steps() })}</div>
    <h2>${t(F.bench ? 'photo.titleBench' : 'photo.titleNew')}</h2>
    <p class="hint tight">${t('photo.frameHint')}</p>
    <div class="cam" id="cam"><video id="video" playsinline muted></video><div class="frame" aria-hidden="true"></div></div>
    <p class="hint" id="gpsMsg">${t('gps.searching')}</p>
    <div id="camBtns"><div class="row"><button class="btn amb big" id="shoot" data-act="shoot" disabled>${t('btn.shoot')}</button></div></div>`);
  if (!F.fixP) {
    F.fixP = getFix({ onUpdate: acc => { const m = $('#gpsMsg'); if (m) m.textContent = t('gps.found', { acc }); } });
    F.fixP.catch(() => {});
  }
  try {
    await cam.open($('#video'));
    $('#shoot').disabled = false;
  } catch (e) {
    $('#camBtns').innerHTML = `<p class="bad">${esc(errText(e, 'err.camDenied'))}</p>`;
  }
}

// Dopo lo scatto: si tiene solo l'area dentro la cornice, si sfocano i volti in automatico
// e l'utente può sfocare a mano targhe o persone rimaste visibili.
async function shoot() {
  const canvas = cam.grab($('#video'));
  cam.close();
  F.canvas = canvas;
  F.undo = [];
  F.brush = false;
  canvas.className = 'edit';
  $('#cam').replaceChildren(canvas);
  $('#camBtns').innerHTML = `
    <p class="hint tight" id="blurMsg">${t('blur.searching')}</p>
    <div class="row"><button class="btn" id="brushBtn" data-act="brush" aria-pressed="false">${t('blur.brush')}</button>
      <button class="btn" id="undoBtn" data-act="undo" disabled>${t('blur.undo')}</button></div>
    <div class="row"><button class="btn pri" id="okBtn" data-act="photo-ok" disabled>${t('btn.next')}</button>
      <button class="btn" data-act="reshoot">${t('btn.retake')}</button></div>`;
  const ctx = canvas.getContext('2d');
  attachBrush(canvas, {
    isOn: () => F?.brush,
    onStart: () => {
      F.undo.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (F.undo.length > 10) F.undo.shift();
      $('#undoBtn').disabled = false;
    },
  });
  let msg;
  try {
    const n = await autoBlurFaces(canvas);
    msg = n ? t('blur.found', { n }) : t('blur.none');
  } catch {
    msg = t('blur.unavailable');
  }
  if (F?.canvas !== canvas) return; // l'utente ha chiuso o rifatto la foto nel frattempo
  $('#blurMsg').textContent = `${msg} ${t('photo.checkHint')}`;
  $('#okBtn').disabled = false;
}

function toggleBrush(btn) {
  F.brush = !F.brush;
  btn.setAttribute('aria-pressed', F.brush);
  F.canvas.classList.toggle('brushing', F.brush);
  if (F.brush) $('#blurMsg').textContent = t('blur.brushOn');
}

function undoBrush() {
  const img = F.undo.pop();
  if (img) F.canvas.getContext('2d').putImageData(img, 0, 0);
  $('#undoBtn').disabled = !F.undo.length;
}

async function photoOk(btn) {
  btn.disabled = true;
  F.photo = await new Promise(ok => F.canvas.toBlob(ok, 'image/jpeg', 0.82));
  btn.textContent = t('btn.waitGps');
  try {
    F.gps = await F.fixP;
    setFix(F.gps);
  } catch (e) {
    modal(`<h2>${t('gps.unavailTitle')}</h2><p>${esc(errText(e, 'err.noFix'))}</p><div class="row"><button class="btn pri" data-act="restart">${t('btn.retry')}</button></div>`);
    return;
  }
  if (F.type === 'nuova') {
    closeModal();
    enterPlace();
    return;
  }
  const d = haversine([F.gps.lon, F.gps.lat], [F.bench.lon, F.bench.lat]);
  if (d > maxGap(F.gps.acc)) {
    modal(`<h2>${t('far.title')}</h2><p>${t('far.body', { d: Math.round(d) })}</p><div class="row"><button class="btn" data-act="close">${t('close')}</button></div>`);
    return;
  }
  F.pos = [F.bench.lon, F.bench.lat];
  detailsStep();
}

function placeCheck() {
  const d = Math.round(haversine(map.center(), [F.gps.lon, F.gps.lat]));
  const max = maxGap(F.gps.acc);
  const ok = d <= max;
  $('#placeMsg').innerHTML = `${t('place.msg', { acc: F.gps.acc, d })} ${ok ? `<span class="ok">${t('place.good')}</span>` : `<span class="bad">${t('place.far', { max })}</span>`}`;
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
  modal(`<div class="step">${t('dup.step')}</div>
    <h2>${t('dup.title', { d: Math.round(near.dist_m) })}</h2>
    <dl class="kv">${kv('attr.backrest', near.backrest || '—')}${kv('attr.material', near.material || '—')}</dl>
    <div class="row"><button class="btn pri" data-act="dup-yes">${t('dup.yes')}</button><button class="btn" data-act="dup-no">${t('dup.no')}</button></div>`);
}

// opts: [codice, etichetta]
const chips = (k, labelKey, opts) => `<fieldset><legend>${t(labelKey)}</legend><div class="chips">${opts
  .map(([v, label]) => `<button type="button" data-act="chip" data-k="${k}" data-v="${v}" aria-pressed="${F.attrs[k] === v}">${label}</button>`).join('')}</div></fieldset>`;

function detailsStep() {
  const n = steps();
  const yn = [['yes', t('val.yes')], ['no', t('val.no')]];
  const body = F.type === 'nuova'
    ? chips('backrest', 'attr.backrest', yn)
      + chips('armrest', 'attr.armrest', yn)
      + chips('dividers', 'attr.dividers', yn)
      + chips('seats', 'attr.seats', [['1', '1'], ['2-3', '2–3'], ['4+', '4+']])
      + chips('material', 'attr.material', ['wood', 'metal', 'stone', 'other'].map(m => [m, t('mat.' + m)]))
      + chips('shade', 'attr.shade', [...yn, ['partial', t('val.partial')]])
    : F.type === 'conferma'
      ? `<p>${t('det.confirm')}</p>` + chips('dividers', 'attr.dividers', yn)
      : `<p>${t(F.type === 'rotta' ? 'det.damaged' : 'det.gone')}</p>`;
  modal(`<div class="step">${t('step', { i: n, n })}</div><h2>${t('type.' + F.type)}</h2>${body}
    <fieldset><legend>${t('note.label')}</legend><textarea id="note" maxlength="280"
      placeholder="${t(F.type === 'rotta' ? 'note.phDamaged' : 'note.ph')}"></textarea></fieldset>
    <div class="row"><button class="btn amb big" data-act="send">${t('btn.send')}</button></div>`);
}

async function send(btn) {
  btn.disabled = true;
  btn.textContent = t('btn.sending');
  const report = {
    type: F.type,
    lon: F.pos[0], lat: F.pos[1],
    gps_lon: F.gps.lon, gps_lat: F.gps.lat, accuracy: F.gps.acc,
    bench_id: (F.bench && !F.bench.reportId ? F.bench.id : null) || (F.type === 'conferma' ? F.cand?.id : null) || null,
    parent_report_id: F.bench?.reportId || null,
    attrs: F.type === 'nuova' ? F.attrs : F.type === 'conferma' && F.attrs.dividers ? { dividers: F.attrs.dividers } : null,
    note: $('#note').value.trim() || null,
  };
  try {
    await sendReport(report, F.photo, user.id);
    closeModal();
    F = null;
    toast(t('sent'));
    refreshReports();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = t('btn.retry');
    toast(errText(e, 'send.fail'));
  }
}

/* ---------------- eventi ---------------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act;
  if (a === 'report') start('nuova');
  else if (a === 'nearest') nearest(el);
  else if (a === 'problem') start(el.dataset.k, sheet.bench);
  else if (a === 'shoot') shoot();
  else if (a === 'reshoot') photoStep();
  else if (a === 'restart') { F.fixP = null; photoStep(); }
  else if (a === 'brush') toggleBrush(el);
  else if (a === 'undo') undoBrush();
  else if (a === 'photo-ok') photoOk(el);
  else if (a === 'pin-ok') pinOk(el);
  else if (a === 'pin-cancel') { exitPlace(); F = null; }
  else if (a === 'dup-yes') { F.type = 'conferma'; F.attrs = {}; F.bench = { id: F.cand.id }; F.pos = [F.cand.lon, F.cand.lat]; detailsStep(); }
  else if (a === 'dup-no') { F.cand = null; detailsStep(); }
  else if (a === 'chip') { F.attrs[el.dataset.k] = el.dataset.v; for (const b of el.parentNode.children) b.setAttribute('aria-pressed', b === el); }
  else if (a === 'send') send(el);
  else if (a === 'close') { closeModal(); F = null; }
  else if (a === 'sheet-x') { sheet(null); map.clearRoute(); }
  else if (a === 'tab-map' || a === 'tab-list') showTab(a === 'tab-list');
  else if (a === 'goto') {
    const r = reports.find(x => x.id === el.dataset.id);
    if (!r) return;
    showTab(false);
    map.flyTo(r.lon, r.lat, 18);
    repSheet(r);
  } else if (a === 'mod' || a === 'delphoto') {
    const r = reports.find(x => x.id === el.dataset.id);
    if (!r) return;
    for (const b of el.parentNode.querySelectorAll('button')) b.disabled = true;
    try {
      // Le foto delle segnalazioni scartate si cancellano sempre (data-del="1").
      if (a === 'mod') await moderate(r.id, el.dataset.s);
      if (a === 'delphoto' || el.dataset.del) await deletePhoto(r);
      if (a === 'delphoto') toast(t('photo.delDone'));
    } catch (err) {
      toast(errText(err, 'mod.fail'));
    }
    refreshReports();
    map.reload(); // lo stato delle panchine (danneggiata / non più presente) può essere cambiato
  } else if (a === 'logout') { await logout(); user = await ensureSession(); mod = false; refreshReports(); }
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'login') return;
  e.preventDefault();
  try { await moderatorLogin($('#email').value); toast(t('login.sent')); } catch (err) { toast(err.message); }
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('#modal').classList.contains('on')) { closeModal(); F = null; } else { sheet(null); map?.clearRoute(); }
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
  document.documentElement.lang = lang;
  document.body.innerHTML = `<div class="setup"><h2>${t('setup.title')}</h2><p>${t('setup.body')}</p></div>`;
} else {
  init();
}
