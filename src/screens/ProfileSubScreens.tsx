import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Heart,
  Lock,
  MapPin,
  PhoneCall,
  Receipt,
  Search,
  Share2,
  ShoppingBag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Order,
  OrderStatus,
  Product,
  ProductSuggestion,
  ProfileSubScreen,
  StoreSettings,
  UserProfile,
  WalletTransaction,
} from '../types/store';
import { HELP_FAQS, SERVICEABLE_AREAS } from '../data/initialData';
import {
  buildOrderWhatsAppMessage,
  buildTelUrl,
  buildWhatsAppUrl,
  formatRupees,
  openExternalSafe,
} from '../services/storeService';
import {
  ensureSubOrderInvoiceSnapshot,
  generateInvoicePDF,
  generateOcnPDF,
} from '../services/invoiceService';
import {
  isOrderItemAvailable,
  isRtoStatus,
} from '../services/commissionService';
import { isSubOrderCancellableByBuyer } from '../services/marketplaceService';
import {
  GoldCoinsIllustration,
  ProductImage,
  WhatsAppIcon,
} from '../components/HardwareArtwork';
import { InvoiceReceiptModal } from '../components/InvoiceReceiptModal';
import { OrderTrackingTimeline } from '../components/OrderTrackingTimeline';

interface ProfileSubScreensProps {
  subScreen: ProfileSubScreen;
  orders: Order[];
  transactions: WalletTransaction[];
  walletBalance: number;
  wishlistIds: string[];
  products: Product[];
  profile: UserProfile;
  settings: StoreSettings;
  suggestions: ProductSuggestion[];
  onBack: () => void;
  onOpenProduct: (productId: string) => void;
  onToggleWishlist: (productId: string) => void;
  onAddSuggestion: (item: { productName: string; brand: string; notes: string }) => void;
  onCancelSubOrder?: (params: {
    masterOrderId: string;
    subOrderId: string;
    reason?: string;
  }) => Promise<{
    status: string;
    cancellationReason: string;
    hadIssuedInvoice: boolean;
    debitNoteNumber?: string;
    debitNoteDate?: string;
    ocnNumber?: string;
    ocnDate?: string;
  }>;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

const STATUS_STYLE: Record<OrderStatus, string> = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Confirmed: 'bg-blue-50 text-blue-700 border-blue-200',
  Packed: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Shipped: 'bg-purple-50 text-purple-700 border-purple-200',
  Delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
  'RTO Initiated': 'bg-orange-50 text-orange-800 border-orange-300',
  'RTO Received': 'bg-red-50 text-red-800 border-red-300',
  'RTO Delivered': 'bg-rose-50 text-rose-800 border-rose-300',
};

const TITLES: Record<ProfileSubScreen, string> = {
  orders: 'Order History',
  transactions: 'Transactions',
  help: 'Help Center',
  suggest: 'Suggest a Product',
  wishlist: 'My Wishlist',
  serviceable: 'Serviceable Areas',
  refer: 'Refer & Earn',
  terms: 'Terms & Privacy Policy',
};

export const ProfileSubScreens: React.FC<ProfileSubScreensProps> = ({
  subScreen,
  orders,
  transactions,
  walletBalance,
  wishlistIds,
  products,
  profile,
  settings,
  suggestions,
  onBack,
  onOpenProduct,
  onToggleWishlist,
  onAddSuggestion,
  onCancelSubOrder,
  onShowToast,
}) => {
  const [areaSearch, setAreaSearch] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [suggestName, setSuggestName] = useState('');
  const [suggestBrand, setSuggestBrand] = useState('');
  const [suggestNotes, setSuggestNotes] = useState('');
  const [policyTab, setPolicyTab] = useState<'terms' | 'privacy' | 'shipping'>('terms');
  const [activeInvoiceOrder, setActiveInvoiceOrder] = useState<Order | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{
    masterOrderId: string;
    subOrderId: string;
    shipmentIndex: number;
    hasAdvancePaid: boolean;
  } | null>(null);
  const [cancelReasonPreset, setCancelReasonPreset] = useState<string>(
    'Ordered by mistake'
  );
  const [cancelCustomReason, setCancelCustomReason] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelModalError, setCancelModalError] = useState('');

  const BUYER_CANCEL_REASONS = [
    'Ordered by mistake',
    'Need different item / size',
    'Delay in processing',
    'Found better price',
    'Other',
  ] as const;

  const handleConfirmBuyerCancel = async () => {
    if (!cancelTarget || !onCancelSubOrder || cancelSubmitting) return;
    setCancelSubmitting(true);
    setCancelModalError('');
    try {
      const chosenReason =
        cancelReasonPreset === 'Other'
          ? cancelCustomReason.trim() || 'Other'
          : cancelCustomReason.trim()
          ? `${cancelReasonPreset} — ${cancelCustomReason.trim()}`
          : cancelReasonPreset;
      const res = await onCancelSubOrder({
        masterOrderId: cancelTarget.masterOrderId,
        subOrderId: cancelTarget.subOrderId,
        reason: chosenReason,
      });
      onShowToast(
        res?.ocnNumber
          ? `Shipment ${cancelTarget.subOrderId} cancelled · OCN ${res.ocnNumber} generated.`
          : cancelTarget.hasAdvancePaid
          ? `Shipment ${cancelTarget.subOrderId} cancelled. Advance refund marked pending.`
          : `Shipment ${cancelTarget.subOrderId} cancelled successfully.`,
        'info'
      );
      setCancelTarget(null);
      setCancelCustomReason('');
      setCancelReasonPreset('Ordered by mistake');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not cancel this shipment. Please try again.';
      setCancelModalError(msg);
      onShowToast(msg, 'error');
    } finally {
      setCancelSubmitting(false);
    }
  };

  const wishlistProducts = products.filter((p) => wishlistIds.includes(p.id));

  const filteredAreas = SERVICEABLE_AREAS.filter((a) => {
    const q = areaSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      a.city.toLowerCase().includes(q) ||
      a.pin.includes(q)
    );
  });

  const handleCopyReferral = async () => {
    try {
      await navigator.clipboard.writeText(profile.referralCode);
      onShowToast(`Referral code ${profile.referralCode} copied!`, 'success');
    } catch {
      onShowToast(`Your code: ${profile.referralCode}`, 'info');
    }
  };

  const handleShareReferral = () => {
    const msg = `Shop wholesale Door Fittings, Fasteners & Locks from ${settings.storeName} (${settings.location})! Use my code *${profile.referralCode}* on your first order.`;
    openExternalSafe(buildWhatsAppUrl(settings.whatsappNumber, msg));
  };

  const handleSuggestSubmit = (e: React.FormEvent, sendViaWhatsApp = false) => {
    e.preventDefault();
    if (!suggestName.trim()) {
      onShowToast('Please enter the hardware product name', 'error');
      return;
    }
    onAddSuggestion({
      productName: suggestName.trim(),
      brand: suggestBrand.trim(),
      notes: suggestNotes.trim(),
    });
    if (sendViaWhatsApp) {
      const msg = [
        `Hello *${settings.storeName}*, I'd like to request a hardware item:`,
        `*Product:* ${suggestName.trim()}`,
        suggestBrand.trim() ? `*Brand:* ${suggestBrand.trim()}` : '',
        suggestNotes.trim() ? `*Details:* ${suggestNotes.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      openExternalSafe(buildWhatsAppUrl(settings.whatsappNumber, msg));
    }
    setSuggestName('');
    setSuggestBrand('');
    setSuggestNotes('');
  };

  return (
    <div className="flex flex-col h-full bg-[#FAFAFB]">
      {/* Top Sub-Screen Header matching video */}
      <header className="shrink-0 bg-white border-b border-neutral-100 safe-top z-20">
        <div className="h-[54px] px-3 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="w-10 h-10 rounded-xl border border-neutral-200 flex items-center justify-center text-neutral-700 hover:bg-neutral-50 active:scale-95 transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-[16.5px] font-bold text-neutral-900">
            {TITLES[subScreen]}
          </h1>
          <div className="w-10" />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar pb-8">
        {/* 1. ORDER HISTORY */}
        {subScreen === 'orders' && (
          <div className="p-4 space-y-3">
            {orders.length === 0 ? (
              <div className="py-20 text-center px-6">
                <div className="w-16 h-16 rounded-2xl bg-neutral-100 text-neutral-400 flex items-center justify-center mx-auto mb-3">
                  <Receipt className="w-8 h-8" />
                </div>
                <h2 className="text-[16px] font-bold text-neutral-900">
                  No Orders Found
                </h2>
                <p className="mt-1 text-xs text-neutral-500">
                  Orders you place from Cart will appear here with live status tracking.
                </p>
              </div>
            ) : (
              orders.map((order) => {
                const subOrders = order.subOrders || [];
                const advancePaid =
                  order.advancePayableNow ?? 2 * Number(order.deliveryCharge || 0);
                const codBalance =
                  order.remainingCodBalance ??
                  Math.max(0, Number(order.grandTotal || order.total || 0) - advancePaid);
                const confirmedSubInvoices = subOrders
                  .map((s) =>
                    !s.stockConfirmed && (s.status === 'New Order' || !s.status)
                      ? ''
                      : String(s.buyerInvoiceNo || s.invoiceNumber || '').trim()
                  )
                  .filter(Boolean);
                const orderHasConfirmedInvoice = confirmedSubInvoices.length > 0;
                return (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl border border-neutral-200/70 p-4 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[14px] font-mono font-black text-neutral-900 tabular-nums">
                          Master Order: {order.id}
                        </p>
                        <p className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                          {orderHasConfirmedInvoice ? (
                            confirmedSubInvoices[0]
                          ) : (
                            <span className="font-bold text-amber-700">
                              Invoice Pending
                            </span>
                          )}{' '}
                          · {order.paymentMode}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                          STATUS_STYLE[order.status] ||
                          'bg-neutral-100 text-neutral-700 border-neutral-200'
                        }`}
                      >
                        {order.status}
                      </span>
                    </div>

                    {subOrders.length > 0 && (
                      <div className="space-y-2">
                        {subOrders.map((sub, sIdx) => {
                          const isSubPending =
                            !sub.stockConfirmed &&
                            (sub.status === 'New Order' || !sub.status);
                          const isSubCancelled =
                            sub.status === 'Cancelled' ||
                            order.status === 'Cancelled' ||
                            order.orderStatus === 'Cancelled';
                          const isSubDispatchedOrLater =
                            !isSubCancelled &&
                            (sub.status === 'In Transit' ||
                              sub.status === 'Delivered' ||
                              isRtoStatus(sub.status) ||
                              String(sub.status) === 'Dispatched' ||
                              String(sub.status) === 'Shipped' ||
                              String(sub.status) === 'Out for Delivery');
                          const canCancelThisSub =
                            Boolean(onCancelSubOrder) &&
                            !isSubCancelled &&
                            isSubOrderCancellableByBuyer(sub.status);
                          const subAdvancePaid = Number(
                            sub.advanceAllocated ??
                              sub.advancePaid ??
                              advancePaid ??
                              0
                          );
                          const assignedSubInv = isSubPending || isSubCancelled
                            ? ''
                            : String(
                                sub.buyerInvoiceNo || sub.invoiceNumber || ''
                              ).trim();
                          const subSnap = assignedSubInv
                            ? ensureSubOrderInvoiceSnapshot(
                                sub,
                                order,
                                settings,
                                sIdx + 1
                              )
                            : null;
                          return (
                            <div
                              key={sub.subOrderId}
                              className={`rounded-xl border p-2.5 space-y-2 ${
                                isSubCancelled
                                  ? 'bg-rose-50/40 border-rose-200'
                                  : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono font-black text-slate-900">
                                        {sub.subOrderId}
                                      </span>
                                      {isSubCancelled && (
                                        <span className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-200 text-rose-700 text-[10px] font-extrabold">
                                          Order Cancelled
                                        </span>
                                      )}
                                      {isSubCancelled && sub.ocnNumber && (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 font-mono text-[10px] font-extrabold">
                                          OCN: {sub.ocnNumber}
                                        </span>
                                      )}
                                      {isSubCancelled && subAdvancePaid > 0 && (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                                          Advance Paid — Refund Pending
                                        </span>
                                      )}
                                    </div>
                                    <span className="block text-[10.5px] font-mono text-slate-600">
                                      {isSubCancelled ? (
                                        <>
                                          {sub.ocnNumber ? (
                                            <span className="font-bold text-amber-800">
                                              OCN: {sub.ocnNumber}
                                            </span>
                                          ) : (
                                            <span className="font-bold text-rose-700">
                                              Cancelled
                                            </span>
                                          )}
                                          {sub.cancellationReason
                                            ? ` · ${sub.cancellationReason}`
                                            : ''}
                                        </>
                                      ) : (
                                        <>
                                          Invoice:{' '}
                                          {assignedSubInv ? (
                                            assignedSubInv
                                          ) : (
                                            <span className="font-bold text-amber-700">
                                              Invoice Pending
                                            </span>
                                          )}
                                        </>
                                      )}{' '}
                                      · Shipment #{sIdx + 1} · Fulfilled by{' '}
                                      {settings.storeName || 'Hardware House'}
                                    </span>
                                  </div>
                                  {isSubCancelled && sub.ocnNumber ? (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await generateOcnPDF({
                                            subOrder: sub,
                                            masterOrder: order,
                                            settings,
                                          });
                                          onShowToast(
                                            `Downloaded OCN PDF (${sub.ocnNumber})!`,
                                            'success'
                                          );
                                        } catch {
                                          onShowToast(
                                            'Could not download OCN PDF. Please try again.',
                                            'error'
                                          );
                                        }
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 active:scale-95 transition cursor-pointer"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>Download OCN (PDF)</span>
                                    </button>
                                  ) : !isSubCancelled ? (
                                    <button
                                      type="button"
                                      disabled={!subSnap}
                                      title={
                                        subSnap
                                          ? `Download ${assignedSubInv} PDF`
                                          : 'Tax Invoice will be available once AWB is generated'
                                      }
                                      onClick={() => {
                                        if (!subSnap) return;
                                        generateInvoicePDF(subSnap);
                                        onShowToast(
                                          `Downloaded ${subSnap.invoiceNumber} PDF!`,
                                          'success'
                                        );
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition"
                                    >
                                      <Download className="w-3 h-3 text-[#E85D1A]" />
                                      <span>
                                        {assignedSubInv
                                          ? 'Invoice PDF'
                                          : 'Invoice Pending'}
                                      </span>
                                    </button>
                                  ) : null}
                                </div>
                                <OrderTrackingTimeline
                                  status={sub.status}
                                  awbCode={sub.awbNumber || sub.awbCode}
                                  logisticsPartner={
                                    sub.courierName || sub.logisticsPartner
                                  }
                                  rejectionNote={sub.videoRejectionNote}
                                  cancellationReason={sub.cancellationReason}
                                  stockConfirmed={sub.stockConfirmed}
                                  hasPackingVideo={Boolean(sub.packingVideoUrl)}
                                  compact
                                />
                                {/* Pre-Dispatch Cancel Action OR Post-Dispatch Lock Note */}
                                {canCancelThisSub && (
                                  <div className="pt-1.5 border-t border-slate-200/80 flex items-center justify-between gap-2">
                                    <span className="text-[10.5px] text-slate-500">
                                      Need to change your order before dispatch?
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCancelModalError('');
                                        setCancelReasonPreset('Ordered by mistake');
                                        setCancelCustomReason('');
                                        setCancelTarget({
                                          masterOrderId: order.id,
                                          subOrderId: sub.subOrderId,
                                          shipmentIndex: sIdx + 1,
                                          hasAdvancePaid: subAdvancePaid > 0,
                                        });
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 active:scale-95 transition cursor-pointer"
                                    >
                                      <XCircle className="w-3 h-3" />
                                      <span>Cancel Order</span>
                                    </button>
                                  </div>
                                )}
                                {isSubDispatchedOrLater && (
                                  <div className="pt-1.5 border-t border-slate-200/80 flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-500">
                                    <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                                    <span>Cancellation unavailable after dispatch</span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {(() => {
                        const displayItems =
                          subOrders.length > 0
                            ? subOrders.flatMap((s) => s.items || [])
                            : order.items || [];
                        const hasRemovedItems = displayItems.some(
                          (it) => !isOrderItemAvailable(it)
                        );
                        return (
                          <>
                            <div className="bg-neutral-50 rounded-xl p-2.5 space-y-1.5 text-xs">
                              {displayItems.map((item, idx) => {
                                const isAvail = isOrderItemAvailable(item);
                                const origAmt = Number(
                                  item.total || item.subtotal || 0
                                );
                                return (
                                  <div
                                    key={`${order.id}-${idx}`}
                                    className={`flex items-start justify-between gap-2 ${
                                      isAvail
                                        ? 'text-neutral-700'
                                        : 'text-neutral-400'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <p
                                        className={`font-semibold truncate ${
                                          isAvail
                                            ? 'text-neutral-900'
                                            : 'line-through text-neutral-500'
                                        }`}
                                      >
                                        {item.productName || item.name} ×{' '}
                                        {item.qty || item.quantity}
                                      </p>
                                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                        <p className="text-[11px] text-neutral-500 truncate">
                                          {item.variantLabel || item.unit} ·
                                          Fulfilled by{' '}
                                          {settings.storeName || 'Hardware House'}
                                        </p>
                                        {!isAvail && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-extrabold">
                                            Unavailable / Removed by Seller
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0 tabular-nums">
                                      {isAvail ? (
                                        <span className="font-bold text-neutral-900">
                                          ₹{origAmt.toLocaleString('en-IN')}
                                        </span>
                                      ) : (
                                        <div className="flex flex-col items-end">
                                          <span className="text-[10px] line-through text-neutral-400">
                                            ₹{origAmt.toLocaleString('en-IN')}
                                          </span>
                                          <span className="font-extrabold text-rose-600">
                                            ₹0
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="flex flex-wrap items-center justify-between pt-1 gap-2">
                              <div className="text-xs text-neutral-600 space-y-0.5">
                                <div>
                                  Grand Total:{' '}
                                  <span className="text-[14px] font-extrabold text-neutral-950 tabular-nums">
                                    {formatRupees(order.grandTotal || order.total)}
                                  </span>
                                </div>
                                {hasRemovedItems && (
                                  <p className="text-[10.5px] font-semibold text-amber-700">
                                    Recalculated final bill after seller stock
                                    update
                                  </p>
                                )}
                                <div className="text-[11px]">
                                  <span className="text-emerald-700 font-bold">
                                    Advance: {formatRupees(advancePaid)}
                                  </span>{' '}
                                  ·{' '}
                                  <span className="text-[#E85D1A] font-extrabold">
                                    COD Due: {formatRupees(codBalance)}
                                  </span>
                                </div>
                              </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!orderHasConfirmedInvoice}
                          title={
                            orderHasConfirmedInvoice
                              ? 'View / Download Tax Invoice (PDF)'
                              : 'Tax Invoice will be available once stock is confirmed'
                          }
                          onClick={() => {
                            if (!orderHasConfirmedInvoice) return;
                            setActiveInvoiceOrder(order);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 disabled:opacity-50 disabled:cursor-not-allowed text-neutral-900 text-xs font-extrabold active:scale-95 transition"
                        >
                          <Receipt className="w-3.5 h-3.5 text-[#E85D1A]" />
                          <span>
                            {orderHasConfirmedInvoice
                              ? 'View / Download Invoice (PDF)'
                              : 'Invoice Pending'}
                          </span>
                        </button>
                        {orderHasConfirmedInvoice ? (
                          <button
                            type="button"
                            title="Download GST Tax Invoice PDF"
                            onClick={() => {
                              const confirmedSubs = subOrders.filter((s) => {
                                const isPending =
                                  !s.stockConfirmed &&
                                  (s.status === 'New Order' || !s.status);
                                return (
                                  !isPending &&
                                  Boolean(
                                    String(
                                      s.buyerInvoiceNo || s.invoiceNumber || ''
                                    ).trim()
                                  )
                                );
                              });
                              if (confirmedSubs.length === 0) return;
                              confirmedSubs.forEach((s, idx) => {
                                const snap = ensureSubOrderInvoiceSnapshot(
                                  s,
                                  order,
                                  settings,
                                  idx + 1
                                );
                                if ((snap.invoiceNumber || '').trim()) {
                                  generateInvoicePDF(snap);
                                }
                              });
                              onShowToast(
                                confirmedSubs.length === 1
                                  ? `Downloaded ${
                                      confirmedSubs[0].buyerInvoiceNo ||
                                      confirmedSubs[0].invoiceNumber
                                    } PDF!`
                                  : `Downloaded ${confirmedSubs.length} GST Tax Invoice PDF(s)!`,
                                'success'
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E85D1A] text-white text-xs font-bold active:scale-95 transition"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() =>
                            openExternalSafe(
                              buildWhatsAppUrl(
                                settings.whatsappSettings?.superAdminWhatsapp ||
                                  settings.whatsappNumber,
                                buildOrderWhatsAppMessage(order, settings)
                              )
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#25D366] text-white text-xs font-bold active:scale-95 transition"
                        >
                          <WhatsAppIcon className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </button>
                      </div>
                    </div>
                          </>
                        );
                      })()}
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeInvoiceOrder && (
          <InvoiceReceiptModal
            order={activeInvoiceOrder}
            settings={settings}
            onClose={() => setActiveInvoiceOrder(null)}
            onShowToast={onShowToast}
          />
        )}

        {/* 2. TRANSACTIONS */}
        {subScreen === 'transactions' && (
          <div className="p-4 space-y-4">
            <div className="brand-gradient rounded-2xl p-4 text-white flex items-center justify-between shadow-sm">
              <div>
                <p className="text-xs text-orange-100">Available balance</p>
                <p className="mt-1 text-[28px] font-extrabold tabular-nums">
                  {formatRupees(walletBalance, true)}
                </p>
              </div>
              <GoldCoinsIllustration className="w-20 h-20" />
            </div>

            <h2 className="text-[14.5px] font-bold text-neutral-900">
              Recent Transactions
            </h2>

            {transactions.length === 0 ? (
              <div className="py-14 text-center">
                <Receipt className="w-10 h-10 text-neutral-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-neutral-600">
                  No transactions yet
                </p>
                <p className="mt-1 text-xs text-neutral-400">
                  Wallet recharges and bonuses will be recorded here.
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-neutral-200/70 divide-y divide-neutral-100">
                {transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0">
                        <ArrowDownLeft className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-neutral-900 truncate">
                          {tx.title}
                        </p>
                        <p className="text-[11px] text-neutral-400">{tx.createdAt}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-[14px] font-extrabold text-[#16A34A]">
                        +₹{(tx.amount + (tx.bonus || 0)).toLocaleString('en-IN')}
                      </p>
                      {tx.bonus ? (
                        <p className="text-[10px] font-semibold text-[#E85D1A]">
                          Incl. ₹{tx.bonus} bonus
                        </p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. HELP CENTER */}
        {subScreen === 'help' && (
          <div className="p-4 space-y-4">
            <div className="bg-white rounded-2xl border border-neutral-200/70 p-4 space-y-3">
              <h2 className="text-[15px] font-bold text-neutral-900">
                Direct Store Support
              </h2>
              <p className="text-xs text-neutral-500 leading-relaxed">
                {settings.storeName} ·{' '}
                {!settings.address ||
                /dadri|greater noida|203207/i.test(settings.address)
                  ? 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001'
                  : settings.address}
                <br />
                Open Mon–Sun, 9:00 AM – 8:30 PM
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => openExternalSafe(buildTelUrl(settings.whatsappNumber))}
                  className="h-[44px] rounded-xl bg-[#E85D1A] text-white text-xs font-bold flex items-center justify-center gap-2 active:scale-95 transition"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>Call Store</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openExternalSafe(
                      buildWhatsAppUrl(
                        settings.whatsappNumber,
                        `Hello ${settings.storeName}, I need help with an order.`
                      )
                    )
                  }
                  className="h-[44px] rounded-xl bg-[#25D366] text-white text-xs font-bold flex items-center justify-center gap-2 active:scale-95 transition"
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>WhatsApp Help</span>
                </button>
              </div>
              <p className="text-center text-xs font-semibold text-neutral-600 tabular-nums">
                Support Hotline: {settings.displayPhone}
              </p>
            </div>

            <div>
              <h2 className="text-[15px] font-bold text-neutral-900 mb-2.5">
                Frequently Asked Questions
              </h2>
              <div className="bg-white rounded-2xl border border-neutral-200/70 divide-y divide-neutral-100 overflow-hidden">
                {HELP_FAQS.map((faq, idx) => {
                  const expanded = openFaq === idx;
                  return (
                    <div key={idx}>
                      <button
                        type="button"
                        onClick={() => setOpenFaq(expanded ? null : idx)}
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
                      >
                        <span className="text-[13.5px] font-semibold text-neutral-900">
                          {faq.q}
                        </span>
                        {expanded ? (
                          <ChevronUp className="w-4 h-4 text-[#E85D1A] shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0" />
                        )}
                      </button>
                      {expanded && (
                        <p className="px-4 pb-3.5 text-xs text-neutral-500 leading-relaxed">
                          {faq.a}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 4. SUGGEST A PRODUCT */}
        {subScreen === 'suggest' && (
          <div className="p-4 space-y-4">
            <form
              onSubmit={(e) => handleSuggestSubmit(e, false)}
              className="bg-white rounded-2xl border border-neutral-200/70 p-4 space-y-3.5"
            >
              <div>
                <h2 className="text-[15px] font-bold text-neutral-900">
                  Request Hardware Item
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Looking for a specific screw size, lock brand, or bulk fitting? Tell us!
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={suggestName}
                  onChange={(e) => setSuggestName(e.target.value)}
                  placeholder="e.g. SS 304 L-Drop 12 inch / Gypsum Screw 50mm"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm focus:outline-none focus:border-[#E85D1A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Preferred Brand (Optional)
                </label>
                <input
                  type="text"
                  value={suggestBrand}
                  onChange={(e) => setSuggestBrand(e.target.value)}
                  placeholder="e.g. Zincline, Godrej, Dorset, Link"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm focus:outline-none focus:border-[#E85D1A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Quantity / Notes
                </label>
                <textarea
                  rows={3}
                  value={suggestNotes}
                  onChange={(e) => setSuggestNotes(e.target.value)}
                  placeholder="Mention box count, finish, or urgent site deadline..."
                  className="w-full p-3.5 rounded-xl border border-neutral-200 text-sm focus:outline-none focus:border-[#E85D1A] resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="submit"
                  className="h-[44px] rounded-xl bg-[#E85D1A] text-white text-xs font-bold active:scale-95 transition"
                >
                  Save Request
                </button>
                <button
                  type="button"
                  onClick={(e) => handleSuggestSubmit(e, true)}
                  className="h-[44px] rounded-xl bg-[#25D366] text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>Send on WhatsApp</span>
                </button>
              </div>
            </form>

            {suggestions.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-wide px-1">
                  Your Submitted Requests ({suggestions.length})
                </h3>
                {suggestions.map((s) => (
                  <div
                    key={s.id}
                    className="bg-white rounded-xl border border-neutral-200/70 p-3 text-xs"
                  >
                    <p className="font-bold text-neutral-900">{s.productName}</p>
                    {s.brand && (
                      <p className="text-neutral-500 mt-0.5">Brand: {s.brand}</p>
                    )}
                    {s.notes && <p className="text-neutral-500 mt-0.5">{s.notes}</p>}
                    <p className="text-[10px] text-neutral-400 mt-1">{s.createdAt}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 5. MY WISHLIST */}
        {subScreen === 'wishlist' && (
          <div className="p-4">
            {wishlistProducts.length === 0 ? (
              <div className="py-20 text-center px-6">
                <Heart className="w-12 h-12 text-orange-300 mx-auto mb-3 stroke-[1.7]" />
                <h2 className="text-[16px] font-bold text-neutral-900">
                  Your wishlist is empty
                </h2>
                <p className="mt-1 text-xs text-neutral-500">
                  Tap the heart icon on any product to save it for quick reordering.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {wishlistProducts.map((product) => (
                  <div
                    key={product.id}
                    className="bg-white rounded-2xl border border-neutral-200/70 p-3 flex items-center gap-3 shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProduct(product.id)}
                      className="w-16 h-16 rounded-xl bg-[#F5F6F8] p-1.5 shrink-0"
                    >
                      <ProductImage
                        imageUrl={product.imageUrl}
                        artworkKey={product.artworkKey}
                        alt={product.name}
                        className="w-full h-full object-contain"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProduct(product.id)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <p className="text-[13.5px] font-semibold text-neutral-900 line-clamp-2">
                        {product.name}
                      </p>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        {product.unit} · MOQ {product.moq}
                      </p>
                      <p className="text-[14.5px] font-extrabold text-[#E85D1A] mt-1 tabular-nums">
                        ₹{product.price}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label="Remove from wishlist"
                      onClick={() => onToggleWishlist(product.id)}
                      className="w-9 h-9 rounded-xl bg-neutral-100 text-neutral-500 hover:text-rose-600 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 6. SERVICEABLE AREAS (Matching Reference Video Searchable List) */}
        {subScreen === 'serviceable' && (
          <div className="p-4 space-y-3.5">
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={areaSearch}
                onChange={(e) => setAreaSearch(e.target.value)}
                placeholder="Search area or pincode..."
                className="w-full h-11 pl-10 pr-4 bg-white rounded-xl border border-neutral-200 text-sm focus:outline-none focus:border-[#E85D1A]"
              />
            </div>

            <div className="bg-white rounded-2xl border border-neutral-200/70 divide-y divide-neutral-100 overflow-hidden">
              {filteredAreas.map((area) => (
                <div
                  key={area.name}
                  className="px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-orange-50 text-[#E85D1A] flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-neutral-900">
                        {area.name}
                      </p>
                      <p className="text-[11.5px] text-neutral-500">
                        {area.city} · PIN {area.pin}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-[#16A34A] shrink-0">
                    {area.eta}
                  </span>
                </div>
              ))}
              {filteredAreas.length === 0 && (
                <div className="p-6 text-center text-xs text-neutral-500">
                  Area not listed? Contact {settings.displayPhone} for bulk transport quotes.
                </div>
              )}
            </div>
          </div>
        )}

        {/* 7. REFER & EARN (Matching Reference Video Orange Top Banner + Referral Code Box) */}
        {subScreen === 'refer' && (
          <div>
            <div className="brand-gradient px-5 py-7 text-white text-center rounded-b-3xl">
              <div className="w-16 h-16 rounded-2xl bg-white/20 flex items-center justify-center mx-auto mb-3">
                <ShoppingBag className="w-8 h-8 text-white" />
              </div>
              <h2 className="text-[20px] font-extrabold">Refer Fellow Contractors</h2>
              <p className="mt-1.5 text-xs text-orange-100 max-w-[280px] mx-auto leading-relaxed">
                Invite contractors, carpenters &amp; builders in NCR. On their first
                order of ₹1,000+, both of you earn ₹100 wallet bonus!
              </p>
            </div>

            <div className="p-4 space-y-4">
              <div className="bg-white rounded-2xl border border-neutral-200/70 p-4 flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-neutral-400 font-medium">
                    Your Referral Code
                  </p>
                  <p className="text-[20px] font-extrabold text-neutral-900 tracking-wider mt-0.5">
                    {profile.referralCode}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyReferral}
                    aria-label="Copy referral code"
                    className="w-10 h-10 rounded-xl bg-neutral-100 text-neutral-700 flex items-center justify-center active:scale-95 transition"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleShareReferral}
                    aria-label="Share on WhatsApp"
                    className="w-10 h-10 rounded-xl bg-[#25D366] text-white flex items-center justify-center active:scale-95 transition"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleShareReferral}
                className="w-full h-[46px] rounded-xl bg-[#E85D1A] text-white font-bold text-sm shadow-sm active:scale-[0.985] transition"
              >
                Share Invite on WhatsApp
              </button>
            </div>
          </div>
        )}

        {/* 8. TERMS & PRIVACY POLICY */}
        {subScreen === 'terms' && (
          <div className="p-4 space-y-3.5">
            <div className="grid grid-cols-3 gap-1.5 bg-neutral-200/60 p-1 rounded-xl">
              {(
                [
                  { id: 'terms', label: 'Terms' },
                  { id: 'privacy', label: 'Privacy' },
                  { id: 'shipping', label: 'Shipping' },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPolicyTab(id)}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    policyTab === id
                      ? 'bg-white text-[#E85D1A] shadow-2xs'
                      : 'text-neutral-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-neutral-200/70 p-4 text-xs text-neutral-600 leading-relaxed space-y-3">
              {policyTab === 'terms' && (
                <>
                  <h3 className="text-sm font-bold text-neutral-900">
                    Terms &amp; Conditions — {settings.storeName}
                  </h3>
                  <p>
                    All wholesale and retail hardware prices listed on {settings.storeName}{' '}
                    are inclusive of GST. Minimum Order Quantities (MOQ) apply to bulk
                    fastener boxes and select door fitting packs.
                  </p>
                  <p>
                    Damaged or mismatched hardware boxes can be replaced within 48 hours
                    of delivery by sharing an unpacking photo on WhatsApp at{' '}
                    {settings.displayPhone}.
                  </p>
                </>
              )}
              {policyTab === 'privacy' && (
                <>
                  <h3 className="text-sm font-bold text-neutral-900">Privacy Policy</h3>
                  <p>
                    {settings.storeName} (Sabji Mandi, Jaiganj, Aligarh, UP - 202001)
                    collects only your name, phone number, GSTIN (optional), and
                    delivery address to process B2B &amp; retail hardware orders across
                    Aligarh, Uttar Pradesh, and pan-India dispatch corridors.
                  </p>
                </>
              )}
              {policyTab === 'shipping' && (
                <>
                  <h3 className="text-sm font-bold text-neutral-900">
                    Shipping &amp; Delivery Policy
                  </h3>
                  <p>
                    Orders from our Aligarh hardware hub (Sabji Mandi, Jaiganj, Aligarh,
                    UP - 202001) are typically dispatched within 24–48 hours. Inter-city
                    deliveries across Uttar Pradesh and pan-India take 2–7 days
                    depending on box weight and courier route.
                  </p>
                  <p>
                    Free delivery is available on orders above ₹
                    {(settings.freeDeliveryThreshold ?? 1500).toLocaleString('en-IN')}. Standard local
                    delivery charge is ₹{settings.deliveryCharge ?? 150}.
                  </p>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Buyer Pre-Dispatch Cancellation Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-[400px] bg-white rounded-2xl shadow-2xl border border-neutral-200 overflow-hidden">
            <div className="px-4 py-3 bg-rose-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="text-sm font-extrabold truncate">
                  Cancel Shipment #{cancelTarget.shipmentIndex}?
                </span>
              </div>
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={() => setCancelTarget(null)}
                aria-label="Close cancel modal"
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-left">
              <div className="bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 text-xs">
                <p className="font-mono font-bold text-neutral-900">
                  Sub-Order: {cancelTarget.subOrderId}
                </p>
                <p className="text-[11px] text-neutral-600 mt-0.5">
                  You can cancel this order before dispatch. Once cancelled, it
                  will not be shipped.
                </p>
                {cancelTarget.hasAdvancePaid && (
                  <p className="text-[11px] font-bold text-amber-800 mt-1">
                    Note: Any online advance paid will be flagged for refund
                    review by our support team.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-bold text-neutral-800">
                  Reason for cancellation (optional)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {BUYER_CANCEL_REASONS.map((preset) => {
                    const active = cancelReasonPreset === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={cancelSubmitting}
                        onClick={() => setCancelReasonPreset(preset)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={cancelCustomReason}
                  disabled={cancelSubmitting}
                  onChange={(e) => setCancelCustomReason(e.target.value)}
                  placeholder="Optional short note (e.g. wrong quantity / delay)..."
                  maxLength={120}
                  className="w-full h-9 px-3 rounded-xl border border-neutral-200 bg-neutral-50 text-xs text-neutral-900 focus:outline-none focus:border-rose-500"
                />
              </div>

              {cancelModalError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11.5px] font-bold text-rose-800">
                  {cancelModalError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={cancelSubmitting}
                  onClick={() => setCancelTarget(null)}
                  className="h-10 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-bold cursor-pointer"
                >
                  Keep Order
                </button>
                <button
                  type="button"
                  disabled={cancelSubmitting}
                  onClick={handleConfirmBuyerCancel}
                  className="h-10 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
                >
                  {cancelSubmitting ? 'Cancelling...' : 'Confirm Cancel'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
