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
  pan_number?: string;
  gstin?: string;
  state?: string;
  bank_name?: string;
  account_name?: string;
  account_number?: string;
  ifsc_code?: string;
  branch_name?: string;
  default_monthly_rate?: number;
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
    pan_number: { type: String },
    gstin: { type: String },
    state: { type: String },
    bank_name: { type: String },
    account_name: { type: String },
    account_number: { type: String },
    ifsc_code: { type: String },
    branch_name: { type: String },
    default_monthly_rate: { type: Number, min: 0 },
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
