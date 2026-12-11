import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  Phone,
  Receipt,
  RefreshCw,
  Search,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  WalletRequestStatus,
  WalletTopUpRequest,
  walletService,
} from '../services/walletService';
import { formatRupees } from '../services/storeService';

interface WalletRequestsTabProps {
  onPendingCountChange?: (count: number) => void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

type StatusFilter = 'pending' | 'approved' | 'rejected' | 'all';

function formatRequestDateTime(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export const WalletRequestsTab: React.FC<WalletRequestsTabProps> = ({
  onPendingCountChange,
  onShowToast,
}) => {
  const [requests, setRequests] = useState<WalletTopUpRequest[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorText, setErrorText] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [processingAction, setProcessingAction] = useState<
    'approve' | 'reject' | null
  >(null);

  const loadRequests = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setErrorText('');
      try {
        const list = await walletService.fetchAllWalletRequests();
        setRequests(list);
        const pendingCount = list.filter((r) => r.status === 'pending').length;
        onPendingCountChange?.(pendingCount);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load wallet top-up requests.';
        setErrorText(msg);
      } finally {
        setLoading(false);
      }
    },
    [onPendingCountChange]
  );

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let pendingAmount = 0;
    let approvedAmount = 0;
    for (const r of requests) {
      if (r.status === 'pending') {
        pending += 1;
        pendingAmount += r.amount;
      } else if (r.status === 'approved') {
        approved += 1;
        approvedAmount += r.amount;
      } else if (r.status === 'rejected') {
        rejected += 1;
      }
    }
    return {
      pending,
      approved,
      rejected,
      all: requests.length,
      pendingAmount,
      approvedAmount,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((req) => {
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (!q) return true;
      return (
        req.buyerName.toLowerCase().includes(q) ||
        req.buyerPhone.toLowerCase().includes(q) ||
        req.utrReference.toLowerCase().includes(q) ||
        String(req.amount).includes(q)
      );
    });
  }, [requests, statusFilter, searchQuery]);

  const handleApprove = async (req: WalletTopUpRequest) => {
    if (processingId) return;
    setProcessingId(req.id);
    setProcessingAction('approve');
    try {
      const { newBalance } = await walletService.approveWalletTopUpRequest(
        req.id
      );
      onShowToast(
        `Approved & credited ${formatRupees(req.amount)} to ${req.buyerName}'s wallet (Balance: ${formatRupees(newBalance, true)})`,
        'success'
      );
      await loadRequests(true);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not approve request.';
      onShowToast(msg, 'error');
      await loadRequests(true);
    } finally {
      setProcessingId(null);
      setProcessingAction(null);
    }
  };

  const handleReject = async (req: WalletTopUpRequest) => {
    if (processingId) return;
    setProcessingId(req.id);
    setProcessingAction('reject');
    try {
      await walletService.rejectWalletTopUpRequest(req.id);
      onShowToast(
        `Rejected wallet top-up request of ${formatRupees(req.amount)} from ${req.buyerName}.`,
        'info'
      );
      await loadRequests(true);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not reject request.';
      onShowToast(msg, 'error');
      await loadRequests(true);
    } finally {
      setProcessingId(null);
      setProcessingAction(null);
    }
  };

  const renderStatusBadge = (status: WalletRequestStatus) => {
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-800/60">
          <CheckCircle2 className="w-3 h-3" />
          Approved
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-950 text-rose-300 border border-rose-800/60">
          <XCircle className="w-3 h-3" />
          Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-950 text-amber-300 border border-amber-800/60">
        <Clock className="w-3 h-3" />
        Pending
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header & KPI Strip */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#E85D1A]" />
            <span>Buyer Wallet Top-Up Requests</span>
          </h2>
          <p className="text-xs text-neutral-400 mt-0.5">
            Verify buyer UTR/transfer reference and click Approve &amp; Credit
            to add funds safely to their wallet balance.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0 tabular-nums">
          <div className="bg-amber-950/80 border border-amber-800/60 rounded-xl px-3 py-2">
            <span className="text-[10px] font-bold uppercase text-amber-300 block">
              Pending ({counts.pending})
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-white">
              {formatRupees(counts.pendingAmount)}
            </span>
          </div>
          <div className="bg-emerald-950/70 border border-emerald-800/60 rounded-xl px-3 py-2">
            <span className="text-[10px] font-bold uppercase text-emerald-300 block">
              Approved ({counts.approved})
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-emerald-300">
              {formatRupees(counts.approvedAmount)}
            </span>
          </div>
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 flex flex-col justify-between">
            <span className="text-[10px] font-bold uppercase text-neutral-400 block">
              Rejected
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-rose-300">
              {counts.rejected}
            </span>
          </div>
        </div>
      </div>

      {/* Filter Pills + Search + Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {(
            [
              { id: 'pending', label: 'Pending', count: counts.pending },
              { id: 'approved', label: 'Approved', count: counts.approved },
              { id: 'rejected', label: 'Rejected', count: counts.rejected },
              { id: 'all', label: 'All', count: counts.all },
            ] as Array<{ id: StatusFilter; label: string; count: number }>
          ).map((pill) => {
            const active = statusFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? 'bg-[#E85D1A] border-[#E85D1A] text-white'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <span>{pill.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-neutral-800 text-neutral-300'
                  }`}
                >
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search buyer, phone, UTR..."
              className="w-full h-9 pl-8.5 pr-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A]"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadRequests()}
            disabled={loading}
            className="h-9 px-3 rounded-xl bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-xs font-bold text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Error State */}
      {errorText && (
        <div className="rounded-2xl bg-rose-950/60 border border-rose-800/60 p-4 text-xs text-rose-200 font-semibold">
          {errorText}
        </div>
      )}

      {/* Loading / Empty / Data */}
      {loading ? (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-10 text-center space-y-2">
          <Loader2 className="w-6 h-6 text-[#E85D1A] animate-spin mx-auto" />
          <p className="text-xs text-neutral-400">
            Loading buyer wallet top-up requests...
          </p>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-10 text-center space-y-2">
          <Wallet className="w-8 h-8 text-neutral-500 mx-auto" />
          <p className="text-sm font-bold text-white">
            No {statusFilter === 'all' ? '' : statusFilter} wallet requests
          </p>
          <p className="text-xs text-neutral-400">
            {statusFilter === 'pending'
              ? 'All pending buyer wallet top-up requests have been processed.'
              : 'No matching wallet top-up requests found for this filter.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-950/80 border-b border-neutral-800 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">UTR / Reference</th>
                    <th className="px-4 py-3">Date &amp; Time</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/80 text-xs">
                  {filteredRequests.map((req) => {
                    const isBusy = processingId === req.id;
                    return (
                      <tr
                        key={req.id}
                        className="hover:bg-neutral-800/30 transition"
                      >
                        <td className="px-4 py-3 font-bold text-white">
                          {req.buyerName}
                        </td>
                        <td className="px-4 py-3 font-mono text-neutral-300">
                          {req.buyerPhone}
                        </td>
                        <td className="px-4 py-3 text-right font-extrabold text-emerald-400 tabular-nums text-sm">
                          {formatRupees(req.amount, true)}
                        </td>
                        <td className="px-4 py-3 font-mono text-neutral-300">
                          {req.utrReference ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-800 text-neutral-200 text-[11px]">
                              <Receipt className="w-3 h-3 text-neutral-400" />
                              {req.utrReference}
                            </span>
                          ) : (
                            <span className="text-neutral-500">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-neutral-400 whitespace-nowrap">
                          {formatRequestDateTime(req.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          {renderStatusBadge(req.status)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {req.status === 'pending' ? (
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={Boolean(processingId)}
                                onClick={() => void handleApprove(req)}
                                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                              >
                                {isBusy && processingAction === 'approve' ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>Approve &amp; Credit</span>
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(processingId)}
                                onClick={() => void handleReject(req)}
                                className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                              >
                                {isBusy && processingAction === 'reject' ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5" />
                                )}
                                <span>Reject</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-neutral-500">
                              {req.processedAt
                                ? formatRequestDateTime(req.processedAt)
                                : 'Processed'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Responsive Cards */}
          <div className="md:hidden space-y-3">
            {filteredRequests.map((req) => {
              const isBusy = processingId === req.id;
              return (
                <div
                  key={req.id}
                  className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-white truncate">
                        {req.buyerName}
                      </p>
                      <p className="text-xs font-mono text-neutral-400 flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3" />
                        <span>{req.buyerPhone}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-base font-extrabold text-emerald-400 tabular-nums">
                        {formatRupees(req.amount, true)}
                      </p>
                      <div className="mt-1">{renderStatusBadge(req.status)}</div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2 text-[11.5px] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">UTR / Reference</span>
                      <span className="font-mono font-semibold text-neutral-200 truncate">
                        {req.utrReference || '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">Requested On</span>
                      <span className="text-neutral-300">
                        {formatRequestDateTime(req.createdAt)}
                      </span>
                    </div>
                  </div>

                  {req.status === 'pending' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={Boolean(processingId)}
                        onClick={() => void handleApprove(req)}
                        className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        {isBusy && processingAction === 'approve' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Approve &amp; Credit</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(processingId)}
                        onClick={() => void handleReject(req)}
                        className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        {isBusy && processingAction === 'reject' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
