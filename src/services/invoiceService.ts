import { jsPDF } from 'jspdf';
import { supabase } from '../lib/supabaseClient';
import {
  CourierPartner,
  InvoiceLineItemSnapshot,
  InvoiceSnapshot,
  Order,
  OrderItemSnapshot,
  StoreSettings,
  VendorDispatchMode,
  VendorSubOrder,
} from '../types/store';
import {
  extractPincode,
  getPlatformAddress,
  getPlatformBrandName,
  getPlatformCin,
  getPlatformEmail,
  getPlatformGstin,
  getPlatformLegalName,
  getPlatformPan,
  getPlatformStateInfo,
  getPlatformSupportPhone,
  OFFICIAL_COMPANY_GST_DEFAULTS,
} from './dispatchPrivacyService';
import {
  calculateGstBilling,
  GstBillingBreakdown,
  mapOrderItemsToGstInputs,
  round2 as gstRound2,
  SHIPPING_GST_PERCENT,
  SHIPPING_SAC_CODE,
} from '../utils/gstCalculator';
import {
  resolveCourierBranding,
  ResolvedCourierBranding,
} from '../utils/courierBranding';
import { HARDWARE_HOUSE_LOGO_ASSET } from '../assets/hardwareHouseLogo';

export { resolveCourierBranding };

export const DEFAULT_HARDWARE_HOUSE_LOGO_URL = '/hardware-house-logo.png';
export type { ResolvedCourierBranding };

async function resolveAuthenticVendorForPdf(params: {
  subOrder: VendorSubOrder;
  explicitVendorGstin?: string;
  platformGstin: string;
}): Promise<{
  name: string;
  code: string;
  address: string;
  pickupPincode: string;
  gstin: string;
}> {
  const { subOrder, explicitVendorGstin, platformGstin } = params;
  const normalizedPlatformGstin = (
    platformGstin || OFFICIAL_COMPANY_GST_DEFAULTS.gstin
  )
    .trim()
    .toUpperCase();
  const defaultCompanyGstin = OFFICIAL_COMPANY_GST_DEFAULTS.gstin
    .trim()
    .toUpperCase();

  const subIdVendorMatch = String(subOrder.subOrderId || '').match(/-(V\d+)$/i);
  const fallbackCode = (
    subOrder.vendorCode ||
    subOrder.invoiceSnapshot?.vendorDetails?.vendorCode ||
    subIdVendorMatch?.[1] ||
    'V001'
  )
    .trim()
    .toUpperCase();

  let dbVendorRow: Record<string, unknown> | null = null;
  try {
    if (subOrder.vendorId) {
      const { data } = await supabase
        .from('vendors')
        .select('id, vendor_code, shop_name, owner_name, address, pickup_pincode, gstin')
        .eq('id', subOrder.vendorId)
        .maybeSingle();
      if (data) dbVendorRow = data as Record<string, unknown>;
    }
    if (!dbVendorRow && fallbackCode) {
      const { data } = await supabase
        .from('vendors')
        .select('id, vendor_code, shop_name, owner_name, address, pickup_pincode, gstin')
        .ilike('vendor_code', fallbackCode)
        .maybeSingle();
      if (data) dbVendorRow = data as Record<string, unknown>;
    }
  } catch (err) {
    console.warn('[PDF Vendor Lookup] Could not query public.vendors:', err);
  }

  const dbGstin = String(dbVendorRow?.gstin || '').trim().toUpperCase();
  const cleanExplicit = String(explicitVendorGstin || '').trim().toUpperCase();
  const cleanSubGstin = String(subOrder.vendorGstin || '').trim().toUpperCase();
  const snapGstin = String(
    subOrder.invoiceSnapshot?.vendorDetails?.gstin || ''
  )
    .trim()
    .toUpperCase();

  // Strictly block legacy poisoned snapshots where company's own GSTIN was saved into vendorDetails.gstin
  const isPoisonedCompanyGstin = (val: string) =>
    !val ||
    val === normalizedPlatformGstin ||
    val === defaultCompanyGstin;

  let resolvedGstin = '';
  if (dbGstin) {
    // Authentic value stored directly on the vendor's own public.vendors row
    resolvedGstin = dbGstin;
  } else if (cleanExplicit && !isPoisonedCompanyGstin(cleanExplicit)) {
    resolvedGstin = cleanExplicit;
  } else if (cleanSubGstin && !isPoisonedCompanyGstin(cleanSubGstin)) {
    resolvedGstin = cleanSubGstin;
  } else if (snapGstin && !isPoisonedCompanyGstin(snapGstin)) {
    resolvedGstin = snapGstin;
  }

  const name = (
    String(dbVendorRow?.shop_name || '').trim() ||
    subOrder.vendorName ||
    subOrder.invoiceSnapshot?.vendorDetails?.shopName ||
    'Registered Supplier'
  ).trim();

  const code = (
    String(dbVendorRow?.vendor_code || '').trim() ||
    fallbackCode
  ).toUpperCase();

  const address = (
    String(dbVendorRow?.address || '').trim() ||
    subOrder.vendorAddress ||
    subOrder.invoiceSnapshot?.vendorDetails?.address ||
    'Registered Supplier Address'
  ).trim();

  const pickupPincode = (
    String(dbVendorRow?.pickup_pincode || '').trim() ||
    subOrder.vendorPickupPincode ||
    subOrder.vendorPincode ||
    subOrder.invoiceSnapshot?.vendorDetails?.pickupPincode ||
    ''
  ).trim();

  return {
    name,
    code,
    address,
    pickupPincode,
    gstin: resolvedGstin,
  };
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const tenPart = TENS[Math.floor(n / 10)];
  const onePart = ONES[n % 10];
  return onePart ? `${tenPart} ${onePart}` : tenPart;
}

function indianIntToWords(num: number): string {
  let n = Math.max(0, Math.floor(num));
  if (n === 0) return '';
  const parts: string[] = [];

  const crores = Math.floor(n / 10000000);
  n %= 10000000;
  if (crores > 0) {
    parts.push(`${crores >= 100 ? indianIntToWords(crores) : twoDigitsToWords(crores)} Crore`);
  }

  const lakhs = Math.floor(n / 100000);
  n %= 100000;
  if (lakhs > 0) parts.push(`${twoDigitsToWords(lakhs)} Lakh`);

  const thousands = Math.floor(n / 1000);
  n %= 1000;
  if (thousands > 0) parts.push(`${twoDigitsToWords(thousands)} Thousand`);

  const hundreds = Math.floor(n / 100);
  n %= 100;
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);

  if (n > 0) parts.push(twoDigitsToWords(n));

  return parts.join(' ').trim();
}

export function numberToIndianRupeesWords(amount: number): string {
  const safeVal = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const totalPaise = Math.round(safeVal * 100);
  const wholeRupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  if (wholeRupees === 0 && paise === 0) return 'Rupees Zero Only';

  const rupeeWords = wholeRupees > 0 ? indianIntToWords(wholeRupees) : 'Zero';
  if (paise > 0) {
    return `Rupees ${rupeeWords} and ${twoDigitsToWords(paise)} Paise Only`;
  }
  return `Rupees ${rupeeWords} Only`;
}

/**
 * Computes Indian Financial Year strings (April 1 -> March 31).
 * Example: April 2026 - March 2027 => { compact: "2627", hyphen: "26-27" }
 */
export function getIndianFinancialYear(dateInput?: Date | string): {
  compact: string;
  hyphen: string;
} {
  const dt = dateInput ? new Date(dateInput) : new Date();
  const safeDate = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const year = safeDate.getFullYear();
  const month = safeDate.getMonth(); // 0 = Jan, 3 = April
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  const yy1 = String(startYear % 100).padStart(2, '0');
  const yy2 = String(endYear % 100).padStart(2, '0');
  return {
    compact: `${yy1}${yy2}`,
    hyphen: `${yy1}-${yy2}`,
  };
}

export function formatBuyerInvoiceNumber(
  seqNumber: number,
  dateInput?: Date | string
): string {
  const { compact } = getIndianFinancialYear(dateInput);
  return `HH/${compact}/${String(Math.max(1, seqNumber)).padStart(5, '0')}`;
}

export function formatVendorSelfBillingInvoiceNo(
  vendorCode: string,
  seqNumber: number,
  dateInput?: Date | string
): string {
  const { compact } = getIndianFinancialYear(dateInput);
  const cleanCode = (vendorCode || 'V001').trim().toUpperCase();
  return `${cleanCode}/${compact}/${String(Math.max(1, seqNumber)).padStart(5, '0')}`;
}

export function formatPoRefNumber(
  vendorCode: string,
  seqNumber: number,
  dateInput?: Date | string
): string {
  const { hyphen } = getIndianFinancialYear(dateInput);
  const cleanCode = (vendorCode || 'V001').trim().toUpperCase();
  return `PO/HH/${cleanCode}/${hyphen}/${String(Math.max(1, seqNumber)).padStart(5, '0')}`;
}

export function formatRtoDebitNoteNumber(
  seqNumber: number,
  dateInput?: Date | string,
  vendorCode?: string
): string {
  const { compact } = getIndianFinancialYear(dateInput);
  const cleanCode = (vendorCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  const paddedSeq = String(Math.max(1, seqNumber)).padStart(5, '0');
  return cleanCode
    ? `HH-CN/${cleanCode}/${compact}/${paddedSeq}`
    : `HH-CN/${compact}/${paddedSeq}`;
}

export function formatOcnNumber(
  seqNumber: number,
  dateInput?: Date | string
): string {
  const { compact } = getIndianFinancialYear(dateInput);
  return `OCN/${compact}/${String(Math.max(1, seqNumber)).padStart(5, '0')}`;
}

export function getNextVendorInvoiceSequenceStart(existingOrders: Order[]): number {
  let maxSeq = 0;

  const extractSeq = (invStr?: string) => {
    if (!invStr) return;
    const fyMatch = invStr.match(/HH\/\d{4}\/0*(\d+)/i);
    if (fyMatch) {
      const num = parseInt(fyMatch[1], 10);
      if (num > maxSeq) maxSeq = num;
      return;
    }
    const legacyMatch = invStr.match(/INV-HH-\d{4}-0*(\d+)/i);
    if (legacyMatch) {
      const num = parseInt(legacyMatch[1], 10);
      if (num > maxSeq) maxSeq = num;
    }
  };

  existingOrders.forEach((order) => {
    extractSeq(order.buyerInvoiceNo || order.invoiceNumber);
    (order.subOrders || []).forEach((sub) => {
      extractSeq(sub.buyerInvoiceNo || sub.invoiceNumber);
      extractSeq(sub.invoiceSnapshot?.invoiceNumber);
    });
  });

  return maxSeq + 1;
}

export function formatVendorInvoiceNumber(
  seqNumber: number,
  dateInput?: Date | string
): string {
  return formatBuyerInvoiceNumber(seqNumber, dateInput);
}

export function formatInvoiceDateTime(isoOrText?: string): string {
  if (!isoOrText) {
    return new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  const parsed = new Date(isoOrText);
  if (Number.isNaN(parsed.getTime())) return isoOrText;
  return parsed.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatInvoiceDateOnly(isoOrText?: string): string {
  if (!isoOrText) {
    return new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  const parsed = new Date(isoOrText);
  if (Number.isNaN(parsed.getTime())) return isoOrText;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function isInvoiceItemAvailable(item: {
  availabilityStatus?: string;
  availability_status?: string;
}): boolean {
  const raw = String(
    item.availabilityStatus ?? item.availability_status ?? 'available'
  )
    .trim()
    .toLowerCase();
  return raw !== 'not_available' && raw !== 'unavailable';
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function fmtNum(n: number): string {
  return round2(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtRs(n: number): string {
  const val = round2(n);
  const absStr = Math.abs(val).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return val < 0 ? `-Rs.${absStr}` : `Rs.${absStr}`;
}

/**
 * Resolves the dynamically assigned Courier Partner name, code & logo URL
 * for a sub-order / master-order using `resolveCourierBranding`.
 */
export function resolveCourierPartnerForOrder(
  subOrder?: Partial<VendorSubOrder> | null,
  masterOrder?: Partial<Order> | null,
  settings?: Partial<StoreSettings> | null,
  explicitPartners?: CourierPartner[]
): {
  courierName: string;
  courierCode: string;
  courierLogoUrl: string;
  shortPrefix: string;
  hasLogo: boolean;
} {
  const resolved = resolveCourierBranding(subOrder, explicitPartners, {
    masterOrder,
    settings,
  });
  return {
    courierName: resolved.courierName,
    courierCode: resolved.courierCode.toUpperCase(),
    courierLogoUrl: resolved.courierLogoUrl,
    shortPrefix: resolved.shortPrefix,
    hasLogo: resolved.hasLogo,
  };
}

// =========================================================================
// ASYNC IMAGE LOADER WITH IN-MEMORY CACHE FOR EMBEDDING LOGOS IN JSPDF
// =========================================================================
interface LoadedLogoAsset {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

const logoCache = new Map<string, LoadedLogoAsset | null>();

async function loadImageForPdf(url?: string): Promise<LoadedLogoAsset | null> {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) return null;
  if (logoCache.has(cleanUrl)) {
    return logoCache.get(cleanUrl) || null;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (asset: LoadedLogoAsset | null) => {
      if (settled) return;
      settled = true;
      logoCache.set(cleanUrl, asset);
      resolve(asset);
    };

    const timer = window.setTimeout(() => finish(null), 5000);

    try {
      const img = new Image();
      const isRemoteHttp =
        /^https?:\/\//i.test(cleanUrl) &&
        typeof window !== 'undefined' &&
        !cleanUrl.startsWith(window.location.origin);
      if (isRemoteHttp) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const w = img.naturalWidth || img.width || 240;
          const h = img.naturalHeight || img.height || 80;
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 768 / Math.max(w, h, 1));
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(null);
            return;
          }
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/png');
          finish({
            dataUrl,
            format: 'PNG',
            width: canvas.width,
            height: canvas.height,
          });
        } catch {
          finish(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        finish(null);
      };
      img.src = cleanUrl;
    } catch {
      window.clearTimeout(timer);
      finish(null);
    }
  });
}

function drawOfficialHardwareHouseLogo(params: {
  doc: jsPDF;
  x: number;
  y: number;
  maxW: number;
  maxH: number;
  align?: 'left' | 'center' | 'right';
}): void {
  const { doc, x, y, maxW, maxH, align = 'right' } = params;
  const ratio =
    HARDWARE_HOUSE_LOGO_ASSET.width /
    Math.max(1, HARDWARE_HOUSE_LOGO_ASSET.height);
  let drawW = maxW;
  let drawH = drawW / ratio;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * ratio;
  }
  let drawX = x;
  if (align === 'center') drawX = x + (maxW - drawW) / 2;
  else if (align === 'right') drawX = x + (maxW - drawW);
  const drawY = y + (maxH - drawH) / 2;

  doc.addImage(
    HARDWARE_HOUSE_LOGO_ASSET.dataUrl,
    HARDWARE_HOUSE_LOGO_ASSET.format,
    drawX,
    drawY,
    drawW,
    drawH
  );
}

function drawFittedImageOrBadge(params: {
  doc: jsPDF;
  asset: LoadedLogoAsset | null;
  fallbackText: string;
  subText?: string;
  x: number;
  y: number;
  maxW: number;
  maxH: number;
  align?: 'left' | 'center' | 'right';
  accentColor?: [number, number, number];
  framedFallback?: boolean;
}) {
  const {
    doc,
    asset,
    fallbackText,
    subText,
    x,
    y,
    maxW,
    maxH,
    align = 'center',
    accentColor = [15, 23, 42],
    framedFallback = true,
  } = params;

  if (asset && asset.dataUrl) {
    const ratio = asset.width / Math.max(1, asset.height);
    let drawW = maxW;
    let drawH = drawW / ratio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    let drawX = x;
    if (align === 'center') drawX = x + (maxW - drawW) / 2;
    else if (align === 'right') drawX = x + (maxW - drawW);
    const drawY = y + (maxH - drawH) / 2;
    try {
      doc.addImage(asset.dataUrl, asset.format, drawX, drawY, drawW, drawH);
      return;
    } catch {
      // fall through to clean text badge
    }
  }

  // Clean styled vector/text badge fallback when logo URL is empty or unavailable
  const boxH = Math.min(maxH, subText ? 12 : 9.5);
  const boxY = y + (maxH - boxH) / 2;
  if (framedFallback) {
    doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]);
    doc.setFillColor(248, 250, 252);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, boxY, maxW, boxH, 1.5, 1.5, 'FD');
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fallbackText.length > 16 ? 8.2 : 9.8);
  doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
  const textX =
    align === 'left'
      ? x + 2.5
      : align === 'right'
      ? x + maxW - 2.5
      : x + maxW / 2;
  doc.text(
    fallbackText.toUpperCase(),
    textX,
    boxY + (subText ? 5.1 : boxH / 2 + 1.3),
    { align }
  );

  if (subText) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(subText, textX, boxY + 9.2, { align });
  }
}

// =========================================================================
// STANDARDS-COMPLIANT ISO/IEC 15417 CODE 128B BARCODE ENCODER (SCANNABLE)
// =========================================================================
const CODE128_PATTERNS: string[] = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

function encodeCode128B(rawText: string): number[] {
  // Sanitize to printable ASCII 32..126 supported by Code 128B
  const sanitized = (rawText || 'HH0001')
    .trim()
    .replace(/[^\x20-\x7E]/g, '') || 'HH0001';

  const START_B = 104;
  const STOP = 106;
  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < sanitized.length; i++) {
    const val = Math.max(0, Math.min(94, sanitized.charCodeAt(i) - 32));
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(STOP);

  const widths: number[] = [];
  codes.forEach((code) => {
    const pat = CODE128_PATTERNS[code] || CODE128_PATTERNS[0];
    for (let j = 0; j < pat.length; j++) {
      widths.push(Number(pat[j]));
    }
  });
  return widths;
}

function drawCrispBarcode(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number,
  codeText: string
) {
  const clean = (codeText || 'HH0001').trim();
  const modules = encodeCode128B(clean);
  const totalModules = modules.reduce((a, b) => a + b, 0);
  // Leave small horizontal quiet zones inside width for reliable scanning
  const quietPad = Math.min(3, width * 0.04);
  const usableW = Math.max(10, width - quietPad * 2);
  const moduleW = usableW / Math.max(1, totalModules);

  doc.setFillColor(0, 0, 0);
  let cursor = x + quietPad;
  modules.forEach((m, idx) => {
    const w = m * moduleW;
    if (idx % 2 === 0) {
      doc.rect(cursor, y, Math.max(0.18, w), height, 'F');
    }
    cursor += w;
  });

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(clean, x + width / 2, y + height + 3.8, { align: 'center' });
}

function savePdfDocSafe(doc: jsPDF, fileName: string): void {
  try {
    doc.save(fileName);
  } catch {
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

/**
 * Masks buyer mobile numbers for Vendor-facing documents (Pickup Challan &
 * Vendor copy of Buyer Tax Invoice) matching e.g. "70xxxxxx73".
 */
export function maskBuyerPhoneForDocs(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  if (ten.length >= 6) {
    return `${ten.slice(0, 2)}${'x'.repeat(Math.max(4, ten.length - 4))}${ten.slice(-2)}`;
  }
  if (ten.length >= 3) {
    return `${ten[0]}${'x'.repeat(ten.length - 2)}${ten[ten.length - 1]}`;
  }
  return 'xxxxxx';
}

function buildLineItemSnapshots(
  items: OrderItemSnapshot[],
  gstEnabled: boolean,
  gstPercent: number,
  breakdown?: GstBillingBreakdown
): InvoiceLineItemSnapshot[] {
  const availableItems = (items || []).filter((it) => isInvoiceItemAvailable(it));
  const calc =
    breakdown ||
    calculateGstBilling({
      side: 'buyer',
      items: mapOrderItemsToGstInputs(availableItems, 'buyer', gstPercent),
      shippingInclGst: 0,
      gstEnabled,
      defaultGstPercent: gstPercent,
      enableRoundOff: false,
    });

  return calc.lines.map((line, idx) => {
    const rawItem = availableItems[idx];
    const safeBrand =
      rawItem?.brand &&
      rawItem?.vendorName &&
      rawItem.brand.trim().toLowerCase() ===
        rawItem.vendorName.trim().toLowerCase()
        ? 'Hardware House'
        : rawItem?.brand || 'Hardware House';

    return {
      srNo: line.srNo,
      productId: line.productId || rawItem?.productId || `item-${idx + 1}`,
      productName: line.name,
      variantLabel: line.variantLabel || rawItem?.unit || 'Standard Pack',
      brand: safeBrand,
      unit: rawItem?.unit || line.variantLabel || '1 Unit',
      sku: line.sku,
      hsnCode: line.hsnCode || '-',
      qty: line.qty,
      rateInclGst: line.rateInclGst,
      gstPercent: line.gstPercent,
      unitRate: line.rateExGst,
      taxableValue: line.amountExGst,
      igstPercent: line.igstPercent,
      igstAmount: line.igstAmt,
      cgstPercent: line.cgstPercent,
      cgstAmount: line.cgstAmt,
      sgstPercent: line.sgstPercent,
      sgstAmount: line.sgstAmt,
      lineTotal: line.lineGrossInclGst,
    };
  });
}

export function buildSubOrderInvoiceSnapshot(params: {
  invoiceNumber: string;
  masterOrderId: string;
  subOrderId: string;
  createdAt: string;
  invoiceDate?: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  vendorAddress: string;
  vendorPickupPincode: string;
  vendorPhone: string;
  vendorGstin?: string;
  customerName: string;
  customerShopName?: string;
  customerPhone: string;
  customerAddress: string;
  customerGstin?: string;
  items: OrderItemSnapshot[];
  subtotal: number;
  deliveryCharge: number;
  taxAmount: number;
  grandTotal: number;
  advancePaidOnline: number;
  codBalancePayable: number;
  advanceUpiRef?: string;
  paymentMethodLabel?: string;
  gstEnabled: boolean;
  gstPercent: number;
  gstinNumber?: string;
  settings: StoreSettings;
}): InvoiceSnapshot {
  const formattedOrderDate = formatInvoiceDateTime(params.createdAt);
  const formattedInvoiceDate = formatInvoiceDateTime(
    params.invoiceDate || params.createdAt
  );
  const platformAddress = getPlatformAddress(params.settings);
  const platformGstin = getPlatformGstin(params.settings, params.gstinNumber);
  const effectiveGstPct = Number(
    params.gstPercent || params.settings.gstSettings?.defaultGstPercent || 18
  );

  // Use the single reusable Reverse-GST Billing Engine (Buyer Side: includes SAC 996812 18% shipping + whole-rupee round-off)
  const billing = calculateGstBilling({
    side: 'buyer',
    items: mapOrderItemsToGstInputs(params.items, 'buyer', effectiveGstPct),
    shippingInclGst: params.deliveryCharge,
    gstEnabled: effectiveGstPct > 0,
    defaultGstPercent: effectiveGstPct,
    enableRoundOff: true,
    sellerGstin: platformGstin,
    sellerAddress: platformAddress,
    buyerGstin: params.customerGstin?.trim() || undefined,
    buyerAddress: params.customerAddress,
  });

  const lineItems = buildLineItemSnapshots(
    params.items,
    billing.gstEnabled,
    effectiveGstPct,
    billing
  );

  const finalGrandTotal =
    billing.lines.length > 0 ? billing.grandTotal : round2(params.grandTotal);
  const finalTaxAmt =
    billing.lines.length > 0 ? billing.totalTaxAmt : round2(params.taxAmount);
  const finalSubTotalExcl =
    billing.lines.length > 0 ? billing.subTotalExclGst : round2(params.subtotal);
  const finalCodPayable =
    params.codBalancePayable <= 0
      ? 0
      : round2(Math.max(0, finalGrandTotal - params.advancePaidOnline));

  const resolvedPaymentLabel =
    params.paymentMethodLabel ||
    (finalCodPayable <= 0
      ? 'Prepaid — Full Amount Paid Online'
      : 'Partial COD — Advance Paid Online');

  const platformState = getPlatformStateInfo(params.settings);

  return {
    invoiceNumber: params.invoiceNumber,
    invoiceType: 'TAX INVOICE',
    masterOrderId: params.masterOrderId,
    subOrderId: params.subOrderId,
    orderDate: formattedOrderDate,
    invoiceDate: formattedInvoiceDate,
    paymentMethodLabel: resolvedPaymentLabel,
    platformName: getPlatformBrandName(params.settings),
    platformLegalName: getPlatformLegalName(params.settings),
    platformCin: getPlatformCin(params.settings),
    platformStateName: platformState.stateName,
    platformStateCode: platformState.stateCode,
    platformLogoUrl:
      params.settings.themeSettings?.logoUrl?.trim() ||
      DEFAULT_HARDWARE_HOUSE_LOGO_URL,
    platformEmail: getPlatformEmail(params.settings),
    platformLocation: platformAddress,
    platformAddress,
    platformSupportPhone: getPlatformSupportPhone(params.settings),
    vendorDetails: {
      vendorId: params.vendorId,
      vendorCode: params.vendorCode,
      shopName: params.vendorName,
      address: params.vendorAddress,
      pickupPincode: params.vendorPickupPincode || '202001',
      phone: params.vendorPhone,
      gstin: (params.vendorGstin || '').trim().toUpperCase(),
    },
    customerDetails: {
      name: params.customerName,
      shopName: (params.customerShopName || params.customerName || '').trim(),
      address: params.customerAddress,
      phone: params.customerPhone,
      gstin: params.customerGstin?.trim() || '',
    },
    items: lineItems,
    gstState: {
      gstEnabled: billing.gstEnabled,
      gstPercent: effectiveGstPct,
      supplyType: billing.supplyType,
      igstAmount: billing.igstTotal,
      cgstAmount: billing.cgstTotal,
      sgstAmount: billing.sgstTotal,
      taxAmount: finalTaxAmt,
      gstinNumber: platformGstin,
      sellerStateCode: platformState.stateCode || billing.sellerStateCode,
      sellerStateName: platformState.stateName || billing.sellerStateName,
      buyerStateCode: billing.buyerStateCode,
      buyerStateName: billing.buyerStateName,
    },
    totals: {
      subtotal:
        billing.lines.length > 0
          ? billing.itemsGrossInclGst
          : round2(params.subtotal),
      subTotalExclGst: finalSubTotalExcl,
      deliveryCharge: billing.shippingInclGst,
      shippingExclGst: billing.shippingExclGst,
      taxAmount: finalTaxAmt,
      roundOff: billing.roundOff,
      grandTotal: finalGrandTotal,
      amountInWords: numberToIndianRupeesWords(finalGrandTotal),
      advancePaidOnline: round2(params.advancePaidOnline),
      codBalancePayable: finalCodPayable,
      advanceUpiRef: params.advanceUpiRef,
    },
  };
}

export function ensureSubOrderInvoiceSnapshot(
  subOrder: VendorSubOrder,
  masterOrder: Partial<Order>,
  settings: StoreSettings,
  fallbackIndex = 1
): InvoiceSnapshot {
  const availableCount = (subOrder.items || []).filter((it) =>
    isInvoiceItemAvailable(it)
  ).length;
  const currentLogo =
    settings.themeSettings?.logoUrl?.trim() || DEFAULT_HARDWARE_HOUSE_LOGO_URL;
  const currentEmail = getPlatformEmail(settings);
  const currentLegal = getPlatformLegalName(settings);
  const currentCin = getPlatformCin(settings);
  const currentAddress = getPlatformAddress(settings);
  const currentGstin = getPlatformGstin(settings, masterOrder.gstinNumber);
  const resolvedBuyerGstin = (
    subOrder.buyerGstin ||
    masterOrder.buyerGstin ||
    subOrder.invoiceSnapshot?.customerDetails?.gstin ||
    ''
  ).trim();
  const resolvedBuyerShop = (
    subOrder.customerShopName ||
    masterOrder.customerShopName ||
    subOrder.invoiceSnapshot?.customerDetails?.shopName ||
    subOrder.customerName ||
    masterOrder.customerName ||
    ''
  ).trim();
  const isPendingUnconfirmed =
    !subOrder.stockConfirmed &&
    (subOrder.status === 'New Order' || !subOrder.status);
  const resolvedSubInvNo = isPendingUnconfirmed
    ? ''
    : String(subOrder.buyerInvoiceNo || subOrder.invoiceNumber || '').trim();
  const resolvedInvoiceDateStr = subOrder.stockConfirmedAt
    ? formatInvoiceDateTime(subOrder.stockConfirmedAt)
    : subOrder.invoiceSnapshot?.invoiceDate || '';
  if (
    !isPendingUnconfirmed &&
    subOrder.invoiceSnapshot &&
    subOrder.invoiceSnapshot.invoiceNumber &&
    subOrder.invoiceSnapshot.invoiceNumber.trim() === resolvedSubInvNo &&
    (!subOrder.stockConfirmedAt ||
      subOrder.invoiceSnapshot.invoiceDate === resolvedInvoiceDateStr) &&
    Math.round(subOrder.invoiceSnapshot.totals?.grandTotal ?? -1) ===
      Math.round(subOrder.grandTotal ?? -2) &&
    (subOrder.invoiceSnapshot.items?.length ?? -1) === availableCount &&
    (subOrder.invoiceSnapshot.platformLogoUrl || '') === currentLogo &&
    (subOrder.invoiceSnapshot.platformEmail || '') === currentEmail &&
    (subOrder.invoiceSnapshot.platformLegalName || '') === currentLegal &&
    (subOrder.invoiceSnapshot.platformCin || '') === currentCin &&
    (subOrder.invoiceSnapshot.platformAddress || '') === currentAddress &&
    (subOrder.invoiceSnapshot.gstState?.gstinNumber || '') === currentGstin &&
    (subOrder.invoiceSnapshot.customerDetails?.gstin || '').trim() ===
      resolvedBuyerGstin &&
    (subOrder.invoiceSnapshot.customerDetails?.shopName || '').trim() ===
      resolvedBuyerShop
  ) {
    return subOrder.invoiceSnapshot;
  }

  const invNo = resolvedSubInvNo;
  const gstEnabled = Boolean(
    masterOrder.gstEnabled ??
      ((subOrder.taxAmount && subOrder.taxAmount > 0) ||
        settings.gstSettings?.enableGst)
  );
  const gstPercent =
    masterOrder.gstPercent ?? settings.gstSettings?.defaultGstPercent ?? 18;

  return buildSubOrderInvoiceSnapshot({
    invoiceNumber: invNo,
    masterOrderId: subOrder.masterOrderId || masterOrder.id || 'OD0001',
    subOrderId: subOrder.subOrderId,
    createdAt:
      subOrder.createdAt || masterOrder.createdAt || new Date().toISOString(),
    invoiceDate:
      subOrder.stockConfirmedAt ||
      subOrder.invoiceSnapshot?.invoiceDate ||
      undefined,
    vendorId: subOrder.vendorId,
    vendorCode: subOrder.vendorCode || 'V001',
    vendorName: subOrder.vendorName || 'Hardware House Supplier',
    vendorAddress:
      subOrder.vendorAddress || 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001',
    vendorPickupPincode:
      subOrder.vendorPickupPincode || subOrder.vendorPincode || '202001',
    vendorPhone: subOrder.vendorPhone || '917830831124',
    vendorGstin: (subOrder.vendorGstin || '').trim().toUpperCase() || undefined,
    customerName:
      subOrder.customerName || masterOrder.customerName || 'Hardware Retailer',
    customerShopName: resolvedBuyerShop || undefined,
    customerPhone:
      subOrder.customerPhone ||
      masterOrder.customerPhone ||
      masterOrder.phone ||
      '',
    customerAddress:
      subOrder.customerAddress ||
      masterOrder.customerAddress ||
      masterOrder.address ||
      'Sabji Mandi, Jaiganj, Aligarh, UP - 202001',
    customerGstin: resolvedBuyerGstin || undefined,
    items: subOrder.items || [],
    subtotal: subOrder.subtotal,
    deliveryCharge: subOrder.deliveryCharge,
    taxAmount: subOrder.taxAmount || 0,
    grandTotal: subOrder.grandTotal,
    advancePaidOnline:
      subOrder.advanceAllocated ??
      subOrder.advancePaid ??
      2 * subOrder.deliveryCharge,
    codBalancePayable:
      subOrder.codBalanceToCollect ??
      subOrder.codBalance ??
      Math.max(0, subOrder.grandTotal - 2 * subOrder.deliveryCharge),
    advanceUpiRef: masterOrder.advanceUpiRef,
    paymentMethodLabel:
      (subOrder.codBalanceToCollect ?? subOrder.codBalance ?? 0) <= 0 ||
      masterOrder.paymentMode === 'Prepaid'
        ? masterOrder.paymentMethodChoice
          ? `Prepaid (${masterOrder.paymentMethodChoice})`
          : 'Prepaid — Full Amount Paid Online'
        : masterOrder.paymentMethodChoice
        ? `Partial COD (${masterOrder.paymentMethodChoice})`
        : 'Partial COD — Advance Paid Online',
    gstEnabled,
    gstPercent,
    gstinNumber:
      masterOrder.gstinNumber || settings.gstSettings?.gstinNumber,
    settings,
  });
}

export function buildMasterOrderCombinedSnapshot(
  order: Order,
  settings: StoreSettings
): InvoiceSnapshot {
  const subOrders = order.subOrders || [];
  const resolvedItems =
    subOrders.length > 0
      ? subOrders.flatMap((s) => s.items || [])
      : order.items || [];
  const availableResolvedCount = resolvedItems.filter((it) =>
    isInvoiceItemAvailable(it)
  ).length;
  const currentLogo =
    settings.themeSettings?.logoUrl?.trim() || DEFAULT_HARDWARE_HOUSE_LOGO_URL;
  const currentLegal = getPlatformLegalName(settings);
  const currentAddress = getPlatformAddress(settings);
  const currentGstin = getPlatformGstin(settings, order.gstinNumber);

  const firstConfirmedSubInv = subOrders
    .map((s) =>
      !s.stockConfirmed && (s.status === 'New Order' || !s.status)
        ? ''
        : String(s.buyerInvoiceNo || s.invoiceNumber || '').trim()
    )
    .find(Boolean);
  const resolvedMasterInv =
    firstConfirmedSubInv ||
    (subOrders.length === 0
      ? String(order.buyerInvoiceNo || order.invoiceNumber || '').trim()
      : '');

  if (
    order.masterInvoiceSnapshot &&
    (order.masterInvoiceSnapshot.invoiceNumber || '').trim() ===
      resolvedMasterInv &&
    Math.round(order.masterInvoiceSnapshot.totals?.grandTotal ?? -1) ===
      Math.round((order.grandTotal || order.total) ?? -2) &&
    (order.masterInvoiceSnapshot.items?.length ?? -1) === availableResolvedCount &&
    (order.masterInvoiceSnapshot.platformLogoUrl || '') === currentLogo &&
    (order.masterInvoiceSnapshot.platformLegalName || '') === currentLegal &&
    (order.masterInvoiceSnapshot.platformAddress || '') === currentAddress &&
    (order.masterInvoiceSnapshot.gstState?.gstinNumber || '') === currentGstin
  ) {
    return order.masterInvoiceSnapshot;
  }

  if (subOrders.length === 1) {
    return ensureSubOrderInvoiceSnapshot(subOrders[0], order, settings, 1);
  }

  const vendorLabels = Array.from(
    new Set(subOrders.map((s) => `[${s.vendorCode}] ${s.vendorName}`))
  ).join(', ');
  const vendorCodes = Array.from(
    new Set(subOrders.map((s) => s.vendorCode))
  ).join('+');
  const firstVendorAddr =
    subOrders[0]?.vendorAddress || settings.address || 'Dadri, Greater Noida, UP';
  const firstVendorPin =
    subOrders[0]?.vendorPickupPincode ||
    settings.logisticsSettings?.pickupPincode ||
    '203207';

  const gstEnabled = Boolean(
    order.gstEnabled ??
      ((order.taxAmount && order.taxAmount > 0) ||
        settings.gstSettings?.enableGst)
  );
  const gstPercent =
    order.gstPercent ?? settings.gstSettings?.defaultGstPercent ?? 18;
  const advancePaid = order.advancePayableNow ?? 2 * order.deliveryCharge;
  const codBalance =
    order.remainingCodBalance ?? Math.max(0, order.grandTotal - advancePaid);

  return buildSubOrderInvoiceSnapshot({
    invoiceNumber: resolvedMasterInv,
    masterOrderId: order.id,
    subOrderId: `${order.id} (${subOrders.length} Shipments)`,
    createdAt: order.createdAt,
    vendorId: 'multi-vendor',
    vendorCode: vendorCodes || 'V001',
    vendorName: vendorLabels || settings.storeName,
    vendorAddress: firstVendorAddr,
    vendorPickupPincode: firstVendorPin,
    vendorPhone: settings.displayPhone || '+91 7830831124',
    customerName: order.customerName,
    customerShopName: order.customerShopName || order.customerName,
    customerPhone: order.customerPhone || order.phone,
    customerAddress: order.customerAddress || order.address,
    customerGstin:
      order.buyerGstin ||
      order.masterInvoiceSnapshot?.customerDetails?.gstin ||
      subOrders[0]?.buyerGstin ||
      undefined,
    items: resolvedItems,
    subtotal: order.subtotal,
    deliveryCharge: order.deliveryCharge,
    taxAmount: order.taxAmount || 0,
    grandTotal: order.grandTotal || order.total,
    advancePaidOnline: advancePaid,
    codBalancePayable: codBalance,
    advanceUpiRef: order.advanceUpiRef,
    paymentMethodLabel:
      codBalance <= 0 || order.paymentMode === 'Prepaid'
        ? order.paymentMethodChoice
          ? `Prepaid (${order.paymentMethodChoice})`
          : 'Prepaid — Full Amount Paid Online'
        : order.paymentMethodChoice
        ? `Partial COD (${order.paymentMethodChoice})`
        : 'Partial COD — Advance Paid Online',
    gstEnabled,
    gstPercent,
    gstinNumber: order.gstinNumber || settings.gstSettings?.gstinNumber,
    settings,
  });
}

// =========================================================================
// DOCUMENT A: BUYER TAX INVOICE PDF (Customer & Admin Panel)
// Strictly matches reference `invoice_to_buyer` layout with Hardware House
// Logo, strict Vendor Privacy (Bill From = Hardware House ONLY, Ship From =
// Vendor Address & PIN ONLY), Admin selling_price, HSN Code & HSN Tax Summary
// =========================================================================
function renderBuyerInvoicePageOnDoc(
  doc: jsPDF,
  snapshot: InvoiceSnapshot,
  options?: { hideBuyerPhone?: boolean }
): void {
  const pageW = 210;
  const margin = 14;
  const contentW = pageW - margin * 2; // 182mm
  let y = 12;

  const platformBrand = (
    snapshot.platformName || OFFICIAL_COMPANY_GST_DEFAULTS.brandName
  ).trim();
  const rawLegalName = (snapshot.platformLegalName || '').trim();
  const platformLegalName =
    rawLegalName && rawLegalName.toLowerCase() !== platformBrand.toLowerCase()
      ? rawLegalName
      : OFFICIAL_COMPANY_GST_DEFAULTS.tradeName;
  const platformCin = (snapshot.platformCin || '').trim();
  const platformAddress = getPlatformAddress({
    platformAddress: snapshot.platformAddress,
    address: snapshot.platformLocation,
  });
  const platformEmail = snapshot.platformEmail || 'support@hardwarehouse.in';
  const platformPhone = snapshot.platformSupportPhone || '+91 7830831124';
  const platformGstin = getPlatformGstin(null, snapshot.gstState?.gstinNumber);
  const platformPan = getPlatformPan(null, platformGstin);
  const platformStateName =
    (snapshot.platformStateName || snapshot.gstState?.sellerStateName || '').trim() ||
    OFFICIAL_COMPANY_GST_DEFAULTS.stateName;
  const platformStateCode =
    (snapshot.platformStateCode || snapshot.gstState?.sellerStateCode || '').trim() ||
    OFFICIAL_COMPANY_GST_DEFAULTS.stateCode;
  const brandSubtitle =
    platformLegalName.toLowerCase() !== platformBrand.toLowerCase()
      ? `${platformBrand} (${platformLegalName})`
      : `${platformBrand} - B2B Hardware Marketplace`;

  // Ship From: Strictly ONLY Vendor Address & PIN Code (NO vendor name, phone, or GST)
  const rawVendorAddr = (
    snapshot.vendorDetails?.address || platformAddress
  ).trim();
  const vendorPin = extractPincode(
    rawVendorAddr,
    snapshot.vendorDetails?.pickupPincode
  );
  const shipFromDisplay =
    vendorPin && !rawVendorAddr.includes(vendorPin)
      ? `${rawVendorAddr} - ${vendorPin}`
      : rawVendorAddr;

  // ================= 1. HEADER (Centered Title + Top-Right Platform Logo) =================
  drawOfficialHardwareHouseLogo({
    doc,
    x: pageW - margin - 24,
    y: y - 1.5,
    maxW: 24,
    maxH: 15,
    align: 'right',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text('TAX INVOICE', pageW / 2, y + 6.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(brandSubtitle, pageW / 2, y + 11.5, { align: 'center' });

  y += 15;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // ================= 2. METADATA ROW =================
  const midX = margin + contentW * 0.54;
  doc.setFontSize(8.3);
  doc.setTextColor(15, 23, 42);

  doc.setFont('helvetica', 'bold');
  doc.text(`Invoice No: `, margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(snapshot.invoiceNumber, margin + 20, y);

  doc.setFont('helvetica', 'bold');
  doc.text(`Invoice Date: `, midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(snapshot.invoiceDate, midX + 22, y);

  y += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.text(`Sub-Order: `, margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(snapshot.subOrderId, margin + 20, y);

  doc.setFont('helvetica', 'bold');
  doc.text(`Order Placed: `, midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(snapshot.orderDate, midX + 22, y);

  y += 7;

  // ================= 3. BILL FROM / SHIP FROM (LEFT) & BUYER (RIGHT) =================
  const partyStartY = y;
  let leftY = partyStartY;
  let rightY = partyStartY;

  // Left: Bill From (Strictly Hardware House ONLY)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Bill From:', margin, leftY);
  leftY += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  const billFromName =
    platformLegalName.toLowerCase() !== platformBrand.toLowerCase()
      ? `${platformBrand} (${platformLegalName})`
      : platformLegalName;
  const billFromNameLines = doc.splitTextToSize(billFromName, contentW * 0.48);
  doc.text(billFromNameLines, margin, leftY);
  leftY += billFromNameLines.length * 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  const billAddrLines = doc.splitTextToSize(platformAddress, contentW * 0.48);
  doc.text(billAddrLines, margin, leftY);
  leftY += billAddrLines.length * 3.8 + 0.6;

  doc.text(`GSTIN: ${platformGstin}  |  PAN: ${platformPan}`, margin, leftY);
  leftY += 3.8;
  doc.text(
    `State: ${platformStateName} (Code: ${platformStateCode})`,
    margin,
    leftY
  );
  leftY += 3.8;
  if (platformCin) {
    doc.text(`CIN: ${platformCin}`, margin, leftY);
    leftY += 3.8;
  }
  doc.text(`E-Mail: ${platformEmail}`, margin, leftY);
  leftY += 5.2;

  // Left: Ship From (ONLY Vendor Address & PIN — strictly NO vendor name or phone)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  doc.text('Ship From:', margin, leftY);
  leftY += 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  const shipFromLines = doc.splitTextToSize(shipFromDisplay, contentW * 0.48);
  doc.text(shipFromLines, margin, leftY);
  leftY += shipFromLines.length * 3.8;

  // Right: BUYER
  const hideBuyerPhone = Boolean(options?.hideBuyerPhone);
  const buyerDisplayName = (snapshot.customerDetails.name || 'Hardware Buyer').trim();
  const buyerShopName = (snapshot.customerDetails.shopName || '').trim();
  const showDistinctShop =
    Boolean(buyerShopName) &&
    buyerShopName.toLowerCase() !== buyerDisplayName.toLowerCase();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('BUYER:', midX, rightY);
  rightY += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(showDistinctShop ? buyerShopName : buyerDisplayName, midX, rightY);
  rightY += 4.1;

  if (showDistinctShop) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(30, 41, 59);
    doc.text(`Attn: ${buyerDisplayName}`, midX, rightY);
    rightY += 3.9;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  if (snapshot.customerDetails.phone) {
    const displayedBuyerPhone = hideBuyerPhone
      ? maskBuyerPhoneForDocs(snapshot.customerDetails.phone)
      : snapshot.customerDetails.phone;
    if (displayedBuyerPhone) {
      doc.text(`Ph: ${displayedBuyerPhone}`, midX, rightY);
      rightY += 3.9;
    }
  }
  doc.text(
    `GSTIN: ${snapshot.customerDetails.gstin?.trim() || '—'}`,
    midX,
    rightY
  );
  rightY += 3.9;

  const buyerAddrLines = doc.splitTextToSize(
    snapshot.customerDetails.address || 'Address On Record',
    contentW * 0.44
  );
  doc.text(buyerAddrLines, midX, rightY);
  rightY += buyerAddrLines.length * 3.8;

  y = Math.max(leftY, rightY) + 6;

  // ================= 4. ITEMS TABLE (Non-overlapping crisp column geometry) =================
  const colSku = margin;
  const colProd = margin + 25;
  const colHsn = margin + 74;
  const colQty = margin + 99;
  const colRateIncl = margin + 122;
  const colGst = margin + 134;
  const colRateEx = margin + 157;
  const colAmtEx = pageW - margin; // margin + 182

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.55);
  doc.line(margin, y, pageW - margin, y);
  y += 4.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(15, 23, 42);
  doc.text('SKU', colSku, y);
  doc.text('Product', colProd, y);
  doc.text('HSN', colHsn, y);
  doc.text('Qty', colQty, y, { align: 'right' });
  doc.text('Rate (incl. GST)', colRateIncl, y, { align: 'right' });
  doc.text('GST%', colGst, y, { align: 'right' });
  doc.text('Rate (Ex. GST)', colRateEx, y, { align: 'right' });
  doc.text('Amount (Ex. GST)', colAmtEx, y, { align: 'right' });

  y += 2.4;
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);
  y += 4.2;

  const defaultGstPct = Number(snapshot.gstState?.gstPercent || 18);
  const deliveryCharge = gstRound2(snapshot.totals.deliveryCharge || 0);

  // Recompute with the single reusable Reverse-GST Billing Engine for exact IGST vs CGST+SGST, SAC 996812 shipping & Round Off
  const billing = calculateGstBilling({
    side: 'buyer',
    items: (snapshot.items || []).map((item) => {
      const qty = Math.max(1, Number(item.qty || 1));
      const itemGstPct =
        typeof item.gstPercent === 'number' && !Number.isNaN(item.gstPercent)
          ? item.gstPercent
          : defaultGstPct;
      const rateIncl =
        typeof item.rateInclGst === 'number' && item.rateInclGst > 0
          ? item.rateInclGst
          : item.lineTotal && qty > 0
          ? gstRound2(item.lineTotal / qty)
          : gstRound2(item.unitRate * (1 + itemGstPct / 100));
      return {
        productId: item.productId,
        sku: item.sku,
        name: item.productName,
        variantLabel: item.variantLabel,
        hsnCode: item.hsnCode,
        qty,
        rateInclGst: rateIncl,
        gstPercent: itemGstPct,
      };
    }),
    shippingInclGst: deliveryCharge,
    gstEnabled: defaultGstPct > 0,
    defaultGstPercent: defaultGstPct,
    enableRoundOff: true,
    sellerGstin: platformGstin,
    sellerStateCode: snapshot.gstState?.sellerStateCode,
    sellerState: snapshot.gstState?.sellerStateName,
    sellerAddress: platformAddress,
    buyerGstin: snapshot.customerDetails?.gstin?.trim() || undefined,
    buyerStateCode: snapshot.gstState?.buyerStateCode,
    buyerState: snapshot.gstState?.buyerStateName,
    buyerAddress: snapshot.customerDetails?.address,
  });

  const isInterstate = billing.supplyType === 'interstate';

  billing.lines.forEach((line) => {
    const skuLines = doc.splitTextToSize(line.sku || '-', 23);
    const prodLabel = `${line.name}${
      line.variantLabel ? ` (${line.variantLabel})` : ''
    }`;
    const prodLines = doc.splitTextToSize(prodLabel, 47);
    const rowLines = Math.max(skuLines.length, prodLines.length, 1);

    if (y + rowLines * 3.8 > 248) {
      doc.addPage();
      y = 18;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(15, 23, 42);
    doc.text(skuLines.slice(0, 2), colSku, y);
    doc.text(prodLines.slice(0, 2), colProd, y);
    doc.text(line.hsnCode || '-', colHsn, y);
    doc.text(String(line.qty), colQty, y, { align: 'right' });
    doc.text(fmtNum(line.rateInclGst), colRateIncl, y, { align: 'right' });
    doc.text(`${line.gstPercent}%`, colGst, y, { align: 'right' });
    doc.text(fmtNum(line.rateExGst), colRateEx, y, { align: 'right' });
    doc.text(fmtNum(line.amountExGst), colAmtEx, y, { align: 'right' });

    y += Math.max(2, Math.min(2, rowLines)) * 3.7 + 1.8;
  });

  // Shipping charges row inside table (SAC 996812 @ 18% GST — Buyer Invoice ONLY)
  if (billing.shippingLine) {
    const sh = billing.shippingLine;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('—', colSku, y);
    doc.text('Shipping charges', colProd, y);
    doc.text(SHIPPING_SAC_CODE, colHsn, y);
    doc.text('1', colQty, y, { align: 'right' });
    doc.text(fmtNum(sh.rateInclGst), colRateIncl, y, { align: 'right' });
    doc.text(`${SHIPPING_GST_PERCENT}%`, colGst, y, { align: 'right' });
    doc.text(fmtNum(sh.rateExGst), colRateEx, y, { align: 'right' });
    doc.text(fmtNum(sh.amountExGst), colAmtEx, y, { align: 'right' });
    y += 5.2;
  }

  // Bottom table divider
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(margin, y, pageW - margin, y);
  y += 5.2;

  // ================= 5. RIGHT-ALIGNED TOTALS BLOCK =================
  const totLabelX = margin + contentW * 0.56;
  const grandTotal = billing.grandTotal;
  const roundOff = billing.roundOff;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  doc.text('Sub-total (excl. GST):', totLabelX, y);
  doc.text(fmtNum(billing.subTotalExclGst), pageW - margin, y, {
    align: 'right',
  });
  y += 4.6;

  if (billing.gstEnabled) {
    if (isInterstate) {
      doc.text('IGST:', totLabelX, y);
      doc.text(fmtNum(billing.igstTotal), pageW - margin, y, {
        align: 'right',
      });
      y += 4.6;
    } else {
      doc.text('CGST:', totLabelX, y);
      doc.text(fmtNum(billing.cgstTotal), pageW - margin, y, {
        align: 'right',
      });
      y += 4.4;
      doc.text('SGST:', totLabelX, y);
      doc.text(fmtNum(billing.sgstTotal), pageW - margin, y, {
        align: 'right',
      });
      y += 4.6;
    }
  }

  if (Math.abs(roundOff) >= 0.01) {
    doc.setDrawColor(180, 188, 198);
    doc.setLineWidth(0.25);
    doc.line(totLabelX, y - 2.6, pageW - margin, y - 2.6);
    doc.text('Round off:', totLabelX, y + 1.5);
    doc.text(
      `${roundOff < 0 ? '-' : '+'}${fmtNum(Math.abs(roundOff))}`,
      pageW - margin,
      y + 1.5,
      { align: 'right' }
    );
    y += 6;
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(totLabelX, y - 2.2, pageW - margin, y - 2.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Total (INR):', totLabelX, y + 2.4);
  doc.text(fmtNum(grandTotal), pageW - margin, y + 2.4, { align: 'right' });
  y += 6.8;

  // Compact Partial COD / Advance payment clarity strip
  const advPaid = gstRound2(snapshot.totals.advancePaidOnline || 0);
  const codDue =
    snapshot.totals.codBalancePayable <= 0
      ? 0
      : gstRound2(Math.max(0, grandTotal - advPaid));
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Less: Advance Paid Online: ${fmtRs(advPaid)}   |   COD Balance Due: ${fmtRs(codDue)}`,
    pageW - margin,
    y,
    { align: 'right' }
  );
  y += 7;

  // ================= 6. HSN/SAC SUMMARY TABLE (Auto IGST vs CGST+SGST) =================
  if (y > 240) {
    doc.addPage();
    y = 18;
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 4.5;

  if (isInterstate) {
    const hCol1 = margin;
    const hCol2 = margin + 62;
    const hCol3 = margin + 96;
    const hCol4 = margin + 136;
    const hCol5 = pageW - margin;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text('HSN/SAC', hCol1, y);
    doc.text('Taxable Value', hCol2, y, { align: 'right' });
    doc.text('IGST%', hCol3, y, { align: 'right' });
    doc.text('IGST Amt', hCol4, y, { align: 'right' });
    doc.text('Total Tax', hCol5, y, { align: 'right' });

    y += 2.2;
    doc.setLineWidth(0.35);
    doc.line(margin, y, pageW - margin, y);
    y += 4.3;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    billing.hsnSummary.forEach((grp) => {
      doc.text(grp.hsnCode, hCol1, y);
      doc.text(fmtNum(grp.taxableValue), hCol2, y, { align: 'right' });
      doc.text(`${grp.igstPercent}%`, hCol3, y, { align: 'right' });
      doc.text(fmtNum(grp.igstAmt), hCol4, y, { align: 'right' });
      doc.text(fmtNum(grp.totalTax), hCol5, y, { align: 'right' });
      y += 4.4;
    });

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(margin, y - 2, pageW - margin, y - 2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Total', hCol1, y + 2);
    doc.text(fmtNum(billing.subTotalExclGst), hCol2, y + 2, { align: 'right' });
    doc.text(fmtNum(billing.igstTotal), hCol4, y + 2, { align: 'right' });
    doc.text(fmtNum(billing.totalTaxAmt), hCol5, y + 2, { align: 'right' });
  } else {
    const hCol1 = margin;
    const hCol2 = margin + 48;
    const hCol3 = margin + 72;
    const hCol4 = margin + 98;
    const hCol5 = margin + 122;
    const hCol6 = margin + 148;
    const hCol7 = pageW - margin;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('HSN/SAC', hCol1, y);
    doc.text('Taxable Value', hCol2, y, { align: 'right' });
    doc.text('CGST%', hCol3, y, { align: 'right' });
    doc.text('CGST Amt', hCol4, y, { align: 'right' });
    doc.text('SGST%', hCol5, y, { align: 'right' });
    doc.text('SGST Amt', hCol6, y, { align: 'right' });
    doc.text('Total Tax', hCol7, y, { align: 'right' });

    y += 2.2;
    doc.setLineWidth(0.35);
    doc.line(margin, y, pageW - margin, y);
    y += 4.3;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    billing.hsnSummary.forEach((grp) => {
      doc.text(grp.hsnCode, hCol1, y);
      doc.text(fmtNum(grp.taxableValue), hCol2, y, { align: 'right' });
      doc.text(`${grp.cgstPercent}%`, hCol3, y, { align: 'right' });
      doc.text(fmtNum(grp.cgstAmt), hCol4, y, { align: 'right' });
      doc.text(`${grp.sgstPercent}%`, hCol5, y, { align: 'right' });
      doc.text(fmtNum(grp.sgstAmt), hCol6, y, { align: 'right' });
      doc.text(fmtNum(grp.totalTax), hCol7, y, { align: 'right' });
      y += 4.4;
    });

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(margin, y - 2, pageW - margin, y - 2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text('Total', hCol1, y + 2);
    doc.text(fmtNum(billing.subTotalExclGst), hCol2, y + 2, { align: 'right' });
    doc.text(fmtNum(billing.cgstTotal), hCol4, y + 2, { align: 'right' });
    doc.text(fmtNum(billing.sgstTotal), hCol6, y + 2, { align: 'right' });
    doc.text(fmtNum(billing.totalTaxAmt), hCol7, y + 2, { align: 'right' });
  }

  y += 4.4;
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  // ================= 7. FOOTER NOTES =================
  if (y > 256) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    '• This is a computer-generated invoice. No signature required.',
    margin,
    y
  );
  y += 3.8;
  doc.text('• All amounts are in INR (Rs.).', margin, y);
  y += 3.8;
  doc.text(
    isInterstate
      ? `• Interstate supply (${billing.sellerStateName} to ${billing.buyerStateName}) - IGST applicable.`
      : `• Intrastate supply (${billing.sellerStateName}) - CGST + SGST applicable.`,
    margin,
    y
  );
  y += 3.8;
  const amountWordsLines = doc.splitTextToSize(
    `• Amount in Words: ${numberToIndianRupeesWords(grandTotal)}`,
    contentW
  );
  doc.text(amountWordsLines, margin, y);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, 281, pageW - margin, 281);
  doc.setFontSize(7.4);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `For ${platformLegalName} (${platformBrand})  |  ${platformEmail}  |  ${platformPhone}`,
    pageW - margin,
    285.5,
    { align: 'right' }
  );
}

export async function generateInvoicePDF(
  snapshot: InvoiceSnapshot,
  fileNameOverride?: string,
  options?: { hideBuyerPhone?: boolean }
): Promise<void> {
  const cleanInvoiceNo = String(snapshot?.invoiceNumber || '').trim();
  if (!cleanInvoiceNo) {
    throw new Error(
      'Tax Invoice is pending — GST Tax Invoice will be generated once stock is confirmed & AWB is booked.'
    );
  }
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  renderBuyerInvoicePageOnDoc(doc, snapshot, options);

  const safeFileName =
    fileNameOverride ||
    `${cleanInvoiceNo.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
  savePdfDocSafe(doc, safeFileName);
}

/**
 * Combines multiple confirmed Buyer Tax Invoices into a single multi-page A4 PDF
 * (1 invoice per page, reusing the exact existing single-bill renderer untouched)
 * for one-click Monthly Bulk Download or Print.
 */
export async function generateBulkBuyerInvoicesPDF(params: {
  snapshots: InvoiceSnapshot[];
  fileName: string;
  mode: 'download' | 'print';
  hideBuyerPhone?: boolean;
}): Promise<{ count: number; openedPrintWindow: boolean }> {
  const { snapshots, fileName, mode, hideBuyerPhone } = params;
  if (!Array.isArray(snapshots) || snapshots.length === 0) {
    return { count: 0, openedPrintWindow: false };
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  for (let i = 0; i < snapshots.length; i++) {
    if (i > 0) {
      doc.addPage('a4', 'portrait');
    }
    renderBuyerInvoicePageOnDoc(doc, snapshots[i], { hideBuyerPhone });
    // Keep browser responsive while rendering large monthly batches
    if (i > 0 && i % 10 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  const safeName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;

  if (mode === 'download') {
    savePdfDocSafe(doc, safeName);
    return { count: snapshots.length, openedPrintWindow: false };
  }

  // Print mode: embed PDF autoPrint action & open in clean print-ready browser window
  doc.autoPrint();
  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);

  let openedPrintWindow = false;
  try {
    const printWin = window.open(blobUrl, '_blank');
    if (printWin) {
      openedPrintWindow = true;
      try {
        printWin.focus();
      } catch {
        // Ignore cross-origin PDF viewer focus restriction
      }
    }
  } catch {
    openedPrintWindow = false;
  }

  if (!openedPrintWindow) {
    // Fallback when popup blocker or embedded iframe prevents window.open
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = blobUrl;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        savePdfDocSafe(doc, safeName);
      }
    };
    window.setTimeout(() => {
      try {
        document.body.removeChild(iframe);
      } catch {
        // ignore cleanup error
      }
    }, 120000);
  }

  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 120000);

  return { count: snapshots.length, openedPrintWindow };
}

// =========================================================================
// DOCUMENT B: AWB / SHIPPING LABEL PDF (Outer Box Label)
// Strictly matches reference `awb_5b5642e3.pdf`:
// - Header: Hardware House Logo + Dynamic Assigned Courier Partner Logo
// - AWB Barcode + PIN + COD/PREPAID code
// - Ship To: Buyer Name, Address, PIN ONLY (STRICTLY HIDE Buyer Phone)
// - Payment Box: Remaining COD Amount & Total Order Amount
// - Seller: Strictly Hardware House
// - Anti-Fraud Product Privacy: Prints ONLY generic "Hardware" row
// - Bottom: Sub-Order ID Barcode + Return Address (ONLY Vendor Address & PIN)
// =========================================================================
export async function generateAwbShippingLabelPDF(params: {
  subOrder: VendorSubOrder;
  masterOrder?: Order | null;
  settings: StoreSettings;
  courierPartners?: CourierPartner[];
  hideBuyerPhone?: boolean;
}): Promise<void> {
  const { subOrder, masterOrder, settings, courierPartners } = params;
  const isUnconfirmed =
    !subOrder.stockConfirmed &&
    (subOrder.status === 'New Order' || !subOrder.status);
  const assignedAwb = (
    subOrder.awbNumber ||
    subOrder.awbCode ||
    masterOrder?.awbNumber ||
    ''
  ).trim();
  if (isUnconfirmed || !assignedAwb) {
    throw new Error(
      'AWB Shipping Label is locked until stock is confirmed & AWB is generated.'
    );
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const brandName = getPlatformBrandName(settings);
  const platformAddress = getPlatformAddress(settings);
  const courierBrand = resolveCourierBranding(subOrder, courierPartners, {
    masterOrder,
    settings,
  });
  const courierName = courierBrand.courierName;
  const courierCode = courierBrand.courierCode.toUpperCase();
  const courierLogoUrl = courierBrand.courierLogoUrl;

  const awbNumber = assignedAwb;

  const buyerShop = (
    masterOrder?.customerShopName ||
    subOrder.customerShopName ||
    subOrder.invoiceSnapshot?.customerDetails?.shopName ||
    ''
  ).trim();
  const buyerPerson = (
    masterOrder?.customerName ||
    subOrder.customerName ||
    'VERIFIED BUYER'
  ).trim();
  const buyerName =
    buyerShop && buyerShop.toLowerCase() !== buyerPerson.toLowerCase()
      ? `${buyerShop} (${buyerPerson})`
      : buyerPerson;
  const buyerPhoneRaw = (
    masterOrder?.customerPhone ||
    masterOrder?.phone ||
    subOrder.customerPhone ||
    ''
  ).trim();
  const buyerAddress = (
    masterOrder?.customerAddress ||
    masterOrder?.address ||
    subOrder.customerAddress ||
    'Delivery Address On Record'
  ).trim();
  const buyerPin =
    extractPincode(buyerAddress, masterOrder?.customerPincode) || '------';

  // Return Address: Strictly ONLY Vendor Address & PIN Code (NO vendor name or phone)
  const rawReturnAddr = (
    subOrder.vendorAddress || platformAddress
  ).trim();
  const returnPin = extractPincode(
    rawReturnAddr,
    subOrder.vendorPickupPincode || subOrder.vendorPincode
  );
  const cleanReturnAddress =
    returnPin && !rawReturnAddr.includes(returnPin)
      ? `${rawReturnAddr} - ${returnPin}`
      : rawReturnAddr;

  // Recalculate available items total via Reverse-GST Billing Engine
  const awbBilling = calculateGstBilling({
    side: 'buyer',
    items: mapOrderItemsToGstInputs(
      subOrder.items || [],
      'buyer',
      Number(settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18)
    ),
    shippingInclGst: subOrder.deliveryCharge || 0,
    gstEnabled: true,
    defaultGstPercent: Number(
      settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18
    ),
    enableRoundOff: true,
    sellerGstin: settings.gstSettings?.gstinNumber,
    sellerAddress: platformAddress,
    buyerAddress,
  });

  const grandTotal =
    awbBilling.lines.length > 0
      ? awbBilling.grandTotal
      : round2(subOrder.grandTotal || 0);
  const advPaid = round2(subOrder.advanceAllocated ?? subOrder.advancePaid ?? 0);
  const isPrepaid =
    subOrder.paymentModeCode === 'PREPAID' ||
    masterOrder?.paymentMode === 'Prepaid' ||
    (subOrder.codPayable ?? subOrder.codBalanceToCollect ?? 0) <= 0;
  const codDue = isPrepaid
    ? 0
    : round2(
        subOrder.codPayable !== undefined
          ? Math.max(0, subOrder.codPayable)
          : Math.max(0, grandTotal - advPaid)
      );
  const routingDisplay =
    (subOrder.routingCode || '').trim() ||
    (isPrepaid
      ? `${courierBrand.shortPrefix}/PREPAID`
      : `${courierBrand.shortPrefix}/COD`);

  const courierLogo = await loadImageForPdf(courierLogoUrl);

  // Crisp bordered thermal box centered on A4 (116mm wide x 176mm tall — razor-sharp, zero overlap)
  const boxW = 116;
  const boxX = (210 - boxW) / 2;
  let y = 14;
  const startY = y;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.5);

  // ---------- ROW 1: Hardware House Logo (Left) | Dynamic Courier Partner Logo (Right) ----------
  const row1H = 22;
  const midHeaderX = boxX + boxW * 0.5;
  doc.rect(boxX, y, boxW, row1H);
  doc.line(midHeaderX, y, midHeaderX, y + row1H);

  drawOfficialHardwareHouseLogo({
    doc,
    x: boxX + 3,
    y: y + 1.5,
    maxW: boxW * 0.5 - 6,
    maxH: row1H - 3,
    align: 'center',
  });

  drawFittedImageOrBadge({
    doc,
    asset: courierLogo,
    fallbackText: courierBrand.badgeText,
    subText:
      courierCode !== courierName.toUpperCase() ? courierCode : undefined,
    x: midHeaderX + 4,
    y: y + 3,
    maxW: boxW * 0.5 - 8,
    maxH: row1H - 6,
    align: 'center',
    accentColor: [15, 23, 42],
    framedFallback: true,
  });

  y += row1H;

  // ---------- ROW 2: AWB Barcode + PIN Code + Routing Code ----------
  const row2H = 34;
  doc.rect(boxX, y, boxW, row2H);
  drawCrispBarcode(doc, boxX + 14, y + 4, boxW - 28, 17, awbNumber);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(buyerPin, boxX + 3.5, y + row2H - 2.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(0, 0, 0);
  doc.text(routingDisplay, boxX + boxW - 3.5, y + row2H - 2.5, {
    align: 'right',
  });

  y += row2H;

  // ---------- ROW 3: Shipping Address (Left, NO BUYER PHONE) | Payment Box (Right) ----------
  const row3H = 36;
  const splitPayX = boxX + boxW * 0.67;
  doc.rect(boxX, y, boxW, row3H);
  doc.line(splitPayX, y, splitPayX, y + row3H);

  // Left: Ship To (Buyer Name, BLANK Phone: line, Address, PIN ONLY — Buyer Phone STRICTLY HIDDEN)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text('Shipping Address:', boxX + 3, y + 4.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(0, 0, 0);
  const nameClip = doc.splitTextToSize(buyerName.toUpperCase(), boxW * 0.67 - 6);
  doc.text(nameClip.slice(0, 2), boxX + 3, y + 9.6);

  const phoneLineY = y + (nameClip.length > 1 ? 16.5 : 13.8);
  // Strict AWB Privacy: ALWAYS print "Phone:" label left BLANK — NEVER print buyer phone number
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text('Phone:', boxX + 3, phoneLineY);
  const addrStartY = phoneLineY + 4.1;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(30, 41, 59);
  const addrLines = doc.splitTextToSize(buyerAddress, boxW * 0.67 - 6);
  doc.text(addrLines.slice(0, 3), boxX + 3, addrStartY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(0, 0, 0);
  doc.text(`PIN: ${buyerPin}`, boxX + 3, y + row3H - 2.8);

  // Right: Payment Box (COD / Prepaid + Remaining COD Amount + Total Order Amount)
  const payCenterX = splitPayX + (boxW - boxW * 0.67) / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(71, 85, 105);
  doc.text(isPrepaid ? 'PREPAID' : 'COD', payCenterX, y + 11, {
    align: 'center',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(0, 0, 0);
  doc.text(
    isPrepaid ? 'Rs. 0.00' : fmtRs(codDue),
    payCenterX,
    y + 19,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Order Total: ${fmtRs(grandTotal)}`,
    payCenterX,
    y + 26.5,
    { align: 'center' }
  );
  if ((subOrder.numBoxes || 1) > 1) {
    doc.setFont('helvetica', 'bold');
    doc.text(`Boxes: ${subOrder.numBoxes}`, payCenterX, y + 31.5, {
      align: 'center',
    });
  }

  y += row3H;

  // ---------- ROW 4: Seller Band (Strictly Hardware House + Dynamic Legal Name) ----------
  const legalName = getPlatformLegalName(settings);
  const sellerGstin = getPlatformGstin(settings);
  const sellerLabel =
    legalName.toLowerCase() !== brandName.toLowerCase()
      ? `Seller: ${brandName} (${legalName}) | GSTIN: ${sellerGstin}`
      : `Seller: ${brandName} | GSTIN: ${sellerGstin}`;
  const row4H = 14;
  doc.rect(boxX, y, boxW, row4H);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(0, 0, 0);
  doc.text(sellerLabel, boxX + 3, y + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  const sellerAddrClip = doc.splitTextToSize(
    `Address: ${platformAddress}`,
    boxW - 6
  );
  doc.text(sellerAddrClip.slice(0, 2), boxX + 3, y + 9.5);

  y += row4H;

  // ---------- ROW 5: Anti-Fraud Product Privacy Table (Prints ONLY "Hardware") ----------
  const tblHeaderH = 7.5;
  const tblBodyH = 17;
  const tblTotalH = 8.5;
  const colPriceX = boxX + boxW * 0.6;
  const colTotalX = boxX + boxW * 0.8;

  // Header
  doc.rect(boxX, y, boxW, tblHeaderH);
  doc.line(colPriceX, y, colPriceX, y + tblHeaderH + tblBodyH + tblTotalH);
  doc.line(colTotalX, y, colTotalX, y + tblHeaderH + tblBodyH + tblTotalH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);
  doc.text('Product', boxX + 3, y + 5);
  doc.text('Price', colPriceX + (colTotalX - colPriceX) / 2, y + 5, {
    align: 'center',
  });
  doc.text('Total', colTotalX + (boxX + boxW - colTotalX) / 2, y + 5, {
    align: 'center',
  });

  y += tblHeaderH;

  // Single Anti-Fraud Row: Strictly generic text "Hardware"
  doc.rect(boxX, y, boxW, tblBodyH);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Hardware', boxX + 3, y + 9.5);
  doc.text(fmtRs(grandTotal), colPriceX + (colTotalX - colPriceX) / 2, y + 9.5, {
    align: 'center',
  });
  doc.text(
    fmtRs(grandTotal),
    colTotalX + (boxX + boxW - colTotalX) / 2,
    y + 9.5,
    { align: 'center' }
  );

  y += tblBodyH;

  // Total Row
  doc.rect(boxX, y, boxW, tblTotalH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(0, 0, 0);
  doc.text('Total', boxX + 3, y + 5.7);
  doc.text(fmtRs(grandTotal), colPriceX + (colTotalX - colPriceX) / 2, y + 5.7, {
    align: 'center',
  });
  doc.text(
    fmtRs(grandTotal),
    colTotalX + (boxX + boxW - colTotalX) / 2,
    y + 5.7,
    { align: 'center' }
  );

  y += tblTotalH;

  // ---------- ROW 6: Sub-Order Barcode (Left) | Return Address ONLY Vendor Address & PIN (Right) ----------
  const row6H = 26;
  const splitRetX = boxX + boxW * 0.56;
  doc.rect(boxX, y, boxW, row6H);
  doc.line(splitRetX, y, splitRetX, y + row6H);

  drawCrispBarcode(
    doc,
    boxX + 4,
    y + 4.5,
    boxW * 0.56 - 8,
    13.5,
    subOrder.subOrderId
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(0, 0, 0);
  doc.text('Return Address:', splitRetX + 2.5, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(30, 41, 59);
  const retLines = doc.splitTextToSize(
    cleanReturnAddress,
    boxW - boxW * 0.56 - 5
  );
  doc.text(retLines.slice(0, 4), splitRetX + 2.5, y + 9.8);

  // Outer crisp border reinforcement
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.65);
  doc.rect(boxX, startY, boxW, y + row6H - startY);

  const safeFileName = `AWB-Label-${subOrder.subOrderId.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
  savePdfDocSafe(doc, safeFileName);
}

// =========================================================================
// MODE-AWARE DISPATCH SLIP WRAPPER (Calls Document B for courier_label mode
// and generates strict Hub Pickup / Self-Transport slips for Modes 1 & 3)
// =========================================================================
export async function generateVendorDispatchSlipPDF(params: {
  mode: VendorDispatchMode;
  subOrder: VendorSubOrder;
  masterOrder?: Order | null;
  settings: StoreSettings;
}): Promise<void> {
  const { mode, subOrder, masterOrder, settings } = params;

  if (mode === 'courier_label') {
    await generateAwbShippingLabelPDF({
      subOrder,
      masterOrder,
      settings,
      courierPartners: settings.courierPartners,
    });
    return;
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 12;

  const brandName = getPlatformBrandName(settings);
  const platformAddress = getPlatformAddress(settings);
  const platformSupportPhone = getPlatformSupportPhone(settings);

  const buyerName =
    masterOrder?.customerName || subOrder.customerName || 'Verified Buyer';
  const buyerAddress =
    masterOrder?.customerAddress ||
    masterOrder?.address ||
    subOrder.customerAddress ||
    'Address On Record';
  const orderDate = formatInvoiceDateTime(
    subOrder.createdAt || masterOrder?.createdAt
  );
  const availableItems = (subOrder.items || []).filter((it) =>
    isInvoiceItemAvailable(it)
  );
  const totalUnits = availableItems.reduce(
    (sum, i) => sum + Number(i.qty || i.quantity || 1),
    0
  );

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.rect(margin, y, contentW, 273);

  // Header
  drawOfficialHardwareHouseLogo({
    doc,
    x: margin + 3,
    y: y + 1.5,
    maxW: 26,
    maxH: 14.5,
    align: 'left',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(
    mode === 'hub_pickup' ? 'HUB PACKING SLIP' : 'TRANSPORT DISPATCH SLIP',
    pageW - margin - 4,
    y + 9,
    { align: 'right' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    mode === 'hub_pickup'
      ? 'Mode 1: Admin / Hub Pickup (Strict Privacy — Zero Buyer Details)'
      : 'Mode 3: Vendor Self-Transport (Masked Buyer Phone)',
    pageW - margin - 4,
    y + 14,
    { align: 'right' }
  );

  y += 19;
  doc.line(margin, y, pageW - margin, y);

  // Sub-Order & Barcode Band
  const bandH = 22;
  doc.line(margin, y + bandH, pageW - margin, y + bandH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Sub-Order: ${subOrder.subOrderId}`, margin + 4, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(
    `Master Order: ${subOrder.masterOrderId}  |  Boxes: ${subOrder.numBoxes || 1}  |  Date: ${orderDate}`,
    margin + 4,
    y + 13
  );
  doc.text(`Vendor Code: ${subOrder.vendorCode}`, margin + 4, y + 18.5);
  drawCrispBarcode(doc, pageW - margin - 58, y + 3.5, 54, 12, subOrder.subOrderId);
  y += bandH;

  // Routing block
  if (mode === 'hub_pickup') {
    const boxH = 25;
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, boxH, 'F');
    doc.line(margin, y + boxH, pageW - margin, y + boxH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text('DISPATCH TO (HUB PICKUP — ZERO BUYER INFO):', margin + 4, y + 6);
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `${brandName} (${getPlatformLegalName(settings)}) Pickup Hub`,
      margin + 4,
      y + 12
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.text(
      `${platformAddress}  |  GSTIN: ${getPlatformGstin(settings)}  |  Hub Support: ${platformSupportPhone}`,
      margin + 4,
      y + 18.5
    );
    y += boxH;
  } else {
    const boxH = 34;
    doc.setFillColor(255, 251, 235);
    doc.rect(margin, y, contentW, boxH, 'F');
    doc.line(margin, y + boxH, pageW - margin, y + boxH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(120, 53, 15);
    doc.text('DELIVER TO (TRANSPORT / BILTY CONSIGNEE):', margin + 4, y + 6);
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(buyerName, margin + 4, y + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    const addrLines = doc.splitTextToSize(buyerAddress, contentW - 8);
    doc.text(addrLines.slice(0, 2), margin + 4, y + 17.5);
    doc.setFont('helvetica', 'bold');
    doc.text(
      `Buyer Contact (Via Platform): ${platformSupportPhone}`,
      margin + 4,
      y + 29.5
    );
    y += boxH;
  }

  // Confirmed Available Items Manifest
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentW, 8, 'F');
  doc.line(margin, y + 8, pageW - margin, y + 8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('Sr', margin + 3, y + 5.2);
  doc.text('Product & Variant', margin + 12, y + 5.2);
  doc.text('HSN', margin + 130, y + 5.2);
  doc.text('Qty', pageW - margin - 4, y + 5.2, { align: 'right' });
  y += 8;

  availableItems.forEach((item, idx) => {
    const hsn = String(item.hsnCode || item.hsn_code || '').trim() || '-';
    const qty = Number(item.qty || item.quantity || 1);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(String(idx + 1), margin + 3, y + 4.8);
    doc.text(
      doc.splitTextToSize(item.productName || item.name || 'Item', 110)[0] || '',
      margin + 12,
      y + 4.8
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${item.variantLabel || item.unit || 'Standard'}${item.sku ? ` · ${item.sku}` : ''}`,
      margin + 12,
      y + 8.8
    );
    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(hsn, margin + 130, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.text(`${qty} ${item.unit || 'pcs'}`, pageW - margin - 4, y + 6, {
      align: 'right',
    });
    y += 11;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
  });

  doc.setDrawColor(15, 23, 42);
  doc.line(margin, y, pageW - margin, y);
  y += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(
    `Confirmed SKUs: ${availableItems.length}  |  Total Units: ${totalUnits}  |  Boxes: ${subOrder.numBoxes || 1}`,
    margin + 4,
    y
  );

  const prefix =
    mode === 'hub_pickup' ? 'Hub-Packing-Slip' : 'Transport-Dispatch-Slip';
  savePdfDocSafe(
    doc,
    `${prefix}-${subOrder.subOrderId.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`
  );
}

// =========================================================================
// DOCUMENT C: PICKUP CHALLAN PDF (STRICTLY Vendor Panel & Admin Panel ONLY
// — NEVER visible to Buyers)
// Matches reference `picup_challan_1473e288.pdf`:
// - Header: Hardware House Logo + Dynamic Courier Logo + "PICKUP CHALLAN" +
//   "To be filled by Courier Pickup Executive (Kept by Seller as proof of pickup)"
// - Meta: Order ID, Dynamic Courier Name, No. of Boxes (editable), Date, AWB
// - Pickup From (Seller): Vendor Name & Address
// - Deliver To (Buyer): Buyer Name, Address & MASKED Mobile (XXXXXX1234)
// - Table: Available items, SKU, Qty, Amount + Shipping Charges + Round Off + Total
// - Footer "PICKUP ACKNOWLEDGEMENT" printable fill-in & signature boxes
// =========================================================================
export async function generatePickupChallanPDF(params: {
  subOrder: VendorSubOrder;
  masterOrder?: Order | null;
  settings: StoreSettings;
  mode?: VendorDispatchMode;
  numBoxes?: number;
  priceMode?: 'vendor' | 'selling';
  courierPartners?: CourierPartner[];
  hideBuyerPhone?: boolean;
}): Promise<void> {
  const {
    subOrder,
    masterOrder,
    settings,
    numBoxes,
    priceMode = 'selling',
    courierPartners,
  } = params;
  const isUnconfirmed =
    !subOrder.stockConfirmed &&
    (subOrder.status === 'New Order' || !subOrder.status);
  const assignedAwb = (
    subOrder.awbNumber ||
    subOrder.awbCode ||
    masterOrder?.awbNumber ||
    ''
  ).trim();
  if (isUnconfirmed || !assignedAwb) {
    throw new Error(
      'Pickup Challan is locked until stock is confirmed, AWB is generated, and shipment is marked Ready for Pickup.'
    );
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 12;

  const brandName = getPlatformBrandName(settings);
  const courierBrand = resolveCourierBranding(subOrder, courierPartners, {
    masterOrder,
    settings,
  });
  const courierName = courierBrand.courierName;
  const courierCode = courierBrand.courierCode.toUpperCase();
  const courierLogoUrl = courierBrand.courierLogoUrl;
  const awbNumber = assignedAwb;
  const orderDateOnly = formatInvoiceDateOnly(
    subOrder.dispatchedAt ||
      subOrder.stockConfirmedAt ||
      subOrder.createdAt ||
      masterOrder?.createdAt
  );
  const resolvedBoxes = Math.max(
    1,
    Math.round(numBoxes ?? subOrder.numBoxes ?? masterOrder?.numBoxes ?? 1)
  );

  const courierLogo = await loadImageForPdf(courierLogoUrl);

  // ================= 1. HEADER =================
  // Top-left: Dynamic Assigned Courier Partner Logo (or subtle badge)
  drawFittedImageOrBadge({
    doc,
    asset: courierLogo,
    fallbackText: courierName,
    subText: courierCode !== courierName.toUpperCase() ? courierCode : undefined,
    x: margin,
    y: y - 1,
    maxW: 34,
    maxH: 13,
    align: 'left',
    accentColor: [15, 23, 42],
    framedFallback: true,
  });

  // Top-right: Hardware House Logo
  drawOfficialHardwareHouseLogo({
    doc,
    x: pageW - margin - 24,
    y: y - 1.5,
    maxW: 24,
    maxH: 15,
    align: 'right',
  });

  // Center title & exact subtitle
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PICKUP CHALLAN', pageW / 2, y + 6.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'To be filled by courier pickup executive and kept by seller as proof of pickup',
    pageW / 2,
    y + 11.8,
    { align: 'center' }
  );

  y += 15.5;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // ================= 2. META ROW =================
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);

  doc.setFont('helvetica', 'bold');
  doc.text('Order ID: ', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(subOrder.subOrderId, margin + 15.5, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Courier: ', margin + 66, y);
  doc.setFont('helvetica', 'normal');
  doc.text(courierName.toUpperCase(), margin + 80.5, y);

  doc.setFont('helvetica', 'bold');
  doc.text('No. of Boxes: ', margin + 126, y);
  doc.setFont('helvetica', 'normal');
  doc.text(String(resolvedBoxes), margin + 148, y);

  y += 4.6;
  doc.setFont('helvetica', 'bold');
  doc.text('Date: ', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(orderDateOnly, margin + 10, y);

  y += 4.6;
  doc.setFont('helvetica', 'bold');
  doc.text('AWB: ', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(awbNumber, margin + 10, y);

  y += 7;

  // ================= 3. PICKUP FROM (SELLER) & SHIP TO (BUYER — MASKED PHONE) =================
  const midX = margin + contentW * 0.52;
  const partyY = y;
  let leftY = partyY;
  let rightY = partyY;

  // Left: PICKUP FROM (Seller)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PICKUP FROM (Seller):', margin, leftY);
  leftY += 4.3;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text((subOrder.vendorName || 'Registered Seller').toUpperCase(), margin, leftY);
  leftY += 4.1;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  const vAddr = subOrder.vendorAddress || 'Registered Pickup Address';
  const vPin = extractPincode(vAddr, subOrder.vendorPickupPincode);
  const vAddrFull = vPin && !vAddr.includes(vPin) ? `${vAddr} - ${vPin}` : vAddr;
  const vAddrLines = doc.splitTextToSize(vAddrFull, contentW * 0.46);
  doc.text(vAddrLines, margin, leftY);
  leftY += vAddrLines.length * 3.8;

  // Right: SHIP TO (Buyer) — STRICTLY HIDE buyer phone for Vendors; show full phone for Super Admin
  const buyerPerson =
    masterOrder?.customerName || subOrder.customerName || 'Verified Buyer';
  const buyerShop = (
    masterOrder?.customerShopName ||
    subOrder.customerShopName ||
    subOrder.invoiceSnapshot?.customerDetails?.shopName ||
    ''
  ).trim();
  const showDistinctChallanShop =
    Boolean(buyerShop) &&
    buyerShop.toLowerCase() !== buyerPerson.trim().toLowerCase();
  const buyerGstin = (
    subOrder.buyerGstin ||
    masterOrder?.buyerGstin ||
    subOrder.invoiceSnapshot?.customerDetails?.gstin ||
    ''
  ).trim();
  const buyerPhoneRaw = (
    masterOrder?.customerPhone ||
    masterOrder?.phone ||
    subOrder.customerPhone ||
    ''
  ).trim();
  const buyerAddr =
    masterOrder?.customerAddress ||
    masterOrder?.address ||
    subOrder.customerAddress ||
    'Delivery Address On Record';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('SHIP TO (Buyer):', midX, rightY);
  rightY += 4.3;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(showDistinctChallanShop ? buyerShop : buyerPerson, midX, rightY);
  rightY += 4.1;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  if (showDistinctChallanShop) {
    doc.text(`Attn: ${buyerPerson}`, midX, rightY);
    rightY += 3.9;
  }
  const maskedChallanPhone = maskBuyerPhoneForDocs(buyerPhoneRaw);
  if (maskedChallanPhone) {
    doc.text(maskedChallanPhone, midX, rightY);
    rightY += 4;
  }
  if (buyerGstin) {
    doc.text(`GSTIN: ${buyerGstin}`, midX, rightY);
    rightY += 3.9;
  }

  const bAddrLines = doc.splitTextToSize(buyerAddr, contentW * 0.46);
  doc.text(bAddrLines, midX, rightY);
  rightY += bAddrLines.length * 3.8;

  y = Math.max(leftY, rightY) + 6;

  // ================= 4. ITEMS TABLE (Available items ONLY) =================
  const availableItems = (subOrder.items || []).filter((it) =>
    isInvoiceItemAvailable(it)
  );

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.45);
  doc.line(margin, y, pageW - margin, y);
  y += 4.8;

  const cSr = margin;
  const cName = margin + 12;
  const cSku = margin + 104;
  const cQty = margin + 150;
  const cAmt = pageW - margin;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('S.No.', cSr, y);
  doc.text('Item Name', cName, y);
  doc.text('SKU', cSku, y);
  doc.text('Qty', cQty, y, { align: 'right' });
  doc.text('Amount', cAmt, y, { align: 'right' });

  y += 2.2;
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageW - margin, y);
  y += 4.6;

  const challanBilling = calculateGstBilling({
    side: priceMode === 'selling' ? 'buyer' : 'vendor',
    items: mapOrderItemsToGstInputs(
      subOrder.items || [],
      priceMode === 'selling' ? 'buyer' : 'vendor',
      Number(settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18)
    ),
    shippingInclGst: priceMode === 'selling' ? subOrder.deliveryCharge || 0 : 0,
    gstEnabled: true,
    defaultGstPercent: Number(
      settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18
    ),
    enableRoundOff: priceMode === 'selling',
    sellerGstin: settings.gstSettings?.gstinNumber,
    sellerAddress: getPlatformAddress(settings),
    buyerAddress: buyerAddr,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);

  challanBilling.lines.forEach((line, idx) => {
    if (y > 248) {
      doc.addPage();
      y = 18;
    }
    const nameTxt = `${line.name}${
      line.variantLabel ? ` (${line.variantLabel})` : ''
    }`;
    const nameLines = doc.splitTextToSize(nameTxt, 88);
    const skuTxt = line.sku || `HH-${String(idx + 1).padStart(3, '0')}`;

    doc.text(String(idx + 1), cSr, y);
    doc.text(nameLines.slice(0, 2), cName, y);
    doc.text(skuTxt.slice(0, 24), cSku, y);
    doc.text(String(line.qty), cQty, y, { align: 'right' });
    doc.text(fmtRs(line.lineGrossInclGst), cAmt, y, { align: 'right' });

    y += Math.max(1, Math.min(2, nameLines.length)) * 4 + 1.4;
  });

  // Shipping charges & Round off rows ONLY on Buyer/Selling challan (never on Vendor TP challan)
  if (priceMode === 'selling') {
    if (challanBilling.shippingInclGst > 0) {
      doc.text('Shipping charges', cName, y);
      doc.text(fmtRs(challanBilling.shippingInclGst), cAmt, y, {
        align: 'right',
      });
      y += 4.6;
    }

    if (Math.abs(challanBilling.roundOff) >= 0.01) {
      doc.text('Round off', cName, y);
      doc.text(fmtRs(challanBilling.roundOff), cAmt, y, { align: 'right' });
      y += 2.6;
    }
  }

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);
  y += 5.4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Total Value:', margin + 124, y);
  doc.text(fmtRs(challanBilling.grandTotal), cAmt, y, { align: 'right' });

  // ================= 5. PICKUP ACKNOWLEDGEMENT SECTION =================
  y = Math.max(y + 10, 174);
  if (y > 205) {
    doc.addPage();
    y = 20;
  }

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageW - margin, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PICKUP ACKNOWLEDGEMENT', pageW / 2, y, { align: 'center' });
  y += 4.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text('To be filled by the courier pickup executive', pageW / 2, y, {
    align: 'center',
  });
  y += 9;

  const colLeftX = margin;
  const colRightX = margin + contentW * 0.52;
  const lineW = contentW * 0.44;

  const drawFillRow = (leftLabel: string, rightLabel: string, rightVal = '') => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(leftLabel, colLeftX, y);
    doc.text(rightLabel, colRightX, y);
    if (rightVal) {
      doc.setFont('helvetica', 'normal');
      doc.text(rightVal, colRightX + 24, y);
    }
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.line(colLeftX, y + 4.5, colLeftX + lineW, y + 4.5);
    doc.line(colRightX, y + 4.5, colRightX + lineW, y + 4.5);
    y += 12.5;
  };

  drawFillRow('Pickup Executive Name:', 'Mobile No.:');
  drawFillRow('Pickup Date:', 'Pickup Time:');
  drawFillRow('Vehicle No. / Route:', 'No. of Boxes:', String(resolvedBoxes));

  y += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Signature & Stamp:', colLeftX, y);
  doc.text('Seller Acknowledgement:', colRightX, y);
  y += 2.5;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.rect(colLeftX, y, lineW, 19);
  doc.rect(colRightX, y, lineW, 19);

  // Subtle centered footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated by ${getPlatformLegalName(settings)} (${brandName}) | GSTIN: ${getPlatformGstin(settings)} | Order: ${subOrder.subOrderId} | AWB: ${awbNumber}`,
    pageW / 2,
    y + 27,
    { align: 'center' }
  );

  const safeName = `Pickup-Challan-${subOrder.subOrderId.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
  savePdfDocSafe(doc, safeName);
}

// =========================================================================
// DOCUMENT D: INVOICE TO VENDOR PDF (Vendor & Admin Panel)
// Strictly matches reference `invoice_to_vendor_be564706.pdf`:
// - Priced strictly at `vendor_price` ONLY (NO shipping charges added!)
// - Hardware House Logo at header
// - Invoice No., Sub-Order ID, PO Ref, Dates
// - SELLER (Vendor) = Vendor details (Name, GSTIN, Address)
// - BUYER (Hardware House) = Platform Name, Address, GSTIN, Email from Settings
// - Items Table with HSN Code & HSN/SAC Tax Summary
// - Recalculated Vendor Payout Total strictly from Available items
// =========================================================================
export async function generateInvoiceToVendorPDF(params: {
  subOrder: VendorSubOrder;
  masterOrder?: Order | null;
  settings: StoreSettings;
  vendorGstin?: string;
}): Promise<void> {
  const { subOrder, masterOrder, settings, vendorGstin } = params;
  const isUnconfirmed =
    !subOrder.stockConfirmed &&
    (subOrder.status === 'New Order' || !subOrder.status);
  const confirmedInvRef = (
    subOrder.vendorInvoiceNo ||
    subOrder.buyerInvoiceNo ||
    subOrder.invoiceNumber ||
    ''
  ).trim();
  if (isUnconfirmed || !confirmedInvRef) {
    throw new Error(
      'Vendor Self-Billing Invoice is locked until stock is confirmed & AWB is generated.'
    );
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 12;

  const brandName = getPlatformBrandName(settings);
  const legalName = getPlatformLegalName(settings);
  const platformCin = getPlatformCin(settings);
  const platformState = getPlatformStateInfo(settings);
  const platformAddress = getPlatformAddress(settings);
  const platformEmail = getPlatformEmail(settings);
  const platformGstin = getPlatformGstin(settings);
  const platformPan = getPlatformPan(settings, platformGstin);

  const orderDate = formatInvoiceDateTime(
    subOrder.createdAt || masterOrder?.createdAt
  );
  const invoiceDate = formatInvoiceDateTime(
    subOrder.stockConfirmedAt ||
      subOrder.invoiceSnapshot?.invoiceDate ||
      new Date().toISOString()
  );
  const fyInfo = getIndianFinancialYear(
    subOrder.stockConfirmedAt || subOrder.createdAt || masterOrder?.createdAt
  );
  const fallbackSeqNum =
    parseInt(
      (subOrder.buyerInvoiceNo || subOrder.invoiceNumber || '')
        .replace(/[^0-9]/g, '')
        .slice(-5) || '1',
      10
    ) || 1;
  const vendorInvNo =
    (subOrder.vendorInvoiceNo || '').trim() ||
    formatVendorSelfBillingInvoiceNo(
      subOrder.vendorCode || 'V001',
      fallbackSeqNum,
      subOrder.stockConfirmedAt || subOrder.createdAt || masterOrder?.createdAt
    );
  const poRef =
    (subOrder.poRefNo || '').trim() ||
    `PO/HH/${(subOrder.vendorCode || 'V001').toUpperCase()}/${fyInfo.hyphen}/${String(
      fallbackSeqNum
    ).padStart(5, '0')}`;

  // ================= 1. HEADER =================
  drawOfficialHardwareHouseLogo({
    doc,
    x: pageW - margin - 24,
    y: y - 1.5,
    maxW: 24,
    maxH: 15,
    align: 'right',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text('TAX INVOICE', pageW / 2, y + 7.5, { align: 'center' });

  y += 15;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // ================= 2. METADATA 2-COL BLOCK =================
  const midX = margin + contentW * 0.52;
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);

  doc.setFont('helvetica', 'bold');
  doc.text('Invoice No: ', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(vendorInvNo, margin + 22, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Invoice Date: ', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(invoiceDate, midX + 23, y);

  y += 4.6;
  doc.setFont('helvetica', 'bold');
  doc.text('Sub-Order ID: ', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(subOrder.subOrderId, margin + 22, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Order Placed: ', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(orderDate, midX + 23, y);

  y += 4.6;
  doc.setFont('helvetica', 'bold');
  doc.text('PO Ref: ', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(poRef, margin + 22, y);

  doc.setFont('helvetica', 'bold');
  doc.text('PO Date: ', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(orderDate, midX + 23, y);

  y += 7;

  // ================= 3. SELLER (Vendor) LEFT | BUYER (Hardware House) RIGHT =================
  const partyY = y;
  let leftY = partyY;
  let rightY = partyY;

  const authenticVendor = await resolveAuthenticVendorForPdf({
    subOrder,
    explicitVendorGstin: vendorGstin,
    platformGstin,
  });

  // Left: SELLER (Vendor — Authentic details directly from public.vendors)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  doc.text('SELLER (Vendor):', margin, leftY);
  leftY += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.7);
  doc.text(authenticVendor.name.toUpperCase(), margin, leftY);
  leftY += 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `GSTIN: ${authenticVendor.gstin || 'Unregistered / N/A'}`,
    margin,
    leftY
  );
  leftY += 3.9;

  const vAddr = authenticVendor.address || 'Registered Vendor Address';
  const vPin = extractPincode(
    vAddr,
    authenticVendor.pickupPincode || subOrder.vendorPickupPincode
  );
  const vAddrFull = vPin && !vAddr.includes(vPin) ? `${vAddr} - ${vPin}` : vAddr;
  const vLines = doc.splitTextToSize(vAddrFull, contentW * 0.46);
  doc.text(vLines, margin, leftY);
  leftY += vLines.length * 3.8;

  // Right: BUYER (Hardware House — Dynamic Legal Name, Address, GSTIN/UIN, State Name & Code, CIN, E-Mail)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  doc.text(`BUYER (${brandName}):`, midX, rightY);
  rightY += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.7);
  const buyerCompanyTitle =
    legalName.toLowerCase() !== brandName.toLowerCase()
      ? `${legalName.toUpperCase()} (${brandName})`
      : legalName.toUpperCase();
  const buyerTitleLines = doc.splitTextToSize(buyerCompanyTitle, contentW * 0.46);
  doc.text(buyerTitleLines, midX, rightY);
  rightY += buyerTitleLines.length * 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  const pLines = doc.splitTextToSize(platformAddress, contentW * 0.46);
  doc.text(pLines, midX, rightY);
  rightY += pLines.length * 3.8 + 0.5;

  doc.text(`GSTIN: ${platformGstin}  |  PAN: ${platformPan}`, midX, rightY);
  rightY += 3.8;
  doc.text(
    `State: ${platformState.stateName} (Code: ${platformState.stateCode})`,
    midX,
    rightY
  );
  rightY += 3.8;
  if (platformCin) {
    doc.text(`CIN: ${platformCin}`, midX, rightY);
    rightY += 3.8;
  }
  doc.text(`E-Mail: ${platformEmail}`, midX, rightY);
  rightY += 3.8;

  y = Math.max(leftY, rightY) + 6;

  // ================= 4. ITEMS TABLE (Strictly vendor_price ONLY — NO SHIPPING CHARGES, Zero Overlap) =================
  const colSku = margin;
  const colProd = margin + 25;
  const colHsn = margin + 74;
  const colQty = margin + 99;
  const colTp = margin + 122;
  const colGst = margin + 134;
  const colRateEx = margin + 157;
  const colAmtEx = pageW - margin;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.55);
  doc.line(margin, y, pageW - margin, y);
  y += 4.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(15, 23, 42);
  doc.text('SKU', colSku, y);
  doc.text('Product', colProd, y);
  doc.text('HSN', colHsn, y);
  doc.text('Qty', colQty, y, { align: 'right' });
  doc.text('TP (incl. GST)', colTp, y, { align: 'right' });
  doc.text('GST%', colGst, y, { align: 'right' });
  doc.text('Rate (Ex. GST)', colRateEx, y, { align: 'right' });
  doc.text('Amount (Ex. GST)', colAmtEx, y, { align: 'right' });

  y += 2.4;
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);
  y += 4.2;

  const vendorDefaultGstPct = Number(
    masterOrder?.gstPercent || settings.gstSettings?.defaultGstPercent || 18
  );

  // Use the single reusable Reverse-GST Billing Engine (Vendor Side: TP incl. GST ONLY, NO shipping, NO round off)
  const vendorBilling = calculateGstBilling({
    side: 'vendor',
    items: mapOrderItemsToGstInputs(
      subOrder.items || [],
      'vendor',
      vendorDefaultGstPct
    ),
    shippingInclGst: 0,
    gstEnabled: true,
    defaultGstPercent: vendorDefaultGstPct,
    enableRoundOff: false,
    sellerGstin: authenticVendor.gstin || undefined,
    sellerAddress: vAddrFull,
    sellerPincode:
      authenticVendor.pickupPincode ||
      subOrder.vendorPickupPincode ||
      subOrder.vendorPincode,
    buyerGstin: platformGstin,
    buyerAddress: platformAddress,
  });

  const isVendorInterstate = vendorBilling.supplyType === 'interstate';

  vendorBilling.lines.forEach((line, idx) => {
    const skuText = line.sku || `VND-${String(idx + 1).padStart(3, '0')}`;
    const skuLines = doc.splitTextToSize(skuText, 23);
    const prodLabel = `${line.name}${
      line.variantLabel ? ` (${line.variantLabel})` : ''
    }`;
    const prodLines = doc.splitTextToSize(prodLabel, 47);
    const rowLines = Math.max(skuLines.length, prodLines.length, 1);

    if (y + rowLines * 3.8 > 248) {
      doc.addPage();
      y = 18;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(15, 23, 42);
    doc.text(skuLines.slice(0, 2), colSku, y);
    doc.text(prodLines.slice(0, 2), colProd, y);
    doc.text(line.hsnCode || '-', colHsn, y);
    doc.text(String(line.qty), colQty, y, { align: 'right' });
    doc.text(fmtNum(line.rateInclGst), colTp, y, { align: 'right' });
    doc.text(`${line.gstPercent}%`, colGst, y, { align: 'right' });
    doc.text(fmtNum(line.rateExGst), colRateEx, y, { align: 'right' });
    doc.text(fmtNum(line.amountExGst), colAmtEx, y, { align: 'right' });

    y += Math.max(2, Math.min(2, rowLines)) * 3.7 + 1.8;
  });

  // Bottom table divider (NO shipping charges added!)
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(margin, y, pageW - margin, y);
  y += 5.2;

  // ================= 5. RIGHT-ALIGNED VENDOR PAYOUT TOTALS (Principal-to-Principal TP ONLY) =================
  // Double-Entry Accounting: Original issued Vendor Tax Invoice ALWAYS retains its intact billed amounts.
  // Computed directly from the exact HSN / line-item summation — NEVER from mutable/zeroed payout columns or status flags.
  const totLabelX = margin + contentW * 0.54;
  const hasHsnRows = vendorBilling.hsnSummary.length > 0;
  const summarySubtotal = hasHsnRows
    ? round2(
        vendorBilling.hsnSummary.reduce((sum, grp) => sum + grp.taxableValue, 0)
      )
    : vendorBilling.subTotalExclGst;
  const summaryCgst = hasHsnRows
    ? round2(
        vendorBilling.hsnSummary.reduce((sum, grp) => sum + grp.cgstAmt, 0)
      )
    : vendorBilling.cgstTotal;
  const summarySgst = hasHsnRows
    ? round2(
        vendorBilling.hsnSummary.reduce((sum, grp) => sum + grp.sgstAmt, 0)
      )
    : vendorBilling.sgstTotal;
  const summaryIgst = hasHsnRows
    ? round2(
        vendorBilling.hsnSummary.reduce((sum, grp) => sum + grp.igstAmt, 0)
      )
    : vendorBilling.igstTotal;
  const summaryNetPayable = round2(
    summarySubtotal + summaryCgst + summarySgst + summaryIgst
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  doc.text('Sub-total (excl. GST):', totLabelX, y);
  doc.text(fmtNum(summarySubtotal), pageW - margin, y, {
    align: 'right',
  });
  y += 4.8;

  if (isVendorInterstate) {
    doc.text('IGST:', totLabelX, y);
    doc.text(fmtNum(summaryIgst), pageW - margin, y, {
      align: 'right',
    });
    y += 4.8;
  } else {
    doc.text('CGST:', totLabelX, y);
    doc.text(fmtNum(summaryCgst), pageW - margin, y, {
      align: 'right',
    });
    y += 4.6;
    doc.text('SGST:', totLabelX, y);
    doc.text(fmtNum(summarySgst), pageW - margin, y, {
      align: 'right',
    });
    y += 4.8;
  }

  y += 1.2;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(totLabelX, y, pageW - margin, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.6);
  doc.setTextColor(15, 23, 42);
  doc.text('Net Payable (INR):', totLabelX, y);
  doc.text(fmtNum(summaryNetPayable), pageW - margin, y, {
    align: 'right',
  });
  y += 8;

  // ================= 6. HSN/SAC SUMMARY TABLE (Auto IGST vs CGST+SGST) =================
  if (y > 240) {
    doc.addPage();
    y = 18;
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 4.5;

  if (isVendorInterstate) {
    const hCol1 = margin;
    const hCol2 = margin + 62;
    const hCol3 = margin + 96;
    const hCol4 = margin + 136;
    const hCol5 = pageW - margin;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text('HSN/SAC', hCol1, y);
    doc.text('Taxable Value', hCol2, y, { align: 'right' });
    doc.text('IGST%', hCol3, y, { align: 'right' });
    doc.text('IGST Amt', hCol4, y, { align: 'right' });
    doc.text('Total Tax', hCol5, y, { align: 'right' });

    y += 2.2;
    doc.setLineWidth(0.35);
    doc.line(margin, y, pageW - margin, y);
    y += 4.3;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    vendorBilling.hsnSummary.forEach((grp) => {
      doc.text(grp.hsnCode, hCol1, y);
      doc.text(fmtNum(grp.taxableValue), hCol2, y, { align: 'right' });
      doc.text(`${grp.igstPercent}%`, hCol3, y, { align: 'right' });
      doc.text(fmtNum(grp.igstAmt), hCol4, y, { align: 'right' });
      doc.text(fmtNum(grp.totalTax), hCol5, y, { align: 'right' });
      y += 4.4;
    });

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(margin, y - 2, pageW - margin, y - 2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Total', hCol1, y + 2);
    doc.text(fmtNum(vendorBilling.subTotalExclGst), hCol2, y + 2, {
      align: 'right',
    });
    doc.text(fmtNum(vendorBilling.igstTotal), hCol4, y + 2, { align: 'right' });
    doc.text(fmtNum(vendorBilling.totalTaxAmt), hCol5, y + 2, {
      align: 'right',
    });
  } else {
    const hCol1 = margin;
    const hCol2 = margin + 48;
    const hCol3 = margin + 72;
    const hCol4 = margin + 98;
    const hCol5 = margin + 122;
    const hCol6 = margin + 148;
    const hCol7 = pageW - margin;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('HSN/SAC', hCol1, y);
    doc.text('Taxable Value', hCol2, y, { align: 'right' });
    doc.text('CGST%', hCol3, y, { align: 'right' });
    doc.text('CGST Amt', hCol4, y, { align: 'right' });
    doc.text('SGST%', hCol5, y, { align: 'right' });
    doc.text('SGST Amt', hCol6, y, { align: 'right' });
    doc.text('Total Tax', hCol7, y, { align: 'right' });

    y += 2.2;
    doc.setLineWidth(0.35);
    doc.line(margin, y, pageW - margin, y);
    y += 4.3;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    vendorBilling.hsnSummary.forEach((grp) => {
      doc.text(grp.hsnCode, hCol1, y);
      doc.text(fmtNum(grp.taxableValue), hCol2, y, { align: 'right' });
      doc.text(`${grp.cgstPercent}%`, hCol3, y, { align: 'right' });
      doc.text(fmtNum(grp.cgstAmt), hCol4, y, { align: 'right' });
      doc.text(`${grp.sgstPercent}%`, hCol5, y, { align: 'right' });
      doc.text(fmtNum(grp.sgstAmt), hCol6, y, { align: 'right' });
      doc.text(fmtNum(grp.totalTax), hCol7, y, { align: 'right' });
      y += 4.4;
    });

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(margin, y - 2, pageW - margin, y - 2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text('Total', hCol1, y + 2);
    doc.text(fmtNum(vendorBilling.subTotalExclGst), hCol2, y + 2, {
      align: 'right',
    });
    doc.text(fmtNum(vendorBilling.cgstTotal), hCol4, y + 2, { align: 'right' });
    doc.text(fmtNum(vendorBilling.sgstTotal), hCol6, y + 2, { align: 'right' });
    doc.text(fmtNum(vendorBilling.totalTaxAmt), hCol7, y + 2, {
      align: 'right',
    });
  }

  y += 4.4;
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  // ================= 7. BOTTOM BULLET NOTES =================
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `• ${brandName} (${legalName}) is the Buyer - Vendor is the Seller.`,
    margin,
    y
  );
  y += 4;
  doc.text('• All amounts are in INR (Rs.).', margin, y);
  y += 4;
  doc.text('• TDS u/s 194-O will be deducted at payout time.', margin, y);
  y += 4;
  doc.text(
    `• This is a self-billing purchase invoice generated by ${brandName} (${legalName}) on behalf of the vendor.`,
    margin,
    y
  );

  const safeName = `Invoice-To-Vendor-${subOrder.subOrderId.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
  savePdfDocSafe(doc, safeName);
}

// =========================================================================
// DOCUMENT E: GST RTO DEBIT NOTE PDF (Super Admin & Vendor Portal)
// Generated ONLY for sub-orders whose status has reached "RTO Delivered"
// with a sequential Debit Note number (HH-DN/2627/xxxxx).
// Privacy Guarantee: NEVER displays buyer phone number anywhere on PDF.
// =========================================================================
export async function generateRtoDebitNotePDF(params: {
  subOrder: VendorSubOrder;
  masterOrder?: Order | null;
  settings: StoreSettings;
  vendorGstin?: string;
}): Promise<void> {
  const { subOrder, masterOrder, settings, vendorGstin } = params;
  const debitNoteNo = (subOrder.debitNoteNumber || '').trim();
  if (!debitNoteNo) {
    throw new Error('Credit Note has not been generated for this sub-order.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 12;

  const brandName = getPlatformBrandName(settings);
  const legalName = getPlatformLegalName(settings);
  const platformCin = getPlatformCin(settings);
  const platformState = getPlatformStateInfo(settings);
  const platformAddress = getPlatformAddress(settings);
  const platformEmail = getPlatformEmail(settings);
  const platformSupportPhone = getPlatformSupportPhone(settings);
  const platformGstin = getPlatformGstin(settings);
  const platformPan = getPlatformPan(settings, platformGstin);

  const debitNoteDateStr = formatInvoiceDateTime(
    subOrder.debitNoteDate || new Date().toISOString()
  );
  const origInvoiceDateStr = formatInvoiceDateOnly(
    subOrder.stockConfirmedAt || subOrder.createdAt || masterOrder?.createdAt
  );
  const origBuyerInvNo = (
    subOrder.buyerInvoiceNo ||
    subOrder.invoiceNumber ||
    ''
  ).trim();
  const origVendorInvNo = (subOrder.vendorInvoiceNo || '').trim();
  const origInvoiceRefDisplay = origBuyerInvNo || 'N/A';

  const isPreDispatchCancelled = subOrder.status === 'Cancelled';
  const rtoReasonText = isPreDispatchCancelled
    ? subOrder.cancellationReason?.trim()
      ? subOrder.cancellationReason.toLowerCase().includes('before dispatch')
        ? subOrder.cancellationReason.trim()
        : `Order Cancelled by Buyer (Before Dispatch) — ${subOrder.cancellationReason.trim()}`
      : 'Order Cancelled by Buyer (Before Dispatch)'
    : subOrder.rtoReason?.trim()
    ? `RTO - Return Delivered (${subOrder.rtoReason.trim()})`
    : 'RTO - Return Delivered';

  // ================= 1. HEADER + OFFICIAL ORANGE LOGO =================
  drawOfficialHardwareHouseLogo({
    doc,
    x: pageW - margin - 24,
    y: y - 1.5,
    maxW: 24,
    maxH: 15,
    align: 'right',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(
    isPreDispatchCancelled
      ? 'CREDIT NOTE (ORDER CANCELLED)'
      : 'CREDIT NOTE (RTO RETURN)',
    pageW / 2,
    y + 6.5,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Issued under Section 34 of the CGST Act, 2017', pageW / 2, y + 11.5, {
    align: 'center',
  });

  y += 15.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // Resolve Authentic Vendor details directly from public.vendors (NEVER fall back to Company GSTIN)
  const authenticVendor = await resolveAuthenticVendorForPdf({
    subOrder,
    explicitVendorGstin: vendorGstin,
    platformGstin,
  });
  const vendorName = authenticVendor.name;
  const vendorCode = authenticVendor.code;
  const vendorAddress = authenticVendor.address;
  const rawVendorGstin = (authenticVendor.gstin || '').trim().toUpperCase();
  // Hard guard: NEVER allow company's own GSTIN (09ACOPA6092Q1ZU) inside the ISSUED TO (VENDOR / SUPPLIER) block
  const resolvedVendorGstin =
    !rawVendorGstin ||
    rawVendorGstin === '09ACOPA6092Q1ZU' ||
    rawVendorGstin === platformGstin.trim().toUpperCase()
      ? ''
      : rawVendorGstin;

  // ================= 2. METADATA 2-COLUMN BLOCK =================
  const midX = margin + contentW * 0.52;
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);

  doc.setFont('helvetica', 'bold');
  doc.text('Credit Note No:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(debitNoteNo, margin + 26, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Credit Note Date:', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(debitNoteDateStr, midX + 28, y);

  y += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.text('Orig. Invoice No:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(origInvoiceRefDisplay, margin + 26, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Orig. Invoice Date:', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(origInvoiceDateStr, midX + 27, y);

  y += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.text('Master Order ID:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(subOrder.masterOrderId || masterOrder?.id || 'N/A', margin + 26, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Sub-Order ID:', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(subOrder.subOrderId, midX + 27, y);

  y += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.text('Vendor Code:', margin, y);
  doc.setFont('helvetica', 'bold');
  doc.text(vendorCode, margin + 26, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Orig. Vendor Inv:', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(origVendorInvNo || origBuyerInvNo || 'N/A', midX + 27, y);

  y += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.text('Reason:', margin, y);
  doc.setFont('helvetica', 'normal');
  const reasonLines = doc.splitTextToSize(rtoReasonText, contentW - 26);
  doc.text(reasonLines[0] || rtoReasonText, margin + 26, y);

  y += 4.2;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageW - margin, y);
  y += 4.5;

  // ================= 3. ISSUER (SELLER / VENDOR) & BUYER BOXES (Matching Self-Billing Vendor Tax Invoice) =================
  const boxGap = 4;
  const boxW = (contentW - boxGap) / 2;
  const leftBoxX = margin;
  const rightBoxX = margin + boxW + boxGap;

  const partyAddrLines = doc.splitTextToSize(vendorAddress, boxW - 6);
  const buyerAddrLines = doc.splitTextToSize(platformAddress, boxW - 6);

  const leftLineCount = 5 + partyAddrLines.length;
  const rightLineCount = 5 + buyerAddrLines.length + (platformCin ? 1 : 0);
  const boxH = Math.max(34, Math.max(leftLineCount, rightLineCount) * 4.1 + 8);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.rect(leftBoxX, y, boxW, boxH);
  doc.rect(rightBoxX, y, boxW, boxH);

  // Left Box: ISSUED BY (SELLER / VENDOR — Authentic vendor GSTIN or '-', NEVER company GSTIN, STRICTLY NO Buyer Phone)
  let ly = y + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(100, 116, 139);
  doc.text('ISSUED BY (SELLER / VENDOR)', leftBoxX + 3, ly);
  ly += 4.4;
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    doc.splitTextToSize(`${vendorName} [${vendorCode}]`, boxW - 6)[0] ||
      vendorName,
    leftBoxX + 3,
    ly
  );
  ly += 4.1;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text(`Vendor Code: ${vendorCode}`, leftBoxX + 3, ly);
  ly += 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  partyAddrLines.forEach((line: string) => {
    doc.text(line, leftBoxX + 3, ly);
    ly += 3.8;
  });
  doc.text(`GSTIN: ${resolvedVendorGstin || '-'}`, leftBoxX + 3, ly);
  ly += 3.8;
  doc.text(`Sub-Order Ref: ${subOrder.subOrderId}`, leftBoxX + 3, ly);

  // Right Box: ISSUED TO (BUYER — M/S AGRAWAL INDUSTRIES / Hardware House)
  let ry = y + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(100, 116, 139);
  doc.text('ISSUED TO (BUYER)', rightBoxX + 3, ry);
  ry += 4.4;
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(`${legalName} (${brandName})`, rightBoxX + 3, ry);
  ry += 4.1;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  buyerAddrLines.forEach((line: string) => {
    doc.text(line, rightBoxX + 3, ry);
    ry += 3.8;
  });
  doc.text(
    `GSTIN: ${platformGstin}  |  PAN: ${platformPan}`,
    rightBoxX + 3,
    ry
  );
  ry += 3.8;
  doc.text(
    `State: ${platformState.stateName} (Code: ${platformState.stateCode})`,
    rightBoxX + 3,
    ry
  );
  if (platformCin) {
    ry += 3.8;
    doc.text(`CIN: ${platformCin}`, rightBoxX + 3, ry);
  }
  ry += 3.8;
  doc.text(`${platformEmail}  |  ${platformSupportPhone}`, rightBoxX + 3, ry);

  y += boxH + 6;

  // ================= 4. ITEMIZED GST TABLE (Exact Existing gstCalculator Math) =================
  const defaultGstPercent = Number(
    masterOrder?.gstPercent ??
      settings.gstSettings?.defaultGstPercent ??
      settings.gstPercent ??
      18
  );
  const availableItems = (subOrder.items || []).filter((it) =>
    isInvoiceItemAvailable(it)
  );
  const dnItems = availableItems.length > 0 ? availableItems : subOrder.items || [];

  const dnBilling = calculateGstBilling({
    side: 'vendor',
    items: mapOrderItemsToGstInputs(dnItems, 'vendor', defaultGstPercent),
    shippingInclGst: 0,
    gstEnabled: true,
    defaultGstPercent,
    sellerGstin: resolvedVendorGstin || undefined,
    sellerAddress: vendorAddress,
    buyerGstin: platformGstin,
    buyerAddress: platformAddress,
    enableRoundOff: false,
  });

  const isInterstate = dnBilling.supplyType === 'interstate';

  const colNo = margin;
  const colProd = margin + 7;
  const colHsn = margin + 78;
  const colQty = margin + 96;
  const colRate = margin + 116;
  const colTaxable = margin + 139;
  const colTax = margin + 161;
  const colTotal = pageW - margin;

  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y - 3.5, contentW, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(15, 23, 42);
  doc.text('#', colNo + 1, y + 0.8);
  doc.text('Product Description', colProd, y + 0.8);
  doc.text('HSN', colHsn, y + 0.8);
  doc.text('Qty', colQty, y + 0.8, { align: 'right' });
  doc.text('Rate(Excl)', colRate, y + 0.8, { align: 'right' });
  doc.text('Taxable', colTaxable, y + 0.8, { align: 'right' });
  doc.text(isInterstate ? 'IGST' : 'CGST+SGST', colTax, y + 0.8, {
    align: 'right',
  });
  doc.text('Total', colTotal, y + 0.8, { align: 'right' });

  y += 4;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageW - margin, y);
  y += 4.6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);

  dnBilling.lines.forEach((line, idx) => {
    const labelText = line.variantLabel
      ? `${line.name} (${line.variantLabel})`
      : line.name;
    const wrappedName = doc.splitTextToSize(labelText, 68);
    const displayName = wrappedName.slice(0, 2);
    const rowTextHeight = Math.max(1, displayName.length) * 3.6;

    if (y + rowTextHeight + 6 > 246) {
      doc.addPage('a4', 'portrait');
      y = 18;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(String(idx + 1), colNo + 1, y);
    displayName.forEach((nl: string, li: number) => {
      doc.text(nl, colProd, y + li * 3.6);
    });
    doc.text(line.hsnCode || '-', colHsn, y);
    doc.text(String(line.qty), colQty, y, { align: 'right' });
    doc.text(fmtNum(line.rateExGst), colRate, y, { align: 'right' });
    doc.text(fmtNum(line.amountExGst), colTaxable, y, { align: 'right' });
    doc.text(
      `${fmtNum(line.lineTaxAmt)} (${line.gstPercent}%)`,
      colTax,
      y,
      { align: 'right' }
    );
    doc.setFont('helvetica', 'bold');
    doc.text(fmtNum(line.lineGrossInclGst), colTotal, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');

    // Advance cleanly past last text baseline BEFORE drawing subtle row divider (never overlaps text)
    y += (displayName.length - 1) * 3.6 + 2.6;
    const isLastItem = idx === dnBilling.lines.length - 1;
    if (!isLastItem) {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(margin, y, pageW - margin, y);
      y += 4.6;
    }
  });

  // Crisp closing border of Items Table — cleanly below the last item row
  y += 1.2;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);

  // ================= 5. TOTALS SUMMARY (Dynamic cursorY with generous breathing room) =================
  if (y > 224) {
    doc.addPage('a4', 'portrait');
    y = 18;
  } else {
    y += 7;
  }

  const sumLabelX = margin + 104;
  const sumValX = pageW - margin;
  const fmtDnRs = (n: number): string => {
    const val = round2(n);
    const absStr = Math.abs(val).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return val < 0 ? `-Rs. ${absStr}` : `Rs. ${absStr}`;
  };
  doc.setFontSize(8.4);
  doc.setTextColor(51, 65, 85);

  doc.setFont('helvetica', 'normal');
  doc.text('Taxable Value (Excl. GST):', sumLabelX, y);
  doc.text(fmtDnRs(dnBilling.subTotalExclGst), sumValX, y, { align: 'right' });
  y += 5.2;

  if (isInterstate) {
    doc.text('IGST:', sumLabelX, y);
    doc.text(fmtDnRs(dnBilling.igstTotal), sumValX, y, { align: 'right' });
    y += 5.2;
  } else {
    doc.text('CGST:', sumLabelX, y);
    doc.text(fmtDnRs(dnBilling.cgstTotal), sumValX, y, { align: 'right' });
    y += 5;
    doc.text('SGST:', sumLabelX, y);
    doc.text(fmtDnRs(dnBilling.sgstTotal), sumValX, y, { align: 'right' });
    y += 5.2;
  }

  // Draw bold total separator cleanly below SGST/IGST, then advance before 10pt bold total baseline
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(sumLabelX, y - 1.2, sumValX, y - 1.2);
  y += 4.6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Total Credit Note Value:', sumLabelX, y);
  doc.text(fmtDnRs(dnBilling.grandTotal), sumValX, y, { align: 'right' });
  y += 6.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  const dnWordsLines = doc.splitTextToSize(
    `Amount in Words: ${numberToIndianRupeesWords(dnBilling.grandTotal)}`,
    contentW
  );
  doc.text(dnWordsLines, margin, y);
  y += dnWordsLines.length * 4 + 4.5;

  // ================= 6. HSN / GST TAX SUMMARY =================
  if (dnBilling.hsnSummary.length > 0) {
    const estimatedHsnHeight = 14 + dnBilling.hsnSummary.length * 4.6;
    if (y + estimatedHsnHeight > 262) {
      doc.addPage('a4', 'portrait');
      y = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text('HSN / SAC Tax Summary', margin, y);
    y += 4.6;

    if (isInterstate) {
      const h1 = margin;
      const h2 = margin + 56;
      const h3 = margin + 96;
      const h4 = margin + 136;
      const h5 = pageW - margin;

      doc.setFontSize(7.4);
      doc.text('HSN/SAC', h1, y);
      doc.text('Taxable Value', h2, y, { align: 'right' });
      doc.text('IGST %', h3, y, { align: 'right' });
      doc.text('IGST Amt', h4, y, { align: 'right' });
      doc.text('Total Tax', h5, y, { align: 'right' });
      y += 2.2;
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.3);
      doc.line(margin, y, pageW - margin, y);
      y += 4.6;

      doc.setFont('helvetica', 'normal');
      dnBilling.hsnSummary.forEach((grp) => {
        doc.text(grp.hsnCode, h1, y);
        doc.text(fmtNum(grp.taxableValue), h2, y, { align: 'right' });
        doc.text(`${grp.igstPercent}%`, h3, y, { align: 'right' });
        doc.text(fmtNum(grp.igstAmt), h4, y, { align: 'right' });
        doc.text(fmtNum(grp.totalTax), h5, y, { align: 'right' });
        y += 4.4;
      });
    } else {
      const h1 = margin;
      const h2 = margin + 48;
      const h3 = margin + 72;
      const h4 = margin + 98;
      const h5 = margin + 122;
      const h6 = margin + 148;
      const h7 = pageW - margin;

      doc.setFontSize(7.4);
      doc.text('HSN/SAC', h1, y);
      doc.text('Taxable Value', h2, y, { align: 'right' });
      doc.text('CGST%', h3, y, { align: 'right' });
      doc.text('CGST Amt', h4, y, { align: 'right' });
      doc.text('SGST%', h5, y, { align: 'right' });
      doc.text('SGST Amt', h6, y, { align: 'right' });
      doc.text('Total Tax', h7, y, { align: 'right' });
      y += 2.2;
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.3);
      doc.line(margin, y, pageW - margin, y);
      y += 4.6;

      doc.setFont('helvetica', 'normal');
      dnBilling.hsnSummary.forEach((grp) => {
        doc.text(grp.hsnCode, h1, y);
        doc.text(fmtNum(grp.taxableValue), h2, y, { align: 'right' });
        doc.text(`${grp.cgstPercent}%`, h3, y, { align: 'right' });
        doc.text(fmtNum(grp.cgstAmt), h4, y, { align: 'right' });
        doc.text(`${grp.sgstPercent}%`, h5, y, { align: 'right' });
        doc.text(fmtNum(grp.sgstAmt), h6, y, { align: 'right' });
        doc.text(fmtNum(grp.totalTax), h7, y, { align: 'right' });
        y += 4.4;
      });
    }

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.line(margin, y - 1, pageW - margin, y - 1);
    y += 5.5;
  }

  // ================= 7. FOOTER =================
  if (y > 266) {
    doc.addPage('a4', 'portrait');
    y = 18;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  doc.text(
    isPreDispatchCancelled
      ? '• This is a computer-generated GST Credit Note (self-billed on behalf of vendor) issued upon Pre-Dispatch Order Cancellation. No signature required.'
      : '• This is a computer-generated GST Credit Note (self-billed on behalf of vendor) issued upon RTO Return Delivery. No signature required.',
    margin,
    y
  );
  doc.text(
    '• All amounts are in INR (Rs.) and match the original GST invoice tax breakdown.',
    margin,
    y + 4.2
  );

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, 281, pageW - margin, 281);
  doc.setFontSize(7.4);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `For ${legalName} (${brandName})  |  GSTIN: ${platformGstin}  |  ${platformEmail}`,
    pageW - margin,
    285.5,
    { align: 'right' }
  );

  const safeName = `Credit-Note-${debitNoteNo.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
  savePdfDocSafe(doc, safeName);
}

// =========================================================================
// DOCUMENT F: ORDER CANCELLATION NOTE (OCN) PDF — Super Admin & Customer App ONLY
// Generated ONLY for pre-invoice cancellations (ZERO GST Invoice issued).
// Privacy Guarantee: STRICTLY ZERO vendor name or vendor code anywhere on PDF.
// =========================================================================
export async function generateOcnPDF(params: {
  subOrder: VendorSubOrder;
  masterOrder?: Order | null;
  settings: StoreSettings;
}): Promise<void> {
  const { subOrder, masterOrder, settings } = params;
  const ocnNo = (subOrder.ocnNumber || '').trim();
  if (!ocnNo) {
    throw new Error('Order Cancellation Note (OCN) has not been generated for this shipment.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 12;

  const brandName = getPlatformBrandName(settings) || 'Hardware House';
  const legalName = getPlatformLegalName(settings) || 'M/S AGRAWAL INDUSTRIES';
  const platformAddress =
    getPlatformAddress(settings) ||
    'Sabji Mandi, Jaiganj, Aligarh, Uttar Pradesh - 202001';
  const platformEmail = getPlatformEmail(settings) || 'support@hardwarehouse.in';
  const platformGstin = getPlatformGstin(settings) || '09ACOPA6092Q1ZU';
  const platformPan = getPlatformPan(settings, platformGstin) || 'ACOPA6092Q';

  const ocnDateStr = formatInvoiceDateTime(
    subOrder.ocnDate || new Date().toISOString()
  );
  const orderPlacedStr = formatInvoiceDateTime(
    masterOrder?.createdAt || subOrder.createdAt || new Date().toISOString()
  );

  const cancelledByRaw = String(subOrder.cancelledBy || '').toLowerCase();
  const reasonLower = String(subOrder.cancellationReason || '').toLowerCase();
  const cancelledByLabel =
    cancelledByRaw === 'buyer' || reasonLower.includes('by buyer')
      ? 'Buyer'
      : cancelledByRaw === 'vendor' ||
        reasonLower.includes('out of stock') ||
        reasonLower.includes('by seller') ||
        reasonLower.includes('by vendor')
      ? 'Seller / Vendor'
      : 'Seller / Vendor';

  const cancellationReasonText = (
    subOrder.cancellationReason ||
    subOrder.rtoReason ||
    'Order cancelled prior to invoicing'
  ).trim();

  // ================= 1. HEADER + OFFICIAL ORANGE LOGO =================
  drawOfficialHardwareHouseLogo({
    doc,
    x: pageW - margin - 24,
    y: y - 1.5,
    maxW: 24,
    maxH: 15,
    align: 'right',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('ORDER CANCELLATION NOTE (OCN)', pageW / 2, y + 6.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Pre-Invoice Cancellation Acknowledgement — Not a GST Tax Invoice',
    pageW / 2,
    y + 11.5,
    { align: 'center' }
  );

  y += 15.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 5.5;

  // ================= 2. METADATA 2-COLUMN BLOCK =================
  const midX = margin + contentW * 0.52;
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);

  doc.setFont('helvetica', 'bold');
  doc.text('OCN No:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(ocnNo, margin + 27, y);

  doc.setFont('helvetica', 'bold');
  doc.text('OCN Date & Time:', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(ocnDateStr, midX + 29, y);

  y += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.text('Master Order ID:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(
    String(masterOrder?.id || subOrder.masterOrderId || 'N/A'),
    margin + 27,
    y
  );

  doc.setFont('helvetica', 'bold');
  doc.text('Order Placed Date:', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(orderPlacedStr, midX + 29, y);

  y += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.text('Sub-Order ID:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(String(subOrder.subOrderId || 'N/A'), margin + 27, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Cancelled By:', midX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(cancelledByLabel, midX + 29, y);

  y += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.text('Cancellation Reason:', margin, y);
  doc.setFont('helvetica', 'normal');
  const reasonLines = doc.splitTextToSize(
    cancellationReasonText,
    contentW - 34
  );
  doc.text(reasonLines, margin + 33, y);
  y += Math.max(5.5, reasonLines.length * 4 + 2);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // ================= 3. SELLER (ALWAYS COMPANY) & BUYER BLOCKS =================
  const colW = contentW * 0.48;
  const rightColX = margin + contentW * 0.52;
  const startPartyY = y;

  // Left: SELLER (ALWAYS M/S AGRAWAL INDUSTRIES — ZERO vendor info)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('SELLER:', margin, y);
  y += 4.3;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.text(`${legalName} (${brandName})`, margin, y);
  y += 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  const sellerAddrLines = doc.splitTextToSize(platformAddress, colW);
  doc.text(sellerAddrLines, margin, y);
  y += sellerAddrLines.length * 3.8 + 0.8;

  doc.text(`GSTIN: ${platformGstin}`, margin, y);
  y += 3.8;
  doc.text(`PAN: ${platformPan}`, margin, y);
  y += 3.8;
  doc.text(`E-Mail: ${platformEmail}`, margin, y);
  y += 4.5;
  const leftEndY = y;

  // Right: BUYER DETAILS
  let ry = startPartyY;
  const buyerName = (
    masterOrder?.customerShopName ||
    masterOrder?.customerName ||
    subOrder.invoiceSnapshot?.customerDetails?.shopName ||
    subOrder.invoiceSnapshot?.customerDetails?.name ||
    'Valued Buyer'
  ).trim();
  const buyerContactName = (
    masterOrder?.customerName ||
    subOrder.invoiceSnapshot?.customerDetails?.name ||
    ''
  ).trim();
  const buyerPhone = (
    masterOrder?.customerPhone ||
    masterOrder?.phone ||
    masterOrder?.mobile ||
    subOrder.invoiceSnapshot?.customerDetails?.phone ||
    ''
  ).trim();
  const buyerGstin = (
    masterOrder?.buyerGstin ||
    subOrder.invoiceSnapshot?.customerDetails?.gstin ||
    ''
  )
    .trim()
    .toUpperCase();
  const buyerAddressRaw = (
    masterOrder?.customerAddress ||
    masterOrder?.address ||
    subOrder.invoiceSnapshot?.customerDetails?.address ||
    'Registered Shipping Address'
  ).trim();
  const buyerPin = (masterOrder?.customerPincode || '').trim();
  const buyerFullAddress =
    buyerPin && !buyerAddressRaw.includes(buyerPin)
      ? `${buyerAddressRaw}, PIN: ${buyerPin}`
      : buyerAddressRaw;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('BUYER:', rightColX, ry);
  ry += 4.3;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  const buyerTitleLines = doc.splitTextToSize(buyerName, colW);
  doc.text(buyerTitleLines, rightColX, ry);
  ry += buyerTitleLines.length * 4 + 0.4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  if (
    buyerContactName &&
    buyerContactName.toLowerCase() !== buyerName.toLowerCase()
  ) {
    doc.text(`Attn: ${buyerContactName}`, rightColX, ry);
    ry += 3.8;
  }
  if (buyerPhone) {
    doc.text(`Phone: ${buyerPhone}`, rightColX, ry);
    ry += 3.8;
  }
  if (buyerGstin) {
    doc.text(`GSTIN: ${buyerGstin}`, rightColX, ry);
    ry += 3.8;
  }
  const buyerAddrLines = doc.splitTextToSize(buyerFullAddress, colW);
  doc.text(buyerAddrLines, rightColX, ry);
  ry += buyerAddrLines.length * 3.8 + 1.5;

  y = Math.max(leftEndY, ry) + 2;

  // ================= 4. CANCELLED ITEMS TABLE =================
  // Columns: S.No. | SKU | Product | HSN | Qty | Rate | Amount
  const colSno = margin;
  const colSku = margin + 10;
  const colProd = margin + 40;
  const colHsn = margin + 108;
  const colQty = margin + 128;
  const colRate = margin + 151;
  const colAmt = pageW - margin;

  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y - 3.5, contentW, 7, 'F');
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(margin, y - 3.5, pageW - margin, y - 3.5);
  doc.line(margin, y + 3.5, pageW - margin, y + 3.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text('S.No.', colSno + 0.5, y + 0.8);
  doc.text('SKU', colSku, y + 0.8);
  doc.text('Product', colProd, y + 0.8);
  doc.text('HSN', colHsn, y + 0.8);
  doc.text('Qty', colQty, y + 0.8, { align: 'right' });
  doc.text('Rate', colRate, y + 0.8, { align: 'right' });
  doc.text('Amount', colAmt, y + 0.8, { align: 'right' });
  y += 7.5;

  const rawItems = Array.isArray(subOrder.items) ? subOrder.items : [];
  let computedItemsTotal = 0;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(30, 41, 59);

  rawItems.forEach((item, idx) => {
    const qty = Math.max(1, Number(item.qty ?? item.quantity ?? 1));
    const rate = Number(item.unitPrice ?? item.price ?? 0);
    const amount = round2(rate * qty);
    computedItemsTotal = round2(computedItemsTotal + amount);

    const skuText = String(item.sku || item.productId || '—').trim();
    const productName = [item.name || 'Hardware Item', item.variantLabel]
      .filter(Boolean)
      .join(' — ');
    const hsnText = String(item.hsnCode || '8302').trim();

    const skuLines = doc.splitTextToSize(skuText, 28);
    const prodLines = doc.splitTextToSize(productName, 65);
    const rowLines = Math.max(skuLines.length, prodLines.length, 1);
    const rowHeight = rowLines * 3.8 + 2.2;

    if (y + rowHeight > 245) {
      doc.addPage();
      y = 18;
    }

    doc.text(String(idx + 1), colSno + 1, y);
    doc.text(skuLines, colSku, y);
    doc.text(prodLines, colProd, y);
    doc.text(hsnText, colHsn, y);
    doc.text(String(qty), colQty, y, { align: 'right' });
    doc.text(fmtRs(rate), colRate, y, { align: 'right' });
    doc.text(fmtRs(amount), colAmt, y, { align: 'right' });

    y += (rowLines - 1) * 3.8 + 2.6;
    if (idx < rawItems.length - 1) {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(margin, y, pageW - margin, y);
      y += 4.4;
    }
  });

  if (rawItems.length === 0) {
    doc.text('No line items recorded.', colProd, y);
    y += 6;
  }

  // Closing border of OCN items table cleanly below the last item row
  y += 1.2;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageW - margin, y);

  // ================= 5. TOTALS & REFUNDABLE ADVANCE SUMMARY =================
  const deliveryFee = Math.max(0, Number(subOrder.deliveryCharge || 0));
  const cancelledOrderValue =
    Number(subOrder.grandTotal || 0) > 0
      ? Number(subOrder.grandTotal)
      : round2(computedItemsTotal + deliveryFee);

  let refundableAdvance = Math.max(0, Number(subOrder.advanceAllocated || 0));
  if (refundableAdvance === 0 && masterOrder) {
    const masterAdv = Math.max(0, Number(masterOrder.advancePayableNow || 0));
    const totalSubs = Math.max(1, (masterOrder.subOrders || []).length);
    if (masterAdv > 0 && totalSubs === 1) {
      refundableAdvance = masterAdv;
    }
  }

  if (y > 224) {
    doc.addPage();
    y = 18;
  } else {
    y += 6.5;
  }
  const sumLabelX = margin + contentW * 0.48;
  const sumValX = pageW - margin;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text('Cancelled Items Subtotal:', sumLabelX, y);
  doc.text(fmtRs(computedItemsTotal), sumValX, y, { align: 'right' });
  y += 4.8;

  if (deliveryFee > 0) {
    doc.text('Delivery Charge (Cancelled):', sumLabelX, y);
    doc.text(fmtRs(deliveryFee), sumValX, y, { align: 'right' });
    y += 4.8;
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(sumLabelX, y - 1, sumValX, y - 1);
  y += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.6);
  doc.setTextColor(15, 23, 42);
  doc.text('Total Cancelled Order Value:', sumLabelX, y);
  doc.text(fmtRs(cancelledOrderValue), sumValX, y, { align: 'right' });
  y += 5.4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(180, 83, 9);
  doc.text('Advance Paid Online (Refundable):', sumLabelX, y);
  doc.text(fmtRs(refundableAdvance), sumValX, y, { align: 'right' });
  y += 8;

  // ================= 6. CLEAR PRE-INVOICE CANCELLATION NOTICE =================
  doc.setFillColor(255, 247, 237);
  doc.setDrawColor(251, 146, 60);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentW, 14, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(154, 52, 18);
  doc.text('Note:', margin + 3, y + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(124, 45, 18);
  const noticeLines = doc.splitTextToSize(
    'Order cancelled prior to invoicing. No GST Tax Invoice was issued. Advance paid online (if any) is eligible for refund.',
    contentW - 14
  );
  doc.text(noticeLines, margin + 12, y + 5.2);

  // ================= 7. FOOTER =================
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(
    '• This is a computer-generated Order Cancellation Note (OCN).',
    margin,
    274
  );

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, 280, pageW - margin, 280);
  doc.setFontSize(7.6);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `For ${legalName} (${brandName})  |  ${platformEmail}`,
    pageW - margin,
    285,
    { align: 'right' }
  );

  const safeName = `OCN-${ocnNo.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
  savePdfDocSafe(doc, safeName);
}

