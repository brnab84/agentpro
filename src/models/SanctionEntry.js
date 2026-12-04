import mongoose from 'mongoose';

const { Schema } = mongoose;

// Entrada de una lista de sanciones (OFAC SDN / ONU consolidada). La llena el job diario.
// `tokens` (nombre + alias, normalizados) está indexado para prefiltrar candidatos; el
// match fino (Jaro-Winkler) se hace en memoria en sanctions.provider.js.
const sanctionEntrySchema = new Schema(
  {
    source:      { type: String, enum: ['OFAC', 'UN'], required: true },
    entryId:     { type: String, trim: true },        // id en la lista de origen
    name:        { type: String, required: true },     // nombre principal
    names:       { type: [String], default: [] },      // principal + alias
    tokens:      { type: [String], default: [], index: true }, // unión de tokens normalizados
    nationality: { type: String, trim: true, default: '' },
    dob:         { type: String, trim: true, default: '' },
    program:     { type: String, trim: true, default: '' },
    type:        { type: String, trim: true, default: '' }, // OFAC SDN_Type (individual/entity/...)
    refreshedAt: { type: Date },
  },
  { timestamps: true },
);

sanctionEntrySchema.index({ source: 1, tokens: 1 });

export const SanctionEntry = mongoose.model('SanctionEntry', sanctionEntrySchema);
