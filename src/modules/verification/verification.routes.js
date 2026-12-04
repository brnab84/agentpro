import { Router } from 'express';
import { auth } from '../../middleware/auth.js';
import { tenantScope } from '../../middleware/tenant.js';
import { validate } from '../../middleware/validate.js';
import { aiLimiter } from '../../middleware/rateLimit.js';
import { runVerificationSchema } from './verification.schema.js';
import * as controller from './verification.controller.js';

const router = Router();
router.use(auth, tenantScope);

// Correr/re-correr una verificación es caro (fuentes externas en fases siguientes): rate-limit.
router.post('/appointments/:id/run', aiLimiter, validate(runVerificationSchema), controller.run);
router.get('/reports/:id', controller.getReport);
router.get('/leads/:leadId/latest', controller.latestForLead);

export default router;
