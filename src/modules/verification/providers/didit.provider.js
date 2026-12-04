// Provider PAGO (Didit) — FASE PAGA, APAGADO POR DEFECTO.
//
// ⛔ BLOQUEADO: requiere confirmar con Didit que existe una consulta SIN selfie para Panamá
// (validación de cédula + nombre contra el Tribunal Electoral). El servicio documentado
// `pan_cedula_sib_plus` (POST https://verification.didit.me/v3/database-validation/, header
// x-api-key, campos issuing_state=PAN, services, personal_number y selfie) EXIGE selfie, así que
// NO sirve para la verificación invisible (el visitante solo entrega nombre + cédula).
//
// Hasta confirmar el endpoint sin selfie, este provider NO hace ninguna llamada paga: devuelve
// siempre `unavailable` con costo 0. Cuando Didit confirme la consulta sin documento, completar el
// scaffold de abajo y poner DIDIT_ENABLED = true. Nunca loguear la cédula.
import { env } from '../../../config/env.js';

// ⛔ No activar hasta confirmar con Didit la consulta sin selfie para Panamá.
const DIDIT_ENABLED = false;

// Costo aproximado por consulta (USD). Se registra en VerificationReport.providerCost cuando el
// provider real devuelva un resultado, para el control de cupo/cobro en billing.
export const DIDIT_COST_USD = 1.5;

function unavailable(detail) {
  return { key: 'didit', source: 'didit', outcome: 'unavailable', weight: 0, cost: 0, detail };
}

/**
 * @param {object} ctx  incluye `nationalId` (cédula en texto plano, solo en el flujo pago) y `fullName`.
 *                       La cédula se envía únicamente a la API de Didit por HTTPS; nunca se loguea ni persiste.
 */
export async function run(ctx = {}) {
  // Sin confirmación del endpoint sin selfie, sin key o sin cédula → fuente no disponible (costo 0).
  if (!DIDIT_ENABLED || !env.diditApiKey || !ctx.nationalId) {
    return unavailable('Didit (pago) no disponible: pendiente confirmar la consulta sin selfie para Panamá');
  }

  // ── Scaffold de la llamada real (NO se ejecuta mientras DIDIT_ENABLED = false) ────────────────
  // Cuando Didit confirme la consulta sin documento:
  //   const res = await fetch(`${DIDIT_BASE}/<endpoint-sin-selfie>/`, {
  //     method: 'POST',
  //     headers: { 'x-api-key': env.diditApiKey, 'content-type': 'application/json' },
  //     body: JSON.stringify({ issuing_state: 'PAN', personal_number: ctx.nationalId, name: ctx.fullName }),
  //   });
  //   if (!res.ok) return unavailable('Didit: respuesta no OK');
  //   const data = await res.json();
  //   const matched = data?.status === 'full_match';
  //   return matched
  //     ? { key:'didit', source:'didit', outcome:'pass', weight: WEIGHTS.didit.pass, cost: DIDIT_COST_USD,
  //         detail: 'Didit: cédula + nombre coinciden (full_match)' }
  //     : { key:'didit', source:'didit', outcome:'fail', weight: WEIGHTS.didit.fail, cost: DIDIT_COST_USD,
  //         detail: 'Didit: la cédula/nombre no coincide (no_match)' };
  return unavailable('Didit: implementación de la consulta sin selfie pendiente');
}
