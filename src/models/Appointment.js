import mongoose from 'mongoose';

const appointmentSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true },
    propertyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Property' },
    datetime: { type: Date, required: true },
    calendarSyncId: { type: String, trim: true },
    status: {
      type: String,
      enum: ['pending_verification', 'scheduled', 'done', 'cancelled', 'no_show'],
      default: 'scheduled',
    },
    // ── Verificación de visitantes ─────────────────────────────────────────────
    verificationId: { type: mongoose.Schema.Types.ObjectId, ref: 'VerificationReport', default: null },
    trustScore: { type: Number, min: 0, max: 100, default: null },
    trustLevel: { type: String, enum: ['green', 'yellow', 'red', null], default: null },
    // Override auditado: confirmar la visita por debajo del score mínimo (blockBelowMin).
    confirmOverride: {
      reason: { type: String, trim: true },
      by:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      at:     { type: Date, default: null },
    },
  },
  { timestamps: true },
);

export const Appointment = mongoose.model('Appointment', appointmentSchema);
