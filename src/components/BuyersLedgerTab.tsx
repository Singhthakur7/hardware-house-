import React, { useMemo, useState } from 'react';
import {
  Building2,
  Download,
  Eye,
  FileText,
  MapPin,
  Phone,
  Receipt,
  Search,
  Users,
  X,
} from 'lucide-react';
import { Order, StoreSettings, VendorSubOrder } from '../types/store';
import { formatRupees } from '../services/storeService';
import {
  ensureSubOrderInvoiceSnapshot,
  generateInvoicePDF,
  generateOcnPDF,
} from '../services/invoiceService';
import { roundCurrency } from '../services/commissionService';

interface BuyersLedgerTabProps {
  orders: Order[];
  settings: StoreSettings;
  onViewOrder?: (subOrderId: string, masterOrderId: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface BuyerSubOrderLedgerItem {
  masterOrder: Order;
  subOrder: VendorSubOrder;
  splitIdx: number;
  buyerInvoiceNo: string;
  ocnNumber: string;
  debitNoteNumber: string;
  createdAt: string;
  isCancelled: boolean;
  refundableAdvance: number;
}

interface BuyerAggregate {
  key: string;
  buyerName: string;
  shopName: string;
  phone: string;
  gstin: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  totalOrders: number;
  totalOrderValue: number;
  totalBilledAmount: number;
  totalAdvancePaid: number;
  totalCodBalance: number;
  totalCancelledRefundableAdvance: number;
  ocnCount: number;
  invoiceCount: number;
  lastOrderAt: string;
  orders: Order[];
  subEntries: BuyerSubOrderLedgerItem[];
  searchIndex: string;
}

function normalizePhoneKey(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function parseAddressParts(
  addressRaw: string,
  pincodeRaw?: string
): { city: string; state: string; pincode: string } {
  const addr = String(addressRaw || '').trim();
  const pinMatch = addr.match(/\b([1-9]\d{5})\b/);
  const pincode = String(pincodeRaw || pinMatch?.[1] || '').trim();
  const cleaned = addr
    .replace(/\bPIN\s*[:\-]?\s*\d{6}\b/gi, '')
    .replace(/\b[1-9]\d{5}\b/g, '')
    .trim();
  const segments = cleaned
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const state = segments.length >= 1 ? segments[segments.length - 1] : '';
  const city = segments.length >= 2 ? segments[segments.length - 2] : '';
  return { city, state, pincode };
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export const BuyersLedgerTab: React.FC<BuyersLedgerTabProps> = ({
  orders,
  settings,
  onViewOrder,
  onShowToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBuyerKey, setSelectedBuyerKey] = useState<string | null>(null);

  const buyers = useMemo<BuyerAggregate[]>(() => {
    const map = new Map<string, BuyerAggregate>();

    // Sort newest first so latest profile/address/GSTIN naturally takes precedence
    const sortedOrders = [...orders].sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() -
        new Date(a.createdAt || 0).getTime()
    );

    sortedOrders.forEach((order) => {
      const rawPhone = String(
        order.customerPhone || order.phone || order.mobile || ''
      ).trim();
      const phoneKey = normalizePhoneKey(rawPhone);
      const fallbackKey = (
        order.customerShopName ||
        order.customerName ||
        order.id
      )
        .trim()
        .toLowerCase();
      const key = phoneKey || `name:${fallbackKey}`;

      const rawAddress = String(
        order.customerAddress || order.address || ''
      ).trim();
      const { city, state, pincode } = parseAddressParts(
        rawAddress,
        order.customerPincode
      );

      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          buyerName: String(order.customerName || 'Valued Buyer').trim(),
          shopName: String(order.customerShopName || '').trim(),
          phone: rawPhone,
          gstin: String(order.buyerGstin || '').trim().toUpperCase(),
          address: rawAddress,
          city,
          state,
          pincode,
          totalOrders: 0,
          totalOrderValue: 0,
          totalBilledAmount: 0,
          totalAdvancePaid: 0,
          totalCodBalance: 0,
          totalCancelledRefundableAdvance: 0,
          ocnCount: 0,
          invoiceCount: 0,
          lastOrderAt: order.createdAt,
          orders: [],
          subEntries: [],
          searchIndex: '',
        };
        map.set(key, entry);
      } else {
        if (!entry.shopName && order.customerShopName) {
          entry.shopName = order.customerShopName.trim();
        }
        if (!entry.gstin && order.buyerGstin) {
          entry.gstin = order.buyerGstin.trim().toUpperCase();
        }
        if (!entry.address && rawAddress) {
          entry.address = rawAddress;
          entry.city = city;
          entry.state = state;
          entry.pincode = pincode;
        }
      }

      entry.orders.push(order);
      entry.totalOrders += 1;

      const subs = order.subOrders || [];
      const orderGrand = Number(order.grandTotal || order.total || 0);
      const orderAdv = Number(order.advancePayableNow || 0);
      const orderCod = Number(order.remainingCodBalance || 0);
      const isWholeOrderCancelled =
        order.status === 'Cancelled' || order.orderStatus === 'Cancelled';

      entry.totalOrderValue = roundCurrency(entry.totalOrderValue + orderGrand);
      entry.totalAdvancePaid = roundCurrency(entry.totalAdvancePaid + orderAdv);

      if (!isWholeOrderCancelled) {
        entry.totalCodBalance = roundCurrency(entry.totalCodBalance + orderCod);
      }

      if (subs.length > 0) {
        subs.forEach((sub, idx) => {
          const isPendingUnconfirmed =
            !sub.stockConfirmed && (sub.status === 'New Order' || !sub.status);
          const buyerInv = isPendingUnconfirmed
            ? ''
            : String(
                sub.buyerInvoiceNo ||
                  sub.invoiceNumber ||
                  sub.invoiceSnapshot?.buyerInvoiceNo ||
                  sub.invoiceSnapshot?.invoiceNumber ||
                  ''
              ).trim();
          const ocnNo = String(
            sub.ocnNumber ||
              (sub.invoiceSnapshot as { ocnNumber?: string } | undefined)
                ?.ocnNumber ||
              ''
          ).trim();
          const dnNo = String(
            sub.debitNoteNumber ||
              (sub.invoiceSnapshot as { debitNoteNumber?: string } | undefined)
                ?.debitNoteNumber ||
              ''
          ).trim();
          const isSubCancelled =
            sub.status === 'Cancelled' || isWholeOrderCancelled;

          if (buyerInv) {
            entry!.invoiceCount += 1;
            if (!isSubCancelled) {
              entry!.totalBilledAmount = roundCurrency(
                entry!.totalBilledAmount + Number(sub.grandTotal || 0)
              );
            }
          }
          if (ocnNo) {
            entry!.ocnCount += 1;
          }

          let refundableAdvance = 0;
          if (isSubCancelled) {
            refundableAdvance = Number(sub.advanceAllocated || 0);
            if (refundableAdvance === 0 && subs.length === 1 && orderAdv > 0) {
              refundableAdvance = orderAdv;
            }
            entry!.totalCancelledRefundableAdvance = roundCurrency(
              entry!.totalCancelledRefundableAdvance + refundableAdvance
            );
          }

          entry!.subEntries.push({
            masterOrder: order,
            subOrder: sub,
            splitIdx: idx + 1,
            buyerInvoiceNo: buyerInv,
            ocnNumber: ocnNo,
            debitNoteNumber: dnNo,
            createdAt: sub.createdAt || order.createdAt,
            isCancelled: isSubCancelled,
            refundableAdvance,
          });
        });
      } else if (isWholeOrderCancelled && orderAdv > 0) {
        entry.totalCancelledRefundableAdvance = roundCurrency(
          entry.totalCancelledRefundableAdvance + orderAdv
        );
      }
    });

    return Array.from(map.values())
      .map((b) => {
        const orderIds = b.orders.map((o) => o.id).join(' ');
        const subIds = b.subEntries
          .map(
            (s) =>
              `${s.subOrder.subOrderId} ${s.buyerInvoiceNo} ${s.ocnNumber} ${s.debitNoteNumber}`
          )
          .join(' ');
        return {
          ...b,
          searchIndex: `${b.buyerName} ${b.shopName} ${b.phone} ${normalizePhoneKey(
            b.phone
          )} ${b.gstin} ${b.address} ${b.city} ${b.state} ${b.pincode} ${orderIds} ${subIds}`.toLowerCase(),
        };
      })
      .sort(
        (a, b) =>
          new Date(b.lastOrderAt || 0).getTime() -
          new Date(a.lastOrderAt || 0).getTime()
      );
  }, [orders]);

  const filteredBuyers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return buyers;
    const qDigits = q.replace(/\D/g, '');
    return buyers.filter((b) => {
      if (b.searchIndex.includes(q)) return true;
      if (qDigits.length >= 3 && normalizePhoneKey(b.phone).includes(qDigits)) {
        return true;
      }
      return false;
    });
  }, [buyers, searchQuery]);

  const selectedBuyer = useMemo(
    () => buyers.find((b) => b.key === selectedBuyerKey) || null,
    [buyers, selectedBuyerKey]
  );

  const summaryStats = useMemo(() => {
    return filteredBuyers.reduce(
      (acc, b) => ({
        buyersCount: acc.buyersCount + 1,
        ordersCount: acc.ordersCount + b.totalOrders,
        totalOrderValue: roundCurrency(acc.totalOrderValue + b.totalOrderValue),
        totalAdvancePaid: roundCurrency(
          acc.totalAdvancePaid + b.totalAdvancePaid
        ),
        totalRefundableOcn: roundCurrency(
          acc.totalRefundableOcn + b.totalCancelledRefundableAdvance
        ),
      }),
      {
        buyersCount: 0,
        ordersCount: 0,
        totalOrderValue: 0,
        totalAdvancePaid: 0,
        totalRefundableOcn: 0,
      }
    );
  }, [filteredBuyers]);

  const handleExportBuyersCsv = () => {
    if (filteredBuyers.length === 0) {
      onShowToast('No buyer records available to export.', 'info');
      return;
    }
    const esc = (v: unknown) => {
      const s = String(v ?? '').replace(/\r?\n/g, ' ').trim();
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Buyer Name',
      'Shop Name',
      'Phone',
      'GSTIN',
      'Address',
      'City',
      'State',
      'Pincode',
      'Total Orders',
      'Total Billed Amount',
      'Total Advance Paid',
      'Pending COD Balance',
      'Cancelled / Refundable Advance (OCN)',
    ];
    const rows = [
      headers.map(esc).join(','),
      ...filteredBuyers.map((b) =>
        [
          b.buyerName,
          b.shopName,
          b.phone,
          b.gstin,
          b.address,
          b.city,
          b.state,
          b.pincode,
          b.totalOrders,
          b.totalBilledAmount.toFixed(2),
          b.totalAdvancePaid.toFixed(2),
          b.totalCodBalance.toFixed(2),
          b.totalCancelledRefundableAdvance.toFixed(2),
        ]
          .map(esc)
          .join(',')
      ),
    ];
    const bom = '\uFEFF';
    const blob = new Blob([bom + rows.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HardwareHouse-Buyers-Ledger-Tally-${toIsoDate(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onShowToast(
      `Exported ${filteredBuyers.length} buyer ledger(s) as Tally-ready CSV!`,
      'success'
    );
  };

  return (
    <div className="space-y-4">
      {/* Header + Financial KPIs */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#E85D1A]" />
              <span>Buyer Directory, Instant Lookup &amp; Tally Ledger</span>
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Search any buyer by phone number, shop name, GSTIN, Order ID,
              Invoice No, or OCN No. Click any buyer to view full ledger &amp;
              download PDFs.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportBuyersCsv}
            className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Buyers &amp; Ledger (CSV for Tally)</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 tabular-nums">
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2">
            <span className="text-[10px] text-neutral-400 font-bold uppercase block">
              Buyers Matched
            </span>
            <span className="text-sm font-black text-white">
              {summaryStats.buyersCount}
            </span>
          </div>
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2">
            <span className="text-[10px] text-neutral-400 font-bold uppercase block">
              Total Orders
            </span>
            <span className="text-sm font-black text-sky-400">
              {summaryStats.ordersCount}
            </span>
          </div>
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2">
            <span className="text-[10px] text-neutral-400 font-bold uppercase block">
              Total Order Value
            </span>
            <span className="text-sm font-black text-white">
              {formatRupees(summaryStats.totalOrderValue)}
            </span>
          </div>
          <div className="bg-emerald-950/40 border border-emerald-800/50 rounded-xl px-3 py-2">
            <span className="text-[10px] text-emerald-300 font-bold uppercase block">
              Advance Paid Online
            </span>
            <span className="text-sm font-black text-emerald-400">
              {formatRupees(summaryStats.totalAdvancePaid)}
            </span>
          </div>
          <div className="bg-amber-950/40 border border-amber-800/50 rounded-xl px-3 py-2">
            <span className="text-[10px] text-amber-300 font-bold uppercase block">
              Refundable Adv (OCN)
            </span>
            <span className="text-sm font-black text-amber-400">
              {formatRupees(summaryStats.totalRefundableOcn)}
            </span>
          </div>
        </div>

        {/* Instant Universal Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Instant Search: Phone Number, Buyer Name, Shop Name, GSTIN, Order ID (OD0001), Invoice No (HH/2627/...), or OCN No (OCN/2627/...)..."
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-neutral-950 border border-neutral-800 text-xs sm:text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#E85D1A]"
          />
        </div>
      </div>

      {/* Buyers List */}
      {filteredBuyers.length === 0 ? (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-neutral-600 mx-auto" />
          <p className="text-xs font-bold text-neutral-400">
            No buyers matched &ldquo;{searchQuery}&rdquo;.
          </p>
        </div>
      ) : (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
          {/* Mobile Cards */}
          <div className="block md:hidden divide-y divide-neutral-800">
            {filteredBuyers.map((buyer) => (
              <div
                key={buyer.key}
                onClick={() => setSelectedBuyerKey(buyer.key)}
                className="p-3.5 space-y-2 hover:bg-neutral-800/40 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white truncate">
                      {buyer.shopName || buyer.buyerName}
                    </p>
                    {buyer.shopName &&
                      buyer.shopName.toLowerCase() !==
                        buyer.buyerName.toLowerCase() && (
                        <p className="text-[11px] text-neutral-400 truncate">
                          {buyer.buyerName}
                        </p>
                      )}
                    <p className="text-[11px] font-mono text-[#E85D1A] font-bold mt-0.5">
                      {buyer.phone || 'No Phone'}
                      {buyer.gstin ? ` · GSTIN: ${buyer.gstin}` : ''}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-200 text-[10px] font-bold shrink-0">
                    {buyer.totalOrders} order{buyer.totalOrders === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] bg-neutral-950 border border-neutral-800 rounded-xl p-2 tabular-nums">
                  <div>
                    <span className="text-[9.5px] text-neutral-500 block">
                      Order Value
                    </span>
                    <span className="font-bold text-white">
                      {formatRupees(buyer.totalOrderValue)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9.5px] text-neutral-500 block">
                      Adv. Paid
                    </span>
                    <span className="font-bold text-emerald-400">
                      {formatRupees(buyer.totalAdvancePaid)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[9.5px] text-neutral-500 block">
                      COD Bal.
                    </span>
                    <span className="font-bold text-sky-400">
                      {formatRupees(buyer.totalCodBalance)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="bg-neutral-950/70 border-b border-neutral-800 text-[11px] uppercase tracking-wider text-neutral-400">
                  <th className="px-4 py-3 font-bold">Buyer / Shop</th>
                  <th className="px-3 py-3 font-bold">Phone &amp; GSTIN</th>
                  <th className="px-3 py-3 font-bold">Location</th>
                  <th className="px-3 py-3 font-bold text-center">Orders</th>
                  <th className="px-3 py-3 font-bold text-right">Order Value</th>
                  <th className="px-3 py-3 font-bold text-right">Advance Paid</th>
                  <th className="px-3 py-3 font-bold text-right">COD Balance</th>
                  <th className="px-3 py-3 font-bold text-right">
                    Refundable (OCN)
                  </th>
                  <th className="px-4 py-3 font-bold text-right">Ledger</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/80 text-xs">
                {filteredBuyers.map((buyer) => (
                  <tr
                    key={buyer.key}
                    onClick={() => setSelectedBuyerKey(buyer.key)}
                    className="hover:bg-neutral-800/40 cursor-pointer transition"
                  >
                    <td className="px-4 py-3">
                      <p className="font-extrabold text-white">
                        {buyer.shopName || buyer.buyerName}
                      </p>
                      {buyer.shopName &&
                        buyer.shopName.toLowerCase() !==
                          buyer.buyerName.toLowerCase() && (
                          <p className="text-[11px] text-neutral-400">
                            {buyer.buyerName}
                          </p>
                        )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <p className="font-mono font-bold text-[#E85D1A]">
                        {buyer.phone || '—'}
                      </p>
                      {buyer.gstin && (
                        <p className="font-mono text-[10.5px] text-neutral-400">
                          {buyer.gstin}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 max-w-[220px]">
                      <p className="text-neutral-300 truncate">
                        {[buyer.city, buyer.state].filter(Boolean).join(', ') ||
                          buyer.address ||
                          '—'}
                      </p>
                      {buyer.pincode && (
                        <p className="font-mono text-[10.5px] text-neutral-500">
                          PIN: {buyer.pincode}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-neutral-800 text-white font-bold">
                        {buyer.totalOrders}
                      </span>
                      {buyer.ocnCount > 0 && (
                        <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-600/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                          {buyer.ocnCount} OCN
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-white tabular-nums">
                      {formatRupees(buyer.totalOrderValue)}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-emerald-400 tabular-nums">
                      {formatRupees(buyer.totalAdvancePaid)}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-sky-400 tabular-nums">
                      {formatRupees(buyer.totalCodBalance)}
                    </td>
                    <td className="px-3 py-3 text-right font-bold tabular-nums">
                      {buyer.totalCancelledRefundableAdvance > 0 ? (
                        <span className="text-amber-400">
                          {formatRupees(buyer.totalCancelledRefundableAdvance)}
                        </span>
                      ) : (
                        <span className="text-neutral-500">₹0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedBuyerKey(buyer.key);
                        }}
                        className="h-8 px-3 rounded-lg bg-[#E85D1A] hover:bg-[#D45012] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Ledger</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Complete Buyer Ledger Modal / Drawer */}
      {selectedBuyer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-end bg-black/70 backdrop-blur-[1px]"
          onClick={() => setSelectedBuyerKey(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl h-full bg-neutral-950 border-l border-neutral-800 text-neutral-100 flex flex-col shadow-2xl"
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 bg-neutral-900 border-b border-neutral-800 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#E85D1A]">
                  Complete Buyer Ledger
                </span>
                <h3 className="text-base font-black text-white truncate mt-0.5">
                  {selectedBuyer.shopName || selectedBuyer.buyerName}
                </h3>
                {selectedBuyer.shopName &&
                  selectedBuyer.shopName.toLowerCase() !==
                    selectedBuyer.buyerName.toLowerCase() && (
                    <p className="text-xs text-neutral-400">
                      Contact: {selectedBuyer.buyerName}
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedBuyerKey(null)}
                className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-200 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Drawer Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Buyer Profile Card */}
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <span className="inline-flex items-center gap-1.5 font-mono font-bold text-[#E85D1A]">
                    <Phone className="w-3.5 h-3.5" />
                    {selectedBuyer.phone || 'No Phone'}
                  </span>
                  {selectedBuyer.gstin && (
                    <span className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-400">
                      <Building2 className="w-3.5 h-3.5" />
                      GSTIN: {selectedBuyer.gstin}
                    </span>
                  )}
                </div>
                <p className="text-neutral-300 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-neutral-500 shrink-0 mt-0.5" />
                  <span>
                    {selectedBuyer.address || 'No saved address'}
                    {selectedBuyer.pincode &&
                    !selectedBuyer.address.includes(selectedBuyer.pincode)
                      ? ` · PIN: ${selectedBuyer.pincode}`
                      : ''}
                  </span>
                </p>
              </div>

              {/* Financial Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 tabular-nums">
                <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3">
                  <span className="text-[10px] text-neutral-400 font-bold uppercase block">
                    Total Orders
                  </span>
                  <span className="text-base font-black text-white">
                    {selectedBuyer.totalOrders}
                  </span>
                </div>
                <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3">
                  <span className="text-[10px] text-neutral-400 font-bold uppercase block">
                    Total Order Value
                  </span>
                  <span className="text-base font-black text-white">
                    {formatRupees(selectedBuyer.totalOrderValue)}
                  </span>
                </div>
                <div className="bg-emerald-950/40 border border-emerald-800/60 rounded-xl p-3">
                  <span className="text-[10px] text-emerald-300 font-bold uppercase block">
                    Total Advance Paid Online
                  </span>
                  <span className="text-base font-black text-emerald-400">
                    {formatRupees(selectedBuyer.totalAdvancePaid)}
                  </span>
                </div>
                <div className="bg-sky-950/40 border border-sky-800/60 rounded-xl p-3">
                  <span className="text-[10px] text-sky-300 font-bold uppercase block">
                    Total COD Balance
                  </span>
                  <span className="text-base font-black text-sky-400">
                    {formatRupees(selectedBuyer.totalCodBalance)}
                  </span>
                </div>
                <div className="bg-amber-950/40 border border-amber-800/60 rounded-xl p-3 sm:col-span-2">
                  <span className="text-[10px] text-amber-300 font-bold uppercase block">
                    Cancelled / Refundable Advance (OCN)
                  </span>
                  <span className="text-base font-black text-amber-400">
                    {formatRupees(selectedBuyer.totalCancelledRefundableAdvance)}
                  </span>
                </div>
              </div>

              {/* Chronological Orders, Invoices & OCNs */}
              <div className="space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-[#E85D1A]" />
                  <span>
                    Orders, Sub-Orders, Tax Invoices &amp; OCNs (
                    {selectedBuyer.subEntries.length})
                  </span>
                </h4>

                {selectedBuyer.subEntries.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    No sub-order shipments recorded.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedBuyer.subEntries.map((entry) => {
                      const d = new Date(entry.createdAt);
                      const dateStr = Number.isNaN(d.getTime())
                        ? ''
                        : d.toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          });
                      return (
                        <div
                          key={`${entry.masterOrder.id}-${entry.subOrder.subOrderId}`}
                          className="bg-neutral-900 border border-neutral-800 rounded-xl p-3.5 space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-extrabold text-white">
                                  {entry.masterOrder.id}
                                </span>
                                <span className="text-neutral-500">·</span>
                                <span className="font-mono text-[11px] text-neutral-300">
                                  {entry.subOrder.subOrderId}
                                </span>
                                <span className="text-[10.5px] text-neutral-500">
                                  {dateStr}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                {entry.buyerInvoiceNo && (
                                  <span className="px-2 py-0.5 rounded bg-sky-600/20 border border-sky-500/40 text-sky-300 font-mono text-[10.5px] font-bold">
                                    Invoice: {entry.buyerInvoiceNo}
                                  </span>
                                )}
                                {entry.ocnNumber && (
                                  <span className="px-2 py-0.5 rounded bg-amber-600/20 border border-amber-500/40 text-amber-300 font-mono text-[10.5px] font-extrabold">
                                    OCN: {entry.ocnNumber}
                                  </span>
                                )}
                                {entry.debitNoteNumber && (
                                  <span className="px-2 py-0.5 rounded bg-rose-600/20 border border-rose-500/40 text-rose-300 font-mono text-[10.5px] font-extrabold">
                                    CN: {entry.debitNoteNumber}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                entry.isCancelled
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {entry.subOrder.status}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-neutral-800/80">
                            <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums text-neutral-300">
                              <span>
                                Value:{' '}
                                <strong className="text-white">
                                  {formatRupees(
                                    Number(
                                      entry.subOrder.grandTotal ||
                                        entry.masterOrder.grandTotal ||
                                        0
                                    )
                                  )}
                                </strong>
                              </span>
                              <span>
                                Adv Paid:{' '}
                                <strong className="text-emerald-400">
                                  {formatRupees(
                                    Number(entry.subOrder.advanceAllocated || 0)
                                  )}
                                </strong>
                              </span>
                              {entry.isCancelled &&
                                entry.refundableAdvance > 0 && (
                                  <span className="text-amber-300 font-bold">
                                    Refundable:{' '}
                                    {formatRupees(entry.refundableAdvance)}
                                  </span>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {entry.buyerInvoiceNo && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      const snap = ensureSubOrderInvoiceSnapshot(
                                        entry.subOrder,
                                        entry.masterOrder,
                                        settings,
                                        entry.splitIdx
                                      );
                                      await generateInvoicePDF(snap);
                                      onShowToast(
                                        `Downloaded Buyer Tax Invoice (${entry.buyerInvoiceNo})`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not generate Buyer Tax Invoice PDF.',
                                        'error'
                                      );
                                    }
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>Invoice PDF</span>
                                </button>
                              )}
                              {entry.ocnNumber && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await generateOcnPDF({
                                        subOrder: entry.subOrder,
                                        masterOrder: entry.masterOrder,
                                        settings,
                                      });
                                      onShowToast(
                                        `Downloaded OCN PDF (${entry.ocnNumber})`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not generate OCN PDF.',
                                        'error'
                                      );
                                    }
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Download OCN (PDF)</span>
                                </button>
                              )}
                              {onViewOrder && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBuyerKey(null);
                                    onViewOrder(
                                      entry.subOrder.subOrderId,
                                      entry.masterOrder.id
                                    );
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Order</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
