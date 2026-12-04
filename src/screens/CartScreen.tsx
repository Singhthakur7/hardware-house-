import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  X,
  Banknote,
  Smartphone,
} from 'lucide-react';
import {
  CartItem,
  Order,
  PaymentMode,
  Product,
  StoreSettings,
  UserProfile,
} from '../types/store';
import {
  buildOrderWhatsAppMessage,
  buildWhatsAppUrl,
  formatRupees,
  openExternalSafe,
} from '../services/storeService';
import { ProductImage, WhatsAppIcon } from '../components/HardwareArtwork';

interface CartScreenProps {
  cart: CartItem[];
  products: Product[];
  profile: UserProfile;
  settings: StoreSettings;
  checkoutOpen: boolean;
  confirmedOrder: Order | null;
  onStartShopping: () => void;
  onOpenProduct: (productId: string) => void;
  onUpdateQty: (product: Product, qty: number) => void;
  onRemoveItem: (productId: string) => void;
  onOpenCheckout: () => void;
  onCloseCheckout: () => void;
  onPlaceOrder: (details: {
    customerName: string;
    mobile: string;
    address: string;
    paymentMode: PaymentMode;
  }) => void;
  onCloseOrderConfirmed: () => void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

export const CartScreen: React.FC<CartScreenProps> = ({
  cart,
  products,
  profile,
  settings,
  checkoutOpen,
  confirmedOrder,
  onStartShopping,
  onOpenProduct,
  onUpdateQty,
  onRemoveItem,
  onOpenCheckout,
  onCloseCheckout,
  onPlaceOrder,
  onCloseOrderConfirmed,
  onShowToast,
}) => {
  const [customerName, setCustomerName] = useState(profile.name);
  const [mobile, setMobile] = useState(profile.phone);
  const [address, setAddress] = useState(profile.address || 'Dadri, Greater Noida');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash on Delivery');

  const resolvedItems = useMemo(() => {
    return cart
      .map((item) => {
        const product = products.find((p) => p.id === item.productId);
        if (!product) return null;
        return { product, quantity: item.quantity };
      })
      .filter(Boolean) as { product: Product; quantity: number }[];
  }, [cart, products]);

  const subtotal = useMemo(
    () =>
      resolvedItems.reduce(
        (sum, entry) => sum + entry.product.price * entry.quantity,
        0
      ),
    [resolvedItems]
  );

  const deliveryCharge =
    resolvedItems.length === 0
      ? 0
      : subtotal >= settings.freeDeliveryThreshold
      ? 0
      : settings.deliveryCharge;

  const grandTotal = subtotal + deliveryCharge;

  const handleOpenCheckoutSheet = () => {
    setCustomerName(profile.name);
    setMobile(profile.phone);
    setAddress(profile.address || 'Dadri, Greater Noida');
    onOpenCheckout();
  };

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = customerName.trim();
    const cleanedMobile = mobile.replace(/\D/g, '');
    const trimmedAddress = address.trim();

    if (trimmedName.length < 2) {
      onShowToast('Please enter your full name', 'error');
      return;
    }
    if (cleanedMobile.length < 10) {
      onShowToast('Please enter a valid 10-digit mobile number', 'error');
      return;
    }
    if (trimmedAddress.length < 5) {
      onShowToast('Please enter a complete delivery address', 'error');
      return;
    }

    onPlaceOrder({
      customerName: trimmedName,
      mobile: cleanedMobile.slice(-10),
      address: trimmedAddress,
      paymentMode,
    });
  };

  const handleSendWhatsApp = (order: Order) => {
    const message = buildOrderWhatsAppMessage(order, settings);
    openExternalSafe(buildWhatsAppUrl(settings.whatsappNumber, message));
  };

  return (
    <div className="flex flex-col h-full bg-white relative">
      {/* Top Header (Exact Video Match: "Your Cart" left, orange grand total with coin icon right) */}
      <header className="shrink-0 bg-white safe-top z-20">
        <div className="h-[54px] px-4 flex items-center justify-between">
          <h1 className="text-[18px] font-bold text-neutral-900">Your Cart</h1>
          <div className="flex items-center gap-1.5 text-[#E85D1A] font-bold text-[15px] tabular-nums">
            <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
              <Coins className="w-3.5 h-3.5" />
            </span>
            <span>{formatRupees(grandTotal, true)}</span>
          </div>
        </div>
        {/* Centered orange "Cart Items" sub-header matching reference video */}
        <div className="pb-2.5 border-b border-neutral-100 text-center">
          <span className="text-[13px] font-semibold text-[#E85D1A]">
            Cart Items{resolvedItems.length > 0 ? ` (${resolvedItems.length})` : ''}
          </span>
        </div>
      </header>

      {/* Body */}
      {resolvedItems.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
          <div className="w-20 h-20 rounded-full bg-orange-50 text-[#E85D1A] flex items-center justify-center mb-4">
            <ShoppingBag className="w-9 h-9 stroke-[1.7]" />
          </div>
          <h2 className="text-[18px] font-bold text-neutral-900">
            Your cart is empty
          </h2>
          <p className="mt-1.5 text-[13.5px] text-neutral-500">
            Add items to your cart to see them here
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
            {/* Free delivery threshold info */}
            <div className="bg-[#EAF8EE] border border-[#BBF7D0] rounded-xl px-3.5 py-2.5 flex items-center gap-2 text-[#15803D] text-xs font-medium">
              <Truck className="w-4 h-4 shrink-0" />
              {deliveryCharge === 0 ? (
                <span>You unlocked FREE local delivery in {settings.location}!</span>
              ) : (
                <span>
                  Add ₹
                  {(settings.freeDeliveryThreshold - subtotal).toLocaleString('en-IN')}{' '}
                  more for FREE delivery
                </span>
              )}
            </div>

            {/* Cart Items List */}
            {resolvedItems.map(({ product, quantity }) => (
              <div
                key={product.id}
                className="bg-white rounded-2xl border border-neutral-100 p-3 shadow-2xs flex gap-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenProduct(product.id)}
                  className="w-[74px] h-[74px] rounded-xl bg-[#F5F6F8] p-1.5 shrink-0 flex items-center justify-center"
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
                      <h3 className="text-[13.5px] font-semibold text-neutral-900 leading-snug line-clamp-2">
                        {product.name}
                      </h3>
                      <p className="text-[11px] text-neutral-500 mt-0.5 truncate">
                        Sold by:{' '}
                        <span className="font-semibold text-neutral-700">
                          {product.vendorName || settings.storeName}
                        </span>
                      </p>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        ₹{product.price} / {product.unit} · MOQ {product.moq}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${product.name}`}
                      onClick={() => onRemoveItem(product.id)}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-rose-600 hover:bg-rose-50 active:scale-95 transition shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[15px] font-extrabold text-neutral-950 tabular-nums">
                      ₹{(product.price * quantity).toLocaleString('en-IN')}
                    </span>

                    {/* MOQ-enforced stepper */}
                    <div className="flex items-center border border-[#E85D1A]/40 rounded-lg overflow-hidden bg-orange-50/40">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => {
                          if (quantity <= product.moq) {
                            onShowToast(
                              `Minimum order is ${product.moq} units. Tap trash icon to remove.`,
                              'info'
                            );
                            return;
                          }
                          onUpdateQty(product, quantity - 1);
                        }}
                        className="w-8 h-8 flex items-center justify-center text-[#E85D1A] active:bg-orange-100"
                      >
                        <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                      <span className="min-w-[28px] text-center text-xs font-bold text-neutral-900 tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() => onUpdateQty(product, quantity + 1)}
                        className="w-8 h-8 flex items-center justify-center text-[#E85D1A] active:bg-orange-100"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}

            {/* Bill Summary Card */}
            <div className="bg-white rounded-2xl border border-neutral-100 p-4 shadow-2xs space-y-2.5">
              <h3 className="text-[14px] font-bold text-neutral-900">
                Bill Summary
              </h3>
              <div className="flex items-center justify-between text-[13px] text-neutral-600 tabular-nums">
                <span>Items Subtotal</span>
                <span className="font-semibold text-neutral-900">
                  {formatRupees(subtotal, true)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[13px] text-neutral-600 tabular-nums">
                <span>Delivery Charges</span>
                <span
                  className={`font-semibold ${
                    deliveryCharge === 0 ? 'text-[#16A34A]' : 'text-neutral-900'
                  }`}
                >
                  {deliveryCharge === 0 ? 'FREE' : formatRupees(deliveryCharge, true)}
                </span>
              </div>
              <div className="pt-2.5 border-t border-dashed border-neutral-200 flex items-center justify-between text-[15px] font-extrabold text-neutral-950 tabular-nums">
                <span>Grand Total</span>
                <span className="text-[#E85D1A]">{formatRupees(grandTotal, true)}</span>
              </div>
            </div>
          </div>

          {/* Sticky Proceed to Checkout Bar */}
          <div className="shrink-0 bg-white border-t border-neutral-100 px-4 py-3">
            <button
              type="button"
              onClick={handleOpenCheckoutSheet}
              className="w-full h-[48px] rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white font-bold text-[15px] shadow-md shadow-orange-500/20 flex items-center justify-between px-4 active:scale-[0.985] transition"
            >
              <span className="tabular-nums">{formatRupees(grandTotal, true)}</span>
              <span>Proceed to Checkout →</span>
            </button>
          </div>
        </>
      )}

      {/* Checkout Bottom Sheet */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px] animate-fade-in">
          <div className="w-full max-w-[430px] bg-white rounded-t-3xl max-h-[90dvh] flex flex-col animate-slide-up shadow-2xl">
            <div className="w-10 h-1.5 rounded-full bg-neutral-300 mx-auto mt-3 mb-1 shrink-0" />
            <div className="px-5 py-3 border-b border-neutral-100 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-[17px] font-bold text-neutral-900">
                  Delivery &amp; Checkout
                </h2>
                <p className="text-xs text-neutral-500">
                  {resolvedItems.length} item(s) · Total {formatRupees(grandTotal, true)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close checkout"
                onClick={onCloseCheckout}
                className="w-9 h-9 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitOrder}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-4 safe-bottom"
            >
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Customer Name
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm text-neutral-900 focus:outline-none focus:border-[#E85D1A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="10-digit WhatsApp / Phone number"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm text-neutral-900 focus:outline-none focus:border-[#E85D1A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Delivery Address
                </label>
                <textarea
                  rows={2}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Dadri, Greater Noida"
                  className="w-full p-3.5 rounded-xl border border-neutral-200 text-sm text-neutral-900 focus:outline-none focus:border-[#E85D1A] resize-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-neutral-700 mb-2">
                  Payment Mode
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: 'Cash on Delivery', Icon: Banknote },
                      { id: 'UPI on Delivery', Icon: Smartphone },
                    ] as const
                  ).map(({ id, Icon }) => {
                    const active = paymentMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPaymentMode(id)}
                        className={`p-3 rounded-xl border text-left flex items-center gap-2 transition ${
                          active
                            ? 'border-[#E85D1A] bg-orange-50/70 text-[#E85D1A]'
                            : 'border-neutral-200 bg-white text-neutral-700'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-bold leading-tight">{id}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-[48px] rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white font-bold text-[15px] shadow-md shadow-orange-500/20 active:scale-[0.985] transition"
              >
                Place Order · {formatRupees(grandTotal, true)}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Order Confirmation Modal with Prominent Green Send Order on WhatsApp */}
      {confirmedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px] animate-fade-in">
          <div className="w-full max-w-[380px] bg-white rounded-3xl p-5 shadow-2xl animate-scale-in text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#16A34A] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h2 className="mt-3.5 text-[19px] font-extrabold text-neutral-950">
              Order Placed Successfully!
            </h2>
            <p className="mt-1 text-xs font-semibold text-[#E85D1A] tabular-nums">
              Order ID: {confirmedOrder.id}
            </p>
            <p className="mt-2 text-xs text-neutral-500 leading-relaxed">
              Your order of{' '}
              <strong className="text-neutral-900">
                {formatRupees(confirmedOrder.total, true)}
              </strong>{' '}
              ({confirmedOrder.paymentMode}) has been saved. Send it on WhatsApp now
              for immediate dispatch from {settings.location}.
            </p>

            <div className="mt-4 bg-neutral-50 rounded-xl p-3 text-left text-xs space-y-1 border border-neutral-100">
              <div className="flex justify-between text-neutral-600">
                <span>Customer</span>
                <span className="font-semibold text-neutral-900">
                  {confirmedOrder.customerName}
                </span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>Items</span>
                <span className="font-semibold text-neutral-900">
                  {confirmedOrder.items.length} line item(s)
                </span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>Delivery</span>
                <span className="font-semibold text-neutral-900 truncate max-w-[180px]">
                  {confirmedOrder.address}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleSendWhatsApp(confirmedOrder)}
              className="mt-5 w-full h-[48px] rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-bold text-[14.5px] shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 active:scale-[0.985] transition"
            >
              <WhatsAppIcon className="w-5 h-5" />
              <span>Send Order on WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={onCloseOrderConfirmed}
              className="mt-2.5 w-full h-[42px] rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-semibold text-xs transition"
            >
              Done &amp; Continue Shopping
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
