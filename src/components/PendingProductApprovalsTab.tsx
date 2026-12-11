import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  PackageCheck,
  Percent,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Product } from '../types/store';
import { ProductImage } from './HardwareArtwork';
import { formatRupees } from '../services/storeService';

interface PendingProductApprovalsTabProps {
  products: Product[];
  onApproveProduct: (
    product: Product,
    updates: {
      sellingPricesByVariantId: Record<string, number>;
      hsnCode: string;
      gstPercent: number;
    }
  ) => Promise<void>;
  onRejectProduct: (product: Product, reason: string) => Promise<void>;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface ProductReviewDraft {
  hsnCode: string;
  gstPercent: number;
  sellingPrices: Record<string, string>;
  markupPct: string;
}

const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];

export const PendingProductApprovalsTab: React.FC<
  PendingProductApprovalsTabProps
> = ({ products, onApproveProduct, onRejectProduct, onShowToast }) => {
  const [viewMode, setViewMode] = useState<'pending' | 'rejected'>('pending');
  const [drafts, setDrafts] = useState<Record<string, ProductReviewDraft>>({});
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const pendingProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.approvalStatus === 'pending_approval' ||
          p.approvalStatus === 'pending'
      ),
    [products]
  );

  const rejectedProducts = useMemo(
    () => products.filter((p) => p.approvalStatus === 'rejected'),
    [products]
  );

  const list = viewMode === 'pending' ? pendingProducts : rejectedProducts;

  const getDraft = (product: Product): ProductReviewDraft => {
    const existing = drafts[product.id];
    if (existing) return existing;
    const sellingPrices: Record<string, string> = {};
    (Array.isArray(product.variants) ? product.variants : []).forEach((v) => {
      const tp = Number(v.vendorPrice ?? v.price ?? product.vendorPrice ?? 0);
      const currentSell = Number(v.sellingPrice ?? v.price ?? 0);
      const suggested =
        currentSell > tp ? currentSell : Math.ceil(tp * 1.08);
      sellingPrices[v.id] = String(suggested || tp);
    });
    return {
      hsnCode: product.hsnCode || '',
      gstPercent: product.gstPercent ?? 18,
      sellingPrices,
      markupPct: '',
    };
  };

  const updateDraft = (
    product: Product,
    patch: Partial<ProductReviewDraft>
  ) => {
    const current = getDraft(product);
    setDrafts((prev) => ({
      ...prev,
      [product.id]: { ...current, ...patch },
    }));
  };

  const applyMarkupPercent = (product: Product, pct: number) => {
    const current = getDraft(product);
    const nextPrices: Record<string, string> = {};
    (Array.isArray(product.variants) ? product.variants : []).forEach((v) => {
      const tp = Number(v.vendorPrice ?? v.price ?? product.vendorPrice ?? 0);
      nextPrices[v.id] = String(Math.ceil(tp * (1 + pct / 100)));
    });
    updateDraft(product, {
      sellingPrices: nextPrices,
      markupPct: String(pct),
    });
  };

  const handleApprove = async (product: Product) => {
    const draft = getDraft(product);
    const sellingPricesByVariantId: Record<string, number> = {};

    for (const v of Array.isArray(product.variants) ? product.variants : []) {
      const tp = Number(v.vendorPrice ?? v.price ?? product.vendorPrice ?? 0);
      const sellVal = Number(draft.sellingPrices[v.id]);
      if (!sellVal || Number.isNaN(sellVal) || sellVal <= 0) {
        onShowToast(
          `Please enter a valid Selling Price for variant "${v.label}".`,
          'error'
        );
        return;
      }
      if (sellVal < tp) {
        onShowToast(
          `Selling Price (${formatRupees(sellVal)}) cannot be lower than Vendor TP (${formatRupees(tp)}) for "${v.label}".`,
          'error'
        );
        return;
      }
      sellingPricesByVariantId[v.id] = sellVal;
    }

    setBusyId(product.id);
    try {
      await onApproveProduct(product, {
        sellingPricesByVariantId,
        hsnCode: draft.hsnCode.trim().toUpperCase(),
        gstPercent: draft.gstPercent,
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
    } catch (err) {
      onShowToast(
        err instanceof Error && err.message
          ? err.message
          : 'Could not approve product. Please try again.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (product: Product) => {
    const reason = rejectReasonInput.trim();
    if (!reason) {
      onShowToast('Please enter a rejection reason for the vendor.', 'error');
      return;
    }
    setBusyId(product.id);
    try {
      await onRejectProduct(product, reason);
      setRejectingId(null);
      setRejectReasonInput('');
    } catch (err) {
      onShowToast(
        err instanceof Error && err.message
          ? err.message
          : 'Could not reject product. Please try again.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <span>Vendor Product Approval Queue</span>
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            Review vendor-submitted <strong className="text-white">TP (incl. GST)</strong>,
            verify HSN &amp; GST %, set customer-facing{' '}
            <strong className="text-amber-300">Selling Price (incl. GST)</strong>, and
            publish to the storefront. Pending products never appear to buyers until approved.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('pending')}
            className={`h-9 px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer ${
              viewMode === 'pending'
                ? 'bg-[#E85D1A] text-white'
                : 'bg-neutral-950 border border-neutral-800 text-neutral-300 hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Pending ({pendingProducts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('rejected')}
            className={`h-9 px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer ${
              viewMode === 'rejected'
                ? 'bg-rose-600 text-white'
                : 'bg-neutral-950 border border-neutral-800 text-neutral-300 hover:text-white'
            }`}
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>Rejected ({rejectedProducts.length})</span>
          </button>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-10 text-center space-y-2">
          <PackageCheck className="w-10 h-10 text-emerald-500 mx-auto" />
          <p className="text-sm font-extrabold text-white">
            {viewMode === 'pending'
              ? 'All caught up! No products pending approval.'
              : 'No rejected products.'}
          </p>
          <p className="text-xs text-neutral-400 max-w-md mx-auto">
            Whenever a vendor adds a new listing or edits their TP (incl. GST), it will
            automatically appear here for pricing &amp; GST verification before going live.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((product) => {
            const draft = getDraft(product);
            const isBusy = busyId === product.id;
            const isRejectOpen = rejectingId === product.id;

            return (
              <div
                key={product.id}
                className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-4"
              >
                {/* Product Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-neutral-800 pb-3.5">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-14 h-14 rounded-xl bg-neutral-950 border border-neutral-800 p-1.5 shrink-0 flex items-center justify-center overflow-hidden">
                      <ProductImage
                        imageUrl={product.images?.[0] || product.imageUrl}
                        artworkKey={product.artworkKey}
                        alt={product.name}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-[10px] font-black">
                          {product.vendorCode || 'V001'}
                        </span>
                        <span className="text-xs font-bold text-neutral-300">
                          {product.vendorName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            product.approvalStatus === 'rejected'
                              ? 'bg-rose-950 text-rose-300 border border-rose-800'
                              : 'bg-amber-950 text-amber-300 border border-amber-800'
                          }`}
                        >
                          {product.approvalStatus === 'rejected'
                            ? 'Rejected'
                            : 'Pending Approval'}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-white mt-1">
                        {product.name}
                      </h3>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        Category: {product.category} / {product.subCategory} · MOQ:{' '}
                        {product.moq} · Stock: {product.stock} · Photos:{' '}
                        {product.images?.length || (product.imageUrl ? 1 : 0)}
                      </p>
                      {product.rejectionReason && (
                        <p className="mt-1.5 text-[11px] text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Previous Rejection: {product.rejectionReason}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Quick Markup Presets */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="text-[10.5px] font-bold text-neutral-400 mr-1 inline-flex items-center gap-1">
                      <Percent className="w-3 h-3 text-[#E85D1A]" /> Quick Markup:
                    </span>
                    {[5, 8, 10, 15].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyMarkupPercent(product, pct)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                          draft.markupPct === String(pct)
                            ? 'bg-[#E85D1A] border-[#E85D1A] text-white'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-[#E85D1A]'
                        }`}
                      >
                        +{pct}%
                      </button>
                    ))}
                  </div>
                </div>

                {/* HSN & GST % Verification Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-neutral-950/70 border border-neutral-800 rounded-xl p-3">
                  <div>
                    <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                      Verify HSN Code
                    </label>
                    <input
                      type="text"
                      value={draft.hsnCode}
                      onChange={(e) =>
                        updateDraft(product, {
                          hsnCode: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="e.g. 83013000"
                      className="w-full h-9 px-3 rounded-lg bg-neutral-900 border border-neutral-700 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                      Verify GST %
                    </label>
                    <select
                      value={draft.gstPercent}
                      onChange={(e) =>
                        updateDraft(product, {
                          gstPercent: Number(e.target.value),
                        })
                      }
                      className="w-full h-9 px-3 rounded-lg bg-neutral-900 border border-neutral-700 text-xs font-bold text-white"
                    >
                      {GST_RATE_OPTIONS.map((rate) => (
                        <option key={rate} value={rate}>
                          {rate}% GST
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                      Custom Markup (%)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={200}
                        step="0.5"
                        value={draft.markupPct}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const n = Number(raw);
                          if (raw !== '' && !Number.isNaN(n) && n >= 0) {
                            applyMarkupPercent(product, n);
                          } else {
                            updateDraft(product, { markupPct: raw });
                          }
                        }}
                        placeholder="e.g. 12"
                        className="w-full h-9 px-3 rounded-lg bg-neutral-900 border border-neutral-700 text-xs font-bold text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Variants Pricing Table */}
                <div className="space-y-2">
                  {(Array.isArray(product.variants) ? product.variants : []).map((v) => {
                    const tp = Number(
                      v.vendorPrice ?? v.price ?? product.vendorPrice ?? 0
                    );
                    const sellStr = draft.sellingPrices[v.id] ?? String(tp);
                    const sellNum = Number(sellStr) || 0;
                    const marginAmt = Math.round((sellNum - tp) * 100) / 100;
                    const marginPct =
                      tp > 0 ? Math.round(((sellNum - tp) / tp) * 1000) / 10 : 0;

                    return (
                      <div
                        key={v.id}
                        className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center bg-neutral-950 border border-neutral-800 rounded-xl p-3 text-xs"
                      >
                        <div className="md:col-span-4 min-w-0">
                          <p className="font-bold text-white truncate">
                            {v.label}
                          </p>
                          <p className="text-[10.5px] font-mono text-neutral-400">
                            SKU: {v.sku || 'Auto'} · Stock: {v.stock}
                          </p>
                        </div>

                        <div className="md:col-span-3">
                          <span className="text-[10px] uppercase tracking-wider text-neutral-500 block">
                            Vendor TP (incl. GST)
                          </span>
                          <span className="text-sm font-extrabold text-neutral-200 tabular-nums">
                            {formatRupees(tp)}
                          </span>
                        </div>

                        <div className="md:col-span-3">
                          <label className="text-[10px] uppercase tracking-wider text-amber-400 font-bold block mb-1">
                            Selling Price (incl. GST) *
                          </label>
                          <input
                            type="number"
                            min={tp}
                            step="0.01"
                            value={sellStr}
                            onChange={(e) =>
                              updateDraft(product, {
                                sellingPrices: {
                                  ...draft.sellingPrices,
                                  [v.id]: e.target.value,
                                },
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg bg-neutral-900 border border-amber-500/50 text-sm font-extrabold text-amber-300 tabular-nums focus:outline-none focus:border-[#E85D1A]"
                          />
                        </div>

                        <div className="md:col-span-2 md:text-right tabular-nums">
                          <span className="text-[10px] uppercase tracking-wider text-neutral-500 block">
                            Admin Margin
                          </span>
                          <span
                            className={`text-xs font-extrabold ${
                              marginAmt >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {marginAmt >= 0 ? '+' : ''}
                            {formatRupees(marginAmt)} ({marginPct}%)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Inline Reject Reason Panel */}
                {isRejectOpen && (
                  <div className="bg-rose-950/40 border border-rose-800 rounded-xl p-3 space-y-2.5">
                    <label className="block text-xs font-bold text-rose-200">
                      Rejection Reason (Visible to Vendor) *
                    </label>
                    <input
                      type="text"
                      value={rejectReasonInput}
                      onChange={(e) => setRejectReasonInput(e.target.value)}
                      placeholder="e.g. Incorrect HSN code or blurry product photo. Please update and resubmit."
                      className="w-full h-9 px-3 rounded-lg bg-neutral-950 border border-rose-800 text-xs text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingId(null);
                          setRejectReasonInput('');
                        }}
                        className="h-8 px-3 rounded-lg bg-neutral-800 text-neutral-300 text-xs font-bold"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReject(product)}
                        className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                      >
                        {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Confirm Rejection</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Action Footer */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {!isRejectOpen && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRejectingId(product.id);
                        setRejectReasonInput(product.rejectionReason || '');
                      }}
                      className="h-10 px-4 rounded-xl bg-rose-950 hover:bg-rose-900 border border-rose-800 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleApprove(product)}
                    className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Publishing...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Approve &amp; Publish Live</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
