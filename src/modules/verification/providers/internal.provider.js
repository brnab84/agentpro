// Señales internas (gratis): historial del lead (visitas ok, ausencias, cancelaciones de
// último momento), velocidad (muchas citas o varias cédulas desde el mismo teléfono) y
// lista negra (tenant + global aprobada → crítico). Todo scopeado por tenantId.
import { Appointment } from '../../../models/Appointment.js';
import { Lead } from '../../../models/Lead.js';
import { Blocklist } from '../../../models/Blocklist.js';
import { WEIGHTS } from '../verification.score.js';

const TWO_HOURS = 2 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

export async function run({ tenantId, leadId, nationalIdHash, phone }) {
  const signals = [];

  // ── Historial de citas del lead ────────────────────────────────────────────
  if (leadId) {
    const [completed, noShow, cancelled] = await Promise.all([
      Appointment.countDocuments({ tenantId, leadId, status: 'done' }),
      Appointment.countDocuments({ tenantId, leadId, status: 'no_show' }),
      Appointment.find({ tenantId, leadId, status: 'cancelled' }).select('datetime updatedAt').lean(),
    ]);

    if (completed > 0) {
      const weight = Math.min(completed * WEIGHTS.internal_completed.perVisit, WEIGHTS.internal_completed.max);
      signals.push({ key: 'internal_completed', source: 'internal', outcome: 'pass', weight, detail: `${completed} visita(s) previa(s) completada(s)` });
    }
    if (noShow > 0) {
      signals.push({ key: 'internal_noshow', source: 'internal', outcome: 'warn', weight: noShow * WEIGHTS.internal_noshow.each, detail: `${noShow} ausencia(s) previa(s) (no-show)` });
    }
    // Cancelación de último momento: cancelada dentro de las 2 h previas a la cita.
    const lateCancels = cancelled.filter((c) => {
      if (!c.datetime || !c.updatedAt) return false;
      const gap = new Date(c.datetime).getTime() - new Date(c.updatedAt).getTime();
      return gap >= 0 && gap < TWO_HOURS;
    }).length;
    if (lateCancels > 0) {
      signals.push({ key: 'internal_late_cancel', source: 'internal', outcome: 'warn', weight: lateCancels * WEIGHTS.internal_late_cancel.each, detail: `${lateCancels} cancelación(es) de último momento` });
    }
  }

  // ── Velocidad ────────────────────────────────────────────────────────────────
  if (phone) {
    const since = new Date(Date.now() - DAY);
    const sameContact = await Lead.find({ tenantId, contact: phone }).select('+nationalIdHash').lean();
    const leadIds = sameContact.map((l) => l._id);
    const distinctCedulas = new Set(sameContact.map((l) => l.nationalIdHash).filter(Boolean));
    if (nationalIdHash) distinctCedulas.add(nationalIdHash);

    const recentCount = leadIds.length
      ? await Appointment.countDocuments({ tenantId, leadId: { $in: leadIds }, createdAt: { $gte: since } })
      : 0;

    if (distinctCedulas.size > 1) {
      signals.push({ key: 'velocity', source: 'internal', outcome: 'fail', weight: WEIGHTS.velocity.fail, detail: `Varias cédulas (${distinctCedulas.size}) desde el mismo teléfono` });
    } else if (recentCount > 3) {
      signals.push({ key: 'velocity', source: 'internal', outcome: 'warn', weight: WEIGHTS.velocity.warn, detail: `${recentCount} citas en las últimas 24 h desde el mismo teléfono` });
    }
  }

  // ── Lista negra (tenant + global aprobada) → crítico ──────────────────────────
  const idMatch = [];
  if (nationalIdHash) idMatch.push({ nationalIdHash });
  if (phone) idMatch.push({ phoneE164: phone });
  if (idMatch.length) {
    const hit = await Blocklist.findOne({
      $and: [
        { $or: idMatch },
        { $or: [{ scope: 'tenant', reportedByTenant: tenantId }, { scope: 'global', approved: true }] },
      ],
    }).lean();
    if (hit) {
      signals.push({ key: 'blocklist', source: 'blocklist', outcome: 'critical', weight: 0, detail: `En lista negra (${hit.scope}): ${hit.reason || 'sin motivo'}`, evidence: { scope: hit.scope } });
    }
  }

  return signals;
}
