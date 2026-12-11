import { OrderItemSnapshot, Product } from '../types/store';

export const SHIPPING_SAC_CODE = '996812';
export const SHIPPING_GST_PERCENT = 18;

export type GstSupplyType = 'interstate' | 'intrastate';
export type BillingSide = 'buyer' | 'vendor';

export interface IndianStateInfo {
  code: string;
  name: string;
  aliases: string[];
}

/**
 * Official Indian GST State / UT Codes (GSTIN first 2 digits)
 */
export const INDIAN_GST_STATES: IndianStateInfo[] = [
  { code: '01', name: 'Jammu and Kashmir', aliases: ['jammu', 'kashmir', 'j&k', 'srinagar'] },
  { code: '02', name: 'Himachal Pradesh', aliases: ['himachal', 'shimla'] },
  { code: '03', name: 'Punjab', aliases: ['punjab', 'ludhiana', 'amritsar', 'jalandhar', 'patiala'] },
  { code: '04', name: 'Chandigarh', aliases: ['chandigarh'] },
  { code: '05', name: 'Uttarakhand', aliases: ['uttarakhand', 'uttaranchal', 'dehradun', 'haridwar', 'roorkee'] },
  { code: '06', name: 'Haryana', aliases: ['haryana', 'gurgaon', 'gurugram', 'faridabad', 'panipat', 'sonipat', 'rohtak'] },
  { code: '07', name: 'Delhi', aliases: ['delhi', 'new delhi', 'ncr'] },
  { code: '08', name: 'Rajasthan', aliases: ['rajasthan', 'jaipur', 'jodhpur', 'udaipur', 'kota', 'ajmer', 'bikaner'] },
  { code: '09', name: 'Uttar Pradesh', aliases: ['uttar pradesh', 'utter pradesh', 'up', 'noida', 'greater noida', 'dadri', 'ghaziabad', 'aligarh', 'lucknow', 'kanpur', 'agra', 'meerut', 'varanasi', 'prayagraj', 'moradabad'] },
  { code: '10', name: 'Bihar', aliases: ['bihar', 'patna', 'gaya', 'muzaffarpur', 'bhagalpur'] },
  { code: '11', name: 'Sikkim', aliases: ['sikkim', 'gangtok'] },
  { code: '12', name: 'Arunachal Pradesh', aliases: ['arunachal', 'itanagar'] },
  { code: '13', name: 'Nagaland', aliases: ['nagaland', 'kohima', 'dimapur'] },
  { code: '14', name: 'Manipur', aliases: ['manipur', 'imphal'] },
  { code: '15', name: 'Mizoram', aliases: ['mizoram', 'aizawl'] },
  { code: '16', name: 'Tripura', aliases: ['tripura', 'agartala'] },
  { code: '17', name: 'Meghalaya', aliases: ['meghalaya', 'shillong'] },
  { code: '18', name: 'Assam', aliases: ['assam', 'guwahati', 'numaligarh', 'numaligrh', 'dibrugarh', 'silchar', 'jorhat', 'bokakhat'] },
  { code: '19', name: 'West Bengal', aliases: ['west bengal', 'kolkata', 'howrah', 'siliguri', 'durgapur', 'asansol'] },
  { code: '20', name: 'Jharkhand', aliases: ['jharkhand', 'ranchi', 'jamshedpur', 'dhanbad', 'bokaro'] },
  { code: '21', name: 'Odisha', aliases: ['odisha', 'orissa', 'bhubaneswar', 'cuttack', 'rourkela'] },
  { code: '22', name: 'Chhattisgarh', aliases: ['chhattisgarh', 'chattisgarh', 'raipur', 'bilaspur', 'bhilai'] },
  { code: '23', name: 'Madhya Pradesh', aliases: ['madhya pradesh', 'mp', 'indore', 'bhopal', 'gwalior', 'jabalpur', 'ujjain'] },
  { code: '24', name: 'Gujarat', aliases: ['gujarat', 'ahmedabad', 'surat', 'vadodara', 'rajkot', 'morbi', 'jamnagar'] },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', aliases: ['daman', 'diu', 'dadra', 'silvassa'] },
  { code: '27', name: 'Maharashtra', aliases: ['maharashtra', 'mumbai', 'pune', 'nagpur', 'nashik', 'thane', 'aurangabad', 'kolhapur'] },
  { code: '29', name: 'Karnataka', aliases: ['karnataka', 'bengaluru', 'bangalore', 'mysuru', 'hubli', 'mangalore'] },
  { code: '30', name: 'Goa', aliases: ['goa', 'panaji', 'margao'] },
  { code: '31', name: 'Lakshadweep', aliases: ['lakshadweep'] },
  { code: '32', name: 'Kerala', aliases: ['kerala', 'kochi', 'cochin', 'trivandrum', 'thiruvananthapuram', 'kozhikode', 'thrissur'] },
  { code: '33', name: 'Tamil Nadu', aliases: ['tamil nadu', 'tamilnadu', 'chennai', 'coimbatore', 'madurai', 'salem', 'trichy'] },
  { code: '34', name: 'Puducherry', aliases: ['puducherry', 'pondicherry'] },
  { code: '35', name: 'Andaman and Nicobar Islands', aliases: ['andaman', 'nicobar', 'port blair'] },
  { code: '36', name: 'Telangana', aliases: ['telangana', 'hyderabad', 'secunderabad', 'warangal'] },
  { code: '37', name: 'Andhra Pradesh', aliases: ['andhra pradesh', 'andhra', 'visakhapatnam', 'vijayawada', 'guntur', 'tirupati'] },
  { code: '38', name: 'Ladakh', aliases: ['ladakh', 'leh'] },
];

const STATE_BY_CODE = new Map<string, IndianStateInfo>(
  INDIAN_GST_STATES.map((s) => [s.code, s])
);

/**
 * Indian Postal PIN (first 2 digits) -> GST State Code fallback
 */
function inferStateCodeFromPincode(pin?: string | null): string | null {
  const digits = String(pin || '').replace(/\D/g, '');
  if (digits.length < 6) return null;
  const p2 = parseInt(digits.slice(0, 2), 10);
  if (Number.isNaN(p2)) return null;
  if (p2 === 11) return '07'; // Delhi
  if (p2 === 12 || p2 === 13) return '06'; // Haryana
  if (p2 === 14 || p2 === 15) return '03'; // Punjab
  if (p2 === 16) return '04'; // Chandigarh
  if (p2 === 17) return '02'; // Himachal Pradesh
  if (p2 === 18 || p2 === 19) return '01'; // J&K
  if (p2 >= 20 && p2 <= 28) return '09'; // Uttar Pradesh (24/26 overlap with Uttarakhand handled via alias first)
  if (p2 >= 30 && p2 <= 34) return '08'; // Rajasthan
  if (p2 >= 36 && p2 <= 39) return '24'; // Gujarat
  if (p2 >= 40 && p2 <= 44) return '27'; // Maharashtra
  if (p2 >= 45 && p2 <= 48) return '23'; // Madhya Pradesh
  if (p2 === 49) return '22'; // Chhattisgarh
  if (p2 === 50) return '36'; // Telangana
  if (p2 >= 51 && p2 <= 53) return '37'; // Andhra Pradesh
  if (p2 >= 56 && p2 <= 59) return '29'; // Karnataka
  if (p2 >= 60 && p2 <= 64) return '33'; // Tamil Nadu
  if (p2 >= 67 && p2 <= 69) return '32'; // Kerala
  if (p2 >= 70 && p2 <= 74) return '19'; // West Bengal
  if (p2 >= 75 && p2 <= 77) return '21'; // Odisha
  if (p2 === 78) return '18'; // Assam
  if (p2 === 79) return '18'; // North East default
  if (p2 >= 80 && p2 <= 85) return '10'; // Bihar / Jharkhand
  return null;
}

export function round2(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function isGstLineItemAvailable(item: {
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

/**
 * Extracts a 2-digit Indian GST State Code from (in priority order):
 * 1. GSTIN first 2 digits (e.g. 09AABCH2026H1Z5 -> "09")
 * 2. Explicit 2-digit stateCode
 * 3. State name / city alias match in stateName or address
 * 4. 6-digit PIN code inside pincode or address
 */
export function detectIndianStateCode(input: {
  gstin?: string | null;
  stateCode?: string | null;
  stateName?: string | null;
  address?: string | null;
  pincode?: string | null;
}): { code: string; name: string } | null {
  // 1. GSTIN first 2 digits
  const gstinClean = String(input.gstin || '').trim().toUpperCase();
  if (/^\d{2}[A-Z0-9]{8,13}$/.test(gstinClean)) {
    const code = gstinClean.slice(0, 2);
    const matched = STATE_BY_CODE.get(code);
    if (matched) return { code: matched.code, name: matched.name };
  }

  // 2. Explicit 2-digit state code
  const explicitCode = String(input.stateCode || '').trim().padStart(2, '0');
  if (/^\d{2}$/.test(explicitCode) && STATE_BY_CODE.has(explicitCode)) {
    const matched = STATE_BY_CODE.get(explicitCode)!;
    return { code: matched.code, name: matched.name };
  }

  // 3. Text match against stateName + address (word-boundary safe for short aliases like "up", "mp")
  const haystack = `${input.stateName || ''} ${input.address || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9\s&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (haystack) {
    for (const st of INDIAN_GST_STATES) {
      for (const alias of st.aliases) {
        if (alias.length <= 3) {
          const rx = new RegExp(`(^|\\s)${alias.replace('&', '\\&')}(\\s|$)`, 'i');
          if (rx.test(haystack)) {
            return { code: st.code, name: st.name };
          }
        } else if (haystack.includes(alias)) {
          return { code: st.code, name: st.name };
        }
      }
    }
  }

  // 4. Fallback to 6-digit PIN code
  const pinMatch =
    String(input.pincode || '').match(/\b\d{6}\b/) ||
    String(input.address || '').match(/\b\d{6}\b/);
  if (pinMatch) {
    const code = inferStateCodeFromPincode(pinMatch[0]);
    if (code && STATE_BY_CODE.has(code)) {
      const matched = STATE_BY_CODE.get(code)!;
      return { code: matched.code, name: matched.name };
    }
  }

  return null;
}

export function determineGstSupplyType(params: {
  sellerGstin?: string | null;
  sellerStateCode?: string | null;
  sellerState?: string | null;
  sellerAddress?: string | null;
  sellerPincode?: string | null;
  buyerGstin?: string | null;
  buyerStateCode?: string | null;
  buyerState?: string | null;
  buyerAddress?: string | null;
  buyerPincode?: string | null;
}): {
  supplyType: GstSupplyType;
  sellerStateCode: string;
  sellerStateName: string;
  buyerStateCode: string;
  buyerStateName: string;
} {
  const seller = detectIndianStateCode({
    gstin: params.sellerGstin,
    stateCode: params.sellerStateCode,
    stateName: params.sellerState,
    address: params.sellerAddress,
    pincode: params.sellerPincode,
  }) || { code: '09', name: 'Uttar Pradesh' };

  const buyer = detectIndianStateCode({
    gstin: params.buyerGstin,
    stateCode: params.buyerStateCode,
    stateName: params.buyerState,
    address: params.buyerAddress,
    pincode: params.buyerPincode,
  }) || seller;

  const supplyType: GstSupplyType =
    seller.code === buyer.code ? 'intrastate' : 'interstate';

  return {
    supplyType,
    sellerStateCode: seller.code,
    sellerStateName: seller.name,
    buyerStateCode: buyer.code,
    buyerStateName: buyer.name,
  };
}

export interface GstLineInput {
  id?: string;
  productId?: string;
  sku?: string;
  name: string;
  variantLabel?: string;
  hsnCode?: string;
  qty: number;
  rateInclGst: number;
  gstPercent: number;
  isShipping?: boolean;
  availabilityStatus?: string;
  availability_status?: string;
}

export interface GstCalculatedLine {
  srNo: number;
  productId: string;
  sku: string;
  name: string;
  variantLabel: string;
  hsnCode: string;
  qty: number;
  rateInclGst: number;
  gstPercent: number;
  rateExGst: number;
  amountExGst: number;
  lineGrossInclGst: number;
  lineTaxAmt: number;
  igstPercent: number;
  igstAmt: number;
  cgstPercent: number;
  cgstAmt: number;
  sgstPercent: number;
  sgstAmt: number;
  isShipping: boolean;
}

export interface HsnSummaryRow {
  hsnCode: string;
  taxableValue: number;
  gstPercent: number;
  igstPercent: number;
  igstAmt: number;
  cgstPercent: number;
  cgstAmt: number;
  sgstPercent: number;
  sgstAmt: number;
  totalTax: number;
}

export interface GstBillingBreakdown {
  side: BillingSide;
  gstEnabled: boolean;
  supplyType: GstSupplyType;
  sellerStateCode: string;
  sellerStateName: string;
  buyerStateCode: string;
  buyerStateName: string;
  lines: GstCalculatedLine[];
  shippingLine: GstCalculatedLine | null;
  hsnSummary: HsnSummaryRow[];
  /** Sum of all line items (incl. shipping if buyer side) excluding GST */
  subTotalExclGst: number;
  /** Sum of product line items ONLY (incl. GST) */
  itemsGrossInclGst: number;
  /** Shipping amount (incl. GST) — ALWAYS 0 on vendor side */
  shippingInclGst: number;
  /** Shipping taxable amount (excl. GST) — ALWAYS 0 on vendor side */
  shippingExclGst: number;
  /** Total GST amount across all lines (and shipping on buyer side) */
  totalTaxAmt: number;
  igstTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  /** Exact unrounded total = subTotalExclGst + totalTaxAmt */
  rawTotalBeforeRoundOff: number;
  /** Buyer side ONLY: rounds final payable to clean whole rupee; Vendor side: 0 */
  roundOff: number;
  /** Final net payable (INR) */
  grandTotal: number;
}

/**
 * Calculates a single line item using exact Reverse-GST formula:
 *   rate_ex_gst   = round2(rate_incl_gst / (1 + gst_percent / 100))
 *   amount_ex_gst = round2(rate_ex_gst * qty)
 *   line_tax_amt  = round2((rate_incl_gst * qty) - amount_ex_gst)
 */
export function calculateReverseGstLine(params: {
  srNo: number;
  productId?: string;
  sku?: string;
  name: string;
  variantLabel?: string;
  hsnCode?: string;
  qty: number;
  rateInclGst: number;
  gstPercent: number;
  gstEnabled: boolean;
  supplyType: GstSupplyType;
  isShipping?: boolean;
}): GstCalculatedLine {
  const qty = Math.max(1, Number(params.qty) || 1);
  const rateInclGst = round2(Math.max(0, Number(params.rateInclGst) || 0));
  const effectiveGstPct = params.gstEnabled
    ? Math.max(0, Math.min(28, Number(params.gstPercent) || 0))
    : 0;

  const rateExGst =
    effectiveGstPct > 0
      ? round2(rateInclGst / (1 + effectiveGstPct / 100))
      : rateInclGst;
  const amountExGst = round2(rateExGst * qty);
  const lineGrossInclGst = round2(rateInclGst * qty);
  const lineTaxAmt =
    effectiveGstPct > 0 ? round2(lineGrossInclGst - amountExGst) : 0;

  const isInterstate = params.supplyType === 'interstate';
  const halfPct = round2(effectiveGstPct / 2);
  const igstPercent = isInterstate ? effectiveGstPct : 0;
  const igstAmt = isInterstate ? lineTaxAmt : 0;
  const cgstPercent = isInterstate ? 0 : halfPct;
  const cgstAmt = isInterstate ? 0 : round2(lineTaxAmt / 2);
  const sgstPercent = isInterstate ? 0 : halfPct;
  const sgstAmt = isInterstate ? 0 : round2(lineTaxAmt - cgstAmt);

  return {
    srNo: params.srNo,
    productId: params.productId || '',
    sku: (params.sku || '').trim() || (params.isShipping ? '—' : '-'),
    name: params.name,
    variantLabel: (params.variantLabel || '').trim(),
    hsnCode: (params.hsnCode || '').trim() || (params.isShipping ? SHIPPING_SAC_CODE : '-'),
    qty,
    rateInclGst,
    gstPercent: effectiveGstPct,
    rateExGst,
    amountExGst,
    lineGrossInclGst,
    lineTaxAmt,
    igstPercent,
    igstAmt,
    cgstPercent,
    cgstAmt,
    sgstPercent,
    sgstAmt,
    isShipping: Boolean(params.isShipping),
  };
}

/**
 * Reusable Indian GST Billing Calculation Engine for:
 * - Customer Checkout
 * - Order & Sub-Order Details (with Partial Availability exclusion)
 * - Vendor Payouts & Bills/Invoices Ledger
 * - All 4 PDF Generators (Buyer Tax Invoice, Vendor Purchase Tax Invoice, Pickup Challan, AWB Label)
 */
export function calculateGstBilling(params: {
  side: BillingSide;
  items: GstLineInput[];
  /** Buyer-side shipping charge (incl. 18% GST, SAC 996812). Ignored on vendor side. */
  shippingInclGst?: number;
  /** Whether GST breakdown is enabled (defaults to true for B2B tax invoices) */
  gstEnabled?: boolean;
  /** Fallback GST% if an item doesn't specify one */
  defaultGstPercent?: number;
  /** Whether to apply whole-rupee round off on Buyer side (defaults to true on buyer side, always false on vendor side) */
  enableRoundOff?: boolean;
  sellerGstin?: string | null;
  sellerStateCode?: string | null;
  sellerState?: string | null;
  sellerAddress?: string | null;
  sellerPincode?: string | null;
  buyerGstin?: string | null;
  buyerStateCode?: string | null;
  buyerState?: string | null;
  buyerAddress?: string | null;
  buyerPincode?: string | null;
}): GstBillingBreakdown {
  const side = params.side;
  const gstEnabled = params.gstEnabled ?? true;
  const defaultGst = Number(params.defaultGstPercent ?? 18);

  const stateResolution = determineGstSupplyType({
    sellerGstin: params.sellerGstin,
    sellerStateCode: params.sellerStateCode,
    sellerState: params.sellerState,
    sellerAddress: params.sellerAddress,
    sellerPincode: params.sellerPincode,
    buyerGstin: params.buyerGstin,
    buyerStateCode: params.buyerStateCode,
    buyerState: params.buyerState,
    buyerAddress: params.buyerAddress,
    buyerPincode: params.buyerPincode,
  });

  // Automatically exclude items marked `not_available`
  const availableInputs = (params.items || []).filter((it) =>
    isGstLineItemAvailable(it)
  );

  const lines: GstCalculatedLine[] = availableInputs.map((item, idx) =>
    calculateReverseGstLine({
      srNo: idx + 1,
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      variantLabel: item.variantLabel,
      hsnCode: item.hsnCode,
      qty: item.qty,
      rateInclGst: item.rateInclGst,
      gstPercent:
        typeof item.gstPercent === 'number' && !Number.isNaN(item.gstPercent)
          ? item.gstPercent
          : defaultGst,
      gstEnabled,
      supplyType: stateResolution.supplyType,
      isShipping: false,
    })
  );

  // Shipping Charges GST (SAC 996812 @ 18%) — BUYER SIDE ONLY, NEVER ON VENDOR INVOICE
  const cleanShippingIncl =
    side === 'buyer' ? round2(Math.max(0, Number(params.shippingInclGst) || 0)) : 0;

  let shippingLine: GstCalculatedLine | null = null;
  if (side === 'buyer' && cleanShippingIncl > 0) {
    shippingLine = calculateReverseGstLine({
      srNo: lines.length + 1,
      productId: 'shipping-charges',
      sku: '—',
      name: 'Shipping charges',
      variantLabel: '',
      hsnCode: SHIPPING_SAC_CODE,
      qty: 1,
      rateInclGst: cleanShippingIncl,
      gstPercent: SHIPPING_GST_PERCENT,
      gstEnabled,
      supplyType: stateResolution.supplyType,
      isShipping: true,
    });
  }

  const allTaxableLines = shippingLine ? [...lines, shippingLine] : lines;

  // HSN / SAC Summary Aggregator
  const hsnMap = new Map<string, HsnSummaryRow>();
  allTaxableLines.forEach((line) => {
    const key = `${line.hsnCode}::${line.gstPercent}`;
    const existing = hsnMap.get(key) || {
      hsnCode: line.hsnCode,
      taxableValue: 0,
      gstPercent: line.gstPercent,
      igstPercent: line.igstPercent,
      igstAmt: 0,
      cgstPercent: line.cgstPercent,
      cgstAmt: 0,
      sgstPercent: line.sgstPercent,
      sgstAmt: 0,
      totalTax: 0,
    };
    existing.taxableValue = round2(existing.taxableValue + line.amountExGst);
    existing.igstAmt = round2(existing.igstAmt + line.igstAmt);
    existing.cgstAmt = round2(existing.cgstAmt + line.cgstAmt);
    existing.sgstAmt = round2(existing.sgstAmt + line.sgstAmt);
    existing.totalTax = round2(existing.totalTax + line.lineTaxAmt);
    hsnMap.set(key, existing);
  });

  const hsnSummary = Array.from(hsnMap.values());

  const itemsGrossInclGst = round2(
    lines.reduce((s, l) => s + l.lineGrossInclGst, 0)
  );
  const subTotalExclGst = round2(
    allTaxableLines.reduce((s, l) => s + l.amountExGst, 0)
  );
  const totalTaxAmt = round2(
    allTaxableLines.reduce((s, l) => s + l.lineTaxAmt, 0)
  );
  const igstTotal = round2(
    allTaxableLines.reduce((s, l) => s + l.igstAmt, 0)
  );
  const cgstTotal = round2(
    allTaxableLines.reduce((s, l) => s + l.cgstAmt, 0)
  );
  const sgstTotal = round2(
    allTaxableLines.reduce((s, l) => s + l.sgstAmt, 0)
  );

  const rawTotalBeforeRoundOff = round2(subTotalExclGst + totalTaxAmt);

  // Round Off ONLY on Buyer side (so Buyer Total INR is a clean whole rupee)
  const applyRoundOff =
    side === 'buyer' && (params.enableRoundOff ?? true) && rawTotalBeforeRoundOff > 0;
  const grandTotal = applyRoundOff
    ? Math.round(rawTotalBeforeRoundOff)
    : rawTotalBeforeRoundOff;
  const roundOff = applyRoundOff
    ? round2(grandTotal - rawTotalBeforeRoundOff)
    : 0;

  return {
    side,
    gstEnabled,
    supplyType: stateResolution.supplyType,
    sellerStateCode: stateResolution.sellerStateCode,
    sellerStateName: stateResolution.sellerStateName,
    buyerStateCode: stateResolution.buyerStateCode,
    buyerStateName: stateResolution.buyerStateName,
    lines,
    shippingLine,
    hsnSummary,
    subTotalExclGst,
    itemsGrossInclGst,
    shippingInclGst: cleanShippingIncl,
    shippingExclGst: shippingLine ? shippingLine.amountExGst : 0,
    totalTaxAmt,
    igstTotal,
    cgstTotal,
    sgstTotal,
    rawTotalBeforeRoundOff,
    roundOff,
    grandTotal,
  };
}

/**
 * Convenience mapper: converts `OrderItemSnapshot[]` into `GstLineInput[]`
 * using `selling_price` for Buyer side and `vendor_price` (TP) for Vendor side.
 */
export function mapOrderItemsToGstInputs(
  items: OrderItemSnapshot[],
  side: BillingSide,
  defaultGstPercent = 18,
  productGstById?: Map<string, number>
): GstLineInput[] {
  return (items || []).map((item, idx) => {
    const qty = Math.max(1, Number(item.qty ?? item.quantity ?? 1));
    const rateInclGst =
      side === 'vendor'
        ? Number(
            item.vendorPrice ??
              item.vendor_price ??
              item.unitPrice ??
              item.price ??
              0
          )
        : Number(
            item.sellingPrice ??
              item.selling_price ??
              item.unitPrice ??
              item.price ??
              0
          );

    const explicitItemGst =
      typeof item.gstPercent === 'number' && !Number.isNaN(item.gstPercent)
        ? item.gstPercent
        : typeof item.gst_percent === 'number' && !Number.isNaN(item.gst_percent)
        ? item.gst_percent
        : productGstById?.get(item.productId);

    return {
      productId: item.productId,
      sku:
        item.sku ||
        `HH-${(item.productId || 'ITEM').slice(-4).toUpperCase()}-0${idx + 1}`,
      name: item.productName || item.name || item.title || 'Hardware Item',
      variantLabel: item.variantLabel || item.unit || '',
      hsnCode: String(item.hsnCode || item.hsn_code || '').trim() || '-',
      qty,
      rateInclGst,
      gstPercent:
        explicitItemGst !== undefined ? explicitItemGst : defaultGstPercent,
      availabilityStatus: item.availabilityStatus,
      availability_status: item.availability_status,
    };
  });
}

export function buildProductGstMap(products: Product[] = []): Map<string, number> {
  const map = new Map<string, number>();
  products.forEach((p) => {
    if (typeof p.gstPercent === 'number' && !Number.isNaN(p.gstPercent)) {
      map.set(p.id, p.gstPercent);
    }
  });
  return map;
}
