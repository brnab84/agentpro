// Señal de teléfono (gratis): válido, de Panamá (+507), móvil/fijo. Sin red.
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { WEIGHTS } from '../verification.score.js';

const SIGNAL = 'phone';
const SOURCE = 'libphonenumber';

export async function run({ phone }) {
  if (!phone) {
    return { key: SIGNAL, source: SOURCE, outcome: 'unavailable', weight: 0, detail: 'Sin teléfono para evaluar' };
  }

  // E.164 tiene entre 7 y 15 dígitos. Fuera de ese rango no es un teléfono (ej. un id de
  // Instagram de 16-17 dígitos): no evaluar ni penalizar.
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { key: SIGNAL, source: SOURCE, outcome: 'unavailable', weight: 0, detail: 'El contacto no parece un teléfono' };
  }

  let parsed;
  try {
    parsed = parsePhoneNumberFromString(String(phone), 'PA');
  } catch {
    parsed = undefined;
  }

  // No se pudo interpretar como teléfono (ej. un id de Instagram): no penalizar.
  if (!parsed) {
    return { key: SIGNAL, source: SOURCE, outcome: 'unavailable', weight: 0, detail: 'No se pudo interpretar el contacto como teléfono' };
  }

  const type = parsed.getType?.();
  if (parsed.isValid() && parsed.country === 'PA') {
    return {
      key: SIGNAL, source: SOURCE, outcome: 'pass', weight: WEIGHTS.phone.pass,
      detail: 'Teléfono de Panamá válido',
      evidence: { country: parsed.country, type: type || null },
    };
  }

  return {
    key: SIGNAL, source: SOURCE, outcome: 'warn', weight: WEIGHTS.phone.warn,
    detail: parsed.isValid() ? `Teléfono válido pero de ${parsed.country || 'otro país'}` : 'Teléfono inválido',
    evidence: { country: parsed.country || null, valid: parsed.isValid() },
  };
}
