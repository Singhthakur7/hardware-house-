import {
  INITIAL_CATEGORIES,
  INITIAL_GST_SETTINGS,
  INITIAL_LOGISTICS_SETTINGS,
  INITIAL_PRODUCTS,
  INITIAL_STORE_STATE,
  INITIAL_THEME_SETTINGS,
  INITIAL_VENDORS,
  INITIAL_WHATSAPP_SETTINGS,
} from '../data/initialData';
import { IN_HOUSE_VENDOR_ID, IN_HOUSE_VENDOR_NAME } from '../config';
import {
  CartItem,
  Category,
  Order,
  Product,
  ProductVariant,
  StoreSettings,
  StoreState,
  ThemeSettings,
  Vendor,
  VendorSubOrder,
} from '../types/store';
import { calculateGstBilling, round2 } from '../utils/gstCalculator';

export const B2B_VENDOR_MIN_ORDER = 1500;

export interface CartVendorGroupSummary {
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  items: Array<{
    cartItem: CartItem;
    product: Product;
    lineSubtotal: number;
  }>;
  subtotal: number;
  deliveryCharge: number;
  meetsMinimum: boolean;
  shortfallAmount: number;
}

export interface B2BCartEvaluation {
  groups: CartVendorGroupSummary[];
  allVendorsMeetMin: boolean;
  firstShortfallGroup: CartVendorGroupSummary | null;
  itemsSubtotal: number;
  subTotalExclGst: number;
  gstEnabled: boolean;
  gstPercent: number;
  taxAmount: number;
  totalDeliveryCharge: number;
  roundOff: number;
  grandTotal: number;
  advancePayableNow: number;
  remainingCodBalance: number;
}

export function evaluateB2BCartVendorGroups(
  cart: CartItem[],
  products: Product[],
  vendors: Vendor[],
  settings: StoreSettings
): B2BCartEvaluation {
  const groupMap = new Map<string, CartVendorGroupSummary>();
  const baseDeliveryPerVendor = Math.max(
    50,
    settings.logisticsSettings?.baseDeliveryChargePerVendor ??
      settings.deliveryCharge ??
      150
  );
  const minVendorOrder =
    settings.minVendorOrderAmount ||
    settings.logisticsSettings?.minVendorOrderAmount ||
    B2B_VENDOR_MIN_ORDER;
  const advMultiplier = Math.max(
    1,
    settings.advanceDeliveryMultiplier ?? 2
  );

  cart.forEach((cartItem) => {
    const product = products.find((p) => p.id === cartItem.productId);
    if (!product) return;

    const vendorId =
      cartItem.vendorId || product.vendorId || IN_HOUSE_VENDOR_ID;
    const vendorObj = vendors.find(
      (v) => v.vendorId === vendorId || v.id === vendorId
    );
    const vendorCode =
      cartItem.vendorCode ||
      product.vendorCode ||
      vendorObj?.vendorCode ||
      'V001';
    const vendorName =
      cartItem.vendorName ||
      product.vendorName ||
      vendorObj?.shopName ||
      IN_HOUSE_VENDOR_NAME;
    const unitPrice = cartItem.unitPrice ?? product.price;
    const lineSubtotal = unitPrice * cartItem.quantity;

    const existing = groupMap.get(vendorId);
    if (existing) {
      existing.items.push({ cartItem, product, lineSubtotal });
      existing.subtotal += lineSubtotal;
    } else {
      groupMap.set(vendorId, {
        vendorId,
        vendorCode,
        vendorName,
        items: [{ cartItem, product, lineSubtotal }],
        subtotal: lineSubtotal,
        deliveryCharge: baseDeliveryPerVendor,
        meetsMinimum: false,
        shortfallAmount: 0,
      });
    }
  });

  const groups: CartVendorGroupSummary[] = Array.from(groupMap.values()).map(
    (g) => {
      const meetsMinimum = g.subtotal >= minVendorOrder;
      const shortfallAmount = meetsMinimum
        ? 0
        : Math.max(0, minVendorOrder - g.subtotal);
      return {
        ...g,
        meetsMinimum,
        shortfallAmount,
      };
    }
  );

  const itemsSubtotal = round2(groups.reduce((s, g) => s + g.subtotal, 0));
  const gstEnabled = Boolean(
    settings.gstSettings?.enableGst ?? settings.enableGST ?? true
  );
  const gstPercent =
    settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18;
  const totalDeliveryCharge = round2(
    groups.reduce((s, g) => s + g.deliveryCharge, 0)
  );

  // Reverse-GST breakdown across all cart items + shipping (SAC 996812 @ 18%)
  const billingItems = groups.flatMap((g) =>
    g.items.map(({ cartItem, product }) => ({
      id: product.id,
      sku: product.sku,
      name: product.name,
      hsnCode: product.hsnCode || '83013000',
      qty: cartItem.quantity,
      rateInclGst: cartItem.unitPrice ?? product.price,
      gstPercent:
        typeof product.gstPercent === 'number' && !Number.isNaN(product.gstPercent)
          ? product.gstPercent
          : gstPercent,
      isAvailable: true,
    }))
  );

  const buyerBilling = calculateGstBilling({
    side: 'buyer',
    items: billingItems,
    shippingInclGst: totalDeliveryCharge,
    gstEnabled,
    defaultGstPercent: gstPercent,
    sellerGstin: settings.gstSettings?.gstinNumber,
    sellerAddress: settings.platformAddress || settings.address,
  });

  const subTotalExclGst = buyerBilling.subTotalExclGst;
  const taxAmount = buyerBilling.totalTaxAmt;
  const roundOff = buyerBilling.roundOff;
  const grandTotal = buyerBilling.grandTotal;
  const advancePayableNow = Math.min(
    grandTotal,
    advMultiplier * totalDeliveryCharge
  );
  const remainingCodBalance = round2(
    Math.max(0, grandTotal - advancePayableNow)
  );

  const firstShortfallGroup =
    groups.find((g) => !g.meetsMinimum) || null;

  return {
    groups,
    allVendorsMeetMin: groups.length > 0 && firstShortfallGroup === null,
    firstShortfallGroup,
    itemsSubtotal,
    subTotalExclGst,
    gstEnabled,
    gstPercent,
    taxAmount,
    totalDeliveryCharge,
    roundOff,
    grandTotal,
    advancePayableNow,
    remainingCodBalance,
  };
}

const STORAGE_KEY = 'hardware_house_session_v2';

// In-memory fallback for restricted Android WebViews where localStorage might throw
let memoryFallback: StoreState | null = null;

export function getCartItemKey(productId: string, variantId?: string): string {
  return variantId ? `${productId}__${variantId}` : productId;
}

function mergeSeedCategories(saved?: Category[]): Category[] {
  if (!Array.isArray(saved) || saved.length === 0) return INITIAL_CATEGORIES;
  const map = new Map<string, Category>();
  INITIAL_CATEGORIES.forEach((c) => map.set(c.id, c));
  saved.forEach((c) => map.set(c.id, c));
  return Array.from(map.values());
}

/**
 * Customer UI Session Helper (cart, wishlist, profile preferences).
 * Primary database state (`vendors`, `products`, `orders`, `settings`) is loaded strictly from live Supabase.
 */
export const storeService = {
  loadState(): StoreState {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<StoreState>;
          const mergedTheme: ThemeSettings = {
            ...INITIAL_THEME_SETTINGS,
            ...(parsed.themeSettings || parsed.settings?.themeSettings || {}),
          };
          const merged: StoreState = {
            ...INITIAL_STORE_STATE,
            vendors: [],
            products: [],
            orders: [],
            settings: {
              ...INITIAL_STORE_STATE.settings,
              logisticsSettings: {
                ...INITIAL_LOGISTICS_SETTINGS,
              },
              whatsappSettings: {
                ...INITIAL_WHATSAPP_SETTINGS,
              },
              gstSettings: {
                ...INITIAL_GST_SETTINGS,
              },
              themeSettings: mergedTheme,
            },
            themeSettings: mergedTheme,
            profile: {
              ...INITIAL_STORE_STATE.profile,
              ...(parsed.profile || {}),
            },
            categories: mergeSeedCategories(parsed.categories),
            banners:
              Array.isArray(parsed.banners) && parsed.banners.length > 0
                ? parsed.banners
                : INITIAL_STORE_STATE.banners,
            notifications: Array.isArray(parsed.notifications)
              ? parsed.notifications
              : [],
            cart: Array.isArray(parsed.cart)
              ? parsed.cart.map((c: CartItem) => ({
                  cartItemKey:
                    c.cartItemKey || getCartItemKey(c.productId, c.variantId),
                  productId: c.productId,
                  variantId: c.variantId,
                  variantLabel: c.variantLabel,
                  unit: c.unit,
                  brand: c.brand,
                  sku: c.sku,
                  hsnCode: c.hsnCode,
                  unitPrice: c.unitPrice,
                  vendorPrice: c.vendorPrice,
                  sellingPrice: c.sellingPrice,
                  mrp: c.mrp,
                  vendorId: c.vendorId || '',
                  vendorCode: c.vendorCode || 'V001',
                  vendorName: c.vendorName || 'Hardware House',
                  quantity: c.quantity,
                }))
              : [],
            wishlist: Array.isArray(parsed.wishlist) ? parsed.wishlist : [],
            transactions: Array.isArray(parsed.transactions)
              ? parsed.transactions
              : [],
            suggestions: Array.isArray(parsed.suggestions)
              ? parsed.suggestions
              : [],
            walletBalance:
              typeof parsed.walletBalance === 'number'
                ? parsed.walletBalance
                : 0,
          };
          memoryFallback = merged;
          return merged;
        }
      }
    } catch {
      // Restricted WebView or corrupted storage — fall back safely
    }

    if (memoryFallback) {
      return memoryFallback;
    }

    memoryFallback = JSON.parse(
      JSON.stringify(INITIAL_STORE_STATE)
    ) as StoreState;
    return memoryFallback;
  },

  saveState(state: StoreState): void {
    memoryFallback = state;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const sessionOnly = {
          cart: state.cart,
          wishlist: state.wishlist,
          profile: state.profile,
          walletBalance: state.walletBalance,
          transactions: state.transactions,
          notifications: state.notifications,
          suggestions: state.suggestions,
          categories: state.categories,
          banners: state.banners,
        };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessionOnly));
      }
    } catch {
      // Quota exceeded or WebView storage disabled; memoryFallback preserves session
    }
  },

  resetCustomerData(current: StoreState): StoreState {
    const next: StoreState = {
      ...current,
      cart: [],
      wishlist: [],
      walletBalance: 0,
      transactions: [],
      profile: { ...INITIAL_STORE_STATE.profile },
    };
    this.saveState(next);
    return next;
  },
};

/**
 * WebView-safe external link launcher using a programmatic anchor click.
 */
export function openExternalSafe(url: string): void {
  try {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try {
        document.body.removeChild(a);
      } catch {
        // ignore
      }
    }, 100);
  } catch {
    try {
      window.location.href = url;
    } catch {
      // ignore
    }
  }
}

export function cleanWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits || '917830831124';
}

export function buildWhatsAppUrl(whatsappNumber: string, text: string): string {
  const digits = cleanWhatsAppDigits(whatsappNumber);
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function buildTelUrl(phoneNumber: string): string {
  const digits = cleanWhatsAppDigits(phoneNumber);
  return `tel:+${digits}`;
}

export function buildProductInquiryMessage(
  product: Product,
  settings: StoreSettings,
  qty?: number,
  selectedVariant?: ProductVariant
): string {
  const count = qty ?? product.moq;
  const price = selectedVariant ? selectedVariant.price : product.price;
  const unit = selectedVariant ? selectedVariant.unit : product.unit;
  const variantLine = selectedVariant
    ? `*Variant / Size:* ${selectedVariant.label} (${selectedVariant.brand})`
    : null;

  return [
    `Hello *${settings.storeName}* (${settings.location}),`,
    `I want to enquire about this hardware item:`,
    ``,
    `*Product:* ${product.name}`,
    variantLine,
    `*Fulfilled By:* ${settings.storeName || 'Hardware House'}`,
    `*Price:* ₹${price} / ${unit}`,
    `*Quantity:* ${count} units (MOQ: ${product.moq})`,
    `*Approx Total:* ₹${(Number(price || 0) * Number(count || 0)).toLocaleString('en-IN')}`,
    ``,
    `Please confirm availability and delivery timeline.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildOrderWhatsAppMessage(
  order: Order,
  settings: StoreSettings
): string {
  const itemLines = (order.items || [])
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.productName || item.name} (${item.variantLabel || item.unit}) x ${item.qty} @ ₹${Number(item.unitPrice || 0)} = ₹${Number(item.total || 0).toLocaleString('en-IN')}`
    )
    .join('\n');

  const subOrderLines = (order.subOrders || [])
    .map(
      (sub, idx) =>
        `• *Shipment #${idx + 1} (${sub.subOrderId})*: ₹${Number(sub.grandTotal || 0).toLocaleString('en-IN')} | COD Balance: ₹${Number(sub.codBalanceToCollect || 0).toLocaleString('en-IN')}`
    )
    .join('\n');

  const deliveryCharge = Number(order.deliveryCharge || 0);
  const grandTotal = Number(order.grandTotal || order.total || 0);
  const advancePaid = order.advancePayableNow ?? 2 * deliveryCharge;
  const codBalance =
    order.remainingCodBalance ?? Math.max(0, grandTotal - advancePaid);

  const lines = [
    `🧾 *B2B MASTER ORDER — ${(settings.storeName || 'Hardware House').toUpperCase()}*`,
    `*Master Order ID:* ${order.id}`,
    `*Invoice No:* ${order.invoiceNumber || order.id}`,
    `*Date:* ${order.createdAt}`,
    `--------------------------------`,
    `*Customer:* ${order.customerName}`,
    `*Mobile:* ${order.customerPhone || order.mobile}`,
    `*Delivery Address:* ${order.customerAddress || order.address}`,
    `*Payment Mode:* ${order.paymentMode}`,
    `--------------------------------`,
    `*Split Vendor Sub-Orders:*`,
    subOrderLines || `• ${order.id}-HH0001-V001`,
    `--------------------------------`,
    `*Itemized Bill:*`,
    itemLines,
    `--------------------------------`,
    `*Items Subtotal:* ₹${Number(order.subtotal || 0).toLocaleString('en-IN')}`,
  ];

  if (order.gstEnabled && order.taxAmount && order.taxAmount > 0) {
    lines.push(
      `*GST (${order.gstPercent || 18}%):* ₹${Number(order.taxAmount || 0).toLocaleString('en-IN')}`
    );
  }

  lines.push(
    `*Total Delivery Charge:* ₹${deliveryCharge.toLocaleString('en-IN')}`,
    `*Grand Total:* ₹${grandTotal.toLocaleString('en-IN')}`,
    `*Mandatory Advance Paid (2x Delivery):* ₹${Number(advancePaid || 0).toLocaleString('en-IN')}`,
    `*Balance COD on Delivery:* ₹${Number(codBalance || 0).toLocaleString('en-IN')}`,
    ``,
    `Please confirm packing video & dispatch from ${settings.location}.`
  );

  return lines.join('\n');
}

export function buildVendorSubOrderWhatsAppAlert(
  subOrder: VendorSubOrder,
  masterOrder: Order,
  settings: StoreSettings
): string {
  const safeItems = Array.isArray(subOrder.items) ? subOrder.items : [];
  const itemCount = safeItems.reduce((s, i) => s + Number(i.qty || 0), 0);
  const itemLines = safeItems
    .map(
      (it, idx) =>
        `${idx + 1}. ${it.productName} (${it.variantLabel || it.unit}) x ${it.qty} = ₹${Number(it.total || 0).toLocaleString('en-IN')}`
    )
    .join('\n');

  return [
    `📦 *NEW VENDOR SUB-ORDER ALERT — ${(settings.storeName || 'Hardware House').toUpperCase()}*`,
    `*Sub-Order ID:* ${subOrder.subOrderId}`,
    `*Master Order ID:* ${subOrder.masterOrderId}`,
    `*Vendor:* ${subOrder.vendorName} (${subOrder.vendorCode})`,
    `--------------------------------`,
    `*Customer:* ${masterOrder.customerName || 'B2B Buyer'}`,
    `*Delivery Address:* ${masterOrder.customerAddress || masterOrder.address || ''}`,
    `*Item Count:* ${itemCount} units (${safeItems.length} lines)`,
    `--------------------------------`,
    itemLines,
    `--------------------------------`,
    `*Sub-Order Total:* ₹${Number(subOrder.grandTotal || 0).toLocaleString('en-IN')}`,
    `*Prepaid Advance (2x Delivery):* ₹${Number(subOrder.advanceAllocated || 0).toLocaleString('en-IN')}`,
    `*COD Balance to Collect:* ₹${Number(subOrder.codBalanceToCollect || 0).toLocaleString('en-IN')}`,
    ``,
    `⚠️ *ACTION REQUIRED:* Open Vendor Portal (/vendor), pack items, and upload the Mandatory Packing Video to unlock your Shipping Label.`,
  ].join('\n');
}

export async function triggerWhatsAppAutomationAlert(
  order: Order,
  settings: StoreSettings
): Promise<void> {
  const endpoint = settings.whatsappSettings?.automationEndpointUrl?.trim();
  if (!endpoint) return;
  try {
    await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'NEW_B2B_MASTER_ORDER',
        masterOrderId: order.id,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        grandTotal: order.grandTotal,
        advancePayableNow: order.advancePayableNow,
        remainingCodBalance: order.remainingCodBalance,
        subOrders: (order.subOrders || []).map((s) => ({
          subOrderId: s.subOrderId,
          vendorCode: s.vendorCode,
          vendorName: s.vendorName,
          vendorPhone: s.vendorPhone,
          itemCount: s.items.reduce((sum, i) => sum + i.qty, 0),
          grandTotal: s.grandTotal,
          codBalanceToCollect: s.codBalanceToCollect,
        })),
      }),
    });
  } catch {
    // Non-blocking alert trigger
  }
}

export function getDiscountPercent(price: number, mrp: number): number {
  if (!mrp || mrp <= price) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export function formatRupees(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  if (showDecimals) {
    return `₹${safe.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `₹${Math.round(safe).toLocaleString('en-IN')}`;
}
