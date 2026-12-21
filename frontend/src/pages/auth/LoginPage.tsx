import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, AlertCircle, Building2, ShieldCheck, ArrowLeft, KeyRound, CheckCircle2 } from 'lucide-react';
import api from '../../api/client';
import { useAuthStore } from '../../stores/authStore';
import toast from 'react-hot-toast';

interface LoginPageProps {
  defaultPortal?: 'admin' | 'super_admin';
}

export default function LoginPage({ defaultPortal }: LoginPageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setAuth } = useAuthStore();

  const queryPortal = searchParams.get('portal');
  const initialPortal: 'admin' | 'super_admin' =
    defaultPortal ||
    (queryPortal === 'super_admin' ? 'super_admin' : 'admin');

  const [activePortal, setActivePortal] = useState<'admin' | 'super_admin'>(initialPortal);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Forgot Password + OTP Verification state
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotStep, setForgotStep] = useState<'email' | 'otp' | 'new_password'>('email');
  const [resetEmail, setResetEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (queryPortal === 'super_admin') {
      setActivePortal('super_admin');
    } else if (queryPortal === 'admin') {
      setActivePortal('admin');
    }
  }, [queryPortal]);

  function openForgotPassword() {
    setForgotMode(true);
    setForgotStep('email');
    setResetEmail(email.trim());
    setOtp('');
    setResetToken('');
    setNewPassword('');
    setConfirmPassword('');
    setPreviewOtp(null);
    setError('');
  }

  function exitForgotPassword() {
    setForgotMode(false);
    setForgotStep('email');
    setError('');
    setPreviewOtp(null);
  }

  async function handleRequestOtp(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!resetEmail.trim()) {
      setError('Please enter your admin email address.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: resetEmail.trim() });
      if (data.success) {
        setPreviewOtp(data.data?.previewOtp || null);
        setForgotStep('otp');
        setResendCooldown(60);
        toast.success(data.data?.delivery === 'email' ? '6-digit OTP sent to your email!' : '6-digit OTP generated!');
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to send OTP.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Please enter the 6-digit numeric OTP.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/verify-reset-otp', {
        email: resetEmail.trim(),
        otp: otp.trim(),
      });
      if (data.success && data.data?.resetToken) {
        setResetToken(data.data.resetToken);
        setForgotStep('new_password');
        toast.success('OTP verified! Please set your new password.');
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Invalid or expired OTP.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/reset-password', {
        email: resetEmail.trim(),
        resetToken,
        newPassword,
      });
      if (data.success) {
        toast.success('Password reset successfully! Please sign in.');
        setEmail(resetEmail.trim());
        setPassword('');
        exitForgotPassword();
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to reset password.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const { data } = await api.post('/auth/login', { email, password });
      if (data.success) {
        const { user, accessToken, refreshToken } = data.data;

        if (user.role === 'watchman') {
          setError('Watchman accounts cannot sign in to management portals. Please use your society QR code to mark attendance.');
          return;
        }

        setAuth(user, accessToken, refreshToken);

        if (user.role === 'super_admin') {
          toast.success(`Welcome, Super Admin ${user.name}!`);
          navigate('/agency', { replace: true });
        } else if (user.role === 'agency_admin') {
          toast.success(`Welcome back, ${user.name} (${user.agencyName || 'Agency Admin'})!`);
          navigate('/admin', { replace: true });
        } else {
          navigate('/agency', { replace: true });
        }
      }
    } catch (err: unknown) {
      const message = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message || 'Login failed. Please check your credentials.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  const isSuper = activePortal === 'super_admin';

  return (
    <div className="min-h-screen bg-surface-900 flex items-center justify-center p-4 relative">
      {/* Background gradients */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className={`absolute -top-40 -right-40 w-96 h-96 rounded-full blur-3xl transition-all duration-700 ${
          isSuper ? 'bg-purple-600/15' : 'bg-brand-600/15'
        }`} />
        <div className={`absolute -bottom-40 -left-40 w-96 h-96 rounded-full blur-3xl transition-all duration-700 ${
          isSuper ? 'bg-indigo-800/15' : 'bg-brand-800/15'
        }`} />
      </div>

      <div className="relative w-full max-w-md animate-slide-up">
        {/* Logo / Brand Header */}
        <div className="text-center mb-6">
          <div className={`inline-flex items-center justify-center w-20 h-20 rounded-3xl shadow-glow mb-4 transition-all duration-300 ${
            isSuper
              ? 'bg-gradient-to-br from-purple-500 to-indigo-700'
              : 'bg-gradient-to-br from-brand-500 to-brand-700'
          }`}>
            <img
              src="/logo.png"
              alt="Logo"
              width={48}
              height={48}
              style={{ width: '48px', height: '48px', objectFit: 'contain' }}
              className="w-12 h-12 object-contain"
            />
          </div>
          <h1 className="text-3xl font-black text-slate-100 tracking-tight">
            Watchman Tracker
          </h1>
          <p className="text-slate-500 mt-1 text-sm">Security Agency Management Platform</p>
        </div>

        {/* Portal Switcher Tabs */}
        <div className="grid grid-cols-2 gap-2 p-1.5 bg-surface-800/90 border border-surface-700/60 rounded-2xl mb-4 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => { setActivePortal('admin'); setError(''); }}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-sm font-semibold transition-all duration-200 ${
              !isSuper
                ? 'bg-gradient-to-r from-brand-600 to-brand-700 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-surface-700/40'
            }`}
          >
            <Building2 className="w-4 h-4 shrink-0" />
            <span>Agency Admin</span>
          </button>

          <button
            type="button"
            onClick={() => { setActivePortal('super_admin'); setError(''); }}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-sm font-semibold transition-all duration-200 ${
              isSuper
                ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-surface-700/40'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Super Admin</span>
          </button>
        </div>

        {/* Login Card */}
        <div className="card p-7 shadow-2xl border border-surface-700/60 relative overflow-hidden">
          {/* Top accent bar */}
          <div className={`absolute top-0 left-0 w-full h-1 bg-gradient-to-r transition-all duration-500 ${
            isSuper ? 'from-purple-500 via-indigo-500 to-purple-600' : 'from-brand-500 to-brand-700'
          }`} />

          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              {isSuper ? (
                <ShieldCheck className="w-5 h-5 text-purple-400" />
              ) : (
                <Building2 className="w-5 h-5 text-brand-400" />
              )}
              <h2 className="text-xl font-bold text-slate-100">
                {isSuper ? 'Super Admin Sign In' : 'Agency Admin Sign In'}
              </h2>
            </div>
            <span className={`text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
              isSuper
                ? 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                : 'bg-brand-500/10 text-brand-300 border-brand-500/30'
            }`}>
              {isSuper ? 'Master Portal' : 'Agency Portal'}
            </span>
          </div>

          <p className="text-slate-400 text-xs mb-6">
            {isSuper
              ? 'Master administrative access across all security agencies & settings.'
              : 'Sign in to manage your agency’s watchmen, societies & attendance.'}
          </p>

          {error && (
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-danger-500/10 border border-danger-500/20 mb-5 animate-fade-in">
              <AlertCircle className="w-5 h-5 text-danger-400 shrink-0" />
              <p className="text-sm text-danger-300">{error}</p>
            </div>
          )}

          {forgotMode ? (
            <div className="space-y-4 animate-fade-in">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={exitForgotPassword}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                </button>
                <span className="text-[11px] font-bold text-slate-400">
                  Step {forgotStep === 'email' ? '1' : forgotStep === 'otp' ? '2' : '3'} of 3
                </span>
              </div>

              {forgotStep === 'email' && (
                <form onSubmit={handleRequestOtp} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-surface-800/70 border border-surface-700/70">
                    <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-brand-400" /> Reset Admin Password
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Enter your registered Agency Admin or Super Admin email. We will send a 6-digit OTP to verify your identity.
                    </p>
                  </div>

                  <div className="form-group">
                    <label htmlFor="reset-email" className="label text-xs font-semibold text-slate-300">
                      Registered Admin Email
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" style={{width:'18px',height:'18px'}} />
                      <input
                        id="reset-email"
                        type="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="admin@agency.com"
                        className="input pl-11 h-12 text-sm"
                        required
                        autoFocus
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className={`w-full py-3.5 text-sm font-bold rounded-xl text-white shadow-lg transition-all flex items-center justify-center gap-2 ${
                      isSuper
                        ? 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500'
                        : 'bg-gradient-to-r from-brand-600 to-brand-700 hover:from-brand-500 hover:to-brand-600'
                    }`}
                  >
                    {loading ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                  </button>
                </form>
              )}

              {forgotStep === 'otp' && (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-surface-800/70 border border-surface-700/70">
                    <p className="text-xs font-semibold text-slate-200">
                      Enter 6-Digit OTP
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Sent to <span className="text-slate-200 font-semibold">{resetEmail}</span> (valid for 10 minutes).
                    </p>
                  </div>

                  {previewOtp && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                      <span className="font-bold">SMTP Preview OTP:</span>{' '}
                      <span className="font-mono font-black tracking-widest text-sm text-amber-300">{previewOtp}</span>
                    </div>
                  )}

                  <div className="form-group">
                    <label htmlFor="otp-input" className="label text-xs font-semibold text-slate-300">
                      6-Digit Verification Code
                    </label>
                    <input
                      id="otp-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="input h-12 text-center text-xl font-mono font-black tracking-[0.4em]"
                      required
                      autoFocus
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otp.length !== 6}
                    className={`w-full py-3.5 text-sm font-bold rounded-xl text-white shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 ${
                      isSuper
                        ? 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500'
                        : 'bg-gradient-to-r from-brand-600 to-brand-700 hover:from-brand-500 hover:to-brand-600'
                    }`}
                  >
                    {loading ? 'Verifying...' : 'Verify OTP'}
                  </button>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => { setForgotStep('email'); setError(''); }}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      Change Email
                    </button>
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || loading}
                      onClick={() => handleRequestOtp()}
                      className="font-semibold text-brand-400 hover:text-brand-300 disabled:text-slate-500"
                    >
                      {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                    </button>
                  </div>
                </form>
              )}

              {forgotStep === 'new_password' && (
                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2 text-xs text-emerald-300 font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    OTP Verified! Create your new password below.
                  </div>

                  <div className="form-group">
                    <label htmlFor="new-password" className="label text-xs font-semibold text-slate-300">
                      New Password (min 6 characters)
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" style={{width:'18px',height:'18px'}} />
                      <input
                        id="new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Enter new password"
                        className="input pl-11 pr-11 h-12 text-sm"
                        minLength={6}
                        required
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-1"
                        tabIndex={-1}
                      >
                        {showNewPassword ? <EyeOff style={{width:'18px',height:'18px'}} /> : <Eye style={{width:'18px',height:'18px'}} />}
                      </button>
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="confirm-password" className="label text-xs font-semibold text-slate-300">
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" style={{width:'18px',height:'18px'}} />
                      <input
                        id="confirm-password"
                        type={showNewPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="input pl-11 h-12 text-sm"
                        minLength={6}
                        required
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 text-sm font-bold rounded-xl text-white bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 shadow-lg transition-all"
                  >
                    {loading ? 'Updating Password...' : 'Reset Password'}
                  </button>
                </form>
              )}
            </div>
          ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            {/* Email */}
            <div className="form-group">
              <label htmlFor="email" className="label text-xs font-semibold text-slate-300">
                {isSuper ? 'Super Admin Email' : 'Agency Admin Email'}
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" style={{width:'18px',height:'18px'}} />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={isSuper ? 'superadmin@watchtrack.com' : 'admin@punesecure.com'}
                  className="input pl-11 h-12 text-sm"
                  required
                  autoComplete="email"
                  autoFocus
                />
              </div>
            </div>

            {/* Password */}
            <div className="form-group">
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="password" className="label text-xs font-semibold text-slate-300 mb-0">Password</label>
                <button
                  type="button"
                  onClick={openForgotPassword}
                  className={`text-xs font-semibold transition-colors ${
                    isSuper ? 'text-purple-400 hover:text-purple-300' : 'text-brand-400 hover:text-brand-300'
                  }`}
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" style={{width:'18px',height:'18px'}} />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="input pl-11 pr-11 h-12 text-sm"
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors p-1"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff style={{width:'18px',height:'18px'}} /> : <Eye style={{width:'18px',height:'18px'}} />}
                </button>
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className={`w-full py-3.5 text-sm font-bold mt-2 rounded-xl text-white shadow-lg transition-all flex items-center justify-center gap-2 ${
                isSuper
                  ? 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 shadow-purple-900/30'
                  : 'bg-gradient-to-r from-brand-600 to-brand-700 hover:from-brand-500 hover:to-brand-600 shadow-brand-900/30'
              }`}
            >
              {loading ? (
                <>
                  <div className="spinner w-4 h-4 border-2" />
                  <span>Signing in...</span>
                </>
              ) : (
                isSuper ? 'Sign In to Super Admin' : 'Sign In to Agency Portal'
              )}
            </button>
          </form>
          )}

          {/* Quick Switch helper */}
          <div className="mt-5 pt-4 border-t border-surface-700/60 text-center">
            <button
              type="button"
              onClick={() => {
                setActivePortal(isSuper ? 'admin' : 'super_admin');
                setError('');
              }}
              className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
            >
              {isSuper ? (
                <>Managing a security agency? <span className="text-brand-400 font-semibold underline underline-offset-2">Switch to Agency Admin</span></>
              ) : (
                <>Platform owner? <span className="text-purple-400 font-semibold underline underline-offset-2">Switch to Super Admin</span></>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
