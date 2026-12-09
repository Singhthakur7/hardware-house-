import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { CustomerAuthSession, StoreSettings } from '../types/store';
import { BrandLogo } from '../components/HardwareArtwork';
import {
  completeNewCustomerProfile,
  formatIndianPhoneDisplay,
  isValidEmailAddress,
  isValidIndianPhone,
  normalizeIndianPhone,
  requestSmsOtp,
  saveCustomerSession,
  VerifiedCustomerRecord,
  verifySmsOtp,
} from '../lib/customerAuth';

type LoginStep = 'phone' | 'otp' | 'profile';

interface CustomerLoginScreenProps {
  settings: StoreSettings;
  reasonMessage?: string;
  strictGate?: boolean;
  onLoginSuccess: (session: CustomerAuthSession) => void;
  onBackToStore?: () => void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

export const CustomerLoginScreen: React.FC<CustomerLoginScreenProps> = ({
  settings,
  reasonMessage,
  strictGate = false,
  onLoginSuccess,
  onBackToStore,
  onShowToast,
}) => {
  const [step, setStep] = useState<LoginStep>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [verificationId, setVerificationId] = useState('');
  const [resendTimer, setResendTimer] = useState(0);

  // Step 3 — ONLY Full Name & Email ID (for new users after OTP verification)
  const [fullName, setFullName] = useState('');
  const [emailId, setEmailId] = useState('');
  const [verifiedCustomer, setVerifiedCustomer] =
    useState<VerifiedCustomerRecord | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [infoText, setInfoText] = useState('');

  // 60-second Resend OTP countdown timer
  useEffect(() => {
    if (resendTimer <= 0) return;
    const interval = window.setInterval(() => {
      setResendTimer((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [resendTimer]);

  const cleanPhone = normalizeIndianPhone(phoneInput);
  const formattedPhone = formatIndianPhoneDisplay(cleanPhone);

  // Step 1: Send OTP
  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorText('');
    setInfoText('');

    if (!isValidIndianPhone(cleanPhone)) {
      setErrorText('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    setIsLoading(true);
    try {
      const result = await requestSmsOtp(cleanPhone);
      if (!result.success) {
        setErrorText(
          result.message || 'Could not send OTP right now. Please try again.'
        );
        return;
      }

      setVerificationId(result.verificationId || '');
      setOtpInput('');
      setStep('otp');
      setResendTimer(result.timeout && result.timeout > 0 ? Math.min(result.timeout, 60) : 60);
      const sentMsg = `OTP sent to ${formatIndianPhoneDisplay(cleanPhone)}`;
      setInfoText(sentMsg);
      onShowToast(sentMsg, 'success');
    } finally {
      setIsLoading(false);
    }
  };

  // Step 2: Verify OTP
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');
    setInfoText('');

    const cleanOtp = otpInput.replace(/\D/g, '').trim();
    if (cleanOtp.length < 4 || cleanOtp.length > 6) {
      setErrorText('Please enter the 4-digit OTP sent to your mobile.');
      return;
    }

    setIsLoading(true);
    try {
      const result = await verifySmsOtp({
        phone: cleanPhone,
        otp: cleanOtp,
        verificationId,
      });

      if (!result.success) {
        setErrorText(
          result.message || 'Invalid or expired OTP. Please try again.'
        );
        return;
      }

      // Returning customer with complete Name & valid Email -> Instant Login!
      const custName = (result.customer?.name || '').trim();
      const custEmail = (result.customer?.email || '').trim().toLowerCase();
      if (
        !result.isNewUser &&
        result.customer &&
        custName.length >= 2 &&
        isValidEmailAddress(custEmail)
      ) {
        const cust = result.customer;
        const session = saveCustomerSession({
          id: cust.id,
          phone: cleanPhone,
          name: custName,
          email: custEmail,
          shop_name: cust.shop_name || '',
          address: cust.address || '',
          city: cust.city || '',
          pincode: cust.pincode || '',
          verifiedAt: new Date().toISOString(),
        });
        onShowToast('Login successful', 'success');
        onLoginSuccess(session);
        return;
      }

      // New user (or missing Name/Email) -> Step 3 (ONLY Full Name & Email ID)
      setVerifiedCustomer(result.customer || null);
      setFullName((result.customer?.name || '').trim());
      setEmailId((result.customer?.email || '').trim());
      setStep('profile');
      setInfoText('Mobile number verified! Enter your name and email to continue.');
    } finally {
      setIsLoading(false);
    }
  };

  // Step 3: Save Name & Email ID -> Complete Login
  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');

    const trimmedName = fullName.trim();
    const trimmedEmail = emailId.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setErrorText('Please enter your full name.');
      return;
    }

    if (!isValidEmailAddress(trimmedEmail)) {
      setErrorText('Please enter a valid email address.');
      return;
    }

    setIsLoading(true);
    try {
      const session = await completeNewCustomerProfile({
        phone: cleanPhone,
        name: trimmedName,
        email: trimmedEmail,
        existingCustomer: verifiedCustomer,
      });
      onShowToast('Login successful', 'success');
      onLoginSuccess(session);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-neutral-200/80 md:py-4 flex items-center justify-center">
      <div className="app-viewport relative w-full md:max-w-[430px] md:min-h-[min(780px,calc(100dvh-32px))] md:rounded-[30px] md:shadow-2xl md:border md:border-neutral-300/80 bg-[#FAFAFB] overflow-hidden flex flex-col">
        {/* Top Brand Gradient Header */}
        <header className="brand-gradient safe-top px-4 pt-3 pb-7 text-white rounded-b-[28px] shadow-sm">
          <div
            className={`flex items-center ${
              strictGate ? 'justify-center' : 'justify-between'
            }`}
          >
            {!strictGate && onBackToStore && (
              <button
                type="button"
                onClick={onBackToStore}
                className="h-9 px-3 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 transition"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Store</span>
              </button>
            )}
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-100">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Secure OTP Login</span>
            </span>
          </div>

          <div className="mt-5 flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-white p-1.5 shadow-md flex items-center justify-center">
              <BrandLogo className="w-full h-full" />
            </div>
            <h1 className="mt-3 text-[21px] font-extrabold tracking-tight text-white">
              {settings.storeName}
            </h1>
            <p className="mt-1 text-xs text-orange-100 max-w-[280px]">
              {step === 'phone'
                ? 'Sign in with your mobile number to place wholesale orders & track deliveries'
                : step === 'otp'
                ? `Enter the verification code sent to ${formattedPhone}`
                : 'Almost done! Add your name & email to finish setup'}
            </p>
          </div>
        </header>

        {/* Main Card Body */}
        <main className="flex-1 overflow-y-auto px-4 -mt-4 pb-8">
          <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-md p-5 space-y-4">
            {reasonMessage && step === 'phone' && (
              <div className="p-3 rounded-xl bg-orange-50 border border-orange-200/80 text-xs font-semibold text-[#C2410C]">
                {reasonMessage}
              </div>
            )}

            {/* Step Indicator */}
            <div className="flex items-center justify-center gap-2 pb-1">
              {(
                [
                  { id: 'phone', label: '1. Mobile' },
                  { id: 'otp', label: '2. Verify OTP' },
                  { id: 'profile', label: '3. Profile' },
                ] as const
              ).map((s) => {
                const isActive = step === s.id;
                const isDone =
                  (step === 'otp' && s.id === 'phone') ||
                  (step === 'profile' && (s.id === 'phone' || s.id === 'otp'));
                return (
                  <span
                    key={s.id}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                      isActive
                        ? 'bg-[#E85D1A] text-white'
                        : isDone
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-neutral-100 text-neutral-400'
                    }`}
                  >
                    {s.label}
                  </span>
                );
              })}
            </div>

            {/* ==================== STEP 1: ENTER MOBILE NUMBER ==================== */}
            {step === 'phone' && (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1.5">
                    Mobile Number
                  </label>
                  <div className="flex items-center h-12 rounded-xl border border-neutral-300 focus-within:border-[#E85D1A] focus-within:ring-2 focus-within:ring-orange-500/15 overflow-hidden bg-white transition">
                    <span className="h-full px-3.5 bg-neutral-50 border-r border-neutral-200 flex items-center gap-1.5 text-sm font-bold text-neutral-700 shrink-0">
                      <Phone className="w-3.5 h-3.5 text-[#E85D1A]" />
                      <span>+91</span>
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={10}
                      autoFocus
                      required
                      value={cleanPhone}
                      onChange={(e) => {
                        setPhoneInput(normalizeIndianPhone(e.target.value));
                        if (errorText) setErrorText('');
                      }}
                      placeholder="Enter 10-digit mobile number"
                      className="flex-1 h-full px-3.5 text-[15px] font-semibold tracking-wide text-neutral-950 placeholder:text-neutral-400 placeholder:font-normal focus:outline-none"
                    />
                  </div>
                </div>

                {errorText && (
                  <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
                    {errorText}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isLoading || cleanPhone.length < 10}
                  className="w-full h-12 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-55 text-white text-sm font-extrabold shadow-md shadow-orange-500/25 flex items-center justify-center gap-2 active:scale-[0.99] transition"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending OTP...</span>
                    </>
                  ) : (
                    <span>Send OTP</span>
                  )}
                </button>

                <p className="text-[11px] text-center text-neutral-400 leading-relaxed">
                  You will stay signed in on this device so you don&apos;t need
                  an OTP on every visit.
                </p>
              </form>
            )}

            {/* ==================== STEP 2: ENTER OTP ==================== */}
            {step === 'otp' && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                {infoText && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{infoText}</span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-neutral-800">
                      Enter SMS OTP
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('phone');
                        setOtpInput('');
                        setErrorText('');
                        setInfoText('');
                      }}
                      className="text-xs font-bold text-[#E85D1A] hover:underline"
                    >
                      Change Number
                    </button>
                  </div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    autoFocus
                    required
                    value={otpInput}
                    onChange={(e) => {
                      setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (errorText) setErrorText('');
                    }}
                    placeholder="••••"
                    className="w-full h-13 px-4 rounded-xl border border-neutral-300 text-center text-2xl font-extrabold tracking-[0.45em] text-neutral-950 focus:outline-none focus:border-[#E85D1A] focus:ring-2 focus:ring-orange-500/15"
                  />
                </div>

                {errorText && (
                  <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
                    {errorText}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isLoading || otpInput.length < 4}
                  className="w-full h-12 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-55 text-white text-sm font-extrabold shadow-md shadow-orange-500/25 flex items-center justify-center gap-2 active:scale-[0.99] transition"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying OTP...</span>
                    </>
                  ) : (
                    <span>Verify OTP</span>
                  )}
                </button>

                <div className="text-center pt-1">
                  {resendTimer > 0 ? (
                    <p className="text-xs text-neutral-500 font-medium tabular-nums">
                      Resend OTP in{' '}
                      <span className="font-bold text-neutral-800">
                        {resendTimer}s
                      </span>
                    </p>
                  ) : (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => void handleSendOtp()}
                      className="text-xs font-extrabold text-[#E85D1A] hover:underline disabled:opacity-50"
                    >
                      Resend OTP
                    </button>
                  )}
                </div>
              </form>
            )}

            {/* ==================== STEP 3: POST-OTP PROFILE (ONLY NAME & EMAIL) ==================== */}
            {step === 'profile' && (
              <form onSubmit={handleCompleteProfile} className="space-y-4">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {formattedPhone} verified! Complete your profile to
                    continue.
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1.5">
                    Full Name *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      autoFocus
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (errorText) setErrorText('');
                      }}
                      placeholder="Enter your full name"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-300 text-sm text-neutral-950 focus:outline-none focus:border-[#E85D1A] focus:ring-2 focus:ring-orange-500/15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-800 mb-1.5">
                    Email ID *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={emailId}
                      onChange={(e) => {
                        setEmailId(e.target.value);
                        if (errorText) setErrorText('');
                      }}
                      placeholder="e.g. yourname@gmail.com"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-neutral-300 text-sm text-neutral-950 focus:outline-none focus:border-[#E85D1A] focus:ring-2 focus:ring-orange-500/15"
                    />
                  </div>
                </div>

                {errorText && (
                  <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
                    {errorText}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-12 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-55 text-white text-sm font-extrabold shadow-md shadow-orange-500/25 flex items-center justify-center gap-2 active:scale-[0.99] transition"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Saving Profile...</span>
                    </>
                  ) : (
                    <span>Save &amp; Continue</span>
                  )}
                </button>
              </form>
            )}
          </div>

          {!strictGate && onBackToStore && (
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={onBackToStore}
                className="text-xs font-semibold text-neutral-500 hover:text-neutral-800 transition"
              >
                Continue browsing without logging in
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
