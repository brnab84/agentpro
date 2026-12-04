// Utilidades PURAS de matching de nombres contra listas de sanciones (OFAC/ONU).
// Normalización (sin tildes, tokens ordenados) + Jaro-Winkler. Sin acceso a DB.

// Normaliza un nombre: minúsculas, sin tildes, solo alfanumérico + espacios, colapsado.
export function normalizeName(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Tokens de un nombre (>=2 chars), ordenados y únicos — para indexar y pre-filtrar candidatos.
export function nameTokens(s) {
  const set = new Set(normalizeName(s).split(' ').filter((t) => t.length >= 2));
  return [...set].sort();
}

// Nombre canónico con tokens ordenados (para comparar "Juan Pérez" vs "Pérez Juan").
function sortedName(s) {
  return nameTokens(s).join(' ');
}

// Distancia de Jaro entre dos strings.
export function jaro(a, b) {
  if (a === b) return 1;
  const s1 = a || '';
  const s2 = b || '';
  const len1 = s1.length;
  const len2 = s2.length;
  if (len1 === 0 || len2 === 0) return 0;

  const matchDistance = Math.max(0, Math.floor(Math.max(len1, len2) / 2) - 1);
  const s1Matches = new Array(len1).fill(false);
  const s2Matches = new Array(len2).fill(false);

  let matches = 0;
  for (let i = 0; i < len1; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, len2);
    for (let j = start; j < end; j++) {
      if (s2Matches[j] || s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }
  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < len1; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) transpositions++;
    k++;
  }
  transpositions /= 2;

  return (matches / len1 + matches / len2 + (matches - transpositions) / matches) / 3;
}

// Jaro-Winkler: bonus por prefijo común (hasta 4, factor 0.1).
export function jaroWinkler(a, b) {
  const j = jaro(a, b);
  const s1 = a || '';
  const s2 = b || '';
  let prefix = 0;
  const maxPrefix = Math.min(4, s1.length, s2.length);
  for (let i = 0; i < maxPrefix; i++) {
    if (s1[i] === s2[i]) prefix++;
    else break;
  }
  return j + prefix * 0.1 * (1 - j);
}

// Umbral de coincidencia fuzzy por nombre (según el spec).
export const NAME_MATCH_THRESHOLD = 0.92;

/**
 * Compara el nombre de una persona contra una lista de nombres candidatos.
 * Usa la forma normalizada con tokens ordenados (robusta al orden del nombre).
 * @returns {{ score:number, matched:boolean, candidate:string|null }}
 */
export function bestNameMatch(personName, candidateNames = []) {
  const target = sortedName(personName);
  if (!target) return { score: 0, matched: false, candidate: null };
  let best = { score: 0, matched: false, candidate: null };
  for (const cand of candidateNames) {
    const score = jaroWinkler(target, sortedName(cand));
    if (score > best.score) best = { score, matched: score >= NAME_MATCH_THRESHOLD, candidate: cand };
  }
  return best;
}
