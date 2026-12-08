import mongoose, { Schema, Document } from 'mongoose';
import { toJSON } from './plugins/toJSON';

export interface ISupervisorVisit extends Document {
  agency_id: mongoose.Types.ObjectId;
  supervisor_id: mongoose.Types.ObjectId;
  society_id: mongoose.Types.ObjectId;
  visit_date: Date;
  visit_time: Date;
  selfie_url?: string;
  latitude?: number;
  longitude?: number;
  gps_accuracy?: number;
  distance_from_society?: number;
  face_verified: boolean;
  face_match_score?: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const supervisorVisitSchema = new Schema<ISupervisorVisit>(
  {
    agency_id: { type: Schema.Types.ObjectId, ref: 'Agency', required: true },
    supervisor_id: { type: Schema.Types.ObjectId, ref: 'Supervisor', required: true },
    society_id: { type: Schema.Types.ObjectId, ref: 'Society', required: true },
    visit_date: { type: Date, required: true },
    visit_time: { type: Date, required: true, default: Date.now },
    selfie_url: { type: String },
    latitude: { type: Number },
    longitude: { type: Number },
    gps_accuracy: { type: Number },
    distance_from_society: { type: Number },
    face_verified: { type: Boolean, default: false },
    face_match_score: { type: Number },
    notes: { type: String },
  },
  { timestamps: true }
);

supervisorVisitSchema.plugin(toJSON);

// Indexes for fast monthly per-day reporting & agency scoping
supervisorVisitSchema.index({ agency_id: 1, supervisor_id: 1, visit_date: 1 });
supervisorVisitSchema.index({ agency_id: 1, visit_date: 1 });
supervisorVisitSchema.index({ society_id: 1, visit_date: 1 });

export const SupervisorVisit = mongoose.model<ISupervisorVisit>('SupervisorVisit', supervisorVisitSchema);
