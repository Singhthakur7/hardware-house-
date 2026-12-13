import React, { useMemo, useState } from 'react';
import {
  BadgeIndianRupee,
  Building2,
  Calendar,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileMinus2,
  IndianRupee,
  Info,
  Landmark,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Category,
  Order,
  Product,
  StoreSettings,
  Vendor,
  VendorPayout,
  VendorPayoutMode,
} from '../types/store';
import {
  buildVendorLedger,
  isRtoStatus,
  OrderCommissionRow,
  VendorLedgerRow,
} from '../services/commissionService';
import { generateRtoDebitNotePDF } from '../services/invoiceService';
import { formatRupees } from '../services/storeService';

interface CommissionPayoutsTabProps {
  vendors: Vendor[];
  orders: Order[];
  products: Product[];
  categories: Category[];
  payouts: VendorPayout[];
  settings: StoreSettings;
  onSaveSettings?: (settings: StoreSettings) => Promise<void>;
  onRecordPayout: (input: {
    vendorId: string;
    vendorCode: string;
    vendorName: string;
    amount: number;
    paymentMode: VendorPayoutMode;
    transactionRef: string;
    payoutDate: string;
    notes?: string;
  }) => Promise<void>;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CommissionPayoutsTab: React.FC<CommissionPayoutsTabProps> = ({
  vendors,
  orders,
  products,
  payouts,
  settings,
  onRecordPayout,
  onShowToast,
}) => {
  // Order-wise Breakdown Filters
  const [vendorFilter, setVendorFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Record Payout Modal State
  const [payoutTarget, setPayoutTarget] = useState<VendorLedgerRow | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMode, setPayoutMode] = useState<VendorPayoutMode>('UPI');
  const [payoutRef, setPayoutRef] = useState('');
  const [payoutDate, setPayoutDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [payoutNotes, setPayoutNotes] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);

  const { ledgerRows, orderRows, summary } = useMemo(
    () => buildVendorLedger(vendors, orders, payouts, products, settings),
    [vendors, orders, payouts, products, settings]
  );

  const filteredOrderRows = useMemo(() => {
    return orderRows.filter((row) => {
      if (vendorFilter !== 'all' && row.vendorId !== vendorFilter) {
        return false;
      }
      const parsedDate = row.createdAt ? new Date(row.createdAt) : null;
      const rowDate =
        parsedDate && !Number.isNaN(parsedDate.getTime())
          ? parsedDate.toISOString().slice(0, 10)
          : '';
      if (dateFrom && (!rowDate || rowDate < dateFrom)) return false;
      if (dateTo && (!rowDate || rowDate > dateTo)) return false;
      return true;
    });
  }, [orderRows, vendorFilter, dateFrom, dateTo]);

  const openPayoutModal = (row: VendorLedgerRow) => {
    setPayoutTarget(row);
    setPayoutAmount(row.balanceDue > 0 ? String(row.balanceDue) : '');
    setPayoutMode('UPI');
    setPayoutRef('');
    setPayoutDate(new Date().toISOString().slice(0, 10));
    setPayoutNotes('');
  };

  const handleDownloadRowDebitNote = async (row: OrderCommissionRow) => {
    if (!row.debitNoteNumber || !row.subOrder) return;
    try {
      const matchedVendor = vendors.find(
        (v) =>
          v.id === row.vendorId ||
          v.vendorId === row.vendorId ||
          v.vendorCode?.toUpperCase() === row.vendorCode.toUpperCase()
      );
      await generateRtoDebitNotePDF({
        subOrder: row.subOrder,
        masterOrder: row.masterOrder,
        settings,
        vendorGstin: matchedVendor?.gstin,
      });
      onShowToast(
        `Downloaded Credit Note PDF (${row.debitNoteNumber})`,
        'success'
      );
    } catch {
      onShowToast(
        'Could not generate Credit Note PDF. Please try again.',
        'error'
      );
    }
  };

  const handleRecordPayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutTarget) return;
    const amt = Number(payoutAmount);
    if (!amt || amt <= 0) {
      onShowToast('Please enter a valid payout amount greater than ₹0.', 'error');
      return;
    }

    setSubmittingPayout(true);
    try {
      await onRecordPayout({
        vendorId: payoutTarget.vendor.id,
        vendorCode: payoutTarget.vendor.vendorCode,
        vendorName: payoutTarget.vendor.shopName,
        amount: amt,
        paymentMode: payoutMode,
        transactionRef: payoutRef,
        payoutDate,
        notes: payoutNotes,
      });
      onShowToast(
        `Recorded ${formatRupees(amt)} settlement for [${payoutTarget.vendor.vendorCode}] ${payoutTarget.vendor.shopName}`,
        'success'
      );
      setPayoutTarget(null);
    } catch (err) {
      onShowToast(
        err instanceof Error
          ? err.message
          : 'Could not record payout settlement.',
        'error'
      );
    } finally {
      setSubmittingPayout(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Double-Entry Accounting KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-400">
              Total Vendor Payable (Gross Bills)
            </span>
            <BadgeIndianRupee className="w-4 h-4 text-sky-400" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-extrabold text-white tabular-nums">
            {formatRupees(summary.totalGrossVendorBills)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">
            All invoiced vendor bills (original amounts intact)
          </p>
        </div>

        <div className="bg-neutral-900 border border-rose-900/60 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-rose-300">
              Less: Total Credit Notes
            </span>
            <FileMinus2 className="w-4 h-4 text-rose-400" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-extrabold text-rose-400 tabular-nums">
            −{formatRupees(summary.totalDebitNotes)}
          </p>
          <p className="text-[11px] text-neutral-400 mt-1">
            {summary.debitNotesCount} GST Credit Note
            {summary.debitNotesCount === 1 ? '' : 's'} issued (Cancel / RTO)
          </p>
        </div>

        <div className="bg-neutral-900 border border-emerald-800/60 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-300">
              Net Settlement Payable
            </span>
            <BadgeIndianRupee className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-extrabold text-emerald-400 tabular-nums">
            {formatRupees(summary.totalNetVendorPayable)}
          </p>
          <p className="text-[11px] text-neutral-400 mt-1">
            Gross Bills − Total Credit Notes
          </p>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-400">
              Pending Vendor Payouts
            </span>
            <Wallet className="w-4 h-4 text-amber-400" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-extrabold text-amber-400 tabular-nums">
            {formatRupees(summary.totalPendingPayouts)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">
            Balance due across {vendors.length} vendor(s)
          </p>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-400">
              Total Settled Payouts
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-extrabold text-emerald-400 tabular-nums">
            {formatRupees(summary.totalSettledPayouts)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">
            {payouts.length} payout{payouts.length === 1 ? '' : 's'} recorded
          </p>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-400">
              Buy-Sell Trading Margin
            </span>
            <TrendingUp className="w-4 h-4 text-[#E85D1A]" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-extrabold text-[#E85D1A] tabular-nums">
            {formatRupees(summary.totalTradingMargin)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">
            Selling Value ({formatRupees(summary.totalCustomerSelling)}) − Vendor
            TP
          </p>
        </div>
      </div>

      {/* Principal-to-Principal Model Info Notice */}
      <div className="bg-neutral-900/90 border border-neutral-800 rounded-2xl px-4 py-3 flex items-start gap-2.5 text-xs text-neutral-300">
        <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p>
          <strong className="text-white">
            Principal-to-Principal GST Double-Entry Settlement:
          </strong>{' '}
          Original invoiced Vendor Bills (TP incl. GST) are preserved intact and
          GST Credit Notes are deducted separately (
          <strong className="text-emerald-300">
            Net Settlement = Gross Bills − Credit Notes
          </strong>
          ).{' '}
          <span className="text-neutral-400">
            TDS u/s 194-O applicable at payout time.
          </span>
        </p>
      </div>

      {/* Vendor Settlement Table */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-400" />
              <span>Vendor Payouts &amp; Settlement Ledger</span>
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Track net payable Vendor TP (incl. GST) per supplier and settle
              balances with UTR / reference proof.
            </p>
          </div>
        </div>

        {ledgerRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-400">
            No vendors registered yet.
          </div>
        ) : (
          <>
            {/* Mobile Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-neutral-800/80">
              {ledgerRows.map((row) => (
                <div key={row.vendor.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-[10px] font-black shrink-0">
                        {row.vendor.vendorCode}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-white truncate">
                          {row.vendor.shopName}
                        </p>
                        <p className="text-[11px] text-neutral-400 truncate">
                          {row.vendor.ownerName}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-extrabold text-white tabular-nums">
                        {row.deliveredOrdersCount}/{row.totalOrdersCount}
                      </span>
                      <span className="block text-[10px] text-neutral-500">
                        delivered
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-neutral-950/60 border border-neutral-800/80 rounded-xl p-2.5">
                    <div>
                      <span className="text-[10px] text-neutral-400 block">
                        Gross Bills (TP)
                      </span>
                      <span className="font-bold text-white tabular-nums">
                        {formatRupees(row.grossBillsPayable)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">
                        Less: Credit Notes
                      </span>
                      <span className="font-bold text-rose-400 tabular-nums">
                        −{formatRupees(row.totalDebitNotes)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">
                        Net Settlement
                      </span>
                      <span className="font-bold text-emerald-300 tabular-nums">
                        {formatRupees(row.netPayable)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">
                        Settled / Paid
                      </span>
                      <span className="font-bold text-emerald-400 tabular-nums">
                        {formatRupees(row.paidAmount)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-0.5">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-neutral-400 block">
                        Balance Due
                      </span>
                      <span
                        className={`text-sm font-extrabold tabular-nums ${
                          row.balanceDue > 0
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {formatRupees(row.balanceDue)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openPayoutModal(row)}
                      className="h-10 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <IndianRupee className="w-3.5 h-3.5" />
                      <span>Record Payout</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="bg-neutral-950/70 border-b border-neutral-800 text-[11px] uppercase tracking-wider text-neutral-400">
                    <th className="px-4 py-3 font-bold">Vendor</th>
                    <th className="px-3 py-3 font-bold text-center">
                      Delivered
                    </th>
                    <th className="px-3 py-3 font-bold text-right">
                      Gross Bills (TP)
                    </th>
                    <th className="px-3 py-3 font-bold text-right">
                      Less: Credit Notes
                    </th>
                    <th className="px-3 py-3 font-bold text-right">
                      Net Settlement
                    </th>
                    <th className="px-3 py-3 font-bold text-right">Paid</th>
                    <th className="px-3 py-3 font-bold text-right">
                      Balance Due
                    </th>
                    <th className="px-4 py-3 font-bold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/80 text-xs">
                  {ledgerRows.map((row) => (
                    <tr
                      key={row.vendor.id}
                      className="hover:bg-neutral-800/40 transition"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-[10px] font-black">
                            {row.vendor.vendorCode}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">
                              {row.vendor.shopName}
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              {row.vendor.ownerName}
                            </p>
                            {(row.vendor.bankAccountNumber ||
                              row.vendor.bankUpiId) && (
                              <p className="text-[10.5px] font-mono text-emerald-400/90 truncate mt-0.5">
                                {row.vendor.bankAccountNumber
                                  ? `A/C: ${row.vendor.bankAccountNumber}${
                                      row.vendor.bankIfsc
                                        ? ` · ${row.vendor.bankIfsc}`
                                        : ''
                                    }`
                                  : `UPI: ${row.vendor.bankUpiId}`}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className="font-extrabold text-white tabular-nums">
                          {row.deliveredOrdersCount}
                        </span>
                        <span className="block text-[10px] text-neutral-500">
                          of {row.totalOrdersCount}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-white tabular-nums">
                        {formatRupees(row.grossBillsPayable)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-rose-400 tabular-nums">
                        {row.totalDebitNotes > 0
                          ? `−${formatRupees(row.totalDebitNotes)}`
                          : '₹0.00'}
                      </td>
                      <td className="px-3 py-3 text-right font-extrabold text-emerald-300 tabular-nums">
                        {formatRupees(row.netPayable)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-emerald-400 tabular-nums">
                        {formatRupees(row.paidAmount)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <span
                          className={`font-extrabold tabular-nums ${
                            row.balanceDue > 0
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          {formatRupees(row.balanceDue)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openPayoutModal(row)}
                          className="h-8 px-3 rounded-lg bg-[#E85D1A] hover:bg-[#D45012] text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <IndianRupee className="w-3 h-3" />
                          <span>Record Payout</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Order-wise Payout Breakdown Table */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-neutral-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <BadgeIndianRupee className="w-4 h-4 text-emerald-400" />
              <span>Order-wise TP Payable &amp; Margin Breakdown</span>
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Original invoiced Vendor Payable (TP) remains intact on every
              billed sub-order; GST Credit Notes appear separately for Tally/GST
              reconciliation.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="h-9 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
            >
              <option value="all">All Vendors</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  [{v.vendorCode}] {v.shopName}
                </option>
              ))}
            </select>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="From date"
                className="w-full h-9 pl-8 pr-2.5 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
              />
            </div>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="To date"
                className="w-full h-9 pl-8 pr-2.5 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
              />
            </div>
          </div>
        </div>

        {filteredOrderRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-400">
            No matching order settlement records for the selected filters.
          </div>
        ) : (
          <>
            {/* Mobile Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-neutral-800/80">
              {filteredOrderRows.map((row) => {
                const rto =
                  isRtoStatus(row.subOrderStatus) ||
                  isRtoStatus(row.masterOrderStatus);
                return (
                  <div key={row.subOrderId} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-amber-400 break-all">
                          {row.subOrderId}
                        </p>
                        <p className="text-[11px] text-neutral-400 mt-0.5">
                          {row.customerName} ·{' '}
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
                        className={`shrink-0 inline-flex px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                          rto
                            ? 'bg-orange-950 text-orange-300 border border-orange-700'
                            : row.subOrderStatus === 'Cancelled'
                            ? 'bg-rose-950 text-rose-300 border border-rose-800'
                            : row.subOrderStatus === 'Delivered'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : 'bg-neutral-800 text-neutral-200'
                        }`}
                      >
                        {row.subOrderStatus}
                      </span>
                    </div>

                    <p className="text-xs font-bold text-white">
                      [{row.vendorCode}] {row.vendorName}
                    </p>
                    {row.rtoReason && (
                      <p className="text-[11px] text-orange-300">
                        {row.rtoReason}
                      </p>
                    )}

                    <div className="grid grid-cols-3 gap-2 text-xs bg-neutral-950/60 border border-neutral-800/80 rounded-xl p-2.5 tabular-nums">
                      <div>
                        <span className="text-[10px] text-neutral-400 block">
                          Selling Value
                        </span>
                        <span className="font-semibold text-neutral-200">
                          {formatRupees(row.customerSellingAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-neutral-400 block">
                          Margin
                        </span>
                        <span className="font-bold text-[#E85D1A]">
                          {formatRupees(row.tradingMargin)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-neutral-400 block">
                          Vendor Payable (TP)
                        </span>
                        {row.isZeroed ? (
                          <span className="font-semibold text-neutral-500">
                            No Invoice
                          </span>
                        ) : (
                          <span className="font-extrabold text-emerald-400">
                            {formatRupees(row.vendorNetPayout)}
                          </span>
                        )}
                      </div>
                    </div>

                    {row.debitNoteNumber && (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-950/40 border border-rose-800/70 px-3 py-2 text-[11px] tabular-nums">
                        <div className="min-w-0">
                          <span className="font-mono font-extrabold text-rose-300 block break-all">
                            CN: {row.debitNoteNumber}
                          </span>
                          <span className="font-extrabold text-rose-400">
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
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="bg-neutral-950/70 border-b border-neutral-800 text-[11px] uppercase tracking-wider text-neutral-400">
                    <th className="px-4 py-3 font-bold">Order / Sub-Order</th>
                    <th className="px-3 py-3 font-bold">Vendor</th>
                    <th className="px-3 py-3 font-bold">Status</th>
                    <th className="px-3 py-3 font-bold text-right">
                      Buyer Selling
                    </th>
                    <th className="px-3 py-3 font-bold text-right">
                      Vendor Payable (TP)
                    </th>
                    <th className="px-4 py-3 font-bold text-right">
                      Credit Note Adjustment
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/80 text-xs">
                  {filteredOrderRows.map((row) => {
                    const rto =
                      isRtoStatus(row.subOrderStatus) ||
                      isRtoStatus(row.masterOrderStatus);
                    return (
                      <tr
                        key={row.subOrderId}
                        className="hover:bg-neutral-800/30 transition"
                      >
                        <td className="px-4 py-3">
                          <p className="font-mono font-bold text-amber-400">
                            {row.subOrderId}
                          </p>
                          <p className="text-[11px] text-neutral-400">
                            {row.customerName} ·{' '}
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
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-bold text-white">
                            [{row.vendorCode}] {row.vendorName}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                              rto
                                ? 'bg-orange-950 text-orange-300 border border-orange-700'
                                : row.subOrderStatus === 'Cancelled'
                                ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                : row.subOrderStatus === 'Delivered'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                : 'bg-neutral-800 text-neutral-200'
                            }`}
                          >
                            {row.subOrderStatus}
                          </span>
                          {row.rtoReason && (
                            <p className="text-[10px] text-orange-300 mt-0.5">
                              {row.rtoReason}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-neutral-200 tabular-nums">
                          {formatRupees(row.customerSellingAmount)}
                        </td>
                        <td className="px-3 py-3 text-right font-extrabold tabular-nums">
                          {row.isZeroed ? (
                            <span className="text-neutral-500 font-semibold">
                              No Invoice
                            </span>
                          ) : (
                            <span className="text-emerald-400">
                              {formatRupees(row.vendorNetPayout)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                          {row.debitNoteNumber ? (
                            <div className="inline-flex items-center gap-2">
                              <div className="text-right">
                                <span className="block font-extrabold text-rose-400">
                                  −{formatRupees(row.debitNoteAmount)}
                                </span>
                                <span className="block font-mono text-[10px] font-bold text-rose-300">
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
                            <span className="text-neutral-500">—</span>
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

      {/* Recent Payout Settlement History */}
      {payouts.length > 0 && (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-neutral-800">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-sky-400" />
              <span>Settlement History ({payouts.length})</span>
            </h3>
          </div>
          {/* Mobile Cards (< 768px) */}
          <div className="block md:hidden divide-y divide-neutral-800/80">
            {payouts.map((p) => (
              <div key={p.id} className="p-4 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-white font-bold truncate">
                      [{p.vendorCode}] {p.vendorName}
                    </p>
                    <p className="text-[11px] text-neutral-400 font-mono mt-0.5">
                      {p.payoutDate}
                    </p>
                  </div>
                  <span className="font-extrabold text-sm text-emerald-400 tabular-nums shrink-0">
                    {formatRupees(p.amount)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-200 text-[11px] font-bold">
                    {p.paymentMode}
                  </span>
                  <span className="font-mono text-[11px] text-sky-300 break-all">
                    UTR: {p.transactionRef || '—'}
                  </span>
                </div>
                {p.notes && (
                  <p className="text-[11px] text-neutral-400">{p.notes}</p>
                )}
              </div>
            ))}
          </div>

          {/* Desktop Table (>= 768px) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="bg-neutral-950/70 border-b border-neutral-800 text-[11px] uppercase tracking-wider text-neutral-400">
                  <th className="px-4 py-2.5 font-bold">Date</th>
                  <th className="px-3 py-2.5 font-bold">Vendor</th>
                  <th className="px-3 py-2.5 font-bold">Mode</th>
                  <th className="px-3 py-2.5 font-bold">UTR / Reference</th>
                  <th className="px-3 py-2.5 font-bold">Notes</th>
                  <th className="px-4 py-2.5 font-bold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/80 text-xs">
                {payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 text-neutral-300 font-mono">
                      {p.payoutDate}
                    </td>
                    <td className="px-3 py-2.5 text-white font-bold">
                      [{p.vendorCode}] {p.vendorName}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-200 text-[11px] font-bold">
                        {p.paymentMode}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-sky-300">
                      {p.transactionRef || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-400">
                      {p.notes || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-extrabold text-emerald-400 tabular-nums">
                      {formatRupees(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record Payout Modal */}
      {payoutTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 md:p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl">
            <div className="px-4 md:px-5 py-4 border-b border-neutral-800 flex items-center justify-between sticky top-0 bg-neutral-900 z-10">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Record Vendor Payout Settlement
                </h3>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  [{payoutTarget.vendor.vendorCode}]{' '}
                  {payoutTarget.vendor.shopName} · Balance Due:{' '}
                  <strong className="text-amber-400">
                    {formatRupees(payoutTarget.balanceDue)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayoutTarget(null)}
                className="w-8 h-8 rounded-lg bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleRecordPayoutSubmit}
              className="p-4 md:p-5 space-y-3.5"
            >
              {/* Read-Only Vendor Bank Details for Direct Payout Transfer */}
              {(() => {
                const v = payoutTarget.vendor;
                const hasBank = Boolean(
                  v.bankAccountHolder ||
                    v.bankName ||
                    v.bankAccountNumber ||
                    v.bankIfsc ||
                    v.bankBranch ||
                    v.bankUpiId
                );
                return (
                  <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-3 text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-400 inline-flex items-center gap-1.5">
                        <Landmark className="w-3.5 h-3.5" />
                        <span>Vendor Bank &amp; UPI Details</span>
                      </span>
                      {hasBank && (
                        <button
                          type="button"
                          onClick={() => {
                            const lines = [
                              `Vendor: [${v.vendorCode}] ${v.shopName}`,
                              v.bankAccountHolder
                                ? `Account Holder: ${v.bankAccountHolder}`
                                : '',
                              v.bankName ? `Bank: ${v.bankName}` : '',
                              v.bankAccountNumber
                                ? `Account No: ${v.bankAccountNumber}`
                                : '',
                              v.bankIfsc ? `IFSC: ${v.bankIfsc}` : '',
                              v.bankBranch ? `Branch: ${v.bankBranch}` : '',
                              v.bankUpiId ? `UPI ID: ${v.bankUpiId}` : '',
                            ].filter(Boolean);
                            navigator.clipboard
                              ?.writeText(lines.join('\n'))
                              .then(() =>
                                onShowToast(
                                  `Copied bank details for [${v.vendorCode}] ${v.shopName}`,
                                  'success'
                                )
                              )
                              .catch(() =>
                                onShowToast(
                                  'Could not copy bank details.',
                                  'error'
                                )
                              );
                          }}
                          className="px-2 py-0.5 rounded-md bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-800/60 text-emerald-300 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </button>
                      )}
                    </div>
                    {hasBank ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-neutral-300">
                        {v.bankAccountHolder && (
                          <p className="truncate">
                            <span className="text-neutral-500">Holder: </span>
                            <span className="font-semibold text-white">
                              {v.bankAccountHolder}
                            </span>
                          </p>
                        )}
                        {v.bankName && (
                          <p className="truncate">
                            <span className="text-neutral-500">Bank: </span>
                            <span className="font-semibold text-white">
                              {v.bankName}
                            </span>
                          </p>
                        )}
                        {v.bankAccountNumber && (
                          <p className="truncate font-mono">
                            <span className="text-neutral-500 font-sans">
                              A/C:{' '}
                            </span>
                            <span className="text-amber-300 font-bold">
                              {v.bankAccountNumber}
                            </span>
                          </p>
                        )}
                        {v.bankIfsc && (
                          <p className="truncate font-mono">
                            <span className="text-neutral-500 font-sans">
                              IFSC:{' '}
                            </span>
                            <span className="text-white font-bold">
                              {v.bankIfsc}
                            </span>
                          </p>
                        )}
                        {v.bankBranch && (
                          <p className="truncate">
                            <span className="text-neutral-500">Branch: </span>
                            <span>{v.bankBranch}</span>
                          </p>
                        )}
                        {v.bankUpiId && (
                          <p className="truncate font-mono">
                            <span className="text-neutral-500 font-sans">
                              UPI:{' '}
                            </span>
                            <span className="text-sky-300 font-semibold">
                              {v.bankUpiId}
                            </span>
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-neutral-500 italic">
                        Vendor has not added bank details yet.
                      </p>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Payout Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                    placeholder="e.g. 12500"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-sm font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Payment Mode *
                  </label>
                  <select
                    value={payoutMode}
                    onChange={(e) =>
                      setPayoutMode(e.target.value as VendorPayoutMode)
                    }
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-bold text-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Transaction / UTR ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={payoutRef}
                    onChange={(e) => setPayoutRef(e.target.value)}
                    placeholder="UTR / Ref Number"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Settlement Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={payoutDate}
                    onChange={(e) => setPayoutDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Notes (Optional — e.g. TDS u/s 194-O adjusted)
                </label>
                <textarea
                  rows={2}
                  value={payoutNotes}
                  onChange={(e) => setPayoutNotes(e.target.value)}
                  placeholder="Weekly B2B settlement batch (TDS u/s 194-O adjusted)..."
                  className="w-full p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPayoutTarget(null)}
                  className="h-10 px-4 rounded-xl bg-neutral-800 text-xs font-semibold text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPayout}
                  className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  {submittingPayout ? 'Saving...' : 'Confirm Settlement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
