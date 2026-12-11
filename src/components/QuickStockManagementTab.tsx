import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Package,
  RefreshCw,
  Search,
} from 'lucide-react';
import { Product, Vendor } from '../types/store';
import { formatRupees } from '../services/storeService';
import { ProductImage } from './HardwareArtwork';

interface QuickStockManagementTabProps {
  products: Product[];
  vendors?: Vendor[];
  isSuperAdmin?: boolean;
  onUpdateStockInline: (params: {
    productId: string;
    newStock: number;
    variantId?: string;
    sku?: string;
  }) => Promise<void>;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

interface StockRowItem {
  rowKey: string;
  productId: string;
  variantId?: string;
  sku: string;
  productName: string;
  variantLabel: string;
  hasMultipleVariants: boolean;
  hsnCode: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  vendorPrice: number;
  sellingPrice: number;
  currentStock: number;
  imageUrl?: string;
  artworkKey: Product['artworkKey'];
}

export const QuickStockManagementTab: React.FC<QuickStockManagementTabProps> = ({
  products,
  vendors = [],
  isSuperAdmin = false,
  onUpdateStockInline,
  onShowToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [vendorFilter, setVendorFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [draftStocks, setDraftStocks] = useState<Record<string, string>>({});
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null);
  const [isSavingAll, setIsSavingAll] = useState(false);

  const stockRows = useMemo<StockRowItem[]>(() => {
    const list: StockRowItem[] = [];
    products.forEach((p) => {
      const vars = Array.isArray(p.variants) && p.variants.length > 0 ? p.variants : [];
      if (vars.length <= 1) {
        const v0 = vars[0];
        const sku =
          (p.sku || v0?.sku || `HH-${p.id.slice(0, 6).toUpperCase()}`).trim();
        const stockVal =
          typeof p.stock === 'number' ? p.stock : Number(v0?.stock ?? 0);
        const vPrice = Number(
          v0?.vendorPrice ?? p.vendorPrice ?? p.price ?? 0
        );
        const sPrice = Number(
          v0?.sellingPrice ?? p.sellingPrice ?? p.price ?? vPrice
        );
        list.push({
          rowKey: `${p.id}::primary`,
          productId: p.id,
          variantId: v0?.id,
          sku,
          productName: p.name,
          variantLabel: v0?.label || p.unit || 'Standard Pack',
          hasMultipleVariants: false,
          hsnCode: p.hsnCode || '-',
          vendorId: p.vendorId,
          vendorCode: p.vendorCode || 'V001',
          vendorName: p.vendorName,
          vendorPrice: vPrice,
          sellingPrice: sPrice,
          currentStock: Math.max(0, stockVal),
          imageUrl: p.images?.[0] || p.imageUrl,
          artworkKey: p.artworkKey,
        });
      } else {
        vars.forEach((v, idx) => {
          const sku =
            (v.sku || p.sku || `HH-${p.id.slice(0, 6).toUpperCase()}-${idx + 1}`).trim();
          const vPrice = Number(
            v.vendorPrice ?? p.vendorPrice ?? v.price ?? p.price ?? 0
          );
          const sPrice = Number(
            v.sellingPrice ?? v.price ?? p.sellingPrice ?? p.price ?? vPrice
          );
          list.push({
            rowKey: `${p.id}::${v.id}`,
            productId: p.id,
            variantId: v.id,
            sku,
            productName: p.name,
            variantLabel: v.label || v.unit || `Variant ${idx + 1}`,
            hasMultipleVariants: true,
            hsnCode: p.hsnCode || '-',
            vendorId: p.vendorId,
            vendorCode: p.vendorCode || 'V001',
            vendorName: p.vendorName,
            vendorPrice: vPrice,
            sellingPrice: sPrice,
            currentStock: Math.max(0, Number(v.stock ?? 0)),
            imageUrl: p.images?.[0] || p.imageUrl,
            artworkKey: p.artworkKey,
          });
        });
      }
    });
    return list;
  }, [products]);

  // Sync draft stocks when products change (preserving unsaved edits only if still different)
  useEffect(() => {
    setDraftStocks((prev) => {
      const next: Record<string, string> = {};
      stockRows.forEach((r) => {
        if (prev[r.rowKey] !== undefined) {
          next[r.rowKey] = prev[r.rowKey];
        } else {
          next[r.rowKey] = String(r.currentStock);
        }
      });
      return next;
    });
  }, [stockRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stockRows.filter((row) => {
      if (isSuperAdmin && vendorFilter !== 'all' && row.vendorId !== vendorFilter) {
        return false;
      }
      if (stockFilter === 'out' && row.currentStock > 0) return false;
      if (stockFilter === 'low' && (row.currentStock === 0 || row.currentStock > 10)) {
        return false;
      }
      if (!q) return true;
      return (
        (row.sku || '').toLowerCase().includes(q) ||
        (row.productName || '').toLowerCase().includes(q) ||
        (row.variantLabel || '').toLowerCase().includes(q) ||
        (row.hsnCode || '').toLowerCase().includes(q) ||
        (isSuperAdmin &&
          ((row.vendorName || '').toLowerCase().includes(q) ||
            (row.vendorCode || '').toLowerCase().includes(q)))
      );
    });
  }, [stockRows, searchQuery, isSuperAdmin, vendorFilter, stockFilter]);

  const modifiedRows = useMemo(() => {
    return filteredRows.filter((r) => {
      const draftVal = Number(draftStocks[r.rowKey] ?? r.currentStock);
      return !Number.isNaN(draftVal) && draftVal !== r.currentStock;
    });
  }, [filteredRows, draftStocks]);

  const stats = useMemo(() => {
    const totalSkus = stockRows.length;
    const outOfStockCount = stockRows.filter((r) => r.currentStock <= 0).length;
    const lowStockCount = stockRows.filter(
      (r) => r.currentStock > 0 && r.currentStock <= 10
    ).length;
    const totalUnits = stockRows.reduce((s, r) => s + r.currentStock, 0);
    return { totalSkus, outOfStockCount, lowStockCount, totalUnits };
  }, [stockRows]);

  const handleUpdateSingleRow = async (row: StockRowItem) => {
    const rawVal = draftStocks[row.rowKey] ?? String(row.currentStock);
    const parsedStock = Math.max(0, Math.round(Number(rawVal) || 0));
    setSavingRowKey(row.rowKey);
    try {
      await onUpdateStockInline({
        productId: row.productId,
        newStock: parsedStock,
        variantId: row.hasMultipleVariants ? row.variantId : undefined,
        sku: row.sku,
      });
      setDraftStocks((prev) => ({
        ...prev,
        [row.rowKey]: String(parsedStock),
      }));
      onShowToast(
        `Stock updated for ${row.sku} (${row.productName}) → ${parsedStock} units`,
        'success'
      );
    } catch {
      onShowToast(`Could not update stock for ${row.sku}`, 'error');
    } finally {
      setSavingRowKey(null);
    }
  };

  const handleUpdateAllModified = async () => {
    if (modifiedRows.length === 0) return;
    setIsSavingAll(true);
    try {
      for (const row of modifiedRows) {
        const rawVal = draftStocks[row.rowKey] ?? String(row.currentStock);
        const parsedStock = Math.max(0, Math.round(Number(rawVal) || 0));
        await onUpdateStockInline({
          productId: row.productId,
          newStock: parsedStock,
          variantId: row.hasMultipleVariants ? row.variantId : undefined,
          sku: row.sku,
        });
        setDraftStocks((prev) => ({
          ...prev,
          [row.rowKey]: String(parsedStock),
        }));
      }
      onShowToast(
        `Updated stock for ${modifiedRows.length} SKU(s) successfully!`,
        'success'
      );
    } catch {
      onShowToast('Some stock updates could not be saved.', 'error');
    } finally {
      setIsSavingAll(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner & Summary Counters */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-neutral-950 flex items-center gap-2">
              <Package className="w-5 h-5 text-[#E85D1A]" />
              <span>Quick Inline Stock Management</span>
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Search by SKU or product name and update live inventory counts inline without opening product forms.
            </p>
          </div>

          {modifiedRows.length > 0 && (
            <button
              type="button"
              disabled={isSavingAll}
              onClick={handleUpdateAllModified}
              className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer shrink-0"
            >
              {isSavingAll ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>Update All Changed ({modifiedRows.length})</span>
            </button>
          )}
        </div>

        {/* 4 Compact Inventory KPI Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-neutral-50 border border-neutral-200 px-3.5 py-2.5">
            <p className="text-[11px] font-bold text-neutral-500">Total SKUs</p>
            <p className="text-lg font-black text-neutral-950 tabular-nums">
              {stats.totalSkus}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50/60 border border-emerald-200 px-3.5 py-2.5">
            <p className="text-[11px] font-bold text-emerald-800">
              Total Units in Stock
            </p>
            <p className="text-lg font-black text-emerald-700 tabular-nums">
              {stats.totalUnits.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="rounded-xl bg-amber-50/70 border border-amber-200 px-3.5 py-2.5">
            <p className="text-[11px] font-bold text-amber-800">
              Low Stock (1–10)
            </p>
            <p className="text-lg font-black text-amber-700 tabular-nums">
              {stats.lowStockCount}
            </p>
          </div>
          <div className="rounded-xl bg-rose-50/70 border border-rose-200 px-3.5 py-2.5">
            <p className="text-[11px] font-bold text-rose-800">
              Out of Stock (0)
            </p>
            <p className="text-lg font-black text-rose-700 tabular-nums">
              {stats.outOfStockCount}
            </p>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by SKU, Product Name, Variant, or HSN Code..."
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

          <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-xl shrink-0">
            {(
              [
                { id: 'all', label: 'All SKUs' },
                { id: 'low', label: 'Low Stock' },
                { id: 'out', label: 'Out of Stock' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStockFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  stockFilter === f.id
                    ? 'bg-white text-[#E85D1A] shadow-2xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Fast Inline Stock Table */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden shadow-2xs">
        {filteredRows.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            No matching products or SKUs found.
          </div>
        ) : (
          <>
            {/* Mobile Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-neutral-100">
              {filteredRows.map((row) => {
                const draftStr =
                  draftStocks[row.rowKey] ?? String(row.currentStock);
                const draftNum = Math.max(0, Math.round(Number(draftStr) || 0));
                const isChanged = draftNum !== row.currentStock;
                const isRowSaving = savingRowKey === row.rowKey;

                return (
                  <div
                    key={row.rowKey}
                    className={`p-3.5 space-y-3 transition-colors ${
                      isChanged ? 'bg-orange-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-11 h-11 rounded-xl bg-neutral-100 border border-neutral-200 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                        <ProductImage
                          imageUrl={row.imageUrl}
                          artworkKey={row.artworkKey}
                          alt={row.productName}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-neutral-900 line-clamp-2">
                          {row.productName}
                        </p>
                        <p className="text-[11px] text-neutral-500 mt-0.5">
                          Variant:{' '}
                          <span className="font-semibold text-neutral-700">
                            {row.variantLabel}
                          </span>
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="font-mono font-extrabold text-slate-900 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded text-[10.5px]">
                            {row.sku}
                          </span>
                          {row.hsnCode && row.hsnCode !== '-' && (
                            <span className="text-[10px] font-mono text-neutral-500">
                              HSN: {row.hsnCode}
                            </span>
                          )}
                          {isSuperAdmin && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-700">
                              <span className="px-1 py-0.5 rounded bg-slate-900 text-white font-mono text-[9.5px]">
                                {row.vendorCode}
                              </span>
                              <span className="truncate max-w-[110px]">
                                {row.vendorName}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs bg-neutral-50 border border-neutral-200/80 rounded-xl px-3 py-2">
                      <div className="tabular-nums">
                        {isSuperAdmin ? (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] text-neutral-500">
                              Base: {formatRupees(row.vendorPrice)}
                            </span>
                            <span className="font-extrabold text-neutral-900">
                              Sell: {formatRupees(row.sellingPrice)}
                            </span>
                          </div>
                        ) : (
                          <span className="font-extrabold text-neutral-900">
                            Base: {formatRupees(row.vendorPrice)}
                          </span>
                        )}
                      </div>
                      {row.currentStock <= 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-rose-600 shrink-0">
                          <AlertTriangle className="w-3 h-3" /> Out of Stock
                        </span>
                      ) : row.currentStock <= 10 ? (
                        <span className="text-[10.5px] font-bold text-amber-600 shrink-0">
                          Low ({row.currentStock})
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-semibold text-emerald-700 inline-flex items-center gap-0.5 shrink-0">
                          <CheckCircle2 className="w-3 h-3" /> In Stock
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftStocks((prev) => ({
                              ...prev,
                              [row.rowKey]: String(Math.max(0, draftNum - 1)),
                            }))
                          }
                          className="w-10 h-10 rounded-xl border border-neutral-200 bg-neutral-50 active:bg-neutral-200 text-neutral-800 font-extrabold text-sm flex items-center justify-center cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={draftStr}
                          onChange={(e) =>
                            setDraftStocks((prev) => ({
                              ...prev,
                              [row.rowKey]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleUpdateSingleRow(row);
                            }
                          }}
                          className={`w-20 h-10 px-2 rounded-xl border text-center font-mono font-extrabold text-sm tabular-nums focus:outline-none ${
                            isChanged
                              ? 'border-[#E85D1A] bg-white text-[#E85D1A] ring-2 ring-orange-500/15'
                              : row.currentStock <= 0
                              ? 'border-rose-300 bg-rose-50 text-rose-700'
                              : row.currentStock <= 10
                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                              : 'border-neutral-200 bg-white text-neutral-900'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraftStocks((prev) => ({
                              ...prev,
                              [row.rowKey]: String(draftNum + 1),
                            }))
                          }
                          className="w-10 h-10 rounded-xl border border-neutral-200 bg-neutral-50 active:bg-neutral-200 text-neutral-800 font-extrabold text-sm flex items-center justify-center cursor-pointer"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={isRowSaving}
                        onClick={() => handleUpdateSingleRow(row)}
                        className={`h-10 px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer flex-1 max-w-[140px] ${
                          isChanged
                            ? 'bg-[#E85D1A] hover:bg-[#D45012] text-white shadow-xs'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                      >
                        {isRowSaving ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Saving...</span>
                          </>
                        ) : (
                          <span>Update</span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-extrabold uppercase tracking-wider text-neutral-500">
                    <th className="py-3 px-4">SKU</th>
                    <th className="py-3 px-3">Product Name &amp; Variant</th>
                    {isSuperAdmin && <th className="py-3 px-3">Vendor</th>}
                    <th className="py-3 px-3 text-right">
                      {isSuperAdmin
                        ? 'Vendor / Selling Price'
                        : 'Your Base Price'}
                    </th>
                    <th className="py-3 px-3 text-center">Stock</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {filteredRows.map((row) => {
                    const draftStr =
                      draftStocks[row.rowKey] ?? String(row.currentStock);
                    const draftNum = Math.max(
                      0,
                      Math.round(Number(draftStr) || 0)
                    );
                    const isChanged = draftNum !== row.currentStock;
                    const isRowSaving = savingRowKey === row.rowKey;

                    return (
                      <tr
                        key={row.rowKey}
                        className={`transition-colors ${
                          isChanged
                            ? 'bg-orange-50/40'
                            : 'hover:bg-neutral-50/80'
                        }`}
                      >
                        {/* SKU */}
                        <td className="py-3 px-4 align-middle">
                          <span className="font-mono font-extrabold text-slate-900 bg-slate-100 border border-slate-200 px-2 py-1 rounded-lg text-[11.5px] inline-block">
                            {row.sku}
                          </span>
                          {row.hsnCode && row.hsnCode !== '-' && (
                            <span className="block text-[10px] font-mono text-neutral-500 mt-1">
                              HSN: {row.hsnCode}
                            </span>
                          )}
                        </td>

                        {/* Product Name */}
                        <td className="py-3 px-3 align-middle">
                          <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-xl bg-neutral-100 border border-neutral-200 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                              <ProductImage
                                imageUrl={row.imageUrl}
                                artworkKey={row.artworkKey}
                                alt={row.productName}
                                className="w-full h-full object-contain"
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-neutral-900 line-clamp-1">
                                {row.productName}
                              </p>
                              <p className="text-[11px] text-neutral-500">
                                Variant:{' '}
                                <span className="font-semibold text-neutral-700">
                                  {row.variantLabel}
                                </span>
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Vendor column (Super Admin only) */}
                        {isSuperAdmin && (
                          <td className="py-3 px-3 align-middle">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                              <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px]">
                                {row.vendorCode}
                              </span>
                              <span className="truncate max-w-[130px]">
                                {row.vendorName}
                              </span>
                            </span>
                          </td>
                        )}

                        {/* Price column (Strict Privacy: Vendors see ONLY vendorPrice) */}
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

                        {/* Inline Stock Number Input */}
                        <td className="py-3 px-3 align-middle">
                          <div className="flex flex-col items-center justify-center gap-1">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftStocks((prev) => ({
                                    ...prev,
                                    [row.rowKey]: String(
                                      Math.max(0, draftNum - 1)
                                    ),
                                  }))
                                }
                                className="w-7 h-8 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 font-bold text-xs flex items-center justify-center cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={draftStr}
                                onChange={(e) =>
                                  setDraftStocks((prev) => ({
                                    ...prev,
                                    [row.rowKey]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleUpdateSingleRow(row);
                                  }
                                }}
                                className={`w-20 h-8 px-2 rounded-lg border text-center font-mono font-extrabold text-xs tabular-nums focus:outline-none ${
                                  isChanged
                                    ? 'border-[#E85D1A] bg-white text-[#E85D1A] ring-2 ring-orange-500/15'
                                    : row.currentStock <= 0
                                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                                    : row.currentStock <= 10
                                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                                    : 'border-neutral-200 bg-white text-neutral-900'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftStocks((prev) => ({
                                    ...prev,
                                    [row.rowKey]: String(draftNum + 1),
                                  }))
                                }
                                className="w-7 h-8 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 font-bold text-xs flex items-center justify-center cursor-pointer"
                              >
                                +
                              </button>
                            </div>

                            {row.currentStock <= 0 ? (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600">
                                <AlertTriangle className="w-3 h-3" /> Out of
                                Stock
                              </span>
                            ) : row.currentStock <= 10 ? (
                              <span className="text-[10px] font-bold text-amber-600">
                                Low Stock ({row.currentStock})
                              </span>
                            ) : (
                              <span className="text-[10px] font-medium text-emerald-700 flex items-center gap-0.5">
                                <CheckCircle2 className="w-2.5 h-2.5" /> In
                                Stock
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Update Button */}
                        <td className="py-3 px-4 align-middle text-right">
                          <button
                            type="button"
                            disabled={isRowSaving}
                            onClick={() => handleUpdateSingleRow(row)}
                            className={`h-8 px-3.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                              isChanged
                                ? 'bg-[#E85D1A] hover:bg-[#D45012] text-white shadow-xs'
                                : 'bg-slate-900 hover:bg-slate-800 text-white'
                            }`}
                          >
                            {isRowSaving ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Saving...</span>
                              </>
                            ) : (
                              <span>Update</span>
                            )}
                          </button>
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
    </div>
  );
};
