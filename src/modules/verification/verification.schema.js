import { z } from 'zod';

// Body opcional: en la primera corrida se manda la cédula; en la re-verificación se usa
// la guardada (cifrada) en el lead, así que todos los campos son opcionales.
export const runVerificationSchema = z.object({
  nationalId: z.string().min(1).optional(),
  fullName: z.string().min(1).optional(),
  allowReuse: z.boolean().optional(),
});
