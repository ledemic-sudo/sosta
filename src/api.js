// Tutto quello che parla con Supabase.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configured = Boolean(url && key);
export const sb = configured ? createClient(url, key) : null;

// Chi segnala entra in modo anonimo (nessuna registrazione richiesta).
export async function ensureSession() {
  const { data: { session } } = await sb.auth.getSession();
  if (session) return session.user;
  const { data, error } = await sb.auth.signInAnonymously();
  if (error) throw error;
  return data.user;
}

export async function isModerator() {
  const { data, error } = await sb.rpc('is_moderator');
  return !error && Boolean(data);
}

export async function moderatorLogin(email) {
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin } });
  if (error) throw error;
}

export async function logout() {
  await sb.auth.signOut();
}

export async function benchesInBbox([minLon, minLat, maxLon, maxLat]) {
  const { data, error } = await sb.rpc('benches_in_bbox', {
    min_lon: minLon, min_lat: minLat, max_lon: maxLon, max_lat: maxLat,
  });
  if (error) throw error;
  return data || [];
}

export async function nearestBench(lon, lat, radius = 12) {
  const { data, error } = await sb.rpc('nearest_bench', { p_lon: lon, p_lat: lat, radius_m: radius });
  if (error) throw error;
  return data?.[0] || null;
}

// Panchina più vicina entro maxM metri (richiede supabase/002-panchina-vicina.sql).
export async function nearestBenchFar(lon, lat, maxM = 3000) {
  const { data, error } = await sb.rpc('nearest_benches', { p_lon: lon, p_lat: lat, max_m: maxM, n: 1 });
  if (error) throw error;
  return data?.[0] || null;
}

// Le regole del database decidono cosa torna: verificate per tutti,
// più le proprie; i moderatori vedono tutto.
export async function listReports() {
  const { data, error } = await sb
    .from('reports')
    .select('*')
    .neq('status', 'scartata')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return data || [];
}

export async function sendReport(report, photo, userId) {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const up = await sb.storage.from('photos').upload(path, photo, { contentType: 'image/jpeg' });
  if (up.error) throw up.error;
  const { data, error } = await sb.from('reports').insert({ ...report, photo_path: path }).select().single();
  if (error) {
    await sb.storage.from('photos').remove([path]);
    throw error;
  }
  return data;
}

export async function moderate(id, status) {
  const { error } = await sb.from('reports').update({ status }).eq('id', id);
  if (error) throw error;
}

// Cancella la foto dallo Storage e la scollega dalla segnalazione (solo moderatori).
export async function deletePhoto(report) {
  if (!report.photo_path) return;
  const { error: e1 } = await sb.storage.from('photos').remove([report.photo_path]);
  if (e1) throw e1;
  const { error: e2 } = await sb.from('reports').update({ photo_path: null }).eq('id', report.id);
  if (e2) throw e2;
}

const urlCache = new Map();
export async function photoUrl(path) {
  if (urlCache.has(path)) return urlCache.get(path);
  const { data, error } = await sb.storage.from('photos').createSignedUrl(path, 3600);
  if (error) return null;
  urlCache.set(path, data.signedUrl);
  return data.signedUrl;
}
