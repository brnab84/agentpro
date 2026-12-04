import { asyncHandler } from '../../utils/asyncHandler.js';
import * as service from './verification.service.js';
import * as webSearchService from './webSearch.service.js';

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

// POST /api/verification/appointments/:id/confirm — confirma la visita (con override si aplica).
export const confirm = asyncHandler(async (req, res) => {
  const appt = await service.confirmAppointment(req.tenantId, req.params.id, {
    overrideReason: req.body?.overrideReason,
    userId: req.user?.id,
  });
  res.json(appt);
});

// ── Lista negra ───────────────────────────────────────────────────────────────
// GET /api/verification/blocklist — propias del tenant + globales aprobadas.
export const listBlocklist = asyncHandler(async (req, res) =>
  res.json(await service.listBlocklist(req.tenantId)),
);

// POST /api/verification/blocklist — alta manual (cédula o teléfono).
export const addBlocklist = asyncHandler(async (req, res) => {
  const entry = await service.addToBlocklist(req.tenantId, req.user?.id, req.body);
  res.status(201).json(entry);
});

// POST /api/verification/reports/:id/blocklist — bloquear a partir de un informe.
export const blocklistFromReport = asyncHandler(async (req, res) => {
  const entry = await service.blocklistFromReport(req.tenantId, req.user?.id, req.params.id, req.body);
  res.status(201).json(entry);
});

// POST /api/verification/reports/:id/press-search — búsqueda en prensa (manual, paga). No afecta el score.
export const pressSearch = asyncHandler(async (req, res) => {
  const report = await webSearchService.pressSearch(req.tenantId, req.params.id, { userId: req.user?.id });
  res.json(report);
});

// DELETE /api/verification/blocklist/:id — borrar una entrada propia.
export const removeBlocklist = asyncHandler(async (req, res) => {
  await service.removeFromBlocklist(req.tenantId, req.params.id);
  res.status(204).send();
});

// GET /api/verification/blocklist/pending — super-admin: globales pendientes de aprobación.
export const pendingBlocklist = asyncHandler(async (req, res) =>
  res.json(await service.listPendingGlobalBlocklist()),
);

// POST /api/verification/blocklist/:id/approve — super-admin: aprueba una global.
export const approveBlocklist = asyncHandler(async (req, res) =>
  res.json(await service.approveGlobalBlocklist(req.user?.id, req.params.id)),
);
