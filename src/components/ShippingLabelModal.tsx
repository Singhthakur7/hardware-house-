import React, { useEffect, useState } from 'react';
import {
  X,
  Printer,
  Download,
  PackageCheck,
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
  extractPincode,
  getPlatformAddress,
  getPlatformBrandName,
  getPlatformGstin,
  getPlatformLegalName,
  getPlatformSupportPhone,
  normalizeDispatchMode,
} from '../services/dispatchPrivacyService';
import {
  DEFAULT_HARDWARE_HOUSE_LOGO_URL,
  generateAwbShippingLabelPDF,
  generateVendorDispatchSlipPDF,
  resolveCourierPartnerForOrder,
} from '../services/invoiceService';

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
  const platformLogoUrl =
    settings.themeSettings?.logoUrl?.trim() || DEFAULT_HARDWARE_HOUSE_LOGO_URL;
  const resolvedCourier =
    subOrder && masterOrder
      ? resolveCourierPartnerForOrder(subOrder, masterOrder, settings)
      : { courierName: '', courierCode: '', courierLogoUrl: '' };
  const { courierName, courierCode, courierLogoUrl } = resolvedCourier;

  const [platformLogoFailed, setPlatformLogoFailed] = useState(false);
  const [courierLogoFailed, setCourierLogoFailed] = useState(false);

  useEffect(() => {
    setPlatformLogoFailed(false);
  }, [platformLogoUrl]);

  useEffect(() => {
    setCourierLogoFailed(false);
  }, [courierLogoUrl]);

  if (!subOrder || !masterOrder) return null;

  const activeMode: VendorDispatchMode =
    normalizeDispatchMode(dispatchMode) ||
    normalizeDispatchMode(settings.defaultDispatchMode) ||
    'courier_label';
  const modeMeta = DISPATCH_MODE_META[activeMode] || DISPATCH_MODE_META.courier_label;
  const platformBrand = getPlatformBrandName(settings);
  const platformLegalName = getPlatformLegalName(settings);
  const platformGstin = getPlatformGstin(settings);
  const platformAddress = getPlatformAddress(settings);
  const platformSupportPhone = getPlatformSupportPhone(settings);

  const awbCode =
    (
      subOrder.awbNumber ||
      subOrder.awbCode ||
      masterOrder.awbNumber ||
      ''
    ).trim() ||
    `AWB-HH-${subOrder.subOrderId
      .replace(/[^A-Z0-9]/gi, '')
      .slice(-8)
      .toUpperCase()}`;

  const buyerAddress =
    masterOrder.customerAddress ||
    masterOrder.address ||
    subOrder.customerAddress ||
    'Delivery Address On Record';
  const buyerPin =
    extractPincode(buyerAddress, masterOrder.customerPincode) || '------';

  // Return Address: Strictly ONLY Vendor Address & PIN Code (NO vendor name or phone)
  const rawVendorAddr = (subOrder.vendorAddress || platformAddress).trim();
  const vendorPin = extractPincode(
    rawVendorAddr,
    subOrder.vendorPickupPincode || subOrder.vendorPincode
  );
  const cleanReturnAddress =
    vendorPin && !rawVendorAddr.includes(vendorPin)
      ? `${rawVendorAddr} - ${vendorPin}`
      : rawVendorAddr;

  const grandTotal = Number(subOrder.grandTotal || 0);
  const codDue = Math.max(0, Number(subOrder.codBalanceToCollect ?? 0));
  const isPrepaid = codDue <= 0;

  const isHubOnlyMode = false;
  const modalTitle = isHubOnlyMode
    ? modeMeta.slipTitle
    : 'AWB Shipping Label (Outer Box Label)';

  const handleDownloadPdf = async () => {
    try {
      if (isHubOnlyMode) {
        await generateVendorDispatchSlipPDF({
          mode: activeMode,
          subOrder,
          masterOrder,
          settings,
        });
      } else {
        await generateAwbShippingLabelPDF({
          subOrder,
          masterOrder,
          settings,
          courierPartners: settings.courierPartners,
          hideBuyerPhone: !isSuperAdmin,
        });
      }
    } catch (err) {
      console.error('[ShippingLabelModal] Failed to generate PDF:', err);
    }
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
      <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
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
              className="px-3 py-1.5 rounded-lg bg-[#E65100] hover:bg-[#D84315] text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download AWB PDF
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

        {/* Printable AWB Label Preview (Exact Reference Layout) */}
        <div className="p-4 overflow-y-auto bg-slate-100">
          {isHubOnlyMode ? (
            <div className="bg-white border-2 border-slate-900 rounded-lg p-4 space-y-3 text-slate-900">
              <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3">
                {platformLogoUrl && !platformLogoFailed ? (
                  <img
                    src={platformLogoUrl}
                    alt={platformBrand}
                    onError={() => setPlatformLogoFailed(true)}
                    className="h-9 max-w-[120px] object-contain"
                  />
                ) : (
                  <span className="text-base font-black tracking-tight text-slate-900">
                    {platformBrand.toUpperCase()}
                  </span>
                )}
                <span className="px-2 py-1 rounded bg-violet-100 text-violet-800 text-[10px] font-black uppercase">
                  HUB PICKUP SLIP
                </span>
              </div>
              <div className="bg-violet-50 border border-violet-200 rounded-lg p-3 space-y-1">
                <p className="text-[10px] font-black uppercase text-violet-700 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" />
                  DISPATCH TO (MODE 1 — ZERO BUYER DETAILS)
                </p>
                <p className="text-sm font-black text-slate-900">
                  {platformBrand} Pickup Hub
                </p>
                <p className="text-xs text-slate-700">{platformAddress}</p>
                <p className="text-xs font-bold text-slate-800">
                  Hub Support: {platformSupportPhone}
                </p>
              </div>
              <p className="text-xs font-mono font-bold text-center bg-slate-50 border border-slate-300 rounded py-2">
                {subOrder.subOrderId} · Boxes: {subOrder.numBoxes || 1}
              </p>
            </div>
          ) : (
            <div className="bg-white border-2 border-slate-950 text-slate-950 shadow-xs">
              {/* Row 1: Hardware House Logo | Dynamic Courier Partner Logo */}
              <div className="grid grid-cols-2 border-b-2 border-slate-950">
                <div className="p-3 border-r-2 border-slate-950 flex items-center justify-center min-h-[58px]">
                  {platformLogoUrl && !platformLogoFailed ? (
                    <img
                      src={platformLogoUrl}
                      alt={platformBrand}
                      onError={() => setPlatformLogoFailed(true)}
                      className="max-h-10 max-w-[130px] object-contain"
                    />
                  ) : (
                    <div className="px-2.5 py-1 border border-[#E85D1A] rounded text-center">
                      <p className="text-xs font-black tracking-tight text-[#E85D1A]">
                        {platformBrand.toUpperCase()}
                      </p>
                    </div>
                  )}
                </div>
                <div className="p-3 flex items-center justify-center min-h-[58px]">
                  {courierLogoUrl && !courierLogoFailed ? (
                    <img
                      src={courierLogoUrl}
                      alt={courierName}
                      onError={() => setCourierLogoFailed(true)}
                      className="max-h-10 max-w-[130px] object-contain"
                    />
                  ) : (
                    <div className="px-3 py-1.5 border border-slate-900 rounded bg-slate-50 text-center">
                      <p className="text-sm font-black tracking-wide text-slate-950 uppercase">
                        {courierName}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: AWB Barcode + PIN + Routing Code */}
              <div className="p-3 border-b-2 border-slate-950">
                <div className="flex flex-col items-center">
                  <svg
                    className="h-12 w-56"
                    viewBox="0 0 220 46"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    {[
                      4, 8, 11, 16, 21, 24, 30, 34, 38, 44, 48, 53, 57, 62, 66,
                      71, 76, 80, 85, 89, 94, 99, 103, 108, 113, 117, 122, 127,
                      131, 136, 141, 145, 150, 155, 160, 164, 169, 174, 178,
                      183, 188, 193, 198, 203, 208, 212,
                    ].map((x, i) => (
                      <rect
                        key={x}
                        x={x}
                        y="2"
                        width={i % 3 === 0 ? '3.2' : '1.6'}
                        height="42"
                        fill="#000000"
                      />
                    ))}
                  </svg>
                  <p className="text-xs font-mono font-extrabold tracking-widest mt-1">
                    {awbCode}
                  </p>
                </div>
                <div className="flex items-end justify-between mt-2">
                  <span className="text-sm font-bold text-slate-500 font-mono">
                    {buyerPin}
                  </span>
                  <span className="text-lg font-black tracking-tight">
                    {courierCode.slice(0, 4)}/{isPrepaid ? 'PREPAID' : 'COD'}
                  </span>
                </div>
              </div>

              {/* Row 3: Shipping Address (Buyer Phone STRICTLY HIDDEN) | Payment Box */}
              <div className="grid grid-cols-12 border-b-2 border-slate-950">
                <div className="col-span-8 p-3 border-r-2 border-slate-950 space-y-1">
                  <p className="text-[11px] text-slate-600 font-medium">
                    Shipping Address:
                  </p>
                  <p className="text-sm font-black uppercase leading-snug">
                    {masterOrder.customerShopName &&
                    masterOrder.customerShopName.trim().toLowerCase() !==
                      (masterOrder.customerName || '').trim().toLowerCase()
                      ? `${masterOrder.customerShopName} (${masterOrder.customerName})`
                      : masterOrder.customerName}
                  </p>
                  {isSuperAdmin && (masterOrder.customerPhone || masterOrder.phone) && (
                    <p className="text-[11px] font-mono font-bold text-slate-800">
                      Phone: {masterOrder.customerPhone || masterOrder.phone}
                    </p>
                  )}
                  <p className="text-[11.5px] text-slate-800 leading-snug">
                    {buyerAddress}
                  </p>
                  <p className="text-xs font-extrabold pt-0.5">
                    PIN: {buyerPin}
                  </p>
                </div>
                <div className="col-span-4 p-3 flex flex-col items-center justify-center text-center">
                  <p className="text-sm font-bold text-slate-500 uppercase">
                    {isPrepaid ? 'PREPAID' : 'COD'}
                  </p>
                  <p className="text-base font-black text-slate-900 mt-1 tabular-nums">
                    {isPrepaid ? '₹0.00' : formatRupees(codDue)}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1 tabular-nums">
                    Total: {formatRupees(grandTotal)}
                  </p>
                </div>
              </div>

              {/* Row 4: Seller Band (Strictly Hardware House) */}
              <div className="px-3 py-2 border-b-2 border-slate-950 text-[11px]">
                <p className="font-bold text-slate-950">
                  Seller: {platformBrand} ({platformLegalName}) · GSTIN:{' '}
                  {platformGstin}
                </p>
                <p className="text-slate-700 leading-snug">
                  Address: {platformAddress}
                </p>
              </div>

              {/* Row 5: Anti-Fraud Product Privacy Table (Strictly "Hardware" ONLY) */}
              <table className="w-full text-xs border-collapse border-b-2 border-slate-950">
                <thead>
                  <tr className="border-b-2 border-slate-950 font-bold">
                    <th className="py-1.5 px-2.5 text-left border-r-2 border-slate-950 w-[56%]">
                      Product
                    </th>
                    <th className="py-1.5 px-2 text-center border-r-2 border-slate-950 w-[22%]">
                      Price
                    </th>
                    <th className="py-1.5 px-2 text-center w-[22%]">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b-2 border-slate-950">
                    <td className="py-4 px-2.5 border-r-2 border-slate-950 font-medium">
                      Hardware
                    </td>
                    <td className="py-4 px-2 text-center border-r-2 border-slate-950 tabular-nums">
                      {formatRupees(grandTotal)}
                    </td>
                    <td className="py-4 px-2 text-center tabular-nums">
                      {formatRupees(grandTotal)}
                    </td>
                  </tr>
                  <tr className="font-black">
                    <td className="py-2 px-2.5 border-r-2 border-slate-950">
                      Total
                    </td>
                    <td className="py-2 px-2 text-center border-r-2 border-slate-950 tabular-nums">
                      {formatRupees(grandTotal)}
                    </td>
                    <td className="py-2 px-2 text-center tabular-nums">
                      {formatRupees(grandTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Row 6: Sub-Order Barcode (Left) | Return Address ONLY Vendor Address & PIN (Right) */}
              <div className="grid grid-cols-12">
                <div className="col-span-7 p-2.5 border-r-2 border-slate-950 flex flex-col items-center justify-center">
                  <svg
                    className="h-9 w-full max-w-[175px]"
                    viewBox="0 0 180 36"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    {[
                      3, 7, 10, 15, 19, 23, 28, 32, 36, 41, 46, 50, 55, 59, 64,
                      68, 73, 78, 82, 87, 92, 96, 101, 106, 110, 115, 120, 124,
                      129, 134, 139, 144, 149, 154, 159, 164, 169, 174,
                    ].map((x, i) => (
                      <rect
                        key={x}
                        x={x}
                        y="2"
                        width={i % 3 === 0 ? '2.8' : '1.4'}
                        height="32"
                        fill="#000000"
                      />
                    ))}
                  </svg>
                  <p className="text-[10.5px] font-mono font-extrabold mt-1">
                    {subOrder.subOrderId}
                  </p>
                </div>
                <div className="col-span-5 p-2.5 text-[10.5px] leading-snug">
                  <p className="font-extrabold text-slate-950">
                    Return Address:
                  </p>
                  <p className="text-slate-800 mt-0.5">{cleanReturnAddress}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
