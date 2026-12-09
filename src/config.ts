export const SUPER_ADMIN_CONFIG = {
  email:
    (import.meta.env.VITE_SUPER_ADMIN_EMAIL as string | undefined) ||
    'superadmin@hardwarehouse.com',
  password:
    (import.meta.env.VITE_SUPER_ADMIN_PASSWORD as string | undefined) ||
    'SuperAdmin@2026',
};

export const IN_HOUSE_VENDOR_ID = 'hardware-house-inhouse';
export const IN_HOUSE_VENDOR_NAME = 'Hardware House';

export const SESSION_KEYS = {
  superAdmin: 'hh_super_admin_session_v1',
  vendorAdmin: 'hh_vendor_admin_session_v1',
  customerAuth: 'hh_customer_auth_session_v1',
};

export function sanitizeImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return undefined;
}

export function generateStrongPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%';
  const all = upper + lower + digits + symbols;
  const pick = (chars: string) =>
    chars[Math.floor(Math.random() * chars.length)];
  const base = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  for (let i = base.length; i < length; i++) {
    base.push(pick(all));
  }
  return base.sort(() => Math.random() - 0.5).join('');
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = String(value ?? '');
  // Neutralize spreadsheet formula injection characters
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
