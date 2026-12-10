import React, { useMemo } from 'react';
import {
  BadgeIndianRupee,
  CheckCircle2,
  CreditCard,
  Percent,
  TrendingUp,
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
} from '../services/commissionService';
import { formatRupees } from '../services/storeService';

interface VendorEarningsTabProps {
  activeVendor: Vendor;
  orders: Order[];
  products: Product[];
  payouts: VendorPayout[];
  settings: StoreSettings;
}

export const VendorEarningsTab: React.FC<VendorEarningsTabProps> = ({
  activeVendor,
  orders,
  products,
  payouts,
  settings,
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
      effectiveCommissionRate:
        activeVendor.customCommissionPercent ??
        settings.defaultCommissionPercent ??
        10,
      rateSource: 'global' as const,
      totalOrdersCount: 0,
      deliveredOrdersCount: 0,
      rtoOrCancelledCount: 0,
      grossSales: 0,
      adminCommission: 0,
      netPayable: 0,
      paidAmount: 0,
      balanceDue: 0,
    };

    const filteredOrders = orderRows.filter(
      (r) => r.vendorId === activeVendor.id || r.vendorId === activeVendor.vendorId
    );
    const filteredPayouts = payouts.filter(
      (p) => p.vendorId === activeVendor.id || p.vendorId === activeVendor.vendorId
    );

    return {
      myLedger: mine,
      myOrderRows: filteredOrders,
      myPayouts: filteredPayouts,
    };
  }, [activeVendor, orders, payouts, products, settings]);

  return (
    <div className="space-y-5">
      {/* Active Commission Banner (Read-Only) */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-xs font-black">
              {activeVendor.vendorCode}
            </span>
            <h2 className="text-sm sm:text-base font-extrabold">
              Earnings, Commission &amp; Settlement Ledger
            </h2>
          </div>
          <p className="text-xs text-slate-300 mt-1">
            All figures reflect only your store&apos;s orders and settlements.
            Cancelled &amp; RTO orders are automatically excluded (₹0).
          </p>
        </div>

        <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-left sm:text-right shrink-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
            Active Platform Commission
          </p>
          <p className="text-xl font-black text-white tabular-nums">
            {myLedger.effectiveCommissionRate}%
          </p>
        </div>
      </div>

      {/* 5 KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-neutral-200 rounded-2xl p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-500">
              Total Sales
            </span>
            <TrendingUp className="w-4 h-4 text-sky-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-extrabold text-neutral-950 tabular-nums">
            {formatRupees(myLedger.grossSales)}
          </p>
          <p className="text-[10px] text-neutral-500 mt-0.5">
            {myLedger.deliveredOrdersCount} Delivered
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-500">
              Commission Deducted
            </span>
            <Percent className="w-4 h-4 text-[#E85D1A]" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-extrabold text-[#E85D1A] tabular-nums">
            {formatRupees(myLedger.adminCommission)}
          </p>
          <p className="text-[10px] text-neutral-500 mt-0.5">
            Platform fee
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-500">
              Net Earnings
            </span>
            <BadgeIndianRupee className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-extrabold text-neutral-950 tabular-nums">
            {formatRupees(myLedger.netPayable)}
          </p>
          <p className="text-[10px] text-neutral-500 mt-0.5">
            Total payable to you
          </p>
        </div>

        <div className="bg-white border border-amber-200 bg-amber-50/40 rounded-2xl p-3.5">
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
            Balance due
          </p>
        </div>

        <div className="bg-white border border-emerald-200 bg-emerald-50/40 rounded-2xl p-3.5 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-800">
              Received Payout
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums">
            {formatRupees(myLedger.paidAmount)}
          </p>
          <p className="text-[10px] text-emerald-700/80 mt-0.5">
            {myPayouts.length} settled
          </p>
        </div>
      </div>

      {/* Order-wise Commission Breakdown */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-neutral-100">
          <h3 className="text-sm font-extrabold text-neutral-950">
            Order-wise Commission &amp; Net Earnings ({myOrderRows.length})
          </h3>
        </div>

        {myOrderRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            No orders recorded yet for your store.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase tracking-wider text-neutral-500">
                  <th className="px-4 py-2.5 font-bold">Sub-Order ID</th>
                  <th className="px-3 py-2.5 font-bold">Customer &amp; Date</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                  <th className="px-3 py-2.5 font-bold text-right">
                    Order Total
                  </th>
                  <th className="px-3 py-2.5 font-bold text-center">Comm. %</th>
                  <th className="px-3 py-2.5 font-bold text-right">
                    Platform Fee
                  </th>
                  <th className="px-4 py-2.5 font-bold text-right">
                    Your Net Earning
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
                      <td className="px-3 py-3">
                        <p className="font-semibold text-neutral-900">
                          {row.customerName}
                        </p>
                        <p className="text-[11px] text-neutral-500">
                          {new Date(row.createdAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                            rto
                              ? 'bg-orange-100 text-orange-800 border border-orange-300'
                              : row.isZeroed
                              ? 'bg-rose-100 text-rose-700 border border-rose-200'
                              : row.subOrderStatus === 'Delivered'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {row.subOrderStatus}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-neutral-800 tabular-nums">
                        {formatRupees(row.grossAmount)}
                      </td>
                      <td className="px-3 py-3 text-center font-bold text-neutral-600 tabular-nums">
                        {row.commissionRate}%
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums">
                        {row.isZeroed ? (
                          <span className="text-neutral-400">₹0</span>
                        ) : (
                          <span className="text-[#E85D1A]">
                            -{formatRupees(row.adminCommissionAmount)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold tabular-nums">
                        {row.isZeroed ? (
                          <span className="text-neutral-400">₹0 (Void)</span>
                        ) : (
                          <span className="text-emerald-700">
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
            <table className="w-full text-left border-collapse min-w-[580px]">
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
    </div>
  );
};
