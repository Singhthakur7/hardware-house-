import React from 'react';
import {
  X,
  Printer,
  Download,
  PackageCheck,
  MapPin,
  Phone,
  Truck,
  ShieldCheck,
  QrCode,
  Building2,
} from 'lucide-react';
import {
  Order,
  StoreSettings,
  VendorDispatchMode,
  VendorSubOrder,
} from '../types/store';
import { formatRupees } from '../services/storeService';
import {
  DISPATCH_MODE_META,
  getPlatformAddress,
  getPlatformBrandName,
  getPlatformSupportPhone,
} from '../services/dispatchPrivacyService';
import { generateVendorDispatchSlipPDF } from '../services/invoiceService';

interface ShippingLabelModalProps {
  subOrder: VendorSubOrder | null;
  masterOrder: Order | null;
  settings: StoreSettings;
  dispatchMode?: VendorDispatchMode;
  isSuperAdmin?: boolean;
  onClose: () => void;
}

export const ShippingLabelModal: React.FC<ShippingLabelModalProps> = ({
  subOrder,
  masterOrder,
  settings,
  dispatchMode,
  isSuperAdmin = false,
  onClose,
}) => {
  if (!subOrder || !masterOrder) return null;

  const activeMode: VendorDispatchMode =
    dispatchMode || settings.defaultDispatchMode || 'hub_pickup';
  const modeMeta = DISPATCH_MODE_META[activeMode];
  const platformBrand = getPlatformBrandName(settings);
  const platformAddress = getPlatformAddress(settings);
  const platformSupportPhone = getPlatformSupportPhone(settings);

  const totalItemUnits = subOrder.items.reduce(
    (s, i) => s + Number(i.qty || i.quantity || 1),
    0
  );
  const awbCode =
    subOrder.awbNumber ||
    subOrder.awbCode ||
    masterOrder.awbNumber ||
    `AWB-HH-${subOrder.subOrderId.replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase()}`;
  const courierName =
    subOrder.courierName ||
    subOrder.logisticsPartner ||
    masterOrder.courierName ||
    settings.logisticsSettings?.partnerName ||
    'Delhivery B2B Surface';

  const modalTitle = isSuperAdmin
    ? 'Verified B2B Shipping Label (Full Admin View)'
    : modeMeta.slipTitle;

  const handleDownloadPdf = () => {
    generateVendorDispatchSlipPDF({
      mode: isSuperAdmin ? 'courier_label' : activeMode,
      subOrder,
      masterOrder,
      settings,
    });
  };

  const handlePrint = () => {
    try {
      window.print();
    } catch {
      // ignore if restricted
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
        {/* Top Action Bar */}
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <PackageCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold truncate">{modalTitle}</h3>
              <p className="text-[11px] text-slate-400 font-mono truncate">
                {subOrder.subOrderId}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="px-2.5 py-1.5 rounded-lg bg-[#E65100] hover:bg-[#D84315] text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF Slip
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold hidden sm:flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Label Body */}
        <div className="p-4 overflow-y-auto space-y-3 bg-slate-100">
          <div className="bg-white border-2 border-slate-900 rounded-xl p-4 text-slate-900 space-y-3 shadow-xs">
            {/* Header Row */}
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3 gap-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-slate-500">
                  {isSuperAdmin
                    ? 'B2B MULTI-VENDOR LOGISTICS MANIFEST'
                    : modeMeta.shortLabel.toUpperCase()}
                </p>
                <h2 className="text-lg font-black tracking-tight text-slate-900">
                  {platformBrand.toUpperCase()}
                </h2>
                {(isSuperAdmin || activeMode === 'courier_label') && (
                  <p className="text-xs font-bold text-slate-700 flex items-center gap-1 mt-0.5">
                    <Truck className="w-3.5 h-3.5 text-[#E65100]" />
                    {courierName}
                  </p>
                )}
              </div>
              <div className="text-right">
                <span className="inline-block px-2.5 py-1 rounded bg-slate-900 text-white text-xs font-black uppercase tracking-wider">
                  {(subOrder.codBalanceToCollect ?? 0) <= 0
                    ? 'PREPAID'
                    : 'PARTIAL COD'}
                </span>
                <p className="text-[10px] font-bold text-emerald-700 mt-1 flex items-center justify-end gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Packing Video Verified
                </p>
              </div>
            </div>

            {/* Sub-Order ID & Barcode Strip */}
            <div className="border-b-2 border-slate-900 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">
                  SUB-ORDER ID
                </p>
                <p className="text-base font-mono font-black text-slate-900">
                  {subOrder.subOrderId}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-bold text-slate-600">
                  <span>Master Order: {subOrder.masterOrderId}</span>
                  <span>•</span>
                  <span>Vendor Code: {subOrder.vendorCode}</span>
                </div>
              </div>

              {/* High-Contrast Barcode + QR */}
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-lg p-2">
                <div className="flex flex-col items-center">
                  <svg
                    className="h-9 w-36"
                    viewBox="0 0 180 40"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    {[
                      2, 6, 9, 14, 18, 21, 27, 31, 35, 40, 44, 49, 53, 58, 61,
                      66, 71, 75, 80, 84, 88, 94, 98, 102, 107, 111, 116, 121,
                      125, 130, 134, 139, 143, 148, 153, 157, 162, 167, 171,
                      175,
                    ].map((x, i) => (
                      <rect
                        key={x}
                        x={x}
                        y="2"
                        width={i % 3 === 0 ? '3' : '1.5'}
                        height="36"
                        fill="#0F172A"
                      />
                    ))}
                  </svg>
                  <span className="text-[9px] font-mono font-bold tracking-widest text-slate-700">
                    {activeMode === 'courier_label' || isSuperAdmin
                      ? awbCode
                      : subOrder.subOrderId}
                  </span>
                </div>
                <div className="w-10 h-10 bg-slate-900 text-white rounded flex items-center justify-center shrink-0">
                  <QrCode className="w-7 h-7" />
                </div>
              </div>
            </div>

            {/* COD Collection Box (shown for Courier Label / Super Admin) */}
            {(isSuperAdmin || activeMode === 'courier_label') && (
              <div className="bg-amber-50 border-2 border-slate-900 rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-700">
                    {(subOrder.codBalanceToCollect ?? 0) <= 0
                      ? 'PREPAID ORDER (DO NOT COLLECT CASH)'
                      : 'COLLECT COD BALANCE ON DELIVERY'}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                    Advance Paid Online: {formatRupees(subOrder.advanceAllocated)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-black text-slate-900">
                    {formatRupees(subOrder.codBalanceToCollect)}
                  </p>
                  <p className="text-[10px] font-bold text-slate-600">
                    Sub-Order Total: {formatRupees(subOrder.grandTotal)}
                  </p>
                </div>
              </div>
            )}

            {/* Mode-Specific Routing & Privacy Section */}
            {!isSuperAdmin && activeMode === 'hub_pickup' ? (
              <div className="bg-violet-50 border-2 border-violet-300 rounded-xl p-3.5 space-y-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-violet-700 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  DISPATCH TO (MODE 1 — HUB PICKUP)
                </p>
                <p className="text-base font-black text-slate-900">
                  Hardware House Pickup Hub
                </p>
                <p className="text-xs text-slate-700">{platformAddress}</p>
                <p className="text-xs font-bold text-slate-800 pt-0.5">
                  Hub Support: {platformSupportPhone}
                </p>
              </div>
            ) : !isSuperAdmin && activeMode === 'self_transport' ? (
              <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-3.5 space-y-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-amber-800">
                  DELIVER TO (TRANSPORT / BILTY CONSIGNEE)
                </p>
                <p className="text-sm font-black text-slate-900">
                  {masterOrder.customerName}
                </p>
                <p className="text-xs text-slate-700 mt-0.5 flex items-start gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <span>{masterOrder.customerAddress}</span>
                </p>
                <p className="text-xs font-extrabold text-slate-900 mt-1 flex items-center gap-1">
                  <Phone className="w-3 h-3 text-amber-700" />
                  Buyer Contact (Via Platform): {platformSupportPhone}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-b-2 border-slate-900 pb-3">
                <div className="bg-slate-50 border border-slate-300 rounded-lg p-2.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    SHIP TO (BUYER / SHOP ADDRESS)
                  </p>
                  <p className="text-sm font-black text-slate-900">
                    {masterOrder.customerName}
                  </p>
                  <p className="text-xs text-slate-700 mt-0.5 flex items-start gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    <span>{masterOrder.customerAddress}</span>
                  </p>
                  <p className="text-xs font-bold text-slate-800 mt-1 flex items-center gap-1">
                    <Phone className="w-3 h-3 text-slate-500" />
                    {isSuperAdmin
                      ? masterOrder.customerPhone
                      : `XXXXXX (Support: ${platformSupportPhone})`}
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-300 rounded-lg p-2.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    {isSuperAdmin
                      ? `PICKUP FROM (VENDOR [${subOrder.vendorCode}])`
                      : 'RETURN TO (IF UNDELIVERED)'}
                  </p>
                  <p className="text-sm font-black text-slate-900">
                    {isSuperAdmin ? subOrder.vendorName : platformBrand}
                  </p>
                  <p className="text-xs text-slate-700 mt-0.5">
                    {isSuperAdmin
                      ? subOrder.vendorAddress || platformAddress
                      : platformAddress}
                  </p>
                  <p className="text-xs font-bold text-slate-800 mt-1">
                    {isSuperAdmin
                      ? `PIN: ${subOrder.vendorPickupPincode || '203207'} · Ph: ${subOrder.vendorPhone || platformSupportPhone}`
                      : `Support: ${platformSupportPhone}`}
                  </p>
                </div>
              </div>
            )}

            {/* Package Metadata */}
            <div className="grid grid-cols-3 gap-2 text-center border-b border-slate-300 pb-3">
              <div className="bg-slate-50 rounded-lg p-2 border border-slate-200">
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  Total Units
                </p>
                <p className="text-sm font-black text-slate-900">
                  {totalItemUnits} pcs ({subOrder.items.length} SKUs)
                </p>
              </div>
              <div className="bg-slate-50 rounded-lg p-2 border border-slate-200">
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  Est. Weight
                </p>
                <p className="text-sm font-black text-slate-900">
                  {subOrder.estimatedWeightKg} kg
                </p>
              </div>
              <div className="bg-slate-50 rounded-lg p-2 border border-slate-200">
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  Split Sequence
                </p>
                <p className="text-sm font-mono font-black text-slate-900">
                  {subOrder.splitSequence}
                </p>
              </div>
            </div>

            {/* Packed Items Manifest with HSN Column */}
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                PACKED ITEMS IN THIS SUB-ORDER
              </p>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                      <th className="py-1.5 px-2">Sr</th>
                      <th className="py-1.5 px-2">Product &amp; Variant</th>
                      <th className="py-1.5 px-2 text-center">HSN</th>
                      <th className="py-1.5 px-2 text-right">Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {subOrder.items.map((item, idx) => (
                      <tr key={`${item.productId}-${idx}`} className="bg-white">
                        <td className="py-1.5 px-2 font-mono font-bold text-slate-600 align-top">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2 align-top">
                          <p className="font-bold text-slate-900">
                            {item.productName}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {item.variantLabel || item.unit}
                            {item.sku ? ` · SKU: ${item.sku}` : ''}
                          </p>
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono text-[11px] text-slate-700 align-top">
                          {(item.hsnCode || item.hsn_code || '').trim() || '-'}
                        </td>
                        <td className="py-1.5 px-2 text-right font-black text-slate-900 align-top whitespace-nowrap">
                          {item.qty}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
