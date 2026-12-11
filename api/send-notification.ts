type TargetType =
  | 'all'
  | 'customers'
  | 'buyers'
  | 'vendors'
  | 'admins'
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
  title?: string;
  message?: string;
  url?: string;
}

const DEFAULT_APP_URL = 'https://hardware-house-delta.vercel.app';
const DEFAULT_ONESIGNAL_APP_ID = 'e7e6eaf6-8e3c-40f6-b8e9-596d957bc82c';

const VALID_TARGET_TYPES = new Set<TargetType>([
  'all',
  'customers',
  'buyers',
  'vendors',
  'admins',
  'specific_user',
]);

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
    const rawExternalUserId = String(parsed.externalUserId || '')
      .trim()
      .slice(0, 64);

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

    if (targetType === 'specific_user' && !rawExternalUserId) {
      return res.status(400).json({
        success: false,
        error: 'Please select a specific vendor or enter a customer phone number.',
      });
    }

    const appId =
      process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID ||
      process.env.VITE_ONESIGNAL_APP_ID ||
      DEFAULT_ONESIGNAL_APP_ID;

    const safeUrl = sanitizeNotificationUrl(parsed.url);

    const payload: Record<string, unknown> = {
      app_id: appId,
      headings: { en: title },
      contents: { en: message },
      url: safeUrl,
      target_channel: 'push',
    };

    if (targetType === 'all') {
      // Strictly omit include_aliases, include_external_user_ids, include_player_ids,
      // include_subscription_ids, and filters when broadcasting to all users.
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
    } else if (targetType === 'specific_user') {
      payload.include_aliases = {
        external_id: [rawExternalUserId],
      };
    }

    console.log(
      '[send-notification] OneSignal request payload:',
      JSON.stringify(payload)
    );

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

    console.log(
      '[send-notification] OneSignal response:',
      response.status,
      JSON.stringify(data)
    );

    const notificationId = typeof data.id === 'string' ? data.id.trim() : '';
    const hasErrors = hasOneSignalErrors(data.errors);

    if (!response.ok || !notificationId || hasErrors) {
      const errorsValue = hasErrors
        ? data.errors
        : 'No recipients matched in OneSignal';
      const errorMessage = formatOneSignalErrors(errorsValue);

      return res.status(400).json({
        success: false,
        id: '',
        recipients: 0,
        error: errorMessage,
        errors: errorsValue,
        raw: data,
      });
    }

    return res.status(200).json({
      success: true,
      id: notificationId,
      recipients: typeof data.recipients === 'number' ? data.recipients : 0,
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
