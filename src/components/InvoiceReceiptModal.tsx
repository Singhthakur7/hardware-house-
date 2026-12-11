import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Layers,
  Printer,
  X,
} from 'lucide-react';
import { InvoiceSnapshot, Order, StoreSettings } from '../types/store';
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

export const InvoiceReceiptModal: React.FC<InvoiceReceiptModalProps> = ({
  order,
  settings,
  initialSubOrderId,
  vendorOnlyMode = false,
  onClose,
  onShowToast,
}) => {
  const subOrders = useMemo(() => order.subOrders || [], [order.subOrders]);

  // Build immutable snapshots for every vendor sub-order
  const vendorInvoiceTabs = useMemo(() => {
    return subOrders.map((sub, idx) => {
      const snap = ensureSubOrderInvoiceSnapshot(
        sub,
        order,
        settings,
        idx + 1
      );
      return {
        id: sub.subOrderId,
        label: `Shipment #${idx + 1} · ${snap.invoiceNumber}`,
        vendorName: 'Hardware House',
        subOrder: sub,
        snapshot: snap,
      };
    });
  }, [subOrders, order, settings]);

  // Combined Master Order Summary Snapshot
  const combinedMasterSnapshot: InvoiceSnapshot = useMemo(
    () => buildMasterOrderCombinedSnapshot(order, settings),
    [order, settings]
  );

  // Active selected tab: 'master' or a specific subOrderId
  const [selectedTabId, setSelectedTabId] = useState<string>(() => {
    if (initialSubOrderId) return initialSubOrderId;
    if (vendorInvoiceTabs.length === 1) return vendorInvoiceTabs[0].id;
    return vendorInvoiceTabs[0]?.id || 'master';
  });

  useEffect(() => {
    if (initialSubOrderId) {
      setSelectedTabId(initialSubOrderId);
    } else if (vendorInvoiceTabs.length === 1) {
      setSelectedTabId(vendorInvoiceTabs[0].id);
    } else {
      setSelectedTabId(vendorInvoiceTabs[0]?.id || 'master');
    }
  }, [order.id, initialSubOrderId, vendorInvoiceTabs.length]);

  const activeSnapshot: InvoiceSnapshot = useMemo(() => {
    if (selectedTabId === 'master') return combinedMasterSnapshot;
    const found = vendorInvoiceTabs.find((t) => t.id === selectedTabId);
    return found ? found.snapshot : combinedMasterSnapshot;
  }, [selectedTabId, vendorInvoiceTabs, combinedMasterSnapshot]);

  const handlePrintBill = () => {
    try {
      window.print();
    } catch {
      onShowToast?.('Use Download PDF Bill to save a printable A4 copy', 'info');
    }
  };

  const handleDownloadActivePdf = () => {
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
    try {
      if (vendorInvoiceTabs.length > 1) {
        generateInvoicePDF(
          combinedMasterSnapshot,
          `${order.id}-Combined-Master-Summary.pdf`
        );
      }
      vendorInvoiceTabs.forEach((tab) => {
        generateInvoicePDF(tab.snapshot);
      });
      onShowToast?.(
        `Downloaded ${vendorInvoiceTabs.length} Invoice PDF(s)!`,
        'success'
      );
    } catch {
      onShowToast?.('Unable to download all PDF bills', 'error');
    }
  };

  const handleSendWhatsApp = () => {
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
            <FileText className="w-4 h-4 text-[#FACC15] shrink-0" />
            <span className="text-[13px] sm:text-[14px] font-bold truncate">
              {activeSnapshot.invoiceType} · {activeSnapshot.invoiceNumber}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handlePrintBill}
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold flex items-center gap-1 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Invoice Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-3.5 sm:p-4 space-y-3 text-left bg-neutral-100">
          {/* Order Confirmed & Bill Generated Banner */}
          <div className="flex items-center justify-between gap-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" />
              <div className="min-w-0">
                <p className="text-[12.5px] font-extrabold text-emerald-950 leading-snug">
                  Order Confirmed &amp; Bill Generated!
                </p>
                <p className="text-[11px] text-emerald-800 truncate">
                  Master Order {order.id} ·{' '}
                  {vendorInvoiceTabs.length > 1
                    ? `${vendorInvoiceTabs.length} Shipment Invoices Ready`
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

          {/* Multi-Shipment Invoice Switcher Tabs */}
          {!vendorOnlyMode && vendorInvoiceTabs.length > 1 && (
            <div className="bg-white border border-neutral-200 rounded-2xl p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#E85D1A]" />
                  <span>
                    Select Shipment Invoice or Combined Summary ({vendorInvoiceTabs.length} Shipments)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleDownloadAllVendorPdfs}
                  className="text-[11px] font-extrabold text-[#E85D1A] hover:underline flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>Download All PDFs</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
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
                <button
                  type="button"
                  onClick={() => setSelectedTabId('master')}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap border transition ${
                    selectedTabId === 'master'
                      ? 'bg-[#E85D1A] text-white border-[#E85D1A] shadow-xs'
                      : 'bg-orange-50 text-[#E85D1A] border-orange-200 hover:bg-orange-100'
                  }`}
                >
                  Combined Master Summary ({order.id})
                </button>
              </div>
            </div>
          )}

          {/* Crisp Black-and-White Amazon / Flipkart / Meesho A4 Laser-Print Style Invoice */}
          <A4InvoiceTemplate snapshot={activeSnapshot} />
        </div>

        {/* Sticky Footer Action Buttons */}
        <div className="p-3.5 bg-white border-t border-neutral-200 space-y-2 shrink-0">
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
            {!vendorOnlyMode && vendorInvoiceTabs.length > 1 && (
              <button
                type="button"
                onClick={handleDownloadAllVendorPdfs}
                className="flex-1 h-[38px] rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5 text-[#E85D1A]" />
                <span>Download All ({vendorInvoiceTabs.length}) PDFs</span>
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
        </div>
      </div>
    </div>
  );
};
