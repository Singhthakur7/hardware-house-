import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { Product } from '../types/store';
import { getDiscountPercent } from '../services/storeService';
import { ProductImage } from './HardwareArtwork';

interface ProductCardProps {
  product: Product;
  cartQty: number;
  compact?: boolean;
  onOpen: (productId: string) => void;
  onAdd: (product: Product) => void;
  onUpdateQty: (product: Product, nextQty: number) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  cartQty,
  compact = false,
  onOpen,
  onAdd,
  onUpdateQty,
}) => {
  const primaryVariant = product.variants?.[0];
  const displayPrice = primaryVariant ? primaryVariant.price : product.price;
  const displayMrp = primaryVariant ? primaryVariant.mrp : product.mrp;
  const displayUnit = primaryVariant ? primaryVariant.unit : product.unit;
  const discount = getDiscountPercent(displayPrice, displayMrp);
  const variantCount = product.variants?.length || 1;

  const handleDecrement = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (cartQty <= product.moq) {
      onUpdateQty(product, 0);
    } else {
      onUpdateQty(product, cartQty - 1);
    }
  };

  const handleIncrement = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUpdateQty(product, cartQty + 1);
  };

  const handleAddClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!product.inStock) return;
    onAdd(product);
  };

  return (
    <div
      onClick={() => onOpen(product.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(product.id);
        }
      }}
      className="bg-white rounded-xl overflow-hidden flex flex-col text-left cursor-pointer active:scale-[0.985] transition-transform"
    >
      {/* Image Box with yellow top-left discount badge & overlapping bottom-right Add / Stepper */}
      <div
        className={`relative w-full ${
          compact ? 'aspect-square' : 'aspect-[1/0.96]'
        } bg-neutral-100 rounded-xl overflow-visible`}
      >
        <div className="w-full h-full rounded-xl overflow-hidden p-2 flex items-center justify-center bg-[#F4F5F7]">
          <ProductImage
            imageUrl={product.imageUrl}
            artworkKey={product.artworkKey}
            alt={product.name}
            className="w-full h-full object-contain rounded-lg"
          />
        </div>

        {/* Yellow Discount Badge (#FACC15) matching reference video */}
        {discount > 0 && (
          <span className="absolute top-0 left-0 bg-[#FACC15] text-neutral-900 text-[10px] font-extrabold px-2 py-0.5 rounded-tl-xl rounded-br-lg tracking-tight shadow-xs">
            {discount}% Off
          </span>
        )}

        {/* Out of Stock overlay */}
        {!product.inStock && (
          <div className="absolute inset-0 rounded-xl bg-white/75 flex items-center justify-center">
            <span className="bg-neutral-800 text-white text-[10px] font-bold px-2.5 py-1 rounded-md">
              Out of Stock
            </span>
          </div>
        )}

        {/* Overlapping White Add button with orange border OR - qty + stepper */}
        {product.inStock && (
          <div className="absolute -bottom-2.5 right-1.5 z-10">
            {cartQty === 0 ? (
              <button
                type="button"
                onClick={handleAddClick}
                className="min-w-[60px] h-[30px] px-3 bg-white border border-[#E85D1A] text-[#E85D1A] rounded-lg text-xs font-bold shadow-sm hover:bg-orange-50 active:scale-95 transition-all whitespace-nowrap"
              >
                Add
              </button>
            ) : (
              <div
                onClick={(e) => e.stopPropagation()}
                className="h-[30px] bg-[#E85D1A] text-white rounded-lg shadow-sm flex items-center overflow-hidden"
              >
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={handleDecrement}
                  className="w-7 h-full flex items-center justify-center active:bg-black/15"
                >
                  <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
                <span className="px-1.5 text-xs font-bold tabular-nums min-w-[20px] text-center">
                  {cartQty}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={handleIncrement}
                  className="w-7 h-full flex items-center justify-center active:bg-black/15"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Product Info */}
      <div className="pt-3.5 pb-1.5 px-1 flex-1 flex flex-col">
        <h3 className="text-[12.5px] font-semibold text-neutral-900 leading-[1.3] line-clamp-2 min-h-[32px]">
          {product.name}
        </h3>
        <p className="mt-0.5 text-[10.5px] font-medium text-neutral-500 truncate">
          Sold by:{' '}
          <span className="text-neutral-700 font-semibold">
            {product.vendorName || 'Hardware House'}
          </span>
        </p>
        <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-neutral-500">
          <span className="truncate">
            {displayUnit}
            {variantCount > 1 ? ` · ${variantCount} options` : ''}
          </span>
          {product.moq > 1 && (
            <span className="text-[10px] font-semibold text-[#E85D1A] shrink-0">
              MOQ {product.moq}
            </span>
          )}
        </div>
        <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
          <span className="text-[14px] font-extrabold text-neutral-950">
            ₹{displayPrice}
          </span>
          {displayMrp > displayPrice && (
            <span className="text-[11px] text-neutral-400 line-through">
              ₹{displayMrp}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
