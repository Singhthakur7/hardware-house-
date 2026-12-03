import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Category,
  Order,
  OrderStatus,
  PaymentMode,
  Product,
  PromoBanner,
  StoreSettings,
  StoreState,
  UserProfile,
} from './types/store';
import { storeService } from './services/storeService';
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

const SPLASH_SESSION_KEY = 'hardware_house_splash_shown_v1';

export default function App() {
  const [store, setStore] = useState<StoreState>(() => storeService.loadState());
  const [showSplash, setShowSplash] = useState<boolean>(() => {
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
  } = useAppNavigation();

  // Persist every store mutation safely via storeService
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

  const handleFinishSplash = useCallback(() => {
    setShowSplash(false);
    try {
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // Safe fallback in restricted WebViews
    }
  }, []);

  // Cart Helpers (MOQ-enforced)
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
              c.productId === product.id ? { ...c, quantity: c.quantity + 1 } : c
            )
          : [...prev.cart, { productId: product.id, quantity: product.moq }];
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
              c.productId === product.id ? { ...c, quantity: safeQty } : c
            )
          : [...prev.cart, { productId: product.id, quantity: safeQty }];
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
            c.productId === product.id ? { ...c, quantity: safeQty } : c
          )
        : [...prev.cart, { productId: product.id, quantity: safeQty }];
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

  // Checkout & Place Order
  const handlePlaceOrder = useCallback(
    (details: {
      customerName: string;
      mobile: string;
      address: string;
      paymentMode: PaymentMode;
    }) => {
      const snapshots = store.cart
        .map((entry) => {
          const p = store.products.find((item) => item.id === entry.productId);
          if (!p) return null;
          return {
            productId: p.id,
            name: p.name,
            unit: p.unit,
            price: p.price,
            quantity: entry.quantity,
            subtotal: p.price * entry.quantity,
          };
        })
        .filter(Boolean) as Order['items'];

      if (snapshots.length === 0) return;

      const subtotal = snapshots.reduce((sum, i) => sum + i.subtotal, 0);
      const deliveryCharge =
        subtotal >= store.settings.freeDeliveryThreshold
          ? 0
          : store.settings.deliveryCharge;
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
        createdAt: nowLabel,
        customerName: details.customerName,
        mobile: details.mobile,
        address: details.address,
        paymentMode: details.paymentMode,
        items: snapshots,
        subtotal,
        deliveryCharge,
        total,
        status: 'Pending',
      };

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
    [store.cart, store.products, store.settings, closeModal, openModal]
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

  // Admin handlers (instant live sync with storefront)
  const handleAdminSaveProduct = useCallback((product: Product) => {
    setStore((prev) => {
      const exists = prev.products.some((p) => p.id === product.id);
      const nextProducts = exists
        ? prev.products.map((p) => (p.id === product.id ? product : p))
        : [product, ...prev.products];
      return { ...prev, products: nextProducts };
    });
  }, []);

  const handleAdminDeleteProduct = useCallback((productId: string) => {
    setStore((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== productId),
      cart: prev.cart.filter((c) => c.productId !== productId),
      wishlist: prev.wishlist.filter((id) => id !== productId),
    }));
  }, []);

  const handleAdminToggleStock = useCallback((productId: string) => {
    setStore((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? { ...p, inStock: !p.inStock } : p
      ),
    }));
  }, []);

  const handleAdminSaveCategories = useCallback((categories: Category[]) => {
    setStore((prev) => ({ ...prev, categories }));
  }, []);

  const handleAdminUpdateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      setStore((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId ? { ...o, status } : o
        ),
      }));
      showToast(`Order ${orderId} marked ${status}`, 'success');
    },
    [showToast]
  );

  const handleAdminSaveSettings = useCallback((settings: StoreSettings) => {
    setStore((prev) => ({ ...prev, settings }));
  }, []);

  const handleAdminSaveBanners = useCallback((banners: PromoBanner[]) => {
    setStore((prev) => ({ ...prev, banners }));
  }, []);

  const activeProduct = useMemo(
    () =>
      route.productId
        ? store.products.find((p) => p.id === route.productId) || null
        : null,
    [route.productId, store.products]
  );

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
              products={store.products}
              categories={store.categories}
              orders={store.orders}
              banners={store.banners}
              settings={store.settings}
              onClose={closeAdmin}
              onSaveProduct={handleAdminSaveProduct}
              onDeleteProduct={handleAdminDeleteProduct}
              onToggleStock={handleAdminToggleStock}
              onSaveCategories={handleAdminSaveCategories}
              onUpdateOrderStatus={handleAdminUpdateOrderStatus}
              onSaveSettings={handleAdminSaveSettings}
              onSaveBanners={handleAdminSaveBanners}
              onShowToast={showToast}
            />
          ) : activeProduct ? (
            <ProductDetailsScreen
              product={activeProduct}
              settings={store.settings}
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
              orders={store.orders}
              transactions={store.transactions}
              walletBalance={store.walletBalance}
              wishlistIds={store.wishlist}
              products={store.products}
              profile={store.profile}
              settings={store.settings}
              suggestions={store.suggestions}
              onBack={goBack}
              onOpenProduct={openProduct}
              onToggleWishlist={handleToggleWishlist}
              onAddSuggestion={handleAddSuggestion}
              onShowToast={showToast}
            />
          ) : route.tab === 'home' ? (
            <HomeScreen
              settings={store.settings}
              categories={store.categories}
              products={store.products}
              banners={store.banners}
              notifications={store.notifications}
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
              products={store.products}
              selectedCategoryId={route.categoryId}
              selectedSubCategory={route.subCategory}
              getCartQty={getCartQty}
              onSelectCategory={selectCategoryInPlace}
              onOpenProduct={openProduct}
              onAddToCart={handleAddToCart}
              onUpdateCartQty={handleUpdateCartQty}
            />
          ) : route.tab === 'cart' ? (
            <CartScreen
              cart={store.cart}
              products={store.products}
              profile={store.profile}
              settings={store.settings}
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
              settings={store.settings}
              walletBalance={store.walletBalance}
              ordersCount={store.orders.length}
              wishlistCount={store.wishlist.length}
              onEditProfile={() => openModal('edit-profile')}
              onOpenWallet={() => navigateTab('wallet')}
              onOpenSubScreen={openProfileSubScreen}
              onOpenLogoutConfirm={() => openModal('logout-confirm')}
              onTriggerAdminPin={() => openModal('admin-pin')}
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
            settings={store.settings}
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
            expectedPin={store.settings.adminPin}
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
            storeName={store.settings.storeName}
            location={store.settings.location}
            onFinish={handleFinishSplash}
          />
        )}

        {/* WebView-safe In-App Toast */}
        <Toast toast={toast} />
      </div>
    </div>
  );
}
