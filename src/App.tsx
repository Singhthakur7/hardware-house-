import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Category,
  Order,
  OrderStatus,
  PaymentMode,
  PortalView,
  Product,
  PromoBanner,
  StoreSettings,
  StoreState,
  UserProfile,
  Vendor,
  VendorItemStatus,
} from './types/store';
import { IN_HOUSE_VENDOR_ID, IN_HOUSE_VENDOR_NAME } from './config';
import { storeService } from './services/storeService';
import {
  getStorefrontVisibleProducts,
  marketplaceService,
  MarketplaceSnapshot,
} from './services/marketplaceService';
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

const SPLASH_SESSION_KEY = 'hardware_house_splash_shown_v1';

function detectPortalFromUrl(): PortalView {
  if (typeof window === 'undefined') return 'storefront';
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (path.startsWith('/super-admin') || hash.startsWith('#/super-admin')) {
    return 'super-admin';
  }
  if (path.startsWith('/vendor-admin') || hash.startsWith('#/vendor-admin')) {
    return 'vendor-admin';
  }
  return 'storefront';
}

export default function App() {
  const [portalView, setPortalView] = useState<PortalView>(() =>
    detectPortalFromUrl()
  );
  const [store, setStore] = useState<StoreState>(() => storeService.loadState());
  const [mvSnapshot, setMvSnapshot] = useState<MarketplaceSnapshot>({
    vendors: store.vendors || [],
    products: store.products,
    orders: store.orders,
    settings: store.settings,
    isLiveFirebase: marketplaceService.isLiveFirebase(),
    firebaseHasProducts: true,
  });
  const [selectedVendorId, setSelectedVendorId] = useState<string>('all');

  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (detectPortalFromUrl() !== 'storefront') return false;
    try {
      return !window.sessionStorage.getItem(SPLASH_SESSION_KEY);
    } catch {
      return true;
    }
  });
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const {
    route,
    goBack,
    navigateTab,
    openCategory,
    selectCategoryInPlace,
    openProduct,
    openProfileSubScreen,
    openModal,
    closeModal,
    openAdmin,
    closeAdmin,
  } = useAppNavigation(portalView === 'storefront');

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

  // Subscribe to live Firebase Realtime Database (or seamless local sync fallback)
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

  // Portal Navigation Helpers (clean pathname URLs for Vercel SPA rewrite)
  const navigateToPortal = useCallback((target: PortalView) => {
    setPortalView(target);
    try {
      const nextUrl =
        target === 'super-admin'
          ? '/super-admin'
          : target === 'vendor-admin'
          ? '/vendor-admin'
          : '/#/home';
      window.history.pushState({ portal: target }, '', nextUrl);
    } catch {
      // ignore in restricted WebView
    }
  }, []);

  const handleFinishSplash = useCallback(() => {
    setShowSplash(false);
    try {
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // Safe fallback in restricted WebViews
    }
  }, []);

  // Live merged settings & storefront-approved active products
  const liveSettings = mvSnapshot.settings;
  const liveVendors = mvSnapshot.vendors;
  const liveAllProducts = mvSnapshot.products;
  const liveOrders = mvSnapshot.orders;

  const visibleStorefrontProducts = useMemo(
    () =>
      getStorefrontVisibleProducts(
        liveAllProducts,
        liveVendors,
        mvSnapshot.isLiveFirebase,
        mvSnapshot.firebaseHasProducts
      ),
    [
      liveAllProducts,
      liveVendors,
      mvSnapshot.isLiveFirebase,
      mvSnapshot.firebaseHasProducts,
    ]
  );

  // Active Store / Vendor Filter Options for Customer Storefront
  const vendorOptions = useMemo(() => {
    const map = new Map<string, string>();
    visibleStorefrontProducts.forEach((p) => {
      if (!map.has(p.vendorId)) {
        map.set(p.vendorId, p.vendorName || IN_HOUSE_VENDOR_NAME);
      }
    });
    // Also list active vendors so shoppers can browse shops cleanly
    liveVendors.forEach((v) => {
      if (v.isActive && !map.has(v.vendorId)) {
        map.set(v.vendorId, v.shopName);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [visibleStorefrontProducts, liveVendors]);

  // Reset selected vendor filter if that vendor becomes suspended/removed
  useEffect(() => {
    if (
      selectedVendorId !== 'all' &&
      !vendorOptions.some((v) => v.id === selectedVendorId)
    ) {
      setSelectedVendorId('all');
    }
  }, [selectedVendorId, vendorOptions]);

  // Cart Helpers (MOQ-enforced + preserves vendorId & vendorName)
  const getCartQty = useCallback(
    (productId: string) =>
      store.cart.find((item) => item.productId === productId)?.quantity || 0,
    [store.cart]
  );

  const totalCartBadgeCount = useMemo(
    () => store.cart.reduce((sum, item) => sum + item.quantity, 0),
    [store.cart]
  );

  const handleAddToCart = useCallback(
    (product: Product) => {
      setStore((prev) => {
        const existing = prev.cart.find((c) => c.productId === product.id);
        const nextCart = existing
          ? prev.cart.map((c) =>
              c.productId === product.id
                ? {
                    ...c,
                    vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                    vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                    quantity: c.quantity + 1,
                  }
                : c
            )
          : [
              ...prev.cart,
              {
                productId: product.id,
                vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                quantity: product.moq,
              },
            ];
        return { ...prev, cart: nextCart };
      });
      showToast(
        `Added ${product.moq} ${product.moq === 1 ? 'unit' : 'units'} of ${product.name}`,
        'success'
      );
    },
    [showToast]
  );

  const handleAddToCartWithQty = useCallback(
    (product: Product, qty: number) => {
      const safeQty = Math.max(product.moq, qty);
      setStore((prev) => {
        const exists = prev.cart.some((c) => c.productId === product.id);
        const nextCart = exists
          ? prev.cart.map((c) =>
              c.productId === product.id
                ? {
                    ...c,
                    vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                    vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                    quantity: safeQty,
                  }
                : c
            )
          : [
              ...prev.cart,
              {
                productId: product.id,
                vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                quantity: safeQty,
              },
            ];
        return { ...prev, cart: nextCart };
      });
      showToast(
        `Cart updated: ${safeQty} units of ${product.name}`,
        'success'
      );
    },
    [showToast]
  );

  const handleUpdateCartQty = useCallback((product: Product, nextQty: number) => {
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
        ? prev.cart.map((c) =>
            c.productId === product.id
              ? {
                  ...c,
                  vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
                  vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
                  quantity: safeQty,
                }
              : c
          )
        : [
            ...prev.cart,
            {
              productId: product.id,
              vendorId: product.vendorId || IN_HOUSE_VENDOR_ID,
              vendorName: product.vendorName || IN_HOUSE_VENDOR_NAME,
              quantity: safeQty,
            },
          ];
      return { ...prev, cart: nextCart };
    });
  }, []);

  const handleRemoveCartItem = useCallback(
    (productId: string) => {
      setStore((prev) => ({
        ...prev,
        cart: prev.cart.filter((c) => c.productId !== productId),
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

  // Checkout & Place Order -> Writes structured multi-vendor order directly to Firebase /orders
  const handlePlaceOrder = useCallback(
    (details: {
      customerName: string;
      mobile: string;
      address: string;
      paymentMode: PaymentMode;
    }) => {
      const snapshots = store.cart
        .map((entry) => {
          const p = visibleStorefrontProducts.find(
            (item) => item.id === entry.productId
          );
          if (!p) return null;
          return {
            productId: p.id,
            vendorId: p.vendorId || entry.vendorId || IN_HOUSE_VENDOR_ID,
            vendorName: p.vendorName || entry.vendorName || IN_HOUSE_VENDOR_NAME,
            name: p.name,
            title: p.name,
            unit: p.unit,
            price: p.price,
            quantity: entry.quantity,
            qty: entry.quantity,
            subtotal: p.price * entry.quantity,
            vendorItemStatus: 'pending' as VendorItemStatus,
          };
        })
        .filter(Boolean) as Order['items'];

      if (snapshots.length === 0) return;

      const subtotal = snapshots.reduce((sum, i) => sum + i.subtotal, 0);
      const deliveryCharge =
        subtotal >= liveSettings.freeDeliveryThreshold
          ? 0
          : liveSettings.deliveryCharge;
      const total = subtotal + deliveryCharge;

      const orderId = `HH-${Math.floor(100000 + Math.random() * 900000)}`;
      const nowLabel = new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const newOrder: Order = {
        id: orderId,
        orderId,
        createdAt: nowLabel,
        customerName: details.customerName,
        mobile: details.mobile,
        phone: details.mobile,
        address: details.address,
        paymentMode: details.paymentMode,
        paymentMethod: details.paymentMode,
        items: snapshots,
        subtotal,
        deliveryCharge,
        total,
        totalAmount: total,
        status: 'Pending',
        orderStatus: 'Pending',
      };

      // Write live order to Firebase RTDB /orders (so Super Admin & Vendors receive it immediately)
      void marketplaceService.createOrder(newOrder);

      setStore((prev) => ({
        ...prev,
        cart: [],
        orders: [newOrder, ...prev.orders],
        profile: {
          ...prev.profile,
          name: details.customerName,
          phone: details.mobile,
          address: details.address,
        },
        notifications: [
          {
            id: `notif-order-${Date.now()}`,
            title: `Order ${orderId} Placed`,
            message: `Your order of ₹${total.toLocaleString('en-IN')} (${details.paymentMode}) is received.`,
            time: 'Just now',
            read: false,
          },
          ...prev.notifications,
        ],
      }));

      setConfirmedOrder(newOrder);
      closeModal();
      setTimeout(() => {
        openModal('order-confirmed');
      }, 20);
    },
    [store.cart, visibleStorefrontProducts, liveSettings, closeModal, openModal]
  );

  // Wallet Add Money
  const handleAddWalletMoney = useCallback(
    (amount: number, bonus: number) => {
      const nowLabel = new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      setStore((prev) => ({
        ...prev,
        walletBalance: prev.walletBalance + amount + bonus,
        transactions: [
          {
            id: `tx-${Date.now()}`,
            type: 'credit',
            amount,
            bonus: bonus > 0 ? bonus : undefined,
            title:
              bonus > 0
                ? `Wallet Recharge + ₹${bonus} Bonus`
                : 'Wallet Top-up Added',
            createdAt: nowLabel,
          },
          ...prev.transactions,
        ],
      }));
      showToast(
        bonus > 0
          ? `Added ₹${amount.toLocaleString('en-IN')} + ₹${bonus} bonus to Wallet!`
          : `Added ₹${amount.toLocaleString('en-IN')} to Wallet!`,
        'success'
      );
    },
    [showToast]
  );

  // Profile updates
  const handleSaveProfile = useCallback(
    (updated: UserProfile) => {
      setStore((prev) => ({ ...prev, profile: updated }));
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
    setStore((prev) => storeService.resetCustomerData(prev));
    closeModal();
    showToast('Session reset successfully', 'info');
  }, [closeModal, showToast]);

  const handleMarkNotificationsRead = useCallback(() => {
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  // Legacy quick-PIN Admin handlers (also write straight through marketplaceService!)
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

  // ==================== PORTAL 1: SUPER ADMIN (/super-admin) ====================
  if (portalView === 'super-admin') {
    return (
      <>
        <SuperAdminPortal
          vendors={liveVendors}
          products={liveAllProducts}
          orders={liveOrders}
          categories={store.categories}
          settings={liveSettings}
          isLiveFirebase={mvSnapshot.isLiveFirebase}
          firebaseHasProducts={mvSnapshot.firebaseHasProducts}
          onBackToStore={() => navigateToPortal('storefront')}
          onSaveVendor={(v: Vendor) => marketplaceService.saveVendor(v)}
          onUpdateVendor={(id, patch) => marketplaceService.updateVendor(id, patch)}
          onDeleteVendor={(id) => marketplaceService.deleteVendor(id)}
          onSaveProduct={(p: Product) => marketplaceService.saveProduct(p)}
          onUpdateProduct={(id, patch) => marketplaceService.updateProduct(id, patch)}
          onDeleteProduct={(id) => marketplaceService.deleteProduct(id)}
          onUpdateOrderStatus={(id, status) =>
            marketplaceService.updateOrderStatus(id, status)
          }
          onSaveSettings={(s) => marketplaceService.saveStoreSettings(s)}
          onSeedStarterCatalog={() =>
            marketplaceService.seedStarterCatalogToFirebase()
          }
          onShowToast={showToast}
        />
        <Toast toast={toast} />
      </>
    );
  }

  // ==================== PORTAL 2: VENDOR / NORMAL ADMIN (/vendor-admin) ====================
  if (portalView === 'vendor-admin') {
    return (
      <>
        <VendorAdminPortal
          vendors={liveVendors}
          products={liveAllProducts}
          orders={liveOrders}
          categories={store.categories}
          settings={liveSettings}
          onBackToStore={() => navigateToPortal('storefront')}
          onSaveProduct={(p: Product) => marketplaceService.saveProduct(p)}
          onUpdateProduct={(id, patch) => marketplaceService.updateProduct(id, patch)}
          onDeleteProduct={(id) => marketplaceService.deleteProduct(id)}
          onUpdateVendorOrderStatus={(order, vendorId, status) =>
            marketplaceService.updateVendorOrderItemsStatus(order, vendorId, status)
          }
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

  // Customer order history shows live status synced from Firebase /orders
  const customerOrders = liveOrders.length > 0 ? liveOrders : store.orders;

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
              isWishlisted={store.wishlist.includes(activeProduct.id)}
              existingCartQty={getCartQty(activeProduct.id)}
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
              onShowToast={showToast}
            />
          ) : route.tab === 'home' ? (
            <HomeScreen
              settings={liveSettings}
              categories={store.categories}
              products={visibleStorefrontProducts}
              banners={store.banners}
              notifications={store.notifications}
              vendorOptions={vendorOptions}
              selectedVendorId={selectedVendorId}
              onSelectVendor={setSelectedVendorId}
              getCartQty={getCartQty}
              onOpenProduct={openProduct}
              onOpenCategory={(catId) => openCategory(catId, 'All')}
              onAddToCart={handleAddToCart}
              onUpdateCartQty={handleUpdateCartQty}
              onOpenNotifications={() => openModal('notifications')}
              onOpenOffers={() => openModal('offers')}
            />
          ) : route.tab === 'categories' ? (
            <CategoriesScreen
              categories={store.categories}
              products={visibleStorefrontProducts}
              selectedCategoryId={route.categoryId}
              selectedSubCategory={route.subCategory}
              vendorOptions={vendorOptions}
              selectedVendorId={selectedVendorId}
              onSelectVendor={setSelectedVendorId}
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
              profile={store.profile}
              settings={liveSettings}
              checkoutOpen={route.modal === 'checkout'}
              confirmedOrder={
                route.modal === 'order-confirmed' ? confirmedOrder : null
              }
              onStartShopping={() => navigateTab('categories', 'all')}
              onOpenProduct={openProduct}
              onUpdateQty={handleUpdateCartQty}
              onRemoveItem={handleRemoveCartItem}
              onOpenCheckout={() => openModal('checkout')}
              onCloseCheckout={closeModal}
              onPlaceOrder={handlePlaceOrder}
              onCloseOrderConfirmed={() => {
                setConfirmedOrder(null);
                closeModal();
                navigateTab('home');
              }}
              onShowToast={showToast}
            />
          ) : route.tab === 'wallet' ? (
            <WalletScreen
              balance={store.walletBalance}
              transactions={store.transactions}
              onAddMoney={handleAddWalletMoney}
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
              onOpenSubScreen={openProfileSubScreen}
              onOpenLogoutConfirm={() => openModal('logout-confirm')}
              onTriggerAdminPin={() => openModal('admin-pin')}
              onOpenPortal={(portal) => navigateToPortal(portal)}
              onShowToast={showToast}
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
