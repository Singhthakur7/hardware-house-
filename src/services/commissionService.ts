import {
  Order,
  OrderStatus,
  Product,
  StoreSettings,
  SubOrderStatus,
  Vendor,
  VendorPayout,
  VendorSubOrder,
} from '../types/store';

export const RTO_REASON_PRESETS = [
  'Customer Refused Delivery',
  'Customer Unreachable',
  'Incorrect Address',
  'Shop Closed / Unavailable',
  'COD Amount Not Ready',
  'Damaged in Transit',
  'Other',
] as const;

export function isRtoDeliveredStatus(
  status?: OrderStatus | SubOrderStatus | string
): boolean {
  return status === 'RTO Delivered' || status === 'Return Delivered';
}

export function isZeroCommissionStatus(
  status?: OrderStatus | SubOrderStatus | string
): boolean {
  return (
    status === 'Cancelled' ||
    status === 'RTO Initiated' ||
    status === 'RTO Received' ||
    isRtoDeliveredStatus(status)
  );
}

export function isRtoStatus(
  status?: OrderStatus | SubOrderStatus | string
): boolean {
  return (
    status === 'RTO Initiated' ||
    status === 'RTO Received' ||
    isRtoDeliveredStatus(status)
  );
}

export function roundCurrency(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/**
 * Resolves the effective commission rate (%) using exact priority order:
 * 1. Vendor-specific override % (if explicitly set on vendor)
 * 2. Category-specific % (if configured in Global & Category Commission Settings)
 * 3. Global platform default % (defaults to 10%)
 */
export function resolveEffectiveCommissionRate(params: {
  vendor?: Vendor;
  categoryId?: string;
  settings?: StoreSettings;
}): { rate: number; source: 'vendor' | 'category' | 'global' } {
  const { vendor, categoryId, settings } = params;

  if (
    vendor &&
    typeof vendor.customCommissionPercent === 'number' &&
    !Number.isNaN(vendor.customCommissionPercent)
  ) {
    return {
      rate: Math.max(0, Math.min(80, vendor.customCommissionPercent)),
      source: 'vendor',
    };
  }

  const catMap = settings?.categoryCommissions || {};
  if (
    categoryId &&
    typeof catMap[categoryId] === 'number' &&
    !Number.isNaN(catMap[categoryId])
  ) {
    return {
      rate: Math.max(0, Math.min(80, catMap[categoryId])),
      source: 'category',
    };
  }

  const globalRate =
    typeof settings?.defaultCommissionPercent === 'number' &&
    !Number.isNaN(settings.defaultCommissionPercent)
      ? settings.defaultCommissionPercent
      : 10;

  return {
    rate: Math.max(0, Math.min(80, globalRate)),
    source: 'global',
  };
}

export function isOrderItemAvailable(item: {
  availabilityStatus?: string;
  availability_status?: string;
}): boolean {
  const raw = String(
    item.availabilityStatus ?? item.availability_status ?? 'available'
  )
    .trim()
    .toLowerCase();
  return raw !== 'not_available' && raw !== 'unavailable';
}

export function hasSubOrderIssuedInvoice(
  subOrder: Partial<
    Pick<
      VendorSubOrder,
      | 'vendorInvoiceNo'
      | 'buyerInvoiceNo'
      | 'invoiceNumber'
      | 'invoiceSnapshot'
      | 'debitNoteNumber'
    >
  >
): boolean {
  return Boolean(
    String(subOrder.vendorInvoiceNo || '').trim() ||
      String(subOrder.buyerInvoiceNo || '').trim() ||
      String(subOrder.invoiceNumber || '').trim() ||
      String(subOrder.invoiceSnapshot?.vendorInvoiceNo || '').trim() ||
      String(subOrder.invoiceSnapshot?.buyerInvoiceNo || '').trim() ||
      String(subOrder.invoiceSnapshot?.invoiceNumber || '').trim() ||
      String(subOrder.debitNoteNumber || '').trim() ||
      String(
        (subOrder.invoiceSnapshot as { debitNoteNumber?: string } | undefined)
          ?.debitNoteNumber || ''
      ).trim()
  );
}

export function getSubOrderVendorBaseTotal(
  subOrder: Pick<
    VendorSubOrder,
    'items' | 'vendorSubtotal' | 'subtotal' | 'grandTotal'
  > &
    Partial<
      Pick<
        VendorSubOrder,
        | 'vendorInvoiceNo'
        | 'buyerInvoiceNo'
        | 'invoiceNumber'
        | 'invoiceSnapshot'
        | 'debitNoteNumber'
      >
    > & { status?: SubOrderStatus | string }
): number {
  // Only return 0 for orders cancelled BEFORE any GST invoice was generated.
  // Invoiced sub-orders retain their original Vendor TP even if later cancelled/RTO'd (adjusted via separate Debit Note).
  if (subOrder.status === 'Cancelled' && !hasSubOrderIssuedInvoice(subOrder)) {
    return 0;
  }
  if (Array.isArray(subOrder.items) && subOrder.items.length > 0) {
    const hasAnyExplicitUnavailable = subOrder.items.some(
      (item) => !isOrderItemAvailable(item)
    );
    const availableItems = subOrder.items.filter((item) =>
      isOrderItemAvailable(item)
    );
    if (availableItems.length === 0) {
      return 0;
    }
    const sum = availableItems.reduce((acc, item) => {
      const qty = Math.max(1, Number(item.qty ?? item.quantity ?? 1));
      const vPrice = Number(
        item.vendorPrice ??
          item.vendor_price ??
          item.unitPrice ??
          item.price ??
          0
      );
      return acc + vPrice * qty;
    }, 0);
    if (hasAnyExplicitUnavailable || sum > 0) {
      return roundCurrency(sum);
    }
  }
  if (
    typeof subOrder.vendorSubtotal === 'number' &&
    subOrder.vendorSubtotal >= 0
  ) {
    return roundCurrency(subOrder.vendorSubtotal);
  }
  return roundCurrency(subOrder.subtotal || subOrder.grandTotal || 0);
}

export interface ComputedCommissionBreakdown {
  commissionRate: number;
  adminCommissionAmount: number;
  vendorNetPayout: number;
  grossAmount: number;
  vendorBaseAmount: number;
  customerSellingAmount: number;
  adminMarkupMargin: number;
  isZeroed: boolean;
}

/**
 * Principal-to-Principal (Buy-Sell Trading) payout calculation with GST Double-Entry Accounting:
 * - Hardware House purchases from Vendor at Vendor's TP (incl. GST)
 * - Hardware House sells to Buyer at Admin's Selling Price (incl. GST)
 * - Commission / Platform Fee is strictly ₹0 (0%).
 * - Invoiced Cancelled / RTO sub-orders retain their original Vendor Payable (TP) on the bill row;
 *   their GST Debit Note is tracked separately so Net Settlement = Total Vendor Payable - Total Debit Notes.
 * - Un-invoiced orders cancelled before AWB/Invoice have ₹0 payable and NO debit note.
 */
export function computeSubOrderCommission(params: {
  subOrder: Pick<
    VendorSubOrder,
    | 'grandTotal'
    | 'subtotal'
    | 'vendorSubtotal'
    | 'status'
    | 'items'
    | 'commissionRate'
    | 'adminCommissionAmount'
    | 'vendorNetPayout'
  > &
    Partial<
      Pick<
        VendorSubOrder,
        | 'vendorInvoiceNo'
        | 'buyerInvoiceNo'
        | 'invoiceNumber'
        | 'invoiceSnapshot'
        | 'debitNoteNumber'
      >
    >;
  parentOrderStatus?: OrderStatus;
  vendor?: Vendor;
  productsMap?: Map<string, Product>;
  settings?: StoreSettings;
}): ComputedCommissionBreakdown {
  const { subOrder, parentOrderStatus } = params;
  const hasIssuedInvoice = hasSubOrderIssuedInvoice(subOrder);
  const vendorBaseAmount = getSubOrderVendorBaseTotal(subOrder);
  const customerSellingAmount = roundCurrency(
    subOrder.subtotal || vendorBaseAmount
  );
  const grossAmount = vendorBaseAmount;

  const isStatusVoided =
    isZeroCommissionStatus(subOrder.status) ||
    isZeroCommissionStatus(parentOrderStatus);

  if (isStatusVoided) {
    return {
      commissionRate: 0,
      adminCommissionAmount: 0,
      // Preserve original Vendor Payable on invoiced bills; only un-invoiced cancellations are ₹0
      vendorNetPayout: hasIssuedInvoice ? vendorBaseAmount : 0,
      grossAmount,
      vendorBaseAmount,
      customerSellingAmount,
      adminMarkupMargin: 0,
      isZeroed: !hasIssuedInvoice,
    };
  }

  const adminMarkupMargin = roundCurrency(
    Math.max(0, customerSellingAmount - vendorBaseAmount)
  );

  return {
    commissionRate: 0,
    adminCommissionAmount: 0,
    vendorNetPayout: vendorBaseAmount,
    grossAmount,
    vendorBaseAmount,
    customerSellingAmount,
    adminMarkupMargin,
    isZeroed: false,
  };
}

export interface OrderCommissionRow {
  masterOrderId: string;
  subOrderId: string;
  createdAt: string;
  customerName: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  subOrderStatus: SubOrderStatus;
  masterOrderStatus: OrderStatus;
  grossAmount: number; // Original Vendor TP (incl. GST) — intact on invoiced orders
  customerSellingAmount: number; // Customer Selling Subtotal (Super Admin only)
  tradingMargin: number; // Selling - Vendor TP (Super Admin only)
  commissionRate: number; // Always 0 in Principal-to-Principal model
  adminCommissionAmount: number; // Always 0
  vendorNetPayout: number; // Original invoiced Vendor Payable (TP); 0 only if cancelled before invoice
  hasIssuedInvoice: boolean;
  isBillable: boolean; // Counted in Gross Vendor Bills (invoiced or legacy Delivered)
  debitNoteNumber?: string;
  debitNoteDate?: string;
  debitNoteAmount: number; // Separate GST Debit Note adjustment amount
  isZeroed: boolean; // True ONLY for un-invoiced pre-AWB cancellations
  rtoReason?: string;
  cancellationReason?: string;
  masterOrder?: Order;
  subOrder?: VendorSubOrder;
}

export interface VendorLedgerRow {
  vendor: Vendor;
  effectiveCommissionRate: number;
  rateSource: 'vendor' | 'category' | 'global';
  totalOrdersCount: number;
  deliveredOrdersCount: number;
  rtoOrCancelledCount: number;
  grossSales: number; // Total Vendor Payable (Gross Bills — incl. bills with Debit Notes)
  grossBillsPayable: number; // Alias for Total Vendor Payable (Gross Bills)
  totalDebitNotes: number; // Sum of all issued Debit Notes
  debitNotesCount: number;
  customerSellingTotal: number; // Super Admin only
  tradingMargin: number; // Super Admin only
  adminCommission: number; // Always 0
  netPayable: number; // Net Settlement Payable = grossBillsPayable - totalDebitNotes
  paidAmount: number;
  balanceDue: number;
}

export interface PlatformCommissionSummary {
  totalGrossSales: number; // Total Vendor Payable (Gross Bills)
  totalGrossVendorBills: number; // Total Vendor Payable (Gross Bills)
  totalDebitNotes: number; // Less: Total Debit Notes
  debitNotesCount: number;
  totalCustomerSelling: number; // Total Customer Selling Value (Super Admin only)
  totalTradingMargin: number; // Selling - Vendor TP (Super Admin only)
  totalPlatformCommission: number; // Always 0
  totalNetVendorPayable: number; // Net Settlement Payable = Gross Bills - Debit Notes
  totalSettledPayouts: number;
  totalPendingPayouts: number;
  deliveredSubOrdersCount: number;
  rtoSubOrdersCount: number;
}

export function buildOrderCommissionRows(
  orders: Order[],
  vendors: Vendor[],
  products: Product[],
  settings: StoreSettings
): OrderCommissionRow[] {
  const vendorsMap = new Map<string, Vendor>();
  vendors.forEach((v) => {
    vendorsMap.set(v.id, v);
    vendorsMap.set(v.vendorId, v);
  });

  const productsMap = new Map<string, Product>();
  products.forEach((p) => {
    productsMap.set(p.id, p);
  });

  const rows: OrderCommissionRow[] = [];

  orders.forEach((order) => {
    const subs = order.subOrders || [];
    subs.forEach((sub) => {
      const vendor = vendorsMap.get(sub.vendorId);
      const calc = computeSubOrderCommission({
        subOrder: sub,
        parentOrderStatus: order.orderStatus,
        vendor,
        productsMap,
        settings,
      });

      const hasIssuedInvoice = hasSubOrderIssuedInvoice(sub);
      const debitNoteNumber =
        String(
          sub.debitNoteNumber ||
            (sub.invoiceSnapshot as { debitNoteNumber?: string } | undefined)
              ?.debitNoteNumber ||
            ''
        ).trim() || undefined;
      const debitNoteDate =
        String(
          sub.debitNoteDate ||
            (sub.invoiceSnapshot as { debitNoteDate?: string } | undefined)
              ?.debitNoteDate ||
            ''
        ).trim() || undefined;
      const isCancelledOrRto =
        isZeroCommissionStatus(sub.status) ||
        isZeroCommissionStatus(order.orderStatus);
      const isBillable =
        hasIssuedInvoice ||
        (sub.status === 'Delivered' && !isCancelledOrRto);
      const debitNoteAmount = debitNoteNumber ? calc.vendorBaseAmount : 0;

      rows.push({
        masterOrderId: order.orderId,
        subOrderId: sub.subOrderId,
        createdAt: sub.createdAt || order.createdAt,
        customerName: order.customerName,
        vendorId: sub.vendorId,
        vendorCode: sub.vendorCode || vendor?.vendorCode || 'V001',
        vendorName: sub.vendorName || vendor?.shopName || 'Vendor',
        subOrderStatus: sub.status,
        masterOrderStatus: order.orderStatus,
        grossAmount: calc.vendorBaseAmount,
        customerSellingAmount: calc.customerSellingAmount,
        tradingMargin: isCancelledOrRto ? 0 : calc.adminMarkupMargin,
        commissionRate: 0,
        adminCommissionAmount: 0,
        vendorNetPayout: isBillable
          ? calc.vendorBaseAmount
          : isCancelledOrRto
          ? 0
          : calc.vendorBaseAmount,
        hasIssuedInvoice,
        isBillable,
        debitNoteNumber,
        debitNoteDate,
        debitNoteAmount,
        isZeroed: isCancelledOrRto && !hasIssuedInvoice,
        rtoReason: sub.rtoReason || order.rtoReason,
        cancellationReason: sub.cancellationReason,
        masterOrder: order,
        subOrder: sub,
      });
    });
  });

  return rows.sort((a, b) => {
    const tA = new Date(a.createdAt).getTime();
    const tB = new Date(b.createdAt).getTime();
    return (Number.isNaN(tB) ? 0 : tB) - (Number.isNaN(tA) ? 0 : tA);
  });
}

export function buildVendorLedger(
  vendors: Vendor[],
  orders: Order[],
  payouts: VendorPayout[],
  products: Product[],
  settings: StoreSettings
): {
  ledgerRows: VendorLedgerRow[];
  orderRows: OrderCommissionRow[];
  summary: PlatformCommissionSummary;
} {
  const orderRows = buildOrderCommissionRows(orders, vendors, products, settings);

  const resolveCanonicalVendorId = (
    rawVendorId?: string,
    rawVendorCode?: string
  ): string => {
    const cleanId = (rawVendorId || '').trim();
    const cleanCode = (rawVendorCode || '').trim().toUpperCase();
    const matched = vendors.find(
      (v) =>
        v.id === cleanId ||
        v.vendorId === cleanId ||
        (cleanCode && v.vendorCode?.toUpperCase() === cleanCode)
    );
    return matched ? matched.id : cleanId;
  };

  const paidByVendor = new Map<string, number>();
  payouts.forEach((p) => {
    const key = resolveCanonicalVendorId(p.vendorId, p.vendorCode);
    paidByVendor.set(
      key,
      roundCurrency((paidByVendor.get(key) || 0) + Number(p.amount || 0))
    );
  });

  const rowsByVendor = new Map<string, OrderCommissionRow[]>();
  orderRows.forEach((r) => {
    const key = resolveCanonicalVendorId(r.vendorId, r.vendorCode);
    const list = rowsByVendor.get(key) || [];
    list.push(r);
    rowsByVendor.set(key, list);
  });

  const ledgerRows: VendorLedgerRow[] = vendors.map((vendor) => {
    const vRows = rowsByVendor.get(vendor.id) || [];

    let deliveredOrdersCount = 0;
    let rtoOrCancelledCount = 0;
    let grossBillsPayable = 0;
    let totalDebitNotes = 0;
    let debitNotesCount = 0;
    let customerSellingTotal = 0;
    let tradingMargin = 0;

    vRows.forEach((r) => {
      const isCancelledOrRto =
        isZeroCommissionStatus(r.subOrderStatus) ||
        isZeroCommissionStatus(r.masterOrderStatus);

      if (r.subOrderStatus === 'Delivered') {
        deliveredOrdersCount += 1;
      }
      if (isCancelledOrRto) {
        rtoOrCancelledCount += 1;
      }

      // Double-Entry Accounting: sum all invoiced vendor bills (incl. those with Debit Notes)
      if (r.isBillable) {
        grossBillsPayable = roundCurrency(grossBillsPayable + r.grossAmount);
      }

      // Track issued Debit Notes separately
      if (r.debitNoteNumber && r.debitNoteAmount > 0) {
        totalDebitNotes = roundCurrency(totalDebitNotes + r.debitNoteAmount);
        debitNotesCount += 1;
      }

      if (!isCancelledOrRto && r.isBillable) {
        customerSellingTotal = roundCurrency(
          customerSellingTotal + r.customerSellingAmount
        );
        tradingMargin = roundCurrency(tradingMargin + r.tradingMargin);
      }
    });

    const netPayable = roundCurrency(
      Math.max(0, grossBillsPayable - totalDebitNotes)
    );
    const paidAmount = roundCurrency(paidByVendor.get(vendor.id) || 0);
    const balanceDue = roundCurrency(Math.max(0, netPayable - paidAmount));

    return {
      vendor,
      effectiveCommissionRate: 0,
      rateSource: 'global',
      totalOrdersCount: vRows.length,
      deliveredOrdersCount,
      rtoOrCancelledCount,
      grossSales: grossBillsPayable,
      grossBillsPayable,
      totalDebitNotes,
      debitNotesCount,
      customerSellingTotal,
      tradingMargin,
      adminCommission: 0,
      netPayable,
      paidAmount,
      balanceDue,
    };
  });

  const totalGrossVendorBills = roundCurrency(
    orderRows.reduce((s, r) => s + (r.isBillable ? r.grossAmount : 0), 0)
  );
  const totalDebitNotes = roundCurrency(
    orderRows.reduce(
      (s, r) => s + (r.debitNoteNumber ? r.debitNoteAmount : 0),
      0
    )
  );
  const debitNotesCount = orderRows.filter((r) =>
    Boolean(r.debitNoteNumber)
  ).length;
  const totalNetVendorPayable = roundCurrency(
    Math.max(0, totalGrossVendorBills - totalDebitNotes)
  );

  const totalCustomerSelling = roundCurrency(
    orderRows.reduce((s, r) => {
      const cancelledOrRto =
        isZeroCommissionStatus(r.subOrderStatus) ||
        isZeroCommissionStatus(r.masterOrderStatus);
      return s + (!cancelledOrRto && r.isBillable ? r.customerSellingAmount : 0);
    }, 0)
  );
  const totalTradingMargin = roundCurrency(
    orderRows.reduce((s, r) => {
      const cancelledOrRto =
        isZeroCommissionStatus(r.subOrderStatus) ||
        isZeroCommissionStatus(r.masterOrderStatus);
      return s + (!cancelledOrRto && r.isBillable ? r.tradingMargin : 0);
    }, 0)
  );
  const totalSettledPayouts = roundCurrency(
    payouts.reduce((s, p) => s + Number(p.amount || 0), 0)
  );
  const totalPendingPayouts = roundCurrency(
    ledgerRows.reduce((s, r) => s + r.balanceDue, 0)
  );
  const deliveredSubOrdersCount = orderRows.filter(
    (r) => r.subOrderStatus === 'Delivered'
  ).length;
  const rtoSubOrdersCount = orderRows.filter(
    (r) => isRtoStatus(r.subOrderStatus) || isRtoStatus(r.masterOrderStatus)
  ).length;

  return {
    ledgerRows,
    orderRows,
    summary: {
      totalGrossSales: totalGrossVendorBills,
      totalGrossVendorBills,
      totalDebitNotes,
      debitNotesCount,
      totalCustomerSelling,
      totalTradingMargin,
      totalPlatformCommission: 0,
      totalNetVendorPayable,
      totalSettledPayouts,
      totalPendingPayouts,
      deliveredSubOrdersCount,
      rtoSubOrdersCount,
    },
  };
}
