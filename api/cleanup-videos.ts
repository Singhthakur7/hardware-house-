import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  'https://nucorrahkowbyqkdedif.supabase.co';

const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_O-8tkcOW3oEqfDDNgoFI1g_SsYOOqLk';

const CLOUDINARY_CLOUD_NAME =
  process.env.CLOUDINARY_CLOUD_NAME || 'dibcnnwfe';

interface ServerlessRequest {
  method?: string;
}

interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  json: (body: unknown) => void;
}

async function destroyCloudinaryVideo(publicId: string): Promise<boolean> {
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!apiKey || !apiSecret || !publicId) {
    return false;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signaturePayload = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto
    .createHash('sha1')
    .update(signaturePayload)
    .digest('hex');

  const formBody = new URLSearchParams();
  formBody.append('public_id', publicId);
  formBody.append('timestamp', String(timestamp));
  formBody.append('api_key', apiKey);
  formBody.append('signature', signature);
  formBody.append('resource_type', 'video');

  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/video/destroy`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formBody.toString(),
  });

  return resp.ok;
}

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
) {
  if (req.method && req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: settingsRow } = await supabase
      .from('app_settings')
      .select('video_auto_delete_days')
      .eq('id', 1)
      .maybeSingle();

    const retentionDays = Number(
      (settingsRow as { video_auto_delete_days?: number } | null)
        ?.video_auto_delete_days ?? 15
    );
    const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

    const { data: candidates, error: fetchError } = await supabase
      .from('sub_orders')
      .select(
        'id, sub_order_id, delivered_at, packing_video_public_id, packing_video_url'
      )
      .eq('status', 'Delivered')
      .eq('hold_video_for_claim', false)
      .eq('video_auto_cleaned', false);

    if (fetchError) {
      return res
        .status(500)
        .json({ cleanedCount: 0, retentionDays, status: 'check_failed' });
    }

    const expiredRows: Array<{
      id: string;
      sub_order_id: string;
      packing_video_public_id?: string;
    }> = [];

    if (Array.isArray(candidates)) {
      candidates.forEach((row) => {
        const r = row as {
          id?: string;
          sub_order_id?: string;
          delivered_at?: string;
          packing_video_public_id?: string;
          packing_video_url?: string;
        };
        if (!r.id || (!r.packing_video_public_id && !r.packing_video_url)) {
          return;
        }
        if (!r.delivered_at) return;
        const deliveredTime = new Date(r.delivered_at).getTime();
        if (!Number.isNaN(deliveredTime) && deliveredTime <= cutoffMs) {
          expiredRows.push({
            id: r.id,
            sub_order_id: r.sub_order_id || '',
            packing_video_public_id: r.packing_video_public_id,
          });
        }
      });
    }

    let cleanedCount = 0;
    for (const item of expiredRows) {
      if (item.packing_video_public_id) {
        try {
          await destroyCloudinaryVideo(item.packing_video_public_id);
        } catch {
          // Continue clearing DB record even if remote asset was already deleted
        }
      }

      const { error: updateErr } = await supabase
        .from('sub_orders')
        .update({
          packing_video_url: '',
          packing_video_public_id: '',
          video_auto_cleaned: true,
        })
        .eq('id', item.id);

      if (!updateErr) {
        cleanedCount += 1;
      }
    }

    return res.status(200).json({
      cleanedCount,
      retentionDays,
      status: 'ok',
    });
  } catch {
    return res
      .status(500)
      .json({ cleanedCount: 0, retentionDays: 15, status: 'error' });
  }
}
