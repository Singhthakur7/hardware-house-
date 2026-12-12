import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Layers,
  Package,
  Printer,
  X,
} from 'lucide-react';
import {
  InvoiceSnapshot,
  Order,
  StoreSettings,
  VendorSubOrder,
} from '../types/store';
import {
  buildMasterOrderCombinedSnapshot,
  ensureSubOrderInvoiceSnapshot,
  generateInvoicePDF,
} from '../services/invoiceService';
import {
  buildOrderWhatsAppMessage,
  buildWhatsAppUrl,
  formatRupees,
  openExternalSafe,
} from '../services/storeService';
import { WhatsAppIcon } from './HardwareArtwork';
import { A4InvoiceTemplate } from './A4InvoiceTemplate';

interface InvoiceReceiptModalProps {
  order: Order;
  settings: StoreSettings;
  initialSubOrderId?: string;
  vendorOnlyMode?: boolean;
  onClose: () => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'error') => void;
}

function getConfirmedSubInvoiceNo(sub: VendorSubOrder): string {
  const isPending =
    !sub.stockConfirmed && (sub.status === 'New Order' || !sub.status);
  if (isPending) return '';
  return String(sub.buyerInvoiceNo || sub.invoiceNumber || '').trim();
}

export const InvoiceReceiptModal: React.FC<InvoiceReceiptModalProps> = ({
  order,
  settings,
  initialSubOrderId,
  vendorOnlyMode = false,
  onClose,
  onShowToast,
}) => {
  const subOrders = useMemo(() => order.subOrders || [], [order.subOrders]);

  // Build tabs for every vendor sub-order (strictly ZERO vendor names on storefront;
  // NEVER fabricate an HH/2627/... invoice number before vendor confirms stock)
  const vendorInvoiceTabs = useMemo(() => {
    return subOrders.map((sub, idx) => {
      const assignedInvoiceNo = getConfirmedSubInvoiceNo(sub);
      const hasConfirmedInvoice = Boolean(assignedInvoiceNo);
      const snap = hasConfirmedInvoice
        ? ensureSubOrderInvoiceSnapshot(sub, order, settings, idx + 1)
        : null;
      return {
        id: sub.subOrderId,
        label: hasConfirmedInvoice
          ? `Shipment #${idx + 1} · ${assignedInvoiceNo}`
          : `Shipment #${idx + 1} · ${sub.subOrderId}`,
        shipmentIndex: idx + 1,
        vendorName: 'Hardware House',
        assignedInvoiceNo,
        hasConfirmedInvoice,
        subOrder: sub,
        snapshot: snap,
      };
    });
  }, [subOrders, order, settings]);

  const confirmedTabs = useMemo(
    () => vendorInvoiceTabs.filter((t) => t.hasConfirmedInvoice && t.snapshot),
    [vendorInvoiceTabs]
  );

  const hasAnyConfirmedInvoice = useMemo(() => {
    if (vendorInvoiceTabs.length > 0) return confirmedTabs.length > 0;
    return Boolean(String(order.buyerInvoiceNo || order.invoiceNumber || '').trim());
  }, [vendorInvoiceTabs.length, confirmedTabs.length, order.buyerInvoiceNo, order.invoiceNumber]);

  const allSubOrdersConfirmed = useMemo(() => {
    if (vendorInvoiceTabs.length > 0) {
      return confirmedTabs.length === vendorInvoiceTabs.length;
    }
    return hasAnyConfirmedInvoice;
  }, [vendorInvoiceTabs.length, confirmedTabs.length, hasAnyConfirmedInvoice]);

  // Combined Master Order Summary Snapshot (only used when confirmed)
  const combinedMasterSnapshot: InvoiceSnapshot = useMemo(
    () => buildMasterOrderCombinedSnapshot(order, settings),
    [order, settings]
  );

  // Active selected tab: 'master' or a specific subOrderId
  const [selectedTabId, setSelectedTabId] = useState<string>(() => {
    if (initialSubOrderId) return initialSubOrderId;
    if (!hasAnyConfirmedInvoice) return 'master';
    if (confirmedTabs.length > 0) return confirmedTabs[0].id;
    if (vendorInvoiceTabs.length === 1) return vendorInvoiceTabs[0].id;
    return vendorInvoiceTabs[0]?.id || 'master';
  });

  useEffect(() => {
    if (initialSubOrderId) {
      setSelectedTabId(initialSubOrderId);
    } else if (!hasAnyConfirmedInvoice) {
      setSelectedTabId('master');
    } else if (confirmedTabs.length > 0) {
      setSelectedTabId(confirmedTabs[0].id);
    } else if (vendorInvoiceTabs.length === 1) {
      setSelectedTabId(vendorInvoiceTabs[0].id);
    } else {
      setSelectedTabId(vendorInvoiceTabs[0]?.id || 'master');
    }
  }, [
    order.id,
    initialSubOrderId,
    vendorInvoiceTabs.length,
    hasAnyConfirmedInvoice,
    confirmedTabs.length,
  ]);

  const activeTab = useMemo(() => {
    if (selectedTabId === 'master') return null;
    return vendorInvoiceTabs.find((t) => t.id === selectedTabId) || null;
  }, [selectedTabId, vendorInvoiceTabs]);

  const isActiveInvoiceConfirmed = useMemo(() => {
    if (selectedTabId === 'master') {
      return (
        allSubOrdersConfirmed &&
        Boolean((combinedMasterSnapshot.invoiceNumber || '').trim())
      );
    }
    return Boolean(activeTab?.hasConfirmedInvoice && activeTab?.snapshot);
  }, [
    selectedTabId,
    allSubOrdersConfirmed,
    combinedMasterSnapshot.invoiceNumber,
    activeTab,
  ]);

  const activeSnapshot: InvoiceSnapshot | null = useMemo(() => {
    if (!isActiveInvoiceConfirmed) return null;
    if (selectedTabId === 'master') return combinedMasterSnapshot;
    return activeTab?.snapshot || null;
  }, [isActiveInvoiceConfirmed, selectedTabId, combinedMasterSnapshot, activeTab]);

  const hasStockConfirmedPendingAwb = useMemo(() => {
    if (isActiveInvoiceConfirmed) return false;
    if (activeTab) {
      return Boolean(
        activeTab.subOrder.stockConfirmed &&
          activeTab.subOrder.status !== 'Cancelled'
      );
    }
    return subOrders.some(
      (s) => Boolean(s.stockConfirmed) && s.status !== 'Cancelled'
    );
  }, [isActiveInvoiceConfirmed, activeTab, subOrders]);

  // Pending-order summary values (exact existing math, zero recalculation)
  const pendingSummary = useMemo(() => {
    if (activeTab) {
      const sub = activeTab.subOrder;
      const adv =
        sub.advanceAllocated ??
        sub.advancePaid ??
        Math.min(sub.grandTotal, 2 * Number(sub.deliveryCharge || 0));
      const cod =
        sub.codBalanceToCollect ??
        sub.codBalance ??
        Math.max(0, Number(sub.grandTotal || 0) - adv);
      return {
        subOrdersToList: [sub],
        items: sub.items || [],
        subtotal: Number(sub.subtotal || 0),
        deliveryCharge: Number(sub.deliveryCharge || 0),
        grandTotal: Number(sub.grandTotal || 0),
        advancePaid: Number(adv || 0),
        codBalance: Number(cod || 0),
      };
    }

    const totalItems =
      subOrders.length > 0
        ? subOrders.flatMap((s) => s.items || [])
        : order.items || [];
    const grandTotal = Number(order.grandTotal || order.total || 0);
    const deliveryCharge = Number(order.deliveryCharge || 0);
    const advancePaid =
      order.advancePayableNow ?? Math.min(grandTotal, 2 * deliveryCharge);
    const codBalance =
      order.remainingCodBalance ?? Math.max(0, grandTotal - advancePaid);

    return {
      subOrdersToList: subOrders,
      items: totalItems,
      subtotal: Number(order.subtotal || 0),
      deliveryCharge,
      grandTotal,
      advancePaid: Number(advancePaid || 0),
      codBalance: Number(codBalance || 0),
    };
  }, [activeTab, subOrders, order]);

  const handlePrintBill = () => {
    if (!isActiveInvoiceConfirmed) return;
    try {
      window.print();
    } catch {
      onShowToast?.('Use Download PDF Bill to save a printable A4 copy', 'info');
    }
  };

  const handleDownloadActivePdf = () => {
    if (!activeSnapshot || !isActiveInvoiceConfirmed) return;
    try {
      generateInvoicePDF(activeSnapshot);
      onShowToast?.(
        `Downloaded PDF Bill (${activeSnapshot.invoiceNumber})`,
        'success'
      );
    } catch {
      onShowToast?.('Unable to save PDF on this device', 'error');
    }
  };

  const handleDownloadAllVendorPdfs = () => {
    if (confirmedTabs.length === 0) return;
    try {
      confirmedTabs.forEach((tab) => {
        if (tab.snapshot && (tab.snapshot.invoiceNumber || '').trim()) {
          generateInvoicePDF(tab.snapshot);
        }
      });
      onShowToast?.(
        `Downloaded ${confirmedTabs.length} GST Tax Invoice PDF(s)!`,
        'success'
      );
    } catch {
      onShowToast?.('Unable to download all PDF bills', 'error');
    }
  };

  const handleSendWhatsApp = () => {
    if (!isActiveInvoiceConfirmed) return;
    const message = buildOrderWhatsAppMessage(order, settings);
    const targetPhone =
      settings.whatsappSettings?.superAdminWhatsapp || settings.whatsappNumber;
    openExternalSafe(buildWhatsAppUrl(targetPhone, message));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2.5 sm:p-4 backdrop-blur-[1px] animate-fade-in">
      <div className="w-full max-w-[540px] max-h-[94dvh] bg-white rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-scale-in">
        {/* Top Bar */}
        <div className="px-4 py-3 bg-neutral-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {isActiveInvoiceConfirmed && activeSnapshot ? (
              <>
                <FileText className="w-4 h-4 text-[#FACC15] shrink-0" />
                <span className="text-[13px] sm:text-[14px] font-bold truncate">
                  {activeSnapshot.invoiceType} · {activeSnapshot.invoiceNumber}
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                <span className="text-[13px] sm:text-[14px] font-bold truncate">
                  {hasStockConfirmedPendingAwb ? 'Order Confirmed' : 'Order Placed'} · {order.id}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isActiveInvoiceConfirmed && (
              <button
                type="button"
                onClick={handlePrintBill}
                className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold flex items-center gap-1 transition"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print A4</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-3.5 sm:p-4 space-y-3 text-left bg-neutral-100">
          {/* Top Status Banner */}
          {isActiveInvoiceConfirmed && activeSnapshot ? (
            <div className="flex items-center justify-between gap-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[12.5px] font-extrabold text-emerald-950 leading-snug">
                    Order Confirmed &amp; Tax Invoice Ready
                  </p>
                  <p className="text-[11px] text-emerald-800 truncate">
                    Master Order {order.id} ·{' '}
                    {confirmedTabs.length > 1
                      ? `${confirmedTabs.length} Shipment Invoices Ready`
                      : `Invoice ${activeSnapshot.invoiceNumber} Ready`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownloadActivePdf}
                className="h-8 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold flex items-center gap-1 shrink-0 shadow-2xs active:scale-95 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-3">
              <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" />
              <div className="min-w-0">
                <p className="text-[13px] font-extrabold text-emerald-950 leading-snug">
                  {hasStockConfirmedPendingAwb
                    ? 'Order Confirmed — Preparing Shipment!'
                    : 'Order Placed Successfully!'}
                </p>
                <p className="text-[11px] text-emerald-800 truncate">
                  Master Order {order.id} ·{' '}
                  {hasStockConfirmedPendingAwb
                    ? 'Stock Confirmed — Tax Invoice Pending until AWB Generation'
                    : subOrders.length > 1
                    ? `${subOrders.length} Shipments Received`
                    : 'Order Received & Sent for Stock Confirmation'}
                </p>
              </div>
            </div>
          )}

          {/* Multi-Shipment Switcher Tabs */}
          {!vendorOnlyMode && vendorInvoiceTabs.length > 1 && (
            <div className="bg-white border border-neutral-200 rounded-2xl p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#E85D1A]" />
                  <span>
                    {hasAnyConfirmedInvoice
                      ? `Select Shipment or Combined Summary (${vendorInvoiceTabs.length} Shipments)`
                      : `Order Shipments (${vendorInvoiceTabs.length} Shipments)`}
                  </span>
                </span>
                {confirmedTabs.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDownloadAllVendorPdfs}
                    className="text-[11px] font-extrabold text-[#E85D1A] hover:underline flex items-center gap-1 shrink-0"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download All PDFs</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedTabId('master')}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap border transition ${
                    selectedTabId === 'master'
                      ? 'bg-[#E85D1A] text-white border-[#E85D1A] shadow-xs'
                      : 'bg-orange-50 text-[#E85D1A] border-orange-200 hover:bg-orange-100'
                  }`}
                >
                  All Shipments ({order.id})
                </button>
                {vendorInvoiceTabs.map((tab) => {
                  const active = selectedTabId === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSelectedTabId(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap border transition ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {tab.label} · {formatRupees(tab.subOrder.grandTotal)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Confirmed Tax Invoice View vs Clean Order Placed Confirmation Card */}
          {isActiveInvoiceConfirmed && activeSnapshot ? (
            <A4InvoiceTemplate snapshot={activeSnapshot} />
          ) : (
            <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden shadow-xs">
              {/* Order IDs Header */}
              <div className="p-4 border-b border-neutral-200 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-neutral-500">
                      Master Order ID
                    </p>
                    <p className="text-[16px] font-mono font-black text-neutral-900 tabular-nums">
                      {order.id}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-extrabold shrink-0">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Tax Invoice Pending</span>
                  </span>
                </div>

                {/* Sub-Order ID(s) — strictly ZERO vendor names */}
                {pendingSummary.subOrdersToList.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-neutral-500">
                      Sub-Order ID
                      {pendingSummary.subOrdersToList.length > 1 ? 's' : ''}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {pendingSummary.subOrdersToList.map((sub, idx) => (
                        <span
                          key={sub.subOrderId}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-mono font-bold text-slate-800"
                        >
                          <Package className="w-3 h-3 text-[#E85D1A]" />
                          <span>{sub.subOrderId}</span>
                          {pendingSummary.subOrdersToList.length > 1 && (
                            <span className="text-slate-500 font-sans font-semibold">
                              (Shipment #{idx + 1})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Pending Tax Invoice Notice */}
                <div className="rounded-xl bg-amber-50 border border-amber-200/90 px-3 py-2.5 text-[11.5px] text-amber-950 font-medium leading-relaxed">
                  {hasStockConfirmedPendingAwb ? (
                    <>
                      <span className="font-extrabold">
                        Order Confirmed — Tax Invoice Pending until AWB Generation
                      </span>{' '}
                      — Your stock is confirmed and being packed. Official GST Tax
                      Invoice will be ready as soon as AWB is generated.
                    </>
                  ) : (
                    <>
                      <span className="font-extrabold">Tax Invoice Pending</span>{' '}
                      — GST Tax Invoice will be generated once stock is confirmed
                      &amp; AWB is generated.
                    </>
                  )}
                </div>
              </div>

              {/* Itemized Summary */}
              <div className="p-4 border-b border-neutral-200 space-y-2.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                  Itemized Order Summary ({pendingSummary.items.length} Item
                  {pendingSummary.items.length === 1 ? '' : 's'})
                </p>
                <div className="divide-y divide-neutral-100">
                  {pendingSummary.items.map((item, idx) => {
                    const qty = Number(item.qty || item.quantity || 1);
                    const unitPrice = Number(
                      item.sellingPrice ??
                        item.unitPrice ??
                        item.price ??
                        0
                    );
                    const lineTotal = Number(
                      item.total ?? item.subtotal ?? unitPrice * qty
                    );
                    return (
                      <div
                        key={`${item.productId || idx}-${item.variantId || idx}`}
                        className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 leading-snug">
                            {item.name || item.productName || item.title}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            {item.variantLabel
                              ? `${item.variantLabel} · `
                              : ''}
                            Qty: {qty} × {formatRupees(unitPrice)}
                          </p>
                        </div>
                        <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                          {formatRupees(lineTotal)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Totals */}
                <div className="pt-2.5 border-t border-neutral-200 space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Items Subtotal (Incl. GST):</span>
                    <span className="font-semibold text-slate-900">
                      {formatRupees(pendingSummary.subtotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Delivery &amp; Logistics Charges:</span>
                    <span className="font-semibold text-slate-900">
                      {formatRupees(pendingSummary.deliveryCharge)}
                    </span>
                  </div>
                  <div className="pt-1.5 border-t border-slate-900 flex items-center justify-between text-sm font-black text-slate-950">
                    <span>TOTAL (INR):</span>
                    <span>{formatRupees(pendingSummary.grandTotal)}</span>
                  </div>
                </div>
              </div>

              {/* Payment Breakdown Box */}
              <div className="p-4 bg-slate-50 space-y-1.5 tabular-nums">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-800">
                  <span>Less: Advance Paid Online:</span>
                  <span>- {formatRupees(pendingSummary.advancePaid)}</span>
                </div>
                {order.advanceUpiRef && (
                  <p className="text-[10.5px] font-mono text-slate-600">
                    Advance Payment Reference: {order.advanceUpiRef}
                  </p>
                )}
                <div className="pt-1.5 border-t border-slate-300 flex items-center justify-between text-sm font-black text-slate-950">
                  <span>BALANCE PAYABLE ON DELIVERY (COD):</span>
                  <span className="px-2 py-0.5 rounded bg-slate-950 text-white font-mono">
                    {formatRupees(pendingSummary.codBalance)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Action Buttons */}
        <div className="p-3.5 bg-white border-t border-neutral-200 space-y-2 shrink-0">
          {isActiveInvoiceConfirmed && activeSnapshot ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadActivePdf}
                  className="h-[44px] rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PDF Bill</span>
                </button>
                <button
                  type="button"
                  onClick={handleSendWhatsApp}
                  className="h-[44px] rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>Share Bill on WhatsApp</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {!vendorOnlyMode && confirmedTabs.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDownloadAllVendorPdfs}
                    className="flex-1 h-[38px] rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 transition"
                  >
                    <Download className="w-3.5 h-3.5 text-[#E85D1A]" />
                    <span>Download All ({confirmedTabs.length}) PDFs</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 h-[38px] rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-semibold text-xs transition"
                >
                  Close Preview
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full h-[44px] rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
            >
              <span>Done &amp; Continue Shopping</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
