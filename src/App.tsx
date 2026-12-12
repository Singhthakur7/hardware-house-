import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Category,
  CustomerAuthSession,
  Order,
  OrderStatus,
  PaymentMethodChoice,
  PaymentMode,
  PortalView,
  Product,
  ProductVariant,
  ProfileSubScreen,
  PromoBanner,
  StoreSettings,
  StoreState,
  UserProfile,
  Vendor,
  VendorItemStatus,
} from './types/store';
import { IN_HOUSE_VENDOR_ID, IN_HOUSE_VENDOR_NAME } from './config';
import {
  getCartItemKey,
  storeService,
  triggerWhatsAppAutomationAlert,
} from './services/storeService';
import {
  DEFAULT_COURIER_PARTNERS,
  getStorefrontVisibleProducts,
  marketplaceService,
  MarketplaceSnapshot,
} from './services/marketplaceService';
import { walletService } from './services/walletService';
import {
  getPushPermissionStatus,
  identifyCustomerPushUser,
  initPushNotifications,
  logoutPushUser,
  PushPermissionStatus,
  requestPushAlertPermission,
  triggerNewOrderPushAlerts,
  triggerOrderStatusPushAlert,
  triggerPackingVideoApprovedAlert,
  triggerPackingVideoRejectedAlert,
  triggerPackingVideoUploadedAlert,
} from './lib/notifications';
import { useAppNavigation } from './hooks/useAppNavigation';
import { SplashScreen } from './components/SplashScreen';
import { Toast, ToastMessage } from './components/Toast';
import { BottomNav } from './components/BottomNav';
import {
  AdminPinModal,
  EditProfileModal,
  LogoutConfirmModal,
  NotificationsModal,
  OffersModal,
} from './components/AppModals';
import { CartDrawerModal } from './components/CartDrawerModal';
import { InvoiceReceiptModal } from './components/InvoiceReceiptModal';
import { HomeScreen } from './screens/HomeScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';
import { ProductDetailsScreen } from './screens/ProductDetailsScreen';
import { CartScreen } from './screens/CartScreen';
import { WalletScreen } from './screens/WalletScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { ProfileSubScreens } from './screens/ProfileSubScreens';
import { AdminPanel } from './screens/AdminPanel';
import { SuperAdminPortal } from './portals/SuperAdminPortal';
import { VendorAdminPortal } from './portals/VendorAdminPortal';
import { CustomerLoginScreen } from './screens/CustomerLoginScreen';
import { BrandLogo } from './components/HardwareArtwork';
import {
  clearCustomerSession,
  isCustomerSessionComplete,
  loadCustomerSession,
  normalizeIndianPhone,
  updateCustomerSessionFields,
} from './lib/customerAuth';

const SPLASH_SESSION_KEY = 'hardware_house_splash_shown_v1';

function detectPortalFromUrl(): PortalView {
  if (typeof window === 'undefined') return 'storefront';
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (
    path.startsWith('/super-admin') ||
    path === '/admin' ||
    path.startsWith('/admin/') ||
    hash.startsWith('#/super-admin') ||
    hash === '#/admin' ||
    hash.startsWith('#/admin/')
  ) {
    return 'super-admin';
  }
  if (
    path.startsWith('/vendor-admin') ||
    path === '/vendor' ||
    path.startsWith('/vendor/') ||
    hash.startsWith('#/vendor-admin') ||
    hash === '#/vendor' ||
    hash.startsWith('#/vendor/')
  ) {
    return 'vendor-admin';
  }
  if (
    path === '/login' ||
    path.startsWith('/login/') ||
    hash === '#/login' ||
    hash.startsWith('#/login/')
  ) {
    return 'customer-login';
  }
  return 'storefront';
}

export default function App() {
  const [portalView, setPortalView] = useState<PortalView>(() =>
    detectPortalFromUrl()
  );
  const [store, setStore] = useState<StoreState>(() => {
    const base = storeService.loadState();
    const savedSession = loadCustomerSession();
    if (!savedSession) return base;
    return {
      ...base,
      profile: {
        ...base.profile,
        id: savedSession.id || base.profile.id,
        name: savedSession.name || base.profile.name,
        email: savedSession.email || base.profile.email,
        phone: savedSession.phone || base.profile.phone,
        shopName: savedSession.shop_name || base.profile.shopName,
        gstin: savedSession.buyer_gstin || base.profile.gstin,
        address: savedSession.address || base.profile.address,
        city: savedSession.city || base.profile.city,
        pincode: savedSession.pincode || base.profile.pincode,
      },
    };
  });
  const [customerSession, setCustomerSession] =
    useState<CustomerAuthSession | null>(() => loadCustomerSession());
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [loginRedirect, setLoginRedirect] = useState<{
    target: 'home' | 'checkout' | 'cart-drawer' | 'orders' | 'profile';
    reason?: string;
  } | null>(null);
  const [mvSnapshot, setMvSnapshot] = useState<MarketplaceSnapshot>({
    vendors: store.vendors || [],
    products: store.products,
    orders: store.orders,
    payouts: [],
    courierPartners: DEFAULT_COURIER_PARTNERS,
    settings: store.settings,
    themeSettings: store.themeSettings,
    isLiveFirebase: marketplaceService.isLiveFirebase(),
    firebaseHasProducts: true,
  });
  const [selectedBrand, setSelectedBrand] = useState<string>('all');

  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (detectPortalFromUrl() !== 'storefront') return false;
    if (!isCustomerSessionComplete(loadCustomerSession())) return false;
    try {
      return !window.sessionStorage.getItem(SPLASH_SESSION_KEY);
    } catch {
      return true;
    }
  });
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [pushPermission, setPushPermission] = useState<PushPermissionStatus>(
    () => getPushPermissionStatus()
  );
  const toastTimerRef = useRef<number | null>(null);

  const isCustomerAuthenticated = isCustomerSessionComplete(customerSession);

  // Verify persistent localStorage customer session on mount before unlocking any customer route
  useEffect(() => {
    const verified = loadCustomerSession();
    if (isCustomerSessionComplete(verified) && verified) {
      setCustomerSession(verified);
      setStore((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          id: verified.id || prev.profile.id,
          name: verified.name,
          email: verified.email,
          phone: verified.phone,
          shopName: verified.shop_name || prev.profile.shopName || '',
          gstin: verified.buyer_gstin || prev.profile.gstin || '',
          address: verified.address || prev.profile.address || '',
          city: verified.city || prev.profile.city || '',
          pincode: verified.pincode || prev.profile.pincode || '',
        },
      }));
    } else {
      setCustomerSession(null);
    }
    setAuthChecked(true);
  }, []);

  // Sync live wallet_balance from Supabase for the logged-in buyer (default ₹0.00)
  useEffect(() => {
    let active = true;
    const phone = customerSession?.phone || store.profile.phone;
    const userId = customerSession?.id || store.profile.id;
    if (!isCustomerAuthenticated || (!phone && !userId)) {
      setStore((prev) =>
        prev.walletBalance === 0 ? prev : { ...prev, walletBalance: 0 }
      );
      return;
    }
    void walletService
      .fetchCustomerWalletBalance({ userId, phone })
      .then((liveBal) => {
        if (!active) return;
        setStore((prev) =>
          prev.walletBalance === liveBal ? prev : { ...prev, walletBalance: liveBal }
        );
      })
      .catch(() => {
        // Keep current balance on transient network error
      });
    return () => {
      active = false;
    };
  }, [isCustomerAuthenticated, customerSession?.id, customerSession?.phone]);

  const {
    route,
    goBack,
    navigateTab,
    openCategory,
    selectCategoryInPlace,
    openProduct,
    openProfileSubScreen,
    openModal,
    replaceModal,
    closeModal,
    openAdmin,
    closeAdmin,
  } = useAppNavigation(
    portalView === 'storefront' && authChecked && isCustomerAuthenticated
  );

  // Keep portalView synced with browser back/forward & hash changes
  useEffect(() => {
    const syncPortal = () => {
      setPortalView(detectPortalFromUrl());
    };
    window.addEventListener('popstate', syncPortal);
    window.addEventListener('hashchange', syncPortal);
    return () => {
      window.removeEventListener('popstate', syncPortal);
      window.removeEventListener('hashchange', syncPortal);
    };
  }, []);

  // Automatically unlock /login if user already has a valid verified session
  useEffect(() => {
    if (authChecked && portalView === 'customer-login' && isCustomerAuthenticated) {
      setPortalView('storefront');
      try {
        window.history.replaceState({ portal: 'storefront' }, '', '/#/home');
      } catch {
        // ignore
      }
    }
  }, [authChecked, portalView, isCustomerAuthenticated]);

  // Subscribe to live store data sync
  useEffect(() => {
    const unsubscribe = marketplaceService.subscribe((snapshot) => {
      setMvSnapshot(snapshot);
    });
    return () => unsubscribe();
  }, []);

  // Persist customer-local data (cart, wishlist, wallet, profile, banners, categories)
  useEffect(() => {
    storeService.saveState(store);
  }, [store]);

  // Initialize push notifications safely once on load & tag verified customer on storefront
  useEffect(() => {
    initPushNotifications();
    if (portalView === 'storefront' && isCustomerAuthenticated && customerSession?.phone) {
      identifyCustomerPushUser(customerSession.phone, customerSession.id);
    }
  }, [portalView, isCustomerAuthenticated, customerSession?.phone, customerSession?.id]);

  const showToast = useCallback(
    (text: string, type: 'success' | 'info' | 'error' = 'success') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, type });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 2600);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleEnableOrderAlerts = useCallback(async () => {
    const result = await requestPushAlertPermission();
    setPushPermission(result.status);
    if (result.granted) {
      const activePhone = customerSession?.phone || store.profile.phone;
      if (activePhone) {
        identifyCustomerPushUser(activePhone, customerSession?.id || store.profile.id);
      }
      showToast('Order alerts enabled! You will receive live updates.', 'success');
    } else if (result.status === 'denied') {
      showToast(
        'Alerts are blocked in your browser settings. Enable notifications to receive live order updates.',
        'info'
      );
    } else {
      showToast('Order alerts are not supported in this preview window.', 'info');
    }
  }, [showToast, store.profile.phone, store.profile.id, customerSession?.phone, customerSession?.id]);

  // Portal Navigation Helpers (/admin, /vendor, /login, /)
  const navigateToPortal = useCallback((target: PortalView) => {
    setPortalView(target);
    try {
      const nextUrl =
        target === 'super-admin'
          ? '/admin'
          : target === 'vendor-admin'
          ? '/vendor'
          : target === 'customer-login'
          ? '/login'
          : '/#/home';
      window.history.pushState({ portal: target }, '', nextUrl);
    } catch {
      // ignore in restricted WebView
    }
  }, []);

  const openCustomerLogin = useCallback(
    (
      target: 'home' | 'checkout' | 'cart-drawer' | 'orders' | 'profile' = 'home',
      reason?: string
    ) => {
      setLoginRedirect({ target, reason });
      navigateToPortal('customer-login');
    },
    [navigateToPortal]
  );

  const handleCustomerLoginSuccess = useCallback(
    (session: CustomerAuthSession) => {
      setCustomerSession(session);
      setStore((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          id: session.id || prev.profile.id,
          name: session.name,
          email: session.email,
          phone: session.phone,
          shopName: session.shop_name || prev.profile.shopName || '',
          gstin: session.buyer_gstin || prev.profile.gstin || '',
          address: session.address || prev.profile.address || '',
          city: session.city || prev.profile.city || '',
          pincode: session.pincode || prev.profile.pincode || '',
        },
      }));
      identifyCustomerPushUser(session.phone, session.id);

      const redirect = loginRedirect;
      setLoginRedirect(null);
      navigateToPortal('storefront');

      setTimeout(() => {
        if (redirect?.target === 'checkout') {
          navigateTab('cart');
          setTimeout(() => openModal('checkout'), 40);
        } else if (redirect?.target === 'cart-drawer') {
          openModal('cart-drawer');
        } else if (redirect?.target === 'orders') {
          navigateTab('profile');
          setTimeout(() => openProfileSubScreen('orders'), 40);
        } else if (redirect?.target === 'profile') {
          navigateTab('profile');
        } else {
          navigateTab('home');
        }
      }, 30);
    },
    [loginRedirect, navigateToPortal, navigateTab, openModal, openProfileSubScreen]
  );

  const handleOpenProfileSubScreenGuarded = useCallback(
    (sub: ProfileSubScreen) => {
      if (sub === 'orders' && !customerSession) {
        openCustomerLogin(
          'orders',
          'Sign in with your mobile number to view your live order history.'
        );
        return;
      }
      openProfileSubScreen(sub);
    },
    [customerSession, openCustomerLogin, openProfileSubScreen]
  );

  const handleFinishSplash = useCallback(() => {
    setShowSplash(false);
    try {
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // Safe fallback in restricted WebViews
    }
  }, []);

  // Live merged settings (including dynamic courier partners) & storefront-approved active products
  const liveSettings = useMemo<StoreSettings>(
    () => ({
      ...mvSnapshot.settings,
      courierPartners: mvSnapshot.courierPartners,
    }),
    [mvSnapshot.settings, mvSnapshot.courierPartners]
  );
  const liveVendors = mvSnapshot.vendors;
  const liveAllProducts = mvSnapshot.products;
  const liveOrders = mvSnapshot.orders;

  const visibleStorefrontProducts = useMemo(
    () => getStorefrontVisibleProducts(liveAllProducts, liveVendors),
    [liveAllProducts, liveVendors]
  );

  // Permanent Storefront Privacy Blocklist: vendor shop/owner names must NEVER leak as storefront brands
  const excludedVendorNames = useMemo(() => {
    const blocked = new Set<string>([
      'hardware house',
      'n/a',
      'na',
      '-',
      'none',
      'unknown',
    ]);
    if (liveSettings.storeName?.trim()) {
      blocked.add(liveSettings.storeName.trim().toLowerCase());
    }
    if (IN_HOUSE_VENDOR_NAME?.trim()) {
      blocked.add(IN_HOUSE_VENDOR_NAME.trim().toLowerCase());
    }
    liveVendors.forEach((v) => {
      if (v.shopName?.trim()) blocked.add(v.shopName.trim().toLowerCase());
      if (v.ownerName?.trim()) blocked.add(v.ownerName.trim().toLowerCase());
    });
    liveAllProducts.forEach((p) => {
      if (p.vendorName?.trim()) blocked.add(p.vendorName.trim().toLowerCase());
    });
    return blocked;
  }, [liveVendors, liveAllProducts, liveSettings.storeName]);

  // Dynamic Product Brand Filter Options for Customer Storefront (strictly product brands, zero vendor names)
  const brandOptions = useMemo(() => {
    const map = new Map<string, string>();
    const addCandidate = (raw?: string, productVendorName?: string) => {
      const cleaned = (raw || '').trim();
      if (!cleaned) return;
      const lower = cleaned.toLowerCase();
      if (excludedVendorNames.has(lower)) return;
      if (
        productVendorName &&
        lower === productVendorName.trim().toLowerCase()
      ) {
        return;
      }
      if (!map.has(lower)) {
        map.set(lower, cleaned);
      }
    };

    visibleStorefrontProducts.forEach((p) => {
      const topBrand = (p as Product & { brand?: string }).brand;
      addCandidate(topBrand, p.vendorName);
      if (Array.isArray(p.variants)) {
        p.variants.forEach((v) => addCandidate(v.brand, p.vendorName));
      }
      if (Array.isArray(p.specifications)) {
        p.specifications.forEach((s) => {
          if (s.key?.trim().toLowerCase() === 'brand') {
            addCandidate(s.value, p.vendorName);
          }
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [visibleStorefrontProducts, excludedVendorNames]);

  // Reset selected brand filter if that brand no longer has approved products
  useEffect(() => {
    if (
      selectedBrand !== 'all' &&
      !brandOptions.some(
        (b) => b.toLowerCase() === selectedBrand.toLowerCase()
      )
    ) {
      setSelectedBrand('all');
    }
  }, [selectedBrand, brandOptions]);

  // Cart Helpers (variant-aware + MOQ-enforced + preserves vendorId & vendorName)
  const getCartQty = useCallback(
    (productId: string) =>
      store.cart
        .filter((item) => item.productId === productId)
        .reduce((sum, item) => sum + item.quantity, 0),
    [store.cart]
  );

  const getVariantCartQty = useCallback(
    (productId: string, variantId?: string) => {
      const key = getCartItemKey(productId, variantId);
      const exactMatch = store.cart.find(
        (c) => (c.cartItemKey || getCartItemKey(c.productId, c.variantId)) === key
      );
      if (exactMatch) return exactMatch.quantity;
      // Fallback for legacy single-variant cart entries
      if (!variantId) {
        return store.cart.find((c) => c.productId === productId)?.quantity || 0;
      }
      return 0;
    },
    [store.cart]
  );

  const totalCartBadgeCount = useMemo(
    () => store.cart.reduce((sum, item) => sum + item.quantity, 0),
    [store.cart]
  );

  const handleAddToCart = useCallback(
    (product: Product) => {
      const primaryVariant = product.variants?.[0];
      const variantId = primaryVariant?.id;
      const key = getCartItemKey(product.id, variantId);
      const sellPrice =
        primaryVariant?.sellingPrice ??
        primaryVariant?.price ??
        product.sellingPrice ??
        product.price;
      const vendPrice =
        primaryVariant?.vendorPrice ??
        product.vendorPrice ??
        primaryVariant?.price ??
        product.price;

      setStore((prev) => {
        const existing = prev.cart.find(
          (c) =>
            (c.cartItemKey || getCartItemKey(c.productId, c.variantId)) === key
        );
        const nextCart = existing
          ? prev.cart.map((c) =>
              (c.cartItemKey || getCartItemKey(c.productId, c.variantId)) === key
                ? {
                    ...c,
                    cartItemKey: key,
                    variantId,
                    variantLabel: primaryVariant?.label || product.unit,
                    unit: primaryVariant?.unit || product.unit,
                    brand: primaryVariant?.brand || 'Hardware House',
                    sku: primaryVariant?.sku || product.sku,
                    hsnCode: product.hsnCode || '',
                    unitPrice: sellPrice,
                    vendorPrice: vendPrice,
                    sellingPrice: sellPrice,
                    mrp: primaryVariant?.mrp || product.mrp,
                    vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                    vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                    quantity: c.quantity + 1,
                  }
                : c
            )
          : [
              ...prev.cart,
              {
                cartItemKey: key,
                productId: product.id,
                variantId,
                variantLabel: primaryVariant?.label || product.unit,
                unit: primaryVariant?.unit || product.unit,
                brand: primaryVariant?.brand || 'Hardware House',
                sku: primaryVariant?.sku || product.sku,
                hsnCode: product.hsnCode || '',
                unitPrice: sellPrice,
                vendorPrice: vendPrice,
                sellingPrice: sellPrice,
                mrp: primaryVariant?.mrp || product.mrp,
                vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                quantity: product.moq,
              },
            ];
        return { ...prev, cart: nextCart };
      });
      void marketplaceService.incrementAddToCartCount(product.id);
      showToast(
        `Added ${product.moq} ${product.moq === 1 ? 'unit' : 'units'} of ${product.name}`,
        'success'
      );
    },
    [showToast]
  );

  const handleAddToCartWithQty = useCallback(
    (product: Product, qty: number, variant: ProductVariant) => {
      const safeQty = Math.max(product.moq, qty);
      const key = getCartItemKey(product.id, variant.id);
      const sellPrice =
        variant.sellingPrice ??
        variant.price ??
        product.sellingPrice ??
        product.price;
      const vendPrice =
        variant.vendorPrice ??
        product.vendorPrice ??
        variant.price ??
        product.price;

      setStore((prev) => {
        const exists = prev.cart.some(
          (c) =>
            (c.cartItemKey || getCartItemKey(c.productId, c.variantId)) === key
        );
        const nextCart = exists
          ? prev.cart.map((c) =>
              (c.cartItemKey || getCartItemKey(c.productId, c.variantId)) === key
                ? {
                    ...c,
                    cartItemKey: key,
                    variantId: variant.id,
                    variantLabel: variant.label,
                    unit: variant.unit,
                    brand: variant.brand,
                    sku: variant.sku || product.sku,
                    hsnCode: product.hsnCode || '',
                    unitPrice: sellPrice,
                    vendorPrice: vendPrice,
                    sellingPrice: sellPrice,
                    mrp: variant.mrp,
                    vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                    vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                    quantity: safeQty,
                  }
                : c
            )
          : [
              ...prev.cart,
              {
                cartItemKey: key,
                productId: product.id,
                variantId: variant.id,
                variantLabel: variant.label,
                unit: variant.unit,
                brand: variant.brand,
                sku: variant.sku || product.sku,
                hsnCode: product.hsnCode || '',
                unitPrice: sellPrice,
                vendorPrice: vendPrice,
                sellingPrice: sellPrice,
                mrp: variant.mrp,
                vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                quantity: safeQty,
              },
            ];
        return { ...prev, cart: nextCart };
      });
      void marketplaceService.incrementAddToCartCount(product.id);
      showToast(
        `Added ${safeQty} × ${variant.label} (${product.name})`,
        'success'
      );
    },
    [showToast]
  );

  const handleUpdateCartQty = useCallback((product: Product, nextQty: number) => {
    const primaryVariant = product.variants?.[0];
    const key = getCartItemKey(product.id, primaryVariant?.id);

    setStore((prev) => {
      if (nextQty <= 0) {
        return {
          ...prev,
          cart: prev.cart.filter((c) => c.productId !== product.id),
        };
      }
      const safeQty = Math.max(product.moq, nextQty);
      const exists = prev.cart.some((c) => c.productId === product.id);
      const nextCart = exists
        ? prev.cart.map((c, idx) =>
            c.productId === product.id &&
            idx === prev.cart.findIndex((x) => x.productId === product.id)
              ? {
                  ...c,
                  cartItemKey: c.cartItemKey || key,
                  vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                  vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                  quantity: safeQty,
                }
              : c
          )
        : [
            ...prev.cart,
            {
              cartItemKey: key,
              productId: product.id,
              variantId: primaryVariant?.id,
              variantLabel: primaryVariant?.label || product.unit,
              unit: primaryVariant?.unit || product.unit,
              brand: primaryVariant?.brand || 'Hardware House',
              sku: primaryVariant?.sku,
              hsnCode: product.hsnCode || '',
              unitPrice: primaryVariant?.price || product.price,
              mrp: primaryVariant?.mrp || product.mrp,
              vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
              vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
              quantity: safeQty,
            },
          ];
      return { ...prev, cart: nextCart };
    });
  }, []);

  const handleUpdateCartItemQty = useCallback(
    (cartItemKey: string, product: Product, nextQty: number) => {
      setStore((prev) => {
        if (nextQty <= 0) {
          return {
            ...prev,
            cart: prev.cart.filter(
              (c) =>
                (c.cartItemKey || getCartItemKey(c.productId, c.variantId)) !==
                cartItemKey
            ),
          };
        }
        const safeQty = Math.max(product.moq, nextQty);
        return {
          ...prev,
          cart: prev.cart.map((c) =>
            (c.cartItemKey || getCartItemKey(c.productId, c.variantId)) ===
            cartItemKey
              ? { ...c, quantity: safeQty }
              : c
          ),
        };
      });
    },
    []
  );

  const handleRemoveCartItem = useCallback(
    (cartItemKey: string) => {
      setStore((prev) => ({
        ...prev,
        cart: prev.cart.filter(
          (c) =>
            (c.cartItemKey || getCartItemKey(c.productId, c.variantId)) !==
              cartItemKey && c.productId !== cartItemKey
        ),
      }));
      showToast('Item removed from cart', 'info');
    },
    [showToast]
  );

  // Wishlist toggle
  const handleToggleWishlist = useCallback(
    (productId: string) => {
      setStore((prev) => {
        const exists = prev.wishlist.includes(productId);
        const nextWishlist = exists
          ? prev.wishlist.filter((id) => id !== productId)
          : [productId, ...prev.wishlist];
        return { ...prev, wishlist: nextWishlist };
      });
      const wasIn = store.wishlist.includes(productId);
      showToast(
        wasIn ? 'Removed from wishlist' : 'Saved to your wishlist',
        'info'
      );
    },
    [store.wishlist, showToast]
  );

  // Checkout & Place Order -> Live saves to `customers`, `master_orders`, and `sub_orders`
  const handlePlaceOrder = useCallback(
    async (details: {
      customerName: string;
      email?: string;
      shopName?: string;
      buyerGstin?: string;
      mobile: string;
      address: string;
      paymentMode: PaymentMode;
      paymentMethodChoice?: PaymentMethodChoice;
      gstEnabled?: boolean;
      advanceUpiRef?: string;
    }) => {
      const snapshots = store.cart
        .map((entry) => {
          const p = visibleStorefrontProducts.find(
            (item) => item.id === entry.productId
          );
          if (!p) return null;
          const matchedVariant =
            p.variants?.find((v) => v.id === entry.variantId) ||
            p.variants?.[0];
          const sellingPrice =
            typeof entry.sellingPrice === 'number' && entry.sellingPrice > 0
              ? entry.sellingPrice
              : matchedVariant
              ? matchedVariant.sellingPrice ?? matchedVariant.price
              : p.sellingPrice ?? p.price;
          const vendorPrice =
            typeof entry.vendorPrice === 'number' && entry.vendorPrice > 0
              ? entry.vendorPrice
              : matchedVariant
              ? matchedVariant.vendorPrice ?? matchedVariant.price
              : p.vendorPrice ?? p.price;
          const unitPrice = sellingPrice;
          const variantLabel =
            entry.variantLabel ||
            matchedVariant?.label ||
            entry.unit ||
            p.unit;
          const lineTotal = unitPrice * entry.quantity;
          const vendorLineTotal = vendorPrice * entry.quantity;
          const vId = p.vendorId || entry.vendorId || IN_HOUSE_VENDOR_ID;
          const vObj = liveVendors.find(
            (v) => v.id === vId || v.vendorId === vId
          );
          const vCode =
            p.vendorCode || entry.vendorCode || vObj?.vendorCode || 'V001';

          return {
            productId: p.id,
            productName: p.name,
            name: p.name,
            title: p.name,
            variantId: entry.variantId || matchedVariant?.id,
            variantLabel,
            unit: entry.unit || matchedVariant?.unit || p.unit,
            brand: entry.brand || matchedVariant?.brand,
            sku: entry.sku || matchedVariant?.sku || p.sku,
            hsnCode: (p.hsnCode || entry.hsnCode || '').trim(),
            hsn_code: (p.hsnCode || entry.hsnCode || '').trim(),
            vendorId: vId,
            vendorCode: vCode,
            vendorName: p.vendorName || entry.vendorName || IN_HOUSE_VENDOR_NAME,
            qty: entry.quantity,
            quantity: entry.quantity,
            vendorPrice,
            vendor_price: vendorPrice,
            sellingPrice,
            selling_price: sellingPrice,
            unitPrice,
            price: unitPrice,
            vendorTotal: vendorLineTotal,
            vendor_total: vendorLineTotal,
            total: lineTotal,
            subtotal: lineTotal,
            vendorItemStatus: 'pending' as VendorItemStatus,
          };
        })
        .filter(Boolean) as Order['items'];

      if (snapshots.length === 0) {
        throw new Error(
          'Your cart items could not be matched. Please refresh and try again.'
        );
      }

      const upiRef = details.advanceUpiRef || 'UPI-ADV-VERIFIED';
      const effectiveSettings: StoreSettings = {
        ...liveSettings,
        enableGST: Boolean(
          details.gstEnabled ??
            liveSettings.gstSettings?.enableGst ??
            liveSettings.enableGST
        ),
        gstSettings: {
          ...liveSettings.gstSettings,
          enableGst: Boolean(
            details.gstEnabled ??
              liveSettings.gstSettings?.enableGst ??
              liveSettings.enableGST
          ),
        },
      };

      const resolvedEmail =
        details.email || customerSession?.email || store.profile.email || '';
      const resolvedShopName =
        details.shopName ||
        store.profile.shopName ||
        customerSession?.shop_name ||
        details.customerName;
      const resolvedBuyerGstin = (
        details.buyerGstin !== undefined
          ? details.buyerGstin
          : store.profile.gstin || customerSession?.buyer_gstin || ''
      )
        .trim()
        .toUpperCase();
      const pinMatch = details.address.match(/\b(\d{6})\b/);
      const resolvedPincode =
        (pinMatch ? pinMatch[1] : undefined) ||
        store.profile.pincode ||
        customerSession?.pincode ||
        '';

      try {
        const createdOrder = await marketplaceService.placeLiveOrderInSupabase({
          profile: {
            ...store.profile,
            name: details.customerName,
            email: resolvedEmail,
            shopName: resolvedShopName,
            gstin: resolvedBuyerGstin || undefined,
            phone: details.mobile,
            address: details.address,
            pincode: resolvedPincode || undefined,
          },
          items: snapshots,
          vendors: liveVendors,
          settings: effectiveSettings,
          paymentMethodLabel: details.paymentMode,
          paymentMethodChoice: details.paymentMethodChoice,
          advanceUpiRef: upiRef,
        });

        void triggerWhatsAppAutomationAlert(createdOrder, liveSettings);
        identifyCustomerPushUser(details.mobile, customerSession?.id || store.profile.id);
        triggerNewOrderPushAlerts(createdOrder);

        // Persist updated delivery address, shop & GSTIN details into the active customer session for future checkouts
        const updatedSess = updateCustomerSessionFields({
          name: details.customerName,
          email: resolvedEmail,
          shop_name: resolvedShopName,
          buyer_gstin: resolvedBuyerGstin,
          address: details.address,
          pincode: resolvedPincode,
        });
        if (updatedSess) {
          setCustomerSession(updatedSess);
        }

        const isPrepaidOrder = createdOrder.remainingCodBalance <= 0;

        setStore((prev) => ({
          ...prev,
          cart: [],
          profile: {
            ...prev.profile,
            name: details.customerName,
            email: resolvedEmail,
            shopName: resolvedShopName,
            gstin: resolvedBuyerGstin,
            phone: details.mobile,
            address: details.address,
            pincode: resolvedPincode || prev.profile.pincode,
          },
          notifications: [
            {
              id: `notif-order-${Date.now()}`,
              title: `Master Order ${createdOrder.id} Placed`,
              message: isPrepaidOrder
                ? `Fulfilled in ${(createdOrder.subOrders || []).length} shipment(s). Paid Full Prepaid: ₹${createdOrder.advancePayableNow.toLocaleString('en-IN')}.`
                : `Fulfilled in ${(createdOrder.subOrders || []).length} shipment(s). Advance Paid: ₹${createdOrder.advancePayableNow.toLocaleString('en-IN')} · COD Balance: ₹${createdOrder.remainingCodBalance.toLocaleString('en-IN')}.`,
              time: 'Just now',
              read: false,
            },
            ...prev.notifications,
          ],
        }));

        setConfirmedOrder(createdOrder);
        replaceModal('order-confirmed');
      } catch (err) {
        console.error('[handlePlaceOrder] Live order placement failed:', err);
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Could not place order. Please try again.';
        showToast(msg, 'error');
        throw err instanceof Error ? err : new Error(msg);
      }
    },
    [
      store.cart,
      store.profile,
      customerSession,
      visibleStorefrontProducts,
      liveVendors,
      liveSettings,
      replaceModal,
      showToast,
    ]
  );

  // Sync live Supabase wallet balance into app state (Admin-Approved Top-Up System)
  const handleSyncWalletBalance = useCallback((liveBalance: number) => {
    const safeBal =
      Number.isFinite(liveBalance) && liveBalance >= 0
        ? Math.round(liveBalance * 100) / 100
        : 0;
    setStore((prev) =>
      prev.walletBalance === safeBal ? prev : { ...prev, walletBalance: safeBal }
    );
  }, []);

  // Profile updates
  const handleSaveProfile = useCallback(
    (updated: UserProfile) => {
      setStore((prev) => ({ ...prev, profile: updated }));
      const updatedSess = updateCustomerSessionFields({
        name: updated.name,
        email: updated.email,
        shop_name: updated.shopName,
        buyer_gstin: updated.gstin || '',
        phone: updated.phone,
        address: updated.address,
        pincode: updated.pincode,
        city: updated.city,
      });
      if (updatedSess) {
        setCustomerSession(updatedSess);
      }
      void marketplaceService.upsertCustomerProfile({
        name: updated.name,
        email: updated.email,
        shopName: updated.shopName || updated.name,
        gstin: updated.gstin || '',
        phone: updated.phone,
        address: updated.address,
        pincode: updated.pincode,
        city: updated.city,
      });
      if (updated.phone) {
        identifyCustomerPushUser(updated.phone, updatedSess?.id || updated.id);
      }
      closeModal();
      showToast('Profile updated!', 'success');
    },
    [closeModal, showToast]
  );

  const handleAddSuggestion = useCallback(
    (item: { productName: string; brand: string; notes: string }) => {
      const nowLabel = new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      setStore((prev) => ({
        ...prev,
        suggestions: [
          {
            id: `sug-${Date.now()}`,
            ...item,
            createdAt: nowLabel,
          },
          ...prev.suggestions,
        ],
      }));
      showToast('Product suggestion saved! Thank you.', 'success');
    },
    [showToast]
  );

  const handleResetSession = useCallback(() => {
    clearCustomerSession();
    setCustomerSession(null);
    logoutPushUser();
    setStore((prev) => storeService.resetCustomerData(prev));
    setConfirmedOrder(null);
    setLoginRedirect(null);
    closeModal();
    setPortalView('customer-login');
    try {
      window.history.replaceState({ portal: 'customer-login' }, '', '/login');
    } catch {
      // ignore in restricted WebView
    }
    showToast('Logged out successfully', 'info');
  }, [closeModal, showToast]);

  const handleMarkNotificationsRead = useCallback(() => {
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  // Quick-PIN Admin handlers
  const handleQuickAdminSaveProduct = useCallback((product: Product) => {
    void marketplaceService.saveProduct(product);
  }, []);

  const handleQuickAdminDeleteProduct = useCallback((productId: string) => {
    void marketplaceService.deleteProduct(productId);
    setStore((prev) => ({
      ...prev,
      cart: prev.cart.filter((c) => c.productId !== productId),
      wishlist: prev.wishlist.filter((id) => id !== productId),
    }));
  }, []);

  const handleQuickAdminToggleStock = useCallback(
    (productId: string) => {
      const target = liveAllProducts.find((p) => p.id === productId);
      if (!target) return;
      void marketplaceService.updateProduct(productId, {
        inStock: !target.inStock,
        stock: !target.inStock ? Math.max(10, target.stock) : 0,
      });
    },
    [liveAllProducts]
  );

  const handleQuickAdminSaveCategories = useCallback((categories: Category[]) => {
    setStore((prev) => ({ ...prev, categories }));
  }, []);

  const handleQuickAdminUpdateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      void marketplaceService.updateOrderStatus(orderId, status);
      showToast(`Order ${orderId} marked ${status}`, 'success');
    },
    [showToast]
  );

  const handleQuickAdminSaveSettings = useCallback((settings: StoreSettings) => {
    void marketplaceService.saveStoreSettings(settings);
  }, []);

  const handleQuickAdminSaveBanners = useCallback((banners: PromoBanner[]) => {
    setStore((prev) => ({ ...prev, banners }));
  }, []);

  // Sync 3-Color Theme Settings to CSS Custom Properties dynamically
  useEffect(() => {
    const t = liveSettings.themeSettings || mvSnapshot.themeSettings;
    if (!t || typeof document === 'undefined') return;
    document.documentElement.style.setProperty(
      '--brand-primary',
      t.primaryColor || '#F97316'
    );
    document.documentElement.style.setProperty(
      '--brand-secondary',
      t.secondaryColor || '#1E293B'
    );
    document.documentElement.style.setProperty(
      '--brand-accent',
      t.accentColor || '#EA580C'
    );
  }, [liveSettings.themeSettings, mvSnapshot.themeSettings]);

  // Customer order history strictly filtered by the logged-in customer's verified phone number
  const customerOrders = useMemo(() => {
    if (!customerSession?.phone) return [];
    const targetPhone = normalizeIndianPhone(customerSession.phone);
    return liveOrders.filter((order) => {
      const orderPhone = normalizeIndianPhone(
        order.customerPhone || order.phone || order.mobile || ''
      );
      return orderPhone === targetPhone;
    });
  }, [liveOrders, customerSession?.phone]);

  // Track lightweight product_views whenever a customer opens a product detail page
  useEffect(() => {
    if (portalView === 'storefront' && route.productId) {
      void marketplaceService.incrementProductView(route.productId);
    }
  }, [portalView, route.productId]);

  // ==================== PORTAL 1: SUPER ADMIN (/admin & /super-admin) ====================
  if (portalView === 'super-admin') {
    return (
      <>
        <SuperAdminPortal
          vendors={liveVendors}
          products={liveAllProducts}
          orders={liveOrders}
          payouts={mvSnapshot.payouts}
          courierPartners={mvSnapshot.courierPartners}
          categories={store.categories}
          settings={liveSettings}
          isLiveFirebase={mvSnapshot.isLiveFirebase}
          firebaseHasProducts={mvSnapshot.firebaseHasProducts}
          onBackToStore={() => navigateToPortal('storefront')}
          onSaveVendor={async (v: Vendor) => {
            await marketplaceService.saveVendor(v);
          }}
          onUpdateVendor={(id, patch) =>
            marketplaceService.updateVendor(id, patch)
          }
          onDeleteVendor={(id) => marketplaceService.deleteVendor(id)}
          onSaveProduct={(p: Product) => marketplaceService.saveProduct(p)}
          onUpdateProduct={(id, patch) =>
            marketplaceService.updateProduct(id, patch)
          }
          onDeleteProduct={(id) => marketplaceService.deleteProduct(id)}
          onUpdateOrderStatus={(id, status, rtoReason) =>
            marketplaceService.updateOrderStatus(id, status, rtoReason)
          }
          onApproveSubOrderVideo={async (masterId, subId) => {
            await marketplaceService.approveSubOrderVideo(masterId, subId);
            const matchedOrder = liveOrders.find(
              (o) => o.id === masterId || o.orderId === masterId
            );
            const matchedSub = matchedOrder?.subOrders?.find(
              (s) => s.subOrderId === subId
            );
            const fallbackCode =
              subId.match(/-(V\d+)$/i)?.[1]?.toUpperCase() || '';
            const vCode = matchedSub?.vendorCode || fallbackCode;
            if (vCode) {
              triggerPackingVideoApprovedAlert(vCode, subId);
            }
          }}
          onRejectSubOrderVideo={async (masterId, subId, note) => {
            await marketplaceService.rejectSubOrderVideo(masterId, subId, note);
            const matchedOrder = liveOrders.find(
              (o) => o.id === masterId || o.orderId === masterId
            );
            const matchedSub = matchedOrder?.subOrders?.find(
              (s) => s.subOrderId === subId
            );
            const fallbackCode =
              subId.match(/-(V\d+)$/i)?.[1]?.toUpperCase() || '';
            const vCode = matchedSub?.vendorCode || fallbackCode;
            if (vCode) {
              triggerPackingVideoRejectedAlert(vCode, subId, note);
            }
          }}
          onToggleSubOrderClaimHold={async (masterId, subId, holdForClaim) => {
            await marketplaceService.toggleSubOrderClaimHold(
              masterId,
              subId,
              holdForClaim
            );
          }}
          onUpdateSubOrderStatus={async (masterId, subId, status, rtoReason) => {
            await marketplaceService.updateSubOrderStatus(
              masterId,
              subId,
              status,
              rtoReason
            );
            if (
              status === 'Ready for Dispatch' ||
              status === 'In Transit' ||
              status === 'Delivered'
            ) {
              const matchedOrder = liveOrders.find(
                (o) => o.id === masterId || o.orderId === masterId
              );
              const customerPhone =
                matchedOrder?.customerPhone ||
                matchedOrder?.phone ||
                matchedOrder?.mobile ||
                '';
              if (customerPhone) {
                triggerOrderStatusPushAlert(customerPhone, subId, status);
              }
            }
          }}
          onConfirmSubOrderStock={(params) =>
            marketplaceService.confirmSubOrderStockAvailability(params)
          }
          onGenerateSubOrderAwb={(params) =>
            marketplaceService.generateSubOrderAwbAndInvoices(params)
          }
          onRestockSubOrder={(masterId, subId) =>
            marketplaceService.restockRtoSubOrder(masterId, subId)
          }
          onRestockMasterOrder={(masterId) =>
            marketplaceService.restockRtoMasterOrder(masterId)
          }
          onRecordPayout={async (input) => {
            await marketplaceService.recordVendorPayout(input);
          }}
          onCleanExpiredVideos={() =>
            marketplaceService.cleanExpiredPackingVideosNow()
          }
          onUpdateOrderCourier={(params) =>
            marketplaceService.updateOrderCourierDetails(params)
          }
          onUpdateStockInline={(params) =>
            marketplaceService.updateProductStockInline(params)
          }
          onSaveCourierPartner={(partner) =>
            marketplaceService.saveCourierPartner(partner)
          }
          onDeleteCourierPartner={(partnerId) =>
            marketplaceService.deleteCourierPartner(partnerId)
          }
          onSaveSettings={(s) => marketplaceService.saveStoreSettings(s)}
          onShowToast={showToast}
        />
        <Toast toast={toast} />
      </>
    );
  }

  // ==================== PORTAL 2: VENDOR / NORMAL ADMIN (/vendor & /vendor-admin) ====================
  if (portalView === 'vendor-admin') {
    return (
      <>
        <VendorAdminPortal
          vendors={liveVendors}
          products={liveAllProducts}
          orders={liveOrders}
          payouts={mvSnapshot.payouts}
          categories={store.categories}
          settings={liveSettings}
          onBackToStore={() => navigateToPortal('storefront')}
          onSaveProduct={(p: Product) => marketplaceService.saveProduct(p)}
          onUpdateProduct={(id, patch) =>
            marketplaceService.updateProduct(id, patch)
          }
          onDeleteProduct={(id) => marketplaceService.deleteProduct(id)}
          onUpdateVendor={(id, patch) =>
            marketplaceService.updateVendor(id, patch)
          }
          onUploadSubOrderVideo={async (
            masterId,
            subId,
            url,
            name,
            publicId
          ) => {
            await marketplaceService.uploadSubOrderPackingVideo(
              masterId,
              subId,
              url,
              name,
              publicId
            );
            const matchedOrder = liveOrders.find(
              (o) => o.id === masterId || o.orderId === masterId
            );
            const matchedSub = matchedOrder?.subOrders?.find(
              (s) => s.subOrderId === subId
            );
            const fallbackCode =
              subId.match(/-(V\d+)$/i)?.[1]?.toUpperCase() || 'VENDOR';
            triggerPackingVideoUploadedAlert(
              matchedSub?.vendorCode || fallbackCode,
              subId
            );
          }}
          onConfirmSubOrderStock={(params) =>
            marketplaceService.confirmSubOrderStockAvailability(params)
          }
          onGenerateSubOrderAwb={(params) =>
            marketplaceService.generateSubOrderAwbAndInvoices(params)
          }
          onUpdateSubOrderBoxes={(params) =>
            marketplaceService.updateSubOrderBoxCount(params)
          }
          onUpdateSubOrderStatus={async (masterId, subId, status, rtoReason) => {
            await marketplaceService.updateSubOrderStatus(
              masterId,
              subId,
              status,
              rtoReason
            );
            if (
              status === 'Ready for Dispatch' ||
              status === 'In Transit' ||
              status === 'Delivered'
            ) {
              const matchedOrder = liveOrders.find(
                (o) => o.id === masterId || o.orderId === masterId
              );
              const customerPhone =
                matchedOrder?.customerPhone ||
                matchedOrder?.phone ||
                matchedOrder?.mobile ||
                '';
              if (customerPhone) {
                triggerOrderStatusPushAlert(customerPhone, subId, status);
              }
            }
          }}
          onRestockSubOrder={(masterId, subId) =>
            marketplaceService.restockRtoSubOrder(masterId, subId)
          }
          onUpdateVendorOrderStatus={(order, vendorId, status) =>
            marketplaceService.updateVendorOrderItemsStatus(
              order,
              vendorId,
              status
            )
          }
          onUpdateStockInline={(params) =>
            marketplaceService.updateProductStockInline(params)
          }
          onShowToast={showToast}
        />
        <Toast toast={toast} />
      </>
    );
  }

  // ==================== AUTH CHECK LOADING STATE (PREVENTS FLASH OF PROTECTED CONTENT) ====================
  if (!authChecked) {
    return (
      <div className="min-h-[100dvh] w-full bg-neutral-200/80 md:py-4 flex items-center justify-center">
        <div className="app-viewport relative w-full md:max-w-[430px] md:h-[min(860px,calc(100dvh-32px))] md:rounded-[30px] md:shadow-2xl md:border md:border-neutral-300/80 bg-white overflow-hidden flex flex-col items-center justify-center px-6 text-center">
          <div className="w-20 h-20 rounded-2xl bg-orange-50 border border-orange-100 p-2 shadow-sm flex items-center justify-center">
            <BrandLogo className="w-full h-full" />
          </div>
          <p className="mt-4 text-[17px] font-extrabold tracking-tight text-neutral-900">
            {liveSettings.storeName}
          </p>
          <div className="mt-3 w-6 h-6 rounded-full border-2 border-orange-200 border-t-[#E85D1A] animate-spin" />
        </div>
      </div>
    );
  }

  // ==================== STRICT FULL-SCREEN CUSTOMER LOGIN GATE ====================
  // Unauthenticated visitors on ANY customer route (/, /categories, /cart, /orders, /search, /product/*, /login)
  // see ONLY the Full-Screen Customer Login Screen — zero Header, zero BottomNav, zero Menus, zero Products.
  if (!isCustomerAuthenticated || portalView === 'customer-login') {
    return (
      <>
        <CustomerLoginScreen
          settings={liveSettings}
          reasonMessage={loginRedirect?.reason}
          strictGate={true}
          onLoginSuccess={handleCustomerLoginSuccess}
          onShowToast={showToast}
        />
        <Toast toast={toast} />
      </>
    );
  }

  // ==================== CUSTOMER STOREFRONT (/) ====================
  const activeProduct = route.productId
    ? visibleStorefrontProducts.find((p) => p.id === route.productId) || null
    : null;

  const showBottomNav =
    !route.adminOpen && !activeProduct && !route.profileSubScreen;

  return (
    <div className="min-h-[100dvh] w-full bg-neutral-200/80 md:py-4 flex items-center justify-center">
      {/* Edge-to-edge full screen on mobile; sleek 430px mobile app frame with subtle shadow on desktop */}
      <div className="app-viewport relative w-full md:max-w-[430px] md:h-[min(860px,calc(100dvh-32px))] md:rounded-[30px] md:shadow-2xl md:border md:border-neutral-300/80 bg-white overflow-hidden flex flex-col">
        {/* Main Active Screen */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {route.adminOpen ? (
            <AdminPanel
              products={liveAllProducts}
              categories={store.categories}
              orders={liveOrders}
              banners={store.banners}
              settings={liveSettings}
              onClose={closeAdmin}
              onSaveProduct={handleQuickAdminSaveProduct}
              onDeleteProduct={handleQuickAdminDeleteProduct}
              onToggleStock={handleQuickAdminToggleStock}
              onSaveCategories={handleQuickAdminSaveCategories}
              onUpdateOrderStatus={handleQuickAdminUpdateOrderStatus}
              onSaveSettings={handleQuickAdminSaveSettings}
              onSaveBanners={handleQuickAdminSaveBanners}
              onShowToast={showToast}
            />
          ) : activeProduct ? (
            <ProductDetailsScreen
              product={activeProduct}
              settings={liveSettings}
              excludedVendorNames={excludedVendorNames}
              isWishlisted={store.wishlist.includes(activeProduct.id)}
              getVariantCartQty={getVariantCartQty}
              onBack={goBack}
              onToggleWishlist={handleToggleWishlist}
              onAddToCartWithQty={handleAddToCartWithQty}
              onShowToast={showToast}
            />
          ) : route.tab === 'profile' && route.profileSubScreen ? (
            <ProfileSubScreens
              subScreen={route.profileSubScreen}
              orders={customerOrders}
              transactions={store.transactions}
              walletBalance={store.walletBalance}
              wishlistIds={store.wishlist}
              products={visibleStorefrontProducts}
              profile={store.profile}
              settings={liveSettings}
              suggestions={store.suggestions}
              onBack={goBack}
              onOpenProduct={openProduct}
              onToggleWishlist={handleToggleWishlist}
              onAddSuggestion={handleAddSuggestion}
              onCancelSubOrder={(params) =>
                marketplaceService.cancelSubOrderByBuyer(params)
              }
              onShowToast={showToast}
            />
          ) : route.tab === 'home' ? (
            <HomeScreen
              settings={liveSettings}
              categories={store.categories}
              products={visibleStorefrontProducts}
              banners={store.banners}
              notifications={store.notifications}
              brandOptions={brandOptions}
              selectedBrand={selectedBrand}
              excludedVendorNames={excludedVendorNames}
              cartCount={totalCartBadgeCount}
              onSelectBrand={setSelectedBrand}
              getCartQty={getCartQty}
              onOpenProduct={openProduct}
              onOpenCategory={(catId) => openCategory(catId, 'All')}
              onAddToCart={handleAddToCart}
              onUpdateCartQty={handleUpdateCartQty}
              onOpenNotifications={() => openModal('notifications')}
              onOpenOffers={() => openModal('offers')}
              onOpenCartDrawer={() => openModal('cart-drawer')}
              onOpenPortal={(portal) => navigateToPortal(portal)}
              showEnableAlertsBanner={pushPermission === 'default'}
              onEnableOrderAlerts={handleEnableOrderAlerts}
              customerSession={customerSession}
              onOpenCustomerLogin={() => openCustomerLogin('home')}
            />
          ) : route.tab === 'categories' ? (
            <CategoriesScreen
              categories={store.categories}
              products={visibleStorefrontProducts}
              selectedCategoryId={route.categoryId}
              selectedSubCategory={route.subCategory}
              brandOptions={brandOptions}
              selectedBrand={selectedBrand}
              excludedVendorNames={excludedVendorNames}
              onSelectBrand={setSelectedBrand}
              getCartQty={getCartQty}
              onSelectCategory={selectCategoryInPlace}
              onOpenProduct={openProduct}
              onAddToCart={handleAddToCart}
              onUpdateCartQty={handleUpdateCartQty}
            />
          ) : route.tab === 'cart' ? (
            <CartScreen
              cart={store.cart}
              products={visibleStorefrontProducts}
              vendors={liveVendors}
              profile={store.profile}
              settings={liveSettings}
              checkoutOpen={route.modal === 'checkout'}
              confirmedOrder={
                route.modal === 'order-confirmed' ? confirmedOrder : null
              }
              onStartShopping={() => navigateTab('categories', 'all')}
              onOpenProduct={openProduct}
              onUpdateCartItemQty={handleUpdateCartItemQty}
              onRemoveCartItem={handleRemoveCartItem}
              onOpenCheckout={() => openModal('checkout')}
              onCloseCheckout={closeModal}
              onPlaceOrder={handlePlaceOrder}
              onCloseOrderConfirmed={() => {
                setConfirmedOrder(null);
                closeModal();
                navigateTab('home');
              }}
              onShowToast={showToast}
              isLoggedIn={Boolean(customerSession)}
              onRequireLogin={() =>
                openCustomerLogin(
                  'checkout',
                  'Please sign in with your mobile number to complete checkout.'
                )
              }
            />
          ) : route.tab === 'wallet' ? (
            <WalletScreen
              balance={store.walletBalance}
              transactions={store.transactions}
              profile={store.profile}
              customerSession={customerSession}
              onBalanceSync={handleSyncWalletBalance}
              onRequireLogin={() =>
                openCustomerLogin(
                  'profile',
                  'Please sign in with your mobile number to submit a wallet top-up request.'
                )
              }
              onShowToast={showToast}
            />
          ) : (
            <ProfileScreen
              profile={store.profile}
              settings={liveSettings}
              walletBalance={store.walletBalance}
              ordersCount={customerOrders.length}
              wishlistCount={store.wishlist.length}
              onEditProfile={() => openModal('edit-profile')}
              onOpenWallet={() => navigateTab('wallet')}
              onOpenSubScreen={handleOpenProfileSubScreenGuarded}
              onOpenLogoutConfirm={() => openModal('logout-confirm')}
              onTriggerAdminPin={() => openModal('admin-pin')}
              onOpenPortal={(portal) => navigateToPortal(portal)}
              onShowToast={showToast}
              customerSession={customerSession}
              onOpenCustomerLogin={() => openCustomerLogin('profile')}
            />
          )}
        </div>

        {/* Fixed 5-Tab Bottom Navigation Bar */}
        {showBottomNav && (
          <BottomNav
            activeTab={route.tab}
            cartCount={totalCartBadgeCount}
            onSelectTab={(tab) => navigateTab(tab)}
          />
        )}

        {/* Slide-Over Cart & Billing Drawer (Accessible from Storefront Header) */}
        {route.modal === 'cart-drawer' && (
          <CartDrawerModal
            cart={store.cart}
            products={visibleStorefrontProducts}
            vendors={liveVendors}
            profile={store.profile}
            settings={liveSettings}
            onClose={closeModal}
            onProceedToCheckout={() => {
              closeModal();
              navigateTab('cart');
              setTimeout(() => {
                openModal('checkout');
              }, 20);
            }}
            onOpenProduct={openProduct}
            onUpdateCartItemQty={handleUpdateCartItemQty}
            onRemoveCartItem={handleRemoveCartItem}
            onPlaceOrder={handlePlaceOrder}
            onShowToast={showToast}
            isLoggedIn={Boolean(customerSession)}
            onRequireLogin={() => {
              closeModal();
              openCustomerLogin(
                'cart-drawer',
                'Please sign in with your mobile number to complete checkout.'
              );
            }}
          />
        )}

        {/* Instant Printable Tax / Estimate Invoice Receipt Modal (when order placed from Drawer or non-Cart tab) */}
        {route.modal === 'order-confirmed' &&
          (route.tab !== 'cart' || Boolean(activeProduct) || route.adminOpen) &&
          confirmedOrder && (
            <InvoiceReceiptModal
              order={confirmedOrder}
              settings={liveSettings}
              onClose={() => {
                setConfirmedOrder(null);
                closeModal();
              }}
              onShowToast={showToast}
            />
          )}

        {/* Route-Synced Modals (Android Back Button closes them cleanly) */}
        {route.modal === 'notifications' && (
          <NotificationsModal
            notifications={store.notifications}
            onClose={closeModal}
            onMarkAllRead={handleMarkNotificationsRead}
          />
        )}

        {route.modal === 'offers' && (
          <OffersModal
            settings={liveSettings}
            onClose={closeModal}
            onGoToCategory={(catId) => openCategory(catId, 'All')}
            onGoToWallet={() => navigateTab('wallet')}
          />
        )}

        {route.modal === 'edit-profile' && (
          <EditProfileModal
            profile={store.profile}
            onSave={handleSaveProfile}
            onClose={closeModal}
          />
        )}

        {route.modal === 'admin-pin' && (
          <AdminPinModal
            expectedPin={liveSettings.adminPin}
            onUnlock={() => {
              closeModal();
              setTimeout(() => openAdmin(), 20);
            }}
            onClose={closeModal}
          />
        )}

        {route.modal === 'logout-confirm' && (
          <LogoutConfirmModal
            onConfirm={handleResetSession}
            onClose={closeModal}
          />
        )}

        {/* Initial 1.2s Branded Splash Screen (once per session) */}
        {showSplash && (
          <SplashScreen
            storeName={liveSettings.storeName}
            location={liveSettings.location}
            onFinish={handleFinishSplash}
          />
        )}

        {/* WebView-safe In-App Toast */}
        <Toast toast={toast} />
      </div>
    </div>
  );
}
