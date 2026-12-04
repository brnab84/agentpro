import mongoose from 'mongoose';

const leadSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    name: { type: String, required: true, trim: true },
    contact: { type: String, trim: true },
    source: { type: String, enum: ['whatsapp', 'instagram', 'email', 'manual', 'portal', 'meta_ads'], default: 'manual' },
    portalPropertyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', default: null },
    budget: { type: Number, min: 0 },
    intent: { type: String, trim: true },
    urgencyDays: { type: Number, min: 0 },
    stage: {
      type: String,
      enum: ['new', 'qualified', 'visit', 'closed', 'lost'],
      default: 'new',
    },
    score: { type: Number, min: 0, max: 100, default: 0 },
    predictedCloseProb: { type: Number, min: 0, max: 1, default: 0 },
    nextAction: { type: String, trim: true },
    aiQualityScore: { type: Number, min: 0, max: 100, default: 0 },
    aiSummary: { type: String, trim: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // ── Verificación de visitantes ─────────────────────────────────────────────
    // nombre legal informado (distinto de `name`, que puede ser el alias de WhatsApp)
    fullName: { type: String, trim: true },
    // select:false → nunca se envían al cliente; el server las pide con .select('+campo').
    nationalIdEnc: { type: String, select: false },             // cédula cifrada (AES-256-GCM) — nunca en texto plano
    nationalIdHash: { type: String, index: true, select: false }, // HMAC-SHA256 — búsqueda y lista negra
    nationalIdLast4: { type: String, trim: true },   // últimos 4 dígitos para enmascarar en la UI
    trustScore: { type: Number, min: 0, max: 100, default: null },
    trustLevel: { type: String, enum: ['green', 'yellow', 'red', null], default: null },
    lastVerificationAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const Lead = mongoose.model('Lead', leadSchema);
