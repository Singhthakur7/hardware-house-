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
  ArtworkKey,
  CourierPartner,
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
  formatVendorInvoiceNumber,
} from './invoiceService';
import {
  isOrderItemAvailable,
  isZeroCommissionStatus,
  resolveEffectiveCommissionRate,
  roundCurrency,
} from './commissionService';
import { normalizeDispatchMode } from './dispatchPrivacyService';

export const DEFAULT_COURIER_PARTNERS: CourierPartner[] = [
  { id: 'cp-delhivery', name: 'Delhivery', code: 'DELHIVERY', logoUrl: '', isActive: true },
  { id: 'cp-shiprocket', name: 'Shiprocket', code: 'SHIPROCKET', logoUrl: '', isActive: true },
  { id: 'cp-bluedart', name: 'Blue Dart', code: 'BLUEDART', logoUrl: '', isActive: true },
  { id: 'cp-dtdc', name: 'DTDC', code: 'DTDC', logoUrl: '', isActive: true },
  { id: 'cp-xpressbees', name: 'Xpressbees', code: 'XPRESSBEES', logoUrl: '', isActive: true },
];

const LOCAL_COURIER_PARTNERS_KEY = 'hh_courier_partners_cache_v1';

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
  isRestocked?: boolean;
  invoiceSnapshot?: InvoiceSnapshot;
  stockConfirmed?: boolean;
  stockConfirmedAt?: string;
  cancellationReason?: string;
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

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(str?: string): boolean {
  return Boolean(str && UUID_REGEX.test(str));
}

const refreshSubscribers = new Set<() => void>();

function triggerLiveRefresh() {
  refreshSubscribers.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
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
  existingOrders: Array<{ orderId?: string; id?: string; master_order_id?: string }>
): string {
  let maxNum = 0;
  existingOrders.forEach((o) => {
    const idStr = o.master_order_id || o.orderId || o.id || '';
    const match = idStr.match(/^OD0*(\d+)$/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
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

export function normalizeVendor(
  raw: Partial<Vendor> & {
    id?: string;
    vendorId?: string;
    vendor_code?: string;
    shop_name?: string;
    owner_name?: string;
    whatsapp_number?: string;
    pickup_pincode?: string;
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
    approvalStatus: raw.approvalStatus || 'approved',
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

/**
 * Generates split VendorSubOrders from a master order's items using exact format:
 * `{MasterOrderID}-HH{4-digit split sequence}-{VendorCode}`
 * Example: `OD0001-HH0001-V001`, `OD0001-HH0002-V002`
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
  },
  settings: StoreSettings = INITIAL_SETTINGS,
  advanceUpiRef?: string,
  paymentMode?: string,
  paymentMethodChoice?: string,
  productsCatalog: Product[] = []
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
  let splitIndex = 1;
  const createdIso = createdAt || new Date().toISOString();
  const multiplier = Math.max(1, settings.advanceDeliveryMultiplier || 2);
  const fullPrepaid = isFullPrepaidPaymentMode(paymentMode);
  const invoicePaymentLabel = fullPrepaid
    ? paymentMethodChoice
      ? `Prepaid (${paymentMethodChoice})`
      : 'Prepaid — Full Amount Paid Online'
    : paymentMethodChoice
    ? `Partial COD (${paymentMethodChoice})`
    : 'Partial COD — 2× Delivery Advance Paid';

  vendorGroups.forEach((groupItems, vId) => {
    const vendorObj = vendors.find(
      (v) => v.vendorId === vId || v.id === vId
    );
    const vendorCode =
      groupItems[0]?.vendorCode ||
      vendorObj?.vendorCode ||
      resolveVendorCode(vId, vendors, splitIndex);
    const vendorName =
      groupItems[0]?.vendorName ||
      vendorObj?.shopName ||
      IN_HOUSE_VENDOR_NAME;
    const vendorAddress =
      vendorObj?.address || 'Hardware House B2B Hub, Dadri, Greater Noida';
    const vendorPickupPincode = vendorObj?.pickupPincode || '203207';
    const vendorPhone =
      vendorObj?.whatsappNumber || vendorObj?.phone || '917830831124';

    const splitSeq = `HH${String(splitIndex).padStart(4, '0')}`;
    const subOrderId = `${masterOrderId}-${splitSeq}-${vendorCode}`;
    const invoiceNumber = formatVendorInvoiceNumber(
      invoiceSequenceStart + (splitIndex - 1)
    );

    const subtotal = groupItems.reduce((s, i) => s + i.total, 0);
    const vendorSubtotal = groupItems.reduce((s, i) => {
      const qty = Math.max(1, Number(i.qty || i.quantity || 1));
      const vPrice = Number(
        i.vendorPrice ?? i.vendor_price ?? i.unitPrice ?? i.price ?? 0
      );
      return s + vPrice * qty;
    }, 0);
    const taxAmount = gstEnabled
      ? Math.round((subtotal * gstPercent) / 100)
      : 0;
    const deliveryCharge = Math.max(50, baseDeliveryChargePerVendor);
    const grandTotal = subtotal + taxAmount + deliveryCharge;
    const advanceAllocated = fullPrepaid
      ? grandTotal
      : Math.min(grandTotal, multiplier * deliveryCharge);
    const codBalanceToCollect = fullPrepaid
      ? 0
      : Math.max(0, grandTotal - advanceAllocated);
    const totalItemQty = groupItems.reduce((s, i) => s + i.qty, 0);
    const estimatedWeightKg = Math.max(
      1.5,
      Number((totalItemQty * 0.45).toFixed(1))
    );

    // Priority Commission Calculation: Vendor-specific % > Category % > Global %
    // Calculated on vendorSubtotal (vendor_price * qty) so vendors never see Admin selling_price
    const firstProd = groupItems[0]?.productId
      ? productsMap.get(groupItems[0].productId)
      : undefined;
    const resolvedComm = resolveEffectiveCommissionRate({
      vendor: vendorObj,
      categoryId: firstProd?.categoryId || firstProd?.category,
      settings,
    });
    const commissionRate = resolvedComm.rate;
    const vendorBaseForComm = vendorSubtotal > 0 ? vendorSubtotal : grandTotal;
    const adminCommissionAmount = roundCurrency(
      (vendorBaseForComm * commissionRate) / 100
    );
    const vendorNetPayout = roundCurrency(
      Math.max(0, vendorBaseForComm - adminCommissionAmount)
    );

    const mappedItems = groupItems.map((it) => ({ ...it, vendorCode }));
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
      customerName: customerDetails?.name || 'Hardware Retailer',
      customerPhone: customerDetails?.phone || '',
      customerAddress:
        customerDetails?.address || 'Dadri, Greater Noida, UP',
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
        vendorObj?.gstin ||
        settings.gstSettings?.gstinNumber ||
        INITIAL_GST_SETTINGS.gstinNumber,
      settings,
    });

    subOrders.push({
      subOrderId,
      masterOrderId,
      splitSequence: splitSeq,
      invoiceNumber,
      invoiceSnapshot,
      vendorId: vId,
      vendorCode,
      vendorName,
      vendorPhone,
      vendorAddress,
      vendorPickupPincode,
      customerName: customerDetails?.name,
      customerPhone: customerDetails?.phone,
      customerAddress: customerDetails?.address,
      items: mappedItems,
      subtotal,
      vendorSubtotal,
      taxAmount,
      deliveryCharge,
      grandTotal,
      advanceAllocated,
      codBalanceToCollect,
      estimatedWeightKg,
      status: 'New Order',
      holdVideoForClaim: false,
      videoAutoCleaned: false,
      shippingLabelUnlocked: false,
      logisticsPartner,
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
          { name: customerName, phone, address },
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
    const invNum =
      sub.invoiceNumber ||
      sub.invoiceSnapshot?.invoiceNumber ||
      formatVendorInvoiceNumber(seqNum);
    const snap = ensureSubOrderInvoiceSnapshot(
      { ...sub, invoiceNumber: invNum },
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
    );
    return {
      ...sub,
      invoiceNumber: invNum,
      invoiceSnapshot: snap,
    };
  });

  const invoiceNumber =
    raw.invoiceNumber && /^INV-HH-2026-\d+/i.test(raw.invoiceNumber)
      ? raw.invoiceNumber
      : existingSubOrders[0]?.invoiceNumber ||
        formatVendorInvoiceNumber(fallbackBaseInvSeq);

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
  const platformAddress =
    String(row.platform_address || '').trim() ||
    'Railway Road, Dadri, Greater Noida, UP - 203207';
  const defaultDispatchMode: VendorDispatchMode =
    normalizeDispatchMode(row.default_dispatch_mode as string | null) ||
    'courier_label';

  const settings: StoreSettings = {
    ...INITIAL_SETTINGS,
    storeName: brandName,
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
  const platformAddress =
    settings.platformAddress ||
    settings.address ||
    'Railway Road, Dadri, Greater Noida, UP - 203207';
  const platformEmail =
    (settings.platformEmail || '').trim() || 'support@hardwarehouse.in';
  const defaultDispatchMode: VendorDispatchMode =
    normalizeDispatchMode(settings.defaultDispatchMode) || 'courier_label';

  return {
    id: 1,
    brand_name: theme.brandName || settings.storeName || 'Hardware House',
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
    video_auto_delete_days: Number(settings.videoAutoDeleteDays || 15),
    admin_password: settings.adminPassword || 'Admin@2026',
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
  const subOrderId = String(row.sub_order_id || '');
  const splitMatch = subOrderId.match(/-(HH\d+)-/i);
  const splitSequence = splitMatch ? splitMatch[1].toUpperCase() : 'HH0001';
  const totalQty = availableItems.reduce(
    (s, i) => s + Number(i.qty || i.quantity || 1),
    0
  );
  const snapshot =
    row.invoice_snapshot &&
    typeof row.invoice_snapshot === 'object' &&
    (row.invoice_snapshot as InvoiceSnapshot).invoiceNumber
      ? (row.invoice_snapshot as InvoiceSnapshot)
      : undefined;

  const stockConfirmed = Boolean(
    row.stock_confirmed ??
      (Boolean(row.shipping_label_unlocked) || subStatus !== 'New Order')
  );

  const baseSub: VendorSubOrder = {
    id: String(row.id || ''),
    masterOrderRef: String(row.master_order_ref || ''),
    subOrderId,
    masterOrderId: String(row.master_order_id || ''),
    splitSequence,
    invoiceNumber: String(row.invoice_number || snapshot?.invoiceNumber || ''),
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
      'Dadri, Greater Noida',
    vendorPickupPincode:
      vendorObj?.pickupPincode ||
      snapshot?.vendorDetails?.pickupPincode ||
      '203207',
    customerName: snapshot?.customerDetails?.name,
    customerPhone: snapshot?.customerDetails?.phone,
    customerAddress: snapshot?.customerDetails?.address,
    items,
    subtotal,
    vendorSubtotal,
    taxAmount,
    deliveryCharge,
    grandTotal,
    advanceAllocated,
    codBalanceToCollect,
    estimatedWeightKg: Math.max(
      0.5,
      Number((Math.max(1, totalQty) * 0.45).toFixed(1))
    ),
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
    numBoxes: Math.max(1, Number(row.num_boxes ?? 1) || 1),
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
    cancellationReason: (row.cancellation_reason as string) || undefined,
    stockConfirmed,
    stockConfirmedAt: (row.stock_confirmed_at as string) || undefined,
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
  const masterId = String(masterRow.master_order_id || 'OD0001');
  const dbId = String(masterRow.id || '');
  const subOrders = subRows
    .map((sr) => mapSubOrderRowToVendorSubOrder(sr, vendorsMap))
    .sort((a, b) => a.subOrderId.localeCompare(b.subOrderId));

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

  return normalizeOrder(
    {
      id: masterId,
      dbId,
      orderId: masterId,
      invoiceNumber:
        subOrders[0]?.invoiceNumber ||
        masterSnapshot?.invoiceNumber ||
        'INV-HH-2026-0001',
      masterInvoiceSnapshot: masterSnapshot,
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

function deriveMasterOrderStatusFromSubOrders(
  subOrders: VendorSubOrder[],
  fallback: OrderStatus
): OrderStatus {
  if (!subOrders || subOrders.length === 0) return fallback;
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
        subOrderRows.forEach((sr) => {
          const refKey = String(sr.master_order_ref || sr.master_order_id || '');
          const list = subOrdersByMaster.get(refKey) || [];
          list.push(sr);
          subOrdersByMaster.set(refKey, list);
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
              : subOrdersByMaster.get(String(mr.master_order_id || '')) || [];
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

  // --- VENDORS CRUD ---
  async saveVendor(vendor: Vendor): Promise<Vendor> {
    const { data: existingRows } = await supabase
      .from('vendors')
      .select('vendor_code');

    const existingList = Array.isArray(existingRows)
      ? existingRows.map((r) => ({
          vendorCode: String((r as { vendor_code?: string }).vendor_code || ''),
        }))
      : [];

    const autoCode =
      vendor.vendorCode && /^V\d+$/i.test(vendor.vendorCode)
        ? vendor.vendorCode.toUpperCase()
        : getNextVendorCode(existingList);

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
      commission_percent: commValue,
      dispatch_mode: normalizeDispatchMode(vendor.dispatchMode),
      status,
    };

    if (isUuid(vendor.id)) {
      payload.id = vendor.id;
    }

    let { data, error } = await supabase
      .from('vendors')
      .upsert(payload)
      .select('*')
      .single();

    if (error && isMissingColumnOrSchemaError(error)) {
      const {
        commission_percent: _ignored,
        dispatch_mode: _dm,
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

    let { error } = await supabase
      .from('vendors')
      .update(dbPatch)
      .eq('id', vendorId);

    if (
      error &&
      isMissingColumnOrSchemaError(error) &&
      ('commission_percent' in dbPatch || 'dispatch_mode' in dbPatch)
    ) {
      const {
        commission_percent: _ignored,
        dispatch_mode: _dm,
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
  async saveProduct(product: Product): Promise<void> {
    const norm = normalizeProduct(product);
    if (!isUuid(norm.vendorId)) {
      throw new Error('Please select a valid registered vendor for this product.');
    }

    const gallery = Array.isArray(norm.images) ? norm.images.slice(0, 6) : [];
    const primaryImg = gallery[0] || norm.imageUrl || '';

    const enrichedVariants: StoredVariantRecord[] = norm.variants.map(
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
      sku: norm.sku || norm.variants[0]?.sku || '',
      stock: norm.stock,
      hsn_code: norm.hsnCode || '',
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
        images: _ignored,
        hsn_code: _hsn,
        vendor_price: _vp,
        selling_price: _sp,
        sku: _sku,
        stock: _st,
        ...fallbackPayload
      } = dbPayload;
      const retry = await supabase.from('products').upsert(fallbackPayload);
      error = retry.error;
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
        images: _ignored,
        hsn_code: _hsn,
        vendor_price: _vp,
        selling_price: _sp,
        sku: _sku,
        stock: _st,
        ...fallbackPatch
      } = dbPatch;
      const retry = await supabase
        .from('products')
        .update(fallbackPatch)
        .eq('id', productId);
      error = retry.error;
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

      // Safe fallback if email column is not yet added in remote table
      if (updateErr && 'email' in basePayload) {
        const { email: _ignored, ...withoutEmail } = basePayload;
        await supabase.from('customers').update(withoutEmail).eq('id', custId);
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
    };

    const { data: inserted, error: insertErr } = await supabase
      .from('customers')
      .insert(insertPayload)
      .select('id')
      .maybeSingle();

    if (insertErr && 'email' in insertPayload) {
      const { email: _ignored, ...withoutEmail } = insertPayload;
      const { data: retryInserted } = await supabase
        .from('customers')
        .insert(withoutEmail)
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

    // 1. Fetch latest master_order_id and invoice_number from live DB to guarantee sequential IDs
    const [{ data: masterIdRows }, { data: subInvRows }] = await Promise.all([
      supabase.from('master_orders').select('master_order_id'),
      supabase.from('sub_orders').select('invoice_number'),
    ]);

    const nextMasterOrderId = getNextMasterOrderId(
      Array.isArray(masterIdRows)
        ? (masterIdRows as Array<{ master_order_id?: string }>)
        : []
    );

    let maxInvSeq = 0;
    if (Array.isArray(subInvRows)) {
      subInvRows.forEach((row) => {
        const inv = String((row as { invoice_number?: string }).invoice_number || '');
        const match = inv.match(/INV-HH-2026-0*(\d+)/i);
        if (match) {
          const n = parseInt(match[1], 10);
          if (n > maxInvSeq) maxInvSeq = n;
        }
      });
    }
    const nextInvoiceSequenceStart = maxInvSeq + 1;

    // 2. Save / update customer in `customers` table
    const pinMatch = profile.address.match(/\b(\d{6})\b/);
    const customerPincode = profile.pincode || (pinMatch ? pinMatch[1] : '203207');
    const customerId = await this.upsertCustomerProfile({
      name: profile.name,
      email: profile.email,
      shopName: profile.shopName || profile.name,
      phone: profile.phone,
      address: profile.address,
      pincode: customerPincode,
      city: profile.city || 'Dadri, Greater Noida',
    });

    const createdAtIso = new Date().toISOString();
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
      };
    });

    // 3. Build split vendor sub-orders with immutable invoice snapshots + commission fields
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
        phone: profile.phone,
        address: profile.address,
      },
      settings,
      combinedPaymentRef || advanceUpiRef,
      cleanPaymentMode,
      paymentMethodChoice,
      catalogLite
    );

    const subtotal = subOrders.reduce((s, sub) => s + sub.subtotal, 0);
    const totalDeliveryCharge = subOrders.reduce(
      (s, sub) => s + sub.deliveryCharge,
      0
    );
    const taxAmount = subOrders.reduce((s, sub) => s + sub.taxAmount, 0);
    const grandTotal = subtotal + totalDeliveryCharge + taxAmount;
    const multiplier = Math.max(1, settings.advanceDeliveryMultiplier || 2);
    const advancePaidOnline = fullPrepaid
      ? grandTotal
      : Math.min(grandTotal, multiplier * totalDeliveryCharge);
    const codBalancePayable = fullPrepaid
      ? 0
      : Math.max(0, grandTotal - advancePaidOnline);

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
        invoiceNumber:
          subOrders[0]?.invoiceNumber ||
          formatVendorInvoiceNumber(nextInvoiceSequenceStart),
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

    // 4. Insert into `master_orders`
    const masterPayload: Record<string, unknown> = {
      master_order_id: nextMasterOrderId,
      customer_id: customerId || null,
      customer_name: profile.name,
      customer_shop_name: profile.shopName || profile.name,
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

    let { data: insertedMaster, error: masterErr } = await supabase
      .from('master_orders')
      .insert(masterPayload)
      .select('*')
      .single();

    if (masterErr && isMissingColumnOrSchemaError(masterErr)) {
      const {
        commission_rate: _cr,
        admin_commission_amount: _ac,
        vendor_net_payout: _vp,
        rto_reason: _rr,
        is_restocked: _ir,
        ...fallbackMasterPayload
      } = masterPayload;
      const retry = await supabase
        .from('master_orders')
        .insert(fallbackMasterPayload)
        .select('*')
        .single();
      insertedMaster = retry.data;
      masterErr = retry.error;
    }

    if (masterErr || !insertedMaster) {
      throw new Error('Could not place master order. Please try again.');
    }

    const masterUuid = String((insertedMaster as { id: string }).id);

    // 5. Insert each vendor split sub-order into `sub_orders`
    const subPayloads = subOrders.map((sub) => ({
      master_order_ref: masterUuid,
      master_order_id: nextMasterOrderId,
      sub_order_id: sub.subOrderId,
      invoice_number: sub.invoiceNumber || 'INV-HH-2026-0001',
      vendor_id: sub.vendorId,
      vendor_code: sub.vendorCode,
      vendor_name: sub.vendorName,
      items: sub.items,
      subtotal: sub.subtotal,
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
      courier_name: sub.logisticsPartner || courierPartner,
      tracking_number: '',
      invoice_snapshot: sub.invoiceSnapshot || {},
      commission_rate: sub.commissionRate ?? 10,
      admin_commission_amount: sub.adminCommissionAmount ?? 0,
      vendor_net_payout: sub.vendorNetPayout ?? sub.grandTotal,
      rto_reason: '',
      is_restocked: false,
    }));

    let { error: subErr } = await supabase
      .from('sub_orders')
      .insert(subPayloads);

    if (subErr && isMissingColumnOrSchemaError(subErr)) {
      const fallbackSubPayloads = subPayloads.map(
        ({
          commission_rate: _cr,
          admin_commission_amount: _ac,
          vendor_net_payout: _vp,
          rto_reason: _rr,
          is_restocked: _ir,
          ...rest
        }) => rest
      );
      const retry = await supabase
        .from('sub_orders')
        .insert(fallbackSubPayloads);
      subErr = retry.error;
    }

    if (subErr) {
      throw new Error('Could not create vendor sub-orders.');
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
    if (zeroOut) {
      patch.admin_commission_amount = 0;
      patch.vendor_net_payout = 0;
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

    // Propagate Cancelled / RTO statuses to child sub_orders so commission/payouts stay 100% synced
    if (zeroOut) {
      const subPatch: Record<string, unknown> = {
        status: status as SubOrderStatus,
        admin_commission_amount: 0,
        vendor_net_payout: 0,
      };
      if (rtoReason !== undefined) {
        subPatch.rto_reason = rtoReason.trim();
      }
      const { error: subErr } = await supabase
        .from('sub_orders')
        .update(subPatch)
        .eq('master_order_id', orderId);
      if (subErr && isMissingColumnOrSchemaError(subErr)) {
        await supabase
          .from('sub_orders')
          .update({ status: status as SubOrderStatus })
          .eq('master_order_id', orderId);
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
  }): Promise<{
    allUnavailable: boolean;
    availableCount: number;
    unavailableCount: number;
    recalculatedVendorSubtotal: number;
    recalculatedGrandTotal: number;
    recalculatedCodBalance: number;
  }> {
    const { masterOrderId, subOrderId, itemAvailabilities } = params;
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

    const subRow: Record<string, unknown> | null =
      (rawSubRow as Record<string, unknown> | null) ||
      ((Array.isArray(allSubRows)
        ? allSubRows.find((r) => {
            const rec = r as Record<string, unknown>;
            return (
              String(rec.sub_order_id || '').toLowerCase() ===
                subOrderId.toLowerCase() ||
              String(rec.id || '') === subOrderId
            );
          }) || (allSubRows.length === 1 ? allSubRows[0] : null)
        : null) as Record<string, unknown> | null) ||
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
    const allUnavailable = availableItems.length === 0;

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
    let nextStatus: SubOrderStatus = 'Packed';
    let cancellationReason = '';
    let shippingLabelUnlocked = true;
    const awb =
      String(subRow.awb_number || subRow.tracking_number || '').trim() ||
      `AWB-HH-${subOrderId
        .replace(/[^A-Z0-9]/gi, '')
        .slice(-8)
        .toUpperCase()}`;

    if (allUnavailable) {
      nextStatus = 'Cancelled';
      cancellationReason = 'Cancelled (Out of Stock)';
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
    } else {
      newSubtotal = roundCurrency(
        availableItems.reduce((sum, it) => {
          const qty = Math.max(1, Number(it.qty ?? it.quantity ?? 1));
          const sPrice = Number(
            it.sellingPrice ?? it.selling_price ?? it.unitPrice ?? it.price ?? 0
          );
          return sum + sPrice * qty;
        }, 0)
      );
      newVendorSubtotal = roundCurrency(
        availableItems.reduce((sum, it) => {
          const qty = Math.max(1, Number(it.qty ?? it.quantity ?? 1));
          const vPrice = Number(
            it.vendorPrice ?? it.vendor_price ?? it.unitPrice ?? it.price ?? 0
          );
          return sum + vPrice * qty;
        }, 0)
      );
      newTaxAmount = gstEnabled
        ? Math.round((newSubtotal * gstPercent) / 100)
        : 0;
      newDeliveryCharge = existingDelivery;
      newGrandTotal = roundCurrency(
        newSubtotal + newTaxAmount + newDeliveryCharge
      );
      newAdvanceShare = fullPrepaid
        ? newGrandTotal
        : Math.min(newGrandTotal, existingAdvanceShare);
      newCodBalance = fullPrepaid
        ? 0
        : roundCurrency(Math.max(0, newGrandTotal - newAdvanceShare));
      newAdminCommission = roundCurrency((newVendorSubtotal * commRate) / 100);
      newVendorNetPayout = roundCurrency(
        Math.max(0, newVendorSubtotal - newAdminCommission)
      );
    }

    const updatedSnapshot = buildSubOrderInvoiceSnapshot({
      invoiceNumber:
        String(subRow.invoice_number || existingSnap?.invoiceNumber || '') ||
        'INV-HH-2026-0001',
      masterOrderId,
      subOrderId,
      createdAt: String(subRow.created_at || nowIso),
      vendorId: String(subRow.vendor_id || ''),
      vendorCode: String(subRow.vendor_code || 'V001'),
      vendorName: String(subRow.vendor_name || IN_HOUSE_VENDOR_NAME),
      vendorAddress:
        existingSnap?.vendorDetails?.address || 'Dadri, Greater Noida, UP',
      vendorPickupPincode:
        existingSnap?.vendorDetails?.pickupPincode || '203207',
      vendorPhone: existingSnap?.vendorDetails?.phone || '917830831124',
      customerName:
        String(masterRow?.customer_name || existingSnap?.customerDetails?.name || 'Hardware Retailer'),
      customerPhone:
        String(masterRow?.customer_phone || existingSnap?.customerDetails?.phone || ''),
      customerAddress:
        String(masterRow?.customer_address || existingSnap?.customerDetails?.address || 'Dadri, Greater Noida'),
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
        existingSnap?.gstState?.gstinNumber ||
        mappedSettings.gstSettings?.gstinNumber,
      settings: mappedSettings,
    });

    const targetSubOrderId = String(subRow.sub_order_id || subOrderId);

    const subUpdatePayload: Record<string, unknown> = {
      items: updatedItems,
      subtotal: newSubtotal,
      vendor_subtotal: newVendorSubtotal,
      tax_amount: newTaxAmount,
      delivery_charge: newDeliveryCharge,
      grand_total: newGrandTotal,
      advance_share: newAdvanceShare,
      cod_balance_payable: newCodBalance,
      admin_commission_amount: newAdminCommission,
      vendor_net_payout: newVendorNetPayout,
      status: nextStatus,
      shipping_label_unlocked: shippingLabelUnlocked,
      tracking_number: allUnavailable ? '' : awb,
      awb_number: allUnavailable ? '' : awb,
      invoice_snapshot: updatedSnapshot,
      stock_confirmed: true,
      stock_confirmed_at: nowIso,
      cancellation_reason: cancellationReason,
    };

    let { error: subUpdateErr } = await supabase
      .from('sub_orders')
      .update(subUpdatePayload)
      .eq('sub_order_id', targetSubOrderId);

    if (subUpdateErr) {
      console.warn(
        '[ConfirmStockAvailability] Primary sub_orders update failed, trying schema-safe fallback:',
        subUpdateErr
      );
      const {
        vendor_subtotal: _vs,
        stock_confirmed: _sc,
        stock_confirmed_at: _sca,
        cancellation_reason: _cr,
        awb_number: _awb,
        admin_commission_amount: _ac,
        vendor_net_payout: _vnp,
        ...fallbackSubPatch
      } = subUpdatePayload;
      const retry1 = await supabase
        .from('sub_orders')
        .update(fallbackSubPatch)
        .eq('sub_order_id', targetSubOrderId);
      subUpdateErr = retry1.error;

      // Second fallback: core base columns only (in case invoice_snapshot or advance_share/cod_balance_payable is missing)
      if (subUpdateErr) {
        console.warn(
          '[ConfirmStockAvailability] Secondary sub_orders update failed, trying core columns fallback:',
          subUpdateErr
        );
        const coreSubPatch: Record<string, unknown> = {
          items: updatedItems,
          subtotal: newSubtotal,
          tax_amount: newTaxAmount,
          delivery_charge: newDeliveryCharge,
          grand_total: newGrandTotal,
          status: nextStatus,
          shipping_label_unlocked: shippingLabelUnlocked,
          tracking_number: allUnavailable ? '' : awb,
        };
        const retry2 = await supabase
          .from('sub_orders')
          .update(coreSubPatch)
          .eq('sub_order_id', targetSubOrderId);
        subUpdateErr = retry2.error;
      }

      // Third fallback: minimal items + status + shipping_label_unlocked
      if (subUpdateErr) {
        console.warn(
          '[ConfirmStockAvailability] Core sub_orders update failed, trying minimal items+status+label update:',
          subUpdateErr
        );
        const retry3 = await supabase
          .from('sub_orders')
          .update({
            items: updatedItems,
            status: nextStatus,
            shipping_label_unlocked: shippingLabelUnlocked,
          })
          .eq('sub_order_id', targetSubOrderId);
        subUpdateErr = retry3.error;
      }

      // Fourth fallback: strictly items + status (in case shipping_label_unlocked is not yet added in Supabase)
      if (subUpdateErr) {
        console.warn(
          '[ConfirmStockAvailability] Trying items+status only fallback (without shipping_label_unlocked):',
          subUpdateErr
        );
        const retry4 = await supabase
          .from('sub_orders')
          .update({
            items: updatedItems,
            status: nextStatus,
          })
          .eq('sub_order_id', targetSubOrderId);
        subUpdateErr = retry4.error;
      }

      // Fifth fallback: status only
      if (subUpdateErr) {
        console.warn(
          '[ConfirmStockAvailability] Trying status-only fallback:',
          subUpdateErr
        );
        const retry5 = await supabase
          .from('sub_orders')
          .update({
            status: nextStatus,
          })
          .eq('sub_order_id', targetSubOrderId);
        subUpdateErr = retry5.error;
      }
    }

    // Persist local override immediately so UI unlocks Step 2 and reflects recalculated totals right away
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
      shippingLabelUnlocked: shippingLabelUnlocked,
      awbNumber: allUnavailable ? '' : awb,
      invoiceSnapshot: updatedSnapshot,
      stockConfirmed: true,
      stockConfirmedAt: nowIso,
      cancellationReason: cancellationReason || undefined,
    });

    if (subUpdateErr) {
      console.error(
        '[ConfirmStockAvailability] Supabase rejected sub_orders update:',
        subUpdateErr
      );
      throw new Error(
        `Could not save stock availability (${subUpdateErr.message || subUpdateErr.code || 'Database update rejected'}).`
      );
    }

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

    if (siblingRows.length > 0 && masterRow) {
      const masterSubtotal = roundCurrency(
        siblingRows.reduce((s, r) => s + Number(r.subtotal || 0), 0)
      );
      const masterTax = roundCurrency(
        siblingRows.reduce((s, r) => s + Number(r.tax_amount || 0), 0)
      );
      const masterDelivery = roundCurrency(
        siblingRows.reduce((s, r) => s + Number(r.delivery_charge || 0), 0)
      );
      const masterGrand = roundCurrency(
        siblingRows.reduce((s, r) => s + Number(r.grand_total || 0), 0)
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
        siblingRows.reduce(
          (s, r) => s + Number(r.admin_commission_amount || 0),
          0
        )
      );
      const masterVendorPayout = roundCurrency(
        siblingRows.reduce((s, r) => s + Number(r.vendor_net_payout || 0), 0)
      );
      const mergedItems = siblingRows.flatMap((r) =>
        Array.isArray(r.items) ? (r.items as OrderItem[]) : []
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

      const masterPatch: Record<string, unknown> = {
        subtotal: masterSubtotal,
        tax_amount: masterTax,
        total_delivery_charge: masterDelivery,
        grand_total: masterGrand,
        cod_balance_payable: masterCod,
        admin_commission_amount: masterAdminComm,
        vendor_net_payout: masterVendorPayout,
        status: nextMasterStatus,
        items: mergedItems,
      };

      const { error: mErr } = await supabase
        .from('master_orders')
        .update(masterPatch)
        .eq('master_order_id', masterOrderId);

      if (mErr && isMissingColumnOrSchemaError(mErr)) {
        const {
          items: _mi,
          admin_commission_amount: _mac,
          vendor_net_payout: _mvp,
          ...fallbackMasterPatch
        } = masterPatch;
        await supabase
          .from('master_orders')
          .update(fallbackMasterPatch)
          .eq('master_order_id', masterOrderId);
      }
    }

    triggerLiveRefresh();
    return {
      allUnavailable,
      availableCount: availableItems.length,
      unavailableCount,
      recalculatedVendorSubtotal: newVendorSubtotal,
      recalculatedGrandTotal: newGrandTotal,
      recalculatedCodBalance: newCodBalance,
    };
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
    rtoReason?: string
  ): Promise<void> {
    const patch: Record<string, unknown> = {
      status: nextStatus,
    };
    if (nextStatus === 'Delivered') {
      patch.delivered_at = new Date().toISOString();
    }
    if (rtoReason !== undefined) {
      patch.rto_reason = rtoReason.trim();
    }

    if (isZeroCommissionStatus(nextStatus)) {
      patch.admin_commission_amount = 0;
      patch.vendor_net_payout = 0;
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
        minimalPatch.delivered_at = new Date().toISOString();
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
      ...(nextStatus === 'Delivered'
        ? { deliveredAt: new Date().toISOString() }
        : {}),
      ...(rtoReason !== undefined ? { rtoReason: rtoReason.trim() } : {}),
      ...(isZeroCommissionStatus(nextStatus)
        ? { adminCommissionAmount: 0, vendorNetPayout: 0 }
        : {}),
    });

    if (error) {
      throw new Error('Could not update sub-order status.');
    }
    await this.syncParentMasterOrderStatus(masterOrderId);
    triggerLiveRefresh();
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

    const rowPayload = mapStoreSettingsToAppSettingsRow(merged);
    let { error } = await supabase
      .from('app_settings')
      .upsert(rowPayload, { onConflict: 'id' });

    if (error && isMissingColumnOrSchemaError(error)) {
      const {
        default_commission_percent: _dc,
        category_commissions: _cc,
        platform_support_phone: _psp,
        platform_address: _pa,
        default_dispatch_mode: _ddm,
        platform_email: _pe,
        ...fallbackRow
      } = rowPayload;
      const retry = await supabase
        .from('app_settings')
        .upsert(fallbackRow, { onConflict: 'id' });
      error = retry.error;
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
  }): Promise<CourierPartner> {
    const cleanName = partner.name.trim();
    const cleanCode = (
      partner.code.trim() || cleanName.replace(/[^A-Za-z0-9]/g, '')
    ).toUpperCase();
    const cleanLogo = partner.logoUrl.trim();

    const dbPayload: Record<string, unknown> = {
      name: cleanName,
      code: cleanCode,
      logo_url: cleanLogo,
      is_active: true,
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
        id: partner.id || `cp-${cleanCode.toLowerCase()}-${Date.now()}`,
        name: cleanName,
        code: cleanCode,
        logoUrl: cleanLogo,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      const existingIdx = current.findIndex(
        (c) =>
          (partner.id && c.id === partner.id) ||
          c.code.toUpperCase() === cleanCode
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
    courierName: string;
    courierLogoUrl?: string;
    awbNumber: string;
    numBoxes?: number;
  }): Promise<void> {
    const cleanCourier = params.courierName.trim();
    const cleanLogo = (params.courierLogoUrl || '').trim();
    const cleanAwb = params.awbNumber.trim();
    const safeBoxes =
      typeof params.numBoxes === 'number' && !Number.isNaN(params.numBoxes)
        ? Math.max(1, Math.min(999, Math.round(params.numBoxes)))
        : undefined;

    const buildSubPatch = (): Record<string, unknown> => {
      const p: Record<string, unknown> = {
        courier_name: cleanCourier,
        courier_logo_url: cleanLogo,
        tracking_number: cleanAwb,
        awb_number: cleanAwb,
      };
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
    return vendorActiveMap.get(p.vendorId) === true;
  });
}
