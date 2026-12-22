import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { getDistance } from 'geolib';
import { Agency, Society, Supervisor, SupervisorVisit } from '../models';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { uploadBase64Image } from '../utils/blobStorage';

const router = Router();
// ⚠️ ALL routes here are PUBLIC — accessed via the agency's supervisor check-in URL

async function resolveAgencyByToken(token: string) {
  let agency = await Agency.findOne({ supervisor_token: token, status: 'active' }).lean();
  if (!agency && mongoose.Types.ObjectId.isValid(token)) {
    agency = await Agency.findOne({ _id: token, status: 'active' }).lean();
  }
  if (!agency) throw new AppError('Invalid or inactive agency supervisor link', 404);
  return agency;
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/supervisor-scan/:token
// Returns agency branding + all active societies under this agency
// ─────────────────────────────────────────────────────────────────────────────
router.get(
  '/:token',
  asyncHandler(async (req: Request, res: Response) => {
    const agency = await resolveAgencyByToken(req.params.token);

    const societies = await Society.find({
      agency_id: agency._id,
      is_active: true,
    })
      .select('name address latitude longitude geofence_radius wings gates')
      .sort({ name: 1 })
      .lean();

    res.json({
      success: true,
      data: {
        agency: {
          id: agency._id,
          name: agency.name,
          logo_url: agency.logo_url || null,
          banner_url: agency.banner_url || null,
          footer_url: agency.footer_url || null,
          background_url: agency.background_url || null,
        },
        societies: societies.map((s) => ({
          id: s._id,
          name: s.name,
          address: s.address,
          latitude: s.latitude,
          longitude: s.longitude,
          geofence_radius: s.geofence_radius,
        })),
      },
    });
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/supervisor-scan/lookup
// Looks up a supervisor by employee_id within the agency and returns today's visits
// ─────────────────────────────────────────────────────────────────────────────
router.post(
  '/lookup',
  asyncHandler(async (req: Request, res: Response) => {
    const { employee_id, agency_token } = req.body;
    if (!employee_id || !agency_token) {
      throw new AppError('employee_id and agency_token are required', 400);
    }

    const agency = await resolveAgencyByToken(agency_token);

    const supervisor = await Supervisor.findOne({
      employee_id: employee_id.trim().toUpperCase(),
      agency_id: agency._id,
      status: 'active',
    }).lean();

    if (!supervisor) {
      throw new AppError('Supervisor ID not found or inactive in this agency', 404);
    }

    // Fetch today's visits for this supervisor
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const tomorrowStart = new Date(todayStart);
    tomorrowStart.setDate(tomorrowStart.getDate() + 1);

    const todaysVisits = await SupervisorVisit.find({
      agency_id: agency._id,
      supervisor_id: supervisor._id,
      visit_time: { $gte: todayStart, $lt: tomorrowStart },
    })
      .populate<{ society_id: any }>('society_id', 'name address')
      .sort({ visit_time: -1 })
      .lean();

    res.json({
      success: true,
      data: {
        supervisor: {
          id: supervisor._id,
          full_name: supervisor.full_name,
          employee_id: supervisor.employee_id,
          phone: supervisor.phone || null,
          face_registered: !!supervisor.face_registered,
          face_descriptor: supervisor.face_registered ? supervisor.face_descriptor : null,
        },
        todays_visits: todaysVisits.map((v) => ({
          id: v._id,
          society_id: v.society_id?._id || v.society_id,
          society_name: v.society_id?.name || 'Society',
          visit_time: v.visit_time,
        })),
      },
    });
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/supervisor-scan/register-face
// Stores 128-element face descriptor for supervisor on first visit
// ─────────────────────────────────────────────────────────────────────────────
const registerFaceSchema = z.object({
  employee_id: z.string().min(1),
  agency_token: z.string().min(1),
  face_descriptor: z.array(z.number()).length(128),
});

router.post(
  '/register-face',
  asyncHandler(async (req: Request, res: Response) => {
    const parse = registerFaceSchema.safeParse(req.body);
    if (!parse.success) throw new AppError('Invalid face registration data', 400);

    const { employee_id, agency_token, face_descriptor } = parse.data;
    const agency = await resolveAgencyByToken(agency_token);

    const supervisor = await Supervisor.findOne({
      employee_id: employee_id.trim().toUpperCase(),
      agency_id: agency._id,
      status: 'active',
    });

    if (!supervisor) throw new AppError('Supervisor not found or inactive', 404);

    if (supervisor.face_registered) {
      throw new AppError('Face is already registered. Ask your agency admin to reset it.', 409);
    }

    supervisor.face_descriptor = face_descriptor;
    supervisor.face_registered = true;
    await supervisor.save();

    res.json({ success: true, message: 'Face registered successfully' });
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/supervisor-scan/checkin
// Marks supervisor entry at the selected society with photo & optional GPS
// ─────────────────────────────────────────────────────────────────────────────
const checkinSchema = z.object({
  employee_id: z.string().min(1),
  agency_token: z.string().min(1),
  society_id: z.string().min(1),
  selfie_url: z.string().min(1),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  gps_accuracy: z.number().optional(),
  face_verified: z.boolean().optional(),
  face_match_score: z.number().optional(),
  notes: z.string().max(500).optional(),
});

router.post(
  '/checkin',
  asyncHandler(async (req: Request, res: Response) => {
    const parse = checkinSchema.safeParse(req.body);
    if (!parse.success) throw new AppError('Invalid supervisor check-in data', 400);

    const {
      employee_id,
      agency_token,
      society_id,
      selfie_url,
      latitude,
      longitude,
      gps_accuracy,
      face_verified,
      face_match_score,
      notes,
    } = parse.data;

    const agency = await resolveAgencyByToken(agency_token);

    const supervisor = await Supervisor.findOne({
      employee_id: employee_id.trim().toUpperCase(),
      agency_id: agency._id,
      status: 'active',
    }).lean();

    if (!supervisor) throw new AppError('Supervisor not found or inactive', 404);

    if (supervisor.face_registered && face_verified !== true) {
      throw new AppError('Face verification is required to mark society visit', 403);
    }

    if (!mongoose.Types.ObjectId.isValid(society_id)) {
      throw new AppError('Invalid society selected', 400);
    }

    const society = await Society.findOne({
      _id: society_id,
      agency_id: agency._id,
      is_active: true,
    }).lean();

    if (!society) {
      throw new AppError('Selected society not found in this agency', 404);
    }

    let distanceFromSociety: number | undefined;
    if (
      latitude !== undefined &&
      longitude !== undefined &&
      society.latitude !== undefined &&
      society.longitude !== undefined
    ) {
      distanceFromSociety = getDistance(
        { latitude, longitude },
        { latitude: society.latitude, longitude: society.longitude }
      );
    }

    const now = new Date();
    const visitDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    const uploadedSelfieUrl = await uploadBase64Image(selfie_url, 'supervisor-selfies', supervisor.employee_id);

    const visit = await SupervisorVisit.create({
      agency_id: agency._id,
      supervisor_id: supervisor._id,
      society_id: society._id,
      visit_date: visitDate,
      visit_time: now,
      selfie_url: uploadedSelfieUrl,
      latitude,
      longitude,
      gps_accuracy,
      distance_from_society: distanceFromSociety,
      face_verified: face_verified ?? true,
      face_match_score,
      notes: notes?.trim() || undefined,
    });

    res.status(201).json({
      success: true,
      message: `Entry marked at ${society.name}!`,
      data: {
        visit_id: visit._id,
        supervisor_name: supervisor.full_name,
        employee_id: supervisor.employee_id,
        society_id: society._id,
        society_name: society.name,
        visit_time: visit.visit_time,
        distance_from_society: distanceFromSociety ?? null,
      },
    });
  })
);

export default router;
