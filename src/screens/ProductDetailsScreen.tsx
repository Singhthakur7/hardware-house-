import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  ChevronRight,
  Heart,
  Minus,
  Plus,
  ShoppingCart,
  Star,
  Truck,
} from 'lucide-react';
import { Product, StoreSettings } from '../types/store';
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
  isWishlisted: boolean;
  existingCartQty: number;
  onBack: () => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCartWithQty: (product: Product, qty: number) => void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

export const ProductDetailsScreen: React.FC<ProductDetailsScreenProps> = ({
  product,
  settings,
  isWishlisted,
  existingCartQty,
  onBack,
  onToggleWishlist,
  onAddToCartWithQty,
  onShowToast,
}) => {
  const [quantity, setQuantity] = useState<number>(
    existingCartQty >= product.moq ? existingCartQty : product.moq
  );
  const [showAllSpecs, setShowAllSpecs] = useState(true);

  useEffect(() => {
    setQuantity(existingCartQty >= product.moq ? existingCartQty : product.moq);
    setShowAllSpecs(true);
  }, [product.id, product.moq, existingCartQty]);

  const discount = getDiscountPercent(product.price, product.mrp);

  const visibleSpecs = showAllSpecs
    ? product.specifications
    : product.specifications.slice(0, 3);

  // Split rating string like "0.0 (0 reviews)" into score + count for exact visual fidelity
  const ratingMatch = product.rating.match(/^([\d.]+)\s*(.*)$/);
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
    setQuantity((q) => q + 1);
  };

  const handleWhatsAppEnquiry = () => {
    const msg = buildProductInquiryMessage(product, settings, quantity);
    openExternalSafe(buildWhatsAppUrl(settings.whatsappNumber, msg));
  };

  const handleAddClick = () => {
    if (!product.inStock) {
      onShowToast('This item is currently out of stock', 'error');
      return;
    }
    onAddToCartWithQty(product, quantity);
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
        {/* Product Image Viewer */}
        <div className="px-4 pt-3 pb-2">
          <div className="relative w-full h-[215px] rounded-2xl bg-[#F5F6F8] border border-neutral-100 p-4 flex items-center justify-center overflow-hidden">
            <ProductImage
              imageUrl={product.imageUrl}
              artworkKey={product.artworkKey}
              alt={product.name}
              className="w-full h-full object-contain"
            />
            {discount > 0 && (
              <span className="absolute top-3 left-3 bg-[#FACC15] text-neutral-950 text-[11px] font-extrabold px-2.5 py-1 rounded-lg shadow-xs">
                {discount}% Off
              </span>
            )}
            <span className="absolute bottom-2.5 right-3 text-[11px] font-semibold text-neutral-500 bg-white/90 px-2.5 py-1 rounded-md border border-neutral-200/70">
              {product.unit}
            </span>
          </div>
        </div>

        {/* Main Purchase Info (Pixel-matched to screenshot 1) */}
        <div className="px-4 pt-2">
          {/* Bold Product Title */}
          <h2 className="text-[17.5px] font-semibold text-neutral-950 leading-[1.35]">
            {product.name}
          </h2>

          {/* Vendor Attribution */}
          <p className="mt-1.5 text-[12.5px] text-neutral-500">
            Sold by:{' '}
            <span className="font-semibold text-neutral-800">
              {product.vendorName || settings.storeName}
            </span>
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

          {/* Price Row: ₹235 (Incl. of all taxes) */}
          <div className="mt-3.5 flex items-baseline gap-2 flex-wrap tabular-nums">
            <span className="text-[26px] font-extrabold text-neutral-950 leading-none">
              ₹{product.price}
            </span>
            <span className="text-[13px] text-neutral-400 font-normal">
              (Incl. of all taxes)
            </span>
            {product.mrp > product.price && (
              <span className="text-[13px] text-neutral-400 line-through">
                ₹{product.mrp}
              </span>
            )}
          </div>

          {/* Minimum Order Text */}
          <p className="mt-3 text-[13.5px] font-medium text-[#E85D1A]">
            Minimum order: {product.moq} {product.moq === 1 ? 'unit' : 'units'}
          </p>

          {/* In Stock + Circular - [qty] + Stepper */}
          <div className="mt-2.5 flex items-center justify-between">
            <span
              className={`text-[14px] font-semibold ${
                product.inStock ? 'text-[#16A34A]' : 'text-rose-600'
              }`}
            >
              {product.inStock ? 'In Stock' : 'Out of Stock'}
            </span>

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
                disabled={!product.inStock}
                className="w-[36px] h-[36px] rounded-full bg-[#FFF3E8] text-[#E85D1A] hover:bg-orange-100 flex items-center justify-center transition active:scale-95 disabled:opacity-40"
              >
                <Plus className="w-4 h-4 stroke-[2.4]" />
              </button>
            </div>
          </div>

          {/* Product Specifications Table (Exact 2-column bordered table from screenshots) */}
          {product.specifications.length > 0 && (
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

              {product.specifications.length > 3 && (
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

          {/* Est. Delivery Pill Box (Exact Screenshot 2 Match) */}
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
          disabled={!product.inStock}
          className="w-full h-[48px] rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:bg-neutral-300 text-white font-bold text-[15px] shadow-md shadow-orange-500/20 flex items-center justify-center gap-2.5 active:scale-[0.985] transition-all"
        >
          <ShoppingCart className="w-[19px] h-[19px] stroke-[2.2]" />
          <span>
            {existingCartQty > 0
              ? `Update Cart (${quantity} units · ₹${(
                  product.price * quantity
                ).toLocaleString('en-IN')})`
              : `Add to Cart · ₹${(product.price * quantity).toLocaleString('en-IN')}`}
          </span>
        </button>
      </div>
    </div>
  );
};
