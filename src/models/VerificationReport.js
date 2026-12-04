import mongoose from 'mongoose';

const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;

// Una señal individual de la verificación (una fuente / chequeo).
const signalSchema = new Schema(
  {
    key:     { type: String, required: true }, // 'cedula_format', 'phone', 'sanctions_ofac', ...
    source:  { type: String, trim: true },     // 'libphonenumber', 'OFAC SDN', 'internal', 'didit', ...
    outcome: { type: String, enum: ['pass', 'warn', 'fail', 'critical', 'unavailable'], required: true },
    weight:  { type: Number, default: 0 },     // puntos que suma o resta al score
    detail:  { type: String, trim: true },     // texto corto para el informe
    evidence:{ type: Mixed },                   // objeto opcional (match, coincidencias), sin datos de más
  },
  { _id: false },
);

const verificationReportSchema = new Schema(
  {
    tenantId:      { type: ObjectId, ref: 'Tenant', required: true, index: true },
    leadId:        { type: ObjectId, ref: 'Lead' },
    appointmentId: { type: ObjectId, ref: 'Appointment' },

    // La cédula NUNCA se guarda en texto plano, ni siquiera acá.
    nationalIdHash:  { type: String, index: true },
    nationalIdLast4: { type: String, trim: true },

    status:  { type: String, enum: ['running', 'completed', 'failed'], default: 'running' },
    signals: { type: [signalSchema], default: [] },
    score:   { type: Number, min: 0, max: 100, default: null },
    level:   { type: String, enum: ['green', 'yellow', 'red', null], default: null },
    summary: { type: String, trim: true }, // resumen opcional por IA (sin datos crudos)

    providerCost: { type: Number, default: 0 }, // USD; 0 en fase gratuita

    // Auditoría: quién abrió el informe.
    viewedBy: {
      type: [{ userId: { type: ObjectId, ref: 'User' }, at: { type: Date } }],
      default: [],
    },

    // Retención: el documento se borra solo cuando expiresAt vence (TTL, 90 días).
    expiresAt: { type: Date },
  },
  { timestamps: true },
);

// Índice TTL (primer TTL del repo): borra el informe cuando expiresAt pasa.
verificationReportSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// Reutilización de un informe reciente de la misma cédula/tenant (cache de 7 días en el service).
verificationReportSchema.index({ tenantId: 1, nationalIdHash: 1, status: 1, createdAt: -1 });

export const VerificationReport = mongoose.model('VerificationReport', verificationReportSchema);
