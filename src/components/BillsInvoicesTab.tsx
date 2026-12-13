import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  Eye,
  FileText,
  Receipt,
  Search,
} from 'lucide-react';
import {
  Order,
  Product,
  StoreSettings,
  Vendor,
  VendorSubOrder,
} from '../types/store';
import {
  isOrderItemAvailable,
  isZeroCommissionStatus,
  roundCurrency,
} from '../services/commissionService';
import {
  ensureSubOrderInvoiceSnapshot,
  formatBuyerInvoiceNumber,
  formatPoRefNumber,
  formatVendorSelfBillingInvoiceNo,
  generateInvoicePDF,
  generateInvoiceToVendorPDF,
  generateOcnPDF,
  generateRtoDebitNotePDF,
} from '../services/invoiceService';
import { formatRupees } from '../services/storeService';
import {
  buildProductGstMap,
  calculateGstBilling,
  mapOrderItemsToGstInputs,
  round2,
} from '../utils/gstCalculator';

type QuickDatePreset = 'all' | 'today' | 'last_7_days' | 'this_month' | 'custom';

interface BillsInvoicesTabProps {
  mode: 'vendor' | 'admin';
  orders: Order[];
  vendors?: Vendor[];
  activeVendor?: Vendor;
  products?: Product[];
  settings: StoreSettings;
  onViewOrder?: (subOrderId: string, masterOrderId: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface InvoiceRowEntry {
  key: string;
  dateKey: string; // YYYY-MM-DD
  dateLabel: string; // e.g. 10 Dec 2026
  createdAtMs: number;
  vendorInvoiceNo: string;
  buyerInvoiceNo: string;
  subOrderId: string;
  poRefNo: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  customerName: string;
  status: string;
  taxableValue: number;
  gstAmount: number;
  netPayableVendorTp: number;
  buyerTotalInr: number;
  isVoided: boolean;
  debitNoteNumber?: string;
  debitNoteAmount: number;
  ocnNumber?: string;
  ocnCancelledValue?: number;
  isOcnOnly?: boolean;
  masterOrder: Order;
  subOrder: VendorSubOrder;
  splitIdx: number;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const BillsInvoicesTab: React.FC<BillsInvoicesTabProps> = ({
  mode,
  orders,
  vendors = [],
  activeVendor,
  products = [],
  settings,
  onViewOrder,
  onShowToast,
}) => {
  const isAdmin = mode === 'admin';

  const [preset, setPreset] = useState<QuickDatePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [vendorFilter, setVendorFilter] = useState('all');
  const [debitNotesOnly, setDebitNotesOnly] = useState(false);
  const [ocnOnly, setOcnOnly] = useState(false);

  const productGstMap = useMemo(() => buildProductGstMap(products), [products]);

  const allInvoiceRows = useMemo<InvoiceRowEntry[]>(() => {
    const defaultGstRate = Number(
      settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18
    );
    const list: InvoiceRowEntry[] = [];

    orders.forEach((masterOrder) => {
      const subs = masterOrder.subOrders || [];
      subs.forEach((sub, idx) => {
        if (!isAdmin && activeVendor) {
          const matchesVendor =
            sub.vendorId === activeVendor.id ||
            sub.vendorId === activeVendor.vendorId ||
            (activeVendor.vendorCode &&
              sub.vendorCode?.toUpperCase() ===
                activeVendor.vendorCode.toUpperCase());
          if (!matchesVendor) return;
        }

        // Strict Step-2 Gating: NEVER list or fabricate invoice numbers for unconfirmed New Orders
        const isPendingUnconfirmed =
          !sub.stockConfirmed && (sub.status === 'New Order' || !sub.status);
        const realBuyerInvNo = String(
          sub.buyerInvoiceNo ||
            sub.invoiceNumber ||
            sub.invoiceSnapshot?.buyerInvoiceNo ||
            sub.invoiceSnapshot?.invoiceNumber ||
            ''
        ).trim();
        const realVendorInvNo = String(
          sub.vendorInvoiceNo || sub.invoiceSnapshot?.vendorInvoiceNo || ''
        ).trim();
        const realOcnNo = String(
          sub.ocnNumber ||
            (sub.invoiceSnapshot as { ocnNumber?: string } | undefined)
              ?.ocnNumber ||
            ''
        ).trim();

        // Admin-only: include Pre-Invoice Cancelled OCN entries (STRICTLY hidden from Vendor Portal)
        if (!realBuyerInvNo && !realVendorInvNo) {
          if (isAdmin && sub.status === 'Cancelled' && realOcnNo) {
            const rawOcnDate = new Date(
              sub.ocnDate || sub.createdAt || masterOrder.createdAt
            );
            const safeOcnDate = Number.isNaN(rawOcnDate.getTime())
              ? new Date()
              : rawOcnDate;
            const vCode = (sub.vendorCode || 'V001').toUpperCase();
            const itemsVal = (sub.items || []).reduce(
              (s, it) =>
                s +
                Number(it.unitPrice ?? it.price ?? 0) *
                  Math.max(1, Number(it.qty ?? it.quantity ?? 1)),
              0
            );
            const cancelledVal =
              Number(sub.grandTotal || 0) > 0
                ? Number(sub.grandTotal)
                : roundCurrency(itemsVal + Number(sub.deliveryCharge || 0));

            list.push({
              key: `${masterOrder.id}-${sub.subOrderId}-ocn-${idx}`,
              dateKey: toIsoDate(safeOcnDate),
              dateLabel: safeOcnDate.toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              }),
              createdAtMs: safeOcnDate.getTime(),
              vendorInvoiceNo: '',
              buyerInvoiceNo: '',
              subOrderId: sub.subOrderId,
              poRefNo: sub.poRefNo || '—',
              vendorId: sub.vendorId,
              vendorCode: vCode,
              vendorName: sub.vendorName || 'Vendor',
              customerName: masterOrder.customerName,
              status: 'Cancelled (OCN)',
              taxableValue: 0,
              gstAmount: 0,
              netPayableVendorTp: 0,
              buyerTotalInr: 0,
              isVoided: true,
              debitNoteNumber: undefined,
              debitNoteAmount: 0,
              ocnNumber: realOcnNo,
              ocnCancelledValue: cancelledVal,
              isOcnOnly: true,
              masterOrder,
              subOrder: sub,
              splitIdx: idx + 1,
            });
          }
          return;
        }
        if (isPendingUnconfirmed) {
          return;
        }

        const rawDate = new Date(
          sub.stockConfirmedAt || sub.createdAt || masterOrder.createdAt
        );
        const safeDate = Number.isNaN(rawDate.getTime()) ? new Date() : rawDate;
        const dateKey = toIsoDate(safeDate);
        const dateLabel = safeDate.toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });

        const isVoided =
          isZeroCommissionStatus(sub.status) ||
          isZeroCommissionStatus(masterOrder.orderStatus);

        const vendorObj =
          vendors.find(
            (v) => v.id === sub.vendorId || v.vendorId === sub.vendorId
          ) || activeVendor;

        const availableItems = (sub.items || []).filter((it) =>
          isOrderItemAvailable(it)
        );

        let taxableSum = 0;
        let gstSum = 0;
        let tpGrossSum = 0;
        let buyerTotalInr = 0;

        // GST Double-Entry Accounting: Every row here has an issued GST invoice.
        // NEVER zero out Taxable, GST, or Vendor Payable (TP) when a Debit Note is issued —
        // keep the original Purchase Invoice amount intact and deduct the Debit Note separately.
        if (availableItems.length > 0) {
          const vendorBilling = calculateGstBilling({
            side: 'vendor',
            items: mapOrderItemsToGstInputs(
              sub.items || [],
              'vendor',
              defaultGstRate,
              productGstMap
            ),
            shippingInclGst: 0,
            gstEnabled: true,
            defaultGstPercent: defaultGstRate,
            sellerGstin: vendorObj?.gstin,
            sellerAddress: vendorObj?.address || sub.vendorAddress,
            buyerGstin: settings.gstSettings?.gstinNumber,
            buyerAddress: settings.platformAddress || settings.address,
          });
          taxableSum = vendorBilling.subTotalExclGst;
          gstSum = vendorBilling.totalTaxAmt;
          tpGrossSum = vendorBilling.grandTotal;

          if (isAdmin) {
            const buyerBilling = calculateGstBilling({
              side: 'buyer',
              items: mapOrderItemsToGstInputs(
                sub.items || [],
                'buyer',
                defaultGstRate,
                productGstMap
              ),
              shippingInclGst: Number(sub.deliveryCharge || 0),
              gstEnabled: Boolean(settings.gstSettings?.enableGst ?? true),
              defaultGstPercent: defaultGstRate,
              sellerGstin: settings.gstSettings?.gstinNumber,
              sellerAddress: settings.platformAddress || settings.address,
              buyerGstin:
                sub.buyerGstin ||
                masterOrder.buyerGstin ||
                sub.invoiceSnapshot?.customerDetails?.gstin ||
                undefined,
              buyerAddress: masterOrder.customerAddress,
              enableRoundOff: true,
            });
            buyerTotalInr = buyerBilling.grandTotal;
          }
        } else {
          const fallbackTp = roundCurrency(
            sub.vendorSubtotal ?? sub.subtotal ?? 0
          );
          tpGrossSum = fallbackTp;
          taxableSum =
            defaultGstRate > 0
              ? round2(fallbackTp / (1 + defaultGstRate / 100))
              : fallbackTp;
          gstSum = round2(tpGrossSum - taxableSum);
          if (isAdmin) {
            buyerTotalInr = roundCurrency(
              sub.grandTotal ?? sub.subtotal ?? 0
            );
          }
        }

        const vCode = (
          sub.vendorCode ||
          activeVendor?.vendorCode ||
          'V001'
        ).toUpperCase();
        const fallbackSeq = sub.hhSeq || idx + 1;
        const vendorInvoiceNo =
          realVendorInvNo ||
          formatVendorSelfBillingInvoiceNo(vCode, fallbackSeq, safeDate);
        const buyerInvoiceNo =
          realBuyerInvNo || formatBuyerInvoiceNumber(fallbackSeq, safeDate);
        const poRefNo =
          sub.poRefNo ||
          sub.invoiceSnapshot?.poRefNo ||
          formatPoRefNumber(vCode, fallbackSeq, safeDate);
        const resolvedDebitNoteNo =
          String(
            sub.debitNoteNumber ||
              (sub.invoiceSnapshot as { debitNoteNumber?: string } | undefined)
                ?.debitNoteNumber ||
              ''
          ).trim() || undefined;
        const debitNoteAmount = resolvedDebitNoteNo ? tpGrossSum : 0;

        list.push({
          key: `${masterOrder.id}-${sub.subOrderId}-${idx}`,
          dateKey,
          dateLabel,
          createdAtMs: safeDate.getTime(),
          vendorInvoiceNo,
          buyerInvoiceNo,
          subOrderId: sub.subOrderId,
          poRefNo,
          vendorId: sub.vendorId,
          vendorCode: vCode,
          vendorName: sub.vendorName || activeVendor?.shopName || 'Vendor',
          customerName: masterOrder.customerName,
          status: sub.status,
          taxableValue: taxableSum,
          gstAmount: gstSum,
          netPayableVendorTp: tpGrossSum,
          buyerTotalInr,
          isVoided,
          debitNoteNumber: resolvedDebitNoteNo,
          debitNoteAmount,
          masterOrder,
          subOrder: sub,
          splitIdx: idx + 1,
        });
      });
    });

    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [orders, isAdmin, activeVendor, vendors, productGstMap, settings]);

  const filteredRows = useMemo(() => {
    const today = new Date();
    const todayStr = toIsoDate(today);

    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setDate(today.getDate() - 6);
    const sevenDaysAgoStr = toIsoDate(sevenDaysAgo);

    const monthStartStr = `${today.getFullYear()}-${String(
      today.getMonth() + 1
    ).padStart(2, '0')}-01`;

    const q = searchQuery.trim().toLowerCase();

    return allInvoiceRows.filter((row) => {
      if (isAdmin && vendorFilter !== 'all') {
        if (
          row.vendorId !== vendorFilter &&
          row.vendorCode.toLowerCase() !== vendorFilter.toLowerCase()
        ) {
          return false;
        }
      }

      if (preset === 'today' && row.dateKey !== todayStr) return false;
      if (preset === 'last_7_days' && row.dateKey < sevenDaysAgoStr)
        return false;
      if (preset === 'this_month' && row.dateKey < monthStartStr) return false;
      if (preset === 'custom') {
        if (customFrom && row.dateKey < customFrom) return false;
        if (customTo && row.dateKey > customTo) return false;
      }

      if (debitNotesOnly && !row.debitNoteNumber) return false;
      if (isAdmin && ocnOnly && !row.ocnNumber) return false;

      if (q) {
        const hay = `${row.vendorInvoiceNo} ${row.buyerInvoiceNo} ${row.subOrderId} ${row.poRefNo} ${row.vendorCode} ${row.vendorName} ${row.customerName} ${row.masterOrder.customerShopName || ''} ${row.masterOrder.customerPhone || row.masterOrder.phone || ''} ${row.debitNoteNumber || ''} ${isAdmin ? row.ocnNumber || '' : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    allInvoiceRows,
    isAdmin,
    vendorFilter,
    debitNotesOnly,
    ocnOnly,
    preset,
    customFrom,
    customTo,
    searchQuery,
  ]);

  const debitNotesCount = useMemo(
    () => allInvoiceRows.filter((r) => Boolean(r.debitNoteNumber)).length,
    [allInvoiceRows]
  );

  const ocnCount = useMemo(
    () =>
      isAdmin ? allInvoiceRows.filter((r) => Boolean(r.ocnNumber)).length : 0,
    [allInvoiceRows, isAdmin]
  );

  // Group filtered rows by Date (descending)
  const groupedByDate = useMemo(() => {
    const groups: Array<{
      dateKey: string;
      dateLabel: string;
      rows: InvoiceRowEntry[];
      dayTotalTp: number;
      dayTotalDebitNotes: number;
      dayTotalBuyer: number;
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();

    filteredRows.forEach((row) => {
      let grp = map.get(row.dateKey);
      if (!grp) {
        grp = {
          dateKey: row.dateKey,
          dateLabel: row.dateLabel,
          rows: [],
          dayTotalTp: 0,
          dayTotalDebitNotes: 0,
          dayTotalBuyer: 0,
        };
        map.set(row.dateKey, grp);
        groups.push(grp);
      }
      grp.rows.push(row);
      grp.dayTotalTp = roundCurrency(grp.dayTotalTp + row.netPayableVendorTp);
      grp.dayTotalDebitNotes = roundCurrency(
        grp.dayTotalDebitNotes + row.debitNoteAmount
      );
      grp.dayTotalBuyer = roundCurrency(grp.dayTotalBuyer + row.buyerTotalInr);
    });

    return groups;
  }, [filteredRows]);

  const totals = useMemo(() => {
    const agg = filteredRows.reduce(
      (acc, r) => ({
        taxable: roundCurrency(acc.taxable + r.taxableValue),
        gst: roundCurrency(acc.gst + r.gstAmount),
        grossBillsPayable: roundCurrency(
          acc.grossBillsPayable + r.netPayableVendorTp
        ),
        totalDebitNotes: roundCurrency(acc.totalDebitNotes + r.debitNoteAmount),
        buyerTotal: roundCurrency(acc.buyerTotal + r.buyerTotalInr),
      }),
      {
        taxable: 0,
        gst: 0,
        grossBillsPayable: 0,
        totalDebitNotes: 0,
        buyerTotal: 0,
      }
    );
    return {
      ...agg,
      netSettlementPayable: roundCurrency(
        Math.max(0, agg.grossBillsPayable - agg.totalDebitNotes)
      ),
    };
  }, [filteredRows]);

  const handleDownloadVendorInvoice = async (row: InvoiceRowEntry) => {
    try {
      const matchedVendor =
        activeVendor ||
        vendors.find(
          (v) =>
            v.id === row.vendorId ||
            v.vendorId === row.vendorId ||
            v.vendorCode?.toUpperCase() === row.vendorCode
        );
      await generateInvoiceToVendorPDF({
        subOrder: row.subOrder,
        masterOrder: row.masterOrder,
        settings,
        vendorGstin: matchedVendor?.gstin,
      });
      onShowToast(`Downloaded Purchase Tax Invoice (${row.vendorInvoiceNo})`, 'success');
    } catch {
      onShowToast('Could not generate Purchase Tax Invoice PDF. Please try again.', 'error');
    }
  };

  const handleDownloadBuyerInvoice = async (row: InvoiceRowEntry) => {
    try {
      const snap = ensureSubOrderInvoiceSnapshot(
        row.subOrder,
        row.masterOrder,
        settings,
        row.splitIdx
      );
      await generateInvoicePDF(snap, undefined, { hideBuyerPhone: !isAdmin });
      onShowToast(`Downloaded Buyer Tax Invoice (${row.buyerInvoiceNo})`, 'success');
    } catch {
      onShowToast('Could not generate Buyer Tax Invoice PDF. Please try again.', 'error');
    }
  };

  const handleDownloadDebitNote = async (row: InvoiceRowEntry) => {
    if (!row.debitNoteNumber) return;
    try {
      const matchedVendor =
        activeVendor ||
        vendors.find(
          (v) =>
            v.id === row.vendorId ||
            v.vendorId === row.vendorId ||
            v.vendorCode?.toUpperCase() === row.vendorCode
        );
      await generateRtoDebitNotePDF({
        subOrder: row.subOrder,
        masterOrder: row.masterOrder,
        settings,
        vendorGstin: matchedVendor?.gstin,
      });
      onShowToast(`Downloaded Credit Note PDF (${row.debitNoteNumber})`, 'success');
    } catch {
      onShowToast('Could not generate Credit Note PDF. Please try again.', 'error');
    }
  };

  const handleDownloadOcn = async (row: InvoiceRowEntry) => {
    if (!isAdmin || !row.ocnNumber) return;
    try {
      await generateOcnPDF({
        subOrder: row.subOrder,
        masterOrder: row.masterOrder,
        settings,
      });
      onShowToast(`Downloaded OCN PDF (${row.ocnNumber})`, 'success');
    } catch {
      onShowToast('Could not generate OCN PDF. Please try again.', 'error');
    }
  };

  const handleExportSalesLedgerCsv = () => {
    if (!isAdmin) return;
    if (filteredRows.length === 0) {
      onShowToast('No rows available to export for the selected filter.', 'info');
      return;
    }
    const esc = (v: unknown) => {
      const s = String(v ?? '').replace(/\r?\n/g, ' ').trim();
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Date',
      'Voucher Type',
      'Buyer Tax Invoice No',
      'Vendor Purchase Invoice No',
      'Credit Note No',
      'OCN No',
      'Master Order ID',
      'Sub-Order ID',
      'PO Ref',
      'Buyer Name',
      'Buyer Shop',
      'Buyer Phone',
      'Buyer GSTIN',
      'Vendor Code',
      'Vendor Name',
      'Status',
      'Taxable Value (Excl GST)',
      'GST Amount',
      'Vendor Payable (TP)',
      'Credit Note Amount',
      'Buyer Total (INR)',
      'OCN Cancelled Value',
    ];
    const csvLines = [
      headers.map(esc).join(','),
      ...filteredRows.map((row) => {
        const voucherType = row.isOcnOnly
          ? 'OCN (Pre-Invoice Cancelled)'
          : row.debitNoteNumber
          ? 'Tax Invoice + Credit Note'
          : 'Tax Invoice';
        return [
          row.dateKey,
          voucherType,
          row.buyerInvoiceNo || '',
          row.vendorInvoiceNo || '',
          row.debitNoteNumber || '',
          row.ocnNumber || '',
          row.masterOrder.id,
          row.subOrderId,
          row.poRefNo || '',
          row.masterOrder.customerName || '',
          row.masterOrder.customerShopName || '',
          row.masterOrder.customerPhone || row.masterOrder.phone || row.masterOrder.mobile || '',
          row.subOrder.buyerGstin || row.masterOrder.buyerGstin || '',
          row.vendorCode,
          row.vendorName,
          row.status,
          row.taxableValue.toFixed(2),
          row.gstAmount.toFixed(2),
          row.netPayableVendorTp.toFixed(2),
          row.debitNoteAmount.toFixed(2),
          row.buyerTotalInr.toFixed(2),
          Number(row.ocnCancelledValue || 0).toFixed(2),
        ]
          .map(esc)
          .join(',');
      }),
    ];
    const bom = '\uFEFF';
    const blob = new Blob([bom + csvLines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HardwareHouse-Sales-Ledger-${toIsoDate(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onShowToast(
      `Exported ${filteredRows.length} ledger row(s) as Tally-ready CSV!`,
      'success'
    );
  };

  const cardSurface = isAdmin
    ? 'bg-neutral-900 border border-neutral-800 text-neutral-100'
    : 'bg-white border border-neutral-200 text-neutral-900';

  const inputClass = isAdmin
    ? 'h-9 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A]'
    : 'h-9 px-3 rounded-xl bg-neutral-50 border border-neutral-200 text-xs text-neutral-900 focus:outline-none focus:border-[#E85D1A]';

  return (
    <div className="space-y-4">
      {/* Header + Summary Strip */}
      <div
        className={`rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          isAdmin
            ? 'bg-neutral-900 border border-neutral-800 text-white'
            : 'bg-slate-900 text-white'
        }`}
      >
        <div>
          <h2 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#E85D1A]" />
            <span>Date-Wise Bills &amp; Tax Invoices</span>
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            {isAdmin
              ? 'All generated Vendor Purchase & Buyer Tax Invoices sorted date-wise with taxable value, GST breakdown, and instant PDF downloads.'
              : 'All self-billing purchase tax invoices raised by Hardware House at your TP (incl. GST), grouped date-wise.'}
          </p>
        </div>

        <div
          className={`grid gap-2.5 sm:gap-3 shrink-0 tabular-nums ${
            isAdmin
              ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
              : 'grid-cols-2 sm:grid-cols-5'
          }`}
        >
          <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
            <span className="text-[10px] text-slate-400 font-bold uppercase block">
              Taxable (Ex. GST)
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-white">
              {formatRupees(totals.taxable)}
            </span>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
            <span className="text-[10px] text-slate-400 font-bold uppercase block">
              GST Amount
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-amber-300">
              {formatRupees(totals.gst)}
            </span>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl px-3 py-2">
            <span className="text-[10px] text-slate-300 font-bold uppercase block">
              Gross Bills (TP)
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-white">
              {formatRupees(totals.grossBillsPayable)}
            </span>
          </div>
          <div className="bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2">
            <span className="text-[10px] text-rose-300 font-bold uppercase block">
              Less: Credit Notes
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-rose-300">
              −{formatRupees(totals.totalDebitNotes)}
            </span>
          </div>
          <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-3 py-2">
            <span className="text-[10px] text-emerald-300 font-bold uppercase block">
              Net Settlement
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-emerald-300">
              {formatRupees(totals.netSettlementPayable)}
            </span>
          </div>
          {isAdmin && (
            <div className="bg-sky-500/15 border border-sky-500/30 rounded-xl px-3 py-2">
              <span className="text-[10px] text-sky-300 font-bold uppercase block">
                Buyer Total (INR)
              </span>
              <span className="text-xs sm:text-sm font-extrabold text-sky-300">
                {formatRupees(totals.buyerTotal)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className={`${cardSurface} rounded-2xl p-3.5 sm:p-4 space-y-3`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All Dates' },
              { id: 'today', label: 'Today' },
              { id: 'last_7_days', label: 'Last 7 Days' },
              { id: 'this_month', label: 'This Month' },
              { id: 'custom', label: 'Custom Date Range' },
            ] as Array<{ id: QuickDatePreset; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPreset(tab.id)}
              className={`h-8 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                preset === tab.id
                  ? 'bg-[#E85D1A] text-white shadow-xs'
                  : isAdmin
                  ? 'bg-neutral-950 border border-neutral-800 text-neutral-300 hover:text-white'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setDebitNotesOnly((prev) => !prev);
              setOcnOnly(false);
            }}
            className={`h-8 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
              debitNotesOnly
                ? 'bg-rose-600 text-white shadow-xs'
                : isAdmin
                ? 'bg-rose-950/70 border border-rose-800/80 text-rose-200 hover:bg-rose-900/70'
                : 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
            }`}
          >
            Credit Notes ({debitNotesCount})
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setOcnOnly((prev) => !prev);
                setDebitNotesOnly(false);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                ocnOnly
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-amber-950/70 border border-amber-700/80 text-amber-200 hover:bg-amber-900/70'
              }`}
            >
              OCNs ({ocnCount})
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={handleExportSalesLedgerCsv}
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 ml-auto cursor-pointer shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Sales / Order Ledger (CSV)</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative sm:col-span-2">
            <Search
              className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                isAdmin ? 'text-neutral-500' : 'text-neutral-400'
              }`}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAdmin
                  ? 'Search Vendor Invoice, Buyer Invoice, Sub-Order ID, PO Ref...'
                  : 'Search Invoice No, Sub-Order ID, PO Ref...'
              }
              className={`w-full pl-9 ${inputClass}`}
            />
          </div>

          {isAdmin && (
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className={`w-full ${inputClass}`}
            >
              <option value="all">All Vendors</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  [{v.vendorCode}] {v.shopName}
                </option>
              ))}
            </select>
          )}

          {preset === 'custom' && (
            <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-2">
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="From date"
                  className={`w-full pl-8 ${inputClass}`}
                />
              </div>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="To date"
                  className={`w-full pl-8 ${inputClass}`}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Date-Wise Grouped Invoices List */}
      {groupedByDate.length === 0 ? (
        <div
          className={`${cardSurface} rounded-2xl p-10 text-center space-y-2`}
        >
          <FileText
            className={`w-8 h-8 mx-auto ${
              isAdmin ? 'text-neutral-600' : 'text-neutral-300'
            }`}
          />
          <p className="text-xs font-bold">
            No bills or invoices found for the selected filter.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <div
              key={group.dateKey}
              className={`${cardSurface} rounded-2xl overflow-hidden`}
            >
              {/* Date Group Header */}
              <div
                className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
                  isAdmin
                    ? 'bg-neutral-950/80 border-neutral-800'
                    : 'bg-slate-50 border-neutral-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-[#E85D1A]" />
                  <span className="text-xs font-extrabold">
                    {group.dateLabel}
                  </span>
                  <span
                    className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${
                      isAdmin
                        ? 'bg-neutral-800 text-neutral-300'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {group.rows.length} invoice{group.rows.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="text-xs font-extrabold text-emerald-500">
                    Day Gross Bills (TP): {formatRupees(group.dayTotalTp)}
                  </span>
                  {group.dayTotalDebitNotes > 0 && (
                    <span className="text-xs font-extrabold text-rose-500">
                      Less CN: −{formatRupees(group.dayTotalDebitNotes)}
                    </span>
                  )}
                  {isAdmin && (
                    <span className="text-xs font-extrabold text-sky-400">
                      Buyer Total: {formatRupees(group.dayTotalBuyer)}
                    </span>
                  )}
                </div>
              </div>

              {/* Mobile Cards (< 768px) */}
              <div
                className={`block md:hidden divide-y ${
                  isAdmin ? 'divide-neutral-800/80' : 'divide-neutral-100'
                }`}
              >
                {group.rows.map((row) => (
                  <div key={row.key} className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {isAdmin ? (
                          row.isOcnOnly && row.ocnNumber ? (
                            <div className="space-y-0.5">
                              <span className="inline-block px-2 py-0.5 rounded bg-amber-600/20 border border-amber-500/40 text-amber-300 font-mono text-[11px] font-extrabold">
                                OCN: {row.ocnNumber}
                              </span>
                              <p className="text-[10px] text-neutral-400">
                                Cancelled before invoicing (₹0 GST Invoice)
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              <p className="font-mono font-extrabold text-[#E85D1A] break-all">
                                <span className="font-sans text-[10px] font-bold uppercase text-neutral-400 mr-1">
                                  Vendor:
                                </span>
                                {row.vendorInvoiceNo}
                              </p>
                              <p className="font-mono text-[11px] font-bold text-sky-400 break-all">
                                <span className="font-sans text-[10px] font-bold uppercase text-neutral-400 mr-1">
                                  Buyer:
                                </span>
                                {row.buyerInvoiceNo}
                              </p>
                            </div>
                          )
                        ) : (
                          <p className="font-mono font-extrabold text-[#E85D1A] break-all">
                            {row.vendorInvoiceNo}
                          </p>
                        )}
                        <p
                          className={`font-mono text-[11px] mt-0.5 break-all ${
                            isAdmin ? 'text-neutral-300' : 'text-slate-700'
                          }`}
                        >
                          {row.subOrderId}
                        </p>
                        <p
                          className={`font-mono text-[10.5px] mt-0.5 break-all ${
                            isAdmin ? 'text-neutral-500' : 'text-neutral-500'
                          }`}
                        >
                          PO: {row.poRefNo}
                        </p>
                        {row.debitNoteNumber && (
                          <span className="inline-block mt-1 px-2 py-0.5 rounded bg-rose-600/15 border border-rose-500/30 text-rose-500 font-mono text-[10px] font-extrabold">
                            CN: {row.debitNoteNumber}
                          </span>
                        )}
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${
                          row.isVoided
                            ? 'bg-rose-500/15 text-rose-500'
                            : 'bg-emerald-500/15 text-emerald-600'
                        }`}
                      >
                        {row.status}
                      </span>
                    </div>

                    {isAdmin && (
                      <p className="text-[11px] font-bold text-neutral-200">
                        [{row.vendorCode}] {row.vendorName}
                      </p>
                    )}

                    <div
                      className={`grid gap-2 rounded-xl p-2.5 tabular-nums ${
                        isAdmin
                          ? 'grid-cols-2 bg-neutral-950 border border-neutral-800'
                          : 'grid-cols-3 bg-neutral-50 border border-neutral-200/80'
                      }`}
                    >
                      <div>
                        <span className="text-[10px] text-neutral-500 block">
                          Taxable
                        </span>
                        <span className="font-bold">
                          {formatRupees(row.taxableValue)}
                        </span>
                      </div>
                      <div className={isAdmin ? 'text-right' : ''}>
                        <span className="text-[10px] text-neutral-500 block">
                          GST
                        </span>
                        <span className="font-bold">
                          {formatRupees(row.gstAmount)}
                        </span>
                      </div>
                      <div className={isAdmin ? '' : 'text-right'}>
                        <span className="text-[10px] text-neutral-500 block">
                          Vendor Payable (TP)
                        </span>
                        <span className="font-extrabold text-emerald-500">
                          {formatRupees(row.netPayableVendorTp)}
                        </span>
                      </div>
                      {isAdmin && (
                        <div className="text-right">
                          <span className="text-[10px] text-neutral-500 block">
                            Buyer Total (INR)
                          </span>
                          <span className="font-extrabold text-sky-400">
                            {formatRupees(row.buyerTotalInr)}
                          </span>
                        </div>
                      )}
                    </div>
                    {row.debitNoteNumber && (
                      <div
                        className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[11px] tabular-nums border ${
                          isAdmin
                            ? 'bg-rose-950/40 border-rose-800/70 text-rose-300'
                            : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}
                      >
                        <span className="font-mono font-extrabold break-all">
                          Credit Note: {row.debitNoteNumber}
                        </span>
                        <span className="font-extrabold shrink-0">
                          −{formatRupees(row.debitNoteAmount)}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {isAdmin && row.isOcnOnly && row.ocnNumber ? (
                        <button
                          type="button"
                          onClick={() => handleDownloadOcn(row)}
                          className="flex-1 h-9 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download OCN (PDF)</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDownloadVendorInvoice(row)}
                            className="flex-1 h-9 px-3 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {isAdmin ? 'Vendor PDF' : 'Vendor Bill PDF'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadBuyerInvoice(row)}
                            className="flex-1 h-9 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Buyer Tax Invoice</span>
                          </button>
                          {row.debitNoteNumber && (
                            <button
                              type="button"
                              onClick={() => handleDownloadDebitNote(row)}
                              className="flex-1 h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Credit Note PDF</span>
                            </button>
                          )}
                        </>
                      )}
                      {isAdmin && onViewOrder && (
                        <button
                          type="button"
                          onClick={() =>
                            onViewOrder(row.subOrderId, row.masterOrder.id)
                          }
                          className="h-9 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Order</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table (>= 768px) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[880px]">
                  <thead>
                    <tr
                      className={`border-b text-[11px] uppercase tracking-wider ${
                        isAdmin
                          ? 'bg-neutral-950/60 border-neutral-800 text-neutral-400'
                          : 'bg-neutral-50 border-neutral-200 text-neutral-500'
                      }`}
                    >
                      <th className="px-4 py-2.5 font-bold">Date</th>
                      <th className="px-3 py-2.5 font-bold">Invoice No</th>
                      <th className="px-3 py-2.5 font-bold">Sub-Order ID</th>
                      <th className="px-3 py-2.5 font-bold">PO Ref</th>
                      {isAdmin && (
                        <th className="px-3 py-2.5 font-bold">Vendor</th>
                      )}
                      <th className="px-3 py-2.5 font-bold text-right">
                        Taxable Value (Ex. GST)
                      </th>
                      <th className="px-3 py-2.5 font-bold text-right">
                        GST Amt
                      </th>
                      <th className="px-3 py-2.5 font-bold text-right">
                        Vendor Payable (TP)
                      </th>
                      <th className="px-3 py-2.5 font-bold text-right">
                        Credit Note
                      </th>
                      {isAdmin && (
                        <th className="px-3 py-2.5 font-bold text-right">
                          Buyer Total (INR)
                        </th>
                      )}
                      <th className="px-4 py-2.5 font-bold text-right">
                        {isAdmin ? 'Action' : 'Download PDF'}
                      </th>
                    </tr>
                  </thead>
                  <tbody
                    className={`divide-y text-xs ${
                      isAdmin ? 'divide-neutral-800/80' : 'divide-neutral-100'
                    }`}
                  >
                    {group.rows.map((row) => (
                      <tr
                        key={row.key}
                        className={
                          isAdmin
                            ? 'hover:bg-neutral-800/40'
                            : 'hover:bg-neutral-50/80'
                        }
                      >
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-[11.5px]">
                          {row.dateLabel}
                        </td>
                        <td className="px-3 py-3 font-mono whitespace-nowrap">
                          {isAdmin ? (
                            row.isOcnOnly && row.ocnNumber ? (
                              <div className="space-y-0.5">
                                <span className="inline-block px-2 py-0.5 rounded bg-amber-600/20 border border-amber-500/40 text-amber-300 font-extrabold text-[11px]">
                                  OCN: {row.ocnNumber}
                                </span>
                                <div className="font-sans text-[10px] text-neutral-400">
                                  Pre-Invoice Cancelled (₹0 Bill)
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-sans text-[10px] font-bold uppercase text-neutral-500">
                                    Vendor:
                                  </span>
                                  <span className="font-extrabold text-[#E85D1A]">
                                    {row.vendorInvoiceNo}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-sans text-[10px] font-bold uppercase text-neutral-500">
                                    Buyer:
                                  </span>
                                  <span className="text-[11px] font-bold text-sky-400">
                                    {row.buyerInvoiceNo}
                                  </span>
                                </div>
                              </div>
                            )
                          ) : (
                            <span className="font-extrabold text-[#E85D1A]">
                              {row.vendorInvoiceNo}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono font-bold whitespace-nowrap">
                          <div>{row.subOrderId}</div>
                          {row.debitNoteNumber && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-rose-600/15 border border-rose-500/30 text-rose-500 text-[10px] font-extrabold">
                              CN: {row.debitNoteNumber}
                            </span>
                          )}
                        </td>
                        <td
                          className={`px-3 py-3 font-mono text-[11px] whitespace-nowrap ${
                            isAdmin ? 'text-neutral-300' : 'text-neutral-600'
                          }`}
                        >
                          {row.poRefNo}
                        </td>
                        {isAdmin && (
                          <td className="px-3 py-3 whitespace-nowrap font-bold">
                            [{row.vendorCode}] {row.vendorName}
                          </td>
                        )}
                        <td className="px-3 py-3 text-right font-semibold tabular-nums">
                          {formatRupees(row.taxableValue)}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums">
                          {formatRupees(row.gstAmount)}
                        </td>
                        <td className="px-3 py-3 text-right font-extrabold tabular-nums">
                          <span
                            className={
                              isAdmin ? 'text-emerald-400' : 'text-emerald-700'
                            }
                          >
                            {formatRupees(row.netPayableVendorTp)}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                          {row.debitNoteNumber ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="font-extrabold text-rose-500">
                                −{formatRupees(row.debitNoteAmount)}
                              </span>
                              <span className="font-mono text-[10px] font-bold text-rose-400">
                                {row.debitNoteNumber}
                              </span>
                            </div>
                          ) : (
                            <span className="text-neutral-500">—</span>
                          )}
                        </td>
                        {isAdmin && (
                          <td className="px-3 py-3 text-right font-extrabold tabular-nums">
                            <span className="text-sky-400">
                              {formatRupees(row.buyerTotalInr)}
                            </span>
                          </td>
                        )}
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {isAdmin && row.isOcnOnly && row.ocnNumber ? (
                              <button
                                type="button"
                                onClick={() => handleDownloadOcn(row)}
                                className="h-8 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>Download OCN (PDF)</span>
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadVendorInvoice(row)}
                                  className="h-8 px-2.5 rounded-lg bg-[#E85D1A] hover:bg-[#D45012] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>{isAdmin ? 'Vendor PDF' : 'Vendor Bill'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadBuyerInvoice(row)}
                                  className="h-8 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Buyer Tax Invoice</span>
                                </button>
                                {row.debitNoteNumber && (
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadDebitNote(row)}
                                    className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>Credit Note PDF</span>
                                  </button>
                                )}
                              </>
                            )}
                            {isAdmin && onViewOrder && (
                              <button
                                type="button"
                                onClick={() =>
                                  onViewOrder(row.subOrderId, row.masterOrder.id)
                                }
                                className="h-8 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                <span>View Order</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
