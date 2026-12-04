// Señal de consistencia de nombre (gratis, pura): nombre informado vs. alias del perfil
// (ej. nombre de WhatsApp). Sin coincidencia → warn leve (es común usar apodos).
import { WEIGHTS } from '../verification.score.js';

const SIGNAL = 'name_consistency';
const SOURCE = 'internal';

function tokens(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // sin tildes
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2); // ignorar iniciales sueltas / ruido
}

export async function run({ fullName, displayName }) {
  if (!fullName || !displayName) {
    return { key: SIGNAL, source: SOURCE, outcome: 'unavailable', weight: 0, detail: 'Sin datos para comparar nombres' };
  }

  const legal = new Set(tokens(fullName));
  const profile = tokens(displayName);
  const overlap = profile.filter((t) => legal.has(t)).length;

  if (overlap >= 1) {
    return { key: SIGNAL, source: SOURCE, outcome: 'pass', weight: WEIGHTS.name_consistency.pass, detail: 'El nombre informado coincide con el del perfil' };
  }
  return { key: SIGNAL, source: SOURCE, outcome: 'warn', weight: WEIGHTS.name_consistency.warn, detail: 'El nombre informado no coincide con el alias del perfil' };
}
