import { StoreSettings, Vendor, VendorDispatchMode } from '../types/store';

export interface DispatchModeMeta {
  value: VendorDispatchMode;
  shortLabel: string;
  fullLabel: string;
  description: string;
  slipTitle: string;
  badgeClass: string;
  lightBadgeClass: string;
}

export const DISPATCH_MODE_META: Record<VendorDispatchMode, DispatchModeMeta> = {
  hub_pickup: {
    value: 'hub_pickup',
    shortLabel: 'Mode 1: Hub Pickup',
    fullLabel: 'Mode 1: Admin / Hub Pickup (Strict Privacy)',
    description:
      'Hides all buyer info (name, phone, email, address). Vendor packs strictly for Hardware House Pickup Hub.',
    slipTitle: 'Hub Packing Slip',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    lightBadgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  courier_label: {
    value: 'courier_label',
    shortLabel: 'Mode 2: Courier Label',
    fullLabel: 'Mode 2: Courier Partner / Shipping Label Mode',
    description:
      'Hides buyer phone completely. Shows Buyer Name, City/State/Pincode, Courier/AWB & printable Shipping Label with masked phone.',
    slipTitle: 'Shipping Label Slip',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    lightBadgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  self_transport: {
    value: 'self_transport',
    shortLabel: 'Mode 3: Self-Transport',
    fullLabel: 'Mode 3: Vendor Self-Transport (Masked Phone Only)',
    description:
      'Shows Buyer Name & Full Delivery Address for transport/bilty booking. Replaces buyer phone with Platform Support Phone everywhere.',
    slipTitle: 'Transport Dispatch Slip',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    lightBadgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

export const DISPATCH_MODE_LIST: DispatchModeMeta[] = [
  DISPATCH_MODE_META.hub_pickup,
  DISPATCH_MODE_META.courier_label,
  DISPATCH_MODE_META.self_transport,
];

export function normalizeDispatchMode(
  raw?: string | null
): VendorDispatchMode | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().toLowerCase();
  if (
    cleaned === 'hub_pickup' ||
    cleaned === 'courier_label' ||
    cleaned === 'self_transport'
  ) {
    return cleaned;
  }
  return null;
}

/**
 * Resolves the effective dispatch & privacy mode for a vendor:
 * vendor.dispatchMode (if explicitly set) -> settings.defaultDispatchMode -> 'hub_pickup'
 */
export function resolveVendorDispatchMode(
  vendor?: Partial<Vendor> | null,
  settings?: Partial<StoreSettings> | null
): VendorDispatchMode {
  const vendorSpecific = normalizeDispatchMode(vendor?.dispatchMode);
  if (vendorSpecific) return vendorSpecific;
  const globalDefault = normalizeDispatchMode(settings?.defaultDispatchMode);
  return globalDefault || 'hub_pickup';
}

export function getPlatformSupportPhone(
  settings?: Partial<StoreSettings> | null
): string {
  const raw =
    settings?.platformSupportPhone ||
    settings?.supportPhone ||
    settings?.displayPhone ||
    settings?.themeSettings?.contactPhone ||
    '+91 7830831124';
  return raw.trim() || '+91 7830831124';
}

export function getPlatformAddress(
  settings?: Partial<StoreSettings> | null
): string {
  const raw =
    settings?.platformAddress ||
    settings?.address ||
    settings?.location ||
    'Railway Road, Dadri, Greater Noida, UP - 203207';
  return raw.trim() || 'Railway Road, Dadri, Greater Noida, UP - 203207';
}

export function getPlatformBrandName(
  settings?: Partial<StoreSettings> | null
): string {
  return (
    settings?.themeSettings?.brandName ||
    settings?.storeName ||
    'Hardware House'
  ).trim();
}

/**
 * Extracts City / State / Pincode summary for Mode 2 (Courier Label)
 * without exposing full street/shop address in vendor list cards.
 */
export function extractCityStatePincode(
  fullAddress?: string,
  explicitPincode?: string
): string {
  const raw = (fullAddress || '').trim();
  const pinMatch = raw.match(/\b(\d{6})\b/);
  const pin = (explicitPincode || pinMatch?.[1] || '').trim();

  if (!raw) {
    return pin ? `PIN: ${pin}` : 'Destination Verified by Hub';
  }

  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  // Take last 2 segments (usually City, State - Pincode)
  const tail =
    parts.length >= 2
      ? parts.slice(-2).join(', ')
      : parts[0] || raw;

  if (pin && !tail.includes(pin)) {
    return `${tail} - ${pin}`;
  }
  return tail;
}

export function getPlatformEmail(
  settings?: Partial<StoreSettings> | null
): string {
  const raw = (settings?.platformEmail || '').trim();
  return raw || 'support@hardwarehouse.in';
}

export function extractPincode(
  fullAddress?: string,
  explicitPincode?: string
): string {
  const cleanExplicit = String(explicitPincode || '').replace(/\D/g, '');
  if (cleanExplicit.length === 6) return cleanExplicit;
  const match = String(fullAddress || '').match(/\b(\d{6})\b/);
  return match ? match[1] : '';
}

/**
 * Masks a buyer mobile number as XXXXXX1234 (strictly showing only last 4 digits)
 * for Pickup Challan and masked buyer contact displays.
 */
export function maskBuyerPhoneLast4(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return 'XXXXXXXXXX';
  const last4 = digits.slice(-4);
  return `XXXXXX${last4}`;
}

export function formatMaskedBuyerPhone(
  settings?: Partial<StoreSettings> | null
): string {
  const supportPhone = getPlatformSupportPhone(settings);
  return `XXXXXX (Support: ${supportPhone})`;
}
