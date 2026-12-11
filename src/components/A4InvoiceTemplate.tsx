import React, { useEffect, useState } from 'react';
import { InvoiceSnapshot } from '../types/store';
import { formatRupees } from '../services/storeService';
import {
  getPlatformAddress,
  getPlatformGstin,
  getPlatformPan,
  OFFICIAL_COMPANY_GST_DEFAULTS,
} from '../services/dispatchPrivacyService';
import { BrandLogo } from './HardwareArtwork';

interface A4InvoiceTemplateProps {
  snapshot: InvoiceSnapshot;
}

const BAR_WIDTHS = [
  3, 1.5, 4, 2, 1.5, 3.5, 1.5, 4.5, 2, 1.5, 3.5, 2, 3, 1.5, 4, 2, 3, 1.5, 4, 2,
  2.5, 3.5, 1.5, 3,
];

export const A4InvoiceTemplate: React.FC<A4InvoiceTemplateProps> = ({
  snapshot,
}) => {
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [snapshot.platformLogoUrl]);

  const gstOn = snapshot.gstState.gstEnabled;
  const isInterstate = snapshot.gstState.supplyType === 'interstate';
  const roundOff = snapshot.totals.roundOff ?? 0;
  const subTotalExclGst =
    snapshot.totals.subTotalExclGst ?? snapshot.totals.subtotal;
  const platformBrand = (
    snapshot.platformName || OFFICIAL_COMPANY_GST_DEFAULTS.brandName
  ).trim();
  const rawLegalName = (snapshot.platformLegalName || '').trim();
  const platformLegalName =
    rawLegalName && rawLegalName.toLowerCase() !== platformBrand.toLowerCase()
      ? rawLegalName
      : OFFICIAL_COMPANY_GST_DEFAULTS.tradeName;
  const resolvedAddress = getPlatformAddress({
    platformAddress: snapshot.platformAddress,
    address: snapshot.platformLocation,
  });
  const resolvedGstin = getPlatformGstin(null, snapshot.gstState?.gstinNumber);
  const resolvedPan = getPlatformPan(null, resolvedGstin);
  const resolvedStateName =
    (snapshot.platformStateName || snapshot.gstState?.sellerStateName || '').trim() ||
    OFFICIAL_COMPANY_GST_DEFAULTS.stateName;
  const resolvedStateCode =
    (snapshot.platformStateCode || snapshot.gstState?.sellerStateCode || '').trim() ||
    OFFICIAL_COMPANY_GST_DEFAULTS.stateCode;

  return (
    <div className="bg-white text-slate-950 border-2 border-slate-900 rounded-xl overflow-hidden text-left shadow-xs print:border-2 print:rounded-none">
      {/* 1. Top Header: Platform Brand Left + TAX INVOICE / BILL OF SUPPLY & Barcode Right */}
      <div className="p-3.5 sm:p-4 border-b-2 border-slate-900 flex flex-col sm:flex-row sm:items-start justify-between gap-3 bg-white">
        <div className="flex items-start gap-2.5 min-w-0">
          {snapshot.platformLogoUrl && !logoFailed ? (
            <img
              src={snapshot.platformLogoUrl}
              alt={snapshot.platformName}
              onError={() => setLogoFailed(true)}
              className="h-11 w-auto max-w-[88px] object-contain rounded-lg bg-white p-0.5 border border-slate-200 shrink-0"
            />
          ) : (
            <BrandLogo className="w-11 h-11 shrink-0" />
          )}
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-slate-950 leading-tight">
              {snapshot.platformName || 'Hardware House'}
            </h2>
            <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
              B2B Multi-Vendor Hardware Marketplace · {resolvedAddress}
            </p>
            <p className="text-[11px] font-mono text-slate-700">
              Support / WhatsApp: {snapshot.platformSupportPhone}
            </p>
          </div>
        </div>

        <div className="sm:text-right flex flex-row sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
          <div>
            <span className="inline-block px-2 py-0.5 bg-slate-950 text-white text-[11px] font-black uppercase tracking-wider">
              {snapshot.invoiceType}
            </span>
            <p className="text-[10px] italic font-semibold text-slate-600 mt-0.5">
              Original for Recipient
            </p>
          </div>

          {/* Visual Scannable Order Barcode + Mini QR Block */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 px-2 py-1 rounded">
            <div className="flex flex-col items-end">
              <div
                className="flex items-center h-5 gap-[1.5px]"
                aria-label={`Order Barcode ${snapshot.subOrderId}`}
              >
                {BAR_WIDTHS.map((w, idx) => (
                  <span
                    key={idx}
                    className={
                      idx % 2 === 0 ? 'bg-slate-950 h-full' : 'bg-transparent h-full'
                    }
                    style={{ width: `${Math.max(1, Math.round(w * 0.75))}px` }}
                  />
                ))}
              </div>
              <span className="text-[8.5px] font-mono font-black text-slate-900 tracking-tighter mt-0.5">
                {snapshot.subOrderId}
              </span>
            </div>

            {/* Crisp SVG QR Code Matrix */}
            <svg
              viewBox="0 0 24 24"
              className="w-7 h-7 text-slate-950 shrink-0"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M2 2h7v7H2V2zm2 2v3h3V4H4zm11-2h7v7h-7V2zm2 2v3h3V4h-3zM2 15h7v7H2v-7zm2 2v3h3v-3H4zm9-6h2v2h-2v-2zm-3 0h2v2h-2v-2zm6 2h2v2h-2v-2zm3-2h2v2h-2v-2zm-6 4h2v2h-2v-2zm3 2h2v2h-2v-2zm3-2h2v2h-2v-2zm-6 4h2v2h-2v-2zm6 0h2v2h-2v-2z" />
            </svg>
          </div>
        </div>
      </div>

      {/* 2. 2-Column Party & Order Metadata Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 border-b-2 border-slate-900 divide-y sm:divide-y-0 sm:divide-x-2 divide-slate-900 text-xs">
        {/* Left Box: Sold By (Hardware House ONLY — Strict Vendor Privacy) */}
        <div className="p-3 space-y-1 bg-white">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">
            Sold By
          </p>
          <p className="text-xs sm:text-[13px] font-black text-slate-950 uppercase">
            {platformBrand} ({platformLegalName})
          </p>
          <p className="text-[11.5px] text-slate-700 leading-snug">
            Address: {resolvedAddress}
          </p>
          <p className="text-[11px] font-mono font-bold text-slate-800">
            Support: {snapshot.platformSupportPhone || '+91 7830831124'}
          </p>
          {snapshot.platformEmail && (
            <p className="text-[11px] font-mono text-slate-700">
              E-Mail: {snapshot.platformEmail}
            </p>
          )}
          <p className="text-[11px] font-mono font-black text-slate-950 pt-0.5">
            GSTIN: {resolvedGstin} · PAN: {resolvedPan}
          </p>
          <p className="text-[11px] text-slate-700">
            State: {resolvedStateName} (Code: {resolvedStateCode})
          </p>
          {snapshot.vendorDetails?.address && (
            <div className="pt-1.5 mt-1.5 border-t border-slate-200">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                Ship From
              </p>
              <p className="text-[11px] text-slate-700 leading-snug">
                {snapshot.vendorDetails.address}
              </p>
            </div>
          )}
        </div>

        {/* Right Box: Invoice Details */}
        <div className="p-3 space-y-1 bg-slate-50/70 font-mono text-[11px]">
          <p className="text-[10px] font-sans font-black uppercase tracking-wider text-slate-500 mb-1">
            Invoice &amp; Order Details
          </p>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600 font-sans font-semibold">
              Invoice No:
            </span>
            <span className="font-black text-slate-950">
              {snapshot.invoiceNumber}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600 font-sans font-semibold">
              Master Order ID:
            </span>
            <span className="font-bold text-slate-900">
              {snapshot.masterOrderId}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600 font-sans font-semibold">
              Sub-Order ID:
            </span>
            <span className="font-black text-slate-950 truncate">
              {snapshot.subOrderId}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600 font-sans font-semibold">
              Order Date:
            </span>
            <span className="text-slate-800">{snapshot.orderDate}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600 font-sans font-semibold">
              Invoice Date:
            </span>
            <span className="text-slate-800">{snapshot.invoiceDate}</span>
          </div>
          <div className="flex justify-between gap-2 pt-0.5 border-t border-slate-200">
            <span className="text-slate-600 font-sans font-semibold">
              Payment Mode:
            </span>
            <span className="font-sans font-extrabold text-slate-950 text-right">
              {snapshot.paymentMethodLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Billing & Shipping Address Row (Buyer) */}
      <div className="p-3 border-b-2 border-slate-900 bg-white text-xs space-y-0.5">
        <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">
          Billing &amp; Shipping Address (Buyer / Hardware Retailer)
        </p>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-xs sm:text-[13px] font-black text-slate-950">
              {snapshot.customerDetails.shopName &&
              snapshot.customerDetails.shopName.trim().toLowerCase() !==
                (snapshot.customerDetails.name || '').trim().toLowerCase()
                ? `${snapshot.customerDetails.shopName} (${snapshot.customerDetails.name})`
                : snapshot.customerDetails.name}
            </p>
            {snapshot.customerDetails.gstin?.trim() && (
              <p className="text-[11px] font-mono font-bold text-slate-900 mt-0.5">
                Buyer GSTIN: {snapshot.customerDetails.gstin.trim()}
              </p>
            )}
          </div>
          {snapshot.customerDetails.phone && (
            <p className="text-[11.5px] font-mono font-bold text-slate-800">
              Phone: +91 {snapshot.customerDetails.phone.replace(/^91/, '')}
            </p>
          )}
        </div>
        <p className="text-[11.5px] text-slate-700 leading-snug">
          Delivery Address: {snapshot.customerDetails.address}
        </p>
      </div>

      {/* 3. Itemized Product Table */}
      <div className="border-b-2 border-slate-900 overflow-x-auto">
        <table className="w-full border-collapse text-left text-[11px]">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-900 text-[10px] font-black uppercase tracking-wider text-slate-800">
              <th className="py-2 px-2.5 w-8">Sr</th>
              <th className="py-2 px-2.5">
                Product &amp; Variant Description
              </th>
              <th className="py-2 px-2 text-center">HSN</th>
              <th className="py-2 px-2 text-right">Qty</th>
              <th className="py-2 px-2 text-right">
                {gstOn ? 'Rate (incl. GST)' : 'Unit Price'}
              </th>
              {gstOn && (
                <>
                  <th className="py-2 px-2 text-right">Rate (Ex. GST)</th>
                  {isInterstate ? (
                    <th className="py-2 px-2 text-right">IGST</th>
                  ) : (
                    <>
                      <th className="py-2 px-2 text-right">CGST</th>
                      <th className="py-2 px-2 text-right">SGST</th>
                    </>
                  )}
                </>
              )}
              <th className="py-2 px-2.5 text-right">
                {gstOn ? 'Amount (Ex. GST)' : 'Line Total'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {snapshot.items.map((item) => {
              const safeBrand =
                item.brand &&
                snapshot.vendorDetails?.shopName &&
                item.brand.trim().toLowerCase() ===
                  snapshot.vendorDetails.shopName.trim().toLowerCase()
                  ? 'Hardware House'
                  : item.brand || 'Hardware House';
              const displayHsn = (item.hsnCode || '').trim() || '-';
              const rateIncl = item.rateInclGst ?? item.unitRate;
              const gstPct =
                item.gstPercent ??
                item.igstPercent ??
                (item.cgstPercent + item.sgstPercent);

              return (
                <tr key={`${item.srNo}-${item.productId}`} className="bg-white">
                  <td className="py-2.5 px-2.5 font-mono font-bold text-slate-700 align-top">
                    {item.srNo}
                  </td>
                  <td className="py-2.5 px-2.5 align-top">
                    <p className="font-extrabold text-slate-950 leading-snug">
                      {item.productName}
                    </p>
                    <p className="text-[10.5px] font-semibold text-slate-600 mt-0.5">
                      Variant:{' '}
                      <strong className="text-slate-900">
                        {item.variantLabel}
                      </strong>{' '}
                      · Brand: {safeBrand}
                    </p>
                    <p className="text-[10px] font-mono text-slate-500">
                      SKU: {item.sku}
                    </p>
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-700 align-top whitespace-nowrap">
                    {displayHsn}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-900 align-top whitespace-nowrap">
                    {item.qty}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-800 align-top whitespace-nowrap">
                    {formatRupees(rateIncl)}
                  </td>
                  {gstOn && (
                    <>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-700 align-top whitespace-nowrap">
                        {formatRupees(item.unitRate)}
                      </td>
                      {isInterstate ? (
                        <td className="py-2.5 px-2 text-right font-mono text-slate-700 align-top whitespace-nowrap">
                          {formatRupees(item.igstAmount ?? item.cgstAmount + item.sgstAmount)}
                          <span className="block text-[9px] text-slate-500">
                            ({gstPct}%)
                          </span>
                        </td>
                      ) : (
                        <>
                          <td className="py-2.5 px-2 text-right font-mono text-slate-700 align-top whitespace-nowrap">
                            {formatRupees(item.cgstAmount)}
                            <span className="block text-[9px] text-slate-500">
                              ({item.cgstPercent}%)
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-slate-700 align-top whitespace-nowrap">
                            {formatRupees(item.sgstAmount)}
                            <span className="block text-[9px] text-slate-500">
                              ({item.sgstPercent}%)
                            </span>
                          </td>
                        </>
                      )}
                    </>
                  )}
                  <td className="py-2.5 px-2.5 text-right font-mono font-black text-slate-950 align-top whitespace-nowrap">
                    {formatRupees(item.taxableValue)}
                  </td>
                </tr>
              );
            })}
            {snapshot.totals.deliveryCharge > 0 && (
              <tr className="bg-slate-50/70">
                <td className="py-2 px-2.5 font-mono text-slate-500">—</td>
                <td className="py-2 px-2.5 font-bold text-slate-900">
                  Shipping charges
                </td>
                <td className="py-2 px-2 text-center font-mono text-slate-700">
                  996812
                </td>
                <td className="py-2 px-2 text-right font-mono text-slate-900">
                  1
                </td>
                <td className="py-2 px-2 text-right font-mono text-slate-800">
                  {formatRupees(snapshot.totals.deliveryCharge)}
                </td>
                {gstOn && (
                  <>
                    <td className="py-2 px-2 text-right font-mono text-slate-700">
                      {formatRupees(
                        snapshot.totals.shippingExclGst ??
                          Number((snapshot.totals.deliveryCharge / 1.18).toFixed(2))
                      )}
                    </td>
                    {isInterstate ? (
                      <td className="py-2 px-2 text-right font-mono text-slate-700">
                        {formatRupees(
                          Number(
                            (
                              snapshot.totals.deliveryCharge -
                              (snapshot.totals.shippingExclGst ??
                                Number((snapshot.totals.deliveryCharge / 1.18).toFixed(2)))
                            ).toFixed(2)
                          )
                        )}
                        <span className="block text-[9px] text-slate-500">(18%)</span>
                      </td>
                    ) : (
                      <>
                        <td className="py-2 px-2 text-right font-mono text-slate-700">
                          {formatRupees(
                            Number(
                              (
                                (snapshot.totals.deliveryCharge -
                                  (snapshot.totals.shippingExclGst ??
                                    Number((snapshot.totals.deliveryCharge / 1.18).toFixed(2)))) /
                                2
                              ).toFixed(2)
                            )
                          )}
                          <span className="block text-[9px] text-slate-500">(9%)</span>
                        </td>
                        <td className="py-2 px-2 text-right font-mono text-slate-700">
                          {formatRupees(
                            Number(
                              (
                                (snapshot.totals.deliveryCharge -
                                  (snapshot.totals.shippingExclGst ??
                                    Number((snapshot.totals.deliveryCharge / 1.18).toFixed(2)))) /
                                2
                              ).toFixed(2)
                            )
                          )}
                          <span className="block text-[9px] text-slate-500">(9%)</span>
                        </td>
                      </>
                    )}
                  </>
                )}
                <td className="py-2 px-2.5 text-right font-mono font-bold text-slate-950">
                  {formatRupees(
                    gstOn
                      ? snapshot.totals.shippingExclGst ??
                          Number((snapshot.totals.deliveryCharge / 1.18).toFixed(2))
                      : snapshot.totals.deliveryCharge
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 4. Totals, Amount-in-Words & Partial COD Breakdown */}
      <div className="p-3.5 border-b-2 border-slate-900 bg-white space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
          {/* Amount in Words Box */}
          <div className="bg-slate-50 border border-slate-300 rounded-lg p-2.5">
            <p className="text-[9.5px] font-black uppercase tracking-wider text-slate-500">
              Total Amount in Words (Indian Rupees)
            </p>
            <p className="text-xs font-extrabold italic text-slate-950 mt-1 leading-snug">
              {snapshot.totals.amountInWords}
            </p>
          </div>

          {/* Right Totals Summary */}
          <div className="space-y-1 text-xs tabular-nums">
            <div className="flex justify-between text-slate-700">
              <span>{gstOn ? 'Sub-total (excl. GST):' : 'Items Subtotal:'}</span>
              <span className="font-bold text-slate-950">
                {formatRupees(subTotalExclGst)}
              </span>
            </div>
            {gstOn &&
              (isInterstate ? (
                <div className="flex justify-between text-slate-600 text-[11px]">
                  <span>IGST (Interstate Supply):</span>
                  <span className="font-semibold text-slate-900">
                    {formatRupees(
                      snapshot.gstState.igstAmount ?? snapshot.gstState.taxAmount
                    )}
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>CGST (Intrastate Supply):</span>
                    <span className="font-semibold text-slate-900">
                      {formatRupees(snapshot.gstState.cgstAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>SGST (Intrastate Supply):</span>
                    <span className="font-semibold text-slate-900">
                      {formatRupees(snapshot.gstState.sgstAmount)}
                    </span>
                  </div>
                </>
              ))}
            {Math.abs(roundOff) > 0.001 && (
              <div className="flex justify-between text-slate-600 text-[11px]">
                <span>Round off:</span>
                <span className="font-semibold text-slate-900">
                  {roundOff < 0 ? '-' : '+'}
                  {formatRupees(Math.abs(roundOff))}
                </span>
              </div>
            )}
            <div className="pt-1.5 border-t border-slate-900 flex justify-between items-baseline text-sm font-black text-slate-950">
              <span>TOTAL (INR):</span>
              <span>{formatRupees(snapshot.totals.grandTotal)}</span>
            </div>
          </div>
        </div>

        {/* Highlighted Payment Settlement Box */}
        <div className="border-2 border-slate-900 rounded-lg p-3 bg-slate-50 space-y-1.5 tabular-nums">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-800">
            <span>Less: Advance Paid Online (2× Delivery Charge):</span>
            <span>- {formatRupees(snapshot.totals.advancePaidOnline)}</span>
          </div>
          {snapshot.totals.advanceUpiRef && (
            <p className="text-[10px] font-mono text-slate-600">
              Advance Payment Reference: {snapshot.totals.advanceUpiRef}
            </p>
          )}
          <div className="pt-1.5 border-t border-slate-300 flex items-center justify-between text-sm sm:text-[15px] font-black text-slate-950">
            <span>BALANCE PAYABLE ON DELIVERY (COD):</span>
            <span className="px-2 py-0.5 rounded bg-slate-950 text-white font-mono">
              {formatRupees(snapshot.totals.codBalancePayable)}
            </span>
          </div>
        </div>
      </div>

      {/* 5. Professional Footer & Authorized Signatory */}
      <div className="p-3.5 bg-white text-[10.5px] space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div className="text-slate-600 space-y-0.5 leading-snug">
            <p className="font-black text-slate-900 uppercase text-[10px]">
              B2B Claim Protection &amp; Return Policy:
            </p>
            <p>
              1. Every vendor sub-order is packed under mandatory video
              verification before dispatch.
            </p>
            <p>
              2. Please record an unboxing video on delivery for any transit
              shortage or B2B claim resolution.
            </p>
          </div>

          <div className="sm:text-right space-y-1">
            <p className="font-black text-slate-950 text-[11px]">
              For {platformLegalName} ({platformBrand})
            </p>
            <p className="pt-3 font-bold text-slate-800 uppercase tracking-wider text-[10px]">
              Authorized Signatory
            </p>
          </div>
        </div>

        <p className="pt-2 border-t border-dashed border-slate-300 text-center italic text-[10px] text-slate-500">
          This is a computer-generated invoice and does not require a physical
          signature.
        </p>
      </div>
    </div>
  );
};
