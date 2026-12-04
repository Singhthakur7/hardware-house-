import { INITIAL_STORE_STATE } from '../data/initialData';
import { Order, Product, StoreSettings, StoreState } from '../types/store';

const STORAGE_KEY = 'hardware_house_store_v1';

// In-memory fallback for restricted Android WebViews where localStorage might throw
let memoryFallback: StoreState | null = null;

/**
 * Clean Store Service Layer
 * -------------------------
 * Currently backed by safe localStorage + in-memory fallback.
 * To connect Firebase Realtime Database later, replace loadState / saveState
 * with ref(db, 'store') listeners and set()/update() calls while keeping the
 * exact same exported contract.
 */
export const storeService = {
  loadState(): StoreState {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<StoreState>;
          const merged: StoreState = {
            ...INITIAL_STORE_STATE,
            ...parsed,
            settings: {
              ...INITIAL_STORE_STATE.settings,
              ...(parsed.settings || {}),
            },
            profile: {
              ...INITIAL_STORE_STATE.profile,
              ...(parsed.profile || {}),
            },
            products:
              Array.isArray(parsed.products) && parsed.products.length > 0
                ? parsed.products
                : INITIAL_STORE_STATE.products,
            categories:
              Array.isArray(parsed.categories) && parsed.categories.length > 0
                ? parsed.categories
                : INITIAL_STORE_STATE.categories,
            banners:
              Array.isArray(parsed.banners) && parsed.banners.length > 0
                ? parsed.banners
                : INITIAL_STORE_STATE.banners,
            notifications:
              Array.isArray(parsed.notifications)
                ? parsed.notifications
                : INITIAL_STORE_STATE.notifications,
            cart: Array.isArray(parsed.cart)
              ? parsed.cart.map((c) => ({
                  productId: c.productId,
                  vendorId: c.vendorId || 'hardware-house-inhouse',
                  vendorName: c.vendorName || 'Hardware House',
                  quantity: c.quantity,
                }))
              : [],
            wishlist: Array.isArray(parsed.wishlist) ? parsed.wishlist : [],
            orders: Array.isArray(parsed.orders) ? parsed.orders : [],
            transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
            suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
            walletBalance:
              typeof parsed.walletBalance === 'number' ? parsed.walletBalance : 0,
          };
          memoryFallback = merged;
          return merged;
        }
      }
    } catch {
      // Restricted WebView or corrupted JSON — fall back safely
    }

    if (memoryFallback) {
      return memoryFallback;
    }

    memoryFallback = JSON.parse(JSON.stringify(INITIAL_STORE_STATE)) as StoreState;
    return memoryFallback;
  },

  saveState(state: StoreState): void {
    memoryFallback = state;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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
 * Avoids window.open (blocked in iFrames/WebViews) and avoids custom URI schemes
 * that trigger ERR_UNKNOWN_URL_SCHEME.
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
  qty?: number
): string {
  const count = qty ?? product.moq;
  return [
    `Hello *${settings.storeName}* (${settings.location}),`,
    `I want to enquire about this hardware item:`,
    ``,
    `*Product:* ${product.name}`,
    `*Sold by:* ${product.vendorName || settings.storeName}`,
    `*Price:* ₹${product.price} / ${product.unit}`,
    `*Quantity:* ${count} units (MOQ: ${product.moq})`,
    `*Approx Total:* ₹${(product.price * count).toLocaleString('en-IN')}`,
    ``,
    `Please confirm availability and delivery timeline.`,
  ].join('\n');
}

export function buildOrderWhatsAppMessage(order: Order, settings: StoreSettings): string {
  const itemLines = order.items
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.name} [${item.vendorName || settings.storeName}] (${item.unit}) x ${item.quantity} = ₹${item.subtotal.toLocaleString('en-IN')}`
    )
    .join('\n');

  return [
    `🛠️ *NEW ORDER — ${settings.storeName.toUpperCase()}*`,
    `*Order ID:* ${order.id}`,
    `*Date:* ${order.createdAt}`,
    `--------------------------------`,
    `*Customer:* ${order.customerName}`,
    `*Mobile:* ${order.mobile}`,
    `*Delivery Address:* ${order.address}`,
    `*Payment Mode:* ${order.paymentMode}`,
    `--------------------------------`,
    `*Items Ordered:*`,
    itemLines,
    `--------------------------------`,
    `*Subtotal:* ₹${order.subtotal.toLocaleString('en-IN')}`,
    `*Delivery:* ${order.deliveryCharge === 0 ? 'FREE' : `₹${order.deliveryCharge}`}`,
    `*Grand Total:* ₹${order.total.toLocaleString('en-IN')}`,
    ``,
    `Please confirm dispatch from ${settings.location}.`,
  ].join('\n');
}

export function getDiscountPercent(price: number, mrp: number): number {
  if (!mrp || mrp <= price) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export function formatRupees(amount: number, showDecimals = false): string {
  if (showDecimals) {
    return `₹${amount.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}
