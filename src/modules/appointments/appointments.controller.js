import { asyncHandler } from '../../utils/asyncHandler.js';
import * as service from './appointments.service.js';

export const list = asyncHandler(async (req, res) => {
  const filter = {};
  // Optional ?leadId=… filter (only when it looks like a valid ObjectId).
  if (req.query.leadId && /^[a-f0-9]{24}$/i.test(req.query.leadId)) {
    filter.leadId = req.query.leadId;
  }
  res.json(await service.list(req.tenantId, filter));
});
export const getById = asyncHandler(async (req, res) =>
  res.json(await service.getById(req.tenantId, req.params.id)),
);
export const create = asyncHandler(async (req, res) =>
  res.status(201).json(await service.create(req.tenantId, req.body)),
);
export const update = asyncHandler(async (req, res) =>
  res.json(await service.update(req.tenantId, req.params.id, req.body)),
);
export const remove = asyncHandler(async (req, res) => {
  await service.remove(req.tenantId, req.params.id);
  res.status(204).send();
});
