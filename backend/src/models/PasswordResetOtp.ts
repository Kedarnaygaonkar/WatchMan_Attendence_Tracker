import mongoose, { Schema, Document } from 'mongoose';

export interface IPasswordResetOtp extends Document {
  user_id: mongoose.Types.ObjectId;
  email: string;
  otp_hash: string;
  attempts: number;
  verified: boolean;
  reset_token?: string;
  expires_at: Date;
  createdAt: Date;
  updatedAt: Date;
}

const passwordResetOtpSchema = new Schema<IPasswordResetOtp>(
  {
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    otp_hash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    verified: { type: Boolean, default: false },
    reset_token: { type: String },
    expires_at: { type: Date, required: true },
  },
  { timestamps: true }
);

// Auto-delete expired OTP documents
passwordResetOtpSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });
passwordResetOtpSchema.index({ email: 1, createdAt: -1 });

export const PasswordResetOtp = mongoose.model<IPasswordResetOtp>(
  'PasswordResetOtp',
  passwordResetOtpSchema
);
