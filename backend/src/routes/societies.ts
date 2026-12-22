import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler, AppError, logAudit } from '../middleware/errorHandler';
import mongoose from 'mongoose';
import { Society, Assignment, Gate, Attendance, DeliveryVisit } from '../models';
import { escapeRegex } from '../utils/regex';

const router = Router();
router.use(authenticate);
router.use(requireRole(['agency_admin', 'super_admin']));

const societySchema = z.object({
  name: z.string().min(2).max(200),
  address: z.string().min(5),
  contactPerson: z.string().optional(),
  contactPhone: z.string().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  geofenceRadius: z.number().min(1).max(200000).default(100),
  requiredGuards: z.number().min(1).default(1),
  isActive: z.boolean().default(true),
  notes: z.string().optional(),
  agencyId: z.string().optional(),
  wings: z.array(z.string()).optional(),
  gates: z.array(z.string()).optional(),
});

function getAgencyId(req: Request): string | null {
  if (req.user!.role === 'super_admin') {
    const id = req.query.agency_id || req.body.agencyId;
    if (id) return id as string;
    
    return null; // super_admin can get all if no id provided
  }
  return req.user!.agencyId!;
}

/** GET /api/societies — list all societies for agency */
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const agencyId = getAgencyId(req);
  const { search, active } = req.query;

  const matchStage: any = {};
  if (agencyId) {
    matchStage.agency_id = new (require('mongoose').Types.ObjectId)(agencyId);
  }
  if (active !== undefined) {
    matchStage.is_active = active === 'true';
  }
  if (search && typeof search === 'string' && search.trim()) {
    const safeSearch = escapeRegex(search.trim());
    matchStage.$or = [
      { name: { $regex: safeSearch, $options: 'i' } },
      { address: { $regex: safeSearch, $options: 'i' } },
    ];
  }

  // Use aggregation to get active_assignments count
  const societies = await Society.aggregate([
    { $match: matchStage },
    {
      $lookup: {
        from: 'assignments', // Mongoose collection name is lowercase plural
        localField: '_id',
        foreignField: 'society_id',
        as: 'assignments',
        pipeline: [{ $match: { is_active: true } }],
      },
    },
    {
      $addFields: {
        active_assignments: { $size: '$assignments' },
      },
    },
    { $project: { assignments: 0 } },
    { $sort: { name: 1 } },
  ]);

  // Rename _id to id in aggregate results
  const formatted = societies.map(s => {
    s.id = s._id.toString();
    delete s._id;
    delete s.__v;
    return s;
  });

  res.json({ success: true, data: formatted });
}));

/** GET /api/societies/:id — get single society */
router.get('/:id', asyncHandler(async (req: Request, res: Response) => {
  const agencyId = getAgencyId(req);
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError('Invalid society ID', 400);
  }

  const singleMatch: any = { _id: new mongoose.Types.ObjectId(req.params.id) };
  if (agencyId && mongoose.Types.ObjectId.isValid(agencyId)) {
    singleMatch.agency_id = new mongoose.Types.ObjectId(agencyId);
  }

  const societies = await Society.aggregate([
    { $match: singleMatch },
    {
      $lookup: {
        from: 'assignments',
        localField: '_id',
        foreignField: 'society_id',
        as: 'assignments',
        pipeline: [{ $match: { is_active: true } }],
      },
    },
    {
      $addFields: {
        active_assignments: { $size: '$assignments' },
      },
    },
    { $project: { assignments: 0 } },
  ]);

  if (!societies.length) throw new AppError('Society not found', 404);

  const s = societies[0];
  s.id = s._id.toString();
  delete s._id;
  delete s.__v;

  res.json({ success: true, data: s });
}));

/** POST /api/societies — create society */
router.post('/', asyncHandler(async (req: Request, res: Response) => {
  const agencyId = getAgencyId(req);
  const parse = societySchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ success: false, message: 'Validation failed', errors: parse.error.flatten().fieldErrors });
    return;
  }

  const d = parse.data;
  const society = new Society({
    agency_id: agencyId,
    name: d.name,
    address: d.address,
    contact_person: d.contactPerson,
    contact_phone: d.contactPhone,
    latitude: d.latitude,
    longitude: d.longitude,
    geofence_radius: d.geofenceRadius,
    required_guards: d.requiredGuards,
    is_active: d.isActive,
    wings: d.wings || [],
    gates: d.gates || [],
    notes: d.notes,
  });

  await society.save();

  await logAudit(null as any, { agencyId, userId: req.user!.userId, action: 'create_society',
    entityType: 'society', entityId: society.id, newValues: d, req });

  res.status(201).json({ success: true, data: society });
}));

/** PUT /api/societies/:id — update society */
router.put('/:id', asyncHandler(async (req: Request, res: Response) => {
  const parse = societySchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ success: false, message: 'Validation failed', errors: parse.error.flatten().fieldErrors });
    return;
  }

  const query: any = { _id: req.params.id };
  if (req.user!.role !== 'super_admin') {
    query.agency_id = req.user!.agencyId;
  }

  const society = await Society.findOne(query);
  if (!society) throw new AppError('Society not found', 404);

  const oldValues = society.toObject();
  const d = parse.data;

  society.name = d.name;
  society.address = d.address;
  society.contact_person = d.contactPerson;
  society.contact_phone = d.contactPhone;
  society.latitude = d.latitude;
  society.longitude = d.longitude;
  society.geofence_radius = d.geofenceRadius;
  society.required_guards = d.requiredGuards;
  society.is_active = d.isActive;
  if (d.wings !== undefined) society.wings = d.wings;
  if (d.gates !== undefined) society.gates = d.gates;
  society.notes = d.notes;

  if (req.user!.role === 'super_admin' && d.agencyId) {
    society.agency_id = d.agencyId as any;
  }

  await society.save();

  await logAudit(null as any, { agencyId: society.agency_id as any, userId: req.user!.userId, action: 'update_society',
    entityType: 'society', entityId: society.id, oldValues, newValues: d, req });

  res.json({ success: true, data: society });
}));

/** DELETE /api/societies/:id — permanently delete society (cascade remove assignments, gates, etc.) */
router.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
  const agencyId = getAgencyId(req);

  // Build find query — super_admin can delete any society
  const findQuery: any = { _id: req.params.id };
  if (agencyId) findQuery.agency_id = agencyId;

  const result = await Society.findOneAndDelete(findQuery);
  if (!result) throw new AppError('Society not found', 404);

  // Cascade: remove assignments associated with the society
  await Assignment.deleteMany({ society_id: req.params.id }).catch(() => {});

  // Cascade: remove gates associated with the society
  await Gate.deleteMany({ society_id: req.params.id }).catch(() => {});

  // Cascade: remove delivery visits associated with the society
  await DeliveryVisit.deleteMany({ society_id: req.params.id }).catch(() => {});

  // Cascade: remove attendances associated with the society
  await Attendance.deleteMany({ society_id: req.params.id }).catch(() => {});

  await logAudit(null as any, { agencyId: agencyId || result.agency_id?.toString(), userId: req.user!.userId, action: 'delete_society',
    entityType: 'society', entityId: req.params.id, req });

  res.json({ success: true, message: 'Society deleted successfully' });
}));

export default router;
