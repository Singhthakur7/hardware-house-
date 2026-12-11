import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  History,
  Loader2,
  Receipt,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { CustomerAuthSession, UserProfile, WalletTransaction } from '../types/store';
import { formatRupees } from '../services/storeService';
import { GoldCoinsIllustration } from '../components/HardwareArtwork';
import {
  WalletRequestStatus,
  WalletTopUpRequest,
  walletService,
} from '../services/walletService';

interface WalletScreenProps {
  balance: number;
  transactions: WalletTransaction[];
  profile?: UserProfile;
  customerSession?: CustomerAuthSession | null;
  onBalanceSync?: (liveBalance: number) => void;
  onRequireLogin?: () => void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

const AMOUNT_CHIPS = [
  { amount: 500, popular: false },
  { amount: 1000, popular: true },
  { amount: 2000, popular: false },
  { amount: 3000, popular: false },
];

const RECHARGE_OFFERS = [
  {
    id: 'offer-2500',
    bonus: 100,
    minRecharge: 2500,
    title: '₹100 Wallet Bonus',
    subtitle: 'Get ₹100 wallet bonus in recharge of ₹2500',
  },
  {
    id: 'offer-5000',
    bonus: 250,
    minRecharge: 5000,
    title: '₹250 Wallet Bonus',
    subtitle: 'Get ₹250 wallet bonus in recharge of ₹5000',
  },
];

function formatDateTimeShort(iso: string): string {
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

export const WalletScreen: React.FC<WalletScreenProps> = ({
  balance,
  profile,
  customerSession,
  onBalanceSync,
  onRequireLogin,
  onShowToast,
}) => {
  const [liveBalance, setLiveBalance] = useState<number>(balance || 0);
  const [amountInput, setAmountInput] = useState<string>('1000');
  const [utrInput, setUtrInput] = useState<string>('');
  const [requests, setRequests] = useState<WalletTopUpRequest[]>([]);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [confirmationBanner, setConfirmationBanner] = useState<string>('');

  const buyerUserId = customerSession?.id || profile?.id || '';
  const buyerPhone = customerSession?.phone || profile?.phone || '';
  const buyerName =
    customerSession?.name || profile?.name || profile?.shopName || 'Customer';

  const parsedAmount = Number(amountInput);
  const numericAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;

  useEffect(() => {
    setLiveBalance(Number.isFinite(balance) && balance >= 0 ? balance : 0);
  }, [balance]);

  const loadWalletData = useCallback(
    async (silent = false) => {
      if (!buyerPhone && !buyerUserId) {
        setLiveBalance(0);
        onBalanceSync?.(0);
        setRequests([]);
        return;
      }
      if (!silent) setIsLoadingData(true);
      try {
        const [fetchedBalance, fetchedRequests] = await Promise.all([
          walletService.fetchCustomerWalletBalance({
            userId: buyerUserId,
            phone: buyerPhone,
          }),
          walletService.fetchBuyerWalletRequests({
            userId: buyerUserId,
            phone: buyerPhone,
          }),
        ]);
        setLiveBalance(fetchedBalance);
        onBalanceSync?.(fetchedBalance);
        setRequests(fetchedRequests);
      } catch {
        // Keep existing UI state if network temporarily unavailable
      } finally {
        setIsLoadingData(false);
      }
    },
    [buyerPhone, buyerUserId, onBalanceSync]
  );

  useEffect(() => {
    void loadWalletData();
  }, [loadWalletData]);

  const handleSubmitTopUpRequest = async () => {
    if (isSubmitting) return;

    if (!buyerPhone) {
      if (onRequireLogin) {
        onRequireLogin();
      } else {
        onShowToast('Please sign in to submit a wallet top-up request.', 'error');
      }
      return;
    }

    if (!Number.isFinite(numericAmount) || numericAmount < 1) {
      onShowToast('Please enter a valid amount of ₹1 or more', 'error');
      return;
    }

    setIsSubmitting(true);
    setConfirmationBanner('');
    try {
      const created = await walletService.createWalletTopUpRequest({
        userId: buyerUserId,
        buyerPhone,
        buyerName,
        amount: numericAmount,
        utrReference: utrInput.trim(),
      });

      const formattedAmt = created.amount.toLocaleString('en-IN');
      const successMessage = `Top-up request of ₹${formattedAmt} sent! Amount will be added to your wallet once approved by Admin.`;
      setConfirmationBanner(successMessage);
      onShowToast(successMessage, 'success');
      setAmountInput('');
      setUtrInput('');
      setRequests((prev) => [created, ...prev]);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not submit top-up request. Please try again.';
      onShowToast(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApplyOffer = (minRecharge: number) => {
    setAmountInput(String(minRecharge));
    onShowToast(
      `Selected ₹${minRecharge} recharge amount. Tap Add Balance to send request.`,
      'info'
    );
  };

  const renderStatusBadge = (status: WalletRequestStatus) => {
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          Approved
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3 h-3" />
          Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
        <Clock className="w-3 h-3" />
        Pending
      </span>
    );
  };

  return (
    <div className="flex flex-col h-full bg-[#FAFAFB]">
      {/* Header matching existing design */}
      <header className="shrink-0 bg-white border-b border-neutral-100 safe-top">
        <div className="h-[54px] px-4 flex items-center justify-between">
          <div className="w-8" />
          <h1 className="text-[17px] font-bold text-neutral-900">My Wallet</h1>
          <button
            type="button"
            onClick={() => void loadWalletData()}
            disabled={isLoadingData}
            aria-label="Refresh wallet balance and requests"
            className="w-8 h-8 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-500 active:scale-95 transition"
          >
            <RefreshCw
              className={`w-4 h-4 ${isLoadingData ? 'animate-spin' : ''}`}
            />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-6 space-y-4">
        {/* Orange Gradient Balance Card with Gold Coins */}
        <div className="brand-gradient rounded-2xl p-5 text-white shadow-md shadow-orange-500/20 flex items-center justify-between relative overflow-hidden">
          <div className="z-10">
            <p className="text-[13.5px] font-medium text-orange-100">
              Available balance
            </p>
            <p className="mt-1.5 text-[32px] font-extrabold tracking-tight tabular-nums leading-none">
              {formatRupees(liveBalance, true)}
            </p>
            <p className="mt-2.5 text-[11px] text-orange-100/90">
              Hardware House Contractor Credit
            </p>
          </div>
          <div className="z-10 shrink-0 -mr-1">
            <GoldCoinsIllustration className="w-[100px] h-[94px]" />
          </div>
          <div className="absolute -left-10 -bottom-12 w-36 h-36 rounded-full bg-white/10 pointer-events-none" />
        </div>

        {/* Add Money To Wallet Card */}
        <div className="bg-white rounded-2xl border border-neutral-200/70 p-4 shadow-2xs">
          <h2 className="text-[15px] font-bold text-neutral-900">
            Add Money To Wallet
          </h2>

          {/* ₹ Input Box */}
          <div className="mt-3 relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[17px] font-bold text-neutral-700">
              ₹
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                if (confirmationBanner) setConfirmationBanner('');
              }}
              placeholder="Enter amount"
              className="w-full h-[48px] pl-9 pr-4 rounded-xl border border-neutral-200 text-[16px] font-bold text-neutral-900 tabular-nums focus:outline-none focus:border-[#E85D1A]"
            />
          </div>

          {/* Selectable Amount Chips with "Popular" orange badge on ₹1000 */}
          <div className="mt-3.5 grid grid-cols-4 gap-2">
            {AMOUNT_CHIPS.map(({ amount, popular }) => {
              const isSelected = numericAmount === amount;
              return (
                <button
                  key={amount}
                  type="button"
                  onClick={() => {
                    setAmountInput(String(amount));
                    if (confirmationBanner) setConfirmationBanner('');
                  }}
                  className={`relative h-[44px] rounded-xl border text-[12.5px] font-bold tabular-nums transition active:scale-95 ${
                    isSelected
                      ? 'border-[#E85D1A] bg-orange-50/70 text-[#E85D1A]'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
                  }`}
                >
                  ₹ {amount}
                  {popular && (
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-[#E85D1A] text-white text-[9px] font-bold px-2 py-0.5 rounded-full leading-none shadow-2xs whitespace-nowrap">
                      Popular
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Optional UTR / Transaction Reference Input */}
          <div className="mt-5">
            <label className="block text-[11.5px] font-semibold text-neutral-600 mb-1.5">
              UTR / Transaction Reference (Optional)
            </label>
            <div className="relative">
              <Receipt className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={utrInput}
                onChange={(e) => setUtrInput(e.target.value)}
                placeholder="Enter UPI / Bank UTR reference (optional)"
                maxLength={64}
                className="w-full h-[44px] pl-10 pr-3.5 rounded-xl border border-neutral-200 text-[13px] font-mono text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 focus:outline-none focus:border-[#E85D1A]"
              />
            </div>
          </div>

          {/* Inline Success Confirmation Banner */}
          {confirmationBanner && (
            <div className="mt-3.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-start gap-2 text-[12px] text-emerald-800 font-medium leading-snug">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{confirmationBanner}</span>
            </div>
          )}

          {/* Full-width Orange Add Balance Button */}
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleSubmitTopUpRequest()}
            className="mt-4 w-full h-[46px] rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-60 text-white font-bold text-[14.5px] shadow-sm shadow-orange-500/20 active:scale-[0.985] transition flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Submitting Request...</span>
              </>
            ) : (
              <span>Add Balance</span>
            )}
          </button>
        </div>

        {/* Recent Wallet Requests List */}
        <section className="pt-0.5">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-1.5">
              <History className="w-4 h-4 text-neutral-500" />
              <h2 className="text-[14.5px] font-bold text-neutral-900">
                Recent Wallet Requests
              </h2>
            </div>
            {requests.length > 0 && (
              <span className="text-[11px] font-semibold text-neutral-500 tabular-nums">
                {requests.length}{' '}
                {requests.length === 1 ? 'request' : 'requests'}
              </span>
            )}
          </div>

          {isLoadingData && requests.length === 0 ? (
            <div className="bg-white rounded-2xl border border-neutral-100 p-5 text-center">
              <Loader2 className="w-5 h-5 text-[#E85D1A] animate-spin mx-auto" />
              <p className="mt-1.5 text-[12px] text-neutral-500">
                Loading wallet requests...
              </p>
            </div>
          ) : requests.length === 0 ? (
            <div className="bg-white rounded-2xl border border-neutral-100 p-4 text-center">
              <p className="text-[12.5px] font-semibold text-neutral-700">
                No wallet top-up requests yet
              </p>
              <p className="mt-0.5 text-[11.5px] text-neutral-400">
                Enter an amount above and tap Add Balance to request a wallet
                top-up.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-neutral-100 divide-y divide-neutral-100 shadow-2xs">
              {requests.map((req) => (
                <div
                  key={req.id}
                  className="px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[14px] font-extrabold text-neutral-900 tabular-nums">
                        {formatRupees(req.amount, true)}
                      </span>
                      {renderStatusBadge(req.status)}
                    </div>
                    <p className="text-[11px] text-neutral-400">
                      {formatDateTimeShort(req.createdAt)}
                    </p>
                    {req.utrReference && (
                      <p className="text-[11px] font-mono text-neutral-500 truncate">
                        UTR: {req.utrReference}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Wallet Recharge Offers (Coupon Cards with Vertical Orange Tear-Off Strips) */}
        <section>
          <h2 className="text-[15.5px] font-bold text-neutral-900 mb-3">
            Wallet recharge offers
          </h2>
          <div className="space-y-3">
            {RECHARGE_OFFERS.map((offer) => (
              <button
                key={offer.id}
                type="button"
                onClick={() => handleApplyOffer(offer.minRecharge)}
                className="w-full bg-white rounded-2xl border border-neutral-200/80 shadow-2xs overflow-hidden flex items-stretch text-left active:scale-[0.99] transition"
              >
                {/* Vertical Orange Tear-Off Strip */}
                <div className="w-[54px] shrink-0 bg-[#E85D1A] text-white flex items-center justify-center relative">
                  <span className="-rotate-90 text-[14px] font-extrabold tracking-tight whitespace-nowrap tabular-nums">
                    ₹{offer.bonus}
                  </span>
                  {/* Subtle perforated notch cutouts */}
                  <span className="w-3 h-3 rounded-full bg-[#FAFAFB] absolute -right-1.5 top-2" />
                  <span className="w-3 h-3 rounded-full bg-[#FAFAFB] absolute -right-1.5 bottom-2" />
                </div>

                {/* Coupon Text */}
                <div className="flex-1 px-4 py-3.5 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[14.5px] font-bold text-neutral-900">
                      {offer.title}
                    </h3>
                    <p className="mt-0.5 text-[12px] text-neutral-500">
                      {offer.subtitle}
                    </p>
                  </div>
                  <span className="text-[11px] font-bold text-[#E85D1A] shrink-0">
                    Apply
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
