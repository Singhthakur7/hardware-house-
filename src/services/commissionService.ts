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

export function isZeroCommissionStatus(
  status?: OrderStatus | SubOrderStatus | string
): boolean {
  return (
    status === 'Cancelled' ||
    status === 'RTO Initiated' ||
    status === 'RTO Received'
  );
}

export function isRtoStatus(
  status?: OrderStatus | SubOrderStatus | string
): boolean {
  return status === 'RTO Initiated' || status === 'RTO Received';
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

export function getSubOrderVendorBaseTotal(
  subOrder: Pick<
    VendorSubOrder,
    'items' | 'vendorSubtotal' | 'subtotal' | 'grandTotal'
  > & { status?: SubOrderStatus | string }
): number {
  if (subOrder.status === 'Cancelled') {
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
  adminMarkupMargin: number;
  isZeroed: boolean;
}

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
  >;
  parentOrderStatus?: OrderStatus;
  vendor?: Vendor;
  productsMap?: Map<string, Product>;
  settings?: StoreSettings;
}): ComputedCommissionBreakdown {
  const { subOrder, parentOrderStatus, vendor, productsMap, settings } = params;
  const vendorBaseAmount = getSubOrderVendorBaseTotal(subOrder);
  const customerItemSubtotal = roundCurrency(
    subOrder.subtotal || vendorBaseAmount
  );
  const adminMarkupMargin = roundCurrency(
    Math.max(0, customerItemSubtotal - vendorBaseAmount)
  );
  const grossAmount = vendorBaseAmount;

  // Determine first item's category for category-level fallback
  const firstProductId = subOrder.items?.[0]?.productId;
  const firstProduct = firstProductId
    ? productsMap?.get(firstProductId)
    : undefined;
  const categoryId = firstProduct?.categoryId || firstProduct?.category;

  const resolved = resolveEffectiveCommissionRate({
    vendor,
    categoryId,
    settings,
  });

  const rate =
    typeof subOrder.commissionRate === 'number' &&
    !Number.isNaN(subOrder.commissionRate)
      ? subOrder.commissionRate
      : resolved.rate;

  if (
    isZeroCommissionStatus(subOrder.status) ||
    isZeroCommissionStatus(parentOrderStatus)
  ) {
    return {
      commissionRate: rate,
      adminCommissionAmount: 0,
      vendorNetPayout: 0,
      grossAmount,
      vendorBaseAmount,
      adminMarkupMargin: 0,
      isZeroed: true,
    };
  }

  const adminCommissionAmount = roundCurrency((vendorBaseAmount * rate) / 100);
  const vendorNetPayout = roundCurrency(
    Math.max(0, vendorBaseAmount - adminCommissionAmount)
  );

  return {
    commissionRate: rate,
    adminCommissionAmount,
    vendorNetPayout,
    grossAmount,
    vendorBaseAmount,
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
  grossAmount: number;
  commissionRate: number;
  adminCommissionAmount: number;
  vendorNetPayout: number;
  isZeroed: boolean;
  rtoReason?: string;
}

export interface VendorLedgerRow {
  vendor: Vendor;
  effectiveCommissionRate: number;
  rateSource: 'vendor' | 'category' | 'global';
  totalOrdersCount: number;
  deliveredOrdersCount: number;
  rtoOrCancelledCount: number;
  grossSales: number;
  adminCommission: number;
  netPayable: number;
  paidAmount: number;
  balanceDue: number;
}

export interface PlatformCommissionSummary {
  totalGrossSales: number;
  totalPlatformCommission: number;
  totalNetVendorPayable: number;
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
        grossAmount: calc.grossAmount,
        commissionRate: calc.commissionRate,
        adminCommissionAmount: calc.adminCommissionAmount,
        vendorNetPayout: calc.vendorNetPayout,
        isZeroed: calc.isZeroed,
        rtoReason: sub.rtoReason || order.rtoReason,
      });
    });
  });

  return rows.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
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
    const resolved = resolveEffectiveCommissionRate({ vendor, settings });

    let deliveredOrdersCount = 0;
    let rtoOrCancelledCount = 0;
    let grossSales = 0;
    let adminCommission = 0;
    let netPayable = 0;

    vRows.forEach((r) => {
      if (r.subOrderStatus === 'Delivered') {
        deliveredOrdersCount += 1;
      }
      if (r.isZeroed) {
        rtoOrCancelledCount += 1;
        return;
      }
      grossSales = roundCurrency(grossSales + r.grossAmount);
      adminCommission = roundCurrency(adminCommission + r.adminCommissionAmount);
      netPayable = roundCurrency(netPayable + r.vendorNetPayout);
    });

    const paidAmount = roundCurrency(paidByVendor.get(vendor.id) || 0);
    const balanceDue = roundCurrency(Math.max(0, netPayable - paidAmount));

    return {
      vendor,
      effectiveCommissionRate: resolved.rate,
      rateSource: resolved.source,
      totalOrdersCount: vRows.length,
      deliveredOrdersCount,
      rtoOrCancelledCount,
      grossSales,
      adminCommission,
      netPayable,
      paidAmount,
      balanceDue,
    };
  });

  const totalGrossSales = roundCurrency(
    orderRows.reduce((s, r) => s + (r.isZeroed ? 0 : r.grossAmount), 0)
  );
  const totalPlatformCommission = roundCurrency(
    orderRows.reduce((s, r) => s + r.adminCommissionAmount, 0)
  );
  const totalNetVendorPayable = roundCurrency(
    orderRows.reduce((s, r) => s + r.vendorNetPayout, 0)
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
      totalGrossSales,
      totalPlatformCommission,
      totalNetVendorPayable,
      totalSettledPayouts,
      totalPendingPayouts,
      deliveredSubOrdersCount,
      rtoSubOrdersCount,
    },
  };
}
