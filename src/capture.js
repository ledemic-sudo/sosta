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
    if (!('geolocation' in navigator)) return reject(new Error('Questo dispositivo non ha il GPS'));
    let best = null;
    const finish = () => {
      navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      if (!best) reject(new Error('Posizione non disponibile: controlla che il GPS sia attivo'));
      else if (best.acc > maxAcc) reject(new Error(`Segnale GPS troppo debole (±${Math.round(best.acc)} m). Spostati all'aperto e riprova.`));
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
          reject(new Error('Serve il permesso di usare la posizione'));
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout },
    );
    const timer = setTimeout(finish, timeout);
  });
}

export class Camera {
  async open(video) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Il browser non permette di usare la fotocamera');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      });
    } catch {
      throw new Error('Serve il permesso di usare la fotocamera');
    }
    video.srcObject = this.stream;
    await video.play();
  }

  // Cattura un fotogramma, ridimensionato a max 1280 px. Il JPEG prodotto
  // dal canvas non contiene dati EXIF.
  shot(video, max = 1280) {
    const k = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(video.videoWidth * k);
    c.height = Math.round(video.videoHeight * k);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
  }

  close() {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
  }
}
