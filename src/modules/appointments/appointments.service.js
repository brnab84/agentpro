import { AppError } from '../../utils/AppError.js';
import { Appointment } from '../../models/Appointment.js';
import { Lead } from '../../models/Lead.js';
import { Tenant } from '../../models/Tenant.js';
import { encrypt, hmac } from '../verification/crypto.js';
import { normalizeCedula, last4 } from '../verification/cedula.js';
import * as verificationService from '../verification/verification.service.js';

export const list = (tenantId, filter = {}) =>
  Appointment.find({ tenantId, ...filter })
    .populate('leadId', 'name contact')
    .populate('propertyId', 'title zone')
    .sort({ datetime: 1 });

export const getById = async (tenantId, id) => {
  const item = await Appointment.findOne({ _id: id, tenantId });
  if (!item) throw new AppError('Appointment not found', 404);
  return item;
};

export const create = async (tenantId, data) => {
  const { nationalId, fullName, ...apptData } = data;
  const normalizedCedula = normalizeCedula(nationalId);

  // Guardar nombre legal / cédula (cifrada) en el lead, si vinieron.
  if (apptData.leadId && (normalizedCedula || fullName)) {
    const set = {};
    if (fullName) set.fullName = fullName;
    if (normalizedCedula) {
      set.nationalIdEnc = encrypt(normalizedCedula);
      set.nationalIdHash = hmac(normalizedCedula);
      set.nationalIdLast4 = last4(nationalId);
    }
    if (Object.keys(set).length) {
      await Lead.findOneAndUpdate({ _id: apptData.leadId, tenantId }, { $set: set }, { runValidators: true });
    }
  }

  // Si el tenant tiene verificación activa y hay una cédula disponible (la provista ahora o la
  // que el lead ya tiene guardada cifrada, p. ej. capturada por el bot), la cita nace pendiente.
  let willVerify = false;
  if (apptData.leadId || normalizedCedula) {
    const tenant = await Tenant.findById(tenantId).select('verification').lean();
    if (tenant?.verification?.enabled) {
      let hasCedula = !!normalizedCedula;
      if (!hasCedula && apptData.leadId) {
        const lead = await Lead.findOne({ _id: apptData.leadId, tenantId }).select('+nationalIdHash').lean();
        hasCedula = !!lead?.nationalIdHash;
      }
      willVerify = hasCedula;
    }
  }
  if (willVerify && !apptData.status) apptData.status = 'pending_verification';

  const appt = await Appointment.create({ ...apptData, tenantId });

  if (willVerify) {
    // Disparo asíncrono: nunca bloquea la creación. El error se loguea SIN la cédula.
    verificationService
      .verifyForAppointment(tenantId, appt._id, { cedulaRaw: nationalId, fullName })
      .catch((err) => console.error('[verification] verifyForAppointment falló:', err?.message));
  }

  return appt;
};

export const update = async (tenantId, id, data) => {
  const item = await Appointment.findOneAndUpdate({ _id: id, tenantId }, data, {
    new: true,
    runValidators: true,
  });
  if (!item) throw new AppError('Appointment not found', 404);
  return item;
};

export const remove = async (tenantId, id) => {
  const item = await Appointment.findOneAndDelete({ _id: id, tenantId });
  if (!item) throw new AppError('Appointment not found', 404);
  return item;
};

/** Upcoming appointments (from now, next 30 days) — used for Google Calendar sync */
export const listUpcoming = (tenantId) => {
  const now   = new Date();
  const limit = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return Appointment.find({ tenantId, datetime: { $gte: now, $lte: limit } })
    .populate('leadId', 'name')
    .sort({ datetime: 1 });
};
