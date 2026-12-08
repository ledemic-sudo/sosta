// Fotocamera (solo scatto dal vivo, niente galleria) e GPS.

export const MAX_ACCURACY = 50;              // oltre ±50 m il GPS non è affidabile
export const maxGap = acc => Math.max(30, 2 * acc); // stessa regola del database

export function haversine([lon1, lat1], [lon2, lat2]) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Ascolta il GPS finché la precisione è buona (≤15 m) o scade il tempo,
 * e restituisce la lettura migliore. onUpdate riceve la precisione corrente.
 */
export function getFix({ timeout = 20000, good = 15, maxAcc = MAX_ACCURACY, onUpdate } = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('err.noGeo'));
    let best = null;
    const finish = () => {
      navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      if (!best) reject(new Error('err.noFix'));
      else if (best.acc > maxAcc) reject(Object.assign(new Error('err.weakGps'), { vars: { acc: Math.round(best.acc) } }));
      else resolve(best);
    };
    const id = navigator.geolocation.watchPosition(
      p => {
        const fix = { lon: p.coords.longitude, lat: p.coords.latitude, acc: Math.round(p.coords.accuracy) };
        if (!best || fix.acc < best.acc) best = fix;
        onUpdate?.(best.acc);
        if (best.acc <= good) finish();
      },
      err => {
        if (err.code === err.PERMISSION_DENIED) {
          navigator.geolocation.clearWatch(id);
          clearTimeout(timer);
          reject(new Error('err.geoDenied'));
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout },
    );
    const timer = setTimeout(finish, timeout);
  });
}

// Segue la posizione finché l'app è aperta (per il pallino "Sei qui").
export function watchPosition(onFix) {
  if (!('geolocation' in navigator)) return () => {};
  const id = navigator.geolocation.watchPosition(
    p => onFix({ lon: p.coords.longitude, lat: p.coords.latitude, acc: Math.round(p.coords.accuracy) }),
    () => {},
    { enableHighAccuracy: true, maximumAge: 10000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

export class Camera {
  async open(video) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('err.noCamApi');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      });
    } catch {
      throw new Error('err.camDenied');
    }
    video.srcObject = this.stream;
    await video.play();
  }

  // Cattura solo la parte dentro la cornice (frac = lato della cornice rispetto al riquadro
  // visibile), ridimensionata a max 1280 px. Restituisce un canvas da ritoccare.
  // Il JPEG che se ne ricava non contiene dati EXIF.
  grab(video, frac = 0.84, max = 1280) {
    const vw = video.videoWidth, vh = video.videoHeight;
    const cw = video.clientWidth || vw, ch = video.clientHeight || vh;
    const s = Math.max(cw / vw, ch / vh); // il video è mostrato con object-fit: cover
    const ox = (vw * s - cw) / 2, oy = (vh * s - ch) / 2;
    const fw = cw * frac, fh = ch * frac, fx = (cw - fw) / 2, fy = (ch - fh) / 2;
    const sx = (fx + ox) / s, sy = (fy + oy) / s, sw = fw / s, sh = fh / s;
    const k = Math.min(1, max / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.round(sw * k);
    c.height = Math.round(sh * k);
    c.getContext('2d').drawImage(video, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  }

  close() {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
  }
}
