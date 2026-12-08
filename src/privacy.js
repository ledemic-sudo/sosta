// Privacy delle foto, tutto sul telefono: niente lascia il dispositivo prima dell'invio.
//  1. sfocatura automatica dei volti (MediaPipe Face Detector, caricato al primo uso)
//  2. pennello per sfocare a mano targhe, persone, insegne
// La "sfocatura" è una pixelatura a blocchi grandi: non reversibile e funziona su tutti i browser.

const MP_VERSION = '0.10.14';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

let detectorP = null;
function loadDetector() {
  if (!detectorP) {
    detectorP = (async () => {
      const mp = await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`);
      const files = await mp.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
      return mp.FaceDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.4,
      });
    })();
    detectorP.catch(() => { detectorP = null; });
  }
  return detectorP;
}

// Da chiamare quando si apre la fotocamera: il modello si scarica mentre l'utente inquadra.
export function preloadDetector() { loadDetector().catch(() => {}); }

// Il modello è pensato per volti vicini: per trovare anche quelli piccoli/lontani
// analizziamo l'immagine intera e poi riquadri sovrapposti più piccoli.
function regions(W, H) {
  const out = [[0, 0, W, H]];
  for (const [n, f] of [[2, 0.6], [3, 0.42]]) {
    const tw = W * f, th = H * f;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      out.push([((W - tw) * i) / (n - 1), ((H - th) * j) / (n - 1), tw, th]);
    }
  }
  return out;
}

async function findFaces(canvas) {
  const det = await loadDetector();
  const boxes = [];
  const tile = document.createElement('canvas');
  for (const [x, y, w, h] of regions(canvas.width, canvas.height)) {
    tile.width = Math.round(w);
    tile.height = Math.round(h);
    tile.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, tile.width, tile.height);
    for (const d of det.detect(tile).detections) {
      const b = d.boundingBox;
      boxes.push({ x: x + b.originX, y: y + b.originY, w: b.width, h: b.height });
    }
  }
  return boxes;
}

export function pixelate(ctx, x, y, w, h) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
  w = Math.min(W - x, Math.ceil(w)); h = Math.min(H - y, Math.ceil(h));
  if (w < 2 || h < 2) return;
  const block = Math.max(8, Math.round(Math.max(w, h) / 6));
  const sw = Math.max(1, Math.ceil(w / block)), sh = Math.max(1, Math.ceil(h / block));
  const tmp = document.createElement('canvas');
  tmp.width = sw; tmp.height = sh;
  tmp.getContext('2d').drawImage(ctx.canvas, x, y, w, h, 0, 0, sw, sh);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, sw, sh, x, y, w, h);
  ctx.restore();
}

// Sfoca i volti trovati (con un margine per capelli e orecchie). Restituisce quanti ne ha sfocati.
export async function autoBlurFaces(canvas, timeoutMs = 15000) {
  const boxes = await Promise.race([
    findFaces(canvas),
    new Promise((_, ko) => setTimeout(() => ko(new Error('timeout')), timeoutMs)),
  ]);
  const ctx = canvas.getContext('2d');
  for (const b of boxes) pixelate(ctx, b.x - b.w * 0.3, b.y - b.h * 0.45, b.w * 1.6, b.h * 1.8);
  // Volti trovati più volte (riquadri sovrapposti) contano una volta sola.
  const unique = boxes.filter((b, i) => !boxes.slice(0, i).some(o =>
    Math.abs(o.x + o.w / 2 - (b.x + b.w / 2)) < Math.max(o.w, b.w) / 2 && Math.abs(o.y + o.h / 2 - (b.y + b.h / 2)) < Math.max(o.h, b.h) / 2));
  return unique.length;
}

// Pennello: con il dito (o il mouse) si pixela l'area sotto il tratto.
export function attachBrush(canvas, { isOn, onStart }) {
  const ctx = canvas.getContext('2d');
  let drawing = false, last = null;
  const at = e => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
  };
  const dab = ([x, y]) => {
    const s = canvas.width * 0.09;
    pixelate(ctx, x - s / 2, y - s / 2, s, s);
  };
  canvas.addEventListener('pointerdown', e => {
    if (!isOn()) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    onStart?.();
    drawing = true;
    last = at(e);
    dab(last);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drawing) return;
    const p = at(e);
    const step = canvas.width * 0.03;
    const dist = Math.hypot(p[0] - last[0], p[1] - last[1]);
    for (let i = 1; i <= Math.ceil(dist / step); i++) {
      const k = Math.min(1, (i * step) / dist);
      dab([last[0] + (p[0] - last[0]) * k, last[1] + (p[1] - last[1]) * k]);
    }
    last = p;
  });
  const end = () => { drawing = false; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}
