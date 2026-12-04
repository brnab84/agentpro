import mongoose from 'mongoose';

const { Schema } = mongoose;
const { ObjectId } = Schema.Types;

// Lista negra de visitantes. Por tenant o global (compartida). La global requiere
// aprobación del super-admin antes de activarse, para evitar reportes maliciosos.
const blocklistSchema = new Schema(
  {
    nationalIdHash:  { type: String, index: true }, // HMAC-SHA256 de la cédula (nunca texto plano)
    nationalIdLast4: { type: String, trim: true },  // últimos 4 dígitos para enmascarar en la UI
    phoneE164:       { type: String, trim: true, index: true },
    reason:          { type: String, trim: true, required: true },
    scope:          { type: String, enum: ['tenant', 'global'], default: 'tenant', index: true },

    reportedByTenant: { type: ObjectId, ref: 'Tenant' },
    reportedByUser:   { type: ObjectId, ref: 'User' },

    // Aprobación (solo relevante para scope 'global'). Las de scope 'tenant' nacen activas.
    approved:   { type: Boolean, default: false },
    approvedBy: { type: ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const Blocklist = mongoose.model('Blocklist', blocklistSchema);
