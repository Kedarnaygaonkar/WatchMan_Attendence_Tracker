import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { config } from '../config';
import { asyncHandler } from '../middleware/errorHandler';
import { authenticate } from '../middleware/auth';
import { JwtPayload } from '../types';
import { User, Agency, Watchman, PasswordResetOtp } from '../models';
import { sendPasswordResetOtpEmail } from '../utils/mailer';

const router = Router();

// Brute-force protection strictly on login & OTP/password reset routes (not /refresh or /me)
const authAttemptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many login or reset attempts. Please wait 15 minutes.' },
});

const loginSchema = z.object({
  email: z.string().email('Invalid email'),
  password: z.string().min(1, 'Password is required'),
});

/** Generate access + refresh tokens */
function generateTokens(payload: JwtPayload) {
  const accessToken = jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn as unknown as number,
  });
  const refreshToken = jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn as unknown as number,
  });
  return { accessToken, refreshToken };
}

/**
 * POST /api/auth/login
 * Authenticates a user and returns JWT tokens + user profile.
 */
router.post(
  '/login',
  authAttemptLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const parse = loginSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid input',
        errors: parse.error.flatten().fieldErrors,
      });
      return;
    }

    const { email, password } = parse.data;

    // Fetch user with agency info
    const user = await User.findOne({ email: email.toLowerCase().trim() }).populate('agency_id').exec();

    if (!user) {
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    if (!user.is_active) {
      res.status(403).json({ success: false, message: 'Account is inactive. Please contact your agency.' });
      return;
    }

    // Check agency status (not applicable for super_admin)
    let agencyStatus = 'active';
    let agencyName = null;
    if (user.agency_id) {
      const agency = user.agency_id as any; // Populated doc
      agencyStatus = agency.status;
      agencyName = agency.name;
    }

    if (user.agency_id && agencyStatus !== 'active') {
      res.status(403).json({ success: false, message: 'Agency account is suspended.' });
      return;
    }

    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    // Update last_login
    user.last_login = new Date();
    await user.save();

    // If watchman role, fetch watchman profile
    let watchmanProfile = null;
    if (user.role === 'watchman') {
      watchmanProfile = await Watchman.findOne({ user_id: user._id }).exec();

      if (!watchmanProfile || watchmanProfile.status !== 'active') {
        res.status(403).json({
          success: false,
          message: 'Your watchman account is inactive. Please contact your agency.',
        });
        return;
      }
    }

    // Build JWT payload
    const payload: JwtPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      agencyId: user.agency_id ? (user.agency_id as any)._id.toString() : undefined,
    };
    if (watchmanProfile) {
      payload.watchmanId = watchmanProfile.id;
    }

    const tokens = generateTokens(payload);

    res.json({
      success: true,
      data: {
        ...tokens,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          agencyId: user.agency_id ? (user.agency_id as any)._id.toString() : null,
          agencyName,
          watchman: watchmanProfile ? {
            id: watchmanProfile.id,
            employee_id: watchmanProfile.employee_id,
            full_name: watchmanProfile.full_name,
            phone: watchmanProfile.phone,
            profile_photo_url: watchmanProfile.profile_photo_url,
            status: watchmanProfile.status,
          } : null,
        },
      },
    });
  })
);

/**
 * POST /api/auth/refresh
 * Refreshes an expired access token using a valid refresh token.
 */
router.post(
  '/refresh',
  asyncHandler(async (req: Request, res: Response) => {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      res.status(400).json({ success: false, message: 'Refresh token is required' });
      return;
    }

    try {
      const decoded = jwt.verify(refreshToken, config.jwt.refreshSecret) as JwtPayload;

      // Verify user is still active
      const user = await User.findById(decoded.userId).populate('agency_id').exec();
      if (!user || !user.is_active) {
        throw new Error('User inactive or deleted');
      }

      if (user.agency_id) {
        const agency = user.agency_id as any;
        if (agency.status !== 'active') {
          throw new Error('Agency suspended');
        }
      }

      // Re-issue tokens
      const payload: JwtPayload = {
        userId: user.id,
        email: user.email,
        role: user.role,
        agencyId: user.agency_id ? (user.agency_id as any)._id.toString() : undefined,
        watchmanId: decoded.watchmanId,
      };

      const tokens = generateTokens(payload);
      res.json({ success: true, data: tokens });
    } catch (error) {
      res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
    }
  })
);

/**
 * GET /api/auth/me
 * Retrieves current user profile based on JWT.
 */
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const user = await User.findById(req.user!.userId).populate('agency_id').exec();
    
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    let watchmanProfile = null;
    if (user.role === 'watchman') {
      watchmanProfile = await Watchman.findOne({ user_id: user._id }).exec();
    }

    let agencyName = null;
    if (user.agency_id) {
      agencyName = (user.agency_id as any).name;
    }

    res.json({
      success: true,
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        agencyId: user.agency_id ? (user.agency_id as any)._id.toString() : null,
        agencyName,
        watchman: watchmanProfile ? {
          id: watchmanProfile.id,
          employee_id: watchmanProfile.employee_id,
          full_name: watchmanProfile.full_name,
          phone: watchmanProfile.phone,
          profile_photo_url: watchmanProfile.profile_photo_url,
          status: watchmanProfile.status,
        } : null,
      },
    });
  })
);

// ─────────────────────────────────────────────────────────────────────────────
// FORGOT PASSWORD + OTP VERIFICATION (Admin & Super Admin)
// ─────────────────────────────────────────────────────────────────────────────
const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

const verifyOtpSchema = z.object({
  email: z.string().email('Valid email is required'),
  otp: z.string().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
});

const resetPasswordSchema = z.object({
  email: z.string().email('Valid email is required'),
  resetToken: z.string().min(1, 'Reset token is required'),
  newPassword: z.string().min(6, 'Password must be at least 6 characters'),
});

/**
 * POST /api/auth/forgot-password
 * Generates a 6-digit OTP for an active agency_admin or super_admin and emails it.
 */
router.post(
  '/forgot-password',
  authAttemptLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const parse = forgotPasswordSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({
        success: false,
        message: parse.error.flatten().fieldErrors.email?.[0] || 'Invalid email address',
      });
      return;
    }

    const email = parse.data.email.toLowerCase().trim();
    const user = await User.findOne({
      email,
      role: { $in: ['agency_admin', 'super_admin'] },
    }).exec();

    if (!user) {
      res.status(404).json({
        success: false,
        message: 'No admin account found with this email address.',
      });
      return;
    }

    if (!user.is_active) {
      res.status(403).json({
        success: false,
        message: 'This admin account is inactive. Please contact Super Admin.',
      });
      return;
    }

    // Generate 6-digit OTP
    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = await bcrypt.hash(otp, 8);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Invalidate any previous OTPs for this user
    await PasswordResetOtp.deleteMany({ user_id: user._id });

    await PasswordResetOtp.create({
      user_id: user._id,
      email,
      otp_hash: otpHash,
      attempts: 0,
      verified: false,
      expires_at: expiresAt,
    });

    let sentViaEmail = false;
    try {
      const mailResult = await sendPasswordResetOtpEmail(email, user.name, otp);
      sentViaEmail = mailResult.sentViaEmail;
    } catch (err) {
      console.error('Failed to send OTP email:', err);
      res.status(500).json({
        success: false,
        message: 'Failed to send OTP email. Please verify SMTP settings or try again.',
      });
      return;
    }

    res.json({
      success: true,
      message: sentViaEmail
        ? `A 6-digit OTP has been sent to ${email}.`
        : `OTP generated for ${email}. (SMTP not configured — use the preview OTP below.)`,
      data: {
        delivery: sentViaEmail ? 'email' : 'preview',
        ...(sentViaEmail ? {} : { previewOtp: otp }),
        expiresInMinutes: 10,
      },
    });
  })
);

/**
 * POST /api/auth/verify-reset-otp
 * Verifies the 6-digit OTP and issues a short-lived resetToken.
 */
router.post(
  '/verify-reset-otp',
  authAttemptLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const parse = verifyOtpSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({
        success: false,
        message: parse.error.flatten().fieldErrors.otp?.[0] || 'Please enter a valid 6-digit OTP',
      });
      return;
    }

    const email = parse.data.email.toLowerCase().trim();
    const { otp } = parse.data;

    const record = await PasswordResetOtp.findOne({
      email,
      expires_at: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .exec();

    if (!record) {
      res.status(400).json({
        success: false,
        message: 'OTP expired or not found. Please request a new OTP.',
      });
      return;
    }

    if (record.attempts >= 5) {
      await PasswordResetOtp.deleteOne({ _id: record._id });
      res.status(429).json({
        success: false,
        message: 'Too many invalid OTP attempts. Please request a new OTP.',
      });
      return;
    }

    const isMatch = await bcrypt.compare(otp, record.otp_hash);
    if (!isMatch) {
      record.attempts += 1;
      await record.save();
      const remaining = Math.max(0, 5 - record.attempts);
      res.status(400).json({
        success: false,
        message: `Invalid OTP. ${remaining} attempt(s) remaining.`,
      });
      return;
    }

    const resetToken = uuidv4();
    record.verified = true;
    record.reset_token = resetToken;
    await record.save();

    res.json({
      success: true,
      message: 'OTP verified successfully.',
      data: { resetToken },
    });
  })
);

/**
 * POST /api/auth/reset-password
 * Resets the admin's password after OTP verification.
 */
router.post(
  '/reset-password',
  authAttemptLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const parse = resetPasswordSchema.safeParse(req.body);
    if (!parse.success) {
      const errs = parse.error.flatten().fieldErrors;
      res.status(400).json({
        success: false,
        message: errs.newPassword?.[0] || errs.email?.[0] || 'Invalid reset request',
      });
      return;
    }

    const email = parse.data.email.toLowerCase().trim();
    const { resetToken, newPassword } = parse.data;

    const record = await PasswordResetOtp.findOne({
      email,
      reset_token: resetToken,
      verified: true,
      expires_at: { $gt: new Date() },
    }).exec();

    if (!record) {
      res.status(400).json({
        success: false,
        message: 'Reset session expired or invalid. Please verify OTP again.',
      });
      return;
    }

    const user = await User.findById(record.user_id).exec();
    if (!user || !user.is_active) {
      res.status(404).json({ success: false, message: 'Admin account not found or inactive.' });
      return;
    }

    user.password_hash = await bcrypt.hash(newPassword, 10);
    await user.save();

    await PasswordResetOtp.deleteMany({ user_id: user._id });

    res.json({
      success: true,
      message: 'Password reset successfully! You can now sign in with your new password.',
    });
  })
);

export default router;
