import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgePercent,
  Bell,
  BellRing,
  ChevronRight,
  Search,
  ShoppingCart,
  X,
  MapPin,
  ArrowRight,
} from 'lucide-react';
import {
  Category,
  CustomerAuthSession,
  NotificationItem,
  PortalView,
  Product,
  PromoBanner,
  StoreSettings,
} from '../types/store';
import { BrandLogo, HardwareArtwork } from '../components/HardwareArtwork';
import { ProductCard } from '../components/ProductCard';
import {
  fetchActiveBanners,
  StorefrontBanner,
} from '../services/bannerService';

interface HomeScreenProps {
  settings: StoreSettings;
  categories: Category[];
  products: Product[];
  banners: PromoBanner[];
  notifications: NotificationItem[];
  brandOptions: string[];
  selectedBrand: string;
  excludedVendorNames?: Set<string>;
  cartCount: number;
  onSelectBrand: (brand: string) => void;
  getCartQty: (productId: string) => number;
  onOpenProduct: (productId: string) => void;
  onOpenCategory: (categoryId: string) => void;
  onAddToCart: (product: Product) => void;
  onUpdateCartQty: (product: Product, qty: number) => void;
  onOpenNotifications: () => void;
  onOpenOffers: () => void;
  onOpenCartDrawer: () => void;
  onOpenPortal?: (portal: PortalView) => void;
  showEnableAlertsBanner?: boolean;
  onEnableOrderAlerts?: () => void;
  customerSession?: CustomerAuthSession | null;
  onOpenCustomerLogin?: () => void;
}

function getCleanProductBrands(
  product: Product,
  excludedVendorNames?: Set<string>
): string[] {
  const vendorLower = (product.vendorName || '').trim().toLowerCase();
  const list: string[] = [];
  const pushIfClean = (raw?: string) => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (lower === vendorLower || excludedVendorNames?.has(lower)) return;
    list.push(trimmed);
  };
  pushIfClean((product as Product & { brand?: string }).brand);
  product.variants?.forEach((v) => pushIfClean(v.brand));
  product.specifications?.forEach((s) => {
    if (s.key?.trim().toLowerCase() === 'brand') pushIfClean(s.value);
  });
  return list;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  settings,
  categories,
  products,
  banners,
  notifications,
  brandOptions,
  selectedBrand,
  excludedVendorNames,
  cartCount,
  onSelectBrand,
  getCartQty,
  onOpenProduct,
  onOpenCategory,
  onAddToCart,
  onUpdateCartQty,
  onOpenNotifications,
  onOpenOffers,
  onOpenCartDrawer,
  onOpenPortal,
  showEnableAlertsBanner = false,
  onEnableOrderAlerts,
  customerSession = null,
  onOpenCustomerLogin,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [quickCategoryFilter, setQuickCategoryFilter] = useState<string>('all');
  const [activeSlide, setActiveSlide] = useState(0);
  const [liveBanners, setLiveBanners] = useState<StorefrontBanner[]>([]);
  const [alertsBannerDismissed, setAlertsBannerDismissed] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Fetch live active Cloudinary image banners from Supabase (safe fallback to default banners)
  useEffect(() => {
    let mounted = true;
    void fetchActiveBanners()
      .then((rows) => {
        if (mounted && rows.length > 0) {
          setLiveBanners(rows);
          setActiveSlide(0);
        }
      })
      .catch(() => {
        // Gracefully keep default INITIAL_BANNERS if fetch fails
      });
    return () => {
      mounted = false;
    };
  }, []);

  const usingLiveBanners = liveBanners.length > 0;
  const totalSlides = usingLiveBanners ? liveBanners.length : banners.length;
  const safeActiveSlide = totalSlides > 0 ? activeSlide % totalSlides : 0;

  // Auto-slide promotional hardware banners every 4 seconds
  useEffect(() => {
    if (totalSlides <= 1) return;
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % totalSlides);
    }, 4000);
    return () => clearInterval(timer);
  }, [totalSlides]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || totalSlides <= 1) return;
    const endX = e.changedTouches?.[0]?.clientX;
    if (typeof endX !== 'number') {
      touchStartX.current = null;
      return;
    }
    const diff = touchStartX.current - endX;
    if (Math.abs(diff) > 36) {
      if (diff > 0) {
        setActiveSlide((prev) => (prev + 1) % totalSlides);
      } else {
        setActiveSlide((prev) => (prev - 1 + totalSlides) % totalSlides);
      }
    }
    touchStartX.current = null;
  };

  const resolveBannerCategoryTarget = (rawLink: string): string | null => {
    const trimmed = rawLink.trim();
    if (!trimmed || /^https?:\/\//i.test(trimmed)) return null;
    if (trimmed.toLowerCase() === 'all') return 'all';
    const lower = trimmed.toLowerCase();
    const matched = categories.find(
      (c) =>
        c.id.toLowerCase() === lower || c.name.trim().toLowerCase() === lower
    );
    return matched ? matched.id : trimmed;
  };

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const searchResults = useMemo(() => {
    if (!trimmedQuery) return [];
    return products.filter((p) => {
      const cleanBrands = getCleanProductBrands(p, excludedVendorNames);
      return (
        (p.name || '').toLowerCase().includes(trimmedQuery) ||
        (p.categoryId || '').toLowerCase().includes(trimmedQuery) ||
        (p.subCategory || '').toLowerCase().includes(trimmedQuery) ||
        (p.description || '').toLowerCase().includes(trimmedQuery) ||
        cleanBrands.some((b) => b.toLowerCase().includes(trimmedQuery)) ||
        (Array.isArray(p.variants) &&
          p.variants.some(
            (v) =>
              (v.label || '').toLowerCase().includes(trimmedQuery) ||
              (v.sku || '').toLowerCase().includes(trimmedQuery)
          )) ||
        (Array.isArray(p.specifications) &&
          p.specifications.some((s) => {
            const keyLower = (s.key || '').trim().toLowerCase();
            if (keyLower === 'vendor' || keyLower === 'seller' || keyLower === 'supplier') {
              return false;
            }
            if (
              keyLower === 'brand' &&
              excludedVendorNames?.has((s.value || '').trim().toLowerCase())
            ) {
              return false;
            }
            return (
              keyLower.includes(trimmedQuery) ||
              (s.value || '').toLowerCase().includes(trimmedQuery)
            );
          }))
      );
    });
  }, [products, trimmedQuery, excludedVendorNames]);

  const filteredCatalogProducts = useMemo(() => {
    const selectedBrandLower = selectedBrand.trim().toLowerCase();
    const brandScoped =
      selectedBrand === 'all'
        ? products
        : products.filter((p) =>
            getCleanProductBrands(p, excludedVendorNames).some(
              (b) => b.toLowerCase() === selectedBrandLower
            )
          );
    const catScoped =
      quickCategoryFilter === 'all'
        ? brandScoped
        : brandScoped.filter((p) => p.categoryId === quickCategoryFilter);

    if (selectedBrand !== 'all' || quickCategoryFilter !== 'all') {
      return catScoped;
    }
    const featured = catScoped.filter((p) => p.popular);
    return featured.length >= 4 ? featured : catScoped.slice(0, 12);
  }, [products, selectedBrand, quickCategoryFilter, excludedVendorNames]);

  const homeCategoryTiles = useMemo(
    () => [
      { id: 'all', name: 'All Hardware', artworkKey: 'cat-all' as const },
      ...categories.map((c) => ({
        id: c.id,
        name: c.name,
        artworkKey: c.artworkKey,
      })),
    ],
    [categories]
  );

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Sticky Orange Gradient Header (Exact Video Match + Live Cart Badge Trigger) */}
      <header className="sticky top-0 z-20 brand-gradient safe-top shadow-sm">
        <div className="px-4 pt-3 pb-3.5">
          {/* Top Row: Logo + Store Name + Offer (%) + Notification Bell + Live Cart Drawer Button */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo className="w-9 h-9 shrink-0" />
              <div className="min-w-0">
                <h1 className="text-[17px] font-bold text-white leading-tight truncate">
                  {settings.storeName}
                </h1>
                <p className="text-[11px] text-orange-100 flex items-center gap-1 truncate">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">{settings.location}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {!customerSession && onOpenCustomerLogin && (
                <button
                  type="button"
                  onClick={onOpenCustomerLogin}
                  className="h-8 px-2.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[11.5px] font-bold whitespace-nowrap active:scale-95 transition mr-0.5"
                >
                  Login
                </button>
              )}
              <button
                type="button"
                onClick={onOpenOffers}
                aria-label="Store Offers"
                className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 active:scale-95 transition"
              >
                <BadgePercent className="w-[21px] h-[21px] stroke-[2]" />
              </button>
              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="Notifications"
                className="relative w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/15 active:scale-95 transition"
              >
                <Bell className="w-[21px] h-[21px] stroke-[2]" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FACC15] text-neutral-950 text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenCartDrawer}
                aria-label="Open Cart Drawer"
                className="relative w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/15 active:scale-95 transition"
              >
                <ShoppingCart className="w-[21px] h-[21px] stroke-[2]" />
                {cartCount > 0 && (
                  <span className="absolute top-1.5 right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#FACC15] text-neutral-950 text-[9.5px] font-extrabold flex items-center justify-center tabular-nums shadow-2xs">
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Rounded White Live Search Bar */}
          <div className="mt-3 relative">
            <Search className="w-[18px] h-[18px] text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products, brands, sizes..."
              className="w-full h-[42px] pl-10 pr-9 bg-white rounded-xl text-[13.5px] text-neutral-900 placeholder:text-neutral-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-white/70"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="w-8 h-8 flex items-center justify-center text-neutral-400 hover:text-neutral-700 absolute right-1 top-1/2 -translate-y-1/2"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto no-scrollbar pb-6">
        {trimmedQuery ? (
          /* Instant Live Search Results */
          <section className="px-4 pt-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[15px] font-bold text-neutral-900">
                Search Results ({searchResults.length})
              </h2>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-semibold text-[#E85D1A]"
              >
                Clear
              </button>
            </div>
            {searchResults.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm font-semibold text-neutral-800">
                  No hardware found for &ldquo;{searchQuery}&rdquo;
                </p>
                <p className="mt-1 text-xs text-neutral-500">
                  Try searching for pipe, cement, plywood, paint, screw, hinge, or lock.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3.5">
                {searchResults.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    cartQty={getCartQty(product.id)}
                    onOpen={onOpenProduct}
                    onAdd={onAddToCart}
                    onUpdateQty={onUpdateCartQty}
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Unobtrusive Enable Order Alerts Banner (shown only if not yet enabled) */}
            {showEnableAlertsBanner &&
              !alertsBannerDismissed &&
              onEnableOrderAlerts && (
                <div className="mx-4 mt-3 px-3 py-2.5 rounded-xl bg-slate-900 text-white flex items-center justify-between gap-2.5 shadow-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-[#E85D1A]/20 text-[#FF8A3D] flex items-center justify-center shrink-0">
                      <BellRing className="w-3.5 h-3.5" />
                    </span>
                    <p className="text-[11.5px] font-medium text-slate-100 leading-snug truncate">
                      Get live order &amp; delivery updates
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={onEnableOrderAlerts}
                      className="px-2.5 py-1.5 rounded-lg bg-[#E85D1A] hover:bg-[#D45012] text-white text-[11px] font-bold whitespace-nowrap active:scale-95 transition"
                    >
                      Enable Alerts
                    </button>
                    <button
                      type="button"
                      aria-label="Dismiss alerts banner"
                      onClick={() => setAlertsBannerDismissed(true)}
                      className="w-6 h-6 rounded-md text-slate-400 hover:text-white flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

            {/* Optional Global Announcement Banner from Super Admin */}
            {settings.announcementBanner &&
              settings.announcementBanner.trim() !== '' && (
                <div className="mx-4 mt-3 px-3.5 py-2 rounded-xl bg-orange-50 border border-orange-200/70 text-[11.5px] font-semibold text-[#C2410C] text-center">
                  {settings.announcementBanner}
                </div>
              )}

            {/* Auto-Sliding Promotional Banner Carousel */}
            {usingLiveBanners ? (
              <section className="px-4 pt-4">
                <div
                  className="relative overflow-hidden rounded-2xl shadow-sm bg-neutral-100"
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                >
                  <div
                    className="flex transition-transform duration-500 ease-out"
                    style={{
                      transform: `translateX(-${safeActiveSlide * 100}%)`,
                    }}
                  >
                    {liveBanners.map((banner) => {
                      const rawTarget = (banner.targetLink || '').trim();
                      const isExternalUrl = /^https?:\/\//i.test(rawTarget);
                      const categoryTarget =
                        resolveBannerCategoryTarget(rawTarget);

                      if (isExternalUrl) {
                        return (
                          <a
                            key={banner.id}
                            href={rawTarget}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={
                              banner.title || 'Hardware House Promotion'
                            }
                            className="min-w-full w-full shrink-0 aspect-[16/7] max-h-[220px] relative overflow-hidden block"
                          >
                            <img
                              src={banner.imageUrl}
                              alt={banner.title || 'Hardware House Promotion'}
                              className="w-full h-full object-cover block"
                            />
                          </a>
                        );
                      }

                      if (categoryTarget) {
                        return (
                          <div
                            key={banner.id}
                            onClick={() => onOpenCategory(categoryTarget)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onOpenCategory(categoryTarget);
                              }
                            }}
                            aria-label={
                              banner.title || 'Hardware House Promotion'
                            }
                            className="min-w-full w-full shrink-0 aspect-[16/7] max-h-[220px] relative overflow-hidden cursor-pointer block"
                          >
                            <img
                              src={banner.imageUrl}
                              alt={banner.title || 'Hardware House Promotion'}
                              className="w-full h-full object-cover block"
                            />
                          </div>
                        );
                      }

                      return (
                        <div
                          key={banner.id}
                          className="min-w-full w-full shrink-0 aspect-[16/7] max-h-[220px] relative overflow-hidden block"
                        >
                          <img
                            src={banner.imageUrl}
                            alt={banner.title || 'Hardware House Promotion'}
                            className="w-full h-full object-cover block"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Carousel Dot Indicators (only when multiple active banners exist) */}
                {liveBanners.length > 1 && (
                  <div className="mt-2.5 flex items-center justify-center gap-1.5">
                    {liveBanners.map((b, idx) => (
                      <button
                        key={b.id}
                        type="button"
                        aria-label={`Banner ${idx + 1}`}
                        onClick={() => setActiveSlide(idx)}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === safeActiveSlide
                            ? 'w-5 bg-[#E85D1A]'
                            : 'w-1.5 bg-neutral-300'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </section>
            ) : (
              banners.length > 0 && (
                <section className="px-4 pt-4">
                  <div
                    className="relative overflow-hidden rounded-2xl shadow-sm"
                    onTouchStart={handleTouchStart}
                    onTouchEnd={handleTouchEnd}
                  >
                    <div
                      className="flex transition-transform duration-500 ease-out"
                      style={{
                        transform: `translateX(-${safeActiveSlide * 100}%)`,
                      }}
                    >
                      {banners.map((banner) => (
                        <div
                          key={banner.id}
                          onClick={() =>
                            onOpenCategory(banner.targetCategoryId)
                          }
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter')
                              onOpenCategory(banner.targetCategoryId);
                          }}
                          style={{
                            background: `linear-gradient(135deg, ${banner.accentFrom} 0%, ${banner.accentTo} 100%)`,
                          }}
                          className="min-w-full h-[156px] p-4 flex items-center justify-between gap-3 relative overflow-hidden cursor-pointer"
                        >
                          <div className="flex-1 z-10 min-w-0">
                            <span className="inline-block text-[10px] font-extrabold tracking-wider text-[#FACC15] mb-1">
                              {banner.badge}
                            </span>
                            <h2 className="text-[17px] font-extrabold text-white leading-tight">
                              {banner.title}
                            </h2>
                            <p className="mt-1 text-[11.5px] text-white/85 leading-snug line-clamp-2">
                              {banner.subtitle}
                            </p>
                            <span className="mt-2.5 inline-flex items-center gap-1 bg-white text-[#E85D1A] text-[11px] font-bold px-3 py-1.5 rounded-lg shadow-xs">
                              {banner.ctaText}
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                          <div className="w-[106px] h-[106px] rounded-2xl bg-white/95 p-2 shadow-md shrink-0 z-10 flex items-center justify-center">
                            <HardwareArtwork artworkKey={banner.artworkKey} />
                          </div>
                          {/* Subtle decorative geometric arc */}
                          <div className="absolute -right-8 -bottom-10 w-36 h-36 rounded-full bg-white/10 pointer-events-none" />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Carousel Dot Indicators */}
                  {banners.length > 1 && (
                    <div className="mt-2.5 flex items-center justify-center gap-1.5">
                      {banners.map((b, idx) => (
                        <button
                          key={b.id}
                          type="button"
                          aria-label={`Banner ${idx + 1}`}
                          onClick={() => setActiveSlide(idx)}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === safeActiveSlide
                              ? 'w-5 bg-[#E85D1A]'
                              : 'w-1.5 bg-neutral-300'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )
            )}

            {/* Shop by Categories — 4-Column Visual Grid (Exact Video Match) */}
            <section className="px-4 pt-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[16px] font-bold text-neutral-900">
                  Shop by categories
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenCategory('all')}
                  className="flex items-center gap-0.5 text-[12.5px] font-semibold text-[#E85D1A] active:opacity-70"
                >
                  <span>View All</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2.5">
                {homeCategoryTiles.slice(0, 8).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onOpenCategory(cat.id)}
                    className="flex flex-col items-center text-center group active:scale-95 transition-transform"
                  >
                    <div className="w-full aspect-square rounded-xl bg-[#F5F6F8] border border-neutral-100 p-2 flex items-center justify-center shadow-2xs group-hover:border-orange-200">
                      <HardwareArtwork artworkKey={cat.artworkKey} />
                    </div>
                    <span className="mt-1.5 text-[11px] font-semibold text-neutral-800 leading-tight line-clamp-2">
                      {cat.name}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Quick Category Filter Bar */}
            <section className="px-4 pt-4">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {homeCategoryTiles.map((cat) => {
                  const active = quickCategoryFilter === cat.id;
                  return (
                    <button
                      key={`filter-${cat.id}`}
                      type="button"
                      onClick={() => setQuickCategoryFilter(cat.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                        active
                          ? 'bg-neutral-900 text-white'
                          : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200/70'
                      }`}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Shop by Brand Filter Row (Strict Vendor Privacy — Product Brands Only) */}
            {brandOptions.length > 0 && (
              <section className="px-4 pt-4">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-[14px] font-bold text-neutral-900">
                    Shop by Brand
                  </h2>
                  {selectedBrand !== 'all' && (
                    <button
                      type="button"
                      onClick={() => onSelectBrand('all')}
                      className="text-[11.5px] font-semibold text-[#E85D1A]"
                    >
                      Show All
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  <button
                    type="button"
                    onClick={() => onSelectBrand('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                      selectedBrand === 'all'
                        ? 'bg-[#E85D1A] text-white'
                        : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200/70'
                    }`}
                  >
                    All Brands
                  </button>
                  {brandOptions.map((brand) => {
                    const active =
                      selectedBrand.toLowerCase() === brand.toLowerCase();
                    return (
                      <button
                        key={brand}
                        type="button"
                        onClick={() => onSelectBrand(brand)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                          active
                            ? 'bg-[#E85D1A] text-white'
                            : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200/70'
                        }`}
                      >
                        {brand}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Hardware Products — 2-Column Grid */}
            <section className="px-4 pt-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[16px] font-bold text-neutral-900">
                  {selectedBrand === 'all' && quickCategoryFilter === 'all'
                    ? 'Popular Hardware Products'
                    : `${
                        selectedBrand !== 'all'
                          ? selectedBrand
                          : homeCategoryTiles.find(
                              (c) => c.id === quickCategoryFilter
                            )?.name || 'Hardware'
                      } (${filteredCatalogProducts.length})`}
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenCategory('all')}
                  className="flex items-center gap-0.5 text-[12.5px] font-semibold text-[#E85D1A] active:opacity-70"
                >
                  <span>See All</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {filteredCatalogProducts.length === 0 ? (
                <div className="py-10 text-center bg-neutral-50 rounded-2xl border border-neutral-100 px-4">
                  <p className="text-sm font-semibold text-neutral-700">
                    {products.length === 0
                      ? 'No products available yet'
                      : 'No active products match this filter'}
                  </p>
                  {products.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectBrand('all');
                        setQuickCategoryFilter('all');
                      }}
                      className="mt-2 text-xs font-bold text-[#E85D1A]"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-x-3 gap-y-4">
                  {filteredCatalogProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      cartQty={getCartQty(product.id)}
                      onOpen={onOpenProduct}
                      onAdd={onAddToCart}
                      onUpdateQty={onUpdateCartQty}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Subtle Storefront Footer */}
            {onOpenPortal && (
              <footer className="mt-7 pt-4 border-t border-neutral-100 px-4 text-center">
                <p className="text-[11px] text-neutral-400">
                  Hardware House · Sabji Mandi, Jaiganj, Aligarh, UP - 202001 · Wholesale &amp; Retail Supply
                </p>
              </footer>
            )}
          </>
        )}
      </div>
    </div>
  );
};
