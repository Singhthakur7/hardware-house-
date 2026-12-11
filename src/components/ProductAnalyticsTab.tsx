import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Eye,
  PackageCheck,
  Search,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { Order, Product, Vendor } from '../types/store';
import {
  isOrderItemAvailable,
  isZeroCommissionStatus,
} from '../services/commissionService';
import { formatRupees } from '../services/storeService';
import { ProductImage } from './HardwareArtwork';

interface ProductAnalyticsTabProps {
  products: Product[];
  orders: Order[];
  vendors?: Vendor[];
  isSuperAdmin?: boolean;
}

type AnalyticsSortBy = 'units_sold' | 'views' | 'cart' | 'conversion';

export const ProductAnalyticsTab: React.FC<ProductAnalyticsTabProps> = ({
  products,
  orders,
  vendors = [],
  isSuperAdmin = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [vendorFilter, setVendorFilter] = useState('all');
  const [sortBy, setSortBy] = useState<AnalyticsSortBy>('units_sold');

  // Compute live ordered units per product from active orders so historical orders are also reflected
  const liveSoldUnitsByProduct = useMemo(() => {
    const map = new Map<string, number>();
    orders.forEach((order) => {
      if (isZeroCommissionStatus(order.orderStatus)) return;
      const subOrders = order.subOrders || [];
      if (subOrders.length > 0) {
        subOrders.forEach((sub) => {
          if (isZeroCommissionStatus(sub.status)) return;
          (sub.items || []).forEach((item) => {
            if (!item.productId || !isOrderItemAvailable(item)) return;
            const q = Math.max(1, Number(item.qty ?? item.quantity ?? 1));
            map.set(item.productId, (map.get(item.productId) || 0) + q);
          });
        });
      } else {
        (order.items || []).forEach((item) => {
          if (!item.productId || !isOrderItemAvailable(item)) return;
          const q = Math.max(1, Number(item.qty ?? item.quantity ?? 1));
          map.set(item.productId, (map.get(item.productId) || 0) + q);
        });
      }
    });
    return map;
  }, [orders]);

  const analyticsRows = useMemo(() => {
    const safeNum = (val: unknown, fallback = 0) => {
      const n = Number(val);
      return Number.isFinite(n) ? n : fallback;
    };
    return products.map((p) => {
      const views = Math.max(0, safeNum(p.productViews, 0));
      const addToCart = Math.max(0, safeNum(p.addToCartCount, 0));
      const dbSold = Math.max(0, safeNum(p.unitsSold, 0));
      const orderSold = liveSoldUnitsByProduct.get(p.id) || 0;
      const unitsSold = Math.max(dbSold, orderSold);
      const primarySku =
        p.sku ||
        p.variants?.[0]?.sku ||
        `HH-${(p.id || '').slice(0, 6).toUpperCase()}`;
      const vendorPrice = safeNum(p.vendorPrice ?? p.price, 0);
      const sellingPrice = safeNum(p.sellingPrice ?? p.price ?? vendorPrice, 0);
      const viewToCartRate =
        views > 0 ? Math.min(100, Math.round((addToCart / views) * 100)) : 0;

      return {
        product: p,
        sku: primarySku,
        views,
        addToCart,
        unitsSold,
        vendorPrice,
        sellingPrice,
        viewToCartRate,
        vendorRevenue: unitsSold * vendorPrice,
        sellingRevenue: unitsSold * sellingPrice,
      };
    });
  }, [products, liveSoldUnitsByProduct]);

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = analyticsRows.filter((r) => {
      if (
        isSuperAdmin &&
        vendorFilter !== 'all' &&
        r.product.vendorId !== vendorFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (r.product.name || '').toLowerCase().includes(q) ||
        (r.sku || '').toLowerCase().includes(q) ||
        (r.product.hsnCode || '').toLowerCase().includes(q) ||
        (isSuperAdmin &&
          ((r.product.vendorName || '').toLowerCase().includes(q) ||
            (r.product.vendorCode || '').toLowerCase().includes(q)))
      );
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'views') return b.views - a.views || b.unitsSold - a.unitsSold;
      if (sortBy === 'cart') {
        return b.addToCart - a.addToCart || b.unitsSold - a.unitsSold;
      }
      if (sortBy === 'conversion') {
        return b.viewToCartRate - a.viewToCartRate || b.unitsSold - a.unitsSold;
      }
      return b.unitsSold - a.unitsSold || b.views - a.views;
    });
  }, [analyticsRows, searchQuery, isSuperAdmin, vendorFilter, sortBy]);

  const totals = useMemo(() => {
    const totalViews = filteredAndSortedRows.reduce((s, r) => s + r.views, 0);
    const totalCartAdds = filteredAndSortedRows.reduce(
      (s, r) => s + r.addToCart,
      0
    );
    const totalUnitsSold = filteredAndSortedRows.reduce(
      (s, r) => s + r.unitsSold,
      0
    );
    const avgCartRate =
      totalViews > 0
        ? Math.min(100, Math.round((totalCartAdds / totalViews) * 100))
        : 0;
    return { totalViews, totalCartAdds, totalUnitsSold, avgCartRate };
  }, [filteredAndSortedRows]);

  return (
    <div className="space-y-4">
      {/* Header & 4 Summary KPI Cards */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-neutral-950 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#E85D1A]" />
            <span>
              {isSuperAdmin
                ? 'Platform Product Analytics (All Vendors)'
                : 'Your Product Performance Analytics'}
            </span>
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Real-time funnel tracking across Product Detail Views, Add-to-Cart actions, and total Units Sold.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-sky-50/70 border border-sky-200 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-sky-900">
                Product Views
              </span>
              <Eye className="w-4 h-4 text-sky-600" />
            </div>
            <p className="mt-1.5 text-xl font-black text-sky-950 tabular-nums">
              {totals.totalViews.toLocaleString('en-IN')}
            </p>
            <p className="text-[10px] text-sky-700 mt-0.5">
              Detail page opens
            </p>
          </div>

          <div className="rounded-2xl bg-orange-50/70 border border-orange-200 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-orange-900">
                Add to Cart Count
              </span>
              <ShoppingCart className="w-4 h-4 text-[#E85D1A]" />
            </div>
            <p className="mt-1.5 text-xl font-black text-[#E85D1A] tabular-nums">
              {totals.totalCartAdds.toLocaleString('en-IN')}
            </p>
            <p className="text-[10px] text-orange-700 mt-0.5">
              Buyer cart additions
            </p>
          </div>

          <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-900">
                Total Units Sold
              </span>
              <PackageCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="mt-1.5 text-xl font-black text-emerald-800 tabular-nums">
              {totals.totalUnitsSold.toLocaleString('en-IN')}
            </p>
            <p className="text-[10px] text-emerald-700 mt-0.5">
              Ordered quantity
            </p>
          </div>

          <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-indigo-900">
                View → Cart Rate
              </span>
              <TrendingUp className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="mt-1.5 text-xl font-black text-indigo-900 tabular-nums">
              {totals.avgCartRate}%
            </p>
            <p className="text-[10px] text-indigo-700 mt-0.5">
              Funnel engagement
            </p>
          </div>
        </div>

        {/* Search, Vendor Filter & Sort Controls */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products by name, SKU, or HSN..."
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-neutral-50 border border-neutral-200 text-xs text-neutral-900 focus:outline-none focus:border-[#E85D1A] focus:bg-white"
            />
          </div>

          {isSuperAdmin && vendors.length > 0 && (
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-neutral-50 border border-neutral-200 text-xs font-semibold text-neutral-800 focus:outline-none focus:border-[#E85D1A]"
            >
              <option value="all">All Vendors ({vendors.length})</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  [{v.vendorCode}] {v.shopName}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as AnalyticsSortBy)}
            className="h-10 px-3 rounded-xl bg-neutral-50 border border-neutral-200 text-xs font-bold text-neutral-800 focus:outline-none focus:border-[#E85D1A]"
          >
            <option value="units_sold">Sort: Top Units Sold</option>
            <option value="views">Sort: Most Product Views</option>
            <option value="cart">Sort: Most Added to Cart</option>
            <option value="conversion">Sort: Highest View → Cart %</option>
          </select>
        </div>
      </div>

      {/* Product Analytics Table */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden shadow-2xs">
        {filteredAndSortedRows.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            No products available for analytics yet.
          </div>
        ) : (
          <>
            {/* Mobile Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-neutral-100">
              {filteredAndSortedRows.map((row) => (
                <div key={row.product.id} className="p-3.5 space-y-3 bg-white">
                  <div className="flex items-start gap-2.5">
                    <div className="w-11 h-11 rounded-xl bg-neutral-100 border border-neutral-200 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                      <ProductImage
                        imageUrl={
                          row.product.images?.[0] || row.product.imageUrl
                        }
                        artworkKey={row.product.artworkKey}
                        alt={row.product.name}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-neutral-900 line-clamp-2">
                        {row.product.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[10.5px] font-mono text-neutral-500">
                        <span>SKU: {row.sku}</span>
                        {row.product.hsnCode && (
                          <span>· HSN: {row.product.hsnCode}</span>
                        )}
                      </div>
                      {isSuperAdmin && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-700 mt-1">
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[9.5px]">
                            {row.product.vendorCode || 'V001'}
                          </span>
                          <span className="truncate max-w-[160px]">
                            {row.product.vendorName}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                    <div className="rounded-xl bg-sky-50 border border-sky-200 py-1.5 px-2">
                      <span className="text-[10px] font-semibold text-sky-700 block">
                        Views
                      </span>
                      <span className="inline-flex items-center justify-center gap-1 text-xs font-extrabold text-sky-900 mt-0.5">
                        <Eye className="w-3 h-3 text-sky-600" />
                        {row.views.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="rounded-xl bg-orange-50 border border-orange-200 py-1.5 px-2">
                      <span className="text-[10px] font-semibold text-orange-700 block">
                        In Cart
                      </span>
                      <span className="inline-flex items-center justify-center gap-1 text-xs font-extrabold text-orange-900 mt-0.5">
                        <ShoppingCart className="w-3 h-3 text-[#E85D1A]" />
                        {row.addToCart.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 py-1.5 px-2">
                      <span className="text-[10px] font-semibold text-emerald-700 block">
                        Sold
                      </span>
                      <span className="inline-flex items-center justify-center gap-1 text-xs font-extrabold text-emerald-900 mt-0.5">
                        <PackageCheck className="w-3 h-3 text-emerald-600" />
                        {row.unitsSold.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs bg-neutral-50 border border-neutral-200/80 rounded-xl px-3 py-2 tabular-nums">
                    <div>
                      {isSuperAdmin ? (
                        <>
                          <span className="text-[10.5px] text-neutral-500 block">
                            Base: {formatRupees(row.vendorPrice)}
                          </span>
                          <span className="font-extrabold text-neutral-900">
                            Sell: {formatRupees(row.sellingPrice)}
                          </span>
                        </>
                      ) : (
                        <span className="font-extrabold text-neutral-900">
                          Base: {formatRupees(row.vendorPrice)}
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase tracking-wider text-neutral-500 block">
                        {isSuperAdmin ? 'Sales Volume' : 'Your Volume'}
                      </span>
                      <span className="text-sm font-extrabold text-neutral-900">
                        {formatRupees(
                          isSuperAdmin ? row.sellingRevenue : row.vendorRevenue
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[720px]">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-extrabold uppercase tracking-wider text-neutral-500">
                    <th className="py-3 px-4">Product &amp; SKU</th>
                    {isSuperAdmin && <th className="py-3 px-3">Vendor</th>}
                    <th className="py-3 px-3 text-right">
                      {isSuperAdmin
                        ? 'Vendor / Selling Price'
                        : 'Your Base Price'}
                    </th>
                    <th className="py-3 px-3 text-center">Product Views</th>
                    <th className="py-3 px-3 text-center">Add to Cart</th>
                    <th className="py-3 px-3 text-center">Units Sold</th>
                    <th className="py-3 px-4 text-right">
                      {isSuperAdmin
                        ? 'Sales Volume (Selling)'
                        : 'Your Sales Volume'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {filteredAndSortedRows.map((row) => (
                    <tr
                      key={row.product.id}
                      className="hover:bg-neutral-50/80 transition-colors"
                    >
                      <td className="py-3 px-4 align-middle">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-neutral-100 border border-neutral-200 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                            <ProductImage
                              imageUrl={
                                row.product.images?.[0] || row.product.imageUrl
                              }
                              artworkKey={row.product.artworkKey}
                              alt={row.product.name}
                              className="w-full h-full object-contain"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-neutral-900 line-clamp-1">
                              {row.product.name}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5 text-[10.5px] font-mono text-neutral-500">
                              <span>SKU: {row.sku}</span>
                              {row.product.hsnCode && (
                                <span>· HSN: {row.product.hsnCode}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {isSuperAdmin && (
                        <td className="py-3 px-3 align-middle">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px]">
                              {row.product.vendorCode || 'V001'}
                            </span>
                            <span className="truncate max-w-[125px]">
                              {row.product.vendorName}
                            </span>
                          </span>
                        </td>
                      )}

                      {/* Strict Dual Pricing Privacy */}
                      <td className="py-3 px-3 align-middle text-right tabular-nums">
                        {isSuperAdmin ? (
                          <div>
                            <span className="text-[11px] text-neutral-500">
                              Base: {formatRupees(row.vendorPrice)}
                            </span>
                            <span className="block font-extrabold text-neutral-900">
                              Sell: {formatRupees(row.sellingPrice)}
                            </span>
                          </div>
                        ) : (
                          <span className="font-extrabold text-neutral-900">
                            {formatRupees(row.vendorPrice)}
                          </span>
                        )}
                      </td>

                      {/* Views */}
                      <td className="py-3 px-3 align-middle text-center tabular-nums">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 font-extrabold">
                          <Eye className="w-3.5 h-3.5 text-sky-600" />
                          {row.views.toLocaleString('en-IN')}
                        </span>
                      </td>

                      {/* Add to Cart */}
                      <td className="py-3 px-3 align-middle text-center tabular-nums">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 text-orange-800 border border-orange-200 font-extrabold">
                          <ShoppingCart className="w-3.5 h-3.5 text-[#E85D1A]" />
                          {row.addToCart.toLocaleString('en-IN')}
                        </span>
                      </td>

                      {/* Units Sold */}
                      <td className="py-3 px-3 align-middle text-center tabular-nums">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-extrabold">
                          <PackageCheck className="w-3.5 h-3.5 text-emerald-600" />
                          {row.unitsSold.toLocaleString('en-IN')}
                        </span>
                      </td>

                      {/* Sales Volume (Vendor sees only vendor_price * unitsSold; Admin sees selling_price * unitsSold) */}
                      <td className="py-3 px-4 align-middle text-right font-extrabold text-neutral-900 tabular-nums">
                        {formatRupees(
                          isSuperAdmin ? row.sellingRevenue : row.vendorRevenue
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
