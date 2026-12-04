// Señal de email (gratis): dominio descartable + chequeo de MX. Usa DNS (best-effort).
import dns from 'node:dns/promises';
import { DISPOSABLE_DOMAINS } from './disposable-domains.js';
import { WEIGHTS } from '../verification.score.js';

const SIGNAL = 'email';
const SOURCE = 'email';

export async function run({ email }) {
  if (!email) {
    return { key: SIGNAL, source: SOURCE, outcome: 'unavailable', weight: 0, detail: 'Sin email para evaluar' };
  }

  const m = String(email).trim().toLowerCase().match(/^[^@\s]+@([^@\s]+\.[^@\s]+)$/);
  if (!m) {
    return { key: SIGNAL, source: SOURCE, outcome: 'warn', weight: WEIGHTS.email.warn, detail: 'Email con formato inválido' };
  }

  const domain = m[1];
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return { key: SIGNAL, source: SOURCE, outcome: 'warn', weight: WEIGHTS.email.warn, detail: 'Dominio de email descartable', evidence: { domain } };
  }

  try {
    const mx = await dns.resolveMx(domain);
    if (!mx || mx.length === 0) {
      return { key: SIGNAL, source: SOURCE, outcome: 'warn', weight: WEIGHTS.email.warn, detail: 'El dominio del email no tiene registros MX', evidence: { domain } };
    }
  } catch (err) {
    // El dominio no existe / no tiene correo → warn. Error transitorio de red → unavailable.
    if (err && (err.code === 'ENOTFOUND' || err.code === 'ENODATA')) {
      return { key: SIGNAL, source: SOURCE, outcome: 'warn', weight: WEIGHTS.email.warn, detail: 'El dominio del email no recibe correo', evidence: { domain } };
    }
    return { key: SIGNAL, source: SOURCE, outcome: 'unavailable', weight: 0, detail: 'No se pudo verificar el dominio del email', evidence: { domain } };
  }

  return { key: SIGNAL, source: SOURCE, outcome: 'pass', weight: 0, detail: 'Email con dominio válido', evidence: { domain } };
}
