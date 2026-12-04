// Señal de Interpol (gratis): consulta en vivo a las notificaciones rojas PÚBLICAS.
// Best-effort y HONESTO: nos identificamos con un User-Agent propio (no falseamos un
// navegador). La API pública puede bloquear por IP/UA; ante cualquier error/no-200
// devolvemos 'unavailable' (no penaliza ni evade el bloqueo). Coincidencia de nombre →
// warn (posible homónimo); nombre + dob/nacionalidad → critical. Cache 24 h.
import { normalizeName, jaroWinkler, NAME_MATCH_THRESHOLD } from '../sanctions.match.js';
import { WEIGHTS } from '../verification.score.js';
import { env } from '../../../config/env.js';

const TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const UA = 'AgentPro/1.0 (visitor-verification; compliance check)';
const cache = new Map(); // key -> { at, signal }

const unavailable = (detail) => ({ key: 'interpol', source: 'Interpol', outcome: 'unavailable', weight: 0, detail });
const pass = (detail) => ({ key: 'interpol', source: 'Interpol', outcome: 'pass', weight: 0, detail });
function remember(key, signal) { cache.set(key, { at: Date.now(), signal }); return signal; }

function sortedNorm(s) { return normalizeName(s).split(' ').filter(Boolean).sort().join(' '); }

export async function run({ fullName, nationality, dob }) {
  if (!fullName) return unavailable('Sin nombre para cotejar Interpol');

  const key = `${normalizeName(fullName)}|${nationality || ''}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.signal;

  const parts = normalizeName(fullName).split(' ').filter(Boolean);
  const forename = parts[0] || '';
  const surname = parts.length > 1 ? parts.slice(1).join(' ') : parts[0] || '';

  let data;
  try {
    const url = new URL(env.interpolRedApiUrl);
    url.searchParams.set('forename', forename);
    url.searchParams.set('name', surname);
    if (nationality) url.searchParams.set('nationality', nationality);
    url.searchParams.set('resultPerPage', '20');
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': UA, Accept: 'application/json' } });
    // Si bloquea (p.ej. 403) o falla: unavailable. No evadimos el bloqueo.
    if (!res.ok) return remember(key, unavailable(`Interpol no disponible (HTTP ${res.status})`));
    data = await res.json();
  } catch {
    return remember(key, unavailable('Interpol no disponible (error o timeout)'));
  }

  const notices = data?._embedded?.notices || [];
  const target = sortedNorm(fullName);
  let best = null;
  for (const n of notices) {
    const score = jaroWinkler(target, sortedNorm(`${n.forename || ''} ${n.name || ''}`));
    if (score < NAME_MATCH_THRESHOLD) continue;
    const natMatch = !!nationality && Array.isArray(n.nationalities) && n.nationalities.includes(nationality);
    const dobMatch = !!dob && !!n.date_of_birth && String(n.date_of_birth).includes(String(dob));
    if (!best || score > best.score) best = { score, natMatch, dobMatch, cand: `${n.forename || ''} ${n.name || ''}`.trim() };
  }

  if (!best) return remember(key, pass('Sin coincidencias en notificaciones rojas públicas de Interpol'));
  if (best.natMatch || best.dobMatch) {
    return remember(key, { key: 'interpol', source: 'Interpol', outcome: 'critical', weight: 0, detail: 'Coincidencia en notificación roja de Interpol (nombre + fecha de nacimiento o nacionalidad)', evidence: { match: best.cand } });
  }
  return remember(key, { key: 'interpol', source: 'Interpol', outcome: 'warn', weight: WEIGHTS.interpol.warn, detail: 'Posible coincidencia de nombre en notificaciones rojas de Interpol (revisar; puede ser homónimo)', evidence: { match: best.cand } });
}
