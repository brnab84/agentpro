// Orquestador de la verificación de visitantes. Corre las fuentes gratuitas, calcula el
// score y persiste el informe. NUNCA envía nada al visitante y NUNCA guarda/loguea la
// cédula en texto plano (solo cifrada en el Lead y hasheada/last4 en el informe).
import { AppError } from '../../utils/AppError.js';
import { Appointment } from '../../models/Appointment.js';
import { Lead } from '../../models/Lead.js';
import { VerificationReport } from '../../models/VerificationReport.js';
import { encrypt, decrypt, hmac } from './crypto.js';
import { normalizeCedula, last4 as cedulaLast4 } from './cedula.js';
import { computeScore, WEIGHTS } from './verification.score.js';
import * as phoneProvider from './providers/phone.provider.js';
import * as emailProvider from './providers/email.provider.js';
import * as consistencyProvider from './providers/consistency.provider.js';
import * as internalProvider from './providers/internal.provider.js';
import * as sanctionsProvider from './providers/sanctions.provider.js';
import * as interpolProvider from './providers/interpol.provider.js';

const PROVIDER_TIMEOUT_MS = 8000;
const REUSE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;   // reutilizar informe < 7 días
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;     // TTL 90 días

// Fuentes gratuitas (Fase 1 + Fase 2). Didit (pago) = Fase 5.
const FREE_PROVIDERS = [
  { key: 'phone', run: phoneProvider.run },
  { key: 'email', run: emailProvider.run },
  { key: 'name_consistency', run: consistencyProvider.run },
  { key: 'internal', run: internalProvider.run },
  { key: 'sanctions', run: sanctionsProvider.run },
  { key: 'interpol', run: interpolProvider.run },
];

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`timeout:${label}`)), ms)),
  ]);
}

function looksLikeEmail(s) {
  return typeof s === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
}

// Vista pública del informe: nunca expone el hash de la cédula.
export function publicReport(report) {
  if (!report) return report;
  const obj = typeof report.toObject === 'function' ? report.toObject() : { ...report };
  delete obj.nationalIdHash;
  return obj;
}

async function linkReportToAppointment(tenantId, appointmentId, report) {
  await Appointment.findOneAndUpdate(
    { _id: appointmentId, tenantId },
    { verificationId: report._id, trustScore: report.score, trustLevel: report.level },
    { runValidators: true },
  );
}

async function updateLeadFromVerification(tenantId, leadId, { nationalIdHash, nationalIdLast4, normalized, fullName, score, level, valid }) {
  if (!leadId) return;
  const set = { trustScore: score, trustLevel: level, lastVerificationAt: new Date() };
  if (valid && normalized) {
    set.nationalIdEnc = encrypt(normalized);   // cifrada en reposo
    set.nationalIdHash = nationalIdHash;
    set.nationalIdLast4 = nationalIdLast4;
  }
  if (fullName) set.fullName = fullName;
  await Lead.findOneAndUpdate({ _id: leadId, tenantId }, { $set: set }, { runValidators: true });
}

/**
 * Corre la verificación con los datos ya resueltos y persiste el informe.
 * @returns el documento VerificationReport (sin sanitizar).
 */
export async function runVerification(tenantId, input = {}) {
  const { leadId, appointmentId, cedulaRaw, fullName, phone, displayName, email, allowReuse = true } = input;

  const normalized = normalizeCedula(cedulaRaw);
  const valid = normalized !== null;
  const nationalIdHash = valid ? hmac(normalized) : null;
  const nationalIdLast4 = cedulaLast4(cedulaRaw);

  // Reutilización: mismo tenant + misma cédula, informe completado < 7 días → no recalcular.
  if (valid && allowReuse && nationalIdHash) {
    const recent = await VerificationReport.findOne({
      tenantId, nationalIdHash, status: 'completed',
      createdAt: { $gte: new Date(Date.now() - REUSE_WINDOW_MS) },
    }).sort({ createdAt: -1 });
    if (recent) {
      if (appointmentId) await linkReportToAppointment(tenantId, appointmentId, recent);
      await updateLeadFromVerification(tenantId, leadId, { nationalIdHash, nationalIdLast4, normalized, fullName, score: recent.score, level: recent.level, valid });
      return recent;
    }
  }

  // Señal de formato de cédula (la calcula el orquestador, no un provider).
  const signals = [
    valid
      ? { key: 'cedula_format', source: 'cedula', outcome: 'pass', weight: WEIGHTS.cedula_format.pass, detail: 'Cédula con formato panameño válido' }
      : { key: 'cedula_format', source: 'cedula', outcome: 'fail', weight: WEIGHTS.cedula_format.fail, detail: 'La cédula no tiene un formato panameño válido — revisar manualmente' },
  ];

  const ctx = {
    tenantId, leadId, nationalIdHash, phone, fullName, displayName,
    email: email ?? (looksLikeEmail(phone) ? phone : undefined),
  };

  const results = await Promise.allSettled(
    FREE_PROVIDERS.map((p) => withTimeout(Promise.resolve().then(() => p.run(ctx)), PROVIDER_TIMEOUT_MS, p.key)),
  );
  results.forEach((r, i) => {
    const provider = FREE_PROVIDERS[i];
    if (r.status === 'fulfilled') {
      const out = r.value;
      if (Array.isArray(out)) signals.push(...out);
      else if (out) signals.push(out);
    } else {
      signals.push({ key: provider.key, source: provider.key, outcome: 'unavailable', weight: 0, detail: 'Fuente no disponible (error o timeout)' });
    }
  });

  const { score, level, degraded } = computeScore(signals);

  const report = await VerificationReport.create({
    tenantId,
    leadId: leadId || undefined,
    appointmentId: appointmentId || undefined,
    nationalIdHash,
    nationalIdLast4,
    status: 'completed',
    signals,
    score,
    level,
    summary: degraded ? 'Informe parcial: más de la mitad de las fuentes no estuvieron disponibles.' : undefined,
    providerCost: 0,
    expiresAt: new Date(Date.now() + RETENTION_MS),
  });

  if (appointmentId) await linkReportToAppointment(tenantId, appointmentId, report);
  await updateLeadFromVerification(tenantId, leadId, { nationalIdHash, nationalIdLast4, normalized, fullName, score, level, valid });

  return report;
}

/**
 * Verifica para una cita puntual. Toma la cédula provista (primera vez) o la guardada
 * cifrada en el lead (re-verificación). Lanza AppError si no hay cédula disponible.
 */
export async function verifyForAppointment(tenantId, appointmentId, { cedulaRaw, fullName, allowReuse = true } = {}) {
  const appt = await Appointment.findOne({ _id: appointmentId, tenantId });
  if (!appt) throw new AppError('Appointment not found', 404);

  // +nationalIdEnc: viene con select:false; lo necesitamos para re-verificar (decrypt).
  const lead = appt.leadId ? await Lead.findOne({ _id: appt.leadId, tenantId }).select('+nationalIdEnc') : null;

  let raw = cedulaRaw;
  if (!raw && lead?.nationalIdEnc) {
    try { raw = decrypt(lead.nationalIdEnc); } catch { raw = null; }
  }
  if (!raw) throw new AppError('Falta la cédula para verificar esta cita', 400);

  const phone = lead?.contact;
  return runVerification(tenantId, {
    leadId: lead?._id,
    appointmentId,
    cedulaRaw: raw,
    fullName: fullName || lead?.fullName || lead?.name,
    phone,
    displayName: lead?.name,
    email: looksLikeEmail(phone) ? phone : undefined,
    allowReuse,
  });
}

export async function getReport(tenantId, reportId, userId) {
  const report = await VerificationReport.findOne({ _id: reportId, tenantId });
  if (!report) throw new AppError('Verification report not found', 404);
  if (userId) {
    report.viewedBy.push({ userId, at: new Date() });
    await report.save();
  }
  return publicReport(report);
}

export async function latestForLead(tenantId, leadId) {
  const report = await VerificationReport.findOne({ tenantId, leadId, status: 'completed' }).sort({ createdAt: -1 });
  return report ? publicReport(report) : null;
}
