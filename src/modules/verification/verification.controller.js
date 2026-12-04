import { asyncHandler } from '../../utils/asyncHandler.js';
import * as service from './verification.service.js';

// POST /api/verification/appointments/:id/run — corre o re-corre la verificación.
export const run = asyncHandler(async (req, res) => {
  const report = await service.verifyForAppointment(req.tenantId, req.params.id, {
    cedulaRaw: req.body?.nationalId,
    fullName: req.body?.fullName,
    allowReuse: req.body?.allowReuse !== false,
  });
  res.status(201).json(service.publicReport(report));
});

// GET /api/verification/reports/:id — informe + registro de quién lo vio (auditoría).
export const getReport = asyncHandler(async (req, res) =>
  res.json(await service.getReport(req.tenantId, req.params.id, req.user?.id)),
);

// GET /api/verification/leads/:leadId/latest — último informe del lead.
export const latestForLead = asyncHandler(async (req, res) => {
  const report = await service.latestForLead(req.tenantId, req.params.leadId);
  if (!report) return res.status(404).json({ error: 'Sin verificación para este lead' });
  res.json(report);
});
