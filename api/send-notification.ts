type TargetType =
  | 'all'
  | 'customers'
  | 'buyers'
  | 'vendors'
  | 'admins'
  | 'specific_vendor'
  | 'specific_customer'
  | 'specific_user';

interface ServerlessRequest {
  method?: string;
  body?: unknown;
}

interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  json: (body: unknown) => void;
}

interface NotificationRequestBody {
  targetType?: string;
  externalUserId?: string;
  phone?: string;
  vendorId?: string;
  vendorCode?: string;
  vendorPhone?: string;
  title?: string;
  message?: string;
  url?: string;
  data?: Record<string, unknown>;
}

type OneSignalFilter =
  | { field: 'tag'; key: string; relation: '='; value: string }
  | { operator: 'OR' };

const DEFAULT_APP_URL = 'https://hardware-house-delta.vercel.app';
const DEFAULT_ONESIGNAL_APP_ID = 'e7e6eaf6-8e3c-40f6-b8e9-596d957bc82c';

const NO_SUBSCRIBED_WARNING =
  'No active push-subscribed device matched this target yet. Ask the customer/vendor to open the app once and allow notifications.';

const VALID_TARGET_TYPES = new Set<TargetType>([
  'all',
  'customers',
  'buyers',
  'vendors',
  'admins',
  'specific_vendor',
  'specific_customer',
  'specific_user',
]);

function normalizePhone10(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

function sanitizeTagValue(raw: unknown, maxLen = 64): string {
  return String(raw || '')
    .trim()
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, maxLen);
}

function hasOneSignalErrors(errors: unknown): boolean {
  if (errors === undefined || errors === null || errors === '') return false;
  if (Array.isArray(errors)) return errors.length > 0;
  if (typeof errors === 'object') {
    return Object.keys(errors as Record<string, unknown>).length > 0;
  }
  return Boolean(errors);
}

function formatOneSignalErrors(errors: unknown): string {
  if (typeof errors === 'string' && errors.trim()) return errors.trim();
  if (Array.isArray(errors)) {
    const parts = errors
      .map((item) =>
        typeof item === 'string' ? item.trim() : JSON.stringify(item)
      )
      .filter(Boolean);
    if (parts.length > 0) return parts.join('; ');
  }
  if (errors && typeof errors === 'object') {
    try {
      return JSON.stringify(errors);
    } catch {
      return 'OneSignal rejected the notification payload.';
    }
  }
  return 'No recipients matched in OneSignal';
}

function isNoSubscribedPlayersError(errors: unknown): boolean {
  const formatted = formatOneSignalErrors(errors).toLowerCase();
  return (
    formatted.includes('all included players are not subscribed') ||
    formatted.includes('no subscribed players') ||
    formatted.includes('invalid_aliases') ||
    formatted.includes('no recipients')
  );
}

function buildOrTagFilters(
  clauses: Array<{ key: string; value: string }>
): OneSignalFilter[] {
  const uniqueClauses: Array<{ key: string; value: string }> = [];
  const seen = new Set<string>();
  for (const clause of clauses) {
    const k = clause.key.trim();
    const v = clause.value.trim();
    if (!k || !v) continue;
    const sig = `${k}::${v}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    uniqueClauses.push({ key: k, value: v });
  }

  const filters: OneSignalFilter[] = [];
  uniqueClauses.forEach((clause, idx) => {
    if (idx > 0) {
      filters.push({ operator: 'OR' });
    }
    filters.push({
      field: 'tag',
      key: clause.key,
      relation: '=',
      value: clause.value,
    });
  });
  return filters;
}

function sanitizeNotificationUrl(rawUrl?: string): string {
  const baseOrigin = (process.env.APP_URL || DEFAULT_APP_URL).replace(/\/+$/, '');
  if (!rawUrl || typeof rawUrl !== 'string') {
    return DEFAULT_APP_URL;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) return DEFAULT_APP_URL;

  // Allow safe internal relative paths like "/", "/vendor", "/admin"
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${DEFAULT_APP_URL}${trimmed}`;
  }

  // Only allow https URLs matching our deployment origin
  try {
    const parsed = new URL(trimmed);
    const allowedOrigins = new Set<string>([
      new URL(DEFAULT_APP_URL).origin,
    ]);
    try {
      allowedOrigins.add(new URL(baseOrigin).origin);
    } catch {
      // ignore invalid APP_URL
    }
    if (parsed.protocol === 'https:' && allowedOrigins.has(parsed.origin)) {
      return parsed.toString();
    }
  } catch {
    // fallback below
  }

  return DEFAULT_APP_URL;
}

function sanitizeNotificationData(
  rawData: unknown,
  safeUrl: string
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {
    url: safeUrl,
  };
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return result;
  }

  const entries = Object.entries(rawData as Record<string, unknown>).slice(0, 10);
  for (const [key, value] of entries) {
    const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    if (!safeKey || safeKey === 'url') continue;
    if (typeof value === 'string') {
      result[safeKey] = value.trim().slice(0, 120);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      result[safeKey] = value;
    } else if (typeof value === 'boolean') {
      result[safeKey] = value;
    }
  }
  return result;
}

function parseBody(body: unknown): NotificationRequestBody {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as NotificationRequestBody;
    } catch {
      return {};
    }
  }
  if (typeof body === 'object') {
    return body as NotificationRequestBody;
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
      .json({ success: false, error: 'Method Not Allowed' });
  }

  const restApiKey = process.env.ONESIGNAL_REST_API_KEY?.trim();
  if (!restApiKey) {
    return res.status(503).json({
      success: false,
      error:
        'Push notification delivery is not configured on the server yet. Please add the server notification key in deployment settings.',
    });
  }

  try {
    const parsed = parseBody(req.body);
    const targetType = String(parsed.targetType || '').trim() as TargetType;
    const title = String(parsed.title || '').trim().slice(0, 120);
    const message = String(parsed.message || '').trim().slice(0, 500);
    const rawExternalUserId = sanitizeTagValue(parsed.externalUserId, 64);
    const cleanPhone = normalizePhone10(parsed.phone || parsed.externalUserId);
    const cleanVendorId = sanitizeTagValue(parsed.vendorId, 64);
    const cleanVendorCode = sanitizeTagValue(parsed.vendorCode, 32).toUpperCase();
    const cleanVendorPhone = normalizePhone10(parsed.vendorPhone);

    if (!VALID_TARGET_TYPES.has(targetType)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid notification audience selected.',
      });
    }

    if (!title || !message) {
      return res.status(400).json({
        success: false,
        error: 'Notification title and message are required.',
      });
    }

    const appId =
      process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID ||
      process.env.VITE_ONESIGNAL_APP_ID ||
      DEFAULT_ONESIGNAL_APP_ID;

    const safeUrl = sanitizeNotificationUrl(parsed.url);
    const safeData = sanitizeNotificationData(parsed.data, safeUrl);

    // Base payload — strictly add ONLY ONE targeting mechanism below
    // (never mix included_segments with filters or include_aliases).
    const payload: Record<string, unknown> = {
      app_id: appId,
      headings: { en: title },
      contents: { en: message },
      url: safeUrl,
      data: safeData,
      target_channel: 'push',
    };

    if (targetType === 'all') {
      // Keep All Users working 100% as-is (strictly no filters or aliases).
      payload.included_segments = ['Total Users'];
    } else if (targetType === 'customers' || targetType === 'buyers') {
      payload.filters = [
        { field: 'tag', key: 'role', relation: '=', value: 'customer' },
      ];
    } else if (targetType === 'vendors') {
      payload.filters = [
        { field: 'tag', key: 'role', relation: '=', value: 'vendor' },
      ];
    } else if (targetType === 'admins') {
      payload.filters = [
        { field: 'tag', key: 'role', relation: '=', value: 'admin' },
      ];
    } else if (targetType === 'specific_customer') {
      if (cleanPhone.length !== 10) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid 10-digit customer mobile number.',
        });
      }
      payload.filters = [
        { field: 'tag', key: 'phone', relation: '=', value: cleanPhone },
      ];
    } else if (targetType === 'specific_vendor') {
      const fallbackCode =
        !cleanVendorCode && !cleanVendorId && rawExternalUserId
          ? rawExternalUserId.toUpperCase()
          : '';
      const vendorClauses: Array<{ key: string; value: string }> = [];
      if (cleanVendorId) {
        vendorClauses.push({ key: 'vendor_id', value: cleanVendorId });
      }
      if (cleanVendorCode || fallbackCode) {
        vendorClauses.push({
          key: 'vendor_code',
          value: cleanVendorCode || fallbackCode,
        });
      }
      if (cleanVendorPhone.length === 10) {
        vendorClauses.push({ key: 'phone', value: cleanVendorPhone });
      }

      const vendorFilters = buildOrTagFilters(vendorClauses);
      if (vendorFilters.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Please select a vendor to notify.',
        });
      }
      payload.filters = vendorFilters;
    } else if (targetType === 'specific_user') {
      // Backward-compatible tag-filter routing for specific_user callers
      const clauses: Array<{ key: string; value: string }> = [];
      if (cleanVendorId) {
        clauses.push({ key: 'vendor_id', value: cleanVendorId });
      }
      if (cleanVendorCode) {
        clauses.push({ key: 'vendor_code', value: cleanVendorCode });
      }
      if (cleanVendorPhone.length === 10) {
        clauses.push({ key: 'phone', value: cleanVendorPhone });
      }

      if (clauses.length === 0 && rawExternalUserId) {
        const rawDigits = rawExternalUserId.replace(/\D/g, '');
        if (rawDigits.length >= 10 && /^[+\d\s()-]+$/.test(rawExternalUserId)) {
          clauses.push({ key: 'phone', value: rawDigits.slice(-10) });
        } else {
          clauses.push({
            key: 'vendor_code',
            value: rawExternalUserId.toUpperCase(),
          });
          clauses.push({ key: 'vendor_id', value: rawExternalUserId });
        }
      }

      const userFilters = buildOrTagFilters(clauses);
      if (userFilters.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Please select a specific vendor or enter a customer phone number.',
        });
      }
      payload.filters = userFilters;
    }

    const response = await fetch('https://api.onesignal.com/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Key ${restApiKey}`,
      },
      body: JSON.stringify(payload),
    });

    const rawText = await response.text().catch(() => '');
    let data: {
      id?: string;
      recipients?: number;
      errors?: unknown;
      [key: string]: unknown;
    } = {};
    if (rawText) {
      try {
        data = JSON.parse(rawText) as typeof data;
      } catch {
        data = { rawText };
      }
    }

    const notificationId = typeof data.id === 'string' ? data.id.trim() : '';
    const hasErrors = hasOneSignalErrors(data.errors);
    const hasNumericRecipients = typeof data.recipients === 'number';
    const recipientsCount = hasNumericRecipients ? Number(data.recipients) : 0;

    // Clear, helpful warning when OneSignal confirms 0 subscribed recipients matched
    const noSubscribedMatched =
      (hasErrors && isNoSubscribedPlayersError(data.errors)) ||
      (response.ok && !hasErrors && !notificationId) ||
      (response.ok && !hasErrors && hasNumericRecipients && recipientsCount === 0);

    if (noSubscribedMatched) {
      return res.status(200).json({
        success: false,
        noSubscribedRecipients: true,
        id: notificationId,
        recipients: 0,
        warning: NO_SUBSCRIBED_WARNING,
        error: NO_SUBSCRIBED_WARNING,
        errors: hasErrors ? data.errors : undefined,
      });
    }

    if (!response.ok || !notificationId || hasErrors) {
      const errorsValue = hasErrors
        ? data.errors
        : 'Unable to deliver push notification via OneSignal.';
      const errorMessage = formatOneSignalErrors(errorsValue);

      return res.status(400).json({
        success: false,
        noSubscribedRecipients: false,
        id: '',
        recipients: 0,
        error: errorMessage,
        errors: errorsValue,
      });
    }

    return res.status(200).json({
      success: true,
      noSubscribedRecipients: false,
      id: notificationId,
      recipients: hasNumericRecipients ? recipientsCount : undefined,
    });
  } catch (err) {
    console.error('[send-notification] Unexpected error:', err);
    return res.status(500).json({
      success: false,
      id: '',
      recipients: 0,
      error: 'Unable to send notification right now. Please try again.',
    });
  }
}
