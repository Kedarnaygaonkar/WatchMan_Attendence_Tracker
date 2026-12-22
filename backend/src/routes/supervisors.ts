import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import mongoose from 'mongoose';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler, AppError, logAudit } from '../middleware/errorHandler';
import { Agency, Supervisor, SupervisorVisit } from '../models';
import { escapeRegex } from '../utils/regex';

const router = Router();
router.use(authenticate);
router.use(requireRole(['agency_admin', 'super_admin']));

const supervisorSchema = z.object({
  employeeId: z.string().min(1, 'Supervisor ID is required').max(50),
  fullName: z.string().min(2, 'Full name must be at least 2 characters').max(200),
  phone: z.string().optional().or(z.literal('')),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  status: z.enum(['active', 'inactive', 'suspended']).default('active'),
  notes: z.string().optional().or(z.literal('')),
  agencyId: z.string().optional(),
});

function getAgencyId(req: Request): string | null {
  if (req.user!.role === 'super_admin') {
    const id = req.query.agency_id || req.body.agencyId;
    if (id) return id as string;
    return null;
  }
  return req.user!.agencyId || null;
}

async function ensureAgencySupervisorToken(agencyId: string) {
  const agency = await Agency.findById(agencyId);
  if (!agency) throw new AppError('Agency not found', 404);
  if (!agency.supervisor_token) {
    agency.supervisor_token = uuidv4();
    await agency.save();
  }
  return agency;
}

/**
 * GET /api/supervisors/agency-url
 * Returns the agency's public supervisor check-in token & details.
 * Super admin can pass ?agency_id= or omit to get all agencies' tokens.
 */
router.get(
  '/agency-url',
  asyncHandler(async (req: Request, res: Response) => {
    const agencyId = getAgencyId(req);

    if (agencyId) {
      if (!mongoose.Types.ObjectId.isValid(agencyId)) {
        throw new AppError('Invalid agency_id', 400);
      }
      const agency = await ensureAgencySupervisorToken(agencyId);
      res.json({
        success: true,
        data: {
          agency_id: agency._id.toString(),
          agency_name: agency.name,
          supervisor_token: agency.supervisor_token,
        },
      });
      return;
    }

    // Super admin with no filter: return tokens for all active agencies
    const agencies = await Agency.find({ status: 'active' }).sort({ name: 1 });
    const results = [];
    for (const agency of agencies) {
      if (!agency.supervisor_token) {
        agency.supervisor_token = uuidv4();
        await agency.save();
      }
      results.push({
        agency_id: agency._id.toString(),
        agency_name: agency.name,
        supervisor_token: agency.supervisor_token,
      });
    }

    res.json({ success: true, data: results });
  })
);

/**
 * POST /api/supervisors/regenerate-url
 * Regenerates the supervisor_token for an agency.
 */
router.post(
  '/regenerate-url',
  asyncHandler(async (req: Request, res: Response) => {
    const agencyId = getAgencyId(req);
    if (!agencyId || !mongoose.Types.ObjectId.isValid(agencyId)) {
      throw new AppError('Valid agency_id is required', 400);
    }

    const agency = await Agency.findById(agencyId);
    if (!agency) throw new AppError('Agency not found', 404);

    agency.supervisor_token = uuidv4();
    await agency.save();

    await logAudit(null, {
      agencyId: agency._id.toString(),
      userId: req.user!.userId,
      action: 'REGENERATE_SUPERVISOR_URL',
      entityType: 'agency',
      entityId: agency._id.toString(),
      req,
    });

    res.json({
      success: true,
      data: {
        agency_id: agency._id.toString(),
        agency_name: agency.name,
        supervisor_token: agency.supervisor_token,
      },
      message: 'Supervisor check-in URL regenerated',
    });
  })
);

/**
 * GET /api/supervisors
 * List supervisors with optional search, status, and agency_id (for super_admin)
 */
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const agencyId = getAgencyId(req);
    const { search, status } = req.query;

    const matchStage: any = {};
    if (agencyId) {
      if (!mongoose.Types.ObjectId.isValid(agencyId)) {
        throw new AppError('Invalid agency_id', 400);
      }
      matchStage.agency_id = new mongoose.Types.ObjectId(agencyId);
    }
    if (status) {
      matchStage.status = status;
    }
    if (search && typeof search === 'string' && search.trim()) {
      const safeSearch = escapeRegex(search.trim());
      matchStage.$or = [
        { full_name: { $regex: safeSearch, $options: 'i' } },
        { employee_id: { $regex: safeSearch, $options: 'i' } },
        { phone: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const supervisors = await Supervisor.find(matchStage)
      .select('-face_descriptor')
      .populate<{ agency_id: any }>('agency_id', 'name')
      .sort({ full_name: 1 })
      .lean();

    const supIds = supervisors.map((s: any) => s._id);
    const visitCounts = supIds.length > 0
      ? await SupervisorVisit.aggregate([
          { $match: { supervisor_id: { $in: supIds } } },
          { $group: { _id: '$supervisor_id', count: { $sum: 1 } } },
        ])
      : [];

    const visitCountMap = new Map<string, number>(
      visitCounts.map((v: any) => [v._id.toString(), v.count])
    );

    const formatted = supervisors.map((s: any) => {
      const { _id, __v, agency_id: agencyDoc, ...rest } = s;
      const id = _id.toString();
      return {
        id,
        ...rest,
        agency_id: agencyDoc?._id ? agencyDoc._id.toString() : agencyDoc?.toString() || '',
        agency_name: agencyDoc?.name || '',
        total_visits: visitCountMap.get(id) || 0,
      };
    });

    res.json({ success: true, data: formatted });
  })
);

/**
 * POST /api/supervisors
 * Create a new supervisor
 */
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const parse = supervisorSchema.safeParse(req.body);
    if (!parse.success) {
      const firstErr = Object.values(parse.error.flatten().fieldErrors).flat()[0] || 'Invalid supervisor data';
      throw new AppError(firstErr, 400);
    }

    const { employeeId, fullName, phone, email, status, notes } = parse.data;
    const agencyId = getAgencyId(req);
    if (!agencyId || !mongoose.Types.ObjectId.isValid(agencyId)) {
      throw new AppError('Agency selection is required', 400);
    }

    const normalizedEmpId = employeeId.trim().toUpperCase();
    const existing = await Supervisor.findOne({
      agency_id: agencyId,
      employee_id: normalizedEmpId,
    }).lean();

    if (existing) {
      throw new AppError(`Supervisor ID "${normalizedEmpId}" already exists in this agency`, 409);
    }

    // Ensure agency has a supervisor_token ready
    await ensureAgencySupervisorToken(agencyId);

    const supervisor = await Supervisor.create({
      agency_id: agencyId,
      employee_id: normalizedEmpId,
      full_name: fullName.trim(),
      phone: phone?.trim() || '',
      email: email?.trim() || '',
      status,
      notes: notes?.trim() || '',
    });

    await logAudit(null, {
      agencyId,
      userId: req.user!.userId,
      action: 'CREATE_SUPERVISOR',
      entityType: 'supervisor',
      entityId: supervisor._id.toString(),
      newValues: { employee_id: normalizedEmpId, full_name: fullName.trim() },
      req,
    });

    res.status(201).json({
      success: true,
      data: supervisor,
      message: 'Supervisor created successfully',
    });
  })
);

/**
 * PUT /api/supervisors/:id
 * Update supervisor details
 */
router.put(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const parse = supervisorSchema.partial().safeParse(req.body);
    if (!parse.success) {
      const firstErr = Object.values(parse.error.flatten().fieldErrors).flat()[0] || 'Invalid data';
      throw new AppError(firstErr, 400);
    }

    const filter: any = { _id: req.params.id };
    if (req.user!.role !== 'super_admin') {
      filter.agency_id = req.user!.agencyId;
    }

    const supervisor = await Supervisor.findOne(filter);
    if (!supervisor) throw new AppError('Supervisor not found', 404);

    if (parse.data.employeeId) {
      const normalizedEmpId = parse.data.employeeId.trim().toUpperCase();
      if (normalizedEmpId !== supervisor.employee_id) {
        const dup = await Supervisor.findOne({
          agency_id: supervisor.agency_id,
          employee_id: normalizedEmpId,
          _id: { $ne: supervisor._id },
        }).lean();
        if (dup) throw new AppError(`Supervisor ID "${normalizedEmpId}" already exists`, 409);
        supervisor.employee_id = normalizedEmpId;
      }
    }

    if (parse.data.fullName !== undefined) supervisor.full_name = parse.data.fullName.trim();
    if (parse.data.phone !== undefined) supervisor.phone = parse.data.phone.trim();
    if (parse.data.email !== undefined) supervisor.email = parse.data.email.trim();
    if (parse.data.status !== undefined) supervisor.status = parse.data.status;
    if (parse.data.notes !== undefined) supervisor.notes = parse.data.notes.trim();

    await supervisor.save();

    await logAudit(null, {
      agencyId: supervisor.agency_id.toString(),
      userId: req.user!.userId,
      action: 'UPDATE_SUPERVISOR',
      entityType: 'supervisor',
      entityId: supervisor._id.toString(),
      req,
    });

    res.json({
      success: true,
      data: supervisor,
      message: 'Supervisor updated successfully',
    });
  })
);

/**
 * POST /api/supervisors/:id/reset-face
 * Reset supervisor's registered face so they can re-register
 */
router.post(
  '/:id/reset-face',
  asyncHandler(async (req: Request, res: Response) => {
    const filter: any = { _id: req.params.id };
    if (req.user!.role !== 'super_admin') {
      filter.agency_id = req.user!.agencyId;
    }

    const supervisor = await Supervisor.findOne(filter);
    if (!supervisor) throw new AppError('Supervisor not found', 404);

    supervisor.face_registered = false;
    supervisor.face_descriptor = undefined;
    await supervisor.save();

    await logAudit(null, {
      agencyId: supervisor.agency_id.toString(),
      userId: req.user!.userId,
      action: 'RESET_SUPERVISOR_FACE',
      entityType: 'supervisor',
      entityId: supervisor._id.toString(),
      req,
    });

    res.json({
      success: true,
      message: 'Supervisor face registration reset. They can re-register on their next visit.',
    });
  })
);

/**
 * DELETE /api/supervisors/:id
 * Delete supervisor (and their visit records) or deactivate
 */
router.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const filter: any = { _id: req.params.id };
    if (req.user!.role !== 'super_admin') {
      filter.agency_id = req.user!.agencyId;
    }

    const supervisor = await Supervisor.findOne(filter);
    if (!supervisor) throw new AppError('Supervisor not found', 404);

    await SupervisorVisit.deleteMany({ supervisor_id: supervisor._id });
    await Supervisor.deleteOne({ _id: supervisor._id });

    await logAudit(null, {
      agencyId: supervisor.agency_id.toString(),
      userId: req.user!.userId,
      action: 'DELETE_SUPERVISOR',
      entityType: 'supervisor',
      entityId: supervisor._id.toString(),
      req,
    });

    res.json({ success: true, message: 'Supervisor deleted' });
  })
);

export default router;
