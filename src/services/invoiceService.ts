import { jsPDF } from 'jspdf';
import {
  InvoiceLineItemSnapshot,
  InvoiceSnapshot,
  Order,
  OrderItemSnapshot,
  StoreSettings,
  VendorDispatchMode,
  VendorSubOrder,
} from '../types/store';
import {
  getPlatformAddress,
  getPlatformBrandName,
  getPlatformSupportPhone,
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

/**
 * Converts a number into Indian Rupees in Words (supporting Thousands, Lakhs, Crores).
 * Example: 3450 -> "Rupees Three Thousand Four Hundred Fifty Only"
 */
export function numberToIndianRupeesWords(amount: number): string {
  const rounded = Math.max(0, Math.round(amount));
  if (rounded === 0) return 'Rupees Zero Only';

  let n = rounded;
  const parts: string[] = [];

  const crores = Math.floor(n / 10000000);
  n %= 10000000;
  if (crores > 0) {
    parts.push(`${twoDigitsToWords(crores)} Crore`);
  }

  const lakhs = Math.floor(n / 100000);
  n %= 100000;
  if (lakhs > 0) {
    parts.push(`${twoDigitsToWords(lakhs)} Lakh`);
  }

  const thousands = Math.floor(n / 1000);
  n %= 1000;
  if (thousands > 0) {
    parts.push(`${twoDigitsToWords(thousands)} Thousand`);
  }

  const hundreds = Math.floor(n / 100);
  n %= 100;
  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} Hundred`);
  }

  if (n > 0) {
    parts.push(twoDigitsToWords(n));
  }

  return `Rupees ${parts.join(' ')} Only`;
}

/**
 * Scans all existing orders and sub-orders to generate the next sequential
 * vendor invoice number(s) in exact format: `INV-HH-2026-0001`, `INV-HH-2026-0002`, etc.
 */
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

function buildLineItemSnapshots(
  items: OrderItemSnapshot[],
  gstEnabled: boolean,
  gstPercent: number
): InvoiceLineItemSnapshot[] {
  const halfGst = Number((gstPercent / 2).toFixed(2));
  return items.map((item, idx) => {
    const qty = Number(item.qty || item.quantity || 1);
    const unitRate = Number(item.unitPrice || item.price || 0);
    const taxableValue = Number(item.total || item.subtotal || qty * unitRate);
    const lineTax = gstEnabled
      ? Math.round((taxableValue * gstPercent) / 100)
      : 0;
    const cgstAmount = gstEnabled ? Math.floor(lineTax / 2) : 0;
    const sgstAmount = gstEnabled ? lineTax - cgstAmount : 0;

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
      lineTotal: taxableValue + lineTax,
    };
  });
}

/**
 * Builds an immutable InvoiceSnapshot for a specific Vendor Sub-Order.
 * Once stored at checkout, future product price or GST changes NEVER alter this invoice.
 */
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
  const cgstTotal = params.gstEnabled ? Math.floor(params.taxAmount / 2) : 0;
  const sgstTotal = params.gstEnabled ? params.taxAmount - cgstTotal : 0;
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

/**
 * Ensures any VendorSubOrder (including legacy saved sub-orders) has an immutable `invoiceSnapshot`.
 */
export function ensureSubOrderInvoiceSnapshot(
  subOrder: VendorSubOrder,
  masterOrder: Partial<Order>,
  settings: StoreSettings,
  fallbackIndex = 1
): InvoiceSnapshot {
  if (subOrder.invoiceSnapshot && subOrder.invoiceSnapshot.invoiceNumber) {
    return subOrder.invoiceSnapshot;
  }

  const invNo =
    subOrder.invoiceNumber || formatVendorInvoiceNumber(fallbackIndex);
  const gstEnabled = Boolean(
    masterOrder.gstEnabled ?? (subOrder.taxAmount && subOrder.taxAmount > 0)
  );
  const gstPercent = masterOrder.gstPercent ?? 18;

  return buildSubOrderInvoiceSnapshot({
    invoiceNumber: invNo,
    masterOrderId: subOrder.masterOrderId || masterOrder.id || 'OD0001',
    subOrderId: subOrder.subOrderId,
    createdAt: subOrder.createdAt || masterOrder.createdAt || new Date().toISOString(),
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

/**
 * Builds a Combined Master Order Summary InvoiceSnapshot (useful when a customer or Super Admin
 * wants a single combined summary sheet across all vendors in `OD0001`).
 */
export function buildMasterOrderCombinedSnapshot(
  order: Order,
  settings: StoreSettings
): InvoiceSnapshot {
  if (order.masterInvoiceSnapshot) {
    return order.masterInvoiceSnapshot;
  }

  const subOrders = order.subOrders || [];
  if (subOrders.length === 1) {
    return ensureSubOrderInvoiceSnapshot(subOrders[0], order, settings, 1);
  }

  const vendorLabels = Array.from(
    new Set(
      subOrders.map((s) => `[${s.vendorCode}] ${s.vendorName}`)
    )
  ).join(', ');

  const vendorCodes = Array.from(
    new Set(subOrders.map((s) => s.vendorCode))
  ).join('+');

  const gstEnabled = Boolean(
    order.gstEnabled ?? (order.taxAmount && order.taxAmount > 0)
  );
  const gstPercent = order.gstPercent ?? 18;
  const advancePaid = order.advancePayableNow ?? 2 * order.deliveryCharge;
  const codBalance =
    order.remainingCodBalance ?? Math.max(0, order.grandTotal - advancePaid);

  return buildSubOrderInvoiceSnapshot({
    invoiceNumber: order.invoiceNumber || `INV-HH-2026-0001`,
    masterOrderId: order.id,
    subOrderId: `${order.id} (${subOrders.length} Vendor Sub-Orders)`,
    createdAt: order.createdAt,
    vendorId: 'multi-vendor',
    vendorCode: vendorCodes || 'V001',
    vendorName: vendorLabels || settings.storeName,
    vendorAddress: settings.address || 'Dadri, Greater Noida, UP',
    vendorPickupPincode:
      settings.logisticsSettings?.pickupPincode || '203207',
    vendorPhone: settings.displayPhone || '+91 7830831124',
    customerName: order.customerName,
    customerPhone: order.customerPhone || order.phone,
    customerAddress: order.customerAddress || order.address,
    items: order.items,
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

function formatInrPdf(n: number): string {
  return `Rs. ${Math.round(n).toLocaleString('en-IN')}`;
}

/**
 * Direct A4 Laser-Print Style PDF Invoice Generator (Amazon / Flipkart / Meesho B2B format)
 * Works seamlessly inside mobile browsers AND Android WebView APKs.
 */
export function generateInvoicePDF(
  snapshot: InvoiceSnapshot,
  fileNameOverride?: string
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const margin = 12;
  const contentW = pageW - margin * 2; // 186mm
  let y = 12;

  // Outer A4 Frame Border
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.rect(margin, y, contentW, 273);

  // ================= 1. TOP HEADER =================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text((snapshot.platformName || 'HARDWARE HOUSE').toUpperCase(), margin + 4, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `B2B Multi-Vendor Hardware Marketplace · ${snapshot.platformLocation}`,
    margin + 4,
    y + 13
  );
  doc.text(
    `Support / WhatsApp: ${snapshot.platformSupportPhone}`,
    margin + 4,
    y + 17.5
  );

  // Right Header: TAX INVOICE or BILL OF SUPPLY / ORDER INVOICE
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text(snapshot.invoiceType, pageW - margin - 4, y + 7.5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Original for Recipient', pageW - margin - 4, y + 11.8, {
    align: 'right',
  });

  // Visual Barcode Bars for Sub-Order ID
  const barcodeX = pageW - margin - 48;
  const barcodeY = y + 13.5;
  doc.setFillColor(15, 23, 42);
  const barWidths = [
    1.1, 0.5, 1.4, 0.6, 0.6, 1.2, 0.5, 1.5, 0.7, 0.5, 1.2, 0.6, 1.1, 0.5, 1.4,
    0.6, 1.1, 0.5, 1.3, 0.6, 0.8, 1.2, 0.5, 1.1,
  ];
  let bx = barcodeX;
  barWidths.forEach((bw, idx) => {
    if (idx % 2 === 0) {
      doc.rect(bx, barcodeY, bw, 5.2, 'F');
    }
    bx += bw + 0.65;
  });
  doc.setFont('courier', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  doc.text(snapshot.subOrderId, pageW - margin - 4, barcodeY + 7.5, {
    align: 'right',
  });

  y += 23;
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);

  // ================= 2. 2-COLUMN PARTY & ORDER METADATA GRID =================
  const colMid = margin + contentW * 0.52;
  const metaBoxH = 42;

  // Vertical divider
  doc.line(colMid, y, colMid, y + metaBoxH);

  // Left Top: Sold By (Hardware House ONLY — Strict Vendor Privacy)
  const soldByBrand = (snapshot.platformName || 'Hardware House').toUpperCase();
  const soldByAddress =
    snapshot.platformAddress ||
    snapshot.platformLocation ||
    'Railway Road, Dadri, Greater Noida, UP - 203207';
  const soldByPhone = snapshot.platformSupportPhone || '+91 7830831124';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('SOLD BY:', margin + 4, y + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${soldByBrand} — B2B Hardware Marketplace`,
    margin + 4,
    y + 10.2
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const platformAddrLines = doc.splitTextToSize(
    `Address: ${soldByAddress}`,
    contentW * 0.5 - 6
  );
  doc.text(platformAddrLines, margin + 4, y + 15);
  const phoneY = y + 15 + Math.max(1, platformAddrLines.length) * 4.2 + 1;
  doc.text(`Support: ${soldByPhone}`, margin + 4, phoneY);
  if (snapshot.gstState.gstEnabled && snapshot.gstState.gstinNumber) {
    doc.setFont('helvetica', 'bold');
    doc.text(`GSTIN: ${snapshot.gstState.gstinNumber}`, margin + 4, phoneY + 4.5);
  }

  // Right Box: Invoice & Order Metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('INVOICE & ORDER DETAILS:', colMid + 4, y + 5);

  const metaRows: Array<[string, string]> = [
    ['Invoice Number:', snapshot.invoiceNumber],
    ['Master Order ID:', snapshot.masterOrderId],
    ['Sub-Order ID:', snapshot.subOrderId],
    ['Order Date:', snapshot.orderDate],
    ['Invoice Date:', snapshot.invoiceDate],
    ['Payment Mode:', snapshot.paymentMethodLabel],
  ];

  let my = y + 10;
  metaRows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(label, colMid + 4, my);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const valLines = doc.splitTextToSize(val, contentW * 0.48 - 34);
    doc.text(valLines[0] || '', colMid + 31, my);
    my += 5.1;
  });

  y += metaBoxH;
  doc.line(margin, y, pageW - margin, y);

  // Billing & Shipping Address Row
  const buyerBoxH = 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('BILLING & SHIPPING ADDRESS (BUYER / RETAILER):', margin + 4, y + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${snapshot.customerDetails.name} (Ph: +91 ${snapshot.customerDetails.phone.replace(/^91/, '')})`,
    margin + 4,
    y + 10.5
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const buyerAddrLines = doc.splitTextToSize(
    `Delivery Address: ${snapshot.customerDetails.address}`,
    contentW - 8
  );
  doc.text(buyerAddrLines, margin + 4, y + 15.5);

  y += buyerBoxH;
  doc.line(margin, y, pageW - margin, y);

  // ================= 3. ITEMIZED PRODUCT TABLE =================
  const gstOn = snapshot.gstState.gstEnabled;

  // Table Header Background
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentW, 8, 'F');
  doc.line(margin, y + 8, pageW - margin, y + 8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);

  if (gstOn) {
    doc.text('Sr', margin + 2.5, y + 5.3);
    doc.text('Product & Variant Description', margin + 10, y + 5.3);
    doc.text('HSN', margin + 94, y + 5.3);
    doc.text('Qty', margin + 112, y + 5.3, { align: 'right' });
    doc.text('Rate', margin + 130, y + 5.3, { align: 'right' });
    doc.text('CGST', margin + 148, y + 5.3, { align: 'right' });
    doc.text('SGST', margin + 165, y + 5.3, { align: 'right' });
    doc.text('Total', pageW - margin - 3, y + 5.3, { align: 'right' });
  } else {
    doc.text('Sr', margin + 3, y + 5.3);
    doc.text('Product & Variant Description', margin + 11, y + 5.3);
    doc.text('HSN', margin + 102, y + 5.3);
    doc.text('Qty', margin + 128, y + 5.3, { align: 'right' });
    doc.text('Unit Price (Rs.)', margin + 156, y + 5.3, { align: 'right' });
    doc.text('Line Total (Rs.)', pageW - margin - 3, y + 5.3, {
      align: 'right',
    });
  }

  y += 8;

  snapshot.items.forEach((item) => {
    const descTitle = `${item.productName}`;
    const safeBrand =
      item.brand &&
      snapshot.vendorDetails?.shopName &&
      item.brand.trim().toLowerCase() ===
        snapshot.vendorDetails.shopName.trim().toLowerCase()
        ? 'Hardware House'
        : item.brand || 'Hardware House';
    const descSub = `Variant: ${item.variantLabel} | Brand: ${safeBrand} | SKU: ${item.sku}`;
    const displayHsn = (item.hsnCode || '').trim() || '-';
    const rowH = 11.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);

    if (gstOn) {
      doc.text(String(item.srNo), margin + 2.5, y + 4.5);
      const clippedTitle = doc.splitTextToSize(descTitle, 80)[0] || descTitle;
      doc.text(clippedTitle, margin + 10, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(71, 85, 105);
      const clippedSub = doc.splitTextToSize(descSub, 80)[0] || descSub;
      doc.text(clippedSub, margin + 10, y + 8.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(displayHsn, margin + 94, y + 5.5);
      doc.text(String(item.qty), margin + 112, y + 5.5, { align: 'right' });
      doc.text(
        item.unitRate.toLocaleString('en-IN'),
        margin + 130,
        y + 5.5,
        { align: 'right' }
      );
      doc.text(
        `${item.cgstAmount.toLocaleString('en-IN')}`,
        margin + 148,
        y + 5.5,
        { align: 'right' }
      );
      doc.text(
        `${item.sgstAmount.toLocaleString('en-IN')}`,
        margin + 165,
        y + 5.5,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'bold');
      doc.text(
        item.lineTotal.toLocaleString('en-IN'),
        pageW - margin - 3,
        y + 5.5,
        { align: 'right' }
      );
    } else {
      doc.text(String(item.srNo), margin + 3, y + 4.5);
      const clippedTitle =
        doc.splitTextToSize(descTitle, 88)[0] || descTitle;
      doc.text(clippedTitle, margin + 11, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      const clippedSub = doc.splitTextToSize(descSub, 88)[0] || descSub;
      doc.text(clippedSub, margin + 11, y + 8.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(displayHsn, margin + 102, y + 5.8);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.text(`${item.qty} ${item.unit}`, margin + 128, y + 5.8, {
        align: 'right',
      });
      doc.text(
        formatInrPdf(item.unitRate),
        margin + 156,
        y + 5.8,
        { align: 'right' }
      );
      doc.text(
        formatInrPdf(item.taxableValue),
        pageW - margin - 3,
        y + 5.8,
        { align: 'right' }
      );
    }

    y += rowH;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
  });

  doc.setDrawColor(15, 23, 42);
  doc.line(margin, y, pageW - margin, y);

  // ================= 4. TOTALS, AMOUNT IN WORDS & PARTIAL COD BOX =================
  const totalsTopY = y;

  // Left Side: Amount in Words
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('AMOUNT IN WORDS (INDIAN RUPEES):', margin + 4, totalsTopY + 6);

  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  const wordsLines = doc.splitTextToSize(
    snapshot.totals.amountInWords,
    contentW * 0.52 - 8
  );
  doc.text(wordsLines, margin + 4, totalsTopY + 11.5);

  // Right Side: Subtotal, Delivery, GST, Grand Total
  const rightColX = margin + contentW * 0.55;
  let ty = totalsTopY + 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Items Subtotal:', rightColX, ty);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    formatInrPdf(snapshot.totals.subtotal),
    pageW - margin - 4,
    ty,
    { align: 'right' }
  );

  ty += 5.5;
  if (gstOn) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Total GST (${snapshot.gstState.gstPercent}% · CGST + SGST):`,
      rightColX,
      ty
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(
      formatInrPdf(snapshot.totals.taxAmount),
      pageW - margin - 4,
      ty,
      { align: 'right' }
    );
    ty += 5.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text('Logistics / Delivery Charge:', rightColX, ty);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    formatInrPdf(snapshot.totals.deliveryCharge),
    pageW - margin - 4,
    ty,
    { align: 'right' }
  );

  ty += 6.5;
  doc.setDrawColor(15, 23, 42);
  doc.line(rightColX, ty - 4, pageW - margin - 2, ty - 4);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('GRAND TOTAL:', rightColX, ty);
  doc.text(
    formatInrPdf(snapshot.totals.grandTotal),
    pageW - margin - 4,
    ty,
    { align: 'right' }
  );

  y = Math.max(totalsTopY + 24, ty + 5);
  doc.line(margin, y, pageW - margin, y);

  // Highlighted Payment Settlement Box (Partial COD Breakdown)
  y += 4;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.rect(margin + 4, y, contentW - 8, 22, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(21, 128, 61);
  doc.text(
    'Less: Advance Paid Online (2x Delivery Charge):',
    margin + 8,
    y + 7
  );
  doc.text(
    `- ${formatInrPdf(snapshot.totals.advancePaidOnline)}`,
    pageW - margin - 8,
    y + 7,
    { align: 'right' }
  );

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin + 8, y + 10.5, pageW - margin - 8, y + 10.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    'BALANCE PAYABLE ON DELIVERY (COD):',
    margin + 8,
    y + 17.5
  );
  doc.text(
    formatInrPdf(snapshot.totals.codBalancePayable),
    pageW - margin - 8,
    y + 17.5,
    { align: 'right' }
  );

  y += 28;

  // ================= 5. PROFESSIONAL FOOTER & SIGNATORY =================
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('B2B Claim Protection & Return Policy:', margin + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    '1. Every sub-order is packed under mandatory video verification before dispatch.',
    margin + 4,
    y + 10.5
  );
  doc.text(
    '2. Please record an unboxing video at delivery for any transit shortage or claim resolution.',
    margin + 4,
    y + 14.5
  );

  // Right Authorized Signatory (Hardware House ONLY)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `For ${snapshot.platformName || 'Hardware House'}`,
    pageW - margin - 6,
    y + 7,
    { align: 'right' }
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Authorized Signatory', pageW - margin - 6, y + 18, {
    align: 'right',
  });

  // Computer-generated note at bottom of A4 frame
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'This is a computer-generated invoice and does not require a physical signature.',
    pageW / 2,
    281,
    { align: 'center' }
  );

  const safeFileName =
    fileNameOverride ||
    `${snapshot.invoiceNumber}-${snapshot.subOrderId.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;

  savePdfDocSafe(doc, safeFileName);
}

function savePdfDocSafe(doc: jsPDF, fileName: string): void {
  try {
    doc.save(fileName);
  } catch {
    try {
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 200);
    } catch {
      // ignore
    }
  }
}

function drawBarcodeBlock(
  doc: jsPDF,
  x: number,
  y: number,
  codeText: string,
  width = 56
): void {
  doc.setFillColor(15, 23, 42);
  const bars = [
    1.2, 0.5, 1.5, 0.6, 0.7, 1.3, 0.5, 1.6, 0.6, 0.6, 1.4, 0.6, 1.1, 0.5, 1.5,
    0.7, 1.2, 0.5, 1.4, 0.6, 0.9, 1.3, 0.5, 1.2, 0.6, 1.4,
  ];
  let bx = x;
  bars.forEach((bw, idx) => {
    if (bx + bw <= x + width) {
      if (idx % 2 === 0) {
        doc.rect(bx, y, bw, 8.5, 'F');
      }
      bx += bw + 0.65;
    }
  });
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(codeText, x + width / 2, y + 12, { align: 'center' });
}

/**
 * Generates a strict privacy-enforced Vendor PDF Slip based on the vendor's active dispatch mode:
 * - Mode 1 (`hub_pickup`): Hub Packing Slip (Order ID + Item table + HSN + Qty, ZERO buyer info)
 * - Mode 2 (`courier_label`): Shipping Label Slip (Order ID, Barcode AWB/Order block, Ship-To Name & Address with Masked Phone `XXXXXX` + Platform Support Phone, Return-To Hardware House address, Item/HSN summary)
 * - Mode 3 (`self_transport`): Transport Dispatch Slip (Buyer Name, Full Address, Platform Support Phone — never buyer's real phone — and Item/HSN table)
 */
export function generateVendorDispatchSlipPDF(params: {
  mode: VendorDispatchMode;
  subOrder: VendorSubOrder;
  masterOrder?: Order | null;
  settings: StoreSettings;
}): void {
  const { mode, subOrder, masterOrder, settings } = params;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 12;

  const brandName = getPlatformBrandName(settings).toUpperCase();
  const platformAddress = getPlatformAddress(settings);
  const platformSupportPhone = getPlatformSupportPhone(settings);

  const buyerName =
    masterOrder?.customerName || subOrder.customerName || 'Verified Buyer';
  const buyerAddress =
    masterOrder?.customerAddress ||
    masterOrder?.address ||
    subOrder.customerAddress ||
    'Address On Record';
  const courierName =
    subOrder.courierName ||
    subOrder.logisticsPartner ||
    masterOrder?.courierName ||
    settings.logisticsSettings?.partnerName ||
    'Standard B2B Courier';
  const awbNumber =
    subOrder.awbNumber ||
    subOrder.awbCode ||
    masterOrder?.awbNumber ||
    `AWB-HH-${subOrder.subOrderId.replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase()}`;
  const orderDate = formatInvoiceDateTime(
    subOrder.createdAt || masterOrder?.createdAt
  );
  const totalUnits = (subOrder.items || []).reduce(
    (sum, i) => sum + Number(i.qty || i.quantity || 1),
    0
  );

  // Outer Frame
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.rect(margin, y, contentW, 273);

  // Header
  const slipTitle =
    mode === 'hub_pickup'
      ? 'HUB PACKING SLIP'
      : mode === 'courier_label'
      ? 'COURIER SHIPPING LABEL'
      : 'TRANSPORT DISPATCH SLIP';

  const slipSubtitle =
    mode === 'hub_pickup'
      ? 'Mode 1: Admin / Hub Pickup (Strict Privacy — Zero Buyer Details)'
      : mode === 'courier_label'
      ? 'Mode 2: Courier Partner Shipping Label (Masked Buyer Phone)'
      : 'Mode 3: Vendor Self-Transport / Bilty Dispatch (Platform Support Contact Only)';

  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y, contentW, 18, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(brandName, margin + 4, y + 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(slipSubtitle, margin + 4, y + 13.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(250, 204, 21);
  doc.text(slipTitle, pageW - margin - 4, y + 9.5, { align: 'right' });

  y += 20;

  // Order & Barcode Header Band
  const bandH = 22;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(margin, y + bandH, pageW - margin, y + bandH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('SUB-ORDER / DISPATCH ID:', margin + 4, y + 5.5);
  doc.setFont('courier', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(subOrder.subOrderId, margin + 4, y + 11.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Master Order: ${subOrder.masterOrderId}  |  Vendor: ${subOrder.vendorCode}  |  Date: ${orderDate}`,
    margin + 4,
    y + 17.2
  );

  // Barcode right side
  drawBarcodeBlock(
    doc,
    pageW - margin - 62,
    y + 3.5,
    mode === 'courier_label' ? awbNumber : subOrder.subOrderId,
    58
  );

  y += bandH;

  // Mode-specific Party & Routing Block
  if (mode === 'hub_pickup') {
    const boxH = 26;
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, boxH, 'F');
    doc.line(margin, y + boxH, pageW - margin, y + boxH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('DISPATCH TO:', margin + 4, y + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Hardware House Pickup Hub', margin + 4, y + 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const hubAddrLines = doc.splitTextToSize(
      `Hub Address: ${platformAddress}  |  Hub Support: ${platformSupportPhone}`,
      contentW - 8
    );
    doc.text(hubAddrLines, margin + 4, y + 18.2);
    y += boxH;
  } else if (mode === 'courier_label') {
    // Courier & Payment Strip
    const stripH = 16;
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, stripH, 'F');
    doc.line(margin, y + stripH, pageW - margin, y + stripH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`COURIER: ${courierName}`, margin + 4, y + 6.5);
    doc.setFont('courier', 'bold');
    doc.setFontSize(9);
    doc.text(`AWB NO: ${awbNumber}`, margin + 4, y + 12.5);

    const isPrepaid = (subOrder.codBalanceToCollect ?? 0) <= 0;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(
      isPrepaid
        ? 'PREPAID SHIPMENT'
        : `PARTIAL COD — COLLECT ${formatInrPdf(subOrder.codBalanceToCollect)}`,
      pageW - margin - 4,
      y + 9.5,
      { align: 'right' }
    );
    y += stripH;

    // 2-Column: Ship To (Masked Phone) & Return To (Hardware House)
    const partyH = 40;
    const midX = margin + contentW * 0.56;
    doc.line(midX, y, midX, y + partyH);
    doc.line(margin, y + partyH, pageW - margin, y + partyH);

    // Ship To
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('SHIP TO (BUYER):', margin + 4, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(buyerName, margin + 4, y + 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    const addrLines = doc.splitTextToSize(buyerAddress, contentW * 0.56 - 8);
    doc.text(addrLines.slice(0, 3), margin + 4, y + 16.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Phone: XXXXXX | Support: ${platformSupportPhone}`,
      margin + 4,
      y + 34.5
    );

    // Return To (Hardware House ONLY)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('RETURN TO (IF UNDELIVERED):', midX + 4, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(brandName, midX + 4, y + 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    const retLines = doc.splitTextToSize(platformAddress, contentW * 0.44 - 8);
    doc.text(retLines.slice(0, 3), midX + 4, y + 16.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.text(`Support: ${platformSupportPhone}`, midX + 4, y + 34.5);

    y += partyH;
  } else {
    // Mode 3: Self-Transport (Full Buyer Address + Platform Support Phone ONLY)
    const partyH = 38;
    doc.setFillColor(255, 251, 235);
    doc.rect(margin, y, contentW, partyH, 'F');
    doc.line(margin, y + partyH, pageW - margin, y + partyH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(120, 53, 15);
    doc.text(
      'DELIVER TO (TRANSPORT / BILTY CONSIGNEE):',
      margin + 4,
      y + 6
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(buyerName, margin + 4, y + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(30, 41, 59);
    const transportAddrLines = doc.splitTextToSize(
      `Delivery Address: ${buyerAddress}`,
      contentW - 8
    );
    doc.text(transportAddrLines.slice(0, 3), margin + 4, y + 17.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Buyer Contact (Via Platform): ${platformSupportPhone}`,
      margin + 4,
      y + 33
    );

    y += partyH;
  }

  // Items Manifest Table (Sr | Product & Variant Description | HSN | Qty)
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentW, 8.5, 'F');
  doc.line(margin, y + 8.5, pageW - margin, y + 8.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Sr', margin + 3, y + 5.6);
  doc.text('Product & Variant Description', margin + 12, y + 5.6);
  doc.text('HSN', margin + 132, y + 5.6);
  doc.text('Qty', pageW - margin - 4, y + 5.6, { align: 'right' });

  y += 8.5;

  (subOrder.items || []).forEach((item, idx) => {
    const rowH = 11.5;
    const prodName = item.productName || item.name || item.title || 'Hardware Item';
    const variantTxt = `Variant: ${item.variantLabel || item.unit || 'Standard'}${
      item.sku ? ` | SKU: ${item.sku}` : ''
    }`;
    const hsn = String(item.hsnCode || item.hsn_code || '').trim() || '-';
    const qty = Number(item.qty || item.quantity || 1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(String(idx + 1), margin + 3, y + 4.8);
    const titleClip = doc.splitTextToSize(prodName, 114)[0] || prodName;
    doc.text(titleClip, margin + 12, y + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    const subClip = doc.splitTextToSize(variantTxt, 114)[0] || variantTxt;
    doc.text(subClip, margin + 12, y + 9);

    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(hsn, margin + 132, y + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(`${qty} ${item.unit || 'pcs'}`, pageW - margin - 4, y + 6, {
      align: 'right',
    });

    y += rowH;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
  });

  // Summary Strip
  doc.setDrawColor(15, 23, 42);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Total Line Items: ${(subOrder.items || []).length} SKUs  |  Total Units: ${totalUnits}  |  Est. Weight: ${subOrder.estimatedWeightKg} kg`,
    margin + 4,
    y
  );

  // Footer
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated by ${brandName} Dispatch System · Support: ${platformSupportPhone}`,
    pageW / 2,
    280,
    { align: 'center' }
  );

  const prefix =
    mode === 'hub_pickup'
      ? 'Hub-Packing-Slip'
      : mode === 'courier_label'
      ? 'Shipping-Label'
      : 'Transport-Dispatch-Slip';
  const safeFileName = `${prefix}-${subOrder.subOrderId.replace(/[^A-Z0-9_-]/gi, '_')}.pdf`;
  savePdfDocSafe(doc, safeFileName);
}

