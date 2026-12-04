// Cálculo del score de confiabilidad. Función PURA: recibe las señales y devuelve
// { score, level, degraded }. Sin acceso a la base de datos. Cubierta por tests.

export const BASE_SCORE = 70;

// Umbrales de nivel: green >= 75, yellow 40-74, red < 40.
export const LEVEL_THRESHOLDS = { green: 75, yellow: 40 };

// Tabla de pesos (puntos) — fuente única de verdad. Los providers la referencian para
// setear el `weight`/`outcome` de cada señal; computeScore solo suma los weights guardados.
// Es una constante configurable: tocar acá cambia el scoring en todo el sistema.
export const WEIGHTS = {
  cedula_format:        { pass: 5, fail: -30 },
  phone:                { pass: 5, warn: -15 },  // móvil PA válido vs inválido / otro país
  email:                { warn: -10 },           // dominio descartable
  name_consistency:     { pass: 5, warn: -5 },   // fullName vs alias de WhatsApp
  internal_completed:   { perVisit: 5, max: 15 },// visitas previas ok (+5 c/u, tope +15)
  internal_noshow:      { each: -10 },           // ausencia previa
  internal_late_cancel: { each: -5 },            // cancelación < 2 h
  velocity:             { warn: -15, fail: -30 },// muchas citas; varias cédulas = fail
  sanctions:            { warn: -25 },           // solo nombre (id coincidente => critical)
  interpol:             { warn: -30 },           // solo nombre (+dob/nacionalidad => critical)
  didit:                { pass: 20, fail: -40 }, // fase paga: full_match / no_match
};

export function levelFor(score) {
  if (score >= LEVEL_THRESHOLDS.green) return 'green';
  if (score >= LEVEL_THRESHOLDS.yellow) return 'yellow';
  return 'red';
}

/**
 * Política de confirmación (PURA): ¿hace falta un override con motivo para confirmar la visita?
 * Solo cuando el tenant bloquea por debajo del mínimo (blockBelowMin) y hay un score que no
 * alcanza el mínimo. Sin score (null/undefined) nunca bloquea. minScore por defecto 40.
 * @param {{blockBelowMin?:boolean, minScore?:number, trustScore?:number|null}} opts
 * @returns {boolean}
 */
export function needsConfirmOverride({ blockBelowMin, minScore, trustScore } = {}) {
  if (!blockBelowMin) return false;
  if (trustScore === null || trustScore === undefined) return false;
  const min = typeof minScore === 'number' ? minScore : LEVEL_THRESHOLDS.yellow;
  return trustScore < min;
}

/**
 * Calcula el score a partir de las señales.
 * @param {Array<{outcome:string, weight?:number}>} signals
 * @returns {{score:number, level:'green'|'yellow'|'red', degraded:boolean}}
 *
 * Reglas:
 *  - Base 70, se suman/restan los `weight` de cada señal.
 *  - Un `outcome: 'critical'` se impone: score 0, level red (lista negra, sanción con id
 *    coincidente, o Interpol con nombre + dob/nacionalidad).
 *  - Las señales `unavailable` no suman ni restan.
 *  - Si más de la mitad de las señales son `unavailable`, el nivel es como mínimo yellow
 *    (degraded = true) y el informe debe aclararlo.
 *  - Resultado acotado a 0–100.
 */
export function computeScore(signals = []) {
  const list = Array.isArray(signals) ? signals.filter(Boolean) : [];

  const unavailable = list.filter((s) => s.outcome === 'unavailable').length;
  const degraded = list.length > 0 && unavailable > list.length / 2;

  // Crítico: se impone sobre cualquier suma.
  if (list.some((s) => s.outcome === 'critical')) {
    return { score: 0, level: 'red', degraded };
  }

  let raw = BASE_SCORE;
  for (const s of list) {
    if (s.outcome === 'unavailable') continue;
    const w = Number(s.weight);
    if (Number.isFinite(w)) raw += w;
  }

  const score = Math.max(0, Math.min(100, Math.round(raw)));
  let level = levelFor(score);
  if (degraded && level === 'red') level = 'yellow';

  return { score, level, degraded };
}
