import nodemailer from 'nodemailer';

interface SendOtpResult {
  sentViaEmail: boolean;
}

/**
 * Sends a 6-digit password reset OTP email using SMTP if configured.
 * Falls back cleanly to console logging when SMTP env vars are not set.
 */
export async function sendPasswordResetOtpEmail(
  toEmail: string,
  adminName: string,
  otp: string
): Promise<SendOtpResult> {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user || 'no-reply@watchtrack.app';

  if (!host || !user || !pass) {
    console.log(`[OTP EMAIL FALLBACK] Password reset OTP for ${toEmail}: ${otp} (valid 10 mins)`);
    return { sentViaEmail: false };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: `"WatchTrack Security" <${from}>`,
    to: toEmail,
    subject: 'WatchTrack Admin Password Reset OTP',
    text: `Hello ${adminName},\n\nYour 6-digit OTP to reset your WatchTrack Admin password is: ${otp}\n\nThis OTP is valid for 10 minutes. If you did not request this, please ignore this email.`,
    html: `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff; color: #0f172a;">
        <h2 style="margin: 0 0 8px; color: #1a2a5e;">Password Reset Verification</h2>
        <p style="margin: 0 0 16px; font-size: 14px; color: #475569;">
          Hello <strong>${adminName}</strong>, use the 6-digit OTP below to reset your WatchTrack Admin password:
        </p>
        <div style="text-align: center; padding: 16px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; margin-bottom: 16px;">
          <span style="font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #1a3db5;">${otp}</span>
        </div>
        <p style="margin: 0; font-size: 12px; color: #64748b;">
          This code expires in <strong>10 minutes</strong>. Do not share it with anyone.
        </p>
      </div>
    `,
  });

  return { sentViaEmail: true };
}
