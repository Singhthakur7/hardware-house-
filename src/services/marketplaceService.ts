import { supabase } from '../lib/supabaseClient';
import {
  INITIAL_GST_SETTINGS,
  INITIAL_LOGISTICS_SETTINGS,
  INITIAL_SETTINGS,
  INITIAL_THEME_SETTINGS,
  INITIAL_WHATSAPP_SETTINGS,
} from '../data/initialData';
import {
  IN_HOUSE_VENDOR_ID,
  IN_HOUSE_VENDOR_NAME,
  sanitizeImageUrl,
} from '../config';
import {
  ApprovalStatus,
  ArtworkKey,
  CourierPartner,
  IntegrationSettings,
  InvoiceSnapshot,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethodChoice,
  PaymentMode,
  Product,
  ProductSpecification,
  ProductVariant,
  StoreSettings,
  SubOrderStatus,
  ThemeSettings,
  UserProfile,
  Vendor,
  VendorDispatchMode,
  VendorItemStatus,
  VendorPayout,
  VendorPayoutMode,
  VendorStatus,
  VendorSubOrder,
} from '../types/store';
import {
  buildMasterOrderCombinedSnapshot,
  buildSubOrderInvoiceSnapshot,
  ensureSubOrderInvoiceSnapshot,
  formatBuyerInvoiceNumber,
  formatOcnNumber,
  formatPoRefNumber,
  formatRtoDebitNoteNumber,
  formatVendorInvoiceNumber,
  formatVendorSelfBillingInvoiceNo,
  getIndianFinancialYear,
} from './invoiceService';
import {
  isOrderItemAvailable,
  isRtoDeliveredStatus,
  isZeroCommissionStatus,
  resolveEffectiveCommissionRate,
  roundCurrency,
} from './commissionService';
import { normalizeDispatchMode } from './dispatchPrivacyService';
import {
  DEFAULT_COURIER_PARTNERS,
  normalizeCourierKey,
  resolveCourierBranding,
} from '../utils/courierBranding';
import {
  buildProductGstMap,
  calculateGstBilling,
  mapOrderItemsToGstInputs,
  round2,
} from '../utils/gstCalculator';

export { DEFAULT_COURIER_PARTNERS };

const LOCAL_COURIER_PARTNERS_KEY = 'hh_courier_partners_cache_v2';
const LOCAL_INTEGRATION_SETTINGS_KEY = 'hh_integration_settings_cache_v1';
const LOCAL_COMPANY_BILLING_KEY = 'hh_company_billing_meta_v1';

interface LocalCompanyBillingMeta {
  legalName?: string;
  companyCin?: string;
  companyStateName?: string;
  companyStateCode?: string;
  allowVendorPrintBuyerInvoice?: boolean;
}

function readLocalCompanyBillingMeta(): LocalCompanyBillingMeta {
  try {
    const raw = window.localStorage.getItem(LOCAL_COMPANY_BILLING_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as LocalCompanyBillingMeta)
      : {};
  } catch {
    return {};
  }
}

function writeLocalCompanyBillingMeta(meta: LocalCompanyBillingMeta): void {
  try {
    window.localStorage.setItem(LOCAL_COMPANY_BILLING_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

function readLocalIntegrationSettings(): IntegrationSettings | undefined {
  try {
    const raw = window.localStorage.getItem(LOCAL_INTEGRATION_SETTINGS_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as IntegrationSettings)
      : undefined;
  } catch {
    return undefined;
  }
}

function writeLocalIntegrationSettings(cfg?: IntegrationSettings): void {
  if (!cfg) return;
  try {
    window.localStorage.setItem(LOCAL_INTEGRATION_SETTINGS_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

function readLocalCourierPartners(): CourierPartner[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_COURIER_PARTNERS_KEY);
    if (!raw) return DEFAULT_COURIER_PARTNERS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? (parsed as CourierPartner[])
      : DEFAULT_COURIER_PARTNERS;
  } catch {
    return DEFAULT_COURIER_PARTNERS;
  }
}

function writeLocalCourierPartners(list: CourierPartner[]): void {
  try {
    window.localStorage.setItem(LOCAL_COURIER_PARTNERS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

const LOCAL_SUB_ORDER_OVERRIDES_KEY = 'hh_sub_order_overrides_cache_v1';

interface LocalSubOrderOverride {
  items?: OrderItem[];
  subtotal?: number;
  vendorSubtotal?: number;
  taxAmount?: number;
  deliveryCharge?: number;
  grandTotal?: number;
  advanceAllocated?: number;
  codBalanceToCollect?: number;
  adminCommissionAmount?: number;
  vendorNetPayout?: number;
  status?: SubOrderStatus;
  shippingLabelUnlocked?: boolean;
  awbNumber?: string;
  awbCode?: string;
  courierName?: string;
  courierLogoUrl?: string;
  numBoxes?: number;
  packingVideoUrl?: string;
  packingVideoPublicId?: string;
  packingVideoName?: string;
  packingVideoUploadedAt?: string;
  videoRejectionNote?: string;
  holdVideoForClaim?: boolean;
  deliveredAt?: string;
  rtoReason?: string;
  debitNoteNumber?: string;
  debitNoteDate?: string;
  ocnNumber?: string;
  ocnDate?: string;
  cancelledBy?: 'buyer' | 'vendor' | 'admin';
  isRestocked?: boolean;
  invoiceNumber?: string;
  buyerInvoiceNo?: string;
  vendorInvoiceNo?: string;
  invoiceSnapshot?: InvoiceSnapshot;
  stockConfirmed?: boolean;
  stockConfirmedAt?: string;
  cancellationReason?: string;
}

// Per-subOrder in-flight lock to prevent double-click race conditions creating duplicate invoices/debit notes/OCNs
const inFlightSubOrderOps = new Set<string>();

const PRE_DISPATCH_CANCELLABLE_STATUSES = new Set([
  '',
  'new order',
  'pending',
  'confirmed',
  'packed',
  'pending video approval',
  'video rejected',
  'ready for pickup',
  'ready for dispatch',
]);

export function isSubOrderCancellableByBuyer(status?: string | null): boolean {
  const normalized = String(status || '').trim().toLowerCase();
  return PRE_DISPATCH_CANCELLABLE_STATUSES.has(normalized);
}

function readLocalSubOrderOverrides(): Record<string, LocalSubOrderOverride> {
  try {
    const raw = window.localStorage.getItem(LOCAL_SUB_ORDER_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, LocalSubOrderOverride>)
      : {};
  } catch {
    return {};
  }
}

function writeLocalSubOrderOverride(
  subOrderId: string,
  patch: LocalSubOrderOverride
): void {
  try {
    const current = readLocalSubOrderOverrides();
    current[subOrderId] = {
      ...(current[subOrderId] || {}),
      ...patch,
    };
    window.localStorage.setItem(
      LOCAL_SUB_ORDER_OVERRIDES_KEY,
      JSON.stringify(current)
    );
  } catch {
    // ignore storage errors
  }
}

function mapCourierPartnerRow(row: Record<string, unknown>): CourierPartner {
  const name = String(row.name || 'Courier Partner').trim();
  const code = String(row.code || name.toUpperCase().replace(/[^A-Z0-9]/g, '')).trim();
  return {
    id: String(row.id || `cp-${code.toLowerCase()}`),
    name,
    code,
    logoUrl: String(row.logo_url || row.logoUrl || '').trim(),
    isActive: row.is_active !== false,
    createdAt: (row.created_at as string) || undefined,
  };
}

export interface MarketplaceSnapshot {
  vendors: Vendor[];
  products: Product[];
  orders: Order[];
  payouts: VendorPayout[];
  courierPartners: CourierPartner[];
  settings: StoreSettings;
  themeSettings: ThemeSettings;
  isLiveFirebase: boolean;
  firebaseHasProducts: boolean;
}

function isMissingColumnOrSchemaError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

function extractMissingColumnFromError(
  error: { code?: string; message?: string } | null
): string | null {
  if (!error?.message) return null;
  const postgrestMatch = error.message.match(
    /Could not find the ['"]([^'"]+)['"] column/i
  );
  if (postgrestMatch?.[1]) return postgrestMatch[1].trim();
  const pgQuotedMatch = error.message.match(
    /column ["']([^"']+)["'](?: of relation ["'][^"']+["'])? does not exist/i
  );
  if (pgQuotedMatch?.[1]) return pgQuotedMatch[1].trim();
  const pgPlainMatch = error.message.match(
    /column ([a-z0-9_]+) does not exist/i
  );
  if (pgPlainMatch?.[1]) return pgPlainMatch[1].trim();
  return null;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(str?: string): boolean {
  return Boolean(str && UUID_REGEX.test(str));
}

const refreshSubscribers = new Set<() => void | Promise<void>>();

function triggerLiveRefresh() {
  refreshSubscribers.forEach((fn) => {
    try {
      void fn();
    } catch {
      // ignore
    }
  });
}

async function awaitLiveRefresh(): Promise<void> {
  const tasks: Promise<unknown>[] = [];
  refreshSubscribers.forEach((fn) => {
    try {
      const res = fn();
      if (res && typeof (res as Promise<unknown>).then === 'function') {
        tasks.push(res as Promise<unknown>);
      }
    } catch {
      // ignore
    }
  });
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export function getNextVendorCode(existingVendors: Array<{ vendorCode?: string }>): string {
  let maxNum = 0;
  existingVendors.forEach((v) => {
    const match = (v.vendorCode || '').match(/^V0*(\d+)$/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  const next = maxNum + 1;
  return `V${String(next).padStart(3, '0')}`;
}

export function getNextMasterOrderId(
  existingOrders: Array<{
    orderId?: string;
    id?: string;
    master_order_id?: string;
    master_order_number?: string;
  }>
): string {
  let maxNum = 0;
  existingOrders.forEach((o) => {
    const candidates = [
      o.master_order_number,
      o.master_order_id,
      o.orderId,
      o.id,
    ];
    candidates.forEach((raw) => {
      const idStr = String(raw || '').trim();
      const match = idStr.match(/^OD0*(\d+)$/i);
      if (match) {
        const n = parseInt(match[1], 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    });
  });
  const next = maxNum + 1;
  return `OD${String(next).padStart(4, '0')}`;
}

export function resolveVendorCode(
  vendorId: string,
  vendors: Vendor[],
  fallbackIndex = 1
): string {
  if (vendorId === IN_HOUSE_VENDOR_ID) return 'V001';
  const match = vendors.find(
    (v) => v.vendorId === vendorId || v.id === vendorId
  );
  if (match?.vendorCode) return match.vendorCode.toUpperCase();
  const codeFromId = vendorId.match(/v0*(\d+)/i);
  if (codeFromId) {
    return `V${String(parseInt(codeFromId[1], 10)).padStart(3, '0')}`;
  }
  return `V${String(fallbackIndex).padStart(3, '0')}`;
}

const VENDOR_BANK_LOCAL_KEY = 'hh_vendor_bank_details_v1';

interface VendorBankLocalFields {
  bankAccountHolder?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  bankBranch?: string;
  bankUpiId?: string;
}

function readLocalVendorBankMap(): Record<string, VendorBankLocalFields> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VENDOR_BANK_LOCAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalVendorBankEntry(
  vendorId: string,
  entry: VendorBankLocalFields
): void {
  if (typeof window === 'undefined' || !vendorId) return;
  try {
    const map = readLocalVendorBankMap();
    map[vendorId] = {
      ...(map[vendorId] || {}),
      ...entry,
    };
    window.localStorage.setItem(VENDOR_BANK_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function clearLocalVendorBankEntry(vendorId: string): void {
  if (typeof window === 'undefined' || !vendorId) return;
  try {
    const map = readLocalVendorBankMap();
    if (vendorId in map) {
      delete map[vendorId];
      window.localStorage.setItem(VENDOR_BANK_LOCAL_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore storage errors
  }
}

export function normalizeVendor(
  raw: Partial<Vendor> & {
    id?: string;
    vendorId?: string;
    vendor_code?: string;
    shop_name?: string;
    owner_name?: string;
    whatsapp_number?: string;
    pickup_pincode?: string;
    bank_account_holder?: string | null;
    bank_name?: string | null;
    bank_account_number?: string | null;
    bank_ifsc?: string | null;
    bank_branch?: string | null;
    bank_upi_id?: string | null;
    commission_percent?: number | string | null;
    dispatch_mode?: string | null;
    created_at?: string;
  },
  fallbackCode?: string
): Vendor {
  const vendorId = raw.id || raw.vendorId || '';
  const status: VendorStatus =
    (raw.status as VendorStatus) ||
    (raw.isActive === false ? 'blocked' : 'approved');
  const isActive = status === 'approved';
  const vendorCode = (
    raw.vendorCode ||
    raw.vendor_code ||
    fallbackCode ||
    'V001'
  ).toUpperCase();
  const phone = raw.phone || '';
  const address = raw.address || raw.city || 'Dadri, Greater Noida';

  const rawDbComm = raw.commission_percent;
  const hasExplicitDbComm =
    rawDbComm !== undefined && rawDbComm !== null && String(rawDbComm).trim() !== '';
  const parsedDbComm = hasExplicitDbComm ? Number(rawDbComm) : undefined;
  const customCommissionPercent: number | null =
    raw.customCommissionPercent !== undefined
      ? raw.customCommissionPercent
      : parsedDbComm !== undefined && !Number.isNaN(parsedDbComm)
      ? Math.max(0, Math.min(80, parsedDbComm))
      : typeof raw.commissionPercent === 'number' && !Number.isNaN(raw.commissionPercent)
      ? Math.max(0, Math.min(80, raw.commissionPercent))
      : null;

  const effectiveFallbackComm =
    customCommissionPercent !== null ? customCommissionPercent : 10;

  const dispatchMode: VendorDispatchMode | null =
    raw.dispatchMode !== undefined
      ? normalizeDispatchMode(raw.dispatchMode)
      : normalizeDispatchMode(raw.dispatch_mode);

  const localBank = vendorId ? readLocalVendorBankMap()[vendorId] : undefined;
  const hasDbBankColumns =
    raw.bank_account_holder !== undefined ||
    raw.bank_name !== undefined ||
    raw.bank_account_number !== undefined ||
    raw.bank_ifsc !== undefined ||
    raw.bank_branch !== undefined ||
    raw.bank_upi_id !== undefined;

  const bankAccountHolder =
    raw.bankAccountHolder !== undefined
      ? raw.bankAccountHolder
      : hasDbBankColumns
      ? raw.bank_account_holder || ''
      : localBank?.bankAccountHolder || '';
  const bankName =
    raw.bankName !== undefined
      ? raw.bankName
      : hasDbBankColumns
      ? raw.bank_name || ''
      : localBank?.bankName || '';
  const bankAccountNumber =
    raw.bankAccountNumber !== undefined
      ? raw.bankAccountNumber
      : hasDbBankColumns
      ? raw.bank_account_number || ''
      : localBank?.bankAccountNumber || '';
  const bankIfsc =
    raw.bankIfsc !== undefined
      ? raw.bankIfsc
      : hasDbBankColumns
      ? raw.bank_ifsc || ''
      : localBank?.bankIfsc || '';
  const bankBranch =
    raw.bankBranch !== undefined
      ? raw.bankBranch
      : hasDbBankColumns
      ? raw.bank_branch || ''
      : localBank?.bankBranch || '';
  const bankUpiId =
    raw.bankUpiId !== undefined
      ? raw.bankUpiId
      : hasDbBankColumns
      ? raw.bank_upi_id || ''
      : localBank?.bankUpiId || '';

  return {
    id: vendorId,
    vendorId,
    vendorCode,
    shopName: raw.shopName || raw.shop_name || 'Hardware Vendor',
    ownerName: raw.ownerName || raw.owner_name || 'Vendor Owner',
    phone,
    whatsappNumber:
      raw.whatsappNumber || raw.whatsapp_number || phone,
    address,
    city: raw.city || address,
    pickupPincode: raw.pickupPincode || raw.pickup_pincode || '203207',
    gstin: raw.gstin || '',
    bankAccountHolder,
    bankName,
    bankAccountNumber,
    bankIfsc,
    bankBranch,
    bankUpiId,
    status,
    loginId: raw.loginId || phone || vendorCode,
    password: raw.password || '',
    commissionPercent: effectiveFallbackComm,
    customCommissionPercent,
    dispatchMode,
    isActive,
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
  };
}

function inferArtworkKey(
  categoryId: string,
  artworkKey?: ArtworkKey
): ArtworkKey {
  if (artworkKey) return artworkKey;
  if (categoryId === 'door-fitting') return 'butt-hinge';
  if (categoryId === 'locks') return 'mortise-lock';
  if (categoryId === 'pipes') return 'upvc-pipe';
  if (categoryId === 'cement-plywood') return 'opc-cement';
  if (categoryId === 'paints') return 'acrylic-paint';
  return 'drywall-screw';
}

interface StoredVariantRecord extends ProductVariant {
  moq?: number;
  subCategory?: string;
  artworkKey?: ArtworkKey;
  specifications?: ProductSpecification[];
  galleryImages?: string[];
  hsnCode?: string;
  gstPercent?: number;
  approvalStatus?: ApprovalStatus;
  rejectionReason?: string;
  productViews?: number;
  addToCartCount?: number;
  unitsSold?: number;
}

export function normalizeProduct(
  raw: Partial<Product> & {
    productId?: string;
    id?: string;
    vendor_id?: string;
    vendor_code?: string;
    vendor_name?: string;
    vendor_price?: number | string | null;
    selling_price?: number | string | null;
    hsn_code?: string | null;
    gst_percent?: number | string | null;
    approval_status?: string | null;
    rejection_reason?: string | null;
    sku?: string | null;
    stock?: number | string | null;
    product_views?: number | string | null;
    add_to_cart_count?: number | string | null;
    units_sold?: number | string | null;
    image_url?: string;
    images?: unknown;
    is_active?: boolean;
    created_at?: string;
    variants?: StoredVariantRecord[];
  }
): Product {
  const id = raw.id || raw.productId || '';
  const categoryId = raw.categoryId || raw.category || 'fasteners';
  const name = raw.name || raw.title || 'Hardware Product';
  const vendorId = raw.vendorId || raw.vendor_id || '';
  const vendorCode = (raw.vendorCode || raw.vendor_code || 'V001').toUpperCase();
  const vendorName = raw.vendorName || raw.vendor_name || IN_HOUSE_VENDOR_NAME;

  const rawVariants: StoredVariantRecord[] = Array.isArray(raw.variants)
    ? (raw.variants as StoredVariantRecord[])
    : [];

  const firstVar = rawVariants[0];

  const parsedVendorPrice = Number(
    raw.vendorPrice ??
      raw.vendor_price ??
      firstVar?.vendorPrice ??
      firstVar?.price ??
      raw.price ??
      0
  );
  const parsedSellingPrice = Number(
    raw.sellingPrice ??
      raw.selling_price ??
      firstVar?.sellingPrice ??
      raw.price ??
      firstVar?.price ??
      parsedVendorPrice
  );

  const baseVendorPrice =
    parsedVendorPrice > 0
      ? parsedVendorPrice
      : parsedSellingPrice > 0
      ? parsedSellingPrice
      : 0;
  const baseSellingPrice =
    parsedSellingPrice > 0 ? parsedSellingPrice : baseVendorPrice;
  const basePrice = baseSellingPrice;
  const baseMrp = Math.max(
    baseSellingPrice,
    Number(raw.mrp) || Number(firstVar?.mrp) || baseSellingPrice
  );
  const baseUnit = raw.unit || firstVar?.unit || firstVar?.label || '1 Box';
  const moq = Math.max(
    1,
    Number(raw.moq) || Number(firstVar?.moq) || 1
  );
  const subCategory =
    raw.subCategory || firstVar?.subCategory || 'Wholesale Hardware';
  const savedSpecs =
    Array.isArray(raw.specifications) && raw.specifications.length > 0
      ? raw.specifications
      : Array.isArray(firstVar?.specifications)
      ? firstVar.specifications
      : [];

  const rawTopStock =
    raw.stock !== undefined && raw.stock !== null && String(raw.stock).trim() !== ''
      ? Number(raw.stock)
      : undefined;

  const variants: ProductVariant[] =
    rawVariants.length > 0
      ? rawVariants.map((v, idx) => {
          const vVendorPrice =
            Number(v.vendorPrice ?? v.price ?? baseVendorPrice) ||
            baseVendorPrice;
          const vSellingPrice =
            Number(v.sellingPrice ?? v.price ?? baseSellingPrice) ||
            vVendorPrice;
          const vMrp = Math.max(vSellingPrice, Number(v.mrp) || baseMrp);
          return {
            id: v.id || `${id || 'prod'}-v${idx + 1}`,
            label: v.label || v.unit || baseUnit,
            unit: v.unit || v.label || baseUnit,
            brand: v.brand || vendorName,
            price: vSellingPrice,
            vendorPrice: vVendorPrice,
            sellingPrice: vSellingPrice,
            mrp: vMrp,
            stock:
              typeof v.stock === 'number' && !Number.isNaN(v.stock)
                ? v.stock
                : rawTopStock !== undefined && !Number.isNaN(rawTopStock)
                ? rawTopStock
                : 50,
            sku:
              v.sku ||
              (idx === 0 && raw.sku ? String(raw.sku) : '') ||
              `HH-${(id || 'ITEM').slice(0, 6).toUpperCase()}-${idx + 1}`,
          };
        })
      : [
          {
            id: `${id || 'prod'}-v1`,
            label: baseUnit,
            unit: baseUnit,
            brand: vendorName,
            price: baseSellingPrice,
            vendorPrice: baseVendorPrice,
            sellingPrice: baseSellingPrice,
            mrp: baseMrp,
            stock:
              rawTopStock !== undefined && !Number.isNaN(rawTopStock)
                ? rawTopStock
                : raw.inStock === false
                ? 0
                : 50,
            sku:
              (raw.sku ? String(raw.sku) : '') ||
              `HH-${(id || 'ITEM').slice(0, 6).toUpperCase()}-1`,
          },
        ];

  const primaryVariant = variants[0];
  const computedStock =
    rawTopStock !== undefined && !Number.isNaN(rawTopStock)
      ? Math.max(0, rawTopStock)
      : variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0);

  const isActive =
    raw.isActive !== undefined
      ? Boolean(raw.isActive)
      : raw.is_active !== undefined
      ? Boolean(raw.is_active)
      : true;
  const inStock =
    raw.inStock !== undefined
      ? Boolean(raw.inStock) && computedStock > 0
      : computedStock > 0;
  const rawImagesArray = Array.isArray(raw.images)
    ? (raw.images as unknown[])
    : Array.isArray(firstVar?.galleryImages)
    ? (firstVar.galleryImages as unknown[])
    : [];

  const sanitizedList: string[] = [];
  rawImagesArray.forEach((entry) => {
    const cleaned = sanitizeImageUrl(typeof entry === 'string' ? entry : '');
    if (cleaned && !sanitizedList.includes(cleaned) && sanitizedList.length < 6) {
      sanitizedList.push(cleaned);
    }
  });

  const primaryInputImage = sanitizeImageUrl(raw.imageUrl || raw.image_url);
  if (primaryInputImage) {
    const existingIdx = sanitizedList.indexOf(primaryInputImage);
    if (existingIdx > 0) {
      sanitizedList.splice(existingIdx, 1);
      sanitizedList.unshift(primaryInputImage);
    } else if (existingIdx === -1) {
      sanitizedList.unshift(primaryInputImage);
      if (sanitizedList.length > 6) sanitizedList.length = 6;
    }
  }

  const cleanImage = sanitizedList[0] || '';
  const cleanHsnCode = String(
    raw.hsnCode ?? raw.hsn_code ?? firstVar?.hsnCode ?? ''
  ).trim();
  const cleanSku = String(
    raw.sku || primaryVariant.sku || ''
  ).trim();

  const productViews = Math.max(
    0,
    Number(
      raw.productViews ?? raw.product_views ?? firstVar?.productViews ?? 0
    ) || 0
  );
  const addToCartCount = Math.max(
    0,
    Number(
      raw.addToCartCount ??
        raw.add_to_cart_count ??
        firstVar?.addToCartCount ??
        0
    ) || 0
  );
  const unitsSold = Math.max(
    0,
    Number(raw.unitsSold ?? raw.units_sold ?? firstVar?.unitsSold ?? 0) || 0
  );

  const finalVendorPrice =
    primaryVariant.vendorPrice ?? baseVendorPrice ?? basePrice;
  const finalSellingPrice =
    primaryVariant.sellingPrice ?? baseSellingPrice ?? basePrice;

  const rawApprovalStr = String(
    raw.approval_status ??
      raw.approvalStatus ??
      firstVar?.approvalStatus ??
      'approved'
  )
    .trim()
    .toLowerCase();
  const normalizedApproval: ApprovalStatus =
    rawApprovalStr === 'pending_approval' || rawApprovalStr === 'pending'
      ? 'pending_approval'
      : rawApprovalStr === 'rejected'
      ? 'rejected'
      : 'approved';

  const cleanRejectionReason = String(
    raw.rejection_reason ??
      raw.rejectionReason ??
      firstVar?.rejectionReason ??
      ''
  ).trim();

  const rawGstVal = Number(
    raw.gst_percent ?? raw.gstPercent ?? firstVar?.gstPercent ?? 18
  );
  const cleanGstPercent =
    !Number.isNaN(rawGstVal) && rawGstVal >= 0 && rawGstVal <= 28
      ? rawGstVal
      : 18;

  return {
    id,
    productId: id,
    vendorId,
    vendorCode,
    vendorName,
    name,
    title: name,
    categoryId,
    category: raw.category || categoryId,
    subCategory,
    price: finalSellingPrice,
    vendorPrice: finalVendorPrice,
    sellingPrice: finalSellingPrice,
    mrp: baseMrp || primaryVariant.mrp,
    stock: computedStock,
    sku: cleanSku,
    unit: baseUnit || primaryVariant.unit,
    moq,
    inStock,
    isActive,
    approvalStatus: normalizedApproval,
    rejectionReason: cleanRejectionReason || undefined,
    gstPercent: cleanGstPercent,
    ordersPlaced: raw.ordersPlaced || 'Verified Wholesale Listing',
    rating: raw.rating || '4.8',
    deliveryText: raw.deliveryText || 'Est. delivery in 2–5 days',
    description:
      raw.description ||
      'Quality hardware supply listed on Hardware House Marketplace.',
    specifications: savedSpecs,
    variants,
    hsnCode: cleanHsnCode,
    imageUrl: cleanImage,
    images: sanitizedList,
    artworkKey: inferArtworkKey(
      categoryId,
      raw.artworkKey || firstVar?.artworkKey
    ),
    popular: raw.popular ?? true,
    productViews,
    addToCartCount,
    unitsSold,
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
  };
}

export function isFullPrepaidPaymentMode(mode?: string): boolean {
  const normalized = (mode || '').trim().toLowerCase();
  return (
    normalized === 'prepaid' ||
    normalized === 'upi' ||
    normalized.startsWith('prepaid')
  );
}

export interface AllocatedSubOrderIds {
  vendorCode: string;
  hhSeq: number;
  subOrderNumber: string; // e.g. "OD0001-HH0001-V001"
  buyerInvoiceNo: string; // e.g. "HH/2627/00001"
  vendorInvoiceNo: string; // e.g. "V001/2627/00001"
  poRefNo: string; // e.g. "PO/HH/V001/26-27/00001"
}

export function buildSkuPrefix(brandOrName?: string, category?: string): string {
  const raw = (brandOrName || category || 'HH')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)[0] || 'HH';
  return raw.slice(0, 8) || 'HH';
}

export function isAutoOrBlankSku(sku?: string): boolean {
  const clean = (sku || '').trim();
  if (!clean) return true;
  return /^(V\d+|HH)-SKU-\d+$/i.test(clean);
}

/**
 * Generates split VendorSubOrders from a master order's items using exact format:
 * `{MasterOrderID}-HH{4-digit GLOBAL non-resetting sequence}-{VendorCode}`
 * Example:
 *  - Order 1: `OD0001-HH0001-V001`, `OD0001-HH0002-V005`, `OD0001-HH0003-V002`
 *  - Order 2: `OD0002-HH0004-V001`, `OD0002-HH0005-V003`
 */
export function buildSubOrdersForMasterOrder(
  masterOrderId: string,
  items: OrderItem[],
  vendors: Vendor[],
  baseDeliveryChargePerVendor = 150,
  gstEnabled = false,
  gstPercent = 18,
  logisticsPartner = 'Delhivery B2B Surface',
  createdAt?: string,
  invoiceSequenceStart = 1,
  customerDetails?: {
    name?: string;
    phone?: string;
    address?: string;
    shopName?: string;
    gstin?: string;
  },
  settings: StoreSettings = INITIAL_SETTINGS,
  advanceUpiRef?: string,
  paymentMode?: string,
  paymentMethodChoice?: string,
  productsCatalog: Product[] = [],
  globalHhStartSeq = 1,
  allocatedByVendorCode?: Map<string, AllocatedSubOrderIds>
): VendorSubOrder[] {
  const productsMap = new Map<string, Product>();
  productsCatalog.forEach((p) => productsMap.set(p.id, p));

  const vendorGroups = new Map<string, OrderItem[]>();
  items.forEach((item) => {
    const vId = item.vendorId || IN_HOUSE_VENDOR_ID;
    const list = vendorGroups.get(vId) || [];
    list.push(item);
    vendorGroups.set(vId, list);
  });

  const subOrders: VendorSubOrder[] = [];
  let splitIndex = 0;
  const createdIso = createdAt || new Date().toISOString();
  const multiplier = Math.max(1, settings.advanceDeliveryMultiplier || 2);
  const fullPrepaid = isFullPrepaidPaymentMode(paymentMode);
  const invoicePaymentLabel = fullPrepaid
    ? paymentMethodChoice
      ? `Prepaid (${paymentMethodChoice})`
      : 'Prepaid — Full Amount Paid Online'
    : paymentMethodChoice
    ? `Partial COD (${paymentMethodChoice})`
    : 'Partial COD — Advance Paid Online';

  vendorGroups.forEach((groupItems, vId) => {
    const vendorObj = vendors.find(
      (v) => v.vendorId === vId || v.id === vId
    );
    const vendorCode = (
      groupItems[0]?.vendorCode ||
      vendorObj?.vendorCode ||
      resolveVendorCode(vId, vendors, splitIndex + 1)
    ).toUpperCase();
    const vendorName =
      groupItems[0]?.vendorName ||
      vendorObj?.shopName ||
      IN_HOUSE_VENDOR_NAME;
    const vendorAddress =
      vendorObj?.address || 'Hardware House B2B Hub, Dadri, Greater Noida';
    const vendorPickupPincode = vendorObj?.pickupPincode || '203207';
    const vendorPhone =
      vendorObj?.whatsappNumber || vendorObj?.phone || '917830831124';

    const allocated = allocatedByVendorCode?.get(vendorCode);
    const hhSeqNum = allocated?.hhSeq ?? globalHhStartSeq + splitIndex;
    const splitSeq = `HH${String(hhSeqNum).padStart(4, '0')}`;
    const subOrderId =
      allocated?.subOrderNumber ||
      `${masterOrderId}-${splitSeq}-${vendorCode}`;
    // GST Buyer & Vendor Invoice numbers are intentionally left pending ('') at order placement
    // and allocated sequentially ONLY when the vendor confirms stock & unlocks AWB.
    const buyerInvoiceNo =
      allocated !== undefined ? allocated.buyerInvoiceNo : '';
    const vendorInvoiceNo =
      allocated !== undefined ? allocated.vendorInvoiceNo : '';
    const poRefNo =
      allocated?.poRefNo ||
      formatPoRefNumber(
        vendorCode,
        invoiceSequenceStart + splitIndex,
        createdIso
      );
    const invoiceNumber = buyerInvoiceNo;

    const deliveryCharge = Math.max(50, baseDeliveryChargePerVendor);
    const productGstMap = buildProductGstMap(productsCatalog);

    // Exact Reverse-GST billing calculation (Buyer side includes Shipping SAC 996812 + Round Off)
    const buyerBilling = calculateGstBilling({
      side: 'buyer',
      items: mapOrderItemsToGstInputs(
        groupItems,
        'buyer',
        gstPercent,
        productGstMap
      ),
      shippingInclGst: deliveryCharge,
      gstEnabled,
      defaultGstPercent: gstPercent,
      sellerGstin:
        settings.gstSettings?.gstinNumber || INITIAL_GST_SETTINGS.gstinNumber,
      sellerAddress: settings.platformAddress || settings.address,
      buyerGstin: customerDetails?.gstin?.trim() || undefined,
      buyerAddress: customerDetails?.address,
    });

    // Exact Reverse-GST billing calculation (Vendor side: strictly TP incl. GST, ZERO shipping, ZERO round-off)
    const vendorBilling = calculateGstBilling({
      side: 'vendor',
      items: mapOrderItemsToGstInputs(
        groupItems,
        'vendor',
        gstPercent,
        productGstMap
      ),
      shippingInclGst: 0,
      gstEnabled: true,
      defaultGstPercent: gstPercent,
      sellerGstin: vendorObj?.gstin,
      sellerAddress: vendorAddress,
      buyerGstin:
        settings.gstSettings?.gstinNumber || INITIAL_GST_SETTINGS.gstinNumber,
      buyerAddress: settings.platformAddress || settings.address,
    });

    const subtotal = buyerBilling.itemsGrossInclGst;
    const vendorSubtotal = vendorBilling.itemsGrossInclGst;
    const taxAmount = buyerBilling.totalTaxAmt;
    const grandTotal = buyerBilling.grandTotal;
    const advanceAllocated = fullPrepaid
      ? grandTotal
      : Math.min(grandTotal, multiplier * deliveryCharge);
    const codBalanceToCollect = fullPrepaid
      ? 0
      : round2(Math.max(0, grandTotal - advanceAllocated));
    const totalItemQty = groupItems.reduce((s, i) => s + i.qty, 0);
    const estimatedWeightKg = Math.max(
      1.5,
      Number((totalItemQty * 0.45).toFixed(1))
    );

    // Principal-to-Principal Buy-Sell Trading Model:
    // Zero commission / platform fee. Vendor Net Payable = Vendor TP (incl. GST).
    const commissionRate = 0;
    const vendorBaseForPayout = vendorSubtotal > 0 ? vendorSubtotal : grandTotal;
    const adminCommissionAmount = 0;
    const vendorNetPayout = roundCurrency(vendorBaseForPayout);

    const mappedItems = groupItems.map((it) => ({ ...it, vendorCode }));
    const resolvedCourier = resolveCourierBranding(
      { courierName: logisticsPartner, logisticsPartner },
      settings.courierPartners || DEFAULT_COURIER_PARTNERS,
      { settings }
    );
    const paymentModeCode: 'PREPAID' | 'PARTIAL_COD' | 'COD' = fullPrepaid
      ? 'PREPAID'
      : advanceAllocated > 0
      ? 'PARTIAL_COD'
      : 'COD';

    const invoiceSnapshot = buildSubOrderInvoiceSnapshot({
      invoiceNumber,
      masterOrderId,
      subOrderId,
      createdAt: createdIso,
      vendorId: vId,
      vendorCode,
      vendorName,
      vendorAddress,
      vendorPickupPincode,
      vendorPhone,
      vendorGstin: (vendorObj?.gstin || '').trim().toUpperCase() || undefined,
      customerName: customerDetails?.name || 'Hardware Retailer',
      customerShopName: customerDetails?.shopName || customerDetails?.name,
      customerPhone: customerDetails?.phone || '',
      customerAddress:
        customerDetails?.address || 'Dadri, Greater Noida, UP',
      customerGstin: customerDetails?.gstin?.trim() || undefined,
      items: mappedItems,
      subtotal,
      deliveryCharge,
      taxAmount,
      grandTotal,
      advancePaidOnline: advanceAllocated,
      codBalancePayable: codBalanceToCollect,
      advanceUpiRef,
      paymentMethodLabel: invoicePaymentLabel,
      gstEnabled,
      gstPercent,
      gstinNumber:
        settings.gstSettings?.gstinNumber || INITIAL_GST_SETTINGS.gstinNumber,
      settings,
    });

    subOrders.push({
      subOrderId,
      subOrderNumber: subOrderId,
      hhSeq: hhSeqNum,
      masterOrderId,
      splitSequence: splitSeq,
      invoiceNumber,
      buyerInvoiceNo,
      vendorInvoiceNo,
      poRefNo,
      invoiceSnapshot: {
        ...invoiceSnapshot,
        buyerInvoiceNo,
        vendorInvoiceNo,
        poRefNo,
      },
      vendorId: vId,
      vendorCode,
      vendorName,
      vendorPhone,
      vendorAddress,
      vendorPickupPincode,
      customerName: customerDetails?.name,
      customerShopName: customerDetails?.shopName || customerDetails?.name,
      customerPhone: customerDetails?.phone,
      customerAddress: customerDetails?.address,
      buyerGstin: customerDetails?.gstin?.trim() || undefined,
      items: mappedItems,
      subtotal,
      vendorSubtotal,
      taxAmount,
      deliveryCharge,
      roundOff: buyerBilling.roundOff,
      supplyType: buyerBilling.supplyType,
      grandTotal,
      advanceAllocated,
      codBalanceToCollect,
      codPayable: codBalanceToCollect,
      paymentModeCode,
      estimatedWeightKg,
      status: 'New Order',
      holdVideoForClaim: false,
      videoAutoCleaned: false,
      shippingLabelUnlocked: false,
      logisticsPartner: resolvedCourier.courierName,
      courierCode: resolvedCourier.courierCode,
      courierName: resolvedCourier.courierName,
      courierLogoUrl: resolvedCourier.courierLogoUrl,
      numBoxes: 1,
      commissionRate,
      adminCommissionAmount,
      vendorNetPayout,
      rtoReason: '',
      isRestocked: false,
      createdAt: createdIso,
    });

    splitIndex += 1;
  });

  return subOrders;
}

export function normalizeOrder(
  raw: Partial<Order> & { orderId?: string; id?: string },
  settings: StoreSettings = INITIAL_SETTINGS
): Order {
  const id = raw.orderId || raw.id || 'OD0001';
  const orderNum = parseInt(id.replace(/[^0-9]/g, '') || '1', 10) || 1;
  const fallbackBaseInvSeq = Math.max(1, (orderNum - 1) * 2 + 1);

  const items: OrderItem[] = Array.isArray(raw.items)
    ? raw.items.map((item, idx) => {
        const qty = Number(item.qty ?? item.quantity ?? 1);
        const sellingPrice = Number(
          item.sellingPrice ??
            item.selling_price ??
            item.unitPrice ??
            item.price ??
            0
        );
        const vendorPrice = Number(
          item.vendorPrice ?? item.vendor_price ?? sellingPrice
        );
        const unitPrice = sellingPrice;
        const title =
          item.productName || item.title || item.name || 'Hardware Item';
        const lineTotal = Number(
          item.total ?? item.subtotal ?? sellingPrice * qty
        );
        const vendorLineTotal = Number(
          item.vendorTotal ?? item.vendor_total ?? vendorPrice * qty
        );
        const variantLabel = item.variantLabel || item.unit || 'Standard Pack';
        const vId = item.vendorId || IN_HOUSE_VENDOR_ID;
        const vCode =
          item.vendorCode || `V${String(idx + 1).padStart(3, '0')}`;
        const hsn = String(item.hsnCode ?? item.hsn_code ?? '').trim();
        const availStatus = isOrderItemAvailable(item)
          ? 'available'
          : 'not_available';
        return {
          productId: item.productId,
          productName: title,
          name: title,
          title,
          variantId: item.variantId,
          variantLabel,
          unit: item.unit || variantLabel,
          brand: item.brand,
          sku: item.sku,
          hsnCode: hsn,
          hsn_code: hsn,
          vendorId: vId,
          vendorCode: vCode,
          vendorName: item.vendorName || IN_HOUSE_VENDOR_NAME,
          qty,
          quantity: qty,
          unitPrice,
          price: unitPrice,
          vendorPrice,
          vendor_price: vendorPrice,
          sellingPrice,
          selling_price: sellingPrice,
          vendorTotal: vendorLineTotal,
          vendor_total: vendorLineTotal,
          total: lineTotal,
          subtotal: lineTotal,
          vendorItemStatus: item.vendorItemStatus || 'pending',
          availabilityStatus: availStatus,
          availability_status: availStatus,
        };
      })
    : [];

  const subtotal =
    typeof raw.subtotal === 'number'
      ? raw.subtotal
      : items.reduce((s, i) => s + i.total, 0);
  const taxAmount = typeof raw.taxAmount === 'number' ? raw.taxAmount : 0;
  const gstEnabled = Boolean(raw.gstEnabled ?? taxAmount > 0);
  const gstPercent = raw.gstPercent ?? 18;
  const phone = raw.customerPhone || raw.phone || raw.mobile || '';
  const address = raw.customerAddress || raw.address || 'Dadri, Greater Noida';
  const customerName = raw.customerName || 'Customer';

  const rawSubOrders =
    Array.isArray(raw.subOrders) && raw.subOrders.length > 0
      ? raw.subOrders
      : buildSubOrdersForMasterOrder(
          id,
          items,
          [],
          settings.logisticsSettings?.baseDeliveryChargePerVendor || 150,
          gstEnabled,
          gstPercent,
          settings.logisticsSettings?.partnerName || 'Delhivery B2B Surface',
          raw.createdAt,
          fallbackBaseInvSeq,
          {
            name: customerName,
            shopName: raw.customerShopName,
            phone,
            address,
            gstin: raw.buyerGstin,
          },
          settings,
          raw.advanceUpiRef
        );

  const localSubOverrides = readLocalSubOrderOverrides();
  const existingSubOrders: VendorSubOrder[] = rawSubOrders.map((rawSub, idx) => {
    const localOvr = localSubOverrides[rawSub.subOrderId];
    const sub: VendorSubOrder = localOvr
      ? {
          ...rawSub,
          ...localOvr,
          items:
            Array.isArray(localOvr.items) && localOvr.items.length > 0
              ? localOvr.items
              : rawSub.items,
          stockConfirmed: Boolean(
            localOvr.stockConfirmed ?? rawSub.stockConfirmed
          ),
          shippingLabelUnlocked: Boolean(
            localOvr.shippingLabelUnlocked ?? rawSub.shippingLabelUnlocked
          ),
          status:
            rawSub.status === 'New Order' && localOvr.status
              ? localOvr.status
              : rawSub.status,
        }
      : rawSub;
    const seqNum = fallbackBaseInvSeq + idx;
    const isSubPendingUnconfirmed =
      !sub.stockConfirmed && (sub.status === 'New Order' || !sub.status);
    const rawAssignedInv = isSubPendingUnconfirmed
      ? ''
      : String(
          sub.buyerInvoiceNo ||
            sub.invoiceNumber ||
            sub.invoiceSnapshot?.buyerInvoiceNo ||
            sub.invoiceSnapshot?.invoiceNumber ||
            ''
        ).trim();
    const snap = rawAssignedInv
      ? ensureSubOrderInvoiceSnapshot(
          { ...sub, invoiceNumber: rawAssignedInv, buyerInvoiceNo: rawAssignedInv },
          {
            ...raw,
            id,
            customerName,
            customerPhone: phone,
            customerAddress: address,
            gstEnabled,
            gstPercent,
          },
          settings,
          seqNum
        )
      : sub.invoiceSnapshot
      ? {
          ...sub.invoiceSnapshot,
          invoiceNumber: '',
          buyerInvoiceNo: '',
        }
      : undefined;
    return {
      ...sub,
      invoiceNumber: rawAssignedInv,
      buyerInvoiceNo: rawAssignedInv || undefined,
      invoiceSnapshot: snap,
    };
  });

  const firstAssignedSubInv = existingSubOrders
    .map((s) =>
      !s.stockConfirmed && (s.status === 'New Order' || !s.status)
        ? ''
        : String(s.buyerInvoiceNo || s.invoiceNumber || '').trim()
    )
    .find(Boolean);
  const invoiceNumber =
    firstAssignedSubInv ||
    (existingSubOrders.length === 0
      ? String(raw.buyerInvoiceNo || raw.invoiceNumber || '').trim()
      : '') ||
    '';

  const deliveryCharge =
    typeof raw.deliveryCharge === 'number'
      ? raw.deliveryCharge
      : existingSubOrders.reduce((s, sub) => s + sub.deliveryCharge, 0);

  const grandTotal =
    typeof raw.grandTotal === 'number'
      ? raw.grandTotal
      : typeof raw.totalAmount === 'number'
      ? raw.totalAmount
      : typeof raw.total === 'number'
      ? raw.total
      : subtotal + taxAmount + deliveryCharge;

  const advancePayableNow =
    typeof raw.advancePayableNow === 'number'
      ? raw.advancePayableNow
      : 2 * deliveryCharge;

  const remainingCodBalance =
    typeof raw.remainingCodBalance === 'number'
      ? raw.remainingCodBalance
      : Math.max(0, grandTotal - advancePayableNow);

  const orderStatus = (raw.orderStatus || raw.status || 'Pending') as OrderStatus;
  const paymentMode =
    raw.paymentMode || raw.paymentMethod || 'Partial COD (2x Delivery Advance)';

  const baseNormalized: Order = {
    id,
    dbId: raw.dbId,
    orderId: id,
    invoiceNumber,
    createdAt: raw.createdAt || new Date().toISOString(),
    customerId: raw.customerId,
    customerName,
    customerShopName: raw.customerShopName,
    customerPhone: phone,
    mobile: phone,
    phone,
    customerAddress: address,
    customerPincode: raw.customerPincode,
    buyerGstin:
      raw.buyerGstin ||
      raw.masterInvoiceSnapshot?.customerDetails?.gstin ||
      existingSubOrders[0]?.buyerGstin ||
      undefined,
    address,
    paymentMode,
    paymentMethod: paymentMode,
    items,
    subOrders: existingSubOrders,
    subtotal,
    taxAmount,
    gstEnabled,
    gstPercent,
    gstinNumber: raw.gstinNumber || settings.gstSettings?.gstinNumber,
    deliveryCharge,
    advancePayableNow,
    remainingCodBalance,
    advanceUpiRef: raw.advanceUpiRef,
    grandTotal,
    total: grandTotal,
    totalAmount: grandTotal,
    status: orderStatus,
    orderStatus,
    commissionRate: raw.commissionRate,
    adminCommissionAmount: raw.adminCommissionAmount,
    vendorNetPayout: raw.vendorNetPayout,
    rtoReason: raw.rtoReason || '',
    isRestocked: Boolean(raw.isRestocked ?? false),
  };

  baseNormalized.masterInvoiceSnapshot =
    raw.masterInvoiceSnapshot ||
    buildMasterOrderCombinedSnapshot(baseNormalized, settings);

  return baseNormalized;
}

function mapAppSettingsRowToStoreSettings(
  row: Record<string, unknown> | null
): { settings: StoreSettings; themeSettings: ThemeSettings } {
  if (!row) {
    return {
      settings: { ...INITIAL_SETTINGS },
      themeSettings: { ...INITIAL_THEME_SETTINGS },
    };
  }

  const brandName =
    (row.brand_name as string) || INITIAL_THEME_SETTINGS.brandName;
  const contactPhone =
    (row.contact_phone as string) || INITIAL_THEME_SETTINGS.contactPhone;
  const logoUrl = (row.logo_url as string) || '';
  const primaryColor =
    (row.primary_color as string) || INITIAL_THEME_SETTINGS.primaryColor;
  const secondaryColor =
    (row.secondary_color as string) || INITIAL_THEME_SETTINGS.secondaryColor;
  const accentColor =
    (row.accent_color as string) || INITIAL_THEME_SETTINGS.accentColor;

  const themeSettings: ThemeSettings = {
    brandName,
    logoUrl,
    primaryColor,
    secondaryColor,
    accentColor,
    contactPhone,
  };

  const gstEnabled = Boolean(row.gst_enabled ?? false);
  const gstPercent = Number(row.gst_percent ?? 18);
  const gstin =
    (row.gstin as string) || INITIAL_GST_SETTINGS.gstinNumber;
  const defaultDeliveryCharge = Number(row.default_delivery_charge ?? 150);
  const minVendorOrder = Number(row.min_vendor_order ?? 1500);
  const advanceMultiplier = Number(row.advance_delivery_multiplier ?? 2);
  const adminWhatsapp =
    (row.admin_whatsapp as string) ||
    contactPhone.replace(/[^0-9]/g, '') ||
    '917830831124';

  const rawCategoryComm =
    row.category_commissions &&
    typeof row.category_commissions === 'object' &&
    !Array.isArray(row.category_commissions)
      ? (row.category_commissions as Record<string, unknown>)
      : {};
  const categoryCommissions: Record<string, number> = {};
  Object.entries(rawCategoryComm).forEach(([k, v]) => {
    const n = Number(v);
    if (!Number.isNaN(n) && n >= 0 && n <= 80) {
      categoryCommissions[k] = n;
    }
  });

  const defaultCommissionPercent =
    row.default_commission_percent !== undefined &&
    row.default_commission_percent !== null &&
    !Number.isNaN(Number(row.default_commission_percent))
      ? Math.max(0, Math.min(80, Number(row.default_commission_percent)))
      : INITIAL_SETTINGS.defaultCommissionPercent;

  const platformSupportPhone =
    String(row.platform_support_phone || '').trim() ||
    contactPhone ||
    '+91 7830831124';
  const platformEmail =
    String(row.platform_email || '').trim() || 'support@hardwarehouse.in';
  const rawPlatformAddress = String(row.platform_address || '').trim();
  const platformAddressLower = rawPlatformAddress.toLowerCase();
  const isLegacyDadriStoreAddress =
    !rawPlatformAddress ||
    platformAddressLower.includes('railway road, dadri') ||
    platformAddressLower.includes('dadri, greater noida') ||
    platformAddressLower.includes('203207');
  const platformAddress = isLegacyDadriStoreAddress
    ? 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001'
    : rawPlatformAddress;
  const defaultDispatchMode: VendorDispatchMode =
    normalizeDispatchMode(row.default_dispatch_mode as string | null) ||
    'courier_label';

  const settings: StoreSettings = {
    ...INITIAL_SETTINGS,
    storeName: brandName,
    legalName:
      (row.legal_name as string) ||
      readLocalCompanyBillingMeta().legalName ||
      '',
    companyCin:
      (row.cin as string) || readLocalCompanyBillingMeta().companyCin || '',
    companyStateName:
      (row.state_name as string) ||
      readLocalCompanyBillingMeta().companyStateName ||
      '',
    companyStateCode:
      (row.state_code as string) ||
      readLocalCompanyBillingMeta().companyStateCode ||
      '',
    allowVendorPrintBuyerInvoice: Boolean(
      row.allow_vendor_print_buyer_invoice ??
        readLocalCompanyBillingMeta().allowVendorPrintBuyerInvoice ??
        false
    ),
    location: platformAddress,
    address: platformAddress,
    platformAddress,
    whatsappNumber: adminWhatsapp,
    displayPhone: platformSupportPhone,
    supportPhone: platformSupportPhone,
    platformSupportPhone,
    platformEmail,
    defaultDispatchMode,
    minOrderValue: minVendorOrder,
    advanceDeliveryMultiplier: advanceMultiplier,
    defaultCommissionPercent,
    categoryCommissions,
    enableGST: gstEnabled,
    gstPercent,
    adminPassword: (row.admin_password as string) || 'Admin@2026',
    otpProvider: (row.otp_provider as string) || 'Fast2SMS',
    otpApiKey: (row.otp_api_key as string) || '',
    enablePackagingVideo: Boolean(row.enable_packaging_video ?? false),
    videoAutoDeleteDays: Number(row.video_auto_delete_days ?? 15),
    themeSettings,
    logisticsSettings: {
      ...INITIAL_LOGISTICS_SETTINGS,
      partnerName:
        ((row.courier_partner as string) ||
          INITIAL_LOGISTICS_SETTINGS.partnerName) as StoreSettings['logisticsSettings']['partnerName'],
      merchantCode: (row.courier_api_token as string) || '',
      dispatchAlertEndpoint: (row.courier_webhook_url as string) || '',
      baseDeliveryChargePerVendor: defaultDeliveryCharge,
    },
    whatsappSettings: {
      ...INITIAL_WHATSAPP_SETTINGS,
      adminNotifyPhone: adminWhatsapp,
      alertServiceEndpoint: (row.whatsapp_webhook_url as string) || '',
    },
    gstSettings: {
      enableGst: gstEnabled,
      gstinNumber: gstin,
      defaultGstPercent: gstPercent,
    },
    integrationSettings:
      row.integration_settings &&
      typeof row.integration_settings === 'object' &&
      !Array.isArray(row.integration_settings)
        ? (row.integration_settings as IntegrationSettings)
        : readLocalIntegrationSettings(),
  };

  return { settings, themeSettings };
}

function mapStoreSettingsToAppSettingsRow(settings: StoreSettings) {
  const theme = settings.themeSettings || INITIAL_THEME_SETTINGS;
  const gst = settings.gstSettings || INITIAL_GST_SETTINGS;
  const logistics = settings.logisticsSettings || INITIAL_LOGISTICS_SETTINGS;
  const whatsapp = settings.whatsappSettings || INITIAL_WHATSAPP_SETTINGS;
  const supportPhone =
    settings.platformSupportPhone ||
    theme.contactPhone ||
    settings.displayPhone ||
    settings.supportPhone ||
    '+91 7830831124';
  const rawSaveAddress = String(
    settings.platformAddress || settings.address || ''
  ).trim();
  const saveAddressLower = rawSaveAddress.toLowerCase();
  const platformAddress =
    !rawSaveAddress ||
    saveAddressLower.includes('railway road, dadri') ||
    saveAddressLower.includes('dadri, greater noida') ||
    saveAddressLower.includes('203207')
      ? 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001'
      : rawSaveAddress;
  const platformEmail =
    (settings.platformEmail || '').trim() || 'support@hardwarehouse.in';
  const defaultDispatchMode: VendorDispatchMode =
    normalizeDispatchMode(settings.defaultDispatchMode) || 'courier_label';

  return {
    id: 1,
    brand_name: theme.brandName || settings.storeName || 'Hardware House',
    legal_name: (settings.legalName || '').trim(),
    cin: (settings.companyCin || '').trim(),
    state_name: (settings.companyStateName || '').trim(),
    state_code: (settings.companyStateCode || '').trim(),
    allow_vendor_print_buyer_invoice: Boolean(
      settings.allowVendorPrintBuyerInvoice ?? false
    ),
    logo_url: theme.logoUrl || '',
    contact_phone: supportPhone,
    platform_support_phone: supportPhone,
    platform_email: platformEmail,
    platform_address: platformAddress,
    default_dispatch_mode: defaultDispatchMode,
    primary_color: theme.primaryColor || '#F97316',
    secondary_color: theme.secondaryColor || '#1E293B',
    accent_color: theme.accentColor || '#EA580C',
    min_vendor_order: Number(settings.minOrderValue || 1500),
    advance_delivery_multiplier: Number(
      settings.advanceDeliveryMultiplier || 2
    ),
    default_delivery_charge: Number(
      logistics.baseDeliveryChargePerVendor || 150
    ),
    default_commission_percent: Math.max(
      0,
      Math.min(80, Number(settings.defaultCommissionPercent ?? 10))
    ),
    category_commissions: settings.categoryCommissions || {},
    gst_enabled: Boolean(gst.enableGst ?? settings.enableGST),
    gstin: gst.gstinNumber || '09AABCH2026H1Z5',
    gst_percent: Number(gst.defaultGstPercent ?? settings.gstPercent ?? 18),
    courier_partner: logistics.partnerName || 'Delhivery',
    courier_api_token: logistics.merchantCode || '',
    courier_webhook_url: logistics.dispatchAlertEndpoint || '',
    admin_whatsapp:
      whatsapp.adminNotifyPhone || settings.whatsappNumber || '917830831124',
    whatsapp_webhook_url: whatsapp.alertServiceEndpoint || '',
    otp_provider: settings.otpProvider || 'Fast2SMS',
    otp_api_key: settings.otpApiKey || '',
    enable_packaging_video: Boolean(settings.enablePackagingVideo ?? false),
    video_auto_delete_days: Number(settings.videoAutoDeleteDays || 15),
    admin_password: settings.adminPassword || 'Admin@2026',
    integration_settings: settings.integrationSettings || {},
    updated_at: new Date().toISOString(),
  };
}

function mapSubOrderRowToVendorSubOrder(
  row: Record<string, unknown>,
  vendorsMap: Map<string, Vendor>
): VendorSubOrder {
  const vendorId = String(row.vendor_id || '');
  const vendorObj = vendorsMap.get(vendorId);
  const rawItems = Array.isArray(row.items)
    ? (row.items as OrderItem[])
    : [];
  const items: OrderItem[] = rawItems.map((it) => {
    const availStatus = isOrderItemAvailable(it)
      ? 'available'
      : 'not_available';
    return {
      ...it,
      availabilityStatus: availStatus,
      availability_status: availStatus,
    };
  });
  const subtotal = Number(row.subtotal || 0);
  const subStatus = ((row.status as SubOrderStatus) || 'New Order') as SubOrderStatus;
  const availableItems = items.filter((it) => isOrderItemAvailable(it));
  const computedAvailableVendorSubtotal =
    subStatus === 'Cancelled' || availableItems.length === 0
      ? 0
      : availableItems.reduce((s, it) => {
          const qty = Math.max(1, Number(it.qty ?? it.quantity ?? 1));
          const vPrice = Number(
            it.vendorPrice ?? it.vendor_price ?? it.unitPrice ?? it.price ?? 0
          );
          return s + vPrice * qty;
        }, 0);
  const vendorSubtotal =
    row.vendor_subtotal !== undefined &&
    row.vendor_subtotal !== null &&
    !Number.isNaN(Number(row.vendor_subtotal))
      ? Number(row.vendor_subtotal)
      : computedAvailableVendorSubtotal;
  const deliveryCharge = Number(row.delivery_charge ?? 150);
  const taxAmount = Number(row.tax_amount || 0);
  const grandTotal = Number(
    row.grand_total !== undefined && row.grand_total !== null
      ? row.grand_total
      : subtotal + deliveryCharge + taxAmount
  );
  const advanceAllocated = Number(
    row.advance_share ?? 2 * deliveryCharge
  );
  const codBalanceToCollect = Number(
    row.cod_balance_payable ?? Math.max(0, grandTotal - advanceAllocated)
  );
  const subOrderId = String(row.sub_order_number || row.sub_order_id || '');
  const splitMatch = subOrderId.match(/-(HH\d+)-/i);
  const hhSeq =
    row.hh_seq !== undefined && row.hh_seq !== null && Number(row.hh_seq) > 0
      ? Number(row.hh_seq)
      : splitMatch
      ? parseInt(splitMatch[1].replace(/[^0-9]/g, ''), 10) || 1
      : 1;
  const splitSequence = splitMatch
    ? splitMatch[1].toUpperCase()
    : `HH${String(hhSeq).padStart(4, '0')}`;
  const totalQty = availableItems.reduce(
    (s, i) => s + Number(i.qty || i.quantity || 1),
    0
  );
  const rawSnapObj =
    row.invoice_snapshot && typeof row.invoice_snapshot === 'object'
      ? (row.invoice_snapshot as Record<string, unknown>)
      : undefined;
  const snapshot =
    rawSnapObj &&
    typeof rawSnapObj.invoiceNumber === 'string' &&
    rawSnapObj.invoiceNumber.trim()
      ? (rawSnapObj as unknown as InvoiceSnapshot)
      : undefined;

  const stockConfirmed = Boolean(
    row.stock_confirmed ??
      rawSnapObj?.stockConfirmed ??
      (Boolean(row.shipping_label_unlocked) || subStatus !== 'New Order')
  );

  const isPendingUnconfirmedSub =
    !stockConfirmed && (subStatus === 'New Order' || !subStatus);
  const buyerInvoiceNo = isPendingUnconfirmedSub
    ? ''
    : String(
        row.buyer_invoice_no ||
          row.invoice_number ||
          snapshot?.buyerInvoiceNo ||
          snapshot?.invoiceNumber ||
          ''
      ).trim();
  const vendorInvoiceNo = isPendingUnconfirmedSub
    ? ''
    : String(row.vendor_invoice_no || snapshot?.vendorInvoiceNo || '').trim();
  const poRefNo = String(row.po_ref_no || snapshot?.poRefNo || '');

  const baseSub: VendorSubOrder = {
    id: String(row.id || ''),
    masterOrderRef: String(row.master_order_ref || ''),
    subOrderId,
    subOrderNumber: subOrderId,
    hhSeq,
    masterOrderId: String(row.master_order_id || ''),
    splitSequence,
    invoiceNumber: buyerInvoiceNo,
    buyerInvoiceNo: buyerInvoiceNo || undefined,
    vendorInvoiceNo: vendorInvoiceNo || undefined,
    poRefNo: poRefNo || undefined,
    invoiceSnapshot: snapshot,
    vendorId,
    vendorCode: String(
      row.vendor_code || vendorObj?.vendorCode || 'V001'
    ).toUpperCase(),
    vendorName: String(
      row.vendor_name || vendorObj?.shopName || IN_HOUSE_VENDOR_NAME
    ),
    vendorPhone:
      vendorObj?.whatsappNumber ||
      vendorObj?.phone ||
      snapshot?.vendorDetails?.phone ||
      '917830831124',
    vendorAddress:
      vendorObj?.address ||
      snapshot?.vendorDetails?.address ||
      'Sabji Mandi, Jaiganj, Aligarh, UP - 202001',
    vendorPickupPincode:
      vendorObj?.pickupPincode ||
      snapshot?.vendorDetails?.pickupPincode ||
      '202001',
    vendorGstin: (vendorObj?.gstin || '').trim().toUpperCase() || undefined,
    customerName: snapshot?.customerDetails?.name,
    customerShopName:
      (row.buyer_business_name as string) ||
      snapshot?.customerDetails?.shopName ||
      undefined,
    customerPhone: snapshot?.customerDetails?.phone,
    customerAddress: snapshot?.customerDetails?.address,
    buyerGstin:
      (row.buyer_gstin as string) ||
      snapshot?.customerDetails?.gstin ||
      undefined,
    items,
    subtotal,
    vendorSubtotal,
    taxAmount,
    deliveryCharge,
    grandTotal,
    advanceAllocated,
    codBalanceToCollect,
    estimatedWeightKg:
      Number(rawSnapObj?.weightKg || 0) > 0
        ? Number(rawSnapObj?.weightKg)
        : Math.max(0.5, Number((Math.max(1, totalQty) * 0.45).toFixed(1))),
    status: subStatus,
    packingVideoUrl: (row.packing_video_url as string) || undefined,
    packingVideoPublicId: (row.packing_video_public_id as string) || undefined,
    packingVideoName: row.packing_video_url ? 'Packing Video (MP4)' : undefined,
    packingVideoUploadedAt:
      (row.packing_video_uploaded_at as string) || undefined,
    videoRejectionNote:
      (row.video_rejection_note as string) || undefined,
    holdVideoForClaim: Boolean(row.hold_video_for_claim ?? false),
    videoAutoCleaned: Boolean(row.video_auto_cleaned ?? false),
    shippingLabelUnlocked: Boolean(row.shipping_label_unlocked ?? false),
    logisticsPartner: (row.courier_name as string) || 'Delhivery B2B Surface',
    courierCode: (row.courier_code as string) || '',
    courierName: (row.courier_name as string) || '',
    courierLogoUrl: (row.courier_logo_url as string) || '',
    awbCode:
      (row.awb_number as string) ||
      (row.tracking_number as string) ||
      undefined,
    awbNumber:
      (row.awb_number as string) ||
      (row.tracking_number as string) ||
      '',
    routingCode: (row.routing_code as string) || '',
    numBoxes: Math.max(1, Number(row.num_boxes ?? 1) || 1),
    paymentModeCode:
      row.payment_mode === 'PREPAID' ||
      row.payment_mode === 'PARTIAL_COD' ||
      row.payment_mode === 'COD'
        ? (row.payment_mode as 'PREPAID' | 'PARTIAL_COD' | 'COD')
        : undefined,
    codPayable:
      row.cod_payable !== undefined && row.cod_payable !== null
        ? Number(row.cod_payable)
        : codBalanceToCollect,
    razorpayPaymentId: (row.razorpay_payment_id as string) || '',
    razorpayOrderId: (row.razorpay_order_id as string) || '',
    roundOff: snapshot?.totals?.roundOff,
    supplyType: snapshot?.gstState?.supplyType,
    deliveredAt: (row.delivered_at as string) || undefined,
    commissionRate:
      row.commission_rate !== undefined && row.commission_rate !== null
        ? Number(row.commission_rate)
        : undefined,
    adminCommissionAmount:
      row.admin_commission_amount !== undefined &&
      row.admin_commission_amount !== null
        ? Number(row.admin_commission_amount)
        : undefined,
    vendorNetPayout:
      row.vendor_net_payout !== undefined && row.vendor_net_payout !== null
        ? Number(row.vendor_net_payout)
        : undefined,
    rtoReason: (row.rto_reason as string) || '',
    debitNoteNumber:
      String(
        row.debit_note_number ||
          (typeof rawSnapObj?.debitNoteNumber === 'string'
            ? rawSnapObj.debitNoteNumber
            : '') ||
          ''
      ).trim() || undefined,
    debitNoteDate:
      (row.debit_note_date as string) ||
      (typeof rawSnapObj?.debitNoteDate === 'string'
        ? rawSnapObj.debitNoteDate
        : undefined) ||
      undefined,
    ocnNumber:
      String(
        row.ocn_number ||
          (typeof rawSnapObj?.ocnNumber === 'string'
            ? rawSnapObj.ocnNumber
            : '') ||
          ''
      ).trim() || undefined,
    ocnDate:
      (row.ocn_date as string) ||
      (typeof rawSnapObj?.ocnDate === 'string'
        ? rawSnapObj.ocnDate
        : undefined) ||
      undefined,
    cancelledBy:
      rawSnapObj?.cancelledBy === 'buyer' ||
      rawSnapObj?.cancelledBy === 'vendor' ||
      rawSnapObj?.cancelledBy === 'admin'
        ? (rawSnapObj.cancelledBy as 'buyer' | 'vendor' | 'admin')
        : undefined,
    cancellationReason:
      (row.cancellation_reason as string) ||
      (typeof rawSnapObj?.cancellationReason === 'string'
        ? rawSnapObj.cancellationReason
        : undefined) ||
      undefined,
    stockConfirmed,
    stockConfirmedAt:
      (row.stock_confirmed_at as string) ||
      (typeof rawSnapObj?.stockConfirmedAt === 'string'
        ? rawSnapObj.stockConfirmedAt
        : undefined) ||
      undefined,
    isRestocked: Boolean(row.is_restocked ?? false),
    createdAt: (row.created_at as string) || new Date().toISOString(),
  };

  const localOverride = readLocalSubOrderOverrides()[subOrderId];
  if (localOverride) {
    const rankStatus = (st?: string): number => {
      if (!st || st === 'New Order') return 0;
      if (st === 'Packed') return 1;
      if (
        st === 'Pending Video Approval' ||
        st === 'Video Uploaded' ||
        st === 'Video Rejected' ||
        st === 'Ready for Dispatch' ||
        st === 'Ready for Pickup'
      )
        return 2;
      if (st === 'In Transit' || st === 'Shipped' || st === 'Out for Delivery')
        return 3;
      return 4;
    };
    const resolvedStatus =
      localOverride.status &&
      rankStatus(localOverride.status) >= rankStatus(baseSub.status)
        ? localOverride.status
        : baseSub.status;

    return {
      ...baseSub,
      ...localOverride,
      items:
        Array.isArray(localOverride.items) && localOverride.items.length > 0
          ? localOverride.items
          : baseSub.items,
      stockConfirmed: Boolean(
        localOverride.stockConfirmed || baseSub.stockConfirmed
      ),
      shippingLabelUnlocked: Boolean(
        localOverride.shippingLabelUnlocked || baseSub.shippingLabelUnlocked
      ),
      packingVideoUrl:
        baseSub.packingVideoUrl || localOverride.packingVideoUrl,
      packingVideoPublicId:
        baseSub.packingVideoPublicId || localOverride.packingVideoPublicId,
      packingVideoUploadedAt:
        baseSub.packingVideoUploadedAt || localOverride.packingVideoUploadedAt,
      courierName: baseSub.courierName || localOverride.courierName || '',
      courierLogoUrl:
        baseSub.courierLogoUrl || localOverride.courierLogoUrl || '',
      awbNumber: baseSub.awbNumber || localOverride.awbNumber || '',
      awbCode: baseSub.awbCode || localOverride.awbCode || localOverride.awbNumber,
      numBoxes: baseSub.numBoxes || localOverride.numBoxes || 1,
      isRestocked: Boolean(baseSub.isRestocked || localOverride.isRestocked),
      buyerInvoiceNo:
        baseSub.buyerInvoiceNo ||
        (baseSub.stockConfirmed ? localOverride.buyerInvoiceNo : undefined),
      vendorInvoiceNo:
        baseSub.vendorInvoiceNo ||
        (baseSub.stockConfirmed ? localOverride.vendorInvoiceNo : undefined),
      invoiceNumber:
        baseSub.invoiceNumber ||
        (baseSub.stockConfirmed ? localOverride.invoiceNumber || '' : ''),
      debitNoteNumber:
        baseSub.debitNoteNumber ||
        (baseSub.status === 'Cancelled' || isRtoDeliveredStatus(baseSub.status)
          ? localOverride.debitNoteNumber
          : undefined),
      debitNoteDate:
        baseSub.debitNoteDate ||
        (baseSub.status === 'Cancelled' || isRtoDeliveredStatus(baseSub.status)
          ? localOverride.debitNoteDate
          : undefined),
      ocnNumber:
        baseSub.ocnNumber ||
        (baseSub.status === 'Cancelled' ? localOverride.ocnNumber : undefined),
      ocnDate:
        baseSub.ocnDate ||
        (baseSub.status === 'Cancelled' ? localOverride.ocnDate : undefined),
      status: resolvedStatus,
    };
  }
  return baseSub;
}

function mapVendorPayoutRow(row: Record<string, unknown>): VendorPayout {
  const modeRaw = String(row.payment_mode || 'UPI');
  const paymentMode: VendorPayoutMode =
    modeRaw === 'Bank Transfer' || modeRaw === 'Cash' ? modeRaw : 'UPI';

  return {
    id: String(row.id || ''),
    vendorId: String(row.vendor_id || ''),
    vendorCode: String(row.vendor_code || '').toUpperCase(),
    vendorName: String(row.vendor_name || 'Vendor'),
    amount: Number(row.amount || 0),
    paymentMode,
    transactionRef: String(row.transaction_ref || ''),
    payoutDate:
      String(row.payout_date || '').slice(0, 10) ||
      new Date().toISOString().slice(0, 10),
    notes: String(row.notes || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapMasterAndSubOrdersToOrder(
  masterRow: Record<string, unknown>,
  subRows: Array<Record<string, unknown>>,
  vendorsMap: Map<string, Vendor>,
  settings: StoreSettings
): Order {
  const masterId = String(
    masterRow.master_order_number || masterRow.master_order_id || 'OD0001'
  );
  const dbId = String(masterRow.id || '');
  const subOrders = subRows
    .map((sr) => mapSubOrderRowToVendorSubOrder(sr, vendorsMap))
    .sort((a, b) => (a.hhSeq || 0) - (b.hhSeq || 0) || a.subOrderId.localeCompare(b.subOrderId));

  const allItems: OrderItem[] = [];
  subOrders.forEach((sub) => {
    (sub.items || []).forEach((it) => {
      allItems.push({
        ...it,
        vendorId: it.vendorId || sub.vendorId,
        vendorCode: it.vendorCode || sub.vendorCode,
        vendorName: it.vendorName || sub.vendorName,
      });
    });
  });
  if (allItems.length === 0 && Array.isArray(masterRow.items)) {
    (masterRow.items as OrderItem[]).forEach((it) => {
      allItems.push(it);
    });
  }

  const subtotal = Number(masterRow.subtotal || 0);
  const deliveryCharge = Number(masterRow.total_delivery_charge || 0);
  const taxAmount = Number(masterRow.tax_amount || 0);
  const grandTotal = Number(masterRow.grand_total || 0);
  const advancePayableNow = Number(masterRow.advance_paid_online || 0);
  const remainingCodBalance = Number(masterRow.cod_balance_payable || 0);
  const masterSnapshot =
    masterRow.invoice_snapshot &&
    typeof masterRow.invoice_snapshot === 'object' &&
    (masterRow.invoice_snapshot as InvoiceSnapshot).invoiceNumber
      ? (masterRow.invoice_snapshot as InvoiceSnapshot)
      : undefined;

  const firstConfirmedSubInv = subOrders
    .map((s) =>
      !s.stockConfirmed && (s.status === 'New Order' || !s.status)
        ? ''
        : String(s.buyerInvoiceNo || s.invoiceNumber || '').trim()
    )
    .find(Boolean);
  const resolvedMasterInvNo =
    firstConfirmedSubInv ||
    (subOrders.length === 0
      ? String(masterSnapshot?.invoiceNumber || '').trim()
      : '');

  return normalizeOrder(
    {
      id: masterId,
      dbId,
      orderId: masterId,
      masterOrderNumber: masterId,
      invoiceNumber: resolvedMasterInvNo,
      buyerInvoiceNo: resolvedMasterInvNo || undefined,
      masterInvoiceSnapshot: resolvedMasterInvNo ? masterSnapshot : undefined,
      createdAt:
        (masterRow.created_at as string) || new Date().toISOString(),
      customerId: (masterRow.customer_id as string) || undefined,
      customerName: (masterRow.customer_name as string) || 'Customer',
      customerShopName:
        (masterRow.customer_shop_name as string) || undefined,
      customerPhone: (masterRow.customer_phone as string) || '',
      phone: (masterRow.customer_phone as string) || '',
      mobile: (masterRow.customer_phone as string) || '',
      customerAddress: (masterRow.customer_address as string) || '',
      address: (masterRow.customer_address as string) || '',
      customerPincode: (masterRow.customer_pincode as string) || undefined,
      buyerGstin:
        (masterRow.buyer_gstin as string) ||
        masterSnapshot?.customerDetails?.gstin ||
        subOrders[0]?.buyerGstin ||
        undefined,
      paymentMode: ((masterRow.payment_mode as string) ||
        'Partial COD (2x Delivery Advance)') as PaymentMode,
      paymentMethod: ((masterRow.payment_mode as string) ||
        'Partial COD (2x Delivery Advance)') as PaymentMode,
      advanceUpiRef: (masterRow.advance_payment_ref as string) || undefined,
      items: allItems,
      subOrders,
      subtotal,
      deliveryCharge,
      taxAmount,
      gstEnabled: taxAmount > 0,
      gstPercent: settings.gstPercent || 18,
      gstinNumber: settings.gstSettings?.gstinNumber,
      advancePayableNow,
      remainingCodBalance,
      grandTotal,
      total: grandTotal,
      totalAmount: grandTotal,
      status: (masterRow.status as OrderStatus) || 'Pending',
      orderStatus: (masterRow.status as OrderStatus) || 'Pending',
      courierName:
        (masterRow.courier_name as string) ||
        subOrders[0]?.courierName ||
        subOrders[0]?.logisticsPartner ||
        '',
      courierLogoUrl:
        (masterRow.courier_logo_url as string) ||
        subOrders[0]?.courierLogoUrl ||
        '',
      awbNumber:
        (masterRow.awb_number as string) ||
        subOrders[0]?.awbNumber ||
        subOrders[0]?.awbCode ||
        '',
      numBoxes: Math.max(
        1,
        Number(masterRow.num_boxes ?? subOrders[0]?.numBoxes ?? 1) || 1
      ),
      commissionRate:
        masterRow.commission_rate !== undefined &&
        masterRow.commission_rate !== null
          ? Number(masterRow.commission_rate)
          : undefined,
      adminCommissionAmount:
        masterRow.admin_commission_amount !== undefined &&
        masterRow.admin_commission_amount !== null
          ? Number(masterRow.admin_commission_amount)
          : undefined,
      vendorNetPayout:
        masterRow.vendor_net_payout !== undefined &&
        masterRow.vendor_net_payout !== null
          ? Number(masterRow.vendor_net_payout)
          : undefined,
      rtoReason: (masterRow.rto_reason as string) || '',
      isRestocked: Boolean(masterRow.is_restocked ?? false),
    },
    settings
  );
}

/**
 * Queries live Supabase `public.sub_orders` ONLY for rows where `ocn_number` is non-null
 * and starts with `OCN/{fyCompact}/` (e.g. `OCN/2627/%`) to compute the current MAX
 * independent OCN sequence number.
 * - NEVER derives from Master Order ID, Sub-Order ID, total orders, or localStorage.
 * - Returns 0 when 0 matching `OCN/2627/%` rows exist so the first OCN is strictly `OCN/2627/00001`.
 */
async function getMaxOcnSequence(nowIso: string): Promise<number> {
  const { compact: fyCompact } = getIndianFinancialYear(nowIso);
  const ocnPrefix = `OCN/${fyCompact}/`;
  const ocnFyRegex = new RegExp(`^OCN/${fyCompact}/0*(\\d+)$`, 'i');
  let maxOcnSeq = 0;

  const inspectValue = (val: unknown) => {
    const str = String(val || '').trim();
    if (!str) return;
    const m = str.match(ocnFyRegex);
    if (m) {
      const num = parseInt(m[1], 10);
      if (Number.isFinite(num) && num > maxOcnSeq) maxOcnSeq = num;
    }
  };

  const { data: ocnRows, error: ocnFetchErr } = await supabase
    .from('sub_orders')
    .select('ocn_number')
    .not('ocn_number', 'is', null)
    .like('ocn_number', `${ocnPrefix}%`)
    .limit(5000);

  if (!ocnFetchErr && Array.isArray(ocnRows)) {
    ocnRows.forEach((rec) => {
      inspectValue((rec as Record<string, unknown>).ocn_number);
    });
    return maxOcnSeq;
  }

  // Graceful fallback ONLY if `ocn_number` column does not exist yet in Supabase schema
  if (ocnFetchErr && isMissingColumnOrSchemaError(ocnFetchErr)) {
    const retry = await supabase
      .from('sub_orders')
      .select('invoice_snapshot')
      .not('invoice_snapshot->>ocnNumber', 'is', null)
      .like('invoice_snapshot->>ocnNumber', `${ocnPrefix}%`)
      .limit(5000);

    if (!retry.error && Array.isArray(retry.data)) {
      retry.data.forEach((rec) => {
        const snapRec =
          rec &&
          typeof (rec as Record<string, unknown>).invoice_snapshot === 'object'
            ? ((rec as Record<string, unknown>).invoice_snapshot as Record<
                string,
                unknown
              >)
            : null;
        inspectValue(snapRec?.ocnNumber);
      });
    }
  }

  return maxOcnSeq;
}

/**
 * Queries live Supabase `public.sub_orders` STRICTLY for rows where `debit_note_number`
 * starts with the exact vendor-scoped prefix `HH-CN/{VENDOR_CODE}/{fyCompact}/%`
 * (e.g. `HH-CN/V002/2627/%`).
 * - Reuses existing `debit_note_number` column under the hood (zero DB schema changes).
 * - NEVER mixes other vendor codes, legacy non-vendor-coded rows, Order IDs, or localStorage.
 * - Returns 0 when 0 rows match so each vendor's first Credit Note is strictly `HH-CN/{VENDOR_CODE}/2627/00001`.
 */
async function getMaxDebitNoteSequenceForVendor(
  vendorCode: string,
  nowIso: string
): Promise<number> {
  const { compact: fyCompact } = getIndianFinancialYear(nowIso);
  const cleanCode =
    String(vendorCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '') || 'V001';
  const escapedCode = cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const dnPrefix = `HH-CN/${cleanCode}/${fyCompact}/`;
  const dnExactRegex = new RegExp(
    `^HH-CN/${escapedCode}/${fyCompact}/0*(\\d+)$`,
    'i'
  );
  let maxDnSeq = 0;

  const inspectValue = (val: unknown) => {
    const str = String(val || '').trim();
    if (!str) return;
    const m = str.match(dnExactRegex);
    if (m) {
      const num = parseInt(m[1], 10);
      if (Number.isFinite(num) && num > maxDnSeq) maxDnSeq = num;
    }
  };

  const { data: dnRows, error: dnFetchErr } = await supabase
    .from('sub_orders')
    .select('debit_note_number')
    .not('debit_note_number', 'is', null)
    .like('debit_note_number', `${dnPrefix}%`)
    .limit(5000);

  if (!dnFetchErr && Array.isArray(dnRows)) {
    dnRows.forEach((rec) => {
      inspectValue((rec as Record<string, unknown>).debit_note_number);
    });
    return maxDnSeq;
  }

  // Graceful fallback ONLY if `debit_note_number` column does not exist yet in Supabase schema
  if (dnFetchErr && isMissingColumnOrSchemaError(dnFetchErr)) {
    const retry = await supabase
      .from('sub_orders')
      .select('invoice_snapshot')
      .not('invoice_snapshot->>debitNoteNumber', 'is', null)
      .like('invoice_snapshot->>debitNoteNumber', `${dnPrefix}%`)
      .limit(5000);

    if (!retry.error && Array.isArray(retry.data)) {
      retry.data.forEach((rec) => {
        const snapRec =
          rec &&
          typeof (rec as Record<string, unknown>).invoice_snapshot === 'object'
            ? ((rec as Record<string, unknown>).invoice_snapshot as Record<
                string,
                unknown
              >)
            : null;
        inspectValue(snapRec?.debitNoteNumber);
      });
    }
  }

  return maxDnSeq;
}

/**
 * Fetches the authentic vendor record directly from `public.vendors` by vendor_id or vendor_code
 * so GSTIN / address are NEVER substituted with company GSTIN (09ACOPA6092Q1ZU).
 */
async function fetchLiveVendorForSubOrder(
  vendorId?: string | null,
  vendorCode?: string | null
): Promise<{ gstin: string; address: string; pickupPincode: string; phone: string } | null> {
  const cleanId = String(vendorId || '').trim();
  const cleanCode = String(vendorCode || '').trim().toUpperCase();
  if (!cleanId && !cleanCode) return null;

  try {
    if (cleanId) {
      const { data } = await supabase
        .from('vendors')
        .select('gstin, address, city, pickup_pincode, phone, whatsapp_number')
        .eq('id', cleanId)
        .maybeSingle();
      if (data) {
        const row = data as Record<string, unknown>;
        return {
          gstin: String(row.gstin || '').trim().toUpperCase(),
          address: String(row.address || row.city || '').trim(),
          pickupPincode: String(row.pickup_pincode || '').trim(),
          phone: String(row.whatsapp_number || row.phone || '').trim(),
        };
      }
    }
    if (cleanCode) {
      const { data } = await supabase
        .from('vendors')
        .select('gstin, address, city, pickup_pincode, phone, whatsapp_number')
        .ilike('vendor_code', cleanCode)
        .maybeSingle();
      if (data) {
        const row = data as Record<string, unknown>;
        return {
          gstin: String(row.gstin || '').trim().toUpperCase(),
          address: String(row.address || row.city || '').trim(),
          pickupPincode: String(row.pickup_pincode || '').trim(),
          phone: String(row.whatsapp_number || row.phone || '').trim(),
        };
      }
    }
  } catch {
    // Non-blocking fallback
  }
  return null;
}

function deriveMasterOrderStatusFromSubOrders(
  subOrders: VendorSubOrder[],
  fallback: OrderStatus
): OrderStatus {
  if (!subOrders || subOrders.length === 0) return fallback;
  if (subOrders.every((s) => isRtoDeliveredStatus(s.status)))
    return 'RTO Delivered';
  if (subOrders.some((s) => isRtoDeliveredStatus(s.status)))
    return 'RTO Delivered';
  if (subOrders.every((s) => s.status === 'RTO Received')) return 'RTO Received';
  if (subOrders.some((s) => s.status === 'RTO Received')) return 'RTO Received';
  if (subOrders.some((s) => s.status === 'RTO Initiated')) return 'RTO Initiated';
  if (subOrders.every((s) => s.status === 'Cancelled')) return 'Cancelled';
  if (subOrders.every((s) => s.status === 'Delivered')) return 'Delivered';
  if (
    subOrders.some(
      (s) => s.status === 'In Transit' || s.status === 'Delivered'
    )
  ) {
    return 'Shipped';
  }
  if (subOrders.some((s) => s.status === 'Packed')) {
    return 'Packed';
  }
  if (subOrders.some((s) => s.status === 'Ready for Dispatch')) {
    return 'Confirmed';
  }
  return fallback;
}

export const marketplaceService = {
  isLiveFirebase(): boolean {
    return true;
  },

  subscribe(callback: (snapshot: MarketplaceSnapshot) => void): () => void {
    let isMounted = true;

    const fetchAllLive = async () => {
      try {
        const [
          settingsRes,
          vendorsRes,
          productsRes,
          masterOrdersRes,
          subOrdersRes,
          payoutsRes,
          couriersRes,
        ] = await Promise.all([
          supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
          supabase
            .from('vendors')
            .select('*')
            .order('vendor_code', { ascending: true }),
          supabase
            .from('products')
            .select('*')
            .order('created_at', { ascending: false }),
          supabase
            .from('master_orders')
            .select('*')
            .order('created_at', { ascending: false }),
          supabase
            .from('sub_orders')
            .select('*')
            .order('created_at', { ascending: true }),
          supabase
            .from('vendor_payouts')
            .select('*')
            .order('payout_date', { ascending: false }),
          supabase
            .from('courier_partners')
            .select('*')
            .order('created_at', { ascending: true }),
        ]);

        if (!isMounted) return;

        const { settings, themeSettings } = mapAppSettingsRowToStoreSettings(
          (settingsRes.data as Record<string, unknown> | null) || null
        );

        const courierPartners: CourierPartner[] =
          !couriersRes.error && Array.isArray(couriersRes.data) && couriersRes.data.length > 0
            ? (couriersRes.data as Array<Record<string, unknown>>).map(
                mapCourierPartnerRow
              )
            : readLocalCourierPartners();

        if (!couriersRes.error && Array.isArray(couriersRes.data) && couriersRes.data.length > 0) {
          writeLocalCourierPartners(courierPartners);
        }

        const vendors: Vendor[] = Array.isArray(vendorsRes.data)
          ? vendorsRes.data.map((row, idx) =>
              normalizeVendor(
                row as Record<string, unknown>,
                `V${String(idx + 1).padStart(3, '0')}`
              )
            )
          : [];

        const vendorsMap = new Map<string, Vendor>();
        vendors.forEach((v) => {
          vendorsMap.set(v.id, v);
          vendorsMap.set(v.vendorId, v);
        });

        const products: Product[] = Array.isArray(productsRes.data)
          ? productsRes.data.map((row) =>
              normalizeProduct(row as Record<string, unknown>)
            )
          : [];

        const subOrderRows = Array.isArray(subOrdersRes.data)
          ? (subOrdersRes.data as Array<Record<string, unknown>>)
          : [];
        const subOrdersByMaster = new Map<
          string,
          Array<Record<string, unknown>>
        >();
        const pushSubForKey = (key: string, sr: Record<string, unknown>) => {
          const cleanKey = key.trim();
          if (!cleanKey) return;
          const list = subOrdersByMaster.get(cleanKey) || [];
          const srId = String(sr.id || sr.sub_order_id || '');
          if (
            srId &&
            list.some((existing) => String(existing.id || existing.sub_order_id || '') === srId)
          ) {
            return;
          }
          list.push(sr);
          subOrdersByMaster.set(cleanKey, list);
        };
        subOrderRows.forEach((sr) => {
          pushSubForKey(String(sr.master_order_ref || ''), sr);
          pushSubForKey(String(sr.master_order_id || ''), sr);
        });

        const masterRows = Array.isArray(masterOrdersRes.data)
          ? (masterOrdersRes.data as Array<Record<string, unknown>>)
          : [];

        const settingsWithCouriers: StoreSettings = {
          ...settings,
          themeSettings,
          courierPartners,
        };

        const orders: Order[] = masterRows.map((mr) => {
          const byUuid = subOrdersByMaster.get(String(mr.id || '')) || [];
          const byCode =
            byUuid.length > 0
              ? byUuid
              : subOrdersByMaster.get(
                  String(mr.master_order_number || mr.master_order_id || '')
                ) || [];
          return mapMasterAndSubOrdersToOrder(
            mr,
            byCode,
            vendorsMap,
            settingsWithCouriers
          );
        });

        const payouts: VendorPayout[] =
          !payoutsRes.error && Array.isArray(payoutsRes.data)
            ? (payoutsRes.data as Array<Record<string, unknown>>).map(
                mapVendorPayoutRow
              )
            : [];

        callback({
          vendors,
          products,
          orders,
          payouts,
          courierPartners,
          settings: settingsWithCouriers,
          themeSettings,
          isLiveFirebase: true,
          firebaseHasProducts: products.length > 0,
        });
      } catch {
        // Keep UI stable if offline
      }
    };

    fetchAllLive();
    refreshSubscribers.add(fetchAllLive);

    const channel = supabase
      .channel('hardware-house-live-db')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_settings' },
        () => fetchAllLive()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vendors' },
        () => fetchAllLive()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        () => fetchAllLive()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'master_orders' },
        () => fetchAllLive()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sub_orders' },
        () => fetchAllLive()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vendor_payouts' },
        () => fetchAllLive()
      )
      .subscribe();

    return () => {
      isMounted = false;
      refreshSubscribers.delete(fetchAllLive);
      supabase.removeChannel(channel);
    };
  },

  async refreshLiveData(): Promise<void> {
    await awaitLiveRefresh();
  },

  // --- VENDORS CRUD ---
  async assignNextVendorCode(): Promise<string> {
    try {
      const { data, error } = await supabase.rpc('assign_vendor_code');
      if (!error && typeof data === 'string' && /^V\d+$/i.test(data.trim())) {
        return data.trim().toUpperCase();
      }
    } catch {
      // Fallback below if RPC not yet installed
    }
    const { data: existingRows } = await supabase
      .from('vendors')
      .select('vendor_code');
    const existingList = Array.isArray(existingRows)
      ? existingRows.map((r) => ({
          vendorCode: String((r as { vendor_code?: string }).vendor_code || ''),
        }))
      : [];
    return getNextVendorCode(existingList);
  },

  async saveVendor(vendor: Vendor): Promise<Vendor> {
    const isEditingExisting = isUuid(vendor.id);
    const autoCode =
      isEditingExisting && vendor.vendorCode && /^V\d+$/i.test(vendor.vendorCode)
        ? vendor.vendorCode.toUpperCase()
        : await this.assignNextVendorCode();

    const status: VendorStatus =
      vendor.status || (vendor.isActive === false ? 'blocked' : 'approved');

    const commValue =
      vendor.customCommissionPercent !== undefined
        ? vendor.customCommissionPercent
        : typeof vendor.commissionPercent === 'number' &&
          !Number.isNaN(vendor.commissionPercent)
        ? Math.max(0, Math.min(80, vendor.commissionPercent))
        : null;

    const payload: Record<string, unknown> = {
      vendor_code: autoCode,
      shop_name: vendor.shopName.trim(),
      owner_name: (vendor.ownerName || 'Vendor Owner').trim(),
      phone: vendor.phone.trim(),
      whatsapp_number: (vendor.whatsappNumber || vendor.phone).trim(),
      password: vendor.password || 'Vendor@2026',
      address: vendor.address || vendor.city || 'Dadri, Greater Noida',
      pickup_pincode: vendor.pickupPincode || '203207',
      gstin: vendor.gstin || '',
      bank_account_holder: (vendor.bankAccountHolder || '').trim(),
      bank_name: (vendor.bankName || '').trim(),
      bank_account_number: (vendor.bankAccountNumber || '').trim(),
      bank_ifsc: (vendor.bankIfsc || '').trim().toUpperCase(),
      bank_branch: (vendor.bankBranch || '').trim(),
      bank_upi_id: (vendor.bankUpiId || '').trim(),
      commission_percent: commValue,
      dispatch_mode: normalizeDispatchMode(vendor.dispatchMode),
      status,
    };

    if (isEditingExisting) {
      payload.id = vendor.id;
    }

    let usedBankFallback = false;
    let { data, error } = await supabase
      .from('vendors')
      .upsert(payload)
      .select('*')
      .single();

    if (error && isMissingColumnOrSchemaError(error)) {
      usedBankFallback = true;
      const {
        commission_percent: _ignored,
        dispatch_mode: _dm,
        bank_account_holder: _bh,
        bank_name: _bn,
        bank_account_number: _ba,
        bank_ifsc: _bi,
        bank_branch: _bb,
        bank_upi_id: _bu,
        ...fallbackPayload
      } = payload;
      const retry = await supabase
        .from('vendors')
        .upsert(fallbackPayload)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error('Could not save vendor profile. Please check all fields.');
    }

    const savedId = String((data as { id?: string } | null)?.id || vendor.id || '');
    if (savedId) {
      if (usedBankFallback) {
        writeLocalVendorBankEntry(savedId, {
          bankAccountHolder: (vendor.bankAccountHolder || '').trim(),
          bankName: (vendor.bankName || '').trim(),
          bankAccountNumber: (vendor.bankAccountNumber || '').trim(),
          bankIfsc: (vendor.bankIfsc || '').trim().toUpperCase(),
          bankBranch: (vendor.bankBranch || '').trim(),
          bankUpiId: (vendor.bankUpiId || '').trim(),
        });
      } else {
        clearLocalVendorBankEntry(savedId);
      }
    }

    triggerLiveRefresh();
    return normalizeVendor(data as Record<string, unknown>, autoCode);
  },

  async updateVendor(vendorId: string, patch: Partial<Vendor>): Promise<void> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.shopName !== undefined) dbPatch.shop_name = patch.shopName;
    if (patch.ownerName !== undefined) dbPatch.owner_name = patch.ownerName;
    if (patch.phone !== undefined) dbPatch.phone = patch.phone;
    if (patch.whatsappNumber !== undefined)
      dbPatch.whatsapp_number = patch.whatsappNumber;
    if (patch.password !== undefined) dbPatch.password = patch.password;
    if (patch.address !== undefined) dbPatch.address = patch.address;
    if (patch.pickupPincode !== undefined)
      dbPatch.pickup_pincode = patch.pickupPincode;
    if (patch.gstin !== undefined) dbPatch.gstin = patch.gstin;
    if (patch.bankAccountHolder !== undefined)
      dbPatch.bank_account_holder = patch.bankAccountHolder.trim();
    if (patch.bankName !== undefined) dbPatch.bank_name = patch.bankName.trim();
    if (patch.bankAccountNumber !== undefined)
      dbPatch.bank_account_number = patch.bankAccountNumber.trim();
    if (patch.bankIfsc !== undefined)
      dbPatch.bank_ifsc = patch.bankIfsc.trim().toUpperCase();
    if (patch.bankBranch !== undefined)
      dbPatch.bank_branch = patch.bankBranch.trim();
    if (patch.bankUpiId !== undefined)
      dbPatch.bank_upi_id = patch.bankUpiId.trim();
    if (patch.customCommissionPercent !== undefined) {
      dbPatch.commission_percent = patch.customCommissionPercent;
    } else if (patch.commissionPercent !== undefined) {
      dbPatch.commission_percent = Math.max(
        0,
        Math.min(80, Number(patch.commissionPercent))
      );
    }
    if (patch.dispatchMode !== undefined) {
      dbPatch.dispatch_mode = normalizeDispatchMode(patch.dispatchMode);
    }
    if (patch.status !== undefined) {
      dbPatch.status = patch.status;
    } else if (patch.isActive !== undefined) {
      dbPatch.status = patch.isActive ? 'approved' : 'blocked';
    }

    const hasBankPatch =
      'bank_account_holder' in dbPatch ||
      'bank_name' in dbPatch ||
      'bank_account_number' in dbPatch ||
      'bank_ifsc' in dbPatch ||
      'bank_branch' in dbPatch ||
      'bank_upi_id' in dbPatch;

    let usedBankFallback = false;
    let { error } = await supabase
      .from('vendors')
      .update(dbPatch)
      .eq('id', vendorId);

    if (
      error &&
      isMissingColumnOrSchemaError(error) &&
      ('commission_percent' in dbPatch ||
        'dispatch_mode' in dbPatch ||
        hasBankPatch)
    ) {
      usedBankFallback = hasBankPatch;
      const {
        commission_percent: _ignored,
        dispatch_mode: _dm,
        bank_account_holder: _bh,
        bank_name: _bn,
        bank_account_number: _ba,
        bank_ifsc: _bi,
        bank_branch: _bb,
        bank_upi_id: _bu,
        ...fallbackPatch
      } = dbPatch;
      if (Object.keys(fallbackPatch).length > 0) {
        const retry = await supabase
          .from('vendors')
          .update(fallbackPatch)
          .eq('id', vendorId);
        error = retry.error;
      } else {
        error = null;
      }
    }

    if (error) {
      throw new Error('Could not update vendor status.');
    }

    if (hasBankPatch) {
      if (usedBankFallback) {
        writeLocalVendorBankEntry(vendorId, {
          ...(patch.bankAccountHolder !== undefined
            ? { bankAccountHolder: patch.bankAccountHolder.trim() }
            : {}),
          ...(patch.bankName !== undefined
            ? { bankName: patch.bankName.trim() }
            : {}),
          ...(patch.bankAccountNumber !== undefined
            ? { bankAccountNumber: patch.bankAccountNumber.trim() }
            : {}),
          ...(patch.bankIfsc !== undefined
            ? { bankIfsc: patch.bankIfsc.trim().toUpperCase() }
            : {}),
          ...(patch.bankBranch !== undefined
            ? { bankBranch: patch.bankBranch.trim() }
            : {}),
          ...(patch.bankUpiId !== undefined
            ? { bankUpiId: patch.bankUpiId.trim() }
            : {}),
        });
      } else {
        clearLocalVendorBankEntry(vendorId);
      }
    }

    triggerLiveRefresh();
  },

  async deleteVendor(vendorId: string): Promise<void> {
    const { error } = await supabase
      .from('vendors')
      .delete()
      .eq('id', vendorId);
    if (error) {
      throw new Error('Could not remove vendor.');
    }
    triggerLiveRefresh();
  },

  // --- PRODUCTS CRUD ---
  async generateNextSku(params: {
    brandOrName?: string;
    category?: string;
    hsnCode?: string;
    fallbackOffset?: number;
  }): Promise<string> {
    const prefix = buildSkuPrefix(params.brandOrName, params.category);
    const hsnPart =
      (params.hsnCode || '').replace(/[^0-9A-Za-z]/g, '').slice(0, 8) || '0000';

    try {
      const { data, error } = await supabase.rpc('generate_next_sku', {
        p_prefix: prefix,
        p_hsn: hsnPart,
      });
      if (!error && typeof data === 'string' && data.trim().length > 0) {
        return data.trim().toUpperCase();
      }
    } catch {
      // Fallback below if RPC not yet installed
    }

    const { data: prodRows } = await supabase
      .from('products')
      .select('sku, variants');
    let maxSeq = 0;
    const inspectSku = (raw?: string) => {
      if (!raw) return;
      const m = String(raw).match(/-0*(\d{4,6})$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxSeq) maxSeq = n;
      }
    };
    if (Array.isArray(prodRows)) {
      prodRows.forEach((row) => {
        const rec = row as { sku?: string; variants?: Array<{ sku?: string }> };
        inspectSku(rec.sku);
        if (Array.isArray(rec.variants)) {
          rec.variants.forEach((v) => inspectSku(v.sku));
        }
      });
    }
    const nextSeq = maxSeq + 1 + Math.max(0, params.fallbackOffset || 0);
    return `${prefix}-${hsnPart}-${String(nextSeq).padStart(5, '0')}`;
  },

  async saveProduct(product: Product): Promise<void> {
    const norm = normalizeProduct(product);
    if (!isUuid(norm.vendorId)) {
      throw new Error('Please select a valid registered vendor for this product.');
    }

    const gallery = Array.isArray(norm.images) ? norm.images.slice(0, 6) : [];
    const primaryImg = gallery[0] || norm.imageUrl || '';

    const resolvedVariants: ProductVariant[] = [];
    let autoGenCount = 0;
    for (let idx = 0; idx < norm.variants.length; idx++) {
      const v = norm.variants[idx];
      let finalSku = (v.sku || '').trim();
      if (isAutoOrBlankSku(finalSku)) {
        finalSku = await this.generateNextSku({
          brandOrName: v.brand || norm.name,
          category: norm.category || norm.categoryId,
          hsnCode: norm.hsnCode,
          fallbackOffset: autoGenCount,
        });
        autoGenCount += 1;
      }
      resolvedVariants.push({
        ...v,
        sku: finalSku,
      });
    }

    const primarySku =
      !isAutoOrBlankSku(norm.sku) && (norm.sku || '').trim()
        ? (norm.sku || '').trim()
        : resolvedVariants[0]?.sku ||
          (await this.generateNextSku({
            brandOrName: norm.name,
            category: norm.category || norm.categoryId,
            hsnCode: norm.hsnCode,
            fallbackOffset: autoGenCount,
          }));

    const enrichedVariants: StoredVariantRecord[] = resolvedVariants.map(
      (v, idx) => ({
        ...v,
        price: v.sellingPrice ?? v.price ?? norm.sellingPrice,
        vendorPrice: v.vendorPrice ?? norm.vendorPrice,
        sellingPrice: v.sellingPrice ?? v.price ?? norm.sellingPrice,
        moq: norm.moq,
        subCategory: norm.subCategory,
        artworkKey: norm.artworkKey,
        specifications: idx === 0 ? norm.specifications : undefined,
        galleryImages: idx === 0 ? gallery : undefined,
        hsnCode: idx === 0 ? norm.hsnCode || '' : undefined,
        gstPercent: idx === 0 ? norm.gstPercent ?? 18 : undefined,
        approvalStatus: idx === 0 ? norm.approvalStatus : undefined,
        rejectionReason: idx === 0 ? norm.rejectionReason || '' : undefined,
        productViews: idx === 0 ? norm.productViews ?? 0 : undefined,
        addToCartCount: idx === 0 ? norm.addToCartCount ?? 0 : undefined,
        unitsSold: idx === 0 ? norm.unitsSold ?? 0 : undefined,
      })
    );

    const dbPayload: Record<string, unknown> = {
      vendor_id: norm.vendorId,
      vendor_code: norm.vendorCode || 'V001',
      vendor_name: norm.vendorName,
      name: norm.name,
      category: norm.categoryId || norm.category,
      description: norm.description || '',
      vendor_price: norm.vendorPrice,
      selling_price: norm.sellingPrice,
      sku: primarySku,
      stock: norm.stock,
      hsn_code: norm.hsnCode || '',
      gst_percent: norm.gstPercent ?? 18,
      approval_status: norm.approvalStatus || 'approved',
      rejection_reason: norm.rejectionReason || '',
      image_url: primaryImg,
      images: gallery,
      variants: enrichedVariants,
      is_active: Boolean(norm.isActive),
    };

    if (isUuid(norm.id)) {
      dbPayload.id = norm.id;
    }

    let { error } = await supabase.from('products').upsert(dbPayload);
    if (error && isMissingColumnOrSchemaError(error)) {
      const {
        approval_status: _as,
        rejection_reason: _rr,
        gst_percent: _gp,
        ...step1Payload
      } = dbPayload;
      const retry1 = await supabase.from('products').upsert(step1Payload);
      error = retry1.error;

      if (error && isMissingColumnOrSchemaError(error)) {
        const {
          images: _ignored,
          hsn_code: _hsn,
          vendor_price: _vp,
          selling_price: _sp,
          sku: _sku,
          stock: _st,
          ...fallbackPayload
        } = step1Payload;
        const retry2 = await supabase.from('products').upsert(fallbackPayload);
        error = retry2.error;
      }
    }
    if (error) {
      throw new Error('Could not save product listing.');
    }
    triggerLiveRefresh();
  },

  async updateProduct(
    productId: string,
    patch: Partial<Product>
  ): Promise<void> {
    const { data: existingRow } = await supabase
      .from('products')
      .select('*')
      .eq('id', productId)
      .maybeSingle();

    if (!existingRow) return;

    const current = normalizeProduct(existingRow as Record<string, unknown>);
    const merged = normalizeProduct({ ...current, ...patch, id: productId });
    const gallery = Array.isArray(merged.images) ? merged.images.slice(0, 6) : [];
    const primaryImg = gallery[0] || merged.imageUrl || '';

    const enrichedVariants: StoredVariantRecord[] = merged.variants.map(
      (v, idx) => ({
        ...v,
        price: v.sellingPrice ?? v.price ?? merged.sellingPrice,
        vendorPrice: v.vendorPrice ?? merged.vendorPrice,
        sellingPrice: v.sellingPrice ?? v.price ?? merged.sellingPrice,
        moq: merged.moq,
        subCategory: merged.subCategory,
        artworkKey: merged.artworkKey,
        specifications: idx === 0 ? merged.specifications : undefined,
        galleryImages: idx === 0 ? gallery : undefined,
        hsnCode: idx === 0 ? merged.hsnCode || '' : undefined,
        gstPercent: idx === 0 ? merged.gstPercent ?? 18 : undefined,
        approvalStatus: idx === 0 ? merged.approvalStatus : undefined,
        rejectionReason: idx === 0 ? merged.rejectionReason || '' : undefined,
        productViews: idx === 0 ? merged.productViews ?? 0 : undefined,
        addToCartCount: idx === 0 ? merged.addToCartCount ?? 0 : undefined,
        unitsSold: idx === 0 ? merged.unitsSold ?? 0 : undefined,
      })
    );

    const dbPatch: Record<string, unknown> = {
      name: merged.name,
      category: merged.categoryId || merged.category,
      description: merged.description || '',
      vendor_price: merged.vendorPrice,
      selling_price: merged.sellingPrice,
      sku: merged.sku || merged.variants[0]?.sku || '',
      stock: merged.stock,
      hsn_code: merged.hsnCode || '',
      gst_percent: merged.gstPercent ?? 18,
      approval_status: merged.approvalStatus || 'approved',
      rejection_reason: merged.rejectionReason || '',
      image_url: primaryImg,
      images: gallery,
      variants: enrichedVariants,
      is_active: Boolean(merged.isActive),
    };

    let { error } = await supabase
      .from('products')
      .update(dbPatch)
      .eq('id', productId);

    if (error && isMissingColumnOrSchemaError(error)) {
      const {
        approval_status: _as,
        rejection_reason: _rr,
        gst_percent: _gp,
        ...step1Patch
      } = dbPatch;
      const retry1 = await supabase
        .from('products')
        .update(step1Patch)
        .eq('id', productId);
      error = retry1.error;

      if (error && isMissingColumnOrSchemaError(error)) {
        const {
          images: _ignored,
          hsn_code: _hsn,
          vendor_price: _vp,
          selling_price: _sp,
          sku: _sku,
          stock: _st,
          ...fallbackPatch
        } = step1Patch;
        const retry2 = await supabase
          .from('products')
          .update(fallbackPatch)
          .eq('id', productId);
        error = retry2.error;
      }
    }

    if (error) {
      throw new Error('Could not update product details.');
    }
    triggerLiveRefresh();
  },

  async updateProductStockInline(params: {
    productId: string;
    newStock: number;
    variantId?: string;
    sku?: string;
  }): Promise<void> {
    const safeStock = Math.max(0, Math.round(Number(params.newStock) || 0));
    const { data: existingRow } = await supabase
      .from('products')
      .select('*')
      .eq('id', params.productId)
      .maybeSingle();

    if (!existingRow) {
      throw new Error('Product not found.');
    }

    const current = normalizeProduct(existingRow as Record<string, unknown>);
    const rawVariants: StoredVariantRecord[] = Array.isArray(
      (existingRow as { variants?: unknown }).variants
    )
      ? ((existingRow as { variants: StoredVariantRecord[] }).variants)
      : current.variants.map((v) => ({ ...v }));

    const nextVariants = rawVariants.map((v, idx) => {
      if (params.variantId && v.id === params.variantId) {
        return {
          ...v,
          stock: safeStock,
          ...(params.sku !== undefined ? { sku: params.sku.trim() || v.sku } : {}),
        };
      }
      if (!params.variantId && idx === 0) {
        return {
          ...v,
          stock: safeStock,
          ...(params.sku !== undefined ? { sku: params.sku.trim() || v.sku } : {}),
        };
      }
      return v;
    });

    const totalStock = params.variantId
      ? nextVariants.reduce(
          (sum, v) => sum + Math.max(0, Number(v.stock || 0)),
          0
        )
      : safeStock;

    const dbPatch: Record<string, unknown> = {
      stock: totalStock,
      variants: nextVariants,
      ...(params.sku !== undefined ? { sku: params.sku.trim() } : {}),
    };

    let { error } = await supabase
      .from('products')
      .update(dbPatch)
      .eq('id', params.productId);

    if (error && isMissingColumnOrSchemaError(error)) {
      const retry = await supabase
        .from('products')
        .update({ variants: nextVariants })
        .eq('id', params.productId);
      error = retry.error;
    }

    if (error) {
      throw new Error('Could not update stock.');
    }
    triggerLiveRefresh();
  },

  async incrementProductView(productId: string): Promise<void> {
    if (!isUuid(productId)) return;
    try {
      const { error } = await supabase.rpc('increment_product_view', {
        p_product_id: productId,
      });
      if (error) {
        // Fallback if RPC not yet created in Supabase
        const { data: row } = await supabase
          .from('products')
          .select('product_views, variants')
          .eq('id', productId)
          .maybeSingle();
        if (!row) return;
        const rObj = row as Record<string, unknown>;
        const rawVars = Array.isArray(rObj.variants)
          ? (rObj.variants as StoredVariantRecord[])
          : [];
        const currentViews =
          Number(rObj.product_views ?? rawVars[0]?.productViews ?? 0) || 0;
        const nextViews = currentViews + 1;
        const nextVars = rawVars.map((v, i) =>
          i === 0 ? { ...v, productViews: nextViews } : v
        );
        const { error: uErr } = await supabase
          .from('products')
          .update({ product_views: nextViews, variants: nextVars })
          .eq('id', productId);
        if (uErr && isMissingColumnOrSchemaError(uErr)) {
          await supabase
            .from('products')
            .update({ variants: nextVars })
            .eq('id', productId);
        }
      }
      triggerLiveRefresh();
    } catch {
      // Non-blocking analytics increment
    }
  },

  async incrementAddToCartCount(productId: string): Promise<void> {
    if (!isUuid(productId)) return;
    try {
      const { error } = await supabase.rpc('increment_add_to_cart', {
        p_product_id: productId,
      });
      if (error) {
        // Fallback if RPC not yet created in Supabase
        const { data: row } = await supabase
          .from('products')
          .select('add_to_cart_count, variants')
          .eq('id', productId)
          .maybeSingle();
        if (!row) return;
        const rObj = row as Record<string, unknown>;
        const rawVars = Array.isArray(rObj.variants)
          ? (rObj.variants as StoredVariantRecord[])
          : [];
        const currentCount =
          Number(
            rObj.add_to_cart_count ?? rawVars[0]?.addToCartCount ?? 0
          ) || 0;
        const nextCount = currentCount + 1;
        const nextVars = rawVars.map((v, i) =>
          i === 0 ? { ...v, addToCartCount: nextCount } : v
        );
        const { error: uErr } = await supabase
          .from('products')
          .update({ add_to_cart_count: nextCount, variants: nextVars })
          .eq('id', productId);
        if (uErr && isMissingColumnOrSchemaError(uErr)) {
          await supabase
            .from('products')
            .update({ variants: nextVars })
            .eq('id', productId);
        }
      }
      triggerLiveRefresh();
    } catch {
      // Non-blocking analytics increment
    }
  },

  async deleteProduct(productId: string): Promise<void> {
    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', productId);
    if (error) {
      throw new Error('Could not delete product.');
    }
    triggerLiveRefresh();
  },

  // --- CUSTOMERS & LIVE B2B MULTI-VENDOR ORDER PLACEMENT ---
  async upsertCustomerProfile(profile: {
    name: string;
    email?: string;
    shopName?: string;
    gstin?: string;
    phone: string;
    address?: string;
    pincode?: string;
    city?: string;
  }): Promise<string | undefined> {
    const rawDigits = profile.phone.replace(/\D/g, '');
    const cleanPhone =
      rawDigits.length >= 10 ? rawDigits.slice(-10) : profile.phone.trim();
    if (!cleanPhone) return undefined;

    const { data: existing } = await supabase
      .from('customers')
      .select('id')
      .in('phone', [cleanPhone, `+91${cleanPhone}`, `91${cleanPhone}`])
      .limit(1)
      .maybeSingle();

    const basePayload: Record<string, unknown> = {
      name: profile.name.trim(),
    };
    if (profile.email !== undefined && profile.email.trim()) {
      basePayload.email = profile.email.trim().toLowerCase();
    }
    if (profile.shopName !== undefined && profile.shopName.trim()) {
      basePayload.shop_name = profile.shopName.trim();
    }
    if (profile.gstin !== undefined) {
      basePayload.buyer_gstin = profile.gstin.trim().toUpperCase();
    }
    if (profile.address !== undefined && profile.address.trim()) {
      basePayload.address = profile.address.trim();
    }
    if (profile.pincode !== undefined && profile.pincode.trim()) {
      basePayload.pincode = profile.pincode.trim();
    }
    if (profile.city !== undefined && profile.city.trim()) {
      basePayload.city = profile.city.trim();
    }

    if (existing && (existing as { id?: string }).id) {
      const custId = (existing as { id: string }).id;
      const { error: updateErr } = await supabase
        .from('customers')
        .update(basePayload)
        .eq('id', custId);

      // Safe fallback if buyer_gstin or email column is not yet added in remote table
      if (updateErr && ('buyer_gstin' in basePayload || 'email' in basePayload)) {
        const {
          buyer_gstin: _ignoredGstin,
          email: _ignoredEmail,
          ...minimalUpdate
        } = basePayload;
        await supabase.from('customers').update(minimalUpdate).eq('id', custId);
      }
      return custId;
    }

    const insertPayload: Record<string, unknown> = {
      phone: cleanPhone,
      name: profile.name.trim(),
      shop_name: (profile.shopName || profile.name).trim(),
      address: (profile.address || '').trim(),
      pincode: (profile.pincode || '').trim(),
      city: (profile.city || '').trim(),
      ...(profile.email?.trim()
        ? { email: profile.email.trim().toLowerCase() }
        : {}),
      ...(profile.gstin?.trim()
        ? { buyer_gstin: profile.gstin.trim().toUpperCase() }
        : {}),
    };

    const { data: inserted, error: insertErr } = await supabase
      .from('customers')
      .insert(insertPayload)
      .select('id')
      .maybeSingle();

    if (insertErr && ('buyer_gstin' in insertPayload || 'email' in insertPayload)) {
      const {
        buyer_gstin: _ignoredGstin,
        email: _ignoredEmail,
        ...minimalInsert
      } = insertPayload;
      const { data: retryInserted } = await supabase
        .from('customers')
        .insert(minimalInsert)
        .select('id')
        .maybeSingle();
      return (retryInserted as { id?: string } | null)?.id;
    }

    return (inserted as { id?: string } | null)?.id;
  },

  /**
   * Live B2B Order Placement directly into `customers`, `master_orders`, and `sub_orders`
   * with sequential `OD0001`, split `OD0001-HH0001-V001`, and immutable `INV-HH-2026-0001` snapshots.
   */
  async placeLiveOrderInSupabase(params: {
    profile: UserProfile;
    items: OrderItem[];
    vendors: Vendor[];
    settings: StoreSettings;
    paymentMethodLabel: string;
    paymentMethodChoice?: PaymentMethodChoice;
    advanceUpiRef?: string;
  }): Promise<Order> {
    const {
      profile,
      items,
      vendors,
      settings,
      paymentMethodLabel,
      paymentMethodChoice,
      advanceUpiRef,
    } = params;

    // 1. Determine ordered unique vendor codes in this cart BEFORE atomic ID allocation
    const orderedVendorCodes: string[] = [];
    const seenVendorIds = new Set<string>();
    let fallbackIdx = 1;
    items.forEach((it) => {
      const vId = it.vendorId || IN_HOUSE_VENDOR_ID;
      if (seenVendorIds.has(vId)) return;
      seenVendorIds.add(vId);
      const vendorObj = vendors.find((v) => v.vendorId === vId || v.id === vId);
      const vCode = (
        it.vendorCode ||
        vendorObj?.vendorCode ||
        resolveVendorCode(vId, vendors, fallbackIdx)
      ).toUpperCase();
      orderedVendorCodes.push(vCode);
      fallbackIdx += 1;
    });

    const createdAtIso = new Date().toISOString();

    // 2. Strictly sequential live ID allocation directly from Supabase `master_orders` & `sub_orders`
    //    (Always MAX(existing numeric suffix) + 1; starts cleanly at OD0001, HH0001, HH/<FY>/00001 when empty;
    //    ignores stale RPC/localStorage counters so cleared test orders never cause skipped numbers.)
    const { compact: fyCompact, hyphen: fyHyphen } =
      getIndianFinancialYear(createdAtIso);

    let masterRows: Array<{
      master_order_id?: string;
      master_order_number?: string;
    }> = [];
    {
      const primary = await supabase
        .from('master_orders')
        .select('master_order_id, master_order_number')
        .order('created_at', { ascending: false })
        .limit(1000);
      if (primary.error) {
        const fallback = await supabase
          .from('master_orders')
          .select('master_order_id')
          .limit(1000);
        masterRows = Array.isArray(fallback.data)
          ? (fallback.data as Array<{ master_order_id?: string }>)
          : [];
      } else if (Array.isArray(primary.data)) {
        masterRows = primary.data as Array<{
          master_order_id?: string;
          master_order_number?: string;
        }>;
      }
    }

    let subRows: Array<{
      sub_order_id?: string;
      sub_order_number?: string;
      hh_seq?: number | string | null;
      vendor_code?: string;
      invoice_number?: string;
      buyer_invoice_no?: string;
      vendor_invoice_no?: string;
      po_ref_no?: string;
    }> = [];
    {
      const primary = await supabase
        .from('sub_orders')
        .select(
          'sub_order_id, sub_order_number, hh_seq, vendor_code, invoice_number, buyer_invoice_no, vendor_invoice_no, po_ref_no'
        )
        .order('created_at', { ascending: false })
        .limit(1000);
      if (primary.error) {
        const fallback = await supabase
          .from('sub_orders')
          .select('sub_order_id, vendor_code, invoice_number')
          .limit(1000);
        if (fallback.error) {
          const minimalFallback = await supabase
            .from('sub_orders')
            .select('sub_order_id')
            .limit(1000);
          subRows = Array.isArray(minimalFallback.data)
            ? (minimalFallback.data as Array<{ sub_order_id?: string }>)
            : [];
        } else {
          subRows = Array.isArray(fallback.data)
            ? (fallback.data as Array<{
                sub_order_id?: string;
                vendor_code?: string;
                invoice_number?: string;
              }>)
            : [];
        }
      } else if (Array.isArray(primary.data)) {
        subRows = primary.data as Array<{
          sub_order_id?: string;
          sub_order_number?: string;
          hh_seq?: number | string | null;
          vendor_code?: string;
          invoice_number?: string;
          buyer_invoice_no?: string;
          vendor_invoice_no?: string;
          po_ref_no?: string;
        }>;
      }
    }

    const nextMasterOrderId = getNextMasterOrderId(masterRows);

    let maxHhSeq = 0;
    const maxVendorPoByCode = new Map<string, number>();

    const vendorPoFyRegex = new RegExp(
      `^PO/HH/([A-Z0-9]+)/${fyHyphen}/0*(\\d+)$`,
      'i'
    );

    subRows.forEach((rec) => {
      // 1) Live MAX HH split sequence
      [rec.sub_order_number, rec.sub_order_id].forEach((rawSub) => {
        const subStr = String(rawSub || '').trim();
        const hhMatch = subStr.match(/-HH0*(\d+)(?:-|$)/i);
        if (hhMatch) {
          const n = parseInt(hhMatch[1], 10);
          if (Number.isFinite(n) && n > maxHhSeq) maxHhSeq = n;
        }
      });
      const parsedHhCol = Number(rec.hh_seq ?? 0);
      if (Number.isFinite(parsedHhCol) && parsedHhCol > maxHhSeq) {
        maxHhSeq = Math.trunc(parsedHhCol);
      }

      // 2) Live MAX Vendor PO Ref sequence for current FY (PO/HH/V001/26-27/00001...)
      const poStr = String(rec.po_ref_no || '').trim();
      const poMatch = poStr.match(vendorPoFyRegex);
      if (poMatch) {
        const vc = poMatch[1].toUpperCase();
        const seqNum = parseInt(poMatch[2], 10);
        if (Number.isFinite(seqNum) && seqNum > (maxVendorPoByCode.get(vc) || 0)) {
          maxVendorPoByCode.set(vc, seqNum);
        }
      }
    });

    const nextGlobalHhStart = maxHhSeq + 1;
    const nextInvoiceSequenceStart = 1;
    const allocatedByVendorCode = new Map<string, AllocatedSubOrderIds>();

    orderedVendorCodes.forEach((vCode, idx) => {
      const hhSeq = nextGlobalHhStart + idx;
      const vendorPoSeq = (maxVendorPoByCode.get(vCode) || 0) + 1;
      maxVendorPoByCode.set(vCode, vendorPoSeq);

      const subOrderNumber = `${nextMasterOrderId}-HH${String(hhSeq).padStart(4, '0')}-${vCode}`;
      // GST Buyer Invoice (HH/2627/xxxxx) and Vendor Invoice are intentionally NOT assigned here;
      // they are assigned sequentially via live MAX+1 ONLY when vendor confirms stock & generates AWB.
      allocatedByVendorCode.set(vCode, {
        vendorCode: vCode,
        hhSeq,
        subOrderNumber,
        buyerInvoiceNo: '',
        vendorInvoiceNo: '',
        poRefNo: formatPoRefNumber(vCode, vendorPoSeq, createdAtIso),
      });
    });

    // 3. Save / update customer in `customers` table
    const pinMatch = profile.address.match(/\b(\d{6})\b/);
    const customerPincode = profile.pincode || (pinMatch ? pinMatch[1] : '203207');
    const customerId = await this.upsertCustomerProfile({
      name: profile.name,
      email: profile.email,
      shopName: profile.shopName || profile.name,
      gstin: profile.gstin?.trim().toUpperCase() || undefined,
      phone: profile.phone,
      address: profile.address,
      pincode: customerPincode,
      city: profile.city || 'Dadri, Greater Noida',
    });

    const gstEnabled = Boolean(
      settings.gstSettings?.enableGst ?? settings.enableGST
    );
    const gstPercent = Number(
      settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18
    );
    const baseDeliveryPerVendor = Number(
      settings.logisticsSettings?.baseDeliveryChargePerVendor || 150
    );
    const courierPartner =
      settings.logisticsSettings?.partnerName || 'Delhivery B2B Surface';
    const fullPrepaid = isFullPrepaidPaymentMode(paymentMethodLabel);
    const cleanPaymentMode: PaymentMode = fullPrepaid ? 'Prepaid' : 'Partial COD';
    const combinedPaymentRef = paymentMethodChoice
      ? `${paymentMethodChoice}${advanceUpiRef ? ` · ${advanceUpiRef}` : ''}`
      : advanceUpiRef || '';

    // Fetch products catalog for category-wise commission, HSN, and dual-pricing snapshot lookup
    const { data: productRows } = await supabase.from('products').select('*');
    const catalogLite: Product[] = Array.isArray(productRows)
      ? productRows.map((pr) =>
          normalizeProduct(pr as Record<string, unknown>)
        )
      : [];
    const productById = new Map<string, Product>();
    catalogLite.forEach((p) => {
      productById.set(p.id, p);
    });

    const enrichedItems: OrderItem[] = items.map((it) => {
      const prod = productById.get(it.productId);
      const matchedVariant =
        prod?.variants?.find((v) => v.id === it.variantId) ||
        prod?.variants?.[0];
      const resolvedHsn = (
        it.hsnCode ||
        it.hsn_code ||
        prod?.hsnCode ||
        ''
      ).trim();
      const qty = Math.max(1, Number(it.qty ?? it.quantity ?? 1));
      const sellingPrice = Number(
        it.sellingPrice ??
          it.selling_price ??
          it.unitPrice ??
          it.price ??
          matchedVariant?.sellingPrice ??
          matchedVariant?.price ??
          prod?.sellingPrice ??
          prod?.price ??
          0
      );
      const vendorPrice = Number(
        it.vendorPrice ??
          it.vendor_price ??
          matchedVariant?.vendorPrice ??
          prod?.vendorPrice ??
          sellingPrice
      );
      const lineTotal = roundCurrency(sellingPrice * qty);
      const vendorLineTotal = roundCurrency(vendorPrice * qty);
      const itemGstPercent =
        typeof it.gstPercent === 'number' && !Number.isNaN(it.gstPercent)
          ? it.gstPercent
          : typeof it.gst_percent === 'number' && !Number.isNaN(it.gst_percent)
          ? it.gst_percent
          : typeof prod?.gstPercent === 'number' && !Number.isNaN(prod.gstPercent)
          ? prod.gstPercent
          : gstPercent;

      return {
        ...it,
        qty,
        quantity: qty,
        unitPrice: sellingPrice,
        price: sellingPrice,
        vendorPrice,
        vendor_price: vendorPrice,
        sellingPrice,
        selling_price: sellingPrice,
        vendorTotal: vendorLineTotal,
        vendor_total: vendorLineTotal,
        total: lineTotal,
        subtotal: lineTotal,
        hsnCode: resolvedHsn,
        hsn_code: resolvedHsn,
        gstPercent: itemGstPercent,
        gst_percent: itemGstPercent,
      };
    });

    // 4. Build split vendor sub-orders with atomic global HH IDs + FY invoices + PO refs
    const subOrders = buildSubOrdersForMasterOrder(
      nextMasterOrderId,
      enrichedItems,
      vendors,
      baseDeliveryPerVendor,
      gstEnabled,
      gstPercent,
      courierPartner,
      createdAtIso,
      nextInvoiceSequenceStart,
      {
        name: profile.name,
        shopName: profile.shopName || profile.name,
        phone: profile.phone,
        address: profile.address,
        gstin: profile.gstin?.trim().toUpperCase() || undefined,
      },
      settings,
      combinedPaymentRef || advanceUpiRef,
      cleanPaymentMode,
      paymentMethodChoice,
      catalogLite,
      nextGlobalHhStart,
      allocatedByVendorCode
    );

    const subtotal = round2(subOrders.reduce((s, sub) => s + sub.subtotal, 0));
    const totalDeliveryCharge = round2(
      subOrders.reduce((s, sub) => s + sub.deliveryCharge, 0)
    );
    const taxAmount = round2(
      subOrders.reduce((s, sub) => s + sub.taxAmount, 0)
    );
    // Selling prices & delivery charges are GST-inclusive; grandTotal equals sum of sub-order grandTotals
    const grandTotal = round2(
      subOrders.reduce((s, sub) => s + sub.grandTotal, 0)
    );
    const multiplier = Math.max(1, settings.advanceDeliveryMultiplier || 2);
    const advancePaidOnline = fullPrepaid
      ? grandTotal
      : Math.min(grandTotal, multiplier * totalDeliveryCharge);
    const codBalancePayable = fullPrepaid
      ? 0
      : round2(Math.max(0, grandTotal - advancePaidOnline));

    const masterAdminCommission = roundCurrency(
      subOrders.reduce((s, sub) => s + Number(sub.adminCommissionAmount || 0), 0)
    );
    const masterVendorNetPayout = roundCurrency(
      subOrders.reduce((s, sub) => s + Number(sub.vendorNetPayout || 0), 0)
    );
    const masterAvgCommissionRate =
      grandTotal > 0
        ? roundCurrency((masterAdminCommission / grandTotal) * 100)
        : Number(settings.defaultCommissionPercent ?? 10);

    const draftOrder: Order = normalizeOrder(
      {
        id: nextMasterOrderId,
        orderId: nextMasterOrderId,
        masterOrderNumber: nextMasterOrderId,
        invoiceNumber:
          subOrders[0]?.buyerInvoiceNo || subOrders[0]?.invoiceNumber || '',
        buyerInvoiceNo:
          subOrders[0]?.buyerInvoiceNo ||
          subOrders[0]?.invoiceNumber ||
          undefined,
        createdAt: createdAtIso,
        customerId,
        customerName: profile.name,
        customerShopName: profile.shopName || profile.name,
        customerPhone: profile.phone,
        phone: profile.phone,
        mobile: profile.phone,
        customerAddress: profile.address,
        address: profile.address,
        customerPincode,
        buyerGstin: profile.gstin?.trim().toUpperCase() || undefined,
        paymentMode: cleanPaymentMode,
        paymentMethod: cleanPaymentMode,
        paymentMethodChoice,
        advanceUpiRef: combinedPaymentRef || advanceUpiRef,
        items: enrichedItems,
        subOrders,
        subtotal,
        deliveryCharge: totalDeliveryCharge,
        taxAmount,
        gstEnabled,
        gstPercent,
        gstinNumber: settings.gstSettings?.gstinNumber,
        advancePayableNow: advancePaidOnline,
        remainingCodBalance: codBalancePayable,
        grandTotal,
        total: grandTotal,
        totalAmount: grandTotal,
        status: 'Pending',
        orderStatus: 'Pending',
        commissionRate: masterAvgCommissionRate,
        adminCommissionAmount: masterAdminCommission,
        vendorNetPayout: masterVendorNetPayout,
        rtoReason: '',
        isRestocked: false,
      },
      settings
    );

    // 5. Insert into `master_orders`
    const masterPayload: Record<string, unknown> = {
      master_order_id: nextMasterOrderId,
      master_order_number: nextMasterOrderId,
      customer_id: customerId || null,
      customer_name: profile.name,
      customer_shop_name: profile.shopName || profile.name,
      buyer_gstin: profile.gstin?.trim().toUpperCase() || '',
      customer_phone: profile.phone,
      customer_address: profile.address,
      customer_pincode: customerPincode,
      subtotal,
      total_delivery_charge: totalDeliveryCharge,
      tax_amount: taxAmount,
      grand_total: grandTotal,
      advance_paid_online: advancePaidOnline,
      cod_balance_payable: codBalancePayable,
      payment_mode: cleanPaymentMode,
      advance_payment_ref: combinedPaymentRef,
      status: 'Pending',
      invoice_snapshot: draftOrder.masterInvoiceSnapshot || {},
      commission_rate: masterAvgCommissionRate,
      admin_commission_amount: masterAdminCommission,
      vendor_net_payout: masterVendorNetPayout,
      rto_reason: '',
      is_restocked: false,
    };

    let currentMasterPayload: Record<string, unknown> = { ...masterPayload };
    let { data: insertedMaster, error: masterErr } = await supabase
      .from('master_orders')
      .insert(currentMasterPayload)
      .select('*')
      .single();

    for (let attempt = 0; attempt < 8 && masterErr && isMissingColumnOrSchemaError(masterErr); attempt += 1) {
      const missingCol = extractMissingColumnFromError(masterErr);
      if (missingCol && missingCol in currentMasterPayload) {
        const nextPayload = { ...currentMasterPayload };
        delete nextPayload[missingCol];
        currentMasterPayload = nextPayload;
      } else {
        const {
          master_order_number: _mon,
          buyer_gstin: _bg,
          commission_rate: _cr,
          admin_commission_amount: _ac,
          vendor_net_payout: _vp,
          rto_reason: _rr,
          is_restocked: _ir,
          ...fallbackMasterPayload
        } = currentMasterPayload;
        currentMasterPayload = fallbackMasterPayload;
      }
      const retry = await supabase
        .from('master_orders')
        .insert(currentMasterPayload)
        .select('*')
        .single();
      insertedMaster = retry.data;
      masterErr = retry.error;
    }

    if (masterErr || !insertedMaster) {
      console.error('[placeLiveOrderInSupabase] master_orders insert failed:', masterErr);
      throw new Error(
        masterErr?.message
          ? `Could not place order: ${masterErr.message}`
          : 'Could not place master order. Please try again.'
      );
    }

    const masterUuid = String((insertedMaster as { id: string }).id);

    // 6. Insert each vendor split sub-order into `sub_orders`
    // Pass `null` (not `''`) for pending invoice numbers upfront so PostgreSQL UNIQUE indexes
    // never collide across multiple pending orders; fall back to `''` only if a schema has NOT NULL (23502).
    const subPayloads: Array<Record<string, unknown>> = subOrders.map((sub) => ({
      master_order_ref: masterUuid,
      master_order_id: nextMasterOrderId,
      sub_order_id: sub.subOrderId,
      sub_order_number: sub.subOrderNumber || sub.subOrderId,
      hh_seq: sub.hhSeq || 1,
      invoice_number: sub.buyerInvoiceNo || sub.invoiceNumber || null,
      buyer_invoice_no: sub.buyerInvoiceNo || sub.invoiceNumber || null,
      vendor_invoice_no: sub.vendorInvoiceNo || null,
      po_ref_no: sub.poRefNo || '',
      vendor_id: sub.vendorId,
      vendor_code: sub.vendorCode,
      vendor_name: sub.vendorName,
      items: sub.items,
      subtotal: sub.subtotal,
      vendor_subtotal: sub.vendorSubtotal ?? sub.subtotal,
      delivery_charge: sub.deliveryCharge,
      tax_amount: sub.taxAmount,
      grand_total: sub.grandTotal,
      advance_share: sub.advanceAllocated,
      cod_balance_payable: sub.codBalanceToCollect,
      status: sub.status,
      packing_video_url: '',
      packing_video_public_id: '',
      video_rejection_note: '',
      hold_video_for_claim: false,
      video_auto_cleaned: false,
      shipping_label_unlocked: false,
      courier_code: sub.courierCode || normalizeCourierKey(sub.logisticsPartner || courierPartner),
      courier_name: sub.courierName || sub.logisticsPartner || courierPartner,
      courier_logo_url: sub.courierLogoUrl || '',
      tracking_number: '',
      awb_number: '',
      routing_code: sub.routingCode || '',
      num_boxes: sub.numBoxes ?? 1,
      payment_mode:
        sub.paymentModeCode ||
        (fullPrepaid ? 'PREPAID' : sub.advanceAllocated > 0 ? 'PARTIAL_COD' : 'COD'),
      advance_paid: sub.advanceAllocated,
      cod_payable: sub.codBalanceToCollect,
      razorpay_payment_id: sub.razorpayPaymentId || '',
      razorpay_order_id: sub.razorpayOrderId || '',
      invoice_snapshot: sub.invoiceSnapshot || {},
      buyer_gstin: sub.buyerGstin || profile.gstin?.trim().toUpperCase() || '',
      buyer_business_name:
        sub.customerShopName || profile.shopName || profile.name || '',
      commission_rate: sub.commissionRate ?? 0,
      admin_commission_amount: sub.adminCommissionAmount ?? 0,
      vendor_net_payout: sub.vendorNetPayout ?? sub.vendorSubtotal ?? sub.grandTotal,
      rto_reason: '',
      is_restocked: false,
    }));

    let currentSubPayloads = subPayloads;
    let { error: subErr } = await supabase
      .from('sub_orders')
      .insert(currentSubPayloads);

    for (let attempt = 0; attempt < 10 && subErr; attempt += 1) {
      if (subErr.code === '23502') {
        // NOT NULL constraint on pending invoice column(s) — fallback NULL invoice fields to ''
        currentSubPayloads = currentSubPayloads.map((row) => ({
          ...row,
          ...('invoice_number' in row && row.invoice_number === null
            ? { invoice_number: '' }
            : {}),
          ...('buyer_invoice_no' in row && row.buyer_invoice_no === null
            ? { buyer_invoice_no: '' }
            : {}),
          ...('vendor_invoice_no' in row && row.vendor_invoice_no === null
            ? { vendor_invoice_no: '' }
            : {}),
        }));
      } else if (subErr.code === '23505') {
        // UNIQUE constraint rejecting duplicate empty strings — force NULL on empty invoice columns
        currentSubPayloads = currentSubPayloads.map((row) => ({
          ...row,
          ...('invoice_number' in row && !row.invoice_number
            ? { invoice_number: null }
            : {}),
          ...('buyer_invoice_no' in row && !row.buyer_invoice_no
            ? { buyer_invoice_no: null }
            : {}),
          ...('vendor_invoice_no' in row && !row.vendor_invoice_no
            ? { vendor_invoice_no: null }
            : {}),
        }));
      } else if (isMissingColumnOrSchemaError(subErr)) {
        const missingCol = extractMissingColumnFromError(subErr);
        if (missingCol && currentSubPayloads.some((r) => missingCol in r)) {
          currentSubPayloads = currentSubPayloads.map((row) => {
            const next = { ...row };
            delete next[missingCol];
            return next;
          });
        } else {
          currentSubPayloads = currentSubPayloads.map(
            ({
              sub_order_number: _son,
              hh_seq: _hhs,
              buyer_invoice_no: _bin,
              vendor_invoice_no: _vin,
              po_ref_no: _po,
              vendor_subtotal: _vs,
              courier_code: _cc,
              courier_logo_url: _cl,
              awb_number: _awb,
              routing_code: _rc,
              num_boxes: _nb,
              payment_mode: _pm,
              advance_paid: _ap,
              cod_payable: _cp,
              razorpay_payment_id: _rpi,
              razorpay_order_id: _roi,
              buyer_gstin: _sbg,
              buyer_business_name: _sbbn,
              commission_rate: _cr,
              admin_commission_amount: _ac,
              vendor_net_payout: _vp,
              rto_reason: _rr,
              is_restocked: _ir,
              ...rest
            }) => rest
          );
        }
      } else {
        break;
      }

      const retry = await supabase
        .from('sub_orders')
        .insert(currentSubPayloads);
      subErr = retry.error;
    }

    if (subErr) {
      console.error('[placeLiveOrderInSupabase] sub_orders insert failed:', subErr);
      throw new Error(
        subErr.message
          ? `Could not create vendor sub-orders: ${subErr.message}`
          : 'Could not create vendor sub-orders.'
      );
    }

    // 6. Increment units_sold (and update stock) on ordered products (non-blocking)
    try {
      const qtyByProduct = new Map<string, number>();
      enrichedItems.forEach((item) => {
        if (!item.productId) return;
        const q = Math.max(1, Number(item.qty || item.quantity || 1));
        qtyByProduct.set(
          item.productId,
          (qtyByProduct.get(item.productId) || 0) + q
        );
      });

      await Promise.all(
        Array.from(qtyByProduct.entries()).map(async ([pId, orderedQty]) => {
          if (!isUuid(pId)) return;
          const prod = productById.get(pId);
          const nextUnitsSold = (prod?.unitsSold || 0) + orderedQty;
          const nextStock = Math.max(0, (prod?.stock ?? 0) - orderedQty);
          const nextVariants: StoredVariantRecord[] = (prod?.variants || []).map(
            (v, idx) => ({
              ...v,
              stock: idx === 0 ? nextStock : v.stock,
              unitsSold: idx === 0 ? nextUnitsSold : undefined,
            })
          );
          const { error: uErr } = await supabase
            .from('products')
            .update({
              units_sold: nextUnitsSold,
              stock: nextStock,
              variants: nextVariants,
            })
            .eq('id', pId);
          if (uErr && isMissingColumnOrSchemaError(uErr)) {
            await supabase
              .from('products')
              .update({ variants: nextVariants })
              .eq('id', pId);
          }
        })
      );
    } catch {
      // Do not fail order placement if analytics/stock sync has an issue
    }

    triggerLiveRefresh();
    return {
      ...draftOrder,
      dbId: masterUuid,
    };
  },

  async createOrder(order: Order): Promise<void> {
    // Legacy compatibility helper if called directly
    await supabase.from('master_orders').upsert({
      master_order_id: order.orderId,
      customer_name: order.customerName,
      customer_phone: order.customerPhone,
      customer_address: order.customerAddress,
      subtotal: order.subtotal,
      total_delivery_charge: order.deliveryCharge,
      tax_amount: order.taxAmount || 0,
      grand_total: order.grandTotal,
      advance_paid_online: order.advancePayableNow || 2 * order.deliveryCharge,
      cod_balance_payable:
        order.remainingCodBalance ||
        Math.max(0, order.grandTotal - 2 * order.deliveryCharge),
      payment_mode: order.paymentMode,
      advance_payment_ref: order.advanceUpiRef || '',
      status: order.orderStatus,
      invoice_snapshot: order.masterInvoiceSnapshot || {},
    });
    triggerLiveRefresh();
  },

  async updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    rtoReason?: string
  ): Promise<void> {
    const patch: Record<string, unknown> = { status };
    if (rtoReason !== undefined) {
      patch.rto_reason = rtoReason.trim();
    }

    const zeroOut = isZeroCommissionStatus(status);
    let children: Array<Record<string, unknown>> = [];
    if (zeroOut) {
      let { data: childSubs, error: childFetchErr } = await supabase
        .from('sub_orders')
        .select(
          'sub_order_id, vendor_code, debit_note_number, debit_note_date, ocn_number, ocn_date, buyer_invoice_no, vendor_invoice_no, invoice_number, invoice_snapshot'
        )
        .eq('master_order_id', orderId);
      if (childFetchErr && isMissingColumnOrSchemaError(childFetchErr)) {
        const retryChildren = await supabase
          .from('sub_orders')
          .select('*')
          .eq('master_order_id', orderId);
        childSubs = retryChildren.data as typeof childSubs;
      }
      children = Array.isArray(childSubs)
        ? (childSubs as Array<Record<string, unknown>>)
        : [];

      const localOverridesMap = readLocalSubOrderOverrides();
      const anyChildHasIssuedInvoice = children.some((child) => {
        const cid = String(child.sub_order_id || '').trim();
        const snap =
          child.invoice_snapshot && typeof child.invoice_snapshot === 'object'
            ? (child.invoice_snapshot as Record<string, unknown>)
            : null;
        const localChildOv = cid ? localOverridesMap[cid] : undefined;
        return Boolean(
          String(
            child.buyer_invoice_no ||
              child.vendor_invoice_no ||
              child.invoice_number ||
              child.debit_note_number ||
              snap?.buyerInvoiceNo ||
              snap?.vendorInvoiceNo ||
              snap?.invoiceNumber ||
              snap?.debitNoteNumber ||
              localChildOv?.buyerInvoiceNo ||
              localChildOv?.vendorInvoiceNo ||
              localChildOv?.invoiceNumber ||
              localChildOv?.debitNoteNumber ||
              ''
          ).trim()
        );
      });

      patch.admin_commission_amount = 0;
      // Double-Entry Accounting: NEVER zero out vendor_net_payout when any child sub-order already has an issued GST invoice
      if (!anyChildHasIssuedInvoice) {
        patch.vendor_net_payout = 0;
      }
    }

    let { error } = await supabase
      .from('master_orders')
      .update(patch)
      .eq('master_order_id', orderId);

    if (error && isMissingColumnOrSchemaError(error)) {
      const retry = await supabase
        .from('master_orders')
        .update({ status })
        .eq('master_order_id', orderId);
      error = retry.error;
    }

    // Propagate Cancelled / RTO statuses to child sub_orders while keeping invoiced vendor_net_payout intact (double-entry)
    if (zeroOut) {
      const resolveChildVendorCode = (
        row: Record<string, unknown> | null | undefined,
        cid: string
      ): string => {
        const snap =
          row?.invoice_snapshot && typeof row.invoice_snapshot === 'object'
            ? (row.invoice_snapshot as Record<string, unknown>)
            : null;
        const snapVendor =
          snap?.vendorDetails && typeof snap.vendorDetails === 'object'
            ? (snap.vendorDetails as Record<string, unknown>)
            : null;
        const direct = String(
          row?.vendor_code || snapVendor?.vendorCode || ''
        )
          .trim()
          .toUpperCase();
        if (direct) return direct;
        const m = cid.match(/-(V\d+)$/i);
        return m ? m[1].toUpperCase() : 'V001';
      };

      if (isRtoDeliveredStatus(status)) {
        const nowIso = new Date().toISOString();
        const maxDnSeqByVendor = new Map<string, number>();

        for (const child of children) {
          const cid = String(child.sub_order_id || '').trim();
          if (!cid) continue;
          const snap =
            child.invoice_snapshot && typeof child.invoice_snapshot === 'object'
              ? (child.invoice_snapshot as Record<string, unknown>)
              : null;
          const existingDn = String(
            child.debit_note_number ||
              (typeof snap?.debitNoteNumber === 'string'
                ? snap.debitNoteNumber
                : '') ||
              ''
          ).trim();
          const childVendorCode = resolveChildVendorCode(child, cid);

          let debitNoteNumber = existingDn;
          if (!debitNoteNumber) {
            let currentVendorMax = maxDnSeqByVendor.get(childVendorCode);
            if (currentVendorMax === undefined) {
              currentVendorMax = await getMaxDebitNoteSequenceForVendor(
                childVendorCode,
                nowIso
              );
            }
            const nextSeq = currentVendorMax + 1;
            maxDnSeqByVendor.set(childVendorCode, nextSeq);
            debitNoteNumber = formatRtoDebitNoteNumber(
              nextSeq,
              nowIso,
              childVendorCode
            );
          }

          const debitNoteDate = existingDn
            ? String(
                child.debit_note_date ||
                  (typeof snap?.debitNoteDate === 'string'
                    ? snap.debitNoteDate
                    : '') ||
                  nowIso
              )
            : nowIso;

          // Keep original vendor_net_payout intact on invoiced RTO Delivered sub-orders (adjusted separately via Debit Note)
          const childPatch: Record<string, unknown> = {
            status: status as SubOrderStatus,
            admin_commission_amount: 0,
            debit_note_number: debitNoteNumber,
            debit_note_date: debitNoteDate,
          };
          if (rtoReason !== undefined) {
            childPatch.rto_reason = rtoReason.trim();
          }

          const { error: childErr } = await supabase
            .from('sub_orders')
            .update(childPatch)
            .eq('sub_order_id', cid);
          if (childErr && isMissingColumnOrSchemaError(childErr)) {
            await supabase
              .from('sub_orders')
              .update({ status: status as SubOrderStatus })
              .eq('sub_order_id', cid);
          }

          writeLocalSubOrderOverride(cid, {
            status: status as SubOrderStatus,
            adminCommissionAmount: 0,
            debitNoteNumber,
            debitNoteDate,
            ...(rtoReason !== undefined ? { rtoReason: rtoReason.trim() } : {}),
          });
        }
      } else {
        const nowIso = new Date().toISOString();
        let maxOcnSeq =
          status === 'Cancelled' ? await getMaxOcnSequence(nowIso) : 0;

        for (const child of children) {
          const cid = String(child.sub_order_id || '').trim();
          if (!cid) continue;
          const snap =
            child.invoice_snapshot && typeof child.invoice_snapshot === 'object'
              ? (child.invoice_snapshot as Record<string, unknown>)
              : null;
          const localChildOv = readLocalSubOrderOverrides()[cid];
          const childHasInvoice = Boolean(
            String(
              child.buyer_invoice_no ||
                child.vendor_invoice_no ||
                child.invoice_number ||
                snap?.buyerInvoiceNo ||
                snap?.vendorInvoiceNo ||
                snap?.invoiceNumber ||
                localChildOv?.buyerInvoiceNo ||
                localChildOv?.vendorInvoiceNo ||
                localChildOv?.invoiceNumber ||
                ''
            ).trim()
          );

          let assignedOcnNo: string | undefined;
          let assignedOcnDate: string | undefined;
          if (status === 'Cancelled' && !childHasInvoice) {
            const existingOcn = String(
              (child as Record<string, unknown>).ocn_number ||
                (typeof snap?.ocnNumber === 'string' ? snap.ocnNumber : '') ||
                ''
            ).trim();
            if (existingOcn) {
              assignedOcnNo = existingOcn;
              assignedOcnDate =
                String(
                  (child as Record<string, unknown>).ocn_date ||
                    (typeof snap?.ocnDate === 'string' ? snap.ocnDate : '') ||
                    nowIso
                ) || nowIso;
            } else {
              assignedOcnNo = formatOcnNumber(++maxOcnSeq, nowIso);
              assignedOcnDate = nowIso;
            }
          }

          const updatedChildSnap: Record<string, unknown> | undefined =
            assignedOcnNo
              ? {
                  ...(snap || {}),
                  invoiceNumber: '',
                  ocnNumber: assignedOcnNo,
                  ocnDate: assignedOcnDate,
                  cancelledBy: 'admin',
                  cancellationReason:
                    rtoReason?.trim() || 'Cancelled before invoicing',
                }
              : undefined;

          const subPatch: Record<string, unknown> = {
            status: status as SubOrderStatus,
            admin_commission_amount: 0,
            ...(childHasInvoice ? {} : { vendor_net_payout: 0 }),
            ...(assignedOcnNo
              ? {
                  ocn_number: assignedOcnNo,
                  ocn_date: assignedOcnDate,
                  invoice_snapshot: updatedChildSnap,
                }
              : {}),
          };
          if (rtoReason !== undefined) {
            subPatch.rto_reason = rtoReason.trim();
            if (status === 'Cancelled') {
              subPatch.cancellation_reason = rtoReason.trim();
            }
          }
          let { error: subErr } = await supabase
            .from('sub_orders')
            .update(subPatch)
            .eq('sub_order_id', cid);
          if (subErr && isMissingColumnOrSchemaError(subErr)) {
            const fallbackPatch: Record<string, unknown> = {
              status: status as SubOrderStatus,
              ...(updatedChildSnap ? { invoice_snapshot: updatedChildSnap } : {}),
            };
            const retry1 = await supabase
              .from('sub_orders')
              .update(fallbackPatch)
              .eq('sub_order_id', cid);
            subErr = retry1.error;
            if (subErr && isMissingColumnOrSchemaError(subErr)) {
              await supabase
                .from('sub_orders')
                .update({ status: status as SubOrderStatus })
                .eq('sub_order_id', cid);
            }
          }

          if (assignedOcnNo) {
            writeLocalSubOrderOverride(cid, {
              status: status as SubOrderStatus,
              adminCommissionAmount: 0,
              vendorNetPayout: 0,
              ocnNumber: assignedOcnNo,
              ocnDate: assignedOcnDate,
              cancelledBy: 'admin',
              cancellationReason:
                rtoReason?.trim() || 'Cancelled before invoicing',
            });
          }
        }
      }
    }

    triggerLiveRefresh();
  },

  async syncParentMasterOrderStatus(masterOrderId: string): Promise<void> {
    const { data: subRows } = await supabase
      .from('sub_orders')
      .select('status')
      .eq('master_order_id', masterOrderId);

    if (!Array.isArray(subRows) || subRows.length === 0) return;

    const statuses = subRows.map(
      (r) => ({ status: ((r as { status?: string }).status || 'New Order') as SubOrderStatus })
    ) as VendorSubOrder[];

    const nextMasterStatus = deriveMasterOrderStatusFromSubOrders(
      statuses,
      'Pending'
    );

    await supabase
      .from('master_orders')
      .update({ status: nextMasterStatus })
      .eq('master_order_id', masterOrderId);
  },

  async confirmSubOrderStockAvailability(params: {
    masterOrderId: string;
    subOrderId: string;
    itemAvailabilities: Record<number, 'available' | 'not_available'>;
    numBoxes?: number;
  }): Promise<{
    allUnavailable: boolean;
    availableCount: number;
    unavailableCount: number;
    recalculatedVendorSubtotal: number;
    recalculatedGrandTotal: number;
    recalculatedCodBalance: number;
    nextStatus: SubOrderStatus;
    awbNumber: string;
    buyerInvoiceNo: string;
    vendorInvoiceNo: string;
    stockConfirmedAt: string;
    numBoxes: number;
    updatedItems: OrderItem[];
  }> {
    const { masterOrderId, subOrderId, itemAvailabilities } = params;
    const requestedBoxes =
      params.numBoxes !== undefined
        ? Math.max(1, Math.min(999, Math.round(Number(params.numBoxes) || 1)))
        : undefined;
    const nowIso = new Date().toISOString();

    const [{ data: rawSubRow }, { data: masterRow }, { data: allSubRows }, { data: settingsRow }] =
      await Promise.all([
        supabase
          .from('sub_orders')
          .select('*')
          .eq('sub_order_id', subOrderId)
          .maybeSingle(),
        supabase
          .from('master_orders')
          .select('*')
          .eq('master_order_id', masterOrderId)
          .maybeSingle(),
        supabase
          .from('sub_orders')
          .select('*')
          .eq('master_order_id', masterOrderId),
        supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

    const matchedFromAllSubs = (
      Array.isArray(allSubRows)
        ? allSubRows.find((r) => {
            const rec = r as Record<string, unknown>;
            return (
              String(rec.sub_order_id || '').toLowerCase() ===
                subOrderId.toLowerCase() ||
              String(rec.id || '') === subOrderId
            );
          }) || (allSubRows.length === 1 ? allSubRows[0] : null)
        : null
    ) as Record<string, unknown> | null;

    const dbSubRow: Record<string, unknown> | null =
      (rawSubRow as Record<string, unknown> | null) || matchedFromAllSubs;

    const subRow: Record<string, unknown> | null =
      dbSubRow ||
      (masterRow
        ? {
            sub_order_id: subOrderId,
            master_order_id: masterOrderId,
            items: Array.isArray((masterRow as Record<string, unknown>).items)
              ? (masterRow as Record<string, unknown>).items
              : [],
            subtotal: (masterRow as Record<string, unknown>).subtotal ?? 0,
            tax_amount: (masterRow as Record<string, unknown>).tax_amount ?? 0,
            delivery_charge:
              (masterRow as Record<string, unknown>).total_delivery_charge ?? 150,
            grand_total: (masterRow as Record<string, unknown>).grand_total ?? 0,
            advance_share:
              (masterRow as Record<string, unknown>).advance_paid_online ?? 0,
            cod_balance_payable:
              (masterRow as Record<string, unknown>).cod_balance_payable ?? 0,
            created_at: (masterRow as Record<string, unknown>).created_at || nowIso,
          }
        : null);

    if (!subRow) {
      throw new Error('Sub-order record not found.');
    }

    const mappedSettings = settingsRow
      ? mapAppSettingsRowToStoreSettings(settingsRow as Record<string, unknown>)
          .settings
      : INITIAL_SETTINGS;

    const currentItems: OrderItem[] = Array.isArray(subRow.items)
      ? (subRow.items as OrderItem[])
      : [];

    const updatedItems: OrderItem[] = currentItems.map((it, idx) => {
      const nextStatus: 'available' | 'not_available' =
        itemAvailabilities[idx] === 'not_available'
          ? 'not_available'
          : 'available';
      return {
        ...it,
        availabilityStatus: nextStatus,
        availability_status: nextStatus,
        vendorItemStatus: nextStatus === 'available' ? 'packed' : 'cancelled',
      };
    });

    const availableItems = updatedItems.filter((it) => isOrderItemAvailable(it));
    const unavailableCount = updatedItems.length - availableItems.length;
    const allUnavailable =
      updatedItems.length > 0 && availableItems.length === 0;

    const existingSnap =
      subRow.invoice_snapshot &&
      typeof subRow.invoice_snapshot === 'object' &&
      (subRow.invoice_snapshot as InvoiceSnapshot).invoiceNumber
        ? (subRow.invoice_snapshot as InvoiceSnapshot)
        : undefined;

    const gstEnabled = Boolean(
      existingSnap?.gstState?.gstEnabled ??
        (Number(subRow.tax_amount || 0) > 0 || mappedSettings.gstSettings?.enableGst)
    );
    const gstPercent = Number(
      existingSnap?.gstState?.gstPercent ??
        mappedSettings.gstSettings?.defaultGstPercent ??
        18
    );
    const paymentMode = String(masterRow?.payment_mode || 'Partial COD');
    const fullPrepaid = isFullPrepaidPaymentMode(paymentMode);
    const commRate = Number(
      subRow.commission_rate ?? mappedSettings.defaultCommissionPercent ?? 10
    );

    const existingDelivery = Math.max(0, Number(subRow.delivery_charge ?? 150));
    const existingAdvanceShare = Math.max(0, Number(subRow.advance_share ?? 0));

    let newSubtotal = 0;
    let newVendorSubtotal = 0;
    let newTaxAmount = 0;
    let newDeliveryCharge = 0;
    let newGrandTotal = 0;
    let newAdvanceShare = existingAdvanceShare;
    let newCodBalance = 0;
    let newAdminCommission = 0;
    let newVendorNetPayout = 0;
    const existingBuyerInvoiceNo = String(
      subRow.buyer_invoice_no ||
        subRow.invoice_number ||
        existingSnap?.buyerInvoiceNo ||
        existingSnap?.invoiceNumber ||
        ''
    ).trim();
    const existingVendorInvoiceNo = String(
      subRow.vendor_invoice_no || existingSnap?.vendorInvoiceNo || ''
    ).trim();
    const existingAwb = String(
      subRow.awb_number || subRow.tracking_number || ''
    ).trim();
    const existingPoRefNo = String(
      subRow.po_ref_no || existingSnap?.poRefNo || ''
    ).trim();
    const cleanVendorCode = String(subRow.vendor_code || 'V001')
      .trim()
      .toUpperCase();
    const currentStatus = (String(subRow.status || 'New Order') ||
      'New Order') as SubOrderStatus;

    // BUTTON 1 (STAGE 2 — Confirm Stock / Accept Order):
    // Strictly accepts/recalculates stock WITHOUT generating AWB, WITHOUT generating
    // Buyer/Vendor GST Invoice numbers, and WITHOUT setting invoice_date.
    // Keeps DB-safe status 'New Order' (when not already Packed/Ready for Dispatch)
    // so NO Postgres CHECK constraint error can ever occur, while marking stock_confirmed = true.
    let nextStatus: SubOrderStatus =
      currentStatus !== 'New Order' && currentStatus !== 'Cancelled'
        ? currentStatus
        : 'New Order';
    let cancellationReason = '';
    let shippingLabelUnlocked = Boolean(existingAwb && existingBuyerInvoiceNo);
    let assignedOcnNo: string | undefined;
    let assignedOcnDate: string | undefined;

    if (allUnavailable) {
      nextStatus = 'Cancelled';
      cancellationReason = 'Cancelled by Seller (Out of Stock)';
      shippingLabelUnlocked = false;
      newSubtotal = 0;
      newVendorSubtotal = 0;
      newTaxAmount = 0;
      newDeliveryCharge = 0;
      newGrandTotal = 0;
      newAdvanceShare = 0;
      newCodBalance = 0;
      newAdminCommission = 0;
      newVendorNetPayout = 0;

      // Pre-invoice Seller cancellation -> auto-generate live MAX + 1 OCN (OCN/2627/00001...)
      if (!existingBuyerInvoiceNo && !existingVendorInvoiceNo) {
        const rawSubSnap =
          subRow.invoice_snapshot && typeof subRow.invoice_snapshot === 'object'
            ? (subRow.invoice_snapshot as Record<string, unknown>)
            : null;
        const existingOcn = String(
          subRow.ocn_number ||
            (typeof rawSubSnap?.ocnNumber === 'string'
              ? rawSubSnap.ocnNumber
              : '') ||
            ''
        ).trim();
        if (existingOcn) {
          assignedOcnNo = existingOcn;
          assignedOcnDate =
            String(
              subRow.ocn_date ||
                (typeof rawSubSnap?.ocnDate === 'string'
                  ? rawSubSnap.ocnDate
                  : '') ||
                nowIso
            ) || nowIso;
        } else {
          const maxOcnSeq = await getMaxOcnSequence(nowIso);
          assignedOcnNo = formatOcnNumber(maxOcnSeq + 1, nowIso);
          assignedOcnDate = nowIso;
        }
      }
    } else {
      newDeliveryCharge = existingDelivery;
      const buyerBilling = calculateGstBilling({
        side: 'buyer',
        items: mapOrderItemsToGstInputs(
          updatedItems,
          'buyer',
          gstPercent
        ),
        shippingInclGst: newDeliveryCharge,
        gstEnabled,
        defaultGstPercent: gstPercent,
        sellerGstin: mappedSettings.gstSettings?.gstinNumber,
        sellerAddress: mappedSettings.platformAddress || mappedSettings.address,
        buyerAddress: String(
          masterRow?.customer_address ||
            existingSnap?.customerDetails?.address ||
            ''
        ),
      });

      const vendorBilling = calculateGstBilling({
        side: 'vendor',
        items: mapOrderItemsToGstInputs(
          updatedItems,
          'vendor',
          gstPercent
        ),
        shippingInclGst: 0,
        gstEnabled: true,
        defaultGstPercent: gstPercent,
        sellerAddress: existingSnap?.vendorDetails?.address,
        buyerGstin: mappedSettings.gstSettings?.gstinNumber,
        buyerAddress: mappedSettings.platformAddress || mappedSettings.address,
      });

      newSubtotal = buyerBilling.itemsGrossInclGst;
      newVendorSubtotal = vendorBilling.itemsGrossInclGst;
      newTaxAmount = buyerBilling.totalTaxAmt;
      newGrandTotal = buyerBilling.grandTotal;
      newAdvanceShare = fullPrepaid
        ? newGrandTotal
        : Math.min(newGrandTotal, existingAdvanceShare);
      newCodBalance = fullPrepaid
        ? 0
        : round2(Math.max(0, newGrandTotal - newAdvanceShare));
      // Principal-to-Principal Buy-Sell model: Zero commission, Vendor receives exact TP of available items
      newAdminCommission = 0;
      newVendorNetPayout = vendorBilling.grandTotal;
    }

    const resolvedNumBoxes = Math.max(
      1,
      Math.min(
        999,
        Math.round(requestedBoxes ?? Number(subRow.num_boxes || 1))
      )
    );

    // Preserve confirmed snapshot ONLY if Button 2 (AWB & Tax Invoice) already ran earlier;
    // otherwise store ONLY a stockConfirmed marker with invoiceNumber: '' (ZERO invoice issued!).
    const liveVendorForUpdate = await fetchLiveVendorForSubOrder(
      String(subRow.vendor_id || ''),
      cleanVendorCode
    );

    const updatedSnapshotPayload: Record<string, unknown> =
      !allUnavailable && existingBuyerInvoiceNo
        ? {
            ...buildSubOrderInvoiceSnapshot({
              invoiceNumber: existingBuyerInvoiceNo,
              masterOrderId,
              subOrderId,
              createdAt: String(subRow.created_at || nowIso),
              invoiceDate:
                existingSnap?.invoiceDate ||
                String(subRow.stock_confirmed_at || nowIso),
              vendorId: String(subRow.vendor_id || ''),
              vendorCode: cleanVendorCode,
              vendorName: String(subRow.vendor_name || IN_HOUSE_VENDOR_NAME),
              vendorAddress:
                liveVendorForUpdate?.address ||
                existingSnap?.vendorDetails?.address ||
                'Sabji Mandi, Jaiganj, Aligarh, UP - 202001',
              vendorPickupPincode:
                liveVendorForUpdate?.pickupPincode ||
                existingSnap?.vendorDetails?.pickupPincode ||
                '202001',
              vendorPhone:
                liveVendorForUpdate?.phone ||
                existingSnap?.vendorDetails?.phone ||
                '917830831124',
              vendorGstin: liveVendorForUpdate?.gstin || undefined,
              customerName: String(
                masterRow?.customer_name ||
                  existingSnap?.customerDetails?.name ||
                  'Hardware Retailer'
              ),
              customerShopName:
                String(
                  subRow.buyer_business_name ||
                    masterRow?.customer_shop_name ||
                    existingSnap?.customerDetails?.shopName ||
                    ''
                ).trim() || undefined,
              customerPhone: String(
                masterRow?.customer_phone ||
                  existingSnap?.customerDetails?.phone ||
                  ''
              ),
              customerAddress: String(
                masterRow?.customer_address ||
                  existingSnap?.customerDetails?.address ||
                  'Dadri, Greater Noida'
              ),
              customerGstin:
                String(
                  subRow.buyer_gstin ||
                    masterRow?.buyer_gstin ||
                    existingSnap?.customerDetails?.gstin ||
                    ''
                ).trim() || undefined,
              items: updatedItems,
              subtotal: newSubtotal,
              deliveryCharge: newDeliveryCharge,
              taxAmount: newTaxAmount,
              grandTotal: newGrandTotal,
              advancePaidOnline: newAdvanceShare,
              codBalancePayable: newCodBalance,
              advanceUpiRef: String(masterRow?.advance_payment_ref || ''),
              paymentMethodLabel: existingSnap?.paymentMethodLabel,
              gstEnabled,
              gstPercent,
              gstinNumber:
                mappedSettings.gstSettings?.gstinNumber ||
                existingSnap?.gstState?.gstinNumber,
              settings: mappedSettings,
            }),
            buyerInvoiceNo: existingBuyerInvoiceNo,
            vendorInvoiceNo: existingVendorInvoiceNo || undefined,
            poRefNo: existingPoRefNo || undefined,
            stockConfirmed: true,
            stockConfirmedAt: String(subRow.stock_confirmed_at || nowIso),
          }
        : {
            invoiceNumber: '',
            poRefNo: existingPoRefNo || undefined,
            stockConfirmed: !allUnavailable,
            stockConfirmedAt: nowIso,
            ...(assignedOcnNo
              ? {
                  ocnNumber: assignedOcnNo,
                  ocnDate: assignedOcnDate,
                  cancelledBy: 'vendor',
                  cancellationReason,
                }
              : {}),
          };

    const targetSubOrderId = String(subRow.sub_order_id || subOrderId);
    const subRowPk =
      dbSubRow && dbSubRow.id !== undefined && dbSubRow.id !== null
        ? dbSubRow.id
        : null;
    const existingSubCols = dbSubRow ? new Set(Object.keys(dbSubRow)) : null;

    const filterPayloadToCols = (
      payload: Record<string, unknown>,
      allowedCols: Set<string> | null
    ): Record<string, unknown> => {
      if (!allowedCols) return payload;
      const filtered: Record<string, unknown> = {};
      Object.entries(payload).forEach(([key, val]) => {
        if (allowedCols.has(key)) {
          filtered[key] = val;
        }
      });
      return filtered;
    };

    const runSubOrderUpdate = async (patch: Record<string, unknown>) => {
      const cleanPatch = filterPayloadToCols(patch, existingSubCols);
      if (Object.keys(cleanPatch).length === 0) {
        return { error: null };
      }
      const query = supabase.from('sub_orders').update(cleanPatch);
      return subRowPk !== null
        ? query.eq('id', subRowPk)
        : query.eq('sub_order_id', targetSubOrderId);
    };

    const fullSubUpdatePayload: Record<string, unknown> = {
      items: updatedItems,
      subtotal: newSubtotal,
      vendor_subtotal: newVendorSubtotal,
      tax_amount: newTaxAmount,
      delivery_charge: newDeliveryCharge,
      grand_total: newGrandTotal,
      advance_share: newAdvanceShare,
      advance_paid: newAdvanceShare,
      cod_balance_payable: newCodBalance,
      cod_payable: newCodBalance,
      admin_commission_amount: newAdminCommission,
      vendor_net_payout: newVendorNetPayout,
      status: nextStatus,
      shipping_label_unlocked: shippingLabelUnlocked,
      num_boxes: resolvedNumBoxes,
      invoice_snapshot: updatedSnapshotPayload,
      stock_confirmed: !allUnavailable,
      stock_confirmed_at: nowIso,
      cancellation_reason: cancellationReason,
      ...(assignedOcnNo
        ? {
            ocn_number: assignedOcnNo,
            ocn_date: assignedOcnDate,
          }
        : {}),
    };

    let subUpdateErr: { code?: string; message?: string } | null = null;

    if (dbSubRow) {
      const primaryRes = await runSubOrderUpdate(fullSubUpdatePayload);
      subUpdateErr = primaryRes.error;

      if (subUpdateErr) {
        console.warn(
          '[ConfirmStockAvailability] Primary sub_orders update failed, trying core columns fallback:',
          subUpdateErr
        );
        const coreRetry = await runSubOrderUpdate({
          items: updatedItems,
          subtotal: newSubtotal,
          tax_amount: newTaxAmount,
          delivery_charge: newDeliveryCharge,
          grand_total: newGrandTotal,
          status: nextStatus,
          shipping_label_unlocked: shippingLabelUnlocked,
          stock_confirmed: !allUnavailable,
          stock_confirmed_at: nowIso,
          invoice_snapshot: updatedSnapshotPayload,
        });
        subUpdateErr = coreRetry.error;
      }

      if (subUpdateErr) {
        console.warn(
          '[ConfirmStockAvailability] Retrying sub_orders update without status column:',
          subUpdateErr
        );
        const noStatusRetry = await runSubOrderUpdate({
          items: updatedItems,
          subtotal: newSubtotal,
          grand_total: newGrandTotal,
          stock_confirmed: !allUnavailable,
          stock_confirmed_at: nowIso,
          invoice_snapshot: updatedSnapshotPayload,
        });
        subUpdateErr = noStatusRetry.error;
      }
    }

    if (subUpdateErr) {
      console.error(
        '[ConfirmStockAvailability] Supabase rejected sub_orders update:',
        subUpdateErr
      );
      throw new Error(
        `Could not save stock availability (${subUpdateErr.message || subUpdateErr.code || 'Database update rejected'}).`
      );
    }

    // Persist local override immediately so UI moves to Stage 2 (Confirmed / To Pack) WITHOUT AWB or Invoices
    writeLocalSubOrderOverride(subOrderId, {
      items: updatedItems,
      subtotal: newSubtotal,
      vendorSubtotal: newVendorSubtotal,
      taxAmount: newTaxAmount,
      deliveryCharge: newDeliveryCharge,
      grandTotal: newGrandTotal,
      advanceAllocated: newAdvanceShare,
      codBalanceToCollect: newCodBalance,
      adminCommissionAmount: newAdminCommission,
      vendorNetPayout: newVendorNetPayout,
      status: nextStatus,
      shippingLabelUnlocked,
      awbNumber: allUnavailable ? '' : existingAwb,
      numBoxes: resolvedNumBoxes,
      invoiceNumber: allUnavailable ? '' : existingBuyerInvoiceNo,
      buyerInvoiceNo:
        (!allUnavailable && existingBuyerInvoiceNo) || undefined,
      vendorInvoiceNo:
        (!allUnavailable && existingVendorInvoiceNo) || undefined,
      invoiceSnapshot:
        !allUnavailable && existingBuyerInvoiceNo
          ? (updatedSnapshotPayload as unknown as InvoiceSnapshot)
          : undefined,
      stockConfirmed: !allUnavailable,
      stockConfirmedAt: nowIso,
      cancellationReason: cancellationReason || undefined,
      ...(assignedOcnNo
        ? {
            ocnNumber: assignedOcnNo,
            ocnDate: assignedOcnDate,
            cancelledBy: 'vendor' as const,
          }
        : {}),
    });

    // Recalculate parent master_orders totals across all sibling sub-orders
    const siblingRows = (Array.isArray(allSubRows) ? allSubRows : []).map(
      (r) => {
        const rec = r as Record<string, unknown>;
        if (String(rec.sub_order_id || '') === targetSubOrderId) {
          return {
            ...rec,
            items: updatedItems,
            subtotal: newSubtotal,
            tax_amount: newTaxAmount,
            delivery_charge: newDeliveryCharge,
            grand_total: newGrandTotal,
            advance_share: newAdvanceShare,
            cod_balance_payable: newCodBalance,
            admin_commission_amount: newAdminCommission,
            vendor_net_payout: newVendorNetPayout,
            status: nextStatus,
          };
        }
        return rec;
      }
    );

    if (masterRow) {
      const existingMasterCols = new Set(
        Object.keys(masterRow as Record<string, unknown>)
      );
      const effectiveSiblings =
        siblingRows.length > 0
          ? siblingRows
          : [
              {
                items: updatedItems,
                subtotal: newSubtotal,
                tax_amount: newTaxAmount,
                delivery_charge: newDeliveryCharge,
                grand_total: newGrandTotal,
                admin_commission_amount: newAdminCommission,
                vendor_net_payout: newVendorNetPayout,
                status: nextStatus,
              } as Record<string, unknown>,
            ];

      const masterSubtotal = roundCurrency(
        effectiveSiblings.reduce((s, r) => s + Number(r.subtotal || 0), 0)
      );
      const masterTax = roundCurrency(
        effectiveSiblings.reduce((s, r) => s + Number(r.tax_amount || 0), 0)
      );
      const masterDelivery = roundCurrency(
        effectiveSiblings.reduce((s, r) => s + Number(r.delivery_charge || 0), 0)
      );
      const masterGrand = roundCurrency(
        effectiveSiblings.reduce((s, r) => s + Number(r.grand_total || 0), 0)
      );
      const masterAdvancePaid = roundCurrency(
        Math.min(
          masterGrand,
          Number(masterRow.advance_paid_online ?? 0)
        )
      );
      const masterCod = fullPrepaid
        ? 0
        : roundCurrency(Math.max(0, masterGrand - masterAdvancePaid));
      const masterAdminComm = roundCurrency(
        effectiveSiblings.reduce(
          (s, r) => s + Number(r.admin_commission_amount || 0),
          0
        )
      );
      const masterVendorPayout = roundCurrency(
        effectiveSiblings.reduce((s, r) => s + Number(r.vendor_net_payout || 0), 0)
      );
      const mergedItems = effectiveSiblings.flatMap((r) =>
        Array.isArray(r.items) ? (r.items as OrderItem[]) : []
      );
      const nextMasterStatus = deriveMasterOrderStatusFromSubOrders(
        effectiveSiblings.map(
          (r) =>
            ({
              status: String(r.status || 'New Order') as SubOrderStatus,
            }) as VendorSubOrder
        ),
        (masterRow.status as OrderStatus) || 'Pending'
      );

      const masterPatch = filterPayloadToCols(
        {
          subtotal: masterSubtotal,
          tax_amount: masterTax,
          total_delivery_charge: masterDelivery,
          grand_total: masterGrand,
          cod_balance_payable: masterCod,
          admin_commission_amount: masterAdminComm,
          vendor_net_payout: masterVendorPayout,
          status: nextMasterStatus,
          items: mergedItems,
        },
        existingMasterCols
      );

      if (Object.keys(masterPatch).length > 0) {
        const masterPk = (masterRow as Record<string, unknown>).id;
        const mQuery = supabase.from('master_orders').update(masterPatch);
        const { error: mErr } =
          masterPk !== undefined && masterPk !== null
            ? await mQuery.eq('id', masterPk)
            : await mQuery.eq('master_order_id', masterOrderId);

        if (mErr) {
          console.warn(
            '[ConfirmStockAvailability] Non-fatal master_orders sync warning:',
            mErr
          );
        }
      }
    }

    await awaitLiveRefresh();
    return {
      allUnavailable,
      availableCount: availableItems.length,
      unavailableCount,
      recalculatedVendorSubtotal: newVendorSubtotal,
      recalculatedGrandTotal: newGrandTotal,
      recalculatedCodBalance: newCodBalance,
      nextStatus,
      awbNumber: allUnavailable ? '' : existingAwb,
      buyerInvoiceNo: allUnavailable ? '' : existingBuyerInvoiceNo,
      vendorInvoiceNo: allUnavailable ? '' : existingVendorInvoiceNo,
      stockConfirmedAt: nowIso,
      numBoxes: resolvedNumBoxes,
      updatedItems,
    };
  },

  /**
   * BUTTON 2 (STAGE 3 — Dedicated API-Ready AWB & Tax Invoice Generation Trigger):
   * Runs strictly AFTER Button 1 (Stock Confirmed). At this exact click:
   *  1. Books/generates sequential AWB Number (ready for future live Delhivery/Shiprocket API hook)
   *  2. Allocates live Supabase MAX + 1 Buyer Tax Invoice (HH/2627/00001...) & Vendor Invoice (V.../2627/00001...)
   *  3. Sets invoice_date = current AWB generation timestamp (distinct from Stage 1 Order Placed time)
   *  4. Moves status to 'Packed' (with DB CHECK fallback to 'Ready for Dispatch') and unlocks AWB + Tax Invoice PDFs.
   */
  async generateSubOrderAwbAndInvoices(params: {
    masterOrderId: string;
    subOrderId: string;
    numBoxes?: number;
    weightKg?: number;
  }): Promise<{
    nextStatus: SubOrderStatus;
    awbNumber: string;
    buyerInvoiceNo: string;
    vendorInvoiceNo: string;
    invoiceDateIso: string;
    numBoxes: number;
    weightKg?: number;
    invoiceSnapshot: InvoiceSnapshot;
  }> {
    const { masterOrderId, subOrderId } = params;
    const opLockKey = `awb:${subOrderId}`;
    if (inFlightSubOrderOps.has(opLockKey)) {
      throw new Error(
        'AWB & Tax Invoice generation is already in progress for this shipment. Please wait.'
      );
    }
    inFlightSubOrderOps.add(opLockKey);
    try {
    const nowIso = new Date().toISOString();

    const [{ data: rawSubRow }, { data: masterRow }, { data: allSubRows }, { data: settingsRow }] =
      await Promise.all([
        supabase
          .from('sub_orders')
          .select('*')
          .eq('sub_order_id', subOrderId)
          .maybeSingle(),
        supabase
          .from('master_orders')
          .select('*')
          .eq('master_order_id', masterOrderId)
          .maybeSingle(),
        supabase
          .from('sub_orders')
          .select('*')
          .eq('master_order_id', masterOrderId),
        supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

    const matchedFromAllSubs = (
      Array.isArray(allSubRows)
        ? allSubRows.find((r) => {
            const rec = r as Record<string, unknown>;
            return (
              String(rec.sub_order_id || '').toLowerCase() ===
                subOrderId.toLowerCase() ||
              String(rec.id || '') === subOrderId
            );
          }) || (allSubRows.length === 1 ? allSubRows[0] : null)
        : null
    ) as Record<string, unknown> | null;

    const dbSubRow: Record<string, unknown> | null =
      (rawSubRow as Record<string, unknown> | null) || matchedFromAllSubs;

    if (!dbSubRow) {
      throw new Error('Sub-order record not found.');
    }

    const rawSnapObj =
      dbSubRow.invoice_snapshot && typeof dbSubRow.invoice_snapshot === 'object'
        ? (dbSubRow.invoice_snapshot as Record<string, unknown>)
        : undefined;
    const existingSnap =
      rawSnapObj &&
      typeof rawSnapObj.invoiceNumber === 'string' &&
      rawSnapObj.invoiceNumber.trim()
        ? (rawSnapObj as unknown as InvoiceSnapshot)
        : undefined;

    const currentStatus = String(dbSubRow.status || 'New Order') as SubOrderStatus;
    if (currentStatus === 'Cancelled') {
      throw new Error('Cannot generate AWB or Tax Invoice for a cancelled sub-order.');
    }

    const localOvr = readLocalSubOrderOverrides()[subOrderId];
    const isStockConfirmed = Boolean(
      dbSubRow.stock_confirmed ??
        rawSnapObj?.stockConfirmed ??
        localOvr?.stockConfirmed ??
        (Boolean(dbSubRow.shipping_label_unlocked) || currentStatus !== 'New Order')
    );
    if (!isStockConfirmed) {
      throw new Error(
        'Please confirm stock availability (Button 1) before generating AWB & Tax Invoice.'
      );
    }

    const currentItems: OrderItem[] = Array.isArray(dbSubRow.items)
      ? (dbSubRow.items as OrderItem[])
      : Array.isArray(localOvr?.items)
      ? localOvr.items
      : [];
    const availableItems = currentItems.filter((it) => isOrderItemAvailable(it));
    if (currentItems.length > 0 && availableItems.length === 0) {
      throw new Error('Cannot generate AWB & Tax Invoice when all items are out of stock.');
    }

    const mappedSettings = settingsRow
      ? mapAppSettingsRowToStoreSettings(settingsRow as Record<string, unknown>)
          .settings
      : INITIAL_SETTINGS;

    const cleanVendorCode = String(dbSubRow.vendor_code || 'V001')
      .trim()
      .toUpperCase();
    const resolvedNumBoxes = Math.max(
      1,
      Math.min(
        999,
        Math.round(
          params.numBoxes ??
            Number(dbSubRow.num_boxes || localOvr?.numBoxes || 1)
        )
      )
    );
    const resolvedWeightKg =
      params.weightKg !== undefined && Number(params.weightKg) > 0
        ? Number(Number(params.weightKg).toFixed(2))
        : Number(rawSnapObj?.weightKg || 0) > 0
        ? Number(rawSnapObj?.weightKg)
        : undefined;

    // 1. Allocate AWB (API-ready slot: future live Delhivery/Shiprocket booking plugs in right here)
    const existingAwb = String(
      dbSubRow.awb_number ||
        dbSubRow.tracking_number ||
        localOvr?.awbNumber ||
        ''
    ).trim();
    const awb =
      existingAwb ||
      `AWB-HH-${subOrderId
        .replace(/[^A-Z0-9]/gi, '')
        .slice(-8)
        .toUpperCase()}`;

    // 2. Live Supabase MAX + 1 GST Buyer & Vendor Invoice Allocation (strictly idempotent & prefix-isolated)
    const existingBuyerInvoiceNo = String(
      dbSubRow.buyer_invoice_no ||
        dbSubRow.invoice_number ||
        existingSnap?.buyerInvoiceNo ||
        existingSnap?.invoiceNumber ||
        ''
    ).trim();
    const existingVendorInvoiceNo = String(
      dbSubRow.vendor_invoice_no ||
        existingSnap?.vendorInvoiceNo ||
        ''
    ).trim();
    const existingPoRefNo = String(
      dbSubRow.po_ref_no ||
        existingSnap?.poRefNo ||
        (typeof rawSnapObj?.poRefNo === 'string' ? rawSnapObj.poRefNo : '') ||
        ''
    ).trim();

    let assignedBuyerInvoiceNo = existingBuyerInvoiceNo;
    let assignedVendorInvoiceNo = existingVendorInvoiceNo;

    if (!assignedBuyerInvoiceNo || !assignedVendorInvoiceNo) {
      const { compact: fyCompact } = getIndianFinancialYear(nowIso);

      if (!assignedBuyerInvoiceNo) {
        const buyerPrefix = `HH/${fyCompact}/`;
        const buyerFyRegex = new RegExp(`^HH/${fyCompact}/0*(\\d+)$`, 'i');
        let maxBuyerInvSeq = 0;

        let { data: buyerInvRows, error: buyerInvErr } = await supabase
          .from('sub_orders')
          .select('buyer_invoice_no, invoice_number')
          .or(
            `buyer_invoice_no.like.${buyerPrefix}%,invoice_number.like.${buyerPrefix}%`
          )
          .limit(5000);

        if (buyerInvErr && isMissingColumnOrSchemaError(buyerInvErr)) {
          const retry = await supabase
            .from('sub_orders')
            .select('invoice_number')
            .not('invoice_number', 'is', null)
            .like('invoice_number', `${buyerPrefix}%`)
            .limit(5000);
          buyerInvRows = retry.data as typeof buyerInvRows;
          buyerInvErr = retry.error;
        }

        if (!buyerInvErr && Array.isArray(buyerInvRows)) {
          buyerInvRows.forEach((rec) => {
            const recObj = rec as Record<string, unknown>;
            [recObj.buyer_invoice_no, recObj.invoice_number].forEach(
              (rawInv) => {
                const invStr = String(rawInv || '').trim();
                const fyMatch = invStr.match(buyerFyRegex);
                if (fyMatch) {
                  const num = parseInt(fyMatch[1], 10);
                  if (Number.isFinite(num) && num > maxBuyerInvSeq) {
                    maxBuyerInvSeq = num;
                  }
                }
              }
            );
          });
        }

        assignedBuyerInvoiceNo = formatBuyerInvoiceNumber(
          maxBuyerInvSeq + 1,
          nowIso
        );
      }

      if (!assignedVendorInvoiceNo) {
        const escapedVendorCode = cleanVendorCode.replace(
          /[.*+?^${}()|[\]\\]/g,
          '\\$&'
        );
        const vendorPrefix = `${cleanVendorCode}/${fyCompact}/`;
        const vendorInvFyRegex = new RegExp(
          `^${escapedVendorCode}/${fyCompact}/0*(\\d+)$`,
          'i'
        );
        let maxVendorInvSeq = 0;

        const { data: vInvRows, error: vInvErr } = await supabase
          .from('sub_orders')
          .select('vendor_invoice_no')
          .not('vendor_invoice_no', 'is', null)
          .like('vendor_invoice_no', `${vendorPrefix}%`)
          .limit(5000);

        if (!vInvErr && Array.isArray(vInvRows)) {
          vInvRows.forEach((rec) => {
            const vInvStr = String(
              (rec as Record<string, unknown>).vendor_invoice_no || ''
            ).trim();
            const vMatch = vInvStr.match(vendorInvFyRegex);
            if (vMatch) {
              const num = parseInt(vMatch[1], 10);
              if (Number.isFinite(num) && num > maxVendorInvSeq) {
                maxVendorInvSeq = num;
              }
            }
          });
        } else if (vInvErr && isMissingColumnOrSchemaError(vInvErr)) {
          const retry = await supabase
            .from('sub_orders')
            .select('invoice_snapshot')
            .not('invoice_snapshot->>vendorInvoiceNo', 'is', null)
            .like('invoice_snapshot->>vendorInvoiceNo', `${vendorPrefix}%`)
            .limit(5000);
          if (!retry.error && Array.isArray(retry.data)) {
            retry.data.forEach((rec) => {
              const snapRec =
                rec &&
                typeof (rec as Record<string, unknown>).invoice_snapshot ===
                  'object'
                  ? ((rec as Record<string, unknown>).invoice_snapshot as Record<
                      string,
                      unknown
                    >)
                  : null;
              const vInvStr = String(snapRec?.vendorInvoiceNo || '').trim();
              const vMatch = vInvStr.match(vendorInvFyRegex);
              if (vMatch) {
                const num = parseInt(vMatch[1], 10);
                if (Number.isFinite(num) && num > maxVendorInvSeq) {
                  maxVendorInvSeq = num;
                }
              }
            });
          }
        }

        assignedVendorInvoiceNo = formatVendorSelfBillingInvoiceNo(
          cleanVendorCode,
          maxVendorInvSeq + 1,
          nowIso
        );
      }
    }

    // 3. Build Invoice Snapshot with invoiceDate = exact AWB Generation timestamp & authentic vendor record from public.vendors
    const liveVendorForAwb = await fetchLiveVendorForSubOrder(
      String(dbSubRow.vendor_id || ''),
      cleanVendorCode
    );
    const gstEnabled = Boolean(
      existingSnap?.gstState?.gstEnabled ??
        (Number(dbSubRow.tax_amount || 0) > 0 || mappedSettings.gstSettings?.enableGst)
    );
    const gstPercent = Number(
      existingSnap?.gstState?.gstPercent ??
        mappedSettings.gstSettings?.defaultGstPercent ??
        18
    );

    const updatedSnapshot = {
      ...buildSubOrderInvoiceSnapshot({
        invoiceNumber: assignedBuyerInvoiceNo,
        masterOrderId,
        subOrderId,
        createdAt: String(dbSubRow.created_at || masterRow?.created_at || nowIso),
        invoiceDate: nowIso,
        vendorId: String(dbSubRow.vendor_id || ''),
        vendorCode: cleanVendorCode,
        vendorName: String(dbSubRow.vendor_name || IN_HOUSE_VENDOR_NAME),
        vendorAddress:
          liveVendorForAwb?.address ||
          existingSnap?.vendorDetails?.address ||
          'Sabji Mandi, Jaiganj, Aligarh, UP - 202001',
        vendorPickupPincode:
          liveVendorForAwb?.pickupPincode ||
          existingSnap?.vendorDetails?.pickupPincode ||
          '202001',
        vendorPhone:
          liveVendorForAwb?.phone ||
          existingSnap?.vendorDetails?.phone ||
          '917830831124',
        vendorGstin: liveVendorForAwb?.gstin || undefined,
        customerName: String(
          masterRow?.customer_name ||
            existingSnap?.customerDetails?.name ||
            'Hardware Retailer'
        ),
        customerShopName:
          String(
            dbSubRow.buyer_business_name ||
              masterRow?.customer_shop_name ||
              existingSnap?.customerDetails?.shopName ||
              ''
          ).trim() || undefined,
        customerPhone: String(
          masterRow?.customer_phone ||
            existingSnap?.customerDetails?.phone ||
            ''
        ),
        customerAddress: String(
          masterRow?.customer_address ||
            existingSnap?.customerDetails?.address ||
            'Dadri, Greater Noida'
        ),
        customerGstin:
          String(
            dbSubRow.buyer_gstin ||
              masterRow?.buyer_gstin ||
              existingSnap?.customerDetails?.gstin ||
              ''
          ).trim() || undefined,
        items: currentItems,
        subtotal: Number(dbSubRow.subtotal || 0),
        deliveryCharge: Number(dbSubRow.delivery_charge ?? 150),
        taxAmount: Number(dbSubRow.tax_amount || 0),
        grandTotal: Number(dbSubRow.grand_total || 0),
        advancePaidOnline: Number(
          dbSubRow.advance_share ?? dbSubRow.advance_paid ?? 0
        ),
        codBalancePayable: Number(
          dbSubRow.cod_balance_payable ?? dbSubRow.cod_payable ?? 0
        ),
        advanceUpiRef: String(masterRow?.advance_payment_ref || ''),
        paymentMethodLabel: existingSnap?.paymentMethodLabel,
        gstEnabled,
        gstPercent,
        gstinNumber:
          mappedSettings.gstSettings?.gstinNumber ||
          existingSnap?.gstState?.gstinNumber,
        settings: mappedSettings,
      }),
      buyerInvoiceNo: assignedBuyerInvoiceNo,
      vendorInvoiceNo: assignedVendorInvoiceNo,
      poRefNo: existingPoRefNo || undefined,
      stockConfirmed: true,
      stockConfirmedAt: nowIso,
      ...(resolvedWeightKg ? { weightKg: resolvedWeightKg } : {}),
    };

    let nextStatus: SubOrderStatus =
      currentStatus === 'New Order' ? 'Packed' : currentStatus;
    const targetSubOrderId = String(dbSubRow.sub_order_id || subOrderId);
    const subRowPk =
      dbSubRow.id !== undefined && dbSubRow.id !== null ? dbSubRow.id : null;
    const existingSubCols = new Set(Object.keys(dbSubRow));

    const filterPayloadToCols = (
      payload: Record<string, unknown>,
      allowedCols: Set<string>
    ): Record<string, unknown> => {
      const filtered: Record<string, unknown> = {};
      Object.entries(payload).forEach(([key, val]) => {
        if (allowedCols.has(key)) {
          filtered[key] = val;
        }
      });
      return filtered;
    };

    const runSubOrderUpdate = async (patch: Record<string, unknown>) => {
      const cleanPatch = filterPayloadToCols(patch, existingSubCols);
      if (Object.keys(cleanPatch).length === 0) return { error: null };
      const query = supabase.from('sub_orders').update(cleanPatch);
      return subRowPk !== null
        ? query.eq('id', subRowPk)
        : query.eq('sub_order_id', targetSubOrderId);
    };

    const fullBillingPayload: Record<string, unknown> = {
      invoice_number: assignedBuyerInvoiceNo,
      buyer_invoice_no: assignedBuyerInvoiceNo,
      vendor_invoice_no: assignedVendorInvoiceNo,
      status: nextStatus,
      shipping_label_unlocked: true,
      tracking_number: awb,
      awb_number: awb,
      num_boxes: resolvedNumBoxes,
      invoice_snapshot: updatedSnapshot,
      stock_confirmed: true,
      stock_confirmed_at: nowIso,
    };

    let subUpdateErr: { code?: string; message?: string } | null = null;
    const primaryRes = await runSubOrderUpdate(fullBillingPayload);
    subUpdateErr = primaryRes.error;

    if (
      subUpdateErr &&
      nextStatus === 'Packed' &&
      (subUpdateErr.code === '23514' ||
        (subUpdateErr.message || '').toLowerCase().includes('check constraint'))
    ) {
      nextStatus = 'Ready for Dispatch';
      const retry = await runSubOrderUpdate({
        ...fullBillingPayload,
        status: nextStatus,
      });
      subUpdateErr = retry.error;
    }

    if (subUpdateErr) {
      const coreRetry = await runSubOrderUpdate({
        invoice_number: assignedBuyerInvoiceNo,
        buyer_invoice_no: assignedBuyerInvoiceNo,
        vendor_invoice_no: assignedVendorInvoiceNo,
        tracking_number: awb,
        awb_number: awb,
        shipping_label_unlocked: true,
        invoice_snapshot: updatedSnapshot,
        stock_confirmed: true,
        stock_confirmed_at: nowIso,
      });
      subUpdateErr = coreRetry.error;
    }

    if (subUpdateErr) {
      throw new Error(
        `Could not generate AWB & Tax Invoice (${subUpdateErr.message || subUpdateErr.code || 'Database update rejected'}).`
      );
    }

    writeLocalSubOrderOverride(subOrderId, {
      status: nextStatus,
      shippingLabelUnlocked: true,
      awbNumber: awb,
      numBoxes: resolvedNumBoxes,
      invoiceNumber: assignedBuyerInvoiceNo,
      buyerInvoiceNo: assignedBuyerInvoiceNo,
      vendorInvoiceNo: assignedVendorInvoiceNo,
      invoiceSnapshot: updatedSnapshot,
      stockConfirmed: true,
      stockConfirmedAt: nowIso,
    });

    if (masterRow) {
      const siblingRows = (Array.isArray(allSubRows) ? allSubRows : []).map(
        (r) => {
          const rec = r as Record<string, unknown>;
          return String(rec.sub_order_id || '') === targetSubOrderId
            ? { ...rec, status: nextStatus }
            : rec;
        }
      );
      const nextMasterStatus = deriveMasterOrderStatusFromSubOrders(
        siblingRows.map(
          (r) =>
            ({
              status: String(r.status || 'New Order') as SubOrderStatus,
            }) as VendorSubOrder
        ),
        (masterRow.status as OrderStatus) || 'Pending'
      );
      const masterPk = (masterRow as Record<string, unknown>).id;
      const mQuery = supabase
        .from('master_orders')
        .update({ status: nextMasterStatus });
      const { error: mErr } =
        masterPk !== undefined && masterPk !== null
          ? await mQuery.eq('id', masterPk)
          : await mQuery.eq('master_order_id', masterOrderId);
      if (mErr) {
        console.warn('[GenerateAwbAndInvoices] Non-fatal master sync:', mErr);
      }
    }

    await awaitLiveRefresh();
    return {
      nextStatus,
      awbNumber: awb,
      buyerInvoiceNo: assignedBuyerInvoiceNo,
      vendorInvoiceNo: assignedVendorInvoiceNo,
      invoiceDateIso: nowIso,
      numBoxes: resolvedNumBoxes,
      weightKg: resolvedWeightKg,
      invoiceSnapshot: updatedSnapshot,
    };
    } finally {
      inFlightSubOrderOps.delete(opLockKey);
    }
  },

  async uploadSubOrderPackingVideo(
    masterOrderId: string,
    subOrderId: string,
    videoUrl: string,
    _videoName?: string,
    publicId?: string
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    let { error } = await supabase
      .from('sub_orders')
      .update({
        packing_video_url: videoUrl,
        packing_video_public_id: publicId || '',
        packing_video_uploaded_at: nowIso,
        video_rejection_note: '',
        video_auto_cleaned: false,
        status: 'Ready for Dispatch',
        shipping_label_unlocked: true,
      })
      .eq('sub_order_id', subOrderId);

    if (error && isMissingColumnOrSchemaError(error)) {
      const retry = await supabase
        .from('sub_orders')
        .update({
          packing_video_url: videoUrl,
          status: 'Ready for Dispatch',
        })
        .eq('sub_order_id', subOrderId);
      error = retry.error;
    }

    writeLocalSubOrderOverride(subOrderId, {
      packingVideoUrl: videoUrl,
      packingVideoPublicId: publicId || undefined,
      packingVideoName: 'Packing Video (MP4)',
      packingVideoUploadedAt: nowIso,
      videoRejectionNote: undefined,
      status: 'Ready for Dispatch',
      shippingLabelUnlocked: true,
    });

    if (error) {
      throw new Error('Could not save packing video record.');
    }
    await this.syncParentMasterOrderStatus(masterOrderId);
    triggerLiveRefresh();
  },

  async approveSubOrderVideo(
    masterOrderId: string,
    subOrderId: string
  ): Promise<void> {
    const awb = `AWB-HH-${subOrderId
      .replace(/[^A-Z0-9]/gi, '')
      .slice(-8)
      .toUpperCase()}`;

    let { error } = await supabase
      .from('sub_orders')
      .update({
        status: 'Ready for Dispatch',
        shipping_label_unlocked: true,
        video_rejection_note: '',
        tracking_number: awb,
      })
      .eq('sub_order_id', subOrderId);

    if (error && isMissingColumnOrSchemaError(error)) {
      const retry = await supabase
        .from('sub_orders')
        .update({
          status: 'Ready for Dispatch',
          tracking_number: awb,
        })
        .eq('sub_order_id', subOrderId);
      error = retry.error;
    }

    writeLocalSubOrderOverride(subOrderId, {
      status: 'Ready for Dispatch',
      shippingLabelUnlocked: true,
      videoRejectionNote: undefined,
      awbNumber: awb,
    });

    if (error) {
      throw new Error('Could not approve packing video.');
    }
    await this.syncParentMasterOrderStatus(masterOrderId);
    triggerLiveRefresh();
  },

  async rejectSubOrderVideo(
    masterOrderId: string,
    subOrderId: string,
    rejectionNote: string
  ): Promise<void> {
    const note =
      rejectionNote.trim() ||
      'Please re-upload a clear packing video showing all items and box seal.';

    let { error } = await supabase
      .from('sub_orders')
      .update({
        status: 'Video Rejected',
        shipping_label_unlocked: false,
        video_rejection_note: note,
      })
      .eq('sub_order_id', subOrderId);

    if (error && isMissingColumnOrSchemaError(error)) {
      const retry = await supabase
        .from('sub_orders')
        .update({
          status: 'Video Rejected',
        })
        .eq('sub_order_id', subOrderId);
      error = retry.error;
    }

    writeLocalSubOrderOverride(subOrderId, {
      status: 'Video Rejected',
      shippingLabelUnlocked: false,
      videoRejectionNote: note,
    });

    if (error) {
      throw new Error('Could not reject packing video.');
    }
    await this.syncParentMasterOrderStatus(masterOrderId);
    triggerLiveRefresh();
  },

  async toggleSubOrderClaimHold(
    _masterOrderId: string,
    subOrderId: string,
    holdForClaim: boolean
  ): Promise<void> {
    const { error } = await supabase
      .from('sub_orders')
      .update({
        hold_video_for_claim: holdForClaim,
      })
      .eq('sub_order_id', subOrderId);

    if (error && !isMissingColumnOrSchemaError(error)) {
      throw new Error('Could not update claim hold status.');
    }
    writeLocalSubOrderOverride(subOrderId, {
      holdVideoForClaim: holdForClaim,
    });
    triggerLiveRefresh();
  },

  async updateSubOrderStatus(
    masterOrderId: string,
    subOrderId: string,
    nextStatus: SubOrderStatus,
    rtoReason?: string,
    cancelledBy?: 'vendor' | 'admin' | 'buyer'
  ): Promise<void> {
    const opLockKey = `status:${subOrderId}:${nextStatus}`;
    if (inFlightSubOrderOps.has(opLockKey)) {
      throw new Error('Order status update is already in progress. Please wait.');
    }
    inFlightSubOrderOps.add(opLockKey);
    try {
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status: nextStatus,
    };
    if (nextStatus === 'Delivered') {
      patch.delivered_at = nowIso;
    }
    if (rtoReason !== undefined) {
      patch.rto_reason = rtoReason.trim();
      if (nextStatus === 'Cancelled') {
        patch.cancellation_reason = rtoReason.trim();
      }
    }

    // Auto-generate sequential GST RTO Debit Note (HH-DN/{VENDOR_CODE}/2627/xxxxx) ONLY when status becomes RTO Delivered.
    // Auto-generate sequential OCN (OCN/2627/xxxxx) ONLY when status becomes Cancelled BEFORE any GST Tax Invoice exists.
    // Idempotent guard: NEVER regenerate or overwrite an existing debit_note_number or ocn_number.
    let assignedDebitNoteNo: string | undefined;
    let assignedDebitNoteDate: string | undefined;
    let assignedOcnNo: string | undefined;
    let assignedOcnDate: string | undefined;
    let updatedSnapForOcn: Record<string, unknown> | undefined;
    let subHasIssuedInvoice = false;

    let { data: currentSubRow, error: currentSubErr } = await supabase
      .from('sub_orders')
      .select(
        'debit_note_number, debit_note_date, ocn_number, ocn_date, vendor_code, buyer_invoice_no, vendor_invoice_no, invoice_number, invoice_snapshot'
      )
      .eq('sub_order_id', subOrderId)
      .maybeSingle();

    if (currentSubErr && isMissingColumnOrSchemaError(currentSubErr)) {
      const retryFetch = await supabase
        .from('sub_orders')
        .select('*')
        .eq('sub_order_id', subOrderId)
        .maybeSingle();
      currentSubRow = retryFetch.data as typeof currentSubRow;
      currentSubErr = retryFetch.error;
    }

    const currentObj =
      !currentSubErr && currentSubRow
        ? (currentSubRow as Record<string, unknown>)
        : null;
    const currentSnap =
      currentObj?.invoice_snapshot &&
      typeof currentObj.invoice_snapshot === 'object'
        ? (currentObj.invoice_snapshot as Record<string, unknown>)
        : null;
    const localOv = readLocalSubOrderOverrides()[subOrderId];

    subHasIssuedInvoice = Boolean(
      String(
        currentObj?.buyer_invoice_no ||
          currentObj?.vendor_invoice_no ||
          currentObj?.invoice_number ||
          currentSnap?.buyerInvoiceNo ||
          currentSnap?.vendorInvoiceNo ||
          currentSnap?.invoiceNumber ||
          localOv?.buyerInvoiceNo ||
          localOv?.vendorInvoiceNo ||
          localOv?.invoiceNumber ||
          currentObj?.debit_note_number ||
          localOv?.debitNoteNumber ||
          ''
      ).trim()
    );

    if (isRtoDeliveredStatus(nextStatus)) {
      const existingDn = String(
        currentObj?.debit_note_number ||
          (typeof currentSnap?.debitNoteNumber === 'string'
            ? currentSnap.debitNoteNumber
            : '') ||
          ''
      ).trim();

      if (existingDn) {
        assignedDebitNoteNo = existingDn;
        assignedDebitNoteDate =
          String(
            currentObj?.debit_note_date ||
              (typeof currentSnap?.debitNoteDate === 'string'
                ? currentSnap.debitNoteDate
                : '') ||
              nowIso
          ) || nowIso;
      } else {
        const snapVendorDetails =
          currentSnap?.vendorDetails &&
          typeof currentSnap.vendorDetails === 'object'
            ? (currentSnap.vendorDetails as Record<string, unknown>)
            : null;
        const subIdVendorMatch = subOrderId.match(/-(V\d+)$/i);
        const resolvedVendorCode = (
          String(
            currentObj?.vendor_code ||
              snapVendorDetails?.vendorCode ||
              subIdVendorMatch?.[1] ||
              'V001'
          )
            .trim()
            .toUpperCase() || 'V001'
        );

        const maxDnSeq = await getMaxDebitNoteSequenceForVendor(
          resolvedVendorCode,
          nowIso
        );
        assignedDebitNoteNo = formatRtoDebitNoteNumber(
          maxDnSeq + 1,
          nowIso,
          resolvedVendorCode
        );
        assignedDebitNoteDate = nowIso;
      }

      patch.debit_note_number = assignedDebitNoteNo;
      patch.debit_note_date = assignedDebitNoteDate;
    }

    // Pre-Invoice Cancellation -> Auto-generate sequential OCN (OCN/2627/00001)
    // Strictly ONLY when ZERO GST Tax Invoice / Debit Note exists on this sub-order.
    const resolvedCancelledBy: 'vendor' | 'admin' | 'buyer' =
      cancelledBy || 'vendor';
    if (nextStatus === 'Cancelled' && !subHasIssuedInvoice && !assignedDebitNoteNo) {
      const existingOcn = String(
        currentObj?.ocn_number ||
          (typeof currentSnap?.ocnNumber === 'string'
            ? currentSnap.ocnNumber
            : '') ||
          ''
      ).trim();

      if (existingOcn) {
        assignedOcnNo = existingOcn;
        assignedOcnDate =
          String(
            currentObj?.ocn_date ||
              (typeof currentSnap?.ocnDate === 'string'
                ? currentSnap.ocnDate
                : '') ||
              nowIso
          ) || nowIso;
      } else {
        const maxOcnSeq = await getMaxOcnSequence(nowIso);
        assignedOcnNo = formatOcnNumber(maxOcnSeq + 1, nowIso);
        assignedOcnDate = nowIso;
      }

      const resolvedReason =
        rtoReason?.trim() ||
        (resolvedCancelledBy === 'vendor'
          ? 'Cancelled by Seller (Before Invoicing)'
          : 'Cancelled before invoicing');

      updatedSnapForOcn = {
        ...(currentSnap || {}),
        invoiceNumber: '',
        ocnNumber: assignedOcnNo,
        ocnDate: assignedOcnDate,
        cancelledBy: resolvedCancelledBy,
        cancellationReason: resolvedReason,
      };
      patch.ocn_number = assignedOcnNo;
      patch.ocn_date = assignedOcnDate;
      patch.cancellation_reason = resolvedReason;
      patch.invoice_snapshot = updatedSnapForOcn;
    }

    if (isZeroCommissionStatus(nextStatus)) {
      patch.admin_commission_amount = 0;
      // Double-Entry Accounting: NEVER zero out vendor_net_payout on invoiced sub-orders (adjusted separately via Debit Note)
      if (!subHasIssuedInvoice && !assignedDebitNoteNo) {
        patch.vendor_net_payout = 0;
      }
    } else {
      // Restore commission amounts if moving back from RTO/Cancelled to an active status
      const { data: existingSub } = await supabase
        .from('sub_orders')
        .select('items, subtotal, grand_total, commission_rate')
        .eq('sub_order_id', subOrderId)
        .maybeSingle();
      if (existingSub) {
        const subObj = existingSub as {
          items?: OrderItem[];
          subtotal?: number;
          grand_total?: number;
          commission_rate?: number;
        };
        const rawItems = Array.isArray(subObj.items) ? subObj.items : [];
        const vendorSum = rawItems.reduce((acc, it) => {
          const q = Math.max(1, Number(it.qty ?? it.quantity ?? 1));
          const vp = Number(
            it.vendorPrice ?? it.vendor_price ?? it.unitPrice ?? it.price ?? 0
          );
          return acc + vp * q;
        }, 0);
        const baseForComm =
          vendorSum > 0
            ? vendorSum
            : Number(subObj.subtotal || subObj.grand_total || 0);
        const cr = Number(subObj.commission_rate ?? 10);
        const commAmt = roundCurrency((baseForComm * cr) / 100);
        patch.admin_commission_amount = commAmt;
        patch.vendor_net_payout = roundCurrency(
          Math.max(0, baseForComm - commAmt)
        );
      }
    }

    let { error } = await supabase
      .from('sub_orders')
      .update(patch)
      .eq('sub_order_id', subOrderId);

    if (error && isMissingColumnOrSchemaError(error)) {
      const minimalPatch: Record<string, unknown> = { status: nextStatus };
      if (nextStatus === 'Delivered') {
        minimalPatch.delivered_at = nowIso;
      }
      if (updatedSnapForOcn) {
        minimalPatch.invoice_snapshot = updatedSnapForOcn;
      }
      const retry = await supabase
        .from('sub_orders')
        .update(minimalPatch)
        .eq('sub_order_id', subOrderId);
      error = retry.error;
      if (error && isMissingColumnOrSchemaError(error)) {
        const retry2 = await supabase
          .from('sub_orders')
          .update({ status: nextStatus })
          .eq('sub_order_id', subOrderId);
        error = retry2.error;
      }
    }

    writeLocalSubOrderOverride(subOrderId, {
      status: nextStatus,
      ...(nextStatus === 'Delivered' ? { deliveredAt: nowIso } : {}),
      ...(rtoReason !== undefined
        ? {
            rtoReason: rtoReason.trim(),
            ...(nextStatus === 'Cancelled'
              ? { cancellationReason: rtoReason.trim() }
              : {}),
          }
        : {}),
      ...(assignedDebitNoteNo
        ? {
            debitNoteNumber: assignedDebitNoteNo,
            debitNoteDate: assignedDebitNoteDate,
          }
        : {}),
      ...(assignedOcnNo
        ? {
            ocnNumber: assignedOcnNo,
            ocnDate: assignedOcnDate,
            cancelledBy: resolvedCancelledBy,
            cancellationReason:
              rtoReason?.trim() ||
              (resolvedCancelledBy === 'vendor'
                ? 'Cancelled by Seller (Before Invoicing)'
                : 'Cancelled before invoicing'),
          }
        : {}),
      ...(isZeroCommissionStatus(nextStatus)
        ? {
            adminCommissionAmount: 0,
            ...(!subHasIssuedInvoice && !assignedDebitNoteNo
              ? { vendorNetPayout: 0 }
              : {}),
          }
        : {}),
    });

    if (error) {
      throw new Error('Could not update sub-order status.');
    }
    await this.syncParentMasterOrderStatus(masterOrderId);
    triggerLiveRefresh();
    } finally {
      inFlightSubOrderOps.delete(opLockKey);
    }
  },

  /**
   * Buyer Pre-Dispatch Sub-Order Cancellation:
   * - STRICTLY rejects cancellation if latest live Supabase status is Dispatched / In Transit / Out for Delivery / Delivered / RTO / Cancelled.
   * - Case A (Before AWB / Tax Invoice generated): Marks Cancelled with ZERO Tax Invoice & ZERO Debit Note.
   * - Case B (After AWB / Tax Invoice generated, BEFORE Dispatch): Marks Cancelled, zeroes vendor payout/commission,
   *   and auto-generates live MAX + 1 GST Debit Note (HH-DN/2627/xxxxx) referencing original invoice.
   */
  async cancelSubOrderByBuyer(params: {
    masterOrderId: string;
    subOrderId: string;
    reason?: string;
  }): Promise<{
    status: SubOrderStatus;
    cancellationReason: string;
    hadIssuedInvoice: boolean;
    debitNoteNumber?: string;
    debitNoteDate?: string;
    ocnNumber?: string;
    ocnDate?: string;
  }> {
    const { masterOrderId, subOrderId, reason } = params;
    const opLockKey = `cancel:${subOrderId}`;
    if (inFlightSubOrderOps.has(opLockKey)) {
      throw new Error('Cancellation is already in progress for this shipment. Please wait.');
    }
    inFlightSubOrderOps.add(opLockKey);
    try {
    const nowIso = new Date().toISOString();

    const { data: liveRow, error: fetchErr } = await supabase
      .from('sub_orders')
      .select('*')
      .eq('sub_order_id', subOrderId)
      .maybeSingle();

    if (fetchErr || !liveRow) {
      throw new Error('Could not locate this shipment. Please refresh and try again.');
    }

    const rowObj = liveRow as Record<string, unknown>;
    const liveStatus = String(rowObj.status || 'New Order').trim();
    if (liveStatus === 'Cancelled') {
      throw new Error('This shipment is already cancelled.');
    }
    if (!isSubOrderCancellableByBuyer(liveStatus)) {
      throw new Error(
        'Cancellation unavailable — this shipment has already been dispatched.'
      );
    }

    const rawSnap =
      rowObj.invoice_snapshot && typeof rowObj.invoice_snapshot === 'object'
        ? (rowObj.invoice_snapshot as Record<string, unknown>)
        : null;
    const localOv = readLocalSubOrderOverrides()[subOrderId];

    const liveBuyerInv = String(
      rowObj.buyer_invoice_no ||
        rowObj.invoice_number ||
        rawSnap?.buyerInvoiceNo ||
        rawSnap?.invoiceNumber ||
        localOv?.buyerInvoiceNo ||
        localOv?.invoiceNumber ||
        ''
    ).trim();
    const liveVendorInv = String(
      rowObj.vendor_invoice_no ||
        rawSnap?.vendorInvoiceNo ||
        localOv?.vendorInvoiceNo ||
        ''
    ).trim();

    const hadIssuedInvoice = Boolean(liveBuyerInv || liveVendorInv);
    const trimmedReason = String(reason || '').trim();
    const cancellationReason = hadIssuedInvoice
      ? trimmedReason
        ? `Order Cancelled by Buyer (Before Dispatch) — ${trimmedReason}`
        : 'Order Cancelled by Buyer (Before Dispatch)'
      : trimmedReason
      ? `Cancelled by Buyer — ${trimmedReason}`
      : 'Cancelled by Buyer (Before Dispatch)';

    let assignedDebitNoteNo: string | undefined;
    let assignedDebitNoteDate: string | undefined;
    let assignedOcnNo: string | undefined;
    let assignedOcnDate: string | undefined;

    if (hadIssuedInvoice) {
      const existingDn = String(
        rowObj.debit_note_number ||
          (typeof rawSnap?.debitNoteNumber === 'string'
            ? rawSnap.debitNoteNumber
            : '') ||
          ''
      ).trim();

      if (existingDn) {
        assignedDebitNoteNo = existingDn;
        assignedDebitNoteDate =
          String(
            rowObj.debit_note_date ||
              (typeof rawSnap?.debitNoteDate === 'string'
                ? rawSnap.debitNoteDate
                : '') ||
              nowIso
          ) || nowIso;
      } else {
        const snapVendorDetails =
          rawSnap?.vendorDetails && typeof rawSnap.vendorDetails === 'object'
            ? (rawSnap.vendorDetails as Record<string, unknown>)
            : null;
        const subIdVendorMatch = subOrderId.match(/-(V\d+)$/i);
        const resolvedVendorCode = (
          String(
            rowObj.vendor_code ||
              snapVendorDetails?.vendorCode ||
              subIdVendorMatch?.[1] ||
              'V001'
          )
            .trim()
            .toUpperCase() || 'V001'
        );

        const maxDnSeq = await getMaxDebitNoteSequenceForVendor(
          resolvedVendorCode,
          nowIso
        );
        assignedDebitNoteNo = formatRtoDebitNoteNumber(
          maxDnSeq + 1,
          nowIso,
          resolvedVendorCode
        );
        assignedDebitNoteDate = nowIso;
      }
    } else {
      // Case A: Cancelled BEFORE any GST Tax Invoice / AWB -> Generate OCN (OCN/2627/00001...)
      const existingOcn = String(
        rowObj.ocn_number ||
          (typeof rawSnap?.ocnNumber === 'string' ? rawSnap.ocnNumber : '') ||
          ''
      ).trim();

      if (existingOcn) {
        assignedOcnNo = existingOcn;
        assignedOcnDate =
          String(
            rowObj.ocn_date ||
              (typeof rawSnap?.ocnDate === 'string' ? rawSnap.ocnDate : '') ||
              nowIso
          ) || nowIso;
      } else {
        const maxOcnSeq = await getMaxOcnSequence(nowIso);
        assignedOcnNo = formatOcnNumber(maxOcnSeq + 1, nowIso);
        assignedOcnDate = nowIso;
      }
    }

    const updatedSnapObj: Record<string, unknown> = hadIssuedInvoice
      ? {
          ...(rawSnap || {}),
          cancellationReason,
          cancelledBy: 'buyer',
          cancelledAt: nowIso,
          ...(assignedDebitNoteNo
            ? {
                debitNoteNumber: assignedDebitNoteNo,
                debitNoteDate: assignedDebitNoteDate,
              }
            : {}),
        }
      : {
          ...(rawSnap || {}),
          invoiceNumber: '',
          cancellationReason,
          cancelledBy: 'buyer',
          cancelledAt: nowIso,
          ...(assignedOcnNo
            ? {
                ocnNumber: assignedOcnNo,
                ocnDate: assignedOcnDate,
              }
            : {}),
        };

    // Double-Entry Accounting: keep original vendor_net_payout intact on invoiced orders (adjusted separately via Debit Note)
    const fullPatch: Record<string, unknown> = {
      status: 'Cancelled' as SubOrderStatus,
      cancellation_reason: cancellationReason,
      admin_commission_amount: 0,
      ...(hadIssuedInvoice ? {} : { vendor_net_payout: 0 }),
      invoice_snapshot: updatedSnapObj,
    };
    if (assignedDebitNoteNo) {
      fullPatch.debit_note_number = assignedDebitNoteNo;
      fullPatch.debit_note_date = assignedDebitNoteDate;
    }
    if (assignedOcnNo) {
      fullPatch.ocn_number = assignedOcnNo;
      fullPatch.ocn_date = assignedOcnDate;
    }

    let { error: updateErr } = await supabase
      .from('sub_orders')
      .update(fullPatch)
      .eq('sub_order_id', subOrderId);

    if (updateErr && isMissingColumnOrSchemaError(updateErr)) {
      const fallbackPatch: Record<string, unknown> = {
        status: 'Cancelled' as SubOrderStatus,
        invoice_snapshot: updatedSnapObj,
      };
      const retry1 = await supabase
        .from('sub_orders')
        .update(fallbackPatch)
        .eq('sub_order_id', subOrderId);
      updateErr = retry1.error;

      if (updateErr && isMissingColumnOrSchemaError(updateErr)) {
        const retry2 = await supabase
          .from('sub_orders')
          .update({ status: 'Cancelled' as SubOrderStatus })
          .eq('sub_order_id', subOrderId);
        updateErr = retry2.error;
      }
    }

    if (updateErr) {
      throw new Error('Could not cancel order right now. Please try again.');
    }

    writeLocalSubOrderOverride(subOrderId, {
      status: 'Cancelled',
      cancellationReason,
      cancelledBy: 'buyer',
      adminCommissionAmount: 0,
      ...(hadIssuedInvoice ? {} : { vendorNetPayout: 0 }),
      ...(assignedDebitNoteNo
        ? {
            debitNoteNumber: assignedDebitNoteNo,
            debitNoteDate: assignedDebitNoteDate,
          }
        : {}),
      ...(assignedOcnNo
        ? {
            ocnNumber: assignedOcnNo,
            ocnDate: assignedOcnDate,
          }
        : {}),
    });

    await this.syncParentMasterOrderStatus(masterOrderId);
    triggerLiveRefresh();

    return {
      status: 'Cancelled',
      cancellationReason,
      hadIssuedInvoice,
      debitNoteNumber: assignedDebitNoteNo,
      debitNoteDate: assignedDebitNoteDate,
      ocnNumber: assignedOcnNo,
      ocnDate: assignedOcnDate,
    };
    } finally {
      inFlightSubOrderOps.delete(opLockKey);
    }
  },

  async restockRtoSubOrder(
    masterOrderId: string,
    subOrderId: string
  ): Promise<{ restockedUnits: number; alreadyRestocked: boolean }> {
    const { data: subRow, error: fetchErr } = await supabase
      .from('sub_orders')
      .select('*')
      .eq('sub_order_id', subOrderId)
      .maybeSingle();

    if (fetchErr || !subRow) {
      throw new Error('Could not locate sub-order for restocking.');
    }

    const rowObj = subRow as Record<string, unknown>;
    if (Boolean(rowObj.is_restocked)) {
      return { restockedUnits: 0, alreadyRestocked: true };
    }

    const items = Array.isArray(rowObj.items)
      ? (rowObj.items as OrderItem[])
      : [];
    let restockedUnits = 0;

    for (const item of items) {
      const qtyToAdd = Math.max(0, Number(item.qty ?? item.quantity ?? 0));
      if (!item.productId || qtyToAdd <= 0) continue;

      const { data: prodRow } = await supabase
        .from('products')
        .select('*')
        .eq('id', item.productId)
        .maybeSingle();

      if (!prodRow) continue;

      const rawVariants: StoredVariantRecord[] = Array.isArray(
        (prodRow as { variants?: unknown }).variants
      )
        ? ((prodRow as { variants: StoredVariantRecord[] }).variants)
        : [];

      if (rawVariants.length === 0) continue;

      let matchedIndex = rawVariants.findIndex(
        (v) =>
          (item.variantId && v.id === item.variantId) ||
          (item.sku && v.sku === item.sku) ||
          (item.variantLabel && v.label === item.variantLabel)
      );
      if (matchedIndex === -1) matchedIndex = 0;

      const updatedVariants = rawVariants.map((v, idx) =>
        idx === matchedIndex
          ? { ...v, stock: Math.max(0, Number(v.stock || 0)) + qtyToAdd }
          : v
      );

      await supabase
        .from('products')
        .update({ variants: updatedVariants })
        .eq('id', item.productId);

      restockedUnits += qtyToAdd;
    }

    const { error: markErr } = await supabase
      .from('sub_orders')
      .update({ is_restocked: true })
      .eq('sub_order_id', subOrderId);

    if (markErr && !isMissingColumnOrSchemaError(markErr)) {
      throw new Error('Inventory updated, but could not mark restocked flag.');
    }

    // Also update master order is_restocked if all sub-orders are now restocked
    const { data: siblings } = await supabase
      .from('sub_orders')
      .select('is_restocked')
      .eq('master_order_id', masterOrderId);

    if (
      Array.isArray(siblings) &&
      siblings.length > 0 &&
      siblings.every((s) => Boolean((s as { is_restocked?: boolean }).is_restocked))
    ) {
      await supabase
        .from('master_orders')
        .update({ is_restocked: true })
        .eq('master_order_id', masterOrderId);
    }

    triggerLiveRefresh();
    return { restockedUnits, alreadyRestocked: false };
  },

  async restockRtoMasterOrder(
    masterOrderId: string
  ): Promise<{ restockedUnits: number; alreadyRestocked: boolean }> {
    const { data: subRows } = await supabase
      .from('sub_orders')
      .select('sub_order_id, is_restocked')
      .eq('master_order_id', masterOrderId);

    if (!Array.isArray(subRows) || subRows.length === 0) {
      return { restockedUnits: 0, alreadyRestocked: true };
    }

    let totalUnits = 0;
    let anyRestocked = false;
    for (const sr of subRows) {
      const subId = String((sr as { sub_order_id?: string }).sub_order_id || '');
      if (!subId || Boolean((sr as { is_restocked?: boolean }).is_restocked)) {
        continue;
      }
      const res = await this.restockRtoSubOrder(masterOrderId, subId);
      totalUnits += res.restockedUnits;
      if (!res.alreadyRestocked) anyRestocked = true;
    }

    await supabase
      .from('master_orders')
      .update({ is_restocked: true })
      .eq('master_order_id', masterOrderId);

    triggerLiveRefresh();
    return { restockedUnits: totalUnits, alreadyRestocked: !anyRestocked };
  },

  // --- VENDOR PAYOUTS LEDGER (`vendor_payouts`) ---
  async recordVendorPayout(input: {
    vendorId: string;
    vendorCode: string;
    vendorName: string;
    amount: number;
    paymentMode: VendorPayoutMode;
    transactionRef: string;
    payoutDate: string;
    notes?: string;
  }): Promise<VendorPayout> {
    const payload = {
      vendor_id: input.vendorId,
      vendor_code: input.vendorCode,
      vendor_name: input.vendorName,
      amount: roundCurrency(input.amount),
      payment_mode: input.paymentMode,
      transaction_ref: input.transactionRef.trim(),
      payout_date: input.payoutDate || new Date().toISOString().slice(0, 10),
      notes: (input.notes || '').trim(),
    };

    const { data, error } = await supabase
      .from('vendor_payouts')
      .insert(payload)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(
        'Could not record payout settlement. Please verify payout ledger setup.'
      );
    }

    triggerLiveRefresh();
    return mapVendorPayoutRow(data as Record<string, unknown>);
  },

  async updateVendorOrderItemsStatus(
    order: Order,
    vendorId: string,
    nextItemStatus: VendorItemStatus
  ): Promise<void> {
    const matchingSub = (order.subOrders || []).find(
      (s) => s.vendorId === vendorId
    );
    if (!matchingSub) return;

    const updatedItems = matchingSub.items.map((item) => ({
      ...item,
      vendorItemStatus: nextItemStatus,
    }));

    await supabase
      .from('sub_orders')
      .update({ items: updatedItems })
      .eq('sub_order_id', matchingSub.subOrderId);

    triggerLiveRefresh();
  },

  /**
   * Triggers cleanup of expired packing videos for delivered sub-orders
   * older than `video_auto_delete_days` where `hold_video_for_claim = false`.
   */
  async cleanExpiredPackingVideosNow(): Promise<{
    cleanedCount: number;
    retentionDays: number;
  }> {
    // 1. Try calling the server/Vercel cleanup route first (which also invokes signed video destroy)
    try {
      const resp = await fetch('/api/cleanup-videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (resp.ok) {
        const result = (await resp.json()) as {
          cleanedCount?: number;
          retentionDays?: number;
        };
        triggerLiveRefresh();
        return {
          cleanedCount: Number(result.cleanedCount || 0),
          retentionDays: Number(result.retentionDays || 15),
        };
      }
    } catch {
      // Fallback to direct database cleanup below when running in static preview
    }

    // 2. Direct database fallback check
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

    const { data: candidates } = await supabase
      .from('sub_orders')
      .select('id, sub_order_id, delivered_at, packing_video_public_id, packing_video_url')
      .eq('status', 'Delivered')
      .eq('hold_video_for_claim', false)
      .eq('video_auto_cleaned', false);

    const expiredIds: string[] = [];
    if (Array.isArray(candidates)) {
      candidates.forEach((row) => {
        const r = row as {
          id?: string;
          delivered_at?: string;
          packing_video_public_id?: string;
          packing_video_url?: string;
        };
        if (!r.id || (!r.packing_video_public_id && !r.packing_video_url)) return;
        if (!r.delivered_at) return;
        const deliveredTime = new Date(r.delivered_at).getTime();
        if (!Number.isNaN(deliveredTime) && deliveredTime <= cutoffMs) {
          expiredIds.push(r.id);
        }
      });
    }

    if (expiredIds.length > 0) {
      await supabase
        .from('sub_orders')
        .update({
          packing_video_url: '',
          packing_video_public_id: '',
          video_auto_cleaned: true,
        })
        .in('id', expiredIds);
    }

    triggerLiveRefresh();
    return {
      cleanedCount: expiredIds.length,
      retentionDays,
    };
  },

  // --- GLOBAL STORE & THEME SETTINGS (`app_settings` row id = 1) ---
  async saveStoreSettings(settings: StoreSettings): Promise<void> {
    const nextTheme: ThemeSettings = {
      ...INITIAL_THEME_SETTINGS,
      ...(settings.themeSettings || {}),
      brandName:
        settings.themeSettings?.brandName ||
        settings.storeName ||
        INITIAL_THEME_SETTINGS.brandName,
      contactPhone:
        settings.themeSettings?.contactPhone ||
        settings.displayPhone ||
        settings.supportPhone ||
        INITIAL_THEME_SETTINGS.contactPhone,
    };

    const merged: StoreSettings = {
      ...settings,
      storeName: nextTheme.brandName,
      supportPhone: nextTheme.contactPhone,
      displayPhone: nextTheme.contactPhone,
      enableGST: Boolean(
        settings.gstSettings?.enableGst ?? settings.enableGST
      ),
      gstPercent:
        settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18,
      themeSettings: nextTheme,
    };

    if (merged.integrationSettings) {
      writeLocalIntegrationSettings(merged.integrationSettings);
    }
    writeLocalCompanyBillingMeta({
      legalName: merged.legalName,
      companyCin: merged.companyCin,
      companyStateName: merged.companyStateName,
      companyStateCode: merged.companyStateCode,
      allowVendorPrintBuyerInvoice: merged.allowVendorPrintBuyerInvoice,
    });

    const rowPayload = mapStoreSettingsToAppSettingsRow(merged);
    let { error } = await supabase
      .from('app_settings')
      .upsert(rowPayload, { onConflict: 'id' });

    if (error && isMissingColumnOrSchemaError(error)) {
      const {
        enable_packaging_video: _epv,
        integration_settings: _is,
        legal_name: _ln,
        cin: _cin,
        state_name: _sn,
        state_code: _sc,
        allow_vendor_print_buyer_invoice: _avp,
        ...step1Row
      } = rowPayload;
      const retry1 = await supabase
        .from('app_settings')
        .upsert(step1Row, { onConflict: 'id' });
      error = retry1.error;

      if (error && isMissingColumnOrSchemaError(error)) {
        const {
          default_commission_percent: _dc,
          category_commissions: _cc,
          platform_support_phone: _psp,
          platform_address: _pa,
          default_dispatch_mode: _ddm,
          platform_email: _pe,
          ...fallbackRow
        } = step1Row;
        const retry2 = await supabase
          .from('app_settings')
          .upsert(fallbackRow, { onConflict: 'id' });
        error = retry2.error;
      }
    }

    if (error) {
      throw new Error('Could not save platform settings.');
    }
    triggerLiveRefresh();
  },

  async saveCourierPartner(partner: {
    id?: string;
    name: string;
    code: string;
    logoUrl: string;
    isActive?: boolean;
  }): Promise<CourierPartner> {
    const cleanName = partner.name.trim();
    const cleanCode = (
      normalizeCourierKey(partner.code) ||
      normalizeCourierKey(cleanName) ||
      'courier'
    );
    const cleanLogo = partner.logoUrl.trim();
    const isActive = partner.isActive !== false;

    const dbPayload: Record<string, unknown> = {
      name: cleanName,
      code: cleanCode,
      logo_url: cleanLogo,
      is_active: isActive,
    };
    if (partner.id && isUuid(partner.id)) {
      dbPayload.id = partner.id;
    }

    const { data, error } = await supabase
      .from('courier_partners')
      .upsert(dbPayload, { onConflict: 'code' })
      .select('*')
      .single();

    if (error || !data) {
      // Graceful local persistence fallback if courier_partners SQL table hasn't been created yet
      const current = readLocalCourierPartners();
      const nextPartner: CourierPartner = {
        id: partner.id || `cp-${cleanCode}-${Date.now()}`,
        name: cleanName,
        code: cleanCode,
        logoUrl: cleanLogo,
        isActive,
        createdAt: new Date().toISOString(),
      };
      const existingIdx = current.findIndex(
        (c) =>
          (partner.id && c.id === partner.id) ||
          normalizeCourierKey(c.code) === cleanCode
      );
      const updated =
        existingIdx >= 0
          ? current.map((c, idx) => (idx === existingIdx ? nextPartner : c))
          : [...current, nextPartner];
      writeLocalCourierPartners(updated);
      triggerLiveRefresh();
      return nextPartner;
    }

    const mapped = mapCourierPartnerRow(data as Record<string, unknown>);
    triggerLiveRefresh();
    return mapped;
  },

  async deleteCourierPartner(partnerId: string): Promise<void> {
    if (isUuid(partnerId)) {
      await supabase.from('courier_partners').delete().eq('id', partnerId);
    }
    const current = readLocalCourierPartners().filter((c) => c.id !== partnerId);
    writeLocalCourierPartners(current);
    triggerLiveRefresh();
  },

  async updateSubOrderBoxCount(params: {
    masterOrderId: string;
    subOrderId: string;
    numBoxes: number;
  }): Promise<void> {
    const safeBoxes = Math.max(1, Math.min(999, Math.round(params.numBoxes) || 1));
    const { error } = await supabase
      .from('sub_orders')
      .update({ num_boxes: safeBoxes })
      .eq('sub_order_id', params.subOrderId);
    if (error && !isMissingColumnOrSchemaError(error)) {
      throw new Error('Could not update number of boxes.');
    }
    await supabase
      .from('master_orders')
      .update({ num_boxes: safeBoxes })
      .eq('master_order_id', params.masterOrderId);
    triggerLiveRefresh();
  },

  async updateOrderCourierDetails(params: {
    masterOrderId: string;
    subOrderId?: string;
    courierCode?: string;
    courierName: string;
    courierLogoUrl?: string;
    awbNumber: string;
    routingCode?: string;
    numBoxes?: number;
  }): Promise<void> {
    const resolved = resolveCourierBranding(
      {
        courierCode: params.courierCode,
        courierName: params.courierName,
        courierLogoUrl: params.courierLogoUrl,
      },
      readLocalCourierPartners()
    );
    const cleanCourier = params.courierName.trim() || resolved.courierName;
    const cleanCode =
      normalizeCourierKey(params.courierCode) ||
      resolved.courierCode ||
      normalizeCourierKey(cleanCourier);
    const cleanLogo = (params.courierLogoUrl || resolved.courierLogoUrl || '').trim();
    const cleanAwb = params.awbNumber.trim();
    const cleanRouting = (params.routingCode || '').trim().toUpperCase();
    const safeBoxes =
      typeof params.numBoxes === 'number' && !Number.isNaN(params.numBoxes)
        ? Math.max(1, Math.min(999, Math.round(params.numBoxes)))
        : undefined;

    const buildSubPatch = (): Record<string, unknown> => {
      const p: Record<string, unknown> = {
        courier_code: cleanCode,
        courier_name: cleanCourier,
        courier_logo_url: cleanLogo,
        tracking_number: cleanAwb,
        awb_number: cleanAwb,
      };
      if (cleanRouting) p.routing_code = cleanRouting;
      if (safeBoxes !== undefined) p.num_boxes = safeBoxes;
      return p;
    };

    const subPatch = buildSubPatch();

    // Update target sub_order(s)
    if (params.subOrderId) {
      let { error } = await supabase
        .from('sub_orders')
        .update(subPatch)
        .eq('sub_order_id', params.subOrderId);

      if (error && isMissingColumnOrSchemaError(error)) {
        const {
          courier_code: _cc,
          routing_code: _rc,
          awb_number: _awb,
          courier_logo_url: _cl,
          num_boxes: _nb,
          ...fallbackSub
        } = subPatch;
        const retry = await supabase
          .from('sub_orders')
          .update(fallbackSub)
          .eq('sub_order_id', params.subOrderId);
        error = retry.error;
      }
      if (error) {
        throw new Error('Could not update courier and AWB details.');
      }
    } else {
      let { error } = await supabase
        .from('sub_orders')
        .update(subPatch)
        .eq('master_order_id', params.masterOrderId);

      if (error && isMissingColumnOrSchemaError(error)) {
        const {
          courier_code: _cc,
          routing_code: _rc,
          awb_number: _awb,
          courier_logo_url: _cl,
          num_boxes: _nb,
          ...fallbackSub
        } = subPatch;
        const retry = await supabase
          .from('sub_orders')
          .update(fallbackSub)
          .eq('master_order_id', params.masterOrderId);
        error = retry.error;
      }
      if (error) {
        throw new Error('Could not update courier and AWB details.');
      }
    }

    // Best-effort sync to master_orders (safe if columns not yet migrated)
    const masterPatch: Record<string, unknown> = {
      courier_name: cleanCourier,
      courier_logo_url: cleanLogo,
      awb_number: cleanAwb,
    };
    if (safeBoxes !== undefined) masterPatch.num_boxes = safeBoxes;
    const { error: mErr } = await supabase
      .from('master_orders')
      .update(masterPatch)
      .eq('master_order_id', params.masterOrderId);
    if (mErr && isMissingColumnOrSchemaError(mErr)) {
      const {
        courier_logo_url: _mcl,
        num_boxes: _mnb,
        ...fallbackMaster
      } = masterPatch;
      await supabase
        .from('master_orders')
        .update(fallbackMaster)
        .eq('master_order_id', params.masterOrderId);
    }

    triggerLiveRefresh();
  },

  async saveThemeSettings(theme: ThemeSettings): Promise<void> {
    const { error } = await supabase
      .from('app_settings')
      .update({
        brand_name: theme.brandName || 'Hardware House',
        logo_url: theme.logoUrl || '',
        contact_phone: theme.contactPhone || '+91 7830831124',
        primary_color: theme.primaryColor || '#F97316',
        secondary_color: theme.secondaryColor || '#1E293B',
        accent_color: theme.accentColor || '#EA580C',
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);

    if (error) {
      throw new Error('Could not save brand theme settings.');
    }
    triggerLiveRefresh();
  },
};

/**
 * Computes which products are visible on the public Customer Storefront:
 * - isActive === true
 * - Product's vendor exists in live `vendors` with status === 'approved' (and isActive === true)
 * - ZERO fallback to dummy products when database is empty
 */
export function getStorefrontVisibleProducts(
  allProducts: Product[],
  vendors: Vendor[]
): Product[] {
  const vendorActiveMap = new Map<string, boolean>();
  vendors.forEach((v) => {
    const active = Boolean(v.isActive && v.status === 'approved');
    vendorActiveMap.set(v.id, active);
    vendorActiveMap.set(v.vendorId, active);
  });

  return allProducts.filter((p) => {
    if (!p.isActive) return false;
    if (p.approvalStatus !== 'approved') return false;
    return vendorActiveMap.get(p.vendorId) === true;
  });
}
