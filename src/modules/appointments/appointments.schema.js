import { z } from 'zod';

export const createAppointmentSchema = z.object({
  leadId: z.string().min(1, 'leadId required'),
  propertyId: z.string().optional(),
  datetime: z.coerce.date(),
  status: z.enum(['pending_verification', 'scheduled', 'done', 'cancelled', 'no_show']).optional(),
  // Verificación de visitantes (opcionales): se guardan en el lead, no en la cita.
  nationalId: z.string().min(1).optional(),
  fullName: z.string().min(1).optional(),
});

export const updateAppointmentSchema = createAppointmentSchema.partial();
