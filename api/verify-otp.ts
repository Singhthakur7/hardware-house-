import { createClient } from '@supabase/supabase-js';

interface ServerlessRequest {
  method?: string;
  body?: unknown;
}

interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  json: (body: unknown) => void;
}

interface VerifyOtpBody {
  phone?: string;
  otp?: string;
  verificationId?: string;
}

interface MessageCentralValidateResponse {
  responseCode?: number;
  message?: string;
  data?: {
    verificationId?: number | string;
    mobileNumber?: string;
    verificationStatus?: string;
    responseCode?: string;
    errorMessage?: string | null;
  };
}

interface CustomerRow {
  id: string;
  phone: string;
  name?: string | null;
  email?: string | null;
  shop_name?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
}

const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  'https://nucorrahkowbyqkdedif.supabase.co';

const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_O-8tkcOW3oEqfDDNgoFI1g_SsYOOqLk';

function sanitizeIndianMobile(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

function parseBody(body: unknown): VerifyOtpBody {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as VerifyOtpBody;
    } catch {
      return {};
    }
  }
  if (typeof body === 'object') {
    return body as VerifyOtpBody;
  }
  return {};
}

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
) {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ success: false, message: 'Method Not Allowed' });
  }

  const customerId = (
    process.env.MESSAGECENTRAL_CUSTOMER_ID || 'C-B696175CCD3140D'
  ).trim();
  const authToken = process.env.MESSAGECENTRAL_AUTH_TOKEN?.trim();

  if (!authToken) {
    return res.status(500).json({
      success: false,
      message: 'OTP service is not configured on the server yet.',
    });
  }

  const parsed = parseBody(req.body);
  const cleanPhone = sanitizeIndianMobile(parsed.phone);
  const cleanOtp = String(parsed.otp || '').replace(/\D/g, '').trim();
  let verificationId = String(parsed.verificationId || '')
    .trim()
    .slice(0, 128);

  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    return res.status(400).json({
      success: false,
      message: 'Please enter a valid 10-digit Indian mobile number.',
    });
  }

  if (!/^\d{4,6}$/.test(cleanOtp)) {
    return res.status(400).json({
      success: false,
      message: 'Please enter a valid 4 to 6 digit OTP.',
    });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Fallback lookup if verificationId wasn't passed by the client
  if (!verificationId) {
    try {
      const { data: latestOtp } = await supabase
        .from('otp_verifications')
        .select('session_id')
        .eq('phone', cleanPhone)
        .eq('verified', false)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latestOtp && (latestOtp as { session_id?: string }).session_id) {
        verificationId = String(
          (latestOtp as { session_id: string }).session_id
        ).trim();
      }
    } catch (lookupErr) {
      console.error('[verify-otp] Session fallback lookup failed:', lookupErr);
    }
  }

  if (!verificationId) {
    return res.status(400).json({
      success: false,
      message: 'OTP session expired. Please request a new OTP.',
    });
  }

  try {
    const endpoint = `https://cpaas.messagecentral.com/verification/v3/validateOtp?countryCode=91&mobileNumber=${encodeURIComponent(
      cleanPhone
    )}&verificationId=${encodeURIComponent(
      verificationId
    )}&customerId=${encodeURIComponent(customerId)}&code=${encodeURIComponent(
      cleanOtp
    )}`;

    const upstream = await fetch(endpoint, {
      method: 'GET',
      headers: {
        authToken,
      },
    });

    const data = (await upstream
      .json()
      .catch(() => ({}))) as MessageCentralValidateResponse;

    const code = Number(data.responseCode || upstream.status);
    const status = String(data.data?.verificationStatus || '').toUpperCase();

    if (code !== 200 || status !== 'VERIFICATION_COMPLETED') {
      console.error('[verify-otp] OTP validation failed:', {
        status: upstream.status,
        responseCode: data.responseCode,
        verificationStatus: status,
        message: data.message,
      });
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired OTP. Please try again.',
      });
    }

    // Mark OTP record verified (non-blocking)
    try {
      await supabase
        .from('otp_verifications')
        .update({ verified: true })
        .eq('phone', cleanPhone)
        .eq('session_id', verificationId);
    } catch (dbErr) {
      console.error('[verify-otp] Could not mark OTP verified:', dbErr);
    }

    // Query Supabase `customers` table by phone
    let existingCustomer: CustomerRow | null = null;
    try {
      const { data: custRows } = await supabase
        .from('customers')
        .select('*')
        .in('phone', [cleanPhone, `+91${cleanPhone}`, `91${cleanPhone}`])
        .limit(1);

      if (Array.isArray(custRows) && custRows.length > 0) {
        existingCustomer = custRows[0] as CustomerRow;
      }
    } catch (custErr) {
      console.error('[verify-otp] Customer lookup failed:', custErr);
    }

    const hasName = Boolean(existingCustomer?.name?.trim());
    const hasEmail = Boolean(existingCustomer?.email?.trim());

    if (existingCustomer && hasName && hasEmail) {
      return res.status(200).json({
        success: true,
        isNewUser: false,
        phone: cleanPhone,
        customer: existingCustomer,
      });
    }

    return res.status(200).json({
      success: true,
      isNewUser: true,
      phone: cleanPhone,
      customer: existingCustomer || null,
    });
  } catch (err) {
    console.error('[verify-otp] Unexpected error:', err);
    return res.status(500).json({
      success: false,
      message: 'Could not verify OTP right now. Please try again.',
    });
  }
}
