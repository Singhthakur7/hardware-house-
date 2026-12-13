import React, { useMemo } from 'react';
import {
  BadgeIndianRupee,
  CheckCircle2,
  CreditCard,
  Download,
  FileMinus2,
  Info,
  Wallet,
} from 'lucide-react';
import {
  Order,
  Product,
  StoreSettings,
  Vendor,
  VendorPayout,
} from '../types/store';
import {
  buildVendorLedger,
  isRtoStatus,
  OrderCommissionRow,
} from '../services/commissionService';
import { generateRtoDebitNotePDF } from '../services/invoiceService';
import { formatRupees } from '../services/storeService';

interface VendorEarningsTabProps {
  activeVendor: Vendor;
  orders: Order[];
  products: Product[];
  payouts: VendorPayout[];
  settings: StoreSettings;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const VendorEarningsTab: React.FC<VendorEarningsTabProps> = ({
  activeVendor,
  orders,
  products,
  payouts,
  settings,
  onShowToast,
}) => {
  const { myLedger, myOrderRows, myPayouts } = useMemo(() => {
    const { ledgerRows, orderRows } = buildVendorLedger(
      [activeVendor],
      orders,
      payouts,
      products,
      settings
    );
    const mine = ledgerRows[0] || {
      vendor: activeVendor,
      effectiveCommissionRate: 0,
      rateSource: 'global' as const,
      totalOrdersCount: 0,
      deliveredOrdersCount: 0,
      rtoOrCancelledCount: 0,
      grossSales: 0,
      grossBillsPayable: 0,
      totalDebitNotes: 0,
      debitNotesCount: 0,
      customerSellingTotal: 0,
      tradingMargin: 0,
      adminCommission: 0,
      netPayable: 0,
      paidAmount: 0,
      balanceDue: 0,
    };

    const filteredOrders = orderRows.filter(
      (r) =>
        r.vendorId === activeVendor.id ||
        r.vendorId === activeVendor.vendorId ||
        (activeVendor.vendorCode &&
          r.vendorCode?.toUpperCase() === activeVendor.vendorCode.toUpperCase())
    );
    const filteredPayouts = payouts.filter(
      (p) =>
        p.vendorId === activeVendor.id ||
        p.vendorId === activeVendor.vendorId ||
        (activeVendor.vendorCode &&
          p.vendorCode?.toUpperCase() === activeVendor.vendorCode.toUpperCase())
    );

    return {
      myLedger: mine,
      myOrderRows: filteredOrders,
      myPayouts: filteredPayouts,
    };
  }, [activeVendor, orders, payouts, products, settings]);

  const handleDownloadRowDebitNote = async (row: OrderCommissionRow) => {
    if (!row.debitNoteNumber || !row.subOrder) return;
    try {
      await generateRtoDebitNotePDF({
        subOrder: row.subOrder,
        masterOrder: row.masterOrder,
        settings,
        vendorGstin: activeVendor.gstin,
      });
      onShowToast?.(
        `Downloaded Credit Note PDF (${row.debitNoteNumber})`,
        'success'
      );
    } catch {
      onShowToast?.(
        'Could not generate Credit Note PDF. Please try again.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Principal-to-Principal Payouts Header Banner */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-xs font-black">
              {activeVendor.vendorCode}
            </span>
            <h2 className="text-sm sm:text-base font-extrabold">
              Payouts &amp; Settlements Ledger
            </h2>
          </div>
          <p className="text-xs text-slate-300 mt-1">
            All settlements follow GST double-entry accounting on your{' '}
            <strong className="text-white">TP (incl. GST)</strong>: original
            invoiced bills remain intact and GST Credit Notes are adjusted
            separately.
          </p>
        </div>

        <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-left sm:text-right shrink-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Settlement Basis
          </p>
          <p className="text-sm sm:text-base font-black text-white">
            100% Vendor TP (incl. GST)
          </p>
        </div>
      </div>

      {/* Double-Entry Ledger KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-neutral-200 rounded-2xl p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-500">
              Total Vendor Payable (Gross Bills)
            </span>
            <BadgeIndianRupee className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-extrabold text-neutral-950 tabular-nums">
            {formatRupees(myLedger.grossBillsPayable)}
          </p>
          <p className="text-[10px] text-neutral-500 mt-0.5">
            All invoiced vendor bills
          </p>
        </div>

        <div className="bg-rose-50/60 border border-rose-200 rounded-2xl p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-rose-800">
              Less: Total Credit Notes
            </span>
            <FileMinus2 className="w-4 h-4 text-rose-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-extrabold text-rose-700 tabular-nums">
            −{formatRupees(myLedger.totalDebitNotes)}
          </p>
          <p className="text-[10px] text-rose-700/80 mt-0.5">
            {myLedger.debitNotesCount} Credit Note
            {myLedger.debitNotesCount === 1 ? '' : 's'} issued
          </p>
        </div>

        <div className="bg-indigo-50/50 border border-indigo-200 rounded-2xl p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-indigo-900">
              Net Settlement Payable
            </span>
            <BadgeIndianRupee className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-extrabold text-indigo-900 tabular-nums">
            {formatRupees(myLedger.netPayable)}
          </p>
          <p className="text-[10px] text-indigo-700/80 mt-0.5">
            Gross Bills − Credit Notes
          </p>
        </div>

        <div className="bg-amber-50/40 border border-amber-200 rounded-2xl p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-800">
              Pending Payout
            </span>
            <Wallet className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-extrabold text-amber-700 tabular-nums">
            {formatRupees(myLedger.balanceDue)}
          </p>
          <p className="text-[10px] text-amber-700/80 mt-0.5">
            Balance due to you
          </p>
        </div>

        <div className="bg-emerald-50/40 border border-emerald-200 rounded-2xl p-3.5 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-800">
              Received Payouts
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums">
            {formatRupees(myLedger.paidAmount)}
          </p>
          <p className="text-[10px] text-emerald-700/80 mt-0.5">
            {myPayouts.length} settled transfer{myPayouts.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Order-wise Vendor TP Payable & Credit Note Breakdown */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-neutral-100">
          <h3 className="text-sm font-extrabold text-neutral-950">
            Order-wise Vendor Payable &amp; Credit Notes ({myOrderRows.length})
          </h3>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            Original invoiced Vendor Payable (TP) is never zeroed out; Credit
            Notes appear separately for accurate GST reconciliation.
          </p>
        </div>

        {myOrderRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            No orders recorded yet for your store.
          </div>
        ) : (
          <>
            {/* Mobile Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-neutral-100">
              {myOrderRows.map((row) => {
                const rto =
                  isRtoStatus(row.subOrderStatus) ||
                  isRtoStatus(row.masterOrderStatus);
                return (
                  <div key={row.subOrderId} className="p-3.5 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-slate-900">
                          {row.subOrderId}
                        </p>
                        <p className="text-[11px] text-neutral-500 mt-0.5">
                          {(() => {
                            const d = new Date(row.createdAt);
                            return Number.isNaN(d.getTime())
                              ? row.createdAt || '—'
                              : d.toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                });
                          })()}
                        </p>
                      </div>
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                          rto
                            ? 'bg-orange-100 text-orange-800 border border-orange-300'
                            : row.subOrderStatus === 'Cancelled'
                            ? 'bg-rose-100 text-rose-700 border border-rose-200'
                            : row.subOrderStatus === 'Delivered'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {row.subOrderStatus}
                      </span>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50 border border-slate-100 rounded-xl px-3 py-2">
                      <span className="text-[11px] font-semibold text-neutral-500">
                        Vendor Payable (TP incl. GST)
                      </span>
                      <span
                        className={`font-extrabold text-sm tabular-nums ${
                          row.isZeroed ? 'text-neutral-400' : 'text-emerald-700'
                        }`}
                      >
                        {row.isZeroed
                          ? 'No Invoice'
                          : formatRupees(row.vendorNetPayout)}
                      </span>
                    </div>
                    {row.debitNoteNumber && (
                      <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 tabular-nums">
                        <div className="min-w-0">
                          <span className="block font-mono text-[10.5px] font-extrabold text-rose-700 break-all">
                            CN: {row.debitNoteNumber}
                          </span>
                          <span className="block font-extrabold text-rose-700 text-xs">
                            −{formatRupees(row.debitNoteAmount)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadRowDebitNote(row)}
                          className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>PDF</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[660px]">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase tracking-wider text-neutral-500">
                    <th className="px-4 py-2.5 font-bold">Sub-Order ID</th>
                    <th className="px-3 py-2.5 font-bold">Order Date</th>
                    <th className="px-3 py-2.5 font-bold">Status</th>
                    <th className="px-3 py-2.5 font-bold text-right">
                      Vendor Payable (TP incl. GST)
                    </th>
                    <th className="px-4 py-2.5 font-bold text-right">
                      Credit Note Adjustment
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {myOrderRows.map((row) => {
                    const rto =
                      isRtoStatus(row.subOrderStatus) ||
                      isRtoStatus(row.masterOrderStatus);
                    return (
                      <tr key={row.subOrderId} className="hover:bg-neutral-50/70">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">
                          {row.subOrderId}
                        </td>
                        <td className="px-3 py-3 text-neutral-600">
                          {(() => {
                            const d = new Date(row.createdAt);
                            return Number.isNaN(d.getTime())
                              ? row.createdAt || '—'
                              : d.toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                });
                          })()}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                              rto
                                ? 'bg-orange-100 text-orange-800 border border-orange-300'
                                : row.subOrderStatus === 'Cancelled'
                                ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                : row.subOrderStatus === 'Delivered'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {row.subOrderStatus}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-extrabold tabular-nums">
                          {row.isZeroed ? (
                            <span className="text-neutral-400 font-semibold">
                              No Invoice
                            </span>
                          ) : (
                            <span className="text-emerald-700">
                              {formatRupees(row.vendorNetPayout)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                          {row.debitNoteNumber ? (
                            <div className="inline-flex items-center gap-2">
                              <div className="text-right">
                                <span className="block font-extrabold text-rose-700">
                                  −{formatRupees(row.debitNoteAmount)}
                                </span>
                                <span className="block font-mono text-[10px] font-bold text-rose-600">
                                  {row.debitNoteNumber}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDownloadRowDebitNote(row)}
                                className="h-7 px-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>PDF</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Payout Settlement History */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-neutral-100 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-neutral-950 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-emerald-600" />
            <span>Payout Settlement History ({myPayouts.length})</span>
          </h3>
        </div>

        {myPayouts.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            No payouts settled yet. Settled transfers with UTR references will
            appear here automatically.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[540px]">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase tracking-wider text-neutral-500">
                  <th className="px-4 py-2.5 font-bold">Date</th>
                  <th className="px-3 py-2.5 font-bold">Mode</th>
                  <th className="px-3 py-2.5 font-bold">UTR / Reference ID</th>
                  <th className="px-3 py-2.5 font-bold">Notes</th>
                  <th className="px-4 py-2.5 font-bold text-right">
                    Amount Received
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {myPayouts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 font-mono text-neutral-700">
                      {p.payoutDate}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-[11px] font-bold">
                        {p.paymentMode}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-indigo-700">
                      {p.transactionRef || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-500">
                      {p.notes || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-extrabold text-emerald-700 tabular-nums">
                      {formatRupees(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* TDS u/s 194-O Compliance Footnote */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
        <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p className="font-medium">
          <strong>Note:</strong> TDS u/s 194-O applicable at payout time. All
          invoices are self-billed purchase tax invoices raised by Hardware House
          strictly at your submitted TP (incl. GST).
        </p>
      </div>
    </div>
  );
};
