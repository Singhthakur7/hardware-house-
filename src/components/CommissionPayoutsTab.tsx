import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeIndianRupee,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  IndianRupee,
  Percent,
  Save,
  SlidersHorizontal,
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
  VendorLedgerRow,
} from '../services/commissionService';
import { formatRupees } from '../services/storeService';

interface CommissionPayoutsTabProps {
  vendors: Vendor[];
  orders: Order[];
  products: Product[];
  categories: Category[];
  payouts: VendorPayout[];
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => Promise<void>;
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
  categories,
  payouts,
  settings,
  onSaveSettings,
  onRecordPayout,
  onShowToast,
}) => {
  // Global & Category Commission Controls
  const [globalRateInput, setGlobalRateInput] = useState(
    String(settings.defaultCommissionPercent ?? 10)
  );
  const [catRatesInput, setCatRatesInput] = useState<Record<string, string>>(
    () => {
      const init: Record<string, string> = {};
      const existing = settings.categoryCommissions || {};
      categories.forEach((c) => {
        init[c.id] =
          typeof existing[c.id] === 'number' ? String(existing[c.id]) : '';
      });
      return init;
    }
  );
  const [savingRates, setSavingRates] = useState(false);

  useEffect(() => {
    setGlobalRateInput(String(settings.defaultCommissionPercent ?? 10));
    const nextCatRates: Record<string, string> = {};
    const existing = settings.categoryCommissions || {};
    categories.forEach((c) => {
      nextCatRates[c.id] =
        typeof existing[c.id] === 'number' ? String(existing[c.id]) : '';
    });
    setCatRatesInput(nextCatRates);
  }, [
    settings.defaultCommissionPercent,
    settings.categoryCommissions,
    categories,
  ]);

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
      const rowDate = new Date(row.createdAt).toISOString().slice(0, 10);
      if (dateFrom && rowDate < dateFrom) return false;
      if (dateTo && rowDate > dateTo) return false;
      return true;
    });
  }, [orderRows, vendorFilter, dateFrom, dateTo]);

  const handleSaveCommissionSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedGlobal = Math.max(
      0,
      Math.min(80, Number(globalRateInput) || 0)
    );
    const nextCategoryCommissions: Record<string, number> = {};
    Object.entries(catRatesInput).forEach(([catId, val]) => {
      const trimmed = val.trim();
      if (!trimmed) return;
      const num = Number(trimmed);
      if (!Number.isNaN(num) && num >= 0 && num <= 80) {
        nextCategoryCommissions[catId] = num;
      }
    });

    setSavingRates(true);
    try {
      await onSaveSettings({
        ...settings,
        defaultCommissionPercent: parsedGlobal,
        categoryCommissions: nextCategoryCommissions,
      });
      onShowToast(
        `Commission rates updated (Global Default: ${parsedGlobal}%)`,
        'success'
      );
    } catch {
      onShowToast('Could not save commission settings.', 'error');
    } finally {
      setSavingRates(false);
    }
  };

  const openPayoutModal = (row: VendorLedgerRow) => {
    setPayoutTarget(row);
    setPayoutAmount(row.balanceDue > 0 ? String(row.balanceDue) : '');
    setPayoutMode('UPI');
    setPayoutRef('');
    setPayoutDate(new Date().toISOString().slice(0, 10));
    setPayoutNotes('');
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
      {/* Top 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-400">
              Total Gross Sales
            </span>
            <TrendingUp className="w-4 h-4 text-sky-400" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-extrabold text-white tabular-nums">
            {formatRupees(summary.totalGrossSales)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">
            {summary.deliveredSubOrdersCount} Delivered · Excludes RTO &amp;
            Cancelled
          </p>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-400">
              Platform Commission Earned
            </span>
            <Percent className="w-4 h-4 text-[#E85D1A]" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-extrabold text-[#E85D1A] tabular-nums">
            {formatRupees(summary.totalPlatformCommission)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">
            Auto-calculated per split vendor order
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
            Net Payable: {formatRupees(summary.totalNetVendorPayable)}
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
      </div>

      {/* Global & Category Commission Settings Card */}
      <form
        onSubmit={handleSaveCommissionSettings}
        className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#E85D1A]" />
              <span>Global &amp; Category Commission Settings</span>
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Priority Rule:{' '}
              <strong className="text-neutral-200">
                Vendor-Specific %
              </strong>{' '}
              (if set on vendor) &rarr;{' '}
              <strong className="text-neutral-200">Category Override %</strong>{' '}
              &rarr;{' '}
              <strong className="text-neutral-200">Global Default %</strong>.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingRates}
            className="h-9 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingRates ? 'Saving...' : 'Save Commission Rules'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-neutral-950 border border-[#E85D1A]/40 rounded-xl p-3">
            <label className="block text-[11px] font-bold text-[#E85D1A] mb-1">
              Global Platform Default (%)
            </label>
            <div className="relative">
              <input
                type="number"
                min={0}
                max={80}
                step="0.1"
                required
                value={globalRateInput}
                onChange={(e) => setGlobalRateInput(e.target.value)}
                className="w-full h-9 pl-3 pr-8 rounded-lg bg-neutral-900 border border-neutral-700 text-sm font-extrabold text-white"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-neutral-400">
                %
              </span>
            </div>
          </div>

          {categories.map((cat) => (
            <div
              key={cat.id}
              className="bg-neutral-950 border border-neutral-800 rounded-xl p-3"
            >
              <label className="block text-[11px] font-semibold text-neutral-300 mb-1 truncate">
                {cat.name} (Optional %)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={80}
                  step="0.1"
                  value={catRatesInput[cat.id] ?? ''}
                  onChange={(e) =>
                    setCatRatesInput((prev) => ({
                      ...prev,
                      [cat.id]: e.target.value,
                    }))
                  }
                  placeholder={`Default (${globalRateInput || 10}%)`}
                  className="w-full h-9 pl-3 pr-8 rounded-lg bg-neutral-900 border border-neutral-800 text-xs text-white placeholder:text-neutral-600"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-neutral-500">
                  %
                </span>
              </div>
            </div>
          ))}
        </div>
      </form>

      {/* Vendor Settlement Table */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-400" />
              <span>Vendor Settlement &amp; Payout Ledger</span>
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Track net payable earnings per vendor and settle balances with UTR /
              reference proof.
            </p>
          </div>
        </div>

        {ledgerRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-400">
            No vendors registered yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-neutral-950/70 border-b border-neutral-800 text-[11px] uppercase tracking-wider text-neutral-400">
                  <th className="px-4 py-3 font-bold">Vendor</th>
                  <th className="px-3 py-3 font-bold">Commission %</th>
                  <th className="px-3 py-3 font-bold text-center">Delivered</th>
                  <th className="px-3 py-3 font-bold text-right">Gross Sales</th>
                  <th className="px-3 py-3 font-bold text-right">
                    Admin Comm.
                  </th>
                  <th className="px-3 py-3 font-bold text-right">
                    Net Payable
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
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="px-2 py-0.5 rounded-md bg-orange-950/80 border border-orange-800/60 text-orange-300 font-bold tabular-nums">
                        {row.effectiveCommissionRate}%
                      </span>
                      <span className="block text-[10px] text-neutral-500 mt-0.5 capitalize">
                        {row.rateSource === 'vendor'
                          ? 'Vendor rate'
                          : 'Global default'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="font-extrabold text-white tabular-nums">
                        {row.deliveredOrdersCount}
                      </span>
                      <span className="block text-[10px] text-neutral-500">
                        of {row.totalOrdersCount}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-neutral-200 tabular-nums">
                      {formatRupees(row.grossSales)}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-[#E85D1A] tabular-nums">
                      {formatRupees(row.adminCommission)}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-white tabular-nums">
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
        )}
      </div>

      {/* Order-wise Commission Breakdown Table */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-neutral-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <BadgeIndianRupee className="w-4 h-4 text-emerald-400" />
              <span>Order-wise Commission Breakdown</span>
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Cancelled &amp; RTO orders are automatically zeroed (₹0) so
              earnings and payouts stay accurate.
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
            No matching order commission records for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-neutral-950/70 border-b border-neutral-800 text-[11px] uppercase tracking-wider text-neutral-400">
                  <th className="px-4 py-3 font-bold">Order / Sub-Order</th>
                  <th className="px-3 py-3 font-bold">Vendor</th>
                  <th className="px-3 py-3 font-bold">Status</th>
                  <th className="px-3 py-3 font-bold text-right">Order Total</th>
                  <th className="px-3 py-3 font-bold text-center">Rate</th>
                  <th className="px-3 py-3 font-bold text-right">
                    Admin Comm.
                  </th>
                  <th className="px-4 py-3 font-bold text-right">
                    Vendor Payout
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
                          {new Date(row.createdAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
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
                              : row.isZeroed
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
                        {formatRupees(row.grossAmount)}
                      </td>
                      <td className="px-3 py-3 text-center font-bold text-neutral-300 tabular-nums">
                        {row.commissionRate}%
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums">
                        {row.isZeroed ? (
                          <span className="text-neutral-500">₹0 (Void)</span>
                        ) : (
                          <span className="text-[#E85D1A]">
                            {formatRupees(row.adminCommissionAmount)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold tabular-nums">
                        {row.isZeroed ? (
                          <span className="text-neutral-500">₹0 (Void)</span>
                        ) : (
                          <span className="text-emerald-400">
                            {formatRupees(row.vendorNetPayout)}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
          <div className="overflow-x-auto">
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
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between">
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
                className="w-8 h-8 rounded-lg bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecordPayoutSubmit} className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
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

              <div className="grid grid-cols-2 gap-3">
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
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={payoutNotes}
                  onChange={(e) => setPayoutNotes(e.target.value)}
                  placeholder="Weekly B2B settlement batch..."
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
