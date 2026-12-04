// Validación y normalización de la cédula panameña.
// Formatos soportados (según el spec): numéricos por provincia (1-13), comarcas con sufijo
// AV/PI (ej. 1AV, 1PI) y prefijos de letra PE / E / N. Estructura: <prefijo>-<tomo>-<asiento>.
// No hay dígito verificador público, así que esto es un chequeo de FORMATO, no de existencia.

const ALPHA_PREFIX = new Set(['PE', 'E', 'N']);
const COMARCA_SUFFIX = new Set(['AV', 'PI']);

const MAX_TOMO_DIGITS = 5;
const MAX_ASIENTO_DIGITS = 6;

function normalizePrefix(seg) {
  if (ALPHA_PREFIX.has(seg)) return seg;
  const m = seg.match(/^0*(\d{1,2})(AV|PI)?$/);
  if (!m) return null;
  const province = Number(m[1]);
  if (province < 1 || province > 13) return null;
  const suffix = m[2] || '';
  if (suffix && !COMARCA_SUFFIX.has(suffix)) return null;
  return `${province}${suffix}`;
}

// Quita ceros a la izquierda conservando al menos un dígito; valida longitud.
function normalizeNumber(seg, maxLen) {
  if (!/^\d+$/.test(seg)) return null;
  const stripped = seg.replace(/^0+(?=\d)/, '');
  if (stripped.length < 1 || stripped.length > maxLen) return null;
  return stripped;
}

// Devuelve la cédula en forma canónica (ej. "8-123-456") o null si el formato es inválido.
export function normalizeCedula(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).toUpperCase().replace(/\s+/g, '');
  if (!s) return null;

  const parts = s.split('-');
  if (parts.length !== 3) return null;

  const prefix = normalizePrefix(parts[0]);
  if (prefix === null) return null;

  const tomo = normalizeNumber(parts[1], MAX_TOMO_DIGITS);
  if (tomo === null) return null;

  const asiento = normalizeNumber(parts[2], MAX_ASIENTO_DIGITS);
  if (asiento === null) return null;

  return `${prefix}-${tomo}-${asiento}`;
}

export function isValidCedula(raw) {
  return normalizeCedula(raw) !== null;
}

// Pre-filtro de forma de cédula dentro de texto libre; normalizeCedula hace la validación real.
const CEDULA_LIKE = /\b(?:PE|E|N|\d{1,2}(?:AV|PI)?)-\d{1,5}-\d{1,6}\b/gi;

// Reemplaza cada cédula válida hallada en un texto por ***-***-<last4>. Se usa para NO persistir
// la cédula en claro en transcripts de conversación (DB/UI). Devuelve el texto redactado.
export function redactCedulas(text) {
  if (typeof text !== 'string' || !text) return text;
  return text.replace(CEDULA_LIKE, (m) => (normalizeCedula(m) !== null ? `***-***-${last4(m)}` : m));
}

// Primera cédula válida (forma canónica) encontrada en un texto libre, o null.
export function findCedula(text) {
  if (typeof text !== 'string' || !text) return null;
  const matches = text.match(CEDULA_LIKE) || [];
  for (const m of matches) {
    const norm = normalizeCedula(m);
    if (norm !== null) return norm;
  }
  return null;
}

// Últimos 4 dígitos (para enmascarar en la UI: ***-***-1234). Usa la forma normalizada si es válida.
export function last4(raw) {
  const norm = normalizeCedula(raw);
  const digits = (norm ?? String(raw ?? '')).replace(/\D/g, '');
  return digits.slice(-4);
}
