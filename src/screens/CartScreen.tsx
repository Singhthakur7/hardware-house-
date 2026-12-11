import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  CartItem,
  Order,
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
import { ProductImage } from '../components/HardwareArtwork';
import { InvoiceReceiptModal } from '../components/InvoiceReceiptModal';
import { CheckoutPaymentScreen } from '../components/CheckoutPaymentScreen';

interface CartScreenProps {
  cart: CartItem[];
  products: Product[];
  vendors?: Vendor[];
  profile: UserProfile;
  settings: StoreSettings;
  checkoutOpen: boolean;
  confirmedOrder: Order | null;
  onStartShopping: () => void;
  onOpenProduct: (productId: string) => void;
  onUpdateCartItemQty: (
    cartItemKey: string,
    product: Product,
    qty: number
  ) => void;
  onRemoveCartItem: (cartItemKey: string) => void;
  onOpenCheckout: () => void;
  onCloseCheckout: () => void;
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
  onCloseOrderConfirmed: () => void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
  isLoggedIn?: boolean;
  onRequireLogin?: () => void;
}

export const CartScreen: React.FC<CartScreenProps> = ({
  cart,
  products,
  vendors = [],
  profile,
  settings,
  checkoutOpen,
  confirmedOrder,
  onStartShopping,
  onOpenProduct,
  onUpdateCartItemQty,
  onRemoveCartItem,
  onOpenCheckout,
  onCloseCheckout,
  onPlaceOrder,
  onCloseOrderConfirmed,
  onShowToast,
  isLoggedIn = true,
  onRequireLogin,
}) => {
  const defaultGst = Boolean(
    settings.gstSettings?.enableGst ?? settings.enableGST
  );
  const [gstEnabled, setGstEnabled] = useState<boolean>(defaultGst);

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

  const handleOpenCheckoutSheet = () => {
    if (!b2bEval.allVendorsMeetMin && b2bEval.firstShortfallGroup) {
      const g = b2bEval.firstShortfallGroup;
      const groupNumber =
        b2bEval.groups.findIndex((grp) => grp.vendorId === g.vendorId) + 1;
      onShowToast(
        `Add ₹${g.shortfallAmount.toLocaleString('en-IN')} more to Shipment #${Math.max(1, groupNumber)} to meet the ₹1,500 minimum B2B order.`,
        'error'
      );
      return;
    }
    if (!isLoggedIn && onRequireLogin) {
      onRequireLogin();
      return;
    }
    onOpenCheckout();
  };

  if (checkoutOpen && totalLineItems > 0) {
    return (
      <>
        <CheckoutPaymentScreen
          b2bEval={b2bEval}
          totalItems={totalLineItems}
          profile={profile}
          settings={effectiveSettings}
          gstEnabled={gstEnabled}
          isLoggedIn={isLoggedIn}
          onRequireLogin={onRequireLogin}
          onBack={onCloseCheckout}
          onPlaceOrder={onPlaceOrder}
          onShowToast={onShowToast}
        />
        {confirmedOrder && (
          <InvoiceReceiptModal
            order={confirmedOrder}
            settings={settings}
            onClose={onCloseOrderConfirmed}
            onShowToast={onShowToast}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white relative">
      {/* Top Header */}
      <header className="shrink-0 bg-white safe-top z-20">
        <div className="h-[54px] px-4 flex items-center justify-between">
          <h1 className="text-[18px] font-bold text-neutral-900">Your Cart</h1>
          <div className="flex items-center gap-1.5 text-[#E85D1A] font-bold text-[15px] tabular-nums">
            <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
              <Coins className="w-3.5 h-3.5" />
            </span>
            <span>{formatRupees(b2bEval.grandTotal)}</span>
          </div>
        </div>
        <div className="pb-2.5 border-b border-neutral-100 text-center">
          <span className="text-[13px] font-semibold text-[#E85D1A]">
            B2B Wholesale Cart
            {totalLineItems > 0
              ? ` (${totalLineItems} items · ${b2bEval.groups.length} ${
                  b2bEval.groups.length === 1 ? 'shipment' : 'shipments'
                })`
              : ''}
          </span>
        </div>
      </header>

      {/* Body */}
      {totalLineItems === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
          <div className="w-20 h-20 rounded-full bg-orange-50 text-[#E85D1A] flex items-center justify-center mb-4">
            <ShoppingBag className="w-9 h-9 stroke-[1.7]" />
          </div>
          <h2 className="text-[18px] font-bold text-neutral-900">
            Your cart is empty
          </h2>
          <p className="mt-1.5 text-[13.5px] text-neutral-500">
            Add hardware items to build a B2B order (₹1,500 min per shipment)
          </p>
          <button
            type="button"
            onClick={onStartShopping}
            className="mt-6 h-[44px] px-8 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-[14px] font-bold shadow-md shadow-orange-500/20 active:scale-95 transition"
          >
            Start Shopping
          </button>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-3 pb-6 space-y-3 bg-[#FAFAFB]">
            {/* B2B Partial COD & Minimum Order Policy Banner */}
            <div className="bg-slate-900 text-white rounded-2xl p-3 text-xs flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">
                  B2B Wholesale Rules: ₹1,500 Min / Shipment · Partial COD Only
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Mandatory Advance = <strong>2 × Delivery Charge</strong> (
                  {formatRupees(b2bEval.advancePayableNow)}). Remaining{' '}
                  <strong>{formatRupees(b2bEval.remainingCodBalance)}</strong> is
                  COD on delivery.
                </p>
              </div>
            </div>

            {/* Grouped Shipment Cards (Per-Vendor ₹1,500 Minimum Preserved Internally) */}
            {b2bEval.groups.map((group, groupIdx) => (
              <div
                key={group.vendorId}
                className={`bg-white rounded-2xl border overflow-hidden shadow-2xs ${
                  group.meetsMinimum
                    ? 'border-emerald-200'
                    : 'border-amber-300'
                }`}
              >
                {/* Fulfillment Hub Header */}
                <div
                  className={`px-3.5 py-2.5 flex items-center justify-between border-b ${
                    group.meetsMinimum
                      ? 'bg-emerald-50/70 border-emerald-100'
                      : 'bg-amber-50/90 border-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Store className="w-4 h-4 text-[#E85D1A] shrink-0" />
                    <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-900 text-white">
                      HUB-{groupIdx + 1}
                    </span>
                    <span className="text-xs font-extrabold text-neutral-900 truncate">
                      {b2bEval.groups.length > 1
                        ? `Hardware House Fulfillment Hub #${groupIdx + 1}`
                        : 'Hardware House Fulfillment Hub'}
                    </span>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className="text-xs font-black text-neutral-900">
                      {formatRupees(group.subtotal)}
                    </span>
                    <span className="text-[10px] text-neutral-500 ml-1">
                      / ₹{B2B_VENDOR_MIN_ORDER.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                {/* Per-Shipment ₹1,500 Rule Prompt */}
                {!group.meetsMinimum ? (
                  <div className="px-3.5 py-2 bg-amber-100/90 text-amber-950 text-xs font-bold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      Add ₹{group.shortfallAmount.toLocaleString('en-IN')} more
                      to Shipment #{groupIdx + 1} to meet the ₹1,500 minimum B2B
                      order.
                    </span>
                  </div>
                ) : (
                  <div className="px-3.5 py-1.5 bg-emerald-50/50 text-emerald-800 text-[11px] font-bold flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ₹1,500 B2B minimum met
                    </span>
                    <span>
                      Sub-Order Delivery: {formatRupees(group.deliveryCharge)}
                    </span>
                  </div>
                )}

                {/* Vendor Items */}
                <div className="divide-y divide-neutral-100">
                  {group.items.map(({ cartItem, product, lineSubtotal }) => {
                    const key =
                      cartItem.cartItemKey ||
                      getCartItemKey(cartItem.productId, cartItem.variantId);
                    const variantLabel =
                      cartItem.variantLabel || cartItem.unit || product.unit;
                    const unitPrice = cartItem.unitPrice ?? product.price;

                    return (
                      <div key={key} className="p-3 flex gap-3">
                        <button
                          type="button"
                          onClick={() => onOpenProduct(product.id)}
                          className="w-[70px] h-[70px] rounded-xl bg-[#F5F6F8] p-1.5 shrink-0 flex items-center justify-center"
                        >
                          <ProductImage
                            imageUrl={product.imageUrl}
                            artworkKey={product.artworkKey}
                            alt={product.name}
                            className="w-full h-full object-contain"
                          />
                        </button>

                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenProduct(product.id)}
                              className="text-left min-w-0"
                            >
                              <h3 className="text-[13px] font-semibold text-neutral-900 leading-snug line-clamp-2">
                                {product.name}
                              </h3>
                              <p className="text-[11px] font-semibold text-[#E85D1A] mt-0.5 truncate">
                                Variant: {variantLabel}
                              </p>
                              <p className="text-[10.5px] text-neutral-500 mt-0.5 tabular-nums">
                                ₹{unitPrice} / {cartItem.unit || product.unit} ·
                                MOQ {product.moq}
                              </p>
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${product.name}`}
                              onClick={() => onRemoveCartItem(key)}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-400 hover:text-rose-600 hover:bg-rose-50 active:scale-95 transition shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className="text-[14.5px] font-extrabold text-neutral-950 tabular-nums">
                              {formatRupees(lineSubtotal)}
                            </span>

                            <div className="flex items-center border border-[#E85D1A]/40 rounded-lg overflow-hidden bg-orange-50/40">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                onClick={() => {
                                  if (cartItem.quantity <= product.moq) {
                                    onShowToast(
                                      `Minimum order is ${product.moq} units. Tap trash icon to remove.`,
                                      'info'
                                    );
                                    return;
                                  }
                                  onUpdateCartItemQty(
                                    key,
                                    product,
                                    cartItem.quantity - 1
                                  );
                                }}
                                className="w-7 h-7 flex items-center justify-center text-[#E85D1A] active:bg-orange-100"
                              >
                                <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                              </button>
                              <span className="min-w-[28px] text-center text-xs font-bold text-neutral-900 tabular-nums">
                                {cartItem.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                onClick={() =>
                                  onUpdateCartItemQty(
                                    key,
                                    product,
                                    cartItem.quantity + 1
                                  )
                                }
                                className="w-7 h-7 flex items-center justify-center text-[#E85D1A] active:bg-orange-100"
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
            ))}

            {/* Optional GST / Tax Toggle Card */}
            <div className="bg-white rounded-2xl border border-neutral-100 p-3.5 shadow-2xs flex items-center justify-between gap-3">
              <div>
                <p className="text-[13px] font-bold text-neutral-900">
                  Include {b2bEval.gstPercent}% GST Tax Breakdown
                </p>
                <p className="text-[11px] text-neutral-500">
                  Optional B2B GST tax invoice (Off by default)
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={gstEnabled}
                onClick={() => setGstEnabled((v) => !v)}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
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

            {/* Bill & Partial COD Breakdown Card */}
            <div className="bg-white rounded-2xl border border-neutral-100 p-4 shadow-2xs space-y-2">
              <h3 className="text-[14px] font-bold text-neutral-900">
                B2B Bill &amp; Partial COD Breakdown
              </h3>
              <div className="flex items-center justify-between text-[13px] text-neutral-600 tabular-nums">
                <span>
                  Items Subtotal (incl. GST · {b2bEval.groups.length}{' '}
                  {b2bEval.groups.length === 1 ? 'Shipment' : 'Shipments'})
                </span>
                <span className="font-semibold text-neutral-900">
                  {formatRupees(b2bEval.itemsSubtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[13px] text-neutral-600 tabular-nums">
                <span className="flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5 text-neutral-400" />
                  Total Delivery Charge ({b2bEval.groups.length} Sub-Orders)
                </span>
                <span className="font-semibold text-neutral-900">
                  {formatRupees(b2bEval.totalDeliveryCharge)}
                </span>
              </div>
              {gstEnabled && (
                <div className="flex items-center justify-between text-[12px] text-neutral-500 tabular-nums">
                  <span>
                    Incl. GST (Taxable: {formatRupees(b2bEval.subTotalExclGst)})
                  </span>
                  <span className="font-semibold text-neutral-700">
                    {formatRupees(b2bEval.taxAmount)}
                  </span>
                </div>
              )}
              {Math.abs(b2bEval.roundOff) > 0.001 && (
                <div className="flex items-center justify-between text-[12px] text-neutral-500 tabular-nums">
                  <span>Round off</span>
                  <span className="font-semibold text-neutral-700">
                    {b2bEval.roundOff < 0 ? '-' : '+'}
                    {formatRupees(Math.abs(b2bEval.roundOff))}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-dashed border-neutral-200 flex items-center justify-between text-[15px] font-extrabold text-neutral-950 tabular-nums">
                <span>Grand Total</span>
                <span>{formatRupees(b2bEval.grandTotal)}</span>
              </div>
              <div className="my-1.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3 text-[#065F46]">
                <div className="flex items-center gap-1.5 font-bold text-[13px] text-[#065F46]">
                  <span aria-hidden="true">📦</span>
                  <span>How Partial COD works</span>
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-[#047857]">
                  Pay a small advance online to confirm your order. The
                  remaining balance is collected at the time of delivery — easy
                  and flexible.
                </p>
              </div>
              <div className="flex items-center justify-between text-[13.5px] font-extrabold text-[#E85D1A] tabular-nums">
                <span>Remaining Balance (COD on Delivery)</span>
                <span>{formatRupees(b2bEval.remainingCodBalance)}</span>
              </div>
            </div>
          </div>

          {/* Sticky Proceed to Checkout Bar */}
          <div className="shrink-0 bg-white border-t border-neutral-100 px-4 py-3 space-y-2">
            {!b2bEval.allVendorsMeetMin && b2bEval.firstShortfallGroup && (
              <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Add ₹
                  {b2bEval.firstShortfallGroup.shortfallAmount.toLocaleString(
                    'en-IN'
                  )}{' '}
                  more to your shipment group to meet the ₹1,500 minimum B2B
                  order.
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={!b2bEval.allVendorsMeetMin}
              onClick={handleOpenCheckoutSheet}
              className="w-full h-[48px] rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:bg-neutral-300 disabled:text-neutral-500 text-white font-bold text-[14.5px] shadow-md shadow-orange-500/20 flex items-center justify-between px-4 active:scale-[0.985] transition"
            >
              <span className="tabular-nums">
                Advance: {formatRupees(b2bEval.advancePayableNow)}
              </span>
              <span>
                {b2bEval.allVendorsMeetMin
                  ? 'Proceed to Checkout →'
                  : '₹1,500 Min Order Required'}
              </span>
            </button>
          </div>
        </>
      )}

      {/* Instant Printable / Downloadable Tax / Estimate Invoice Receipt */}
      {confirmedOrder && (
        <InvoiceReceiptModal
          order={confirmedOrder}
          settings={settings}
          onClose={onCloseOrderConfirmed}
          onShowToast={onShowToast}
        />
      )}
    </div>
  );
};
