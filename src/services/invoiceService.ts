import { jsPDF } from 'jspdf';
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
  getPlatformEmail,
  getPlatformSupportPhone,
  maskBuyerPhoneLast4,
} from './dispatchPrivacyService';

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

export function numberToIndianRupeesWords(amount: number): string {
  const rounded = Math.max(0, Math.round(amount));
  if (rounded === 0) return 'Rupees Zero Only';

  let n = rounded;
  const parts: string[] = [];

  const crores = Math.floor(n / 10000000);
  n %= 10000000;
  if (crores > 0) parts.push(`${twoDigitsToWords(crores)} Crore`);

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

  return `Rupees ${parts.join(' ')} Only`;
}

export function getNextVendorInvoiceSequenceStart(existingOrders: Order[]): number {
  let maxSeq = 0;

  const extractSeq = (invStr?: string) => {
    if (!invStr) return;
    const match = invStr.match(/INV-HH-2026-0*(\d+)/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxSeq) maxSeq = num;
    }
  };

  existingOrders.forEach((order) => {
    extractSeq(order.invoiceNumber);
    (order.subOrders || []).forEach((sub) => {
      extractSeq(sub.invoiceNumber);
      extractSeq(sub.invoiceSnapshot?.invoiceNumber);
    });
  });

  return maxSeq + 1;
}

export function formatVendorInvoiceNumber(seqNumber: number): string {
  return `INV-HH-2026-${String(Math.max(1, seqNumber)).padStart(4, '0')}`;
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
 * for a sub-order / master-order without ever hardcoding a sample courier logo.
 */
export function resolveCourierPartnerForOrder(
  subOrder?: Partial<VendorSubOrder> | null,
  masterOrder?: Partial<Order> | null,
  settings?: Partial<StoreSettings> | null,
  explicitPartners?: CourierPartner[]
): { courierName: string; courierCode: string; courierLogoUrl: string } {
  const rawName = (
    subOrder?.courierName ||
    subOrder?.courierPartner ||
    subOrder?.logisticsPartner ||
    masterOrder?.courierName ||
    settings?.logisticsSettings?.partnerName ||
    'Standard Courier'
  ).trim();

  const partners = explicitPartners || settings?.courierPartners || [];
  const lower = rawName.toLowerCase();
  const matched = partners.find(
    (p) =>
      p.name.trim().toLowerCase() === lower ||
      p.code.trim().toLowerCase() === lower ||
      lower.includes(p.name.trim().toLowerCase()) ||
      lower.includes(p.code.trim().toLowerCase())
  );

  const courierLogoUrl = (
    subOrder?.courierLogoUrl ||
    masterOrder?.courierLogoUrl ||
    matched?.logoUrl ||
    ''
  ).trim();

  const courierCode = (
    matched?.code ||
    rawName.replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase() ||
    'COURIER'
  ).trim();

  return {
    courierName: matched?.name || rawName,
    courierCode,
    courierLogoUrl,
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

    const timer = window.setTimeout(() => finish(null), 3000);

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const w = img.naturalWidth || img.width || 240;
          const h = img.naturalHeight || img.height || 80;
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 480 / Math.max(w, h, 1));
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

function drawCrispBarcode(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number,
  codeText: string
) {
  const clean = (codeText || 'HH0001').trim();
  // Deterministic Code-128-inspired crisp high-contrast bar pattern derived from codeText
  const bars: number[] = [];
  for (let i = 0; i < Math.max(18, clean.length * 3); i++) {
    const ch = clean.charCodeAt(i % clean.length);
    const pattern = ((ch * (i + 7)) % 7) + 1;
    bars.push(pattern % 3 === 0 ? 1.8 : pattern % 2 === 0 ? 1.1 : 0.65);
    bars.push(pattern % 4 === 0 ? 1.3 : 0.65);
  }
  const totalWeight = bars.reduce((a, b) => a + b, 0);
  const scale = width / Math.max(1, totalWeight);

  doc.setFillColor(0, 0, 0);
  let cursor = x;
  bars.forEach((bw, idx) => {
    const w = bw * scale;
    if (idx % 2 === 0) {
      doc.rect(cursor, y, Math.max(0.25, w), height, 'F');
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

function buildLineItemSnapshots(
  items: OrderItemSnapshot[],
  gstEnabled: boolean,
  gstPercent: number
): InvoiceLineItemSnapshot[] {
  const halfGst = Number((gstPercent / 2).toFixed(2));
  const availableItems = (items || []).filter((it) => isInvoiceItemAvailable(it));
  return availableItems.map((item, idx) => {
    const qty = Math.max(1, Number(item.qty || item.quantity || 1));
    const unitRate = Number(
      item.sellingPrice ?? item.selling_price ?? item.unitPrice ?? item.price ?? 0
    );
    const taxableValue = round2(
      Number(item.total || item.subtotal || qty * unitRate)
    );
    const lineTax = gstEnabled ? round2((taxableValue * gstPercent) / 100) : 0;
    const cgstAmount = gstEnabled ? round2(lineTax / 2) : 0;
    const sgstAmount = gstEnabled ? round2(lineTax - cgstAmount) : 0;

    const rawHsn = String(item.hsnCode || item.hsn_code || '').trim();
    const safeBrand =
      item.brand &&
      item.vendorName &&
      item.brand.trim().toLowerCase() === item.vendorName.trim().toLowerCase()
        ? 'Hardware House'
        : item.brand || 'Hardware House';

    return {
      srNo: idx + 1,
      productId: item.productId,
      productName: item.productName || item.name || item.title,
      variantLabel: item.variantLabel || item.unit || 'Standard Pack',
      brand: safeBrand,
      unit: item.unit || item.variantLabel || '1 Unit',
      sku:
        item.sku ||
        `HH-${(item.productId || 'ITEM').slice(-4).toUpperCase()}-0${idx + 1}`,
      hsnCode: rawHsn || '-',
      qty,
      unitRate,
      taxableValue,
      cgstPercent: gstEnabled ? halfGst : 0,
      cgstAmount,
      sgstPercent: gstEnabled ? halfGst : 0,
      sgstAmount,
      lineTotal: round2(taxableValue + lineTax),
    };
  });
}

export function buildSubOrderInvoiceSnapshot(params: {
  invoiceNumber: string;
  masterOrderId: string;
  subOrderId: string;
  createdAt: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  vendorAddress: string;
  vendorPickupPincode: string;
  vendorPhone: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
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
  const formattedDate = formatInvoiceDateTime(params.createdAt);
  const lineItems = buildLineItemSnapshots(
    params.items,
    params.gstEnabled,
    params.gstPercent
  );
  const cgstTotal = params.gstEnabled ? round2(params.taxAmount / 2) : 0;
  const sgstTotal = params.gstEnabled ? round2(params.taxAmount - cgstTotal) : 0;
  const resolvedPaymentLabel =
    params.paymentMethodLabel ||
    (params.codBalancePayable <= 0
      ? 'Prepaid — Full Amount Paid Online'
      : 'Partial COD — 2× Delivery Advance Paid');

  return {
    invoiceNumber: params.invoiceNumber,
    invoiceType: params.gstEnabled
      ? 'TAX INVOICE'
      : 'BILL OF SUPPLY / ORDER INVOICE',
    masterOrderId: params.masterOrderId,
    subOrderId: params.subOrderId,
    orderDate: formattedDate,
    invoiceDate: formattedDate,
    paymentMethodLabel: resolvedPaymentLabel,
    platformName: getPlatformBrandName(params.settings),
    platformLogoUrl: params.settings.themeSettings?.logoUrl || '',
    platformEmail: getPlatformEmail(params.settings),
    platformLocation: getPlatformAddress(params.settings),
    platformAddress: getPlatformAddress(params.settings),
    platformSupportPhone: getPlatformSupportPhone(params.settings),
    vendorDetails: {
      vendorId: params.vendorId,
      vendorCode: params.vendorCode,
      shopName: params.vendorName,
      address: params.vendorAddress,
      pickupPincode: params.vendorPickupPincode || '203207',
      phone: params.vendorPhone,
      gstin: params.gstEnabled
        ? params.gstinNumber || '09AABCH2026H1Z5'
        : undefined,
    },
    customerDetails: {
      name: params.customerName,
      shopName: params.customerName,
      address: params.customerAddress,
      phone: params.customerPhone,
    },
    items: lineItems,
    gstState: {
      gstEnabled: params.gstEnabled,
      gstPercent: params.gstPercent,
      cgstAmount: cgstTotal,
      sgstAmount: sgstTotal,
      taxAmount: params.taxAmount,
      gstinNumber: params.gstEnabled
        ? params.gstinNumber || '09AABCH2026H1Z5'
        : undefined,
    },
    totals: {
      subtotal: params.subtotal,
      deliveryCharge: params.deliveryCharge,
      taxAmount: params.taxAmount,
      grandTotal: params.grandTotal,
      amountInWords: numberToIndianRupeesWords(params.grandTotal),
      advancePaidOnline: params.advancePaidOnline,
      codBalancePayable: params.codBalancePayable,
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
  const currentLogo = settings.themeSettings?.logoUrl || '';
  const currentEmail = getPlatformEmail(settings);
  if (
    subOrder.invoiceSnapshot &&
    subOrder.invoiceSnapshot.invoiceNumber &&
    Math.round(subOrder.invoiceSnapshot.totals?.grandTotal ?? -1) ===
      Math.round(subOrder.grandTotal ?? -2) &&
    (subOrder.invoiceSnapshot.items?.length ?? -1) === availableCount &&
    (subOrder.invoiceSnapshot.platformLogoUrl || '') === currentLogo &&
    (subOrder.invoiceSnapshot.platformEmail || '') === currentEmail
  ) {
    return subOrder.invoiceSnapshot;
  }

  const invNo =
    subOrder.invoiceNumber || formatVendorInvoiceNumber(fallbackIndex);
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
    vendorId: subOrder.vendorId,
    vendorCode: subOrder.vendorCode || 'V001',
    vendorName: subOrder.vendorName || 'Hardware House Supplier',
    vendorAddress:
      subOrder.vendorAddress || 'Dadri, Greater Noida, UP - 203207',
    vendorPickupPincode:
      subOrder.vendorPickupPincode || subOrder.vendorPincode || '203207',
    vendorPhone: subOrder.vendorPhone || '917830831124',
    customerName:
      subOrder.customerName || masterOrder.customerName || 'Hardware Retailer',
    customerPhone:
      subOrder.customerPhone ||
      masterOrder.customerPhone ||
      masterOrder.phone ||
      '',
    customerAddress:
      subOrder.customerAddress ||
      masterOrder.customerAddress ||
      masterOrder.address ||
      'Dadri, Greater Noida',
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
        : 'Partial COD — 2× Delivery Advance Paid',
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
  const currentLogo = settings.themeSettings?.logoUrl || '';

  if (
    order.masterInvoiceSnapshot &&
    Math.round(order.masterInvoiceSnapshot.totals?.grandTotal ?? -1) ===
      Math.round((order.grandTotal || order.total) ?? -2) &&
    (order.masterInvoiceSnapshot.items?.length ?? -1) === availableResolvedCount &&
    (order.masterInvoiceSnapshot.platformLogoUrl || '') === currentLogo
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
    invoiceNumber: order.invoiceNumber || 'INV-HH-2026-0001',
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
    customerPhone: order.customerPhone || order.phone,
    customerAddress: order.customerAddress || order.address,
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
        : 'Partial COD — 2× Delivery Advance Paid',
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
export async function generateInvoicePDF(
  snapshot: InvoiceSnapshot,
  fileNameOverride?: string
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const margin = 14;
  const contentW = pageW - margin * 2; // 182mm
  let y = 12;

  const platformBrand = (snapshot.platformName || 'Hardware House').trim();
  const platformAddress =
    snapshot.platformAddress ||
    snapshot.platformLocation ||
    'Railway Road, Dadri, Greater Noida, UP - 203207';
  const platformEmail = snapshot.platformEmail || 'support@hardwarehouse.in';
  const platformPhone = snapshot.platformSupportPhone || '+91 7830831124';
  const platformGstin = snapshot.gstState?.gstinNumber || '09AABCH2026H1Z5';
  const gstOn = Boolean(snapshot.gstState?.gstEnabled);
  const gstPct = gstOn ? Number(snapshot.gstState?.gstPercent || 18) : 0;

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

  const platformLogo = await loadImageForPdf(snapshot.platformLogoUrl);

  // ================= 1. HEADER (Centered Title + Top-Right Platform Logo) =================
  drawFittedImageOrBadge({
    doc,
    asset: platformLogo,
    fallbackText: platformBrand,
    subText: 'B2B HARDWARE',
    x: pageW - margin - 34,
    y: y - 1,
    maxW: 34,
    maxH: 13,
    align: 'right',
    accentColor: [232, 93, 26],
    framedFallback: true,
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text('TAX INVOICE', pageW / 2, y + 6.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${platformBrand} · B2B Multi-Vendor Hardware Marketplace`,
    pageW / 2,
    y + 11.5,
    { align: 'center' }
  );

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
  doc.text(platformBrand, margin, leftY);
  leftY += 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  const billAddrLines = doc.splitTextToSize(platformAddress, contentW * 0.48);
  doc.text(billAddrLines, margin, leftY);
  leftY += billAddrLines.length * 3.8 + 0.6;

  doc.text(`GSTIN/UIN: ${platformGstin}`, margin, leftY);
  leftY += 3.8;
  doc.text(`E-Mail: ${platformEmail}`, margin, leftY);
  leftY += 3.8;
  doc.text(`Support: ${platformPhone}`, margin, leftY);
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
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('BUYER:', midX, rightY);
  rightY += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(snapshot.customerDetails.name || 'Hardware Buyer', midX, rightY);
  rightY += 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  if (snapshot.customerDetails.phone) {
    doc.text(
      `Ph: ${maskBuyerPhoneLast4(snapshot.customerDetails.phone)}`,
      midX,
      rightY
    );
    rightY += 3.9;
  }
  doc.text('GSTIN: —', midX, rightY);
  rightY += 3.9;

  const buyerAddrLines = doc.splitTextToSize(
    snapshot.customerDetails.address || 'Address On Record',
    contentW * 0.44
  );
  doc.text(buyerAddrLines, midX, rightY);
  rightY += buyerAddrLines.length * 3.8;

  y = Math.max(leftY, rightY) + 6;

  // ================= 4. ITEMS TABLE (Matches reference columns cleanly) =================
  const colSku = margin;
  const colProd = margin + 27;
  const colHsn = margin + 84;
  const colQty = margin + 104;
  const colRateIncl = margin + 129;
  const colGst = margin + 141;
  const colRateEx = margin + 161;
  const colAmtEx = pageW - margin;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.55);
  doc.line(margin, y, pageW - margin, y);
  y += 4.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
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

  const hsnGroups = new Map<
    string,
    { hsn: string; taxable: number; gstPct: number; taxAmt: number }
  >();
  const addToHsnGroup = (
    hsn: string,
    taxable: number,
    pct: number,
    tax: number
  ) => {
    const key = `${hsn || '-'}::${pct}`;
    const existing = hsnGroups.get(key) || {
      hsn: hsn || '-',
      taxable: 0,
      gstPct: pct,
      taxAmt: 0,
    };
    existing.taxable = round2(existing.taxable + taxable);
    existing.taxAmt = round2(existing.taxAmt + tax);
    hsnGroups.set(key, existing);
  };

  let sumExclGst = 0;
  let sumTax = 0;

  snapshot.items.forEach((item) => {
    const qty = Math.max(1, Number(item.qty || 1));
    const rateEx = round2(item.unitRate);
    const amtEx = round2(item.taxableValue);
    const lineTax = gstOn ? round2(item.cgstAmount + item.sgstAmount) : 0;
    const rateIncl = gstOn ? round2(rateEx * (1 + gstPct / 100)) : rateEx;
    const hsn = (item.hsnCode || '').trim() || '-';

    sumExclGst = round2(sumExclGst + amtEx);
    sumTax = round2(sumTax + lineTax);
    addToHsnGroup(hsn, amtEx, gstPct, lineTax);

    const skuLines = doc.splitTextToSize(item.sku || '-', 25);
    const prodLabel = `${item.productName}${
      item.variantLabel ? ` (${item.variantLabel})` : ''
    }`;
    const prodLines = doc.splitTextToSize(prodLabel, 54);
    const rowLines = Math.max(skuLines.length, prodLines.length, 1);

    if (y + rowLines * 3.8 > 248) {
      doc.addPage();
      y = 18;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    doc.text(skuLines.slice(0, 2), colSku, y);
    doc.text(prodLines.slice(0, 2), colProd, y);
    doc.text(hsn, colHsn, y);
    doc.text(String(qty), colQty, y, { align: 'right' });
    doc.text(fmtNum(rateIncl), colRateIncl, y, { align: 'right' });
    doc.text(`${gstPct}%`, colGst, y, { align: 'right' });
    doc.text(fmtNum(rateEx), colRateEx, y, { align: 'right' });
    doc.text(fmtNum(amtEx), colAmtEx, y, { align: 'right' });

    y += Math.max(2, Math.min(2, rowLines)) * 3.7 + 1.8;
  });

  // Shipping charges row inside table (matches reference HSN 996812)
  const deliveryCharge = round2(snapshot.totals.deliveryCharge || 0);
  if (deliveryCharge > 0) {
    const shipEx = gstOn
      ? round2(deliveryCharge / (1 + gstPct / 100))
      : deliveryCharge;
    const shipTax = gstOn ? round2(deliveryCharge - shipEx) : 0;
    sumExclGst = round2(sumExclGst + shipEx);
    sumTax = round2(sumTax + shipTax);
    addToHsnGroup('996812', shipEx, gstPct, shipTax);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('—', colSku, y);
    doc.text('Shipping charges', colProd, y);
    doc.text('996812', colHsn, y);
    doc.text('1', colQty, y, { align: 'right' });
    doc.text(fmtNum(deliveryCharge), colRateIncl, y, { align: 'right' });
    doc.text(`${gstPct}%`, colGst, y, { align: 'right' });
    doc.text(fmtNum(shipEx), colRateEx, y, { align: 'right' });
    doc.text(fmtNum(shipEx), colAmtEx, y, { align: 'right' });
    y += 5.2;
  }

  // Bottom table divider
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(margin, y, pageW - margin, y);
  y += 5.2;

  // ================= 5. RIGHT-ALIGNED TOTALS BLOCK =================
  const totLabelX = margin + contentW * 0.56;
  const grandTotal = round2(snapshot.totals.grandTotal || sumExclGst + sumTax);
  const rawTotalBeforeRound = round2(sumExclGst + sumTax);
  const roundOff = round2(grandTotal - rawTotalBeforeRound);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  doc.text('Sub-total (excl. GST):', totLabelX, y);
  doc.text(fmtNum(sumExclGst), pageW - margin, y, { align: 'right' });
  y += 4.6;

  if (gstOn) {
    doc.text(`GST (${gstPct}%):`, totLabelX, y);
    doc.text(fmtNum(sumTax), pageW - margin, y, { align: 'right' });
    y += 4.6;
  }

  if (Math.abs(roundOff) >= 0.01) {
    doc.setDrawColor(180, 188, 198);
    doc.setLineWidth(0.25);
    doc.line(totLabelX, y - 2.6, pageW - margin, y - 2.6);
    doc.text('Round off:', totLabelX, y + 1.5);
    doc.text(
      `${roundOff < 0 ? '-' : ''}${fmtNum(Math.abs(roundOff))}`,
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
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Advance Paid: ${fmtRs(snapshot.totals.advancePaidOnline || 0)}   |   COD Balance Due: ${fmtRs(snapshot.totals.codBalancePayable || 0)}`,
    pageW - margin,
    y,
    { align: 'right' }
  );
  y += 7;

  // ================= 6. HSN/SAC SUMMARY TABLE =================
  if (y > 245) {
    doc.addPage();
    y = 18;
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 4.5;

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
  doc.text('GST%', hCol3, y, { align: 'right' });
  doc.text('GST Amt', hCol4, y, { align: 'right' });
  doc.text('Total Tax', hCol5, y, { align: 'right' });

  y += 2.2;
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageW - margin, y);
  y += 4.3;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  Array.from(hsnGroups.values()).forEach((grp) => {
    doc.text(grp.hsn, hCol1, y);
    doc.text(fmtNum(grp.taxable), hCol2, y, { align: 'right' });
    doc.text(`${grp.gstPct}%`, hCol3, y, { align: 'right' });
    doc.text(fmtNum(grp.taxAmt), hCol4, y, { align: 'right' });
    doc.text(fmtNum(grp.taxAmt), hCol5, y, { align: 'right' });
    y += 4.4;
  });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(margin, y - 2, pageW - margin, y - 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Total', hCol1, y + 2);
  doc.text(fmtNum(sumExclGst), hCol2, y + 2, { align: 'right' });
  doc.text(fmtNum(sumTax), hCol4, y + 2, { align: 'right' });
  doc.text(fmtNum(sumTax), hCol5, y + 2, { align: 'right' });

  y += 4.4;
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  // ================= 7. FOOTER NOTES =================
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
    `• Amount in Words: ${numberToIndianRupeesWords(grandTotal)}`,
    margin,
    y
  );

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, 281, pageW - margin, 281);
  doc.setFontSize(7.4);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${platformBrand}  |  ${platformEmail}  |  ${platformPhone}`,
    pageW - margin,
    285.5,
    { align: 'right' }
  );

  const safeFileName =
    fileNameOverride ||
    `${snapshot.invoiceNumber.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
  savePdfDocSafe(doc, safeFileName);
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
}): Promise<void> {
  const { subOrder, masterOrder, settings, courierPartners } = params;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const brandName = getPlatformBrandName(settings);
  const platformAddress = getPlatformAddress(settings);
  const { courierName, courierCode, courierLogoUrl } =
    resolveCourierPartnerForOrder(
      subOrder,
      masterOrder,
      settings,
      courierPartners
    );

  const awbNumber =
    (
      subOrder.awbNumber ||
      subOrder.awbCode ||
      masterOrder?.awbNumber ||
      ''
    ).trim() ||
    `AWB-HH-${subOrder.subOrderId
      .replace(/[^A-Z0-9]/gi, '')
      .slice(-8)
      .toUpperCase()}`;

  const buyerName = (
    masterOrder?.customerName ||
    subOrder.customerName ||
    'VERIFIED BUYER'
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

  const grandTotal = round2(subOrder.grandTotal || 0);
  const codDue = round2(Math.max(0, subOrder.codBalanceToCollect ?? 0));
  const isPrepaid = codDue <= 0;

  const [platformLogo, courierLogo] = await Promise.all([
    loadImageForPdf(settings.themeSettings?.logoUrl),
    loadImageForPdf(courierLogoUrl),
  ]);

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

  drawFittedImageOrBadge({
    doc,
    asset: platformLogo,
    fallbackText: brandName,
    subText: 'B2B HARDWARE',
    x: boxX + 4,
    y: y + 3,
    maxW: boxW * 0.5 - 8,
    maxH: row1H - 6,
    align: 'center',
    accentColor: [232, 93, 26],
    framedFallback: true,
  });

  drawFittedImageOrBadge({
    doc,
    asset: courierLogo,
    fallbackText: courierName,
    subText: courierCode !== courierName.toUpperCase() ? courierCode : undefined,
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
  doc.text(
    isPrepaid ? `${courierCode.slice(0, 4)}/PREPAID` : `${courierCode.slice(0, 4)}/COD`,
    boxX + boxW - 3.5,
    y + row2H - 2.5,
    { align: 'right' }
  );

  y += row2H;

  // ---------- ROW 3: Shipping Address (Left, NO BUYER PHONE) | Payment Box (Right) ----------
  const row3H = 36;
  const splitPayX = boxX + boxW * 0.67;
  doc.rect(boxX, y, boxW, row3H);
  doc.line(splitPayX, y, splitPayX, y + row3H);

  // Left: Ship To (Buyer Name, Address, PIN ONLY — Buyer Phone STRICTLY HIDDEN)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text('Shipping Address:', boxX + 3, y + 5.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  const nameClip = doc.splitTextToSize(buyerName.toUpperCase(), boxW * 0.67 - 6);
  doc.text(nameClip.slice(0, 2), boxX + 3, y + 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const addrLines = doc.splitTextToSize(buyerAddress, boxW * 0.67 - 6);
  doc.text(addrLines.slice(0, 3), boxX + 3, y + (nameClip.length > 1 ? 18 : 15.5));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text(`PIN: ${buyerPin}`, boxX + 3, y + row3H - 3.2);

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

  // ---------- ROW 4: Seller Band (Strictly Hardware House) ----------
  const row4H = 14;
  doc.rect(boxX, y, boxW, row4H);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(0, 0, 0);
  doc.text(`Seller: ${brandName}`, boxX + 3, y + 5.2);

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
  const platformLogo = await loadImageForPdf(settings.themeSettings?.logoUrl);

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
  drawFittedImageOrBadge({
    doc,
    asset: platformLogo,
    fallbackText: brandName,
    x: margin + 4,
    y: y + 3,
    maxW: 36,
    maxH: 12,
    align: 'left',
    accentColor: [232, 93, 26],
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
    doc.text(`${brandName} Pickup Hub`, margin + 4, y + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.text(
      `${platformAddress}  |  Hub Support: ${platformSupportPhone}`,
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
}): Promise<void> {
  const {
    subOrder,
    masterOrder,
    settings,
    numBoxes,
    priceMode = 'vendor',
  } = params;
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
  const { courierName, courierCode, courierLogoUrl } =
    resolveCourierPartnerForOrder(subOrder, masterOrder, settings);
  const awbNumber =
    (
      subOrder.awbNumber ||
      subOrder.awbCode ||
      masterOrder?.awbNumber ||
      ''
    ).trim() ||
    `AWB-HH-${subOrder.subOrderId
      .replace(/[^A-Z0-9]/gi, '')
      .slice(-8)
      .toUpperCase()}`;
  const orderDateOnly = formatInvoiceDateOnly(
    subOrder.createdAt || masterOrder?.createdAt
  );
  const resolvedBoxes = Math.max(
    1,
    Math.round(numBoxes ?? subOrder.numBoxes ?? masterOrder?.numBoxes ?? 1)
  );

  const [platformLogo, courierLogo] = await Promise.all([
    loadImageForPdf(settings.themeSettings?.logoUrl),
    loadImageForPdf(courierLogoUrl),
  ]);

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
  drawFittedImageOrBadge({
    doc,
    asset: platformLogo,
    fallbackText: brandName,
    subText: 'B2B HARDWARE',
    x: pageW - margin - 34,
    y: y - 1,
    maxW: 34,
    maxH: 13,
    align: 'right',
    accentColor: [232, 93, 26],
    framedFallback: true,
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
    'To be filled by Courier Pickup Executive (Kept by Seller as proof of pickup)',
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

  // ================= 3. PICKUP FROM (SELLER) & DELIVER TO (BUYER — MASKED PHONE) =================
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

  // Right: DELIVER TO (Buyer) with STRICTLY MASKED Mobile Number (XXXXXX1234)
  const buyerName =
    masterOrder?.customerName || subOrder.customerName || 'Verified Buyer';
  const buyerPhoneRaw =
    masterOrder?.customerPhone ||
    masterOrder?.phone ||
    subOrder.customerPhone ||
    '';
  const maskedBuyerMobile = maskBuyerPhoneLast4(buyerPhoneRaw);
  const buyerAddr =
    masterOrder?.customerAddress ||
    masterOrder?.address ||
    subOrder.customerAddress ||
    'Delivery Address On Record';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('DELIVER TO (Buyer):', midX, rightY);
  rightY += 4.3;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(buyerName, midX, rightY);
  rightY += 4.1;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  doc.text(maskedBuyerMobile, midX, rightY);
  rightY += 4;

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

  let itemsSum = 0;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);

  availableItems.forEach((item, idx) => {
    const qty = Math.max(1, Number(item.qty || item.quantity || 1));
    const unitRate =
      priceMode === 'selling'
        ? Number(
            item.sellingPrice ??
              item.selling_price ??
              item.unitPrice ??
              item.price ??
              0
          )
        : Number(
            item.vendorPrice ??
              item.vendor_price ??
              item.unitPrice ??
              item.price ??
              0
          );
    const lineAmt = round2(unitRate * qty);
    itemsSum = round2(itemsSum + lineAmt);

    const nameTxt = `${item.productName || item.name || 'Hardware Item'}${
      item.variantLabel ? ` (${item.variantLabel})` : ''
    }`;
    const nameLines = doc.splitTextToSize(nameTxt, 88);
    const skuTxt = item.sku || `HH-${String(idx + 1).padStart(3, '0')}`;

    doc.text(String(idx + 1), cSr, y);
    doc.text(nameLines.slice(0, 2), cName, y);
    doc.text(skuTxt.slice(0, 24), cSku, y);
    doc.text(String(qty), cQty, y, { align: 'right' });
    doc.text(fmtRs(lineAmt), cAmt, y, { align: 'right' });

    y += Math.max(1, Math.min(2, nameLines.length)) * 4 + 1.4;
  });

  // Shipping charges & Round off rows matching reference
  const shippingAmt = round2(subOrder.deliveryCharge || 0);
  const rawTotal = round2(itemsSum + shippingAmt);
  const roundedTotal = Math.round(rawTotal);
  const roundOff = round2(roundedTotal - rawTotal);

  doc.text('Shipping charges', cName, y);
  doc.text(fmtRs(shippingAmt), cAmt, y, { align: 'right' });
  y += 4.6;

  doc.text('Round off', cName, y);
  doc.text(fmtRs(roundOff), cAmt, y, { align: 'right' });
  y += 2.6;

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);
  y += 5.4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Total Value:', margin + 124, y);
  doc.text(fmtRs(roundedTotal), cAmt, y, { align: 'right' });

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
    `Generated by ${brandName} | Order: ${subOrder.subOrderId} | AWB: ${awbNumber}`,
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
  const platformEmail = getPlatformEmail(settings);
  const platformPhone = getPlatformSupportPhone(settings);
  const platformGstin = settings.gstSettings?.gstinNumber || '09AABCH2026H1Z5';

  const orderDate = formatInvoiceDateTime(
    subOrder.createdAt || masterOrder?.createdAt
  );
  const invoiceDate = formatInvoiceDateTime(new Date().toISOString());
  const vendorInvNo = `${subOrder.vendorCode || 'V001'}/2627/${
    subOrder.invoiceNumber?.replace(/[^0-9]/g, '').slice(-5) || '00001'
  }`;
  const poRef = `PO/HH/${subOrder.vendorCode || 'V001'}/${subOrder.masterOrderId}`;

  const availableItems = (subOrder.items || []).filter((it) =>
    isInvoiceItemAvailable(it)
  );
  const gstOn = Boolean(
    masterOrder?.gstEnabled ?? settings.gstSettings?.enableGst
  );
  const gstPct = gstOn
    ? Number(masterOrder?.gstPercent ?? settings.gstSettings?.defaultGstPercent ?? 18)
    : 0;

  const platformLogo = await loadImageForPdf(settings.themeSettings?.logoUrl);

  // ================= 1. HEADER =================
  drawFittedImageOrBadge({
    doc,
    asset: platformLogo,
    fallbackText: brandName,
    subText: 'B2B HARDWARE',
    x: pageW - margin - 34,
    y: y - 1,
    maxW: 34,
    maxH: 13,
    align: 'right',
    accentColor: [232, 93, 26],
    framedFallback: true,
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text('TAX INVOICE', pageW / 2, y + 6.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'INVOICE TO VENDOR · SELF-BILLING PURCHASE INVOICE',
    pageW / 2,
    y + 11.4,
    { align: 'center' }
  );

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

  // Left: SELLER (Vendor)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  doc.text('SELLER (Vendor):', margin, leftY);
  leftY += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.7);
  doc.text((subOrder.vendorName || 'Registered Vendor').toUpperCase(), margin, leftY);
  leftY += 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  doc.text(`GSTIN: ${vendorGstin || '—'}`, margin, leftY);
  leftY += 3.9;

  const vAddr = subOrder.vendorAddress || 'Registered Vendor Address';
  const vPin = extractPincode(vAddr, subOrder.vendorPickupPincode);
  const vAddrFull = vPin && !vAddr.includes(vPin) ? `${vAddr} - ${vPin}` : vAddr;
  const vLines = doc.splitTextToSize(vAddrFull, contentW * 0.46);
  doc.text(vLines, margin, leftY);
  leftY += vLines.length * 3.8;

  // Right: BUYER (Hardware House)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  doc.text(`BUYER (${brandName}):`, midX, rightY);
  rightY += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.7);
  doc.text(brandName.toUpperCase(), midX, rightY);
  rightY += 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(30, 41, 59);
  const pLines = doc.splitTextToSize(platformAddress, contentW * 0.46);
  doc.text(pLines, midX, rightY);
  rightY += pLines.length * 3.8 + 0.5;

  doc.text(`GSTIN/UIN: ${platformGstin}`, midX, rightY);
  rightY += 3.8;
  doc.text(`E-Mail: ${platformEmail}`, midX, rightY);
  rightY += 3.8;
  doc.text(`Support: ${platformPhone}`, midX, rightY);
  rightY += 3.8;

  y = Math.max(leftY, rightY) + 6;

  // ================= 4. ITEMS TABLE (Strictly vendor_price ONLY — NO SHIPPING CHARGES) =================
  const colSku = margin;
  const colProd = margin + 27;
  const colHsn = margin + 84;
  const colQty = margin + 104;
  const colTp = margin + 129;
  const colGst = margin + 141;
  const colRateEx = margin + 161;
  const colAmtEx = pageW - margin;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.55);
  doc.line(margin, y, pageW - margin, y);
  y += 4.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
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

  const hsnGroups = new Map<
    string,
    { hsn: string; taxable: number; gstPct: number; taxAmt: number }
  >();

  let sumExclGst = 0;
  let sumTax = 0;
  let sumVendorGross = 0;

  availableItems.forEach((item, idx) => {
    const qty = Math.max(1, Number(item.qty || item.quantity || 1));
    // Strictly vendor_price ONLY — zero shipping charges & zero admin selling_price
    const tpIncl = round2(
      Number(
        item.vendorPrice ?? item.vendor_price ?? item.unitPrice ?? item.price ?? 0
      )
    );
    const lineGross = round2(tpIncl * qty);
    const rateEx = gstOn ? round2(tpIncl / (1 + gstPct / 100)) : tpIncl;
    const amtEx = gstOn ? round2(lineGross / (1 + gstPct / 100)) : lineGross;
    const lineTax = gstOn ? round2(lineGross - amtEx) : 0;
    const hsn = String(item.hsnCode || item.hsn_code || '').trim() || '-';

    sumVendorGross = round2(sumVendorGross + lineGross);
    sumExclGst = round2(sumExclGst + amtEx);
    sumTax = round2(sumTax + lineTax);

    const gKey = `${hsn}::${gstPct}`;
    const existing = hsnGroups.get(gKey) || {
      hsn,
      taxable: 0,
      gstPct,
      taxAmt: 0,
    };
    existing.taxable = round2(existing.taxable + amtEx);
    existing.taxAmt = round2(existing.taxAmt + lineTax);
    hsnGroups.set(gKey, existing);

    const skuText = item.sku || `VND-${String(idx + 1).padStart(3, '0')}`;
    const skuLines = doc.splitTextToSize(skuText, 25);
    const prodLabel = `${item.productName || item.name || 'Item'}${
      item.variantLabel ? ` (${item.variantLabel})` : ''
    }`;
    const prodLines = doc.splitTextToSize(prodLabel, 54);
    const rowLines = Math.max(skuLines.length, prodLines.length, 1);

    if (y + rowLines * 3.8 > 248) {
      doc.addPage();
      y = 18;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    doc.text(skuLines.slice(0, 2), colSku, y);
    doc.text(prodLines.slice(0, 2), colProd, y);
    doc.text(hsn, colHsn, y);
    doc.text(String(qty), colQty, y, { align: 'right' });
    doc.text(fmtNum(tpIncl), colTp, y, { align: 'right' });
    doc.text(`${gstPct}%`, colGst, y, { align: 'right' });
    doc.text(fmtNum(rateEx), colRateEx, y, { align: 'right' });
    doc.text(fmtNum(amtEx), colAmtEx, y, { align: 'right' });

    y += Math.max(2, Math.min(2, rowLines)) * 3.7 + 1.8;
  });

  // Bottom table divider (NO shipping charges added!)
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(margin, y, pageW - margin, y);
  y += 5.2;

  // ================= 5. RIGHT-ALIGNED VENDOR PAYOUT TOTALS =================
  const totLabelX = margin + contentW * 0.54;
  const commRate = Number(subOrder.commissionRate ?? 0);
  const commAmt =
    subOrder.status === 'Cancelled'
      ? 0
      : round2((sumVendorGross * commRate) / 100);
  const netVendorPayout =
    subOrder.status === 'Cancelled'
      ? 0
      : round2(Math.max(0, sumVendorGross - commAmt));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  doc.text('Sub-total (excl. GST):', totLabelX, y);
  doc.text(fmtNum(sumExclGst), pageW - margin, y, { align: 'right' });
  y += 4.6;

  if (gstOn) {
    doc.text(`IGST / GST (${gstPct}%):`, totLabelX, y);
    doc.text(fmtNum(sumTax), pageW - margin, y, { align: 'right' });
    y += 4.6;
  }

  if (commRate > 0) {
    doc.setTextColor(185, 28, 28);
    doc.text(`Platform Commission (${commRate}%):`, totLabelX, y);
    doc.text(`-${fmtNum(commAmt)}`, pageW - margin, y, { align: 'right' });
    y += 4.6;
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(totLabelX, y - 2, pageW - margin, y - 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.6);
  doc.setTextColor(15, 23, 42);
  doc.text('Net Payable (INR):', totLabelX, y + 2.5);
  doc.text(fmtNum(netVendorPayout), pageW - margin, y + 2.5, {
    align: 'right',
  });
  y += 9;

  // ================= 6. HSN/SAC SUMMARY TABLE =================
  if (y > 245) {
    doc.addPage();
    y = 18;
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 4.5;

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
  doc.text('GST%', hCol3, y, { align: 'right' });
  doc.text('GST Amt', hCol4, y, { align: 'right' });
  doc.text('Total Tax', hCol5, y, { align: 'right' });

  y += 2.2;
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageW - margin, y);
  y += 4.3;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  Array.from(hsnGroups.values()).forEach((grp) => {
    doc.text(grp.hsn, hCol1, y);
    doc.text(fmtNum(grp.taxable), hCol2, y, { align: 'right' });
    doc.text(`${grp.gstPct}%`, hCol3, y, { align: 'right' });
    doc.text(fmtNum(grp.taxAmt), hCol4, y, { align: 'right' });
    doc.text(fmtNum(grp.taxAmt), hCol5, y, { align: 'right' });
    y += 4.4;
  });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(margin, y - 2, pageW - margin, y - 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Total', hCol1, y + 2);
  doc.text(fmtNum(sumExclGst), hCol2, y + 2, { align: 'right' });
  doc.text(fmtNum(sumTax), hCol4, y + 2, { align: 'right' });
  doc.text(fmtNum(sumTax), hCol5, y + 2, { align: 'right' });

  y += 4.4;
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  // ================= 7. BOTTOM BULLET NOTES =================
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(`• ${brandName} is the Buyer — Vendor is the Seller.`, margin, y);
  y += 4;
  doc.text('• All amounts are in INR (Rs.).', margin, y);
  y += 4;
  doc.text(
    '• Priced strictly at Vendor Price (NO shipping charges included).',
    margin,
    y
  );
  y += 4;
  doc.text(
    `• This is a self-billing purchase invoice generated by ${brandName} on behalf of the vendor.`,
    margin,
    y
  );

  const safeName = `Invoice-To-Vendor-${subOrder.subOrderId.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
  savePdfDocSafe(doc, safeName);
}
