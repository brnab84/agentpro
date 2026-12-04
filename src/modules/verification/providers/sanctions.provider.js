// Señal de sanciones (gratis): cotejo del nombre contra OFAC SDN + ONU (ya descargadas
// por el job en la colección SanctionEntry). Coincidencia de nombre → warn (puede ser
// homónimo). La elevación a 'critical' por nº de documento coincidente queda pendiente
// (las listas que parseamos no traen el nº de documento), así que acá solo warn.
import { SanctionEntry } from '../../../models/SanctionEntry.js';
import { nameTokens, bestNameMatch } from '../sanctions.match.js';
import { WEIGHTS } from '../verification.score.js';

const SOURCE_LABEL = { OFAC: 'OFAC SDN', UN: 'UN Consolidated' };

export async function run({ fullName }) {
  if (!fullName) {
    return { key: 'sanctions', source: 'sanctions', outcome: 'unavailable', weight: 0, detail: 'Sin nombre para cotejar sanciones' };
  }

  // Si las listas aún no se descargaron, no afirmamos "sin coincidencias": unavailable.
  const total = await SanctionEntry.estimatedDocumentCount();
  if (!total) {
    return { key: 'sanctions', source: 'sanctions', outcome: 'unavailable', weight: 0, detail: 'Listas de sanciones aún no cargadas' };
  }

  const tokens = nameTokens(fullName);
  if (!tokens.length) {
    return { key: 'sanctions', source: 'sanctions', outcome: 'unavailable', weight: 0, detail: 'Nombre no analizable' };
  }

  const candidates = await SanctionEntry.find({ tokens: { $in: tokens } }).limit(2000).lean();
  let best = null;
  for (const c of candidates) {
    const m = bestNameMatch(fullName, c.names && c.names.length ? c.names : [c.name]);
    if (m.matched && (!best || m.score > best.score)) best = { score: m.score, entry: c };
  }

  if (!best) {
    return { key: 'sanctions', source: 'sanctions', outcome: 'pass', weight: 0, detail: 'Sin coincidencias en OFAC/ONU' };
  }

  const src = SOURCE_LABEL[best.entry.source] || best.entry.source;
  return {
    key: best.entry.source === 'OFAC' ? 'sanctions_ofac' : 'sanctions_un',
    source: src,
    outcome: 'warn',
    weight: WEIGHTS.sanctions.warn,
    detail: `Posible coincidencia de nombre en ${src} (revisar; puede ser homónimo)`,
    evidence: { name: best.entry.name, source: src, score: Number(best.score.toFixed(3)) },
  };
}
