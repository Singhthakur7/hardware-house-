import { StoreSettings, Vendor, VendorDispatchMode } from '../types/store';
import {
  detectIndianStateCode,
  INDIAN_GST_STATES,
} from '../utils/gstCalculator';

export const OFFICIAL_COMPANY_GST_DEFAULTS = {
  tradeName: 'M/S AGRAWAL INDUSTRIES',
  brandName: 'Hardware House',
  gstin: '09ACOPA6092Q1ZU',
  pan: 'ACOPA6092Q',
  address: 'Sabji Mandi, Jaiganj, Aligarh, Uttar Pradesh - 202001',
  stateName: 'Uttar Pradesh',
  stateCode: '09',
} as const;

const LEGACY_DEMO_GSTINS = new Set(['', '09AABCH2026H1Z5', '08AAOCP0727E1ZF']);
const LEGACY_DEMO_ADDRESSES = new Set([
  'railway road, dadri, greater noida, up - 203207',
  'main market, gt road, dadri, greater noida, up 203207',
  'dadri, greater noida',
  'dadri, greater noida, up',
  'dadri, greater noida, up - 203207',
]);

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
    // Backward-compatible legacy alias mapped to Courier Label Mode
    value: 'courier_label',
    shortLabel: 'Courier Label',
    fullLabel: 'Courier Partner / Shipping Label Mode',
    description:
      'Hides buyer phone completely. Shows Buyer Name, City/State/Pincode, Courier/AWB & printable Shipping Label with masked phone.',
    slipTitle: 'Shipping Label Slip',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    lightBadgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  courier_label: {
    value: 'courier_label',
    shortLabel: 'Courier Label',
    fullLabel: 'Courier Partner / Shipping Label Mode',
    description:
      'Hides buyer phone completely. Shows Buyer Name, City/State/Pincode, Courier/AWB & printable Shipping Label with masked phone.',
    slipTitle: 'Shipping Label Slip',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    lightBadgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  self_transport: {
    value: 'self_transport',
    shortLabel: 'Self-Transport',
    fullLabel: 'Vendor Self-Transport (Masked Phone Only)',
    description:
      'Shows Buyer Name & Full Delivery Address for transport/bilty booking. Replaces buyer phone with Platform Support Phone everywhere.',
    slipTitle: 'Transport Dispatch Slip',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    lightBadgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

export const DISPATCH_MODE_LIST: DispatchModeMeta[] = [
  DISPATCH_MODE_META.courier_label,
  DISPATCH_MODE_META.self_transport,
];

export function normalizeDispatchMode(
  raw?: string | null
): VendorDispatchMode | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().toLowerCase();
  if (cleaned === 'self_transport' || cleaned === 'transport') {
    return 'self_transport';
  }
  if (
    cleaned === 'courier_label' ||
    cleaned === 'courier' ||
    cleaned === 'hub_pickup' ||
    cleaned === 'hub'
  ) {
    // Graceful backward compatibility: legacy 'hub' / 'hub_pickup' resolves safely to 'courier_label'
    return 'courier_label';
  }
  return null;
}

/**
 * Resolves the effective dispatch & privacy mode for a vendor:
 * vendor.dispatchMode (if explicitly set) -> settings.defaultDispatchMode -> 'courier_label'
 */
export function resolveVendorDispatchMode(
  vendor?: Partial<Vendor> | null,
  settings?: Partial<StoreSettings> | null
): VendorDispatchMode {
  const vendorSpecific = normalizeDispatchMode(vendor?.dispatchMode);
  if (vendorSpecific) return vendorSpecific;
  const globalDefault = normalizeDispatchMode(settings?.defaultDispatchMode);
  return globalDefault || 'courier_label';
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
  const candidates = [
    settings?.platformAddress,
    settings?.address,
    settings?.location,
  ];
  for (const candidate of candidates) {
    const trimmed = String(candidate || '').trim();
    if (trimmed && !LEGACY_DEMO_ADDRESSES.has(trimmed.toLowerCase())) {
      return trimmed;
    }
  }
  return OFFICIAL_COMPANY_GST_DEFAULTS.address;
}

export function getPlatformBrandName(
  settings?: Partial<StoreSettings> | null
): string {
  return (
    settings?.themeSettings?.brandName ||
    settings?.storeName ||
    OFFICIAL_COMPANY_GST_DEFAULTS.brandName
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

export function getPlatformLegalName(
  settings?: Partial<StoreSettings> | null
): string {
  const raw = (settings?.legalName || '').trim();
  const brand = getPlatformBrandName(settings).toLowerCase();
  if (!raw || raw.toLowerCase() === brand) {
    return OFFICIAL_COMPANY_GST_DEFAULTS.tradeName;
  }
  return raw;
}

export function getPlatformGstin(
  settings?: Partial<StoreSettings> | null,
  explicitGstin?: string | null
): string {
  const candidates = [explicitGstin, settings?.gstSettings?.gstinNumber];
  for (const candidate of candidates) {
    const cleaned = String(candidate || '')
      .trim()
      .toUpperCase();
    if (cleaned && !LEGACY_DEMO_GSTINS.has(cleaned)) {
      return cleaned;
    }
  }
  return OFFICIAL_COMPANY_GST_DEFAULTS.gstin;
}

export function getPlatformPan(
  settings?: Partial<StoreSettings> | null,
  explicitGstin?: string | null
): string {
  const gstin = getPlatformGstin(settings, explicitGstin);
  if (/^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    return gstin.slice(2, 12);
  }
  return OFFICIAL_COMPANY_GST_DEFAULTS.pan;
}

export function getPlatformCin(
  settings?: Partial<StoreSettings> | null
): string {
  return (settings?.companyCin || '').trim();
}

export function getPlatformStateInfo(
  settings?: Partial<StoreSettings> | null
): { stateName: string; stateCode: string } {
  const rawDigits = String(settings?.companyStateCode || '').replace(/\D/g, '');
  const explicitCode = rawDigits ? rawDigits.padStart(2, '0').slice(-2) : '';
  const explicitName = (settings?.companyStateName || '').trim();

  if (explicitCode.length === 2) {
    const matchedState = INDIAN_GST_STATES.find((s) => s.code === explicitCode);
    if (matchedState) {
      return {
        stateCode: matchedState.code,
        stateName: explicitName || matchedState.name,
      };
    }
  }

  const detected = detectIndianStateCode({
    gstin: getPlatformGstin(settings),
    stateName: explicitName,
    address: getPlatformAddress(settings),
  });

  return {
    stateCode: detected?.code || OFFICIAL_COMPANY_GST_DEFAULTS.stateCode,
    stateName:
      explicitName || detected?.name || OFFICIAL_COMPANY_GST_DEFAULTS.stateName,
  };
}

/**
 * Masks a buyer mobile number as XXXXXX1234 (showing only last 4 digits)
 */
export function maskBuyerPhoneLast4(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return 'XXXXXXXXXX';
  const last4 = digits.slice(-4);
  return `XXXXXX${last4}`;
}

/**
 * Masks a 10-digit buyer mobile number matching reference `invoice to buyer.pdf`:
 * e.g. `7012345873` -> `70xxxxx873` (first 2 + xxxxx + last 3)
 */
export function maskBuyerPhoneInvoice(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  if (ten.length < 5) return 'xxxxxxxxxx';
  return `${ten.slice(0, 2)}xxxxx${ten.slice(-3)}`;
}

/**
 * Masks a 10-digit buyer mobile number matching reference `picup challan.pdf`:
 * e.g. `7012345873` -> `70xxxxxx73` (first 2 + xxxxxx + last 2)
 */
export function maskBuyerPhonePickup(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  if (ten.length < 4) return 'xxxxxxxxxx';
  return `${ten.slice(0, 2)}xxxxxx${ten.slice(-2)}`;
}

export function formatMaskedBuyerPhone(
  settings?: Partial<StoreSettings> | null
): string {
  const supportPhone = getPlatformSupportPhone(settings);
  return `XXXXXX (Support: ${supportPhone})`;
}
