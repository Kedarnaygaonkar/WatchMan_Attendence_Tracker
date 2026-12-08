import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config';
import { Agency, Society, Supervisor, SupervisorVisit } from '../models';

const SAMPLE_SUPERVISORS = [
  { employee_id: 'SUP-001', full_name: 'Rajesh Patil', phone: '9822011223', email: 'rajesh.patil@agency.in', notes: 'North Zone Field Supervisor' },
  { employee_id: 'SUP-002', full_name: 'Vikram Shinde', phone: '9822044556', email: 'vikram.shinde@agency.in', notes: 'West Zone Field Supervisor' },
  { employee_id: 'SUP-003', full_name: 'Suresh Kulkarni', phone: '9822077889', email: 'suresh.kulkarni@agency.in', notes: 'Night Patrol Supervisor' },
];

const SAMPLE_NOTES = [
  'All guards present on duty, logbook verified.',
  'Gate register & uniform compliance checked.',
  'Night shift handover verified on site.',
  'CCTV & biometric attendance cross-checked.',
  'Reliever briefed, all posts covered.',
];

async function run() {
  await mongoose.connect(config.database.uri);
  console.log('Connected to MongoDB');

  const agencies = await Agency.find({ status: 'active' });
  if (agencies.length === 0) {
    console.log('No active agencies found.');
    await mongoose.disconnect();
    return;
  }

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed
  const todayDay = now.getDate();

  for (const agency of agencies) {
    if (!agency.supervisor_token) {
      agency.supervisor_token = uuidv4();
      await agency.save();
    }

    const societies = await Society.find({ agency_id: agency._id, is_active: true }).sort({ name: 1 }).lean();
    if (societies.length === 0) {
      console.log(`Skipping agency "${agency.name}" (no active societies)`);
      continue;
    }

    console.log(`Seeding supervisors for agency: ${agency.name} (token: ${agency.supervisor_token})`);

    const createdSups = [];
    for (const sData of SAMPLE_SUPERVISORS) {
      let sup = await Supervisor.findOne({ agency_id: agency._id, employee_id: sData.employee_id });
      if (!sup) {
        sup = await Supervisor.create({
          agency_id: agency._id,
          employee_id: sData.employee_id,
          full_name: sData.full_name,
          phone: sData.phone,
          email: sData.email,
          notes: sData.notes,
          status: 'active',
          face_registered: false,
        });
        console.log(`  + Created supervisor ${sup.employee_id} (${sup.full_name})`);
      } else {
        console.log(`  = Supervisor ${sup.employee_id} already exists`);
      }
      createdSups.push(sup);
    }

    // Seed visits for current month (days 1..todayDay) if none exist yet for this month
    const monthStart = new Date(Date.UTC(currentYear, currentMonth, 1, 0, 0, 0, 0));
    const monthEnd = new Date(Date.UTC(currentYear, currentMonth, todayDay, 23, 59, 59, 999));

    const existingVisitsCount = await SupervisorVisit.countDocuments({
      agency_id: agency._id,
      visit_time: { $gte: monthStart, $lte: monthEnd },
    });

    if (existingVisitsCount > 0) {
      console.log(`  = ${existingVisitsCount} visits already exist for current month, skipping visit generation.`);
      continue;
    }

    const visitDocs: any[] = [];
    for (let si = 0; si < createdSups.length; si++) {
      const sup = createdSups[si];
      for (let day = 1; day <= todayDay; day++) {
        // Give each supervisor an occasional off-day
        if ((day + si) % 6 === 0) continue;

        // Visit 2 to 3 societies per day
        const visitsToday = Math.min(societies.length, 2 + ((day + si) % 2));
        for (let v = 0; v < visitsToday; v++) {
          const soc = societies[(si + day + v) % societies.length];
          const hour = 9 + v * 2 + (si % 2); // 9 AM, 11 AM, 1 PM ...
          const minute = (day * 13 + v * 17 + si * 7) % 60;

          const visitDate = new Date(Date.UTC(currentYear, currentMonth, day, 0, 0, 0, 0));
          const visitTime = new Date(currentYear, currentMonth, day, hour, minute, 0, 0);

          visitDocs.push({
            agency_id: agency._id,
            supervisor_id: sup._id,
            society_id: soc._id,
            visit_date: visitDate,
            visit_time: visitTime,
            latitude: soc.latitude,
            longitude: soc.longitude,
            gps_accuracy: 12,
            distance_from_society: 15 + ((day + v * 9) % 35),
            face_verified: true,
            face_match_score: 0.24,
            notes: SAMPLE_NOTES[(day + v + si) % SAMPLE_NOTES.length],
          });
        }
      }
    }

    if (visitDocs.length > 0) {
      await SupervisorVisit.insertMany(visitDocs);
      console.log(`  + Inserted ${visitDocs.length} sample supervisor visits for ${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`);
    }
  }

  await mongoose.disconnect();
  console.log('Done seeding supervisors!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
