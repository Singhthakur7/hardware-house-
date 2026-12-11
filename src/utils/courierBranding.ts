import {
  CourierPartner,
  Order,
  StoreSettings,
  VendorSubOrder,
} from '../types/store';

/**
 * Pre-seeded registry of major Indian B2B & eCommerce courier partners.
 * Codes are normalized lowercase keys (matching `courier_partners.code`) while
 * supporting case-insensitive matching for live API responses (Shiprocket, Delhivery, etc.).
 */
export const DEFAULT_COURIER_PARTNERS: CourierPartner[] = [
  { id: 'cp-delhivery', code: 'delhivery', name: 'Delhivery', logoUrl: '', isActive: true },
  { id: 'cp-bluedart', code: 'bluedart', name: 'Blue Dart', logoUrl: '', isActive: true },
  { id: 'cp-dtdc', code: 'dtdc', name: 'DTDC', logoUrl: '', isActive: true },
  { id: 'cp-xpressbees', code: 'xpressbees', name: 'Xpressbees', logoUrl: '', isActive: true },
  { id: 'cp-ecom_express', code: 'ecom_express', name: 'Ecom Express', logoUrl: '', isActive: true },
  { id: 'cp-shadowfax', code: 'shadowfax', name: 'Shadowfax', logoUrl: '', isActive: true },
  { id: 'cp-shiprocket', code: 'shiprocket', name: 'Shiprocket', logoUrl: '', isActive: true },
  { id: 'cp-gati', code: 'gati', name: 'Gati', logoUrl: '', isActive: true },
  { id: 'cp-safexpress', code: 'safexpress', name: 'Safexpress', logoUrl: '', isActive: true },
];

export interface ResolvedCourierBranding {
  courierCode: string;
  courierName: string;
  courierLogoUrl: string;
  hasLogo: boolean;
  /** Styled fallback text for PDF monochrome/bordered badge when no logo URL exists */
  badgeText: string;
  /** Short 4-char routing prefix (e.g. DELH, BLUE, DTDC) */
  shortPrefix: string;
  matchedPartner?: CourierPartner;
}

export function normalizeCourierKey(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Future-proof Courier Partner Branding Resolver:
 * 1) If a live courier API already populated `subOrder.courierLogoUrl` (or `courier_logo_url`), use it automatically;
 * 2) Else auto-match `subOrder.courierCode` or `subOrder.courierName` (case-insensitive) against `courierPartnersList`
 *    (plus built-in Indian courier defaults) to pick the exact configured courier logo;
 * 3) If not matched or no logo uploaded yet, return `hasLogo: false` with a clean `badgeText` so PDFs
 *    render a crisp monochrome/bordered Courier Name badge automatically with zero broken images.
 */
export function resolveCourierBranding(
  subOrder?: Partial<VendorSubOrder> & {
    courier_code?: string;
    courier_name?: string;
    courier_logo_url?: string;
  } | null,
  courierPartnersList?: CourierPartner[] | null,
  fallback?: {
    masterOrder?: Partial<Order> | null;
    settings?: Partial<StoreSettings> | null;
  }
): ResolvedCourierBranding {
  const configuredPartners =
    Array.isArray(courierPartnersList) && courierPartnersList.length > 0
      ? courierPartnersList
      : fallback?.settings?.courierPartners &&
        fallback.settings.courierPartners.length > 0
      ? fallback.settings.courierPartners
      : DEFAULT_COURIER_PARTNERS;

  // Merge custom configured partners first, then defaults for fallback code lookup
  const allPartners: CourierPartner[] = [...configuredPartners];
  DEFAULT_COURIER_PARTNERS.forEach((def) => {
    const defNorm = normalizeCourierKey(def.code);
    if (!allPartners.some((p) => normalizeCourierKey(p.code) === defNorm)) {
      allPartners.push(def);
    }
  });

  const rawCode = String(
    subOrder?.courierCode || subOrder?.courier_code || ''
  ).trim();
  const rawName = String(
    subOrder?.courierName ||
      subOrder?.courier_name ||
      subOrder?.courierPartner ||
      subOrder?.logisticsPartner ||
      fallback?.masterOrder?.courierName ||
      fallback?.settings?.logisticsSettings?.partnerName ||
      'Standard Courier'
  ).trim();

  const normCode = normalizeCourierKey(rawCode);
  const normName = normalizeCourierKey(rawName);

  // Match priority: exact code -> exact name -> substring code/name match
  const matchedPartner =
    allPartners.find(
      (p) =>
        normCode.length > 0 &&
        (normalizeCourierKey(p.code) === normCode ||
          normalizeCourierKey(p.name) === normCode)
    ) ||
    allPartners.find(
      (p) =>
        normName.length > 0 &&
        (normalizeCourierKey(p.code) === normName ||
          normalizeCourierKey(p.name) === normName)
    ) ||
    allPartners.find((p) => {
      const pCode = normalizeCourierKey(p.code);
      const pName = normalizeCourierKey(p.name);
      return (
        (normName.length >= 3 &&
          ((pCode.length >= 3 && normName.includes(pCode)) ||
            (pName.length >= 3 && normName.includes(pName)))) ||
        (normCode.length >= 3 &&
          ((pCode.length >= 3 && normCode.includes(pCode)) ||
            (pName.length >= 3 && normCode.includes(pName))))
      );
    });

  // Priority 1: Direct logo URL set by live Courier API on sub-order (or master order)
  const directApiLogo = String(
    subOrder?.courierLogoUrl ||
      subOrder?.courier_logo_url ||
      fallback?.masterOrder?.courierLogoUrl ||
      ''
  ).trim();

  // Priority 2: Matched partner logo from `courier_partners` registry
  const registryLogo = String(matchedPartner?.logoUrl || '').trim();
  const courierLogoUrl = directApiLogo || registryLogo;

  const canonicalName = matchedPartner?.name || rawName || 'Standard Courier';
  const canonicalCode = (
    rawCode ||
    matchedPartner?.code ||
    canonicalName.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') ||
    'courier'
  ).toLowerCase();

  const shortPrefix = (
    canonicalCode.replace(/[^a-z0-9]/gi, '').slice(0, 4) || 'COVR'
  ).toUpperCase();

  return {
    courierCode: canonicalCode,
    courierName: canonicalName,
    courierLogoUrl,
    hasLogo: courierLogoUrl.length > 0,
    badgeText: canonicalName.toUpperCase(),
    shortPrefix,
    matchedPartner,
  };
}
