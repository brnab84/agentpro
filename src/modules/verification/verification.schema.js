import { z } from 'zod';

// Body opcional: en la primera corrida se manda la cédula; en la re-verificación se usa
// la guardada (cifrada) en el lead, así que todos los campos son opcionales.
export const runVerificationSchema = z.object({
  nationalId: z.string().min(1).optional(),
  fullName: z.string().min(1).optional(),
  allowReuse: z.boolean().optional(),
});

// Confirmar la visita. El motivo de override solo hace falta cuando el tenant bloquea
// por debajo del mínimo y el score no alcanza (lo valida el service; acá es opcional).
export const confirmAppointmentSchema = z.object({
  overrideReason: z.string().min(1).max(500).optional(),
});

// Alta manual en la lista negra. Al menos una cédula o un teléfono (lo valida el service).
export const addBlocklistSchema = z.object({
  nationalId: z.string().min(1).optional(),
  phoneE164: z.string().min(5).max(20).optional(),
  reason: z.string().min(1).max(500),
  scope: z.enum(['tenant', 'global']).optional(),
});

// Bloquear a partir de un informe: la cédula nunca viaja por el cliente.
export const blocklistFromReportSchema = z.object({
  reason: z.string().min(1).max(500),
  scope: z.enum(['tenant', 'global']).optional(),
});
