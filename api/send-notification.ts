type TargetType = 'all' | 'customers' | 'vendors' | 'admins' | 'specific_user';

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
  'vendors',
  'admins',
  'specific_user',
]);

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
      payload.included_segments = ['Total Subscriptions'];
    } else if (targetType === 'customers') {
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

    const response = await fetch('https://api.onesignal.com/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Key ${restApiKey}`,
      },
      body: JSON.stringify(payload),
    });

    const result = (await response.json().catch(() => ({}))) as {
      id?: string;
      recipients?: number;
      errors?: unknown;
    };

    if (!response.ok) {
      return res.status(response.status >= 400 && response.status < 500 ? 400 : 502).json({
        success: false,
        error:
          'Notification could not be delivered right now. Ensure recipients have enabled order alerts.',
      });
    }

    return res.status(200).json({
      success: true,
      id: result.id || '',
      recipients: typeof result.recipients === 'number' ? result.recipients : 0,
    });
  } catch {
    return res.status(500).json({
      success: false,
      error: 'Unable to send notification right now. Please try again.',
    });
  }
}
