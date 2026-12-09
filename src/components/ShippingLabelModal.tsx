import React from 'react';
import {
  X,
  Printer,
  PackageCheck,
  MapPin,
  Phone,
  Truck,
  ShieldCheck,
  QrCode,
} from 'lucide-react';
import { Order, StoreSettings, VendorSubOrder } from '../types/store';
import { formatRupees } from '../services/storeService';

interface ShippingLabelModalProps {
  subOrder: VendorSubOrder | null;
  masterOrder: Order | null;
  settings: StoreSettings;
  onClose: () => void;
}

export const ShippingLabelModal: React.FC<ShippingLabelModalProps> = ({
  subOrder,
  masterOrder,
  settings,
  onClose,
}) => {
  if (!subOrder || !masterOrder) return null;

  const totalItemUnits = subOrder.items.reduce((s, i) => s + i.qty, 0);
  const awbCode =
    subOrder.awbCode ||
    `AWB-HH-${subOrder.subOrderId.replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase()}`;
  const courierName =
    subOrder.logisticsPartner ||
    settings.logisticsSettings?.partnerName ||
    'Delhivery B2B Surface';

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
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-extrabold">
                Verified B2B Shipping Label
              </h3>
              <p className="text-[11px] text-slate-400 font-mono">
                {subOrder.subOrderId}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 rounded-lg bg-[#E65100] hover:bg-[#D84315] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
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
            {/* Header Row: Marketplace & Logistics Partner */}
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3 gap-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-slate-500">
                  B2B MULTI-VENDOR LOGISTICS MANIFEST
                </p>
                <h2 className="text-lg font-black tracking-tight text-slate-900">
                  {settings.storeName.toUpperCase()}
                </h2>
                <p className="text-xs font-bold text-slate-700 flex items-center gap-1 mt-0.5">
                  <Truck className="w-3.5 h-3.5 text-[#E65100]" />
                  {courierName}
                </p>
              </div>
              <div className="text-right">
                <span className="inline-block px-2.5 py-1 rounded bg-slate-900 text-white text-xs font-black uppercase tracking-wider">
                  PARTIAL COD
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
                  SUB-ORDER ID (SPLIT SERIES)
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

              {/* Simulated High-Contrast Barcode + QR */}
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
                    {awbCode}
                  </span>
                </div>
                <div className="w-10 h-10 bg-slate-900 text-white rounded flex items-center justify-center shrink-0">
                  <QrCode className="w-7 h-7" />
                </div>
              </div>
            </div>

            {/* COD Collection Box (Highlighted) */}
            <div className="bg-amber-50 border-2 border-slate-900 rounded-xl p-3 flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-700">
                  COLLECT COD BALANCE ON DELIVERY
                </p>
                <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                  Advance Paid Online: {formatRupees(subOrder.advanceAllocated)}{' '}
                  (2× Delivery)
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

            {/* Deliver To & Shipped From Grid */}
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
                  {masterOrder.customerPhone}
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-300 rounded-lg p-2.5">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                  PICKUP FROM (VENDOR [{subOrder.vendorCode}])
                </p>
                <p className="text-sm font-black text-slate-900">
                  {subOrder.vendorName}
                </p>
                <p className="text-xs text-slate-700 mt-0.5">
                  {subOrder.vendorAddress || settings.location}
                </p>
                <p className="text-xs font-bold text-slate-800 mt-1">
                  Pickup PIN: {subOrder.vendorPickupPincode || '203207'} · Ph:{' '}
                  {subOrder.vendorPhone || settings.displayPhone}
                </p>
              </div>
            </div>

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

            {/* Packed Items Manifest */}
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                PACKED ITEMS IN THIS SUB-ORDER
              </p>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {subOrder.items.map((item, idx) => (
                  <div
                    key={`${item.productId}-${idx}`}
                    className="px-2.5 py-1.5 flex items-center justify-between text-xs bg-white"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="font-bold text-slate-900 truncate">
                        {idx + 1}. {item.productName}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        Variant: {item.variantLabel || item.unit}{' '}
                        {item.sku ? `· SKU: ${item.sku}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-black text-slate-900">
                        Qty: {item.qty}
                      </p>
                      <p className="text-[10px] text-slate-600">
                        {formatRupees(item.total)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
