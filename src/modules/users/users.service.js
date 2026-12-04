import bcrypt from 'bcryptjs';
import { AppError } from '../../utils/AppError.js';
import { User } from '../../models/User.js';
import { Tenant } from '../../models/Tenant.js';
import { assertCanAddAgent } from '../billing/limits.service.js';

export const listAgents = (tenantId) =>
  User.find({ tenantId }).select('-passwordHash').sort({ createdAt: 1 });

export async function inviteAgent(tenantId, { name, email, password }) {
  await assertCanAddAgent(tenantId);
  const exists = await User.findOne({ tenantId, email });
  if (exists) throw new AppError('Email already in use for this tenant', 409);
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ tenantId, name, email, passwordHash, role: 'agent' });
  return { id: user._id, name: user.name, email: user.email, role: user.role };
}

export async function getChannelConfig(tenantId) {
  const tenant = await Tenant.findById(tenantId).select('name channels leadAds verification');
  if (!tenant) throw new AppError('Tenant not found', 404);
  return tenant;
}

export async function updateChannelConfig(tenantId, { whatsappPhoneNumberId, instagramPageId, leadAdsPageId, leadAdsPageToken, verification }) {
  const update = {};
  // Solo tocar los canales cuando vienen en el body (un guardado solo-verificación no los pisa).
  if (whatsappPhoneNumberId !== undefined) update['channels.whatsappPhoneNumberId'] = whatsappPhoneNumberId || '';
  if (instagramPageId !== undefined)       update['channels.instagramPageId'] = instagramPageId || '';
  // Only update Lead Ads fields when provided (avoid wiping the token on partial saves)
  if (leadAdsPageId !== undefined)    update['leadAds.pageId'] = leadAdsPageId || '';
  if (leadAdsPageToken !== undefined) update['leadAds.pageToken'] = leadAdsPageToken || '';

  // Verificación de visitantes: solo los campos provistos (no se toca paidProviders ni allowedDomains acá).
  if (verification && typeof verification === 'object') {
    const v = verification;
    if (v.enabled !== undefined)           update['verification.enabled'] = !!v.enabled;
    if (v.minScoreToConfirm !== undefined) update['verification.minScoreToConfirm'] = Math.max(0, Math.min(100, Number(v.minScoreToConfirm) || 0));
    if (v.blockBelowMin !== undefined)     update['verification.blockBelowMin'] = !!v.blockBelowMin;
    if (v.notifyEmail !== undefined)       update['verification.notifyEmail'] = !!v.notifyEmail;
    if (v.consentText !== undefined)       update['verification.consentText'] = String(v.consentText || '').slice(0, 1000);
    if (v.webSearch && typeof v.webSearch === 'object') {
      if (v.webSearch.enabled !== undefined)      update['verification.webSearch.enabled'] = !!v.webSearch.enabled;
      if (v.webSearch.monthlyQuota !== undefined) update['verification.webSearch.monthlyQuota'] = Math.max(0, Number(v.webSearch.monthlyQuota) || 0);
    }
  }

  const tenant = await Tenant.findByIdAndUpdate(tenantId, update, { new: true, runValidators: true });
  if (!tenant) throw new AppError('Tenant not found', 404);
  return tenant;
}

export async function removeAgent(tenantId, id) {
  const user = await User.findOne({ _id: id, tenantId });
  if (!user) throw new AppError('User not found', 404);
  if (user.role === 'owner') throw new AppError('Cannot remove the owner', 403);
  await user.deleteOne();
}
