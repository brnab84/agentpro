import { Router } from 'express';
import { auth } from '../../middleware/auth.js';
import { tenantScope } from '../../middleware/tenant.js';
import { requireAdmin } from '../../middleware/admin.js';
import { validate } from '../../middleware/validate.js';
import { aiLimiter, webSearchLimiter } from '../../middleware/rateLimit.js';
import {
  runVerificationSchema,
  confirmAppointmentSchema,
  addBlocklistSchema,
  blocklistFromReportSchema,
} from './verification.schema.js';
import * as controller from './verification.controller.js';

const router = Router();
router.use(auth, tenantScope);

// Correr/re-correr una verificación es caro (fuentes externas en fases siguientes): rate-limit.
router.post('/appointments/:id/run', aiLimiter, validate(runVerificationSchema), controller.run);
router.post('/appointments/:id/confirm', validate(confirmAppointmentSchema), controller.confirm);
router.get('/reports/:id', controller.getReport);
router.post('/reports/:id/blocklist', validate(blocklistFromReportSchema), controller.blocklistFromReport);
router.post('/reports/:id/press-search', webSearchLimiter, controller.pressSearch);
router.get('/leads/:leadId/latest', controller.latestForLead);

// ── Lista negra ───────────────────────────────────────────────────────────────
// /blocklist/pending debe ir antes que cualquier ruta con parámetro para no colisionar.
router.get('/blocklist/pending', requireAdmin, controller.pendingBlocklist);
router.post('/blocklist/:id/approve', requireAdmin, controller.approveBlocklist);
router.get('/blocklist', controller.listBlocklist);
router.post('/blocklist', validate(addBlocklistSchema), controller.addBlocklist);
router.delete('/blocklist/:id', controller.removeBlocklist);

export default router;
