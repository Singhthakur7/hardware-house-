import { SESSION_KEYS } from '../config';
import { CustomerAuthSession } from '../types/store';
import { marketplaceService } from '../services/marketplaceService';

export interface VerifiedCustomerRecord {
  id?: string;
  phone: string;
  name?: string | null;
  email?: string | null;
  shop_name?: string | null;
  buyer_gstin?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
}

export interface SendOtpResult {
  success: boolean;
  verificationId?: string;
  timeout?: number;
  message?: string;
}

export interface VerifyOtpResult {
  success: boolean;
  isNewUser?: boolean;
  phone?: string;
  customer?: VerifiedCustomerRecord | null;
  message?: string;
}

export function normalizeIndianPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function isValidIndianPhone(raw: string): boolean {
  const clean = normalizeIndianPhone(raw);
  return /^[6-9]\d{9}$/.test(clean);
}

export function formatIndianPhoneDisplay(raw: string): string {
  const clean = normalizeIndianPhone(raw);
  if (clean.length === 10) {
    return `+91 ${clean.slice(0, 5)} ${clean.slice(5)}`;
  }
  return clean ? `+91 ${clean}` : '';
}

export function isValidEmailAddress(email: string): boolean {
  const trimmed = String(email || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export const INDIAN_GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function normalizeIndianGstin(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, 15);
}

export function isValidIndianGstin(raw: string): boolean {
  const clean = normalizeIndianGstin(raw);
  return INDIAN_GSTIN_REGEX.test(clean);
}

export function isCustomerSessionComplete(
  session: Partial<CustomerAuthSession> | null | undefined
): boolean {
  if (!session) return false;
  const cleanPhone = normalizeIndianPhone(session.phone || '');
  const cleanName = String(session.name || '').trim();
  const cleanEmail = String(session.email || '').trim();
  return (
    isValidIndianPhone(cleanPhone) &&
    cleanName.length >= 2 &&
    isValidEmailAddress(cleanEmail)
  );
}

export function loadCustomerSession(): CustomerAuthSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEYS.customerAuth);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CustomerAuthSession>;
    if (!isCustomerSessionComplete(parsed)) return null;
    const cleanPhone = normalizeIndianPhone(parsed.phone || '');
    return {
      id: parsed.id,
      phone: cleanPhone,
      name: (parsed.name || '').trim(),
      email: (parsed.email || '').trim().toLowerCase(),
      shop_name: parsed.shop_name || '',
      buyer_gstin: parsed.buyer_gstin ? normalizeIndianGstin(parsed.buyer_gstin) : '',
      address: parsed.address || '',
      city: parsed.city || '',
      pincode: parsed.pincode || '',
      verifiedAt: parsed.verifiedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveCustomerSession(session: CustomerAuthSession): CustomerAuthSession {
  const normalized: CustomerAuthSession = {
    ...session,
    phone: normalizeIndianPhone(session.phone),
    name: session.name.trim(),
    email: (session.email || '').trim().toLowerCase(),
    buyer_gstin: session.buyer_gstin ? normalizeIndianGstin(session.buyer_gstin) : '',
    verifiedAt: session.verifiedAt || new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(
      SESSION_KEYS.customerAuth,
      JSON.stringify(normalized)
    );
  } catch {
    // ignore storage quota / private mode
  }
  return normalized;
}

export function updateCustomerSessionFields(
  patch: Partial<CustomerAuthSession>
): CustomerAuthSession | null {
  const current = loadCustomerSession();
  if (!current) return null;
  return saveCustomerSession({
    ...current,
    ...patch,
    phone: patch.phone ? normalizeIndianPhone(patch.phone) : current.phone,
  });
}

export function clearCustomerSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEYS.customerAuth);
  } catch {
    // ignore
  }
}

export async function requestSmsOtp(phone: string): Promise<SendOtpResult> {
  const cleanPhone = normalizeIndianPhone(phone);
  if (!isValidIndianPhone(cleanPhone)) {
    return {
      success: false,
      message: 'Please enter a valid 10-digit Indian mobile number.',
    };
  }

  try {
    const response = await fetch('/api/send-otp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ phone: cleanPhone }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        success: false,
        message: 'OTP login is available on your live deployed site.',
      };
    }

    const data = (await response.json()) as SendOtpResult;
    if (!response.ok || !data.success) {
      return {
        success: false,
        message:
          data.message || 'Could not send OTP right now. Please try again.',
      };
    }

    return {
      success: true,
      verificationId: data.verificationId,
      timeout: data.timeout || 60,
    };
  } catch {
    return {
      success: false,
      message: 'Could not send OTP right now. Please check your connection.',
    };
  }
}

export async function verifySmsOtp(params: {
  phone: string;
  otp: string;
  verificationId: string;
}): Promise<VerifyOtpResult> {
  const cleanPhone = normalizeIndianPhone(params.phone);
  const cleanOtp = String(params.otp || '').replace(/\D/g, '').trim();

  if (!isValidIndianPhone(cleanPhone)) {
    return {
      success: false,
      message: 'Please enter a valid 10-digit mobile number.',
    };
  }

  if (!/^\d{4,6}$/.test(cleanOtp)) {
    return {
      success: false,
      message: 'Please enter the OTP sent to your mobile number.',
    };
  }

  try {
    const response = await fetch('/api/verify-otp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        phone: cleanPhone,
        otp: cleanOtp,
        verificationId: params.verificationId,
      }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        success: false,
        message: 'OTP verification is available on your live deployed site.',
      };
    }

    const data = (await response.json()) as VerifyOtpResult;
    if (!response.ok || !data.success) {
      return {
        success: false,
        message: data.message || 'Invalid or expired OTP. Please try again.',
      };
    }

    return data;
  } catch {
    return {
      success: false,
      message: 'Unable to verify OTP right now. Please try again.',
    };
  }
}

export async function completeNewCustomerProfile(params: {
  phone: string;
  name: string;
  email: string;
  existingCustomer?: VerifiedCustomerRecord | null;
}): Promise<CustomerAuthSession> {
  const cleanPhone = normalizeIndianPhone(params.phone);
  const cleanName = params.name.trim();
  const cleanEmail = params.email.trim().toLowerCase();

  let customerId = params.existingCustomer?.id;
  try {
    const savedId = await marketplaceService.upsertCustomerProfile({
      phone: cleanPhone,
      name: cleanName,
      email: cleanEmail,
      shopName: params.existingCustomer?.shop_name || undefined,
      gstin: params.existingCustomer?.buyer_gstin || undefined,
      address: params.existingCustomer?.address || undefined,
      city: params.existingCustomer?.city || undefined,
      pincode: params.existingCustomer?.pincode || undefined,
    });
    if (savedId) {
      customerId = savedId;
    }
  } catch {
    // Keep verified session intact even if network hiccups during profile save
  }

  const session: CustomerAuthSession = {
    id: customerId,
    phone: cleanPhone,
    name: cleanName,
    email: cleanEmail,
    shop_name: params.existingCustomer?.shop_name || '',
    buyer_gstin: params.existingCustomer?.buyer_gstin
      ? normalizeIndianGstin(params.existingCustomer.buyer_gstin)
      : '',
    address: params.existingCustomer?.address || '',
    city: params.existingCustomer?.city || '',
    pincode: params.existingCustomer?.pincode || '',
    verifiedAt: new Date().toISOString(),
  };

  return saveCustomerSession(session);
}
