import {
  ref,
  onValue,
  set,
  update,
  remove,
  Unsubscribe,
} from 'firebase/database';
import { rtdb, isFirebaseConfigured } from '../firebase';
import {
  INITIAL_PRODUCTS,
  INITIAL_SETTINGS,
} from '../data/initialData';
import {
  IN_HOUSE_VENDOR_ID,
  IN_HOUSE_VENDOR_NAME,
  sanitizeImageUrl,
} from '../config';
import {
  ArtworkKey,
  Order,
  OrderStatus,
  Product,
  StoreSettings,
  Vendor,
  VendorItemStatus,
} from '../types/store';

export interface MarketplaceSnapshot {
  vendors: Vendor[];
  products: Product[];
  orders: Order[];
  settings: StoreSettings;
  isLiveFirebase: boolean;
  firebaseHasProducts: boolean;
}

const LOCAL_MV_KEY = 'hardware_house_multivendor_db_v1';

interface LocalMvDb {
  vendors: Record<string, Vendor>;
  products: Record<string, Product>;
  orders: Record<string, Order>;
  storeSettings: StoreSettings;
}

let memoryDb: LocalMvDb | null = null;
const localListeners = new Set<() => void>();

function notifyLocalListeners() {
  localListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
}

function getDefaultLocalDb(): LocalMvDb {
  const productsMap: Record<string, Product> = {};
  INITIAL_PRODUCTS.forEach((p) => {
    productsMap[p.id] = p;
  });
  return {
    vendors: {},
    products: productsMap,
    orders: {},
    storeSettings: { ...INITIAL_SETTINGS },
  };
}

function loadLocalDb(): LocalMvDb {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LOCAL_MV_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalMvDb>;
        const merged: LocalMvDb = {
          vendors: parsed.vendors || {},
          products:
            parsed.products && Object.keys(parsed.products).length > 0
              ? parsed.products
              : getDefaultLocalDb().products,
          orders: parsed.orders || {},
          storeSettings: {
            ...INITIAL_SETTINGS,
            ...(parsed.storeSettings || {}),
          },
        };
        memoryDb = merged;
        return merged;
      }
    }
  } catch {
    // fallback to memory
  }
  if (memoryDb) return memoryDb;
  memoryDb = getDefaultLocalDb();
  return memoryDb;
}

function saveLocalDb(next: LocalMvDb) {
  memoryDb = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCAL_MV_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage restrictions
  }
  notifyLocalListeners();
}

function inferArtworkKey(categoryId: string, artworkKey?: ArtworkKey): ArtworkKey {
  if (artworkKey) return artworkKey;
  if (categoryId === 'door-fitting') return 'butt-hinge';
  if (categoryId === 'locks') return 'mortise-lock';
  return 'drywall-screw';
}

export function normalizeProduct(raw: Partial<Product> & { productId?: string; id?: string }): Product {
  const id = raw.productId || raw.id || `prod-${Date.now()}`;
  const categoryId = raw.categoryId || raw.category || 'fasteners';
  const name = raw.title || raw.name || 'Untitled Hardware Product';
  const stock = typeof raw.stock === 'number' ? raw.stock : raw.inStock === false ? 0 : 50;
  const isActive = raw.isActive !== undefined ? Boolean(raw.isActive) : true;
  const inStock = raw.inStock !== undefined ? Boolean(raw.inStock) && stock > 0 : stock > 0;
  const cleanImage = sanitizeImageUrl(raw.imageUrl || raw.images?.[0]);

  return {
    id,
    productId: id,
    vendorId: raw.vendorId || IN_HOUSE_VENDOR_ID,
    vendorName: raw.vendorName || IN_HOUSE_VENDOR_NAME,
    name,
    title: name,
    categoryId,
    category: categoryId,
    subCategory: raw.subCategory || 'General',
    price: Number(raw.price) || 0,
    mrp: Math.max(Number(raw.price) || 0, Number(raw.mrp) || Number(raw.price) || 0),
    stock,
    unit: raw.unit || '1 Unit',
    moq: Math.max(1, Number(raw.moq) || 1),
    inStock,
    isActive,
    approvalStatus: raw.approvalStatus || 'approved',
    ordersPlaced: raw.ordersPlaced || 'New Listing',
    rating: raw.rating || '0.0 (0 reviews)',
    deliveryText: raw.deliveryText || 'Est. delivery in 3–6 days',
    description:
      raw.description || 'Quality hardware product listed on Hardware House Marketplace.',
    specifications: Array.isArray(raw.specifications) ? raw.specifications : [],
    imageUrl: cleanImage,
    images: cleanImage ? [cleanImage] : [],
    artworkKey: inferArtworkKey(categoryId, raw.artworkKey),
    popular: raw.popular ?? true,
    createdAt: raw.createdAt || new Date().toISOString(),
  };
}

export function normalizeOrder(raw: Partial<Order> & { orderId?: string; id?: string }): Order {
  const id = raw.orderId || raw.id || `HH-${Date.now()}`;
  const items = Array.isArray(raw.items)
    ? raw.items.map((item) => {
        const qty = Number(item.qty ?? item.quantity ?? 1);
        const price = Number(item.price ?? 0);
        const title = item.title || item.name || 'Hardware Item';
        return {
          productId: item.productId,
          vendorId: item.vendorId || IN_HOUSE_VENDOR_ID,
          vendorName: item.vendorName || IN_HOUSE_VENDOR_NAME,
          name: title,
          title,
          unit: item.unit || '1 Unit',
          price,
          quantity: qty,
          qty,
          subtotal: Number(item.subtotal ?? price * qty),
          vendorItemStatus: item.vendorItemStatus || 'pending',
        };
      })
    : [];

  const subtotal =
    typeof raw.subtotal === 'number'
      ? raw.subtotal
      : items.reduce((s, i) => s + i.subtotal, 0);
  const deliveryCharge = typeof raw.deliveryCharge === 'number' ? raw.deliveryCharge : 0;
  const totalAmount =
    typeof raw.totalAmount === 'number'
      ? raw.totalAmount
      : typeof raw.total === 'number'
      ? raw.total
      : subtotal + deliveryCharge;
  const orderStatus = (raw.orderStatus || raw.status || 'Pending') as OrderStatus;
  const paymentMethod = raw.paymentMethod || raw.paymentMode || 'Cash on Delivery';
  const phone = raw.phone || raw.mobile || '';

  return {
    id,
    orderId: id,
    createdAt: raw.createdAt || new Date().toISOString(),
    customerName: raw.customerName || 'Customer',
    mobile: phone,
    phone,
    address: raw.address || 'Dadri, Greater Noida',
    paymentMode: paymentMethod,
    paymentMethod,
    items,
    subtotal,
    deliveryCharge,
    total: totalAmount,
    totalAmount,
    status: orderStatus,
    orderStatus,
  };
}

function serializeProductForFirebase(product: Product) {
  const norm = normalizeProduct(product);
  return {
    id: norm.id,
    productId: norm.id,
    vendorId: norm.vendorId,
    vendorName: norm.vendorName,
    title: norm.name,
    name: norm.name,
    category: norm.categoryId,
    categoryId: norm.categoryId,
    subCategory: norm.subCategory,
    price: norm.price,
    mrp: norm.mrp,
    stock: norm.stock,
    unit: norm.unit,
    moq: norm.moq,
    inStock: norm.inStock,
    isActive: norm.isActive,
    approvalStatus: norm.approvalStatus,
    ordersPlaced: norm.ordersPlaced,
    rating: norm.rating,
    deliveryText: norm.deliveryText,
    description: norm.description,
    specifications: norm.specifications,
    imageUrl: norm.imageUrl || '',
    images: norm.imageUrl ? [norm.imageUrl] : [],
    artworkKey: norm.artworkKey,
    popular: Boolean(norm.popular),
    createdAt: norm.createdAt || new Date().toISOString(),
  };
}

function serializeOrderForFirebase(order: Order) {
  const norm = normalizeOrder(order);
  return {
    id: norm.id,
    orderId: norm.id,
    customerName: norm.customerName,
    phone: norm.phone,
    mobile: norm.phone,
    address: norm.address,
    items: norm.items,
    subtotal: norm.subtotal,
    deliveryCharge: norm.deliveryCharge,
    totalAmount: norm.totalAmount,
    total: norm.totalAmount,
    paymentMethod: norm.paymentMethod,
    paymentMode: norm.paymentMethod,
    orderStatus: norm.orderStatus,
    status: norm.orderStatus,
    createdAt: norm.createdAt,
  };
}

export const marketplaceService = {
  isLiveFirebase(): boolean {
    return Boolean(isFirebaseConfigured && rtdb);
  },

  subscribe(callback: (snapshot: MarketplaceSnapshot) => void): () => void {
    // Live Firebase Realtime Database mode
    if (isFirebaseConfigured && rtdb) {
      let vendors: Vendor[] = [];
      let fbProducts: Product[] = [];
      let orders: Order[] = [];
      let settings: StoreSettings = { ...INITIAL_SETTINGS };

      const emit = () => {
        callback({
          vendors,
          products: fbProducts,
          orders,
          settings,
          isLiveFirebase: true,
          firebaseHasProducts: fbProducts.length > 0,
        });
      };

      const unsubs: Unsubscribe[] = [];

      unsubs.push(
        onValue(ref(rtdb, 'vendors'), (snap) => {
          const val = snap.val() as Record<string, Vendor> | null;
          vendors = val
            ? Object.values(val).sort((a, b) =>
                (b.createdAt || '').localeCompare(a.createdAt || '')
              )
            : [];
          emit();
        })
      );

      unsubs.push(
        onValue(ref(rtdb, 'products'), (snap) => {
          const val = snap.val() as Record<string, Partial<Product>> | null;
          fbProducts = val
            ? Object.entries(val)
                .map(([key, item]) => normalizeProduct({ ...item, productId: item.productId || key, id: item.id || key }))
                .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
            : [];
          emit();
        })
      );

      unsubs.push(
        onValue(ref(rtdb, 'orders'), (snap) => {
          const val = snap.val() as Record<string, Partial<Order>> | null;
          orders = val
            ? Object.entries(val)
                .map(([key, item]) => normalizeOrder({ ...item, orderId: item.orderId || key, id: item.id || key }))
                .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
            : [];
          emit();
        })
      );

      unsubs.push(
        onValue(ref(rtdb, 'storeSettings'), (snap) => {
          const val = snap.val() as Partial<StoreSettings> | null;
          const merged: StoreSettings = {
            ...INITIAL_SETTINGS,
            ...(val || {}),
          };
          if (val?.supportPhone && !val?.displayPhone) {
            merged.displayPhone = val.supportPhone;
          }
          if (val?.displayPhone && !val?.supportPhone) {
            merged.supportPhone = val.displayPhone;
          }
          settings = merged;
          emit();
        })
      );

      return () => {
        unsubs.forEach((u) => u());
      };
    }

    // Local fallback mode (pre-Firebase config) with cross-tab live sync
    const emitLocal = () => {
      const db = loadLocalDb();
      const vendors = Object.values(db.vendors).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      const products = Object.values(db.products)
        .map((p) => normalizeProduct(p))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      const orders = Object.values(db.orders)
        .map((o) => normalizeOrder(o))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      callback({
        vendors,
        products,
        orders,
        settings: db.storeSettings,
        isLiveFirebase: false,
        firebaseHasProducts: products.length > 0,
      });
    };

    emitLocal();
    localListeners.add(emitLocal);

    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_MV_KEY) {
        emitLocal();
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      localListeners.delete(emitLocal);
      window.removeEventListener('storage', onStorage);
    };
  },

  // --- VENDORS CRUD ---
  async saveVendor(vendor: Vendor): Promise<void> {
    if (isFirebaseConfigured && rtdb) {
      await set(ref(rtdb, `vendors/${vendor.vendorId}`), vendor);
      return;
    }
    const db = loadLocalDb();
    saveLocalDb({
      ...db,
      vendors: { ...db.vendors, [vendor.vendorId]: vendor },
    });
  },

  async updateVendor(vendorId: string, patch: Partial<Vendor>): Promise<void> {
    if (isFirebaseConfigured && rtdb) {
      await update(ref(rtdb, `vendors/${vendorId}`), patch);
      return;
    }
    const db = loadLocalDb();
    const existing = db.vendors[vendorId];
    if (!existing) return;
    saveLocalDb({
      ...db,
      vendors: { ...db.vendors, [vendorId]: { ...existing, ...patch } },
    });
  },

  async deleteVendor(vendorId: string): Promise<void> {
    if (isFirebaseConfigured && rtdb) {
      await remove(ref(rtdb, `vendors/${vendorId}`));
      return;
    }
    const db = loadLocalDb();
    const nextVendors = { ...db.vendors };
    delete nextVendors[vendorId];
    saveLocalDb({ ...db, vendors: nextVendors });
  },

  // --- PRODUCTS CRUD ---
  async saveProduct(product: Product): Promise<void> {
    const payload = serializeProductForFirebase(product);
    if (isFirebaseConfigured && rtdb) {
      await set(ref(rtdb, `products/${payload.productId}`), payload);
      return;
    }
    const db = loadLocalDb();
    saveLocalDb({
      ...db,
      products: { ...db.products, [payload.productId]: normalizeProduct(payload) },
    });
  },

  async updateProduct(productId: string, patch: Partial<Product>): Promise<void> {
    if (isFirebaseConfigured && rtdb) {
      const cleanPatch: Record<string, unknown> = { ...patch };
      if (patch.name !== undefined) cleanPatch.title = patch.name;
      if (patch.title !== undefined) cleanPatch.name = patch.title;
      if (patch.categoryId !== undefined) cleanPatch.category = patch.categoryId;
      if (patch.stock !== undefined && patch.inStock === undefined) {
        cleanPatch.inStock = patch.stock > 0;
      }
      await update(ref(rtdb, `products/${productId}`), cleanPatch);
      return;
    }
    const db = loadLocalDb();
    const existing = db.products[productId];
    if (!existing) return;
    const updated = normalizeProduct({ ...existing, ...patch });
    saveLocalDb({
      ...db,
      products: { ...db.products, [productId]: updated },
    });
  },

  async deleteProduct(productId: string): Promise<void> {
    if (isFirebaseConfigured && rtdb) {
      await remove(ref(rtdb, `products/${productId}`));
      return;
    }
    const db = loadLocalDb();
    const nextProducts = { ...db.products };
    delete nextProducts[productId];
    saveLocalDb({ ...db, products: nextProducts });
  },

  async seedStarterCatalogToFirebase(): Promise<void> {
    if (!isFirebaseConfigured || !rtdb) return;
    const updates: Record<string, unknown> = {};
    INITIAL_PRODUCTS.forEach((p) => {
      updates[`products/${p.id}`] = serializeProductForFirebase(p);
    });
    await update(ref(rtdb), updates);
  },

  // --- ORDERS CRUD ---
  async createOrder(order: Order): Promise<void> {
    const payload = serializeOrderForFirebase(order);
    if (isFirebaseConfigured && rtdb) {
      await set(ref(rtdb, `orders/${payload.orderId}`), payload);
      return;
    }
    const db = loadLocalDb();
    saveLocalDb({
      ...db,
      orders: { ...db.orders, [payload.orderId]: normalizeOrder(payload) },
    });
  },

  async updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
    if (isFirebaseConfigured && rtdb) {
      await update(ref(rtdb, `orders/${orderId}`), {
        orderStatus: status,
        status,
      });
      return;
    }
    const db = loadLocalDb();
    const existing = db.orders[orderId];
    if (!existing) return;
    saveLocalDb({
      ...db,
      orders: {
        ...db.orders,
        [orderId]: { ...existing, orderStatus: status, status },
      },
    });
  },

  async updateVendorOrderItemsStatus(
    order: Order,
    vendorId: string,
    nextItemStatus: VendorItemStatus
  ): Promise<void> {
    // STRICT DATA ISOLATION: only mutate items belonging strictly to vendorId
    const updatedItems = order.items.map((item) =>
      item.vendorId === vendorId
        ? { ...item, vendorItemStatus: nextItemStatus }
        : item
    );

    if (isFirebaseConfigured && rtdb) {
      await update(ref(rtdb, `orders/${order.orderId}`), {
        items: updatedItems,
      });
      return;
    }
    const db = loadLocalDb();
    const existing = db.orders[order.orderId];
    if (!existing) return;
    saveLocalDb({
      ...db,
      orders: {
        ...db.orders,
        [order.orderId]: { ...existing, items: updatedItems },
      },
    });
  },

  // --- GLOBAL STORE SETTINGS ---
  async saveStoreSettings(settings: StoreSettings): Promise<void> {
    const payload: StoreSettings = {
      ...settings,
      supportPhone: settings.supportPhone || settings.displayPhone,
      displayPhone: settings.displayPhone || settings.supportPhone,
    };
    if (isFirebaseConfigured && rtdb) {
      await set(ref(rtdb, 'storeSettings'), payload);
      return;
    }
    const db = loadLocalDb();
    saveLocalDb({
      ...db,
      storeSettings: payload,
    });
  },
};

/**
 * Computes which products are visible on the public Customer Storefront:
 * - isActive === true
 * - approvalStatus === "approved"
 * - Either In-House Hardware House product OR the product's vendor exists with isActive === true
 */
export function getStorefrontVisibleProducts(
  allProducts: Product[],
  vendors: Vendor[],
  isLiveFirebase: boolean,
  firebaseHasProducts: boolean
): Product[] {
  const vendorActiveMap = new Map<string, boolean>();
  vendors.forEach((v) => vendorActiveMap.set(v.vendorId, Boolean(v.isActive)));

  const sourceList =
    isLiveFirebase && !firebaseHasProducts ? INITIAL_PRODUCTS : allProducts;

  return sourceList.filter((p) => {
    if (!p.isActive) return false;
    if (p.approvalStatus !== 'approved') return false;
    if (p.vendorId === IN_HOUSE_VENDOR_ID) return true;
    // External vendor product: MUST have an active vendor record
    return vendorActiveMap.get(p.vendorId) === true;
  });
}
