import mongoose, { Schema, Document } from 'mongoose';
import { toJSON } from './plugins/toJSON';

export interface ISupervisor extends Document {
  agency_id: mongoose.Types.ObjectId;
  employee_id: string;
  full_name: string;
  phone?: string;
  email?: string;
  profile_photo_url?: string;
  /** 128-element face embedding from face-api.js */
  face_descriptor?: number[];
  /** Whether the supervisor has completed face registration */
  face_registered: boolean;
  status: 'active' | 'inactive' | 'suspended';
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const supervisorSchema = new Schema<ISupervisor>(
  {
    agency_id: { type: Schema.Types.ObjectId, ref: 'Agency', required: true },
    employee_id: { type: String, required: true },
    full_name: { type: String, required: true },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    profile_photo_url: { type: String },
    face_descriptor: { type: [Number], default: undefined },
    face_registered: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
    },
    notes: { type: String },
  },
  { timestamps: true }
);

supervisorSchema.plugin(toJSON);

// Indexes
supervisorSchema.index({ agency_id: 1, employee_id: 1 }, { unique: true });
supervisorSchema.index({ agency_id: 1, status: 1 });

export const Supervisor = mongoose.model<ISupervisor>('Supervisor', supervisorSchema);
