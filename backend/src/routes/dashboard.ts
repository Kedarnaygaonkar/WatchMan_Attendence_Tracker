import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { Attendance, Society, Assignment, Watchman } from '../models';

const router = Router();
router.use(authenticate);
router.use(requireRole(['agency_admin', 'super_admin']));

function getAgencyId(req: Request): string | null {
  if (req.user!.role === 'super_admin') {
    const id = req.query.agency_id || req.body.agencyId;
    if (id) return id as string;
    return null;
  }
  return req.user!.agencyId!;
}

/**
 * GET /api/dashboard/summary
 * Returns today's attendance summary for the agency dashboard.
 */
router.get('/summary', asyncHandler(async (req: Request, res: Response) => {
  const agencyId = getAgencyId(req);
  const todayStr = new Date().toISOString().split('T')[0];
  const today = new Date(todayStr);

  const agencyFilter: any = {};
  if (agencyId) agencyFilter.agency_id = new mongoose.Types.ObjectId(agencyId);

  const wideStart = new Date(today.getTime() - 14 * 3600000);
  const wideEnd = new Date(today.getTime() + 24 * 3600000 + 14 * 3600000);

  const [
    attendanceList,
    societiesCount,
    assignmentsCount,
    watchmenCount,
  ] = await Promise.all([
    Attendance.find({
      ...agencyFilter,
      $or: [
        { attendance_date: today },
        { check_in_time: { $gte: wideStart, $lte: wideEnd } },
      ],
    }).select('watchman_id status verification_status').lean(),
    Society.countDocuments({ ...agencyFilter, is_active: true }),
    Assignment.countDocuments({
      ...agencyFilter,
      is_active: true,
      start_date: { $lte: today },
      $or: [{ end_date: null }, { end_date: { $exists: false } }, { end_date: { $gte: today } }],
    }),
    Watchman.countDocuments({ ...agencyFilter, status: 'active' }),
  ]);

  const presentWatchmen = new Set<string>();
  const lateWatchmen = new Set<string>();
  let suspiciousCount = 0;

  attendanceList.forEach(a => {
    const wid = a.watchman_id?.toString();
    if (a.status === 'present' || a.status === 'late') {
      if (wid) presentWatchmen.add(wid);
    }
    if (a.status === 'late') {
      if (wid) lateWatchmen.add(wid);
    }
    if (a.verification_status === 'suspicious' || a.verification_status === 'review_required') suspiciousCount++;
  });

  const presentCount = presentWatchmen.size;
  const lateCount = lateWatchmen.size;
  const absentCount = watchmenCount - presentCount;

  res.json({
    success: true,
    data: {
      date: todayStr,
      totalWatchmen: watchmenCount,
      present: presentCount,
      late: lateCount,
      absent: Math.max(0, absentCount),
      suspicious: suspiciousCount,
      totalSocieties: societiesCount,
      activeAssignments: assignmentsCount,
    },
  });
}));

/**
 * GET /api/dashboard/live-attendance
 * Real-time attendance feed for today with watchman/society details.
 */
router.get('/live-attendance', asyncHandler(async (req: Request, res: Response) => {
  const agencyId = getAgencyId(req);
  const today = new Date(new Date().toISOString().split('T')[0]);
  const wideStart = new Date(today.getTime() - 14 * 3600000);
  const wideEnd = new Date(today.getTime() + 24 * 3600000 + 14 * 3600000);
  const { societyId, status } = req.query;

  const matchStage: any = {
    $or: [
      { attendance_date: today },
      { check_in_time: { $gte: wideStart, $lte: wideEnd } },
    ],
  };
  if (agencyId && mongoose.Types.ObjectId.isValid(agencyId)) {
    matchStage.agency_id = new mongoose.Types.ObjectId(agencyId);
  }
  if (societyId && mongoose.Types.ObjectId.isValid(societyId as string)) {
    matchStage.society_id = new mongoose.Types.ObjectId(societyId as string);
  }
  if (status) matchStage.status = status;

  const list = await Attendance.aggregate([
    { $match: matchStage },
    {
      $lookup: {
        from: 'watchmen',
        localField: 'watchman_id',
        foreignField: '_id',
        as: 'watchman',
      },
    },
    { $unwind: '$watchman' },
    {
      $lookup: {
        from: 'societies',
        localField: 'society_id',
        foreignField: '_id',
        as: 'society',
      },
    },
    { $unwind: '$society' },
    {
      $lookup: {
        from: 'shifts',
        localField: 'shift_id',
        foreignField: '_id',
        as: 'shift',
      },
    },
    { $unwind: '$shift' },
    {
      $addFields: {
        watchman_name: '$watchman.full_name',
        employee_id: '$watchman.employee_id',
        watchman_phone: '$watchman.phone',
        society_name: '$society.name',
        shift_name: '$shift.name',
        start_time: '$shift.start_time',
        end_time: '$shift.end_time',
      },
    },
    { $project: { watchman: 0, society: 0, shift: 0, selfie_url: 0, check_out_selfie_url: 0 } },
    { $sort: { check_in_time: -1 } },
  ]);

  const formatted = list.map(a => {
    a.id = a._id.toString();
    delete a._id;
    delete a.__v;
    return a;
  });

  res.json({ success: true, data: formatted });
}));

/**
 * GET /api/dashboard/missing-attendance
 * Watchmen who have active assignments today but haven't marked attendance.
 */
router.get('/missing-attendance', asyncHandler(async (req: Request, res: Response) => {
  const agencyId = getAgencyId(req);
  const todayStr = new Date().toISOString().split('T')[0];
  const today = new Date(todayStr);
  const now = new Date().toTimeString().slice(0, 5);

  const matchAssignment: any = {
    is_active: true,
    start_date: { $lte: today },
    $or: [{ end_date: null }, { end_date: { $exists: false } }, { end_date: { $gte: today } }],
  };
  if (agencyId) matchAssignment.agency_id = new mongoose.Types.ObjectId(agencyId);

  const attFilter: any = { attendance_date: today };
  if (agencyId) attFilter.agency_id = new mongoose.Types.ObjectId(agencyId);

  const [assignments, todaysAttendances] = await Promise.all([
    Assignment.find(matchAssignment)
      .populate('watchman_id', 'full_name employee_id phone')
      .populate('society_id', 'name')
      .populate('shift_id', 'name start_time end_time late_threshold_minutes')
      .lean(),
    Attendance.find(attFilter).select('watchman_id shift_id').lean(),
  ]);

  // O(1) lookup Set of watchman|shift combinations already marked today
  const markedSet = new Set<string>(
    todaysAttendances.map((a: any) => `${a.watchman_id?.toString()}|${a.shift_id?.toString()}`)
  );

  const missing = assignments
    .filter((row: any) => {
      if (!row.watchman_id || !row.society_id || !row.shift_id) return false;
      const key = `${row.watchman_id._id?.toString() || row.watchman_id}|${row.shift_id._id?.toString() || row.shift_id}`;
      if (markedSet.has(key)) return false;
      const start = (row.shift_id.start_time || '').slice(0, 5);
      return now >= start;
    })
    .map((a: any) => ({
      id: a._id.toString(),
      assignment_id: a._id.toString(),
      watchman_name: a.watchman_id.full_name,
      employee_id: a.watchman_id.employee_id,
      watchman_phone: a.watchman_id.phone,
      society_name: a.society_id.name,
      shift_name: a.shift_id.name,
      start_time: a.shift_id.start_time,
      end_time: a.shift_id.end_time,
      late_threshold_minutes: a.shift_id.late_threshold_minutes,
    }))
    .sort((a, b) => (a.start_time || '').localeCompare(b.start_time || '') || (a.watchman_name || '').localeCompare(b.watchman_name || ''));

  res.json({ success: true, data: missing });
}));

/**
 * GET /api/dashboard/society-coverage
 * Shows coverage per society (required guards vs present today).
 */
router.get('/society-coverage', asyncHandler(async (req: Request, res: Response) => {
  const agencyId = getAgencyId(req);
  const todayStr = new Date().toISOString().split('T')[0];
  const today = new Date(todayStr);
  const wideStart = new Date(today.getTime() - 14 * 3600000);
  const wideEnd = new Date(today.getTime() + 24 * 3600000 + 14 * 3600000);

  const matchSoc: any = { is_active: true };
  if (agencyId && mongoose.Types.ObjectId.isValid(agencyId)) {
    matchSoc.agency_id = new mongoose.Types.ObjectId(agencyId);
  }

  const attMatch: any = {
    status: { $in: ['present', 'late'] },
    $or: [
      { attendance_date: today },
      { check_in_time: { $gte: wideStart, $lte: wideEnd } },
    ],
  };
  if (agencyId && mongoose.Types.ObjectId.isValid(agencyId)) {
    attMatch.agency_id = new mongoose.Types.ObjectId(agencyId);
  }

  const [societies, counts] = await Promise.all([
    Society.find(matchSoc).sort({ name: 1 }).lean(),
    Attendance.aggregate([
      { $match: attMatch },
      { $group: { _id: '$society_id', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = new Map<string, number>(
    counts.filter((c: any) => c._id).map((c: any) => [c._id.toString(), c.count])
  );

  const formatted = societies.map((s: any) => {
    const { _id, __v, ...rest } = s;
    return {
      id: _id.toString(),
      ...rest,
      present_count: countMap.get(_id.toString()) || 0,
    };
  });

  res.json({ success: true, data: formatted });
}));

export default router;
