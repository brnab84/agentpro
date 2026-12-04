// Orquestador de la verificación de visitantes. Corre las fuentes gratuitas, calcula el
// score y persiste el informe. NUNCA envía nada al visitante y NUNCA guarda/loguea la
// cédula en texto plano (solo cifrada en el Lead y hasheada/last4 en el informe).
import { AppError } from '../../utils/AppError.js';
import { env } from '../../config/env.js';
import { Appointment } from '../../models/Appointment.js';
import { Lead } from '../../models/Lead.js';
import { Tenant } from '../../models/Tenant.js';
import { User } from '../../models/User.js';
import { VerificationReport } from '../../models/VerificationReport.js';
import { Blocklist } from '../../models/Blocklist.js';
import { sendNotification } from '../../services/email.service.js';
import { encrypt, decrypt, hmac } from './crypto.js';
import { normalizeCedula, last4 as cedulaLast4 } from './cedula.js';
import { computeScore, WEIGHTS, needsConfirmOverride } from './verification.score.js';
import * as phoneProvider from './providers/phone.provider.js';
import * as emailProvider from './providers/email.provider.js';
import * as consistencyProvider from './providers/consistency.provider.js';
import * as internalProvider from './providers/internal.provider.js';
import * as sanctionsProvider from './providers/sanctions.provider.js';
import * as interpolProvider from './providers/interpol.provider.js';
import * as diditProvider from './providers/didit.provider.js';

const PROVIDER_TIMEOUT_MS = 8000;
const REUSE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;   // reutilizar informe < 7 días
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;     // TTL 90 días

// Fuentes gratuitas (Fase 1 + Fase 2).
const FREE_PROVIDERS = [
  { key: 'phone', run: phoneProvider.run },
  { key: 'email', run: emailProvider.run },
  { key: 'name_consistency', run: consistencyProvider.run },
  { key: 'internal', run: internalProvider.run },
  { key: 'sanctions', run: sanctionsProvider.run },
  { key: 'interpol', run: interpolProvider.run },
];

// Fuentes pagas (Fase 5): solo con tenant.verification.paidProviders + DIDIT_API_KEY.
// El provider de Didit está apagado por defecto (ver didit.provider.js) hasta confirmar la
// consulta sin selfie para Panamá, así que hoy nunca genera un costo real.
const PAID_PROVIDERS = [
  { key: 'didit', run: diditProvider.run },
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

const LEVEL_LABEL = { green: 'VERDE (confiable)', yellow: 'AMARILLO (revisar)', red: 'ROJO (riesgo)' };

// Notifica al agente asignado (o al dueño) el resultado de una verificación. NUNCA incluye
// la cédula ni los últimos 4 dígitos. Solo para niveles que ameritan atención (amarillo/rojo).
// Best-effort: cualquier error se loguea sin datos sensibles y no corta el flujo.
async function notifyAgentOfResult(tenantId, report, leadId) {
  try {
    if (!report || (report.level !== 'yellow' && report.level !== 'red')) return;
    if (!env.resendApiKey) return; // email no configurado → nada que enviar

    const tenant = await Tenant.findById(tenantId).select('verification').lean();
    if (!tenant?.verification?.notifyEmail) return;

    let leadName = '';
    let recipientId = null;
    if (leadId) {
      const lead = await Lead.findOne({ _id: leadId, tenantId }).select('name assignedTo').lean();
      leadName = lead?.name || '';
      recipientId = lead?.assignedTo || null;
    }
    const user = recipientId
      ? await User.findOne({ _id: recipientId, tenantId }).select('email').lean()
      : await User.findOne({ tenantId, role: 'owner' }).select('email').lean();
    if (!user?.email) return;

    const label = LEVEL_LABEL[report.level] || report.level;
    const link = env.appBaseUrl ? `${env.appBaseUrl.replace(/\/$/, '')}/` : '';
    const message = [
      `Verificación de visitante${leadName ? ` — ${leadName}` : ''}`,
      `Nivel de confiabilidad: ${label}`,
      `Score: ${report.score}/100`,
      link ? `Revisá el informe completo en el panel: ${link}` : 'Revisá el informe completo en el panel de AgentPro.',
      '',
      'Aviso de uso interno del equipo. No lo compartas con el visitante.',
    ].join('\n');

    await sendNotification(user.email, `AgentPro · Verificación ${label}`, message);
  } catch (err) {
    console.error('[verification] notificación al agente falló:', err?.message);
  }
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

  // ¿Corre la fase paga? Solo si el tenant la habilitó y hay API key. La cédula en texto plano
  // solo entra al ctx en este caso (se envía únicamente a la API paga por HTTPS, nunca se persiste).
  const tenant = await Tenant.findById(tenantId).select('verification').lean();
  const paidEnabled = !!tenant?.verification?.paidProviders && !!env.diditApiKey;
  const providers = paidEnabled ? [...FREE_PROVIDERS, ...PAID_PROVIDERS] : FREE_PROVIDERS;

  const ctx = {
    tenantId, leadId, nationalIdHash, phone, fullName, displayName,
    email: email ?? (looksLikeEmail(phone) ? phone : undefined),
  };
  if (paidEnabled && valid) ctx.nationalId = normalized;

  const results = await Promise.allSettled(
    providers.map((p) => withTimeout(Promise.resolve().then(() => p.run(ctx)), PROVIDER_TIMEOUT_MS, p.key)),
  );
  results.forEach((r, i) => {
    const provider = providers[i];
    if (r.status === 'fulfilled') {
      const out = r.value;
      if (Array.isArray(out)) signals.push(...out);
      else if (out) signals.push(out);
    } else {
      signals.push({ key: provider.key, source: provider.key, outcome: 'unavailable', weight: 0, detail: 'Fuente no disponible (error o timeout)' });
    }
  });

  const { score, level, degraded } = computeScore(signals);
  // Costo total de fuentes pagas (hoy 0: Didit está apagado). Se registra para control de cupo/cobro.
  const providerCost = signals.reduce((sum, s) => sum + (Number(s.cost) || 0), 0);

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
    providerCost,
    expiresAt: new Date(Date.now() + RETENTION_MS),
  });

  if (appointmentId) await linkReportToAppointment(tenantId, appointmentId, report);
  await updateLeadFromVerification(tenantId, leadId, { nationalIdHash, nationalIdLast4, normalized, fullName, score, level, valid });

  // Aviso al agente (best-effort, sin cédula). No bloquea ni agrega latencia a la verificación.
  notifyAgentOfResult(tenantId, report, leadId).catch(() => {});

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

  // Solo usamos la cédula provista si es válida; si no (p. ej. vino redactada ***-***-1234 desde
  // el modelo del chatbot), caemos a la cédula cifrada guardada en el lead.
  let raw = cedulaRaw && normalizeCedula(cedulaRaw) !== null ? cedulaRaw : null;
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

// ── Confirmación de la visita con override auditado ───────────────────────────
/**
 * Confirma la cita (status → scheduled). Si el tenant tiene blockBelowMin y el score está
 * por debajo del mínimo, exige un motivo de override que queda auditado en la cita.
 */
export async function confirmAppointment(tenantId, appointmentId, { overrideReason, userId } = {}) {
  const appt = await Appointment.findOne({ _id: appointmentId, tenantId });
  if (!appt) throw new AppError('Appointment not found', 404);

  const tenant = await Tenant.findById(tenantId).select('verification').lean();
  const v = tenant?.verification || {};
  const min = typeof v.minScoreToConfirm === 'number' ? v.minScoreToConfirm : 40;

  if (needsConfirmOverride({ blockBelowMin: v.blockBelowMin, minScore: min, trustScore: appt.trustScore })) {
    const reason = (overrideReason || '').trim();
    if (!reason) {
      throw new AppError(
        `La confiabilidad (${appt.trustScore}) está por debajo del mínimo (${min}). Indicá un motivo para confirmar igualmente.`,
        409,
      );
    }
    appt.confirmOverride = { reason, by: userId || null, at: new Date() };
  }

  appt.status = 'scheduled';
  await appt.save();
  return appt;
}

// ── Lista negra de visitantes ─────────────────────────────────────────────────
// Nunca expone el hash HMAC de la cédula hacia afuera (solo last4 enmascarado).
function blocklistView(entry) {
  if (!entry) return entry;
  const obj = typeof entry.toObject === 'function' ? entry.toObject() : { ...entry };
  delete obj.nationalIdHash;
  return obj;
}

// scope 'tenant' → activa al instante; scope 'global' → nace pendiente de aprobación del super-admin.
export async function addToBlocklist(tenantId, userId, { nationalId, phoneE164, reason, scope = 'tenant' } = {}) {
  const normalized = normalizeCedula(nationalId);
  const nationalIdHash = normalized !== null ? hmac(normalized) : undefined;
  const nationalIdLast4 = normalized !== null ? cedulaLast4(nationalId) : undefined;
  if (!nationalIdHash && !phoneE164) {
    throw new AppError('Indicá una cédula válida o un teléfono para la lista negra', 400);
  }
  const entry = await Blocklist.create({
    nationalIdHash,
    nationalIdLast4,
    phoneE164: phoneE164 || undefined,
    reason,
    scope,
    reportedByTenant: tenantId,
    reportedByUser: userId || undefined,
    approved: scope === 'tenant',
  });
  return blocklistView(entry);
}

// Bloquea a partir de un informe: la cédula (hash) nunca viaja por el cliente.
export async function blocklistFromReport(tenantId, userId, reportId, { reason, scope = 'tenant' } = {}) {
  const report = await VerificationReport.findOne({ _id: reportId, tenantId });
  if (!report) throw new AppError('Verification report not found', 404);
  if (!report.nationalIdHash) throw new AppError('El informe no tiene una cédula válida para bloquear', 400);

  let phoneE164;
  if (report.leadId) {
    const lead = await Lead.findOne({ _id: report.leadId, tenantId }).select('contact').lean();
    const digits = (lead?.contact || '').replace(/[\s-]/g, '');
    if (/^\+?\d{7,15}$/.test(digits)) phoneE164 = lead.contact;
  }

  const entry = await Blocklist.create({
    nationalIdHash: report.nationalIdHash,
    nationalIdLast4: report.nationalIdLast4,
    phoneE164,
    reason,
    scope,
    reportedByTenant: tenantId,
    reportedByUser: userId || undefined,
    approved: scope === 'tenant',
  });
  return blocklistView(entry);
}

// Propias del tenant (cualquier scope que reportó) + globales aprobadas de otros tenants.
export async function listBlocklist(tenantId) {
  const entries = await Blocklist.find({
    $or: [{ reportedByTenant: tenantId }, { scope: 'global', approved: true }],
  }).sort({ createdAt: -1 }).lean();
  return entries.map((e) => {
    const v = blocklistView(e);
    // No revelar quién reportó/aprobó una entrada global de OTRO tenant (fuga de identidad cross-tenant).
    if (String(e.reportedByTenant) !== String(tenantId)) {
      delete v.reportedByTenant;
      delete v.reportedByUser;
      delete v.approvedBy;
    }
    return v;
  });
}

// El tenant solo puede borrar entradas que él mismo reportó.
export async function removeFromBlocklist(tenantId, id) {
  const entry = await Blocklist.findOneAndDelete({ _id: id, reportedByTenant: tenantId });
  if (!entry) throw new AppError('Entrada no encontrada o sin permiso para borrarla', 404);
  return { ok: true };
}

// ── Super-admin: aprobación de entradas globales ──────────────────────────────
export async function listPendingGlobalBlocklist() {
  const entries = await Blocklist.find({ scope: 'global', approved: false }).sort({ createdAt: -1 }).lean();
  return entries.map(blocklistView);
}

export async function approveGlobalBlocklist(adminUserId, id) {
  const entry = await Blocklist.findOneAndUpdate(
    { _id: id, scope: 'global', approved: false },
    { $set: { approved: true, approvedBy: adminUserId || null, approvedAt: new Date() } },
    { new: true },
  );
  if (!entry) throw new AppError('Entrada global pendiente no encontrada', 404);
  return blocklistView(entry);
}
