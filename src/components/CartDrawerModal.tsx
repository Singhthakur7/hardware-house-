import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Plus,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  CartItem,
  PaymentMethodChoice,
  PaymentMode,
  Product,
  StoreSettings,
  UserProfile,
  Vendor,
} from '../types/store';
import {
  B2B_VENDOR_MIN_ORDER,
  evaluateB2BCartVendorGroups,
  formatRupees,
  getCartItemKey,
} from '../services/storeService';
import { ProductImage } from './HardwareArtwork';
import { CheckoutPaymentScreen } from './CheckoutPaymentScreen';

interface CartDrawerModalProps {
  cart: CartItem[];
  products: Product[];
  vendors?: Vendor[];
  profile: UserProfile;
  settings: StoreSettings;
  onClose: () => void;
  onProceedToCheckout?: () => void;
  onOpenProduct: (productId: string) => void;
  onUpdateCartItemQty: (
    cartItemKey: string,
    product: Product,
    nextQty: number
  ) => void;
  onRemoveCartItem: (cartItemKey: string) => void;
  onPlaceOrder: (details: {
    customerName: string;
    email?: string;
    shopName?: string;
    buyerGstin?: string;
    mobile: string;
    address: string;
    paymentMode: PaymentMode;
    paymentMethodChoice?: PaymentMethodChoice;
    gstEnabled: boolean;
    advanceUpiRef?: string;
  }) => Promise<void> | void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
  isLoggedIn?: boolean;
  onRequireLogin?: () => void;
}

export const CartDrawerModal: React.FC<CartDrawerModalProps> = ({
  cart,
  products,
  vendors = [],
  profile,
  settings,
  onClose,
  onProceedToCheckout,
  onOpenProduct,
  onUpdateCartItemQty,
  onRemoveCartItem,
  onPlaceOrder,
  onShowToast,
  isLoggedIn = true,
  onRequireLogin,
}) => {
  const defaultGst = Boolean(
    settings.gstSettings?.enableGst ?? settings.enableGST
  );
  const [gstEnabled, setGstEnabled] = useState(defaultGst);
  const [showPaymentScreen, setShowPaymentScreen] = useState(false);

  const effectiveSettings = useMemo<StoreSettings>(
    () => ({
      ...settings,
      enableGST: gstEnabled,
      gstSettings: {
        enableGst: gstEnabled,
        gstinNumber:
          settings.gstSettings?.gstinNumber || '09AABCH2026H1Z5',
        defaultGstPercent:
          settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18,
      },
    }),
    [settings, gstEnabled]
  );

  const b2bEval = useMemo(
    () =>
      evaluateB2BCartVendorGroups(
        cart,
        products,
        vendors,
        effectiveSettings
      ),
    [cart, products, vendors, effectiveSettings]
  );

  const totalLineItems = useMemo(
    () => b2bEval.groups.reduce((s, g) => s + g.items.length, 0),
    [b2bEval.groups]
  );

  const minHubOrderAmount =
    settings.minVendorOrderAmount ||
    settings.logisticsSettings?.minVendorOrderAmount ||
    B2B_VENDOR_MIN_ORDER;
  const shortfallHubs = useMemo(
    () =>
      b2bEval.groups
        .map((g, idx) => ({
          hubLabel: `HUB-${idx + 1}`,
          subtotal: g.subtotal,
          shortfall: Math.max(0, minHubOrderAmount - g.subtotal),
        }))
        .filter((h) => h.shortfall > 0),
    [b2bEval.groups, minHubOrderAmount]
  );
  const allHubsMeetMinimum =
    totalLineItems > 0 &&
    b2bEval.groups.length > 0 &&
    b2bEval.groups.every((hub) => hub.subtotal >= minHubOrderAmount);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px] animate-fade-in">
      <div className="w-full max-w-[430px] h-full bg-white shadow-2xl flex flex-col overflow-hidden">
        {showPaymentScreen && totalLineItems > 0 ? (
          <CheckoutPaymentScreen
            b2bEval={b2bEval}
            totalItems={totalLineItems}
            profile={profile}
            settings={effectiveSettings}
            gstEnabled={gstEnabled}
            isLoggedIn={isLoggedIn}
            onRequireLogin={onRequireLogin}
            onBack={() => setShowPaymentScreen(false)}
            onPlaceOrder={onPlaceOrder}
            onShowToast={onShowToast}
          />
        ) : (
          <>
            {/* Slide-Over Header */}
            <div className="px-4 py-3.5 border-b border-neutral-100 flex items-center justify-between bg-white shrink-0 safe-top">
              <div>
                <h2 className="text-[16.5px] font-extrabold text-neutral-950">
                  B2B Wholesale Cart
                </h2>
                <p className="text-[11.5px] text-neutral-500 tabular-nums">
                  {totalLineItems} item(s) across {b2bEval.groups.length}{' '}
                  {b2bEval.groups.length === 1 ? 'shipment' : 'shipments'} ·{' '}
                  {formatRupees(b2bEval.grandTotal)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close cart drawer"
                className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {totalLineItems === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
                <div className="w-16 h-16 rounded-full bg-orange-50 text-[#E85D1A] flex items-center justify-center mb-3">
                  <ShoppingBag className="w-8 h-8" />
                </div>
                <h3 className="text-[16px] font-bold text-neutral-900">
                  Your B2B cart is empty
                </h3>
                <p className="mt-1 text-xs text-neutral-500">
                  Select hardware products &amp; variants (₹{minHubOrderAmount.toLocaleString('en-IN')} minimum per Hub).
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-5 h-10 px-6 rounded-xl bg-[#E85D1A] text-white text-xs font-bold"
                >
                  Browse Products
                </button>
              </div>
            ) : (
          <>
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-[#FAFAFB]">
              {/* Grouped Shipment Cards (Per-Hub ₹1,500 Minimum Enforced Independently) */}
              {b2bEval.groups.map((group, groupIdx) => {
                const hubMeetsMin = group.subtotal >= minHubOrderAmount;
                const hubShortfall = Math.max(
                  0,
                  minHubOrderAmount - group.subtotal
                );
                return (
                <div
                  key={group.vendorId}
                  className={`rounded-2xl border overflow-hidden bg-white shadow-2xs ${
                    hubMeetsMin ? 'border-neutral-200/90' : 'border-amber-300'
                  }`}
                >
                  {/* Fulfillment Hub Header */}
                  <div
                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs border-b ${
                      hubMeetsMin
                        ? 'bg-neutral-50/90 border-neutral-100'
                        : 'bg-amber-50/60 border-amber-200/80'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Store className="w-3.5 h-3.5 text-[#E85D1A] shrink-0" />
                      <span className="font-mono font-black text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-white shrink-0">
                        HUB-{groupIdx + 1}
                      </span>
                      <span className="font-extrabold text-neutral-900 truncate">
                        {b2bEval.groups.length > 1
                          ? `Hardware House Fulfillment Hub #${groupIdx + 1}`
                          : 'Hardware House Fulfillment Hub'}
                      </span>
                    </div>
                    <div className="text-right shrink-0 tabular-nums flex items-center gap-1.5">
                      {hubMeetsMin ? (
                        <>
                          <span className="font-extrabold text-neutral-900">
                            {formatRupees(group.subtotal)}
                          </span>
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9.5px] font-extrabold whitespace-nowrap">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            ₹{minHubOrderAmount.toLocaleString('en-IN')} Min Met
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] font-extrabold text-amber-800 whitespace-nowrap">
                          ₹{group.subtotal.toLocaleString('en-IN')} / ₹
                          {minHubOrderAmount.toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Per-Hub Minimum Shortfall Notice */}
                  {!hubMeetsMin && (
                    <div className="px-3 py-1.5 bg-amber-50 border-b border-amber-200/80 text-amber-950 text-[11px] font-bold flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Add ₹{hubShortfall.toLocaleString('en-IN')} more to this
                        Hub to meet the ₹
                        {minHubOrderAmount.toLocaleString('en-IN')} minimum B2B
                        order
                      </span>
                    </div>
                  )}

                  {/* Hub Shipment Delivery Info */}
                  <div className="px-3 py-1.5 bg-neutral-50/50 text-neutral-600 text-[10.5px] font-semibold flex items-center justify-between border-b border-neutral-100">
                    <span>
                      Shipment #{groupIdx + 1} ({group.items.length}{' '}
                      {group.items.length === 1 ? 'item' : 'items'})
                    </span>
                    <span className="tabular-nums">
                      Delivery: {formatRupees(group.deliveryCharge)}
                    </span>
                  </div>

                  {/* Items inside this vendor group */}
                  <div className="divide-y divide-neutral-100">
                    {group.items.map(({ cartItem, product, lineSubtotal }) => {
                      const key =
                        cartItem.cartItemKey ||
                        getCartItemKey(cartItem.productId, cartItem.variantId);
                      const variantLabel =
                        cartItem.variantLabel || cartItem.unit || product.unit;
                      return (
                        <div key={key} className="p-3 flex gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenProduct(product.id);
                            }}
                            className="w-14 h-14 rounded-xl bg-[#F5F6F8] p-1.5 shrink-0 flex items-center justify-center"
                          >
                            <ProductImage
                              imageUrl={product.imageUrl}
                              artworkKey={product.artworkKey}
                              alt={product.name}
                              className="w-full h-full object-contain"
                            />
                          </button>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="text-[12.5px] font-bold text-neutral-900 leading-snug line-clamp-1">
                                  {product.name}
                                </h3>
                                <p className="text-[11px] font-semibold text-[#E85D1A] truncate">
                                  Variant: {variantLabel}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => onRemoveCartItem(key)}
                                aria-label="Remove item"
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-400 hover:text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="mt-2 flex items-center justify-between">
                              <span className="text-[13.5px] font-extrabold text-neutral-950 tabular-nums">
                                {formatRupees(lineSubtotal)}
                              </span>

                              <div className="flex items-center border border-[#E85D1A]/40 rounded-lg overflow-hidden bg-orange-50/40">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (cartItem.quantity <= product.moq) {
                                      onRemoveCartItem(key);
                                    } else {
                                      onUpdateCartItemQty(
                                        key,
                                        product,
                                        cartItem.quantity - 1
                                      );
                                    }
                                  }}
                                  className="w-7 h-7 flex items-center justify-center text-[#E85D1A]"
                                >
                                  <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                                </button>
                                <span className="min-w-[26px] text-center text-xs font-bold text-neutral-900 tabular-nums">
                                  {cartItem.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateCartItemQty(
                                      key,
                                      product,
                                      cartItem.quantity + 1
                                    )
                                  }
                                  className="w-7 h-7 flex items-center justify-center text-[#E85D1A]"
                                >
                                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                );
              })}

              {/* Optional GST / Tax Toggle (OFF by default unless toggled) */}
              <div className="bg-white rounded-2xl border border-neutral-100 p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-neutral-900">
                    Add GST ({b2bEval.gstPercent}%) Tax Invoice
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    Optional B2B GST breakdown (Off by default)
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={gstEnabled}
                  onClick={() => setGstEnabled((v) => !v)}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                    gstEnabled ? 'bg-[#E85D1A]' : 'bg-neutral-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      gstEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Drawer Footer Totals + Checkout Button */}
            <div className="p-4 bg-white border-t border-neutral-100 space-y-2.5 shrink-0 safe-bottom">
              {!allHubsMeetMinimum && shortfallHubs.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-[11.5px] font-bold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {shortfallHubs
                      .map(
                        (h) =>
                          `${h.hubLabel}: Add ₹${h.shortfall.toLocaleString('en-IN')} more`
                      )
                      .join(' · ')}{' '}
                    (₹{minHubOrderAmount.toLocaleString('en-IN')} min / hub)
                  </span>
                </div>
              )}

              <div className="space-y-1 text-xs tabular-nums">
                <div className="flex justify-between text-neutral-600">
                  <span>Items Subtotal (incl. GST)</span>
                  <span className="font-semibold text-neutral-900">
                    {formatRupees(b2bEval.itemsSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span className="flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-neutral-400" />
                    Delivery Charge ({b2bEval.groups.length}{' '}
                    {b2bEval.groups.length === 1 ? 'Shipment' : 'Shipments'})
                  </span>
                  <span className="font-semibold text-neutral-900">
                    {formatRupees(b2bEval.totalDeliveryCharge)}
                  </span>
                </div>
                {gstEnabled && (
                  <div className="flex justify-between text-[11px] text-neutral-500">
                    <span>
                      Incl. GST (Taxable: {formatRupees(b2bEval.subTotalExclGst)})
                    </span>
                    <span className="font-semibold text-neutral-700">
                      {formatRupees(b2bEval.taxAmount)}
                    </span>
                  </div>
                )}
                {Math.abs(b2bEval.roundOff) > 0.001 && (
                  <div className="flex justify-between text-[11px] text-neutral-500">
                    <span>Round off</span>
                    <span className="font-semibold text-neutral-700">
                      {b2bEval.roundOff < 0 ? '-' : '+'}
                      {formatRupees(Math.abs(b2bEval.roundOff))}
                    </span>
                  </div>
                )}
                <div className="pt-1.5 border-t border-neutral-100 flex justify-between text-[14px] font-extrabold text-neutral-950">
                  <span>Grand Total</span>
                  <span>{formatRupees(b2bEval.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-[11.5px] font-bold text-emerald-700">
                  <span>Advance Payable Now</span>
                  <span>{formatRupees(b2bEval.advancePayableNow)}</span>
                </div>
                <div className="flex justify-between text-[12px] font-extrabold text-[#E85D1A]">
                  <span>Balance COD on Delivery</span>
                  <span>{formatRupees(b2bEval.remainingCodBalance)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={!allHubsMeetMinimum}
                onClick={() => {
                  if (!allHubsMeetMinimum) return;
                  if (!isLoggedIn && onRequireLogin) {
                    onRequireLogin();
                    return;
                  }
                  if (onProceedToCheckout) {
                    onProceedToCheckout();
                  } else {
                    setShowPaymentScreen(true);
                  }
                }}
                className={`w-full h-[46px] rounded-xl font-bold text-sm flex items-center justify-between px-4 transition ${
                  allHubsMeetMinimum
                    ? 'bg-[#E85D1A] hover:bg-[#D45012] text-white shadow-md shadow-orange-500/20 active:scale-[0.985] cursor-pointer'
                    : 'bg-neutral-300 text-neutral-500 shadow-none cursor-not-allowed'
                }`}
              >
                <span className="tabular-nums">
                  Advance: {formatRupees(b2bEval.advancePayableNow)}
                </span>
                <span>
                  {allHubsMeetMinimum
                    ? 'Proceed to Checkout →'
                    : `₹${minHubOrderAmount.toLocaleString('en-IN')} Min / Hub Required`}
                </span>
              </button>
            </div>
          </>
        )}
          </>
        )}
      </div>
    </div>
  );
};
