import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Heart,
  Minus,
  Plus,
  ShoppingCart,
  Star,
  Truck,
} from 'lucide-react';
import { Product, ProductVariant, StoreSettings } from '../types/store';
import {
  buildProductInquiryMessage,
  buildWhatsAppUrl,
  getDiscountPercent,
  openExternalSafe,
} from '../services/storeService';
import { ProductImage, WhatsAppIcon } from '../components/HardwareArtwork';

interface ProductDetailsScreenProps {
  product: Product;
  settings: StoreSettings;
  excludedVendorNames?: Set<string>;
  isWishlisted: boolean;
  getVariantCartQty: (productId: string, variantId?: string) => number;
  onBack: () => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCartWithQty: (
    product: Product,
    qty: number,
    variant: ProductVariant
  ) => void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

export const ProductDetailsScreen: React.FC<ProductDetailsScreenProps> = ({
  product,
  settings,
  excludedVendorNames,
  isWishlisted,
  getVariantCartQty,
  onBack,
  onToggleWishlist,
  onAddToCartWithQty,
  onShowToast,
}) => {
  const variants: ProductVariant[] = useMemo(() => {
    if (Array.isArray(product.variants) && product.variants.length > 0) {
      return product.variants;
    }
    return [
      {
        id: `${product.id}-default`,
        label: product.unit,
        unit: product.unit,
        brand: settings.storeName || 'Hardware House',
        price: product.price,
        mrp: product.mrp,
        stock: product.stock || 50,
        sku: `HH-${product.id.slice(0, 6).toUpperCase()}`,
      },
    ];
  }, [product, settings.storeName]);

  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    () => variants[0].id
  );
  const selectedVariant = useMemo(
    () =>
      variants.find((v) => v.id === selectedVariantId) || variants[0],
    [variants, selectedVariantId]
  );

  const existingVariantQty = getVariantCartQty(product.id, selectedVariant.id);

  const [quantity, setQuantity] = useState<number>(
    existingVariantQty >= product.moq ? existingVariantQty : product.moq
  );
  const [showAllSpecs, setShowAllSpecs] = useState(true);

  const galleryImages = useMemo(() => {
    const list: string[] = [];
    if (Array.isArray(product.images)) {
      product.images.forEach((img) => {
        if (img && !list.includes(img)) list.push(img);
      });
    }
    if (product.imageUrl && !list.includes(product.imageUrl)) {
      list.unshift(product.imageUrl);
    }
    return list.slice(0, 6);
  }, [product.images, product.imageUrl]);

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    setShowAllSpecs(true);
    setActiveImageIdx(0);
  }, [product.id]);

  useEffect(() => {
    setSelectedVariantId((prev) =>
      variants.some((v) => v.id === prev) ? prev : variants[0].id
    );
  }, [product.id, variants]);

  useEffect(() => {
    if (activeImageIdx >= galleryImages.length && galleryImages.length > 0) {
      setActiveImageIdx(0);
    }
  }, [activeImageIdx, galleryImages.length]);

  const handlePrevImage = () => {
    if (galleryImages.length <= 1) return;
    setActiveImageIdx((prev) =>
      prev === 0 ? galleryImages.length - 1 : prev - 1
    );
  };

  const handleNextImage = () => {
    if (galleryImages.length <= 1) return;
    setActiveImageIdx((prev) =>
      prev === galleryImages.length - 1 ? 0 : prev + 1
    );
  };

  const handleGalleryTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleGalleryTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || galleryImages.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const deltaX = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (deltaX <= -35) {
      handleNextImage();
    } else if (deltaX >= 35) {
      handlePrevImage();
    }
  };

  useEffect(() => {
    setQuantity(
      existingVariantQty >= product.moq ? existingVariantQty : product.moq
    );
  }, [selectedVariant.id, product.moq, existingVariantQty]);

  const discount = getDiscountPercent(selectedVariant.price, selectedVariant.mrp);
  const isVariantInStock = product.inStock && selectedVariant.stock > 0;

  const isSafeBrand = (raw?: string): boolean => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();
    if (lower === (product.vendorName || '').trim().toLowerCase()) return false;
    if (excludedVendorNames?.has(lower)) return false;
    return true;
  };

  const safeSpecifications = useMemo(
    () =>
      (product.specifications || []).filter((spec) => {
        const keyLower = (spec.key || '').trim().toLowerCase();
        if (
          keyLower === 'vendor' ||
          keyLower === 'vendor name' ||
          keyLower === 'seller' ||
          keyLower === 'seller name' ||
          keyLower === 'supplier'
        ) {
          return false;
        }
        if (keyLower === 'brand' && !isSafeBrand(spec.value)) {
          return false;
        }
        return true;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [product.specifications, product.vendorName, excludedVendorNames]
  );

  const visibleSpecs = showAllSpecs
    ? safeSpecifications
    : safeSpecifications.slice(0, 3);

  // Split rating string like "0.0 (0 reviews)" into score + count for exact visual fidelity
  const ratingMatch = (product.rating || '').match(/^([\d.]+)\s*(.*)$/);
  const ratingScore = ratingMatch ? ratingMatch[1] : '0.0';
  const ratingRest = ratingMatch ? ratingMatch[2] : '(0 reviews)';

  const handleDecrement = () => {
    if (quantity <= product.moq) {
      onShowToast(`Minimum order quantity is ${product.moq} units`, 'info');
      return;
    }
    setQuantity((q) => Math.max(product.moq, q - 1));
  };

  const handleIncrement = () => {
    if (selectedVariant.stock > 0 && quantity >= selectedVariant.stock) {
      onShowToast(
        `Maximum available stock for ${selectedVariant.label} is ${selectedVariant.stock} units`,
        'info'
      );
      return;
    }
    setQuantity((q) => q + 1);
  };

  const handleWhatsAppEnquiry = () => {
    const msg = buildProductInquiryMessage(
      product,
      settings,
      quantity,
      selectedVariant
    );
    openExternalSafe(buildWhatsAppUrl(settings.whatsappNumber, msg));
  };

  const handleAddClick = () => {
    if (!isVariantInStock) {
      onShowToast('This variant is currently out of stock', 'error');
      return;
    }
    onAddToCartWithQty(product, quantity, selectedVariant);
  };

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Sticky Top Bar (Exact Screenshot Match: Orange Back Arrow, Product Details, Green WhatsApp, Heart) */}
      <header className="shrink-0 bg-white border-b border-neutral-100 safe-top z-20">
        <div className="h-[56px] px-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#E85D1A] hover:bg-orange-50 active:scale-95 transition shrink-0"
            >
              <ArrowLeft className="w-[22px] h-[22px] stroke-[2.2]" />
            </button>
            <h1 className="text-[19px] font-medium text-neutral-900 truncate">
              Product Details
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleWhatsAppEnquiry}
              aria-label="Enquire on WhatsApp"
              className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-emerald-50 active:scale-95 transition"
            >
              <span className="w-[30px] h-[30px] rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-xs">
                <WhatsAppIcon className="w-[18px] h-[18px]" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
              className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-neutral-100 active:scale-95 transition"
            >
              <Heart
                className={`w-[22px] h-[22px] transition-colors ${
                  isWishlisted
                    ? 'fill-[#E85D1A] text-[#E85D1A]'
                    : 'text-neutral-700 stroke-[1.9]'
                }`}
              />
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto no-scrollbar pb-6">
        {/* Product Swipeable Image Gallery */}
        <div className="px-4 pt-3 pb-2 space-y-2.5">
          <div
            onTouchStart={handleGalleryTouchStart}
            onTouchEnd={handleGalleryTouchEnd}
            className="relative w-full h-[230px] rounded-2xl bg-[#F5F6F8] border border-neutral-100 p-4 flex items-center justify-center overflow-hidden select-none"
          >
            <ProductImage
              imageUrl={galleryImages[activeImageIdx] || product.imageUrl}
              artworkKey={product.artworkKey}
              alt={`${product.name} - Photo ${activeImageIdx + 1}`}
              className="w-full h-full object-contain transition-opacity duration-200"
            />

            {discount > 0 && (
              <span className="absolute top-3 left-3 bg-[#FACC15] text-neutral-950 text-[11px] font-extrabold px-2.5 py-1 rounded-lg shadow-xs">
                {discount}% Off
              </span>
            )}

            {galleryImages.length > 1 && (
              <>
                <span className="absolute top-3 right-3 bg-neutral-900/75 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full tabular-nums">
                  {activeImageIdx + 1} / {galleryImages.length}
                </span>

                <button
                  type="button"
                  onClick={handlePrevImage}
                  aria-label="Previous photo"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-neutral-200 text-neutral-800 flex items-center justify-center shadow-xs active:scale-95 transition"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextImage}
                  aria-label="Next photo"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-neutral-200 text-neutral-800 flex items-center justify-center shadow-xs active:scale-95 transition"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}

            <span className="absolute bottom-2.5 right-3 text-[11px] font-semibold text-neutral-500 bg-white/90 px-2.5 py-1 rounded-md border border-neutral-200/70">
              {selectedVariant.unit}
            </span>

            {galleryImages.length > 1 && (
              <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-white/85 px-2.5 py-1 rounded-full border border-neutral-200/70">
                {galleryImages.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`View photo ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === activeImageIdx
                        ? 'w-4 bg-[#E85D1A]'
                        : 'w-1.5 bg-neutral-300 hover:bg-neutral-400'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Clickable Thumbnail Strip */}
          {galleryImages.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {galleryImages.map((imgUrl, idx) => {
                const isSelected = idx === activeImageIdx;
                return (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`Select product image ${idx + 1}`}
                    className={`w-14 h-14 rounded-xl bg-[#F5F6F8] p-1 shrink-0 border-2 overflow-hidden transition ${
                      isSelected
                        ? 'border-[#E85D1A] ring-2 ring-orange-500/20'
                        : 'border-neutral-200 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <ProductImage
                      imageUrl={imgUrl}
                      artworkKey={product.artworkKey}
                      alt={`${product.name} thumbnail ${idx + 1}`}
                      className="w-full h-full object-contain"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Main Purchase Info (Pixel-matched to screenshot 1) */}
        <div className="px-4 pt-2">
          {/* Bold Product Title */}
          <h2 className="text-[17.5px] font-semibold text-neutral-950 leading-[1.35]">
            {product.name}
          </h2>

          {/* Marketplace Attribution & SKU (Strict Vendor Privacy) */}
          <p className="mt-1.5 text-[12.5px] text-neutral-500">
            Fulfilled by{' '}
            <span className="font-semibold text-neutral-800">
              {settings.storeName || 'Hardware House'}
            </span>
            {isSafeBrand(selectedVariant.brand) && (
              <>
                <span aria-hidden="true"> · </span>
                <span>Brand: {selectedVariant.brand}</span>
              </>
            )}
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">SKU: {selectedVariant.sku}</span>
          </p>

          {/* Rating Row: Yellow star + 0.0 (0 reviews) > */}
          <button
            type="button"
            onClick={() =>
              onShowToast(
                `${product.rating} — Verified wholesale listing at ${settings.storeName}`,
                'info'
              )
            }
            className="mt-2.5 inline-flex items-center gap-1.5 text-[14px] active:opacity-70"
          >
            <Star className="w-[17px] h-[17px] fill-[#FACC15] text-[#FACC15]" />
            <span className="font-semibold text-neutral-800 tabular-nums">
              {ratingScore}
            </span>
            <span className="text-neutral-400 font-normal">{ratingRest}</span>
            <ChevronRight className="w-4 h-4 text-neutral-500" />
          </button>

          {/* Orders Placed Row: Green verified icon + 100+ orders placed */}
          <div className="mt-2 flex items-center gap-1.5 text-[#15803D] text-[13.5px] font-medium">
            <BadgeCheck className="w-[17px] h-[17px] text-[#16A34A] shrink-0" />
            <span>{product.ordersPlaced}</span>
          </div>

          {/* Price Row: Live updates with selected variant */}
          <div className="mt-3.5 flex items-baseline gap-2 flex-wrap tabular-nums">
            <span className="text-[26px] font-extrabold text-neutral-950 leading-none">
              ₹{selectedVariant.price}
            </span>
            <span className="text-[13px] text-neutral-400 font-normal">
              (Incl. of all taxes)
            </span>
            {selectedVariant.mrp > selectedVariant.price && (
              <span className="text-[13px] text-neutral-400 line-through">
                ₹{selectedVariant.mrp}
              </span>
            )}
          </div>

          {/* Dynamic Product Variants Selector (Size / Brand / Unit) */}
          <section className="mt-4 pt-3 border-t border-neutral-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[13px] font-bold text-neutral-900">
                Select Size / Brand / Unit
              </span>
              <span className="text-[11.5px] text-neutral-500 tabular-nums">
                {variants.length} {variants.length === 1 ? 'option' : 'options'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {variants.map((variant) => {
                const isSelected = variant.id === selectedVariant.id;
                const variantCartQty = getVariantCartQty(product.id, variant.id);
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => setSelectedVariantId(variant.id)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition active:scale-[0.99] ${
                      isSelected
                        ? 'border-[#E85D1A] bg-[#FFF7F2] shadow-2xs'
                        : 'border-neutral-200 bg-white hover:border-neutral-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[13px] font-bold truncate ${
                            isSelected ? 'text-[#E85D1A]' : 'text-neutral-900'
                          }`}
                        >
                          {variant.label}
                        </span>
                        {variantCartQty > 0 && (
                          <span className="text-[11px] font-semibold text-[#16A34A] shrink-0">
                            · {variantCartQty} in cart
                          </span>
                        )}
                      </div>
                      <p className="text-[11.5px] text-neutral-500 truncate mt-0.5">
                        {isSafeBrand(variant.brand)
                          ? `${variant.brand} · `
                          : ''}
                        {variant.unit} ·{' '}
                        <span
                          className={
                            variant.stock > 0
                              ? 'text-[#15803D] font-medium'
                              : 'text-rose-600 font-medium'
                          }
                        >
                          {variant.stock > 0
                            ? `${variant.stock} in stock`
                            : 'Out of stock'}
                        </span>
                      </p>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-[14.5px] font-extrabold text-neutral-950">
                        ₹{variant.price}
                      </div>
                      {variant.mrp > variant.price && (
                        <div className="text-[11px] text-neutral-400 line-through">
                          ₹{variant.mrp}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Minimum Order Text */}
          <p className="mt-3.5 text-[13.5px] font-medium text-[#E85D1A]">
            Minimum order: {product.moq} {product.moq === 1 ? 'unit' : 'units'}
          </p>

          {/* In Stock + Live Stock Counter + Circular - [qty] + Stepper */}
          <div className="mt-2.5 flex items-center justify-between">
            <div>
              <span
                className={`text-[14px] font-semibold ${
                  isVariantInStock ? 'text-[#16A34A]' : 'text-rose-600'
                }`}
              >
                {isVariantInStock
                  ? `In Stock (${selectedVariant.stock} available)`
                  : 'Out of Stock'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={handleDecrement}
                className={`w-[36px] h-[36px] rounded-full flex items-center justify-center transition active:scale-95 ${
                  quantity <= product.moq
                    ? 'bg-neutral-100 text-neutral-400'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                <Minus className="w-4 h-4 stroke-[2.2]" />
              </button>
              <span className="min-w-[26px] text-center text-[16px] font-bold text-neutral-900 tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={handleIncrement}
                disabled={!isVariantInStock}
                className="w-[36px] h-[36px] rounded-full bg-[#FFF3E8] text-[#E85D1A] hover:bg-orange-100 flex items-center justify-center transition active:scale-95 disabled:opacity-40"
              >
                <Plus className="w-4 h-4 stroke-[2.4]" />
              </button>
            </div>
          </div>

          {/* Product Specifications Table (Exact 2-column bordered table from screenshots) */}
          {safeSpecifications.length > 0 && (
            <section className="mt-6">
              <h3 className="text-[16.5px] font-bold text-neutral-900 mb-3">
                Product Specifications
              </h3>

              <div className="rounded-xl border border-neutral-200 overflow-hidden bg-white">
                <table className="w-full border-collapse text-left">
                  <tbody>
                    {visibleSpecs.map((spec, idx) => (
                      <tr
                        key={`${spec.key}-${idx}`}
                        className={
                          idx !== visibleSpecs.length - 1
                            ? 'border-b border-neutral-100'
                            : ''
                        }
                      >
                        <td className="w-[41%] bg-[#F5F6F8] px-3.5 py-3.5 text-[13.5px] font-medium text-neutral-500 border-r border-neutral-200/70 align-top">
                          {spec.key}
                        </td>
                        <td
                          className={`w-[59%] px-3.5 py-3.5 text-[13.5px] font-semibold text-neutral-900 align-top ${
                            idx % 2 === 1 ? 'bg-[#FAFAFB]' : 'bg-white'
                          }`}
                        >
                          {spec.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {safeSpecifications.length > 3 && (
                <button
                  type="button"
                  onClick={() => setShowAllSpecs((prev) => !prev)}
                  className="mt-3 text-[13px] font-bold text-[#2563EB] tracking-wide uppercase active:opacity-70"
                >
                  {showAllSpecs ? 'SHOW LESS' : 'SHOW MORE'}
                </button>
              )}
            </section>
          )}

          {/* Est. Delivery Box (Exact Screenshot 2 Match) */}
          <div className="mt-4 bg-[#EAF8EE] border border-[#BBF7D0] rounded-xl px-4 py-3 flex items-center gap-2.5 text-[#15803D]">
            <Truck className="w-[18px] h-[18px] shrink-0 stroke-[2]" />
            <span className="text-[13.5px] font-medium">{product.deliveryText}</span>
          </div>

          {/* Description Section (Exact Screenshot 2 Match) */}
          <section className="mt-6">
            <h3 className="text-[19px] font-extrabold text-neutral-950 mb-2">
              Description
            </h3>
            <p className="text-[14px] text-neutral-500 leading-[1.6]">
              {product.description}
            </p>
          </section>
        </div>
      </div>

      {/* Sticky Full-Width Orange Add to Cart Button */}
      <div className="shrink-0 bg-white border-t border-neutral-100 px-4 py-3 safe-bottom">
        <button
          type="button"
          onClick={handleAddClick}
          disabled={!isVariantInStock}
          className="w-full h-[48px] rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:bg-neutral-300 text-white font-bold text-[15px] shadow-md shadow-orange-500/20 flex items-center justify-center gap-2.5 active:scale-[0.985] transition-all"
        >
          <ShoppingCart className="w-[19px] h-[19px] stroke-[2.2]" />
          <span className="truncate">
            {existingVariantQty > 0
              ? `Update Cart (${quantity} × ${selectedVariant.label} · ₹${(
                  Number(selectedVariant.price || 0) * quantity
                ).toLocaleString('en-IN')})`
              : `Add to Cart · ₹${(
                  Number(selectedVariant.price || 0) * quantity
                ).toLocaleString('en-IN')}`}
          </span>
        </button>
      </div>
    </div>
  );
};
