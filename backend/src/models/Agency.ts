import mongoose, { Schema, Document } from 'mongoose';
import { toJSON } from './plugins/toJSON';

export interface IAgency extends Document {
  name: string;
  email: string;
  phone?: string;
  address?: string;
  logo_url?: string;
  banner_url?: string;
  footer_url?: string;
  background_url?: string;
  supervisor_token?: string;
  status: 'active' | 'inactive' | 'suspended';
  createdAt: Date;
  updatedAt: Date;
}

const agencySchema = new Schema<IAgency>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    phone: { type: String },
    address: { type: String },
    logo_url: { type: String },
    banner_url: { type: String },
    footer_url: { type: String },
    background_url: { type: String },
    supervisor_token: { type: String, index: true },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
    },
  },
  { timestamps: true }
);

agencySchema.plugin(toJSON);

export const Agency = mongoose.model<IAgency>('Agency', agencySchema);
