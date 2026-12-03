import React, { useState } from 'react';
import { ArrowDownLeft, History } from 'lucide-react';
import { WalletTransaction } from '../types/store';
import { formatRupees } from '../services/storeService';
import { GoldCoinsIllustration } from '../components/HardwareArtwork';

interface WalletScreenProps {
  balance: number;
  transactions: WalletTransaction[];
  onAddMoney: (amount: number, bonus: number) => void;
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

export const WalletScreen: React.FC<WalletScreenProps> = ({
  balance,
  transactions,
  onAddMoney,
  onShowToast,
}) => {
  const [amountInput, setAmountInput] = useState<string>('1000');

  const numericAmount = parseInt(amountInput.replace(/\D/g, ''), 10) || 0;

  const calculateBonus = (amt: number) => {
    if (amt >= 5000) return 250;
    if (amt >= 2500) return 100;
    return 0;
  };

  const handleAddBalance = () => {
    if (numericAmount < 100) {
      onShowToast('Minimum wallet top-up is ₹100', 'error');
      return;
    }
    const bonus = calculateBonus(numericAmount);
    onAddMoney(numericAmount, bonus);
    setAmountInput('');
  };

  const handleApplyOffer = (minRecharge: number) => {
    setAmountInput(String(minRecharge));
    onShowToast(`Selected ₹${minRecharge} recharge offer! Tap Add Balance.`, 'info');
  };

  return (
    <div className="flex flex-col h-full bg-[#FAFAFB]">
      {/* Header matching video */}
      <header className="shrink-0 bg-white border-b border-neutral-100 safe-top">
        <div className="h-[54px] px-4 flex items-center justify-center">
          <h1 className="text-[17px] font-bold text-neutral-900">My Wallet</h1>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-6 space-y-4">
        {/* Orange Gradient Balance Card with Gold Coins (Exact Video Match) */}
        <div className="brand-gradient rounded-2xl p-5 text-white shadow-md shadow-orange-500/20 flex items-center justify-between relative overflow-hidden">
          <div className="z-10">
            <p className="text-[13.5px] font-medium text-orange-100">
              Available balance
            </p>
            <p className="mt-1.5 text-[32px] font-extrabold tracking-tight tabular-nums leading-none">
              {formatRupees(balance, true)}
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

        {/* Add Money To Wallet Card (Exact Video Match) */}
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
              min={100}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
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
                  onClick={() => setAmountInput(String(amount))}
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

          {/* Bonus Hint if eligible */}
          {calculateBonus(numericAmount) > 0 && (
            <p className="mt-4 text-xs font-semibold text-[#16A34A] text-center">
              + ₹{calculateBonus(numericAmount)} bonus will be credited automatically!
            </p>
          )}

          {/* Full-width Orange Add Balance Button */}
          <button
            type="button"
            onClick={handleAddBalance}
            className="mt-5 w-full h-[46px] rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white font-bold text-[14.5px] shadow-sm shadow-orange-500/20 active:scale-[0.985] transition"
          >
            Add Balance
          </button>
        </div>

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

        {/* Recent Wallet Activity Preview */}
        {transactions.length > 0 && (
          <section className="pt-1">
            <div className="flex items-center gap-1.5 mb-2.5">
              <History className="w-4 h-4 text-neutral-500" />
              <h2 className="text-[14px] font-bold text-neutral-900">
                Recent Wallet Activity
              </h2>
            </div>
            <div className="bg-white rounded-2xl border border-neutral-100 divide-y divide-neutral-100">
              {transactions.slice(0, 4).map((tx) => (
                <div
                  key={tx.id}
                  className="px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0">
                      <ArrowDownLeft className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-neutral-900 truncate">
                        {tx.title}
                      </p>
                      <p className="text-[11px] text-neutral-400">{tx.createdAt}</p>
                    </div>
                  </div>
                  <span className="text-[13.5px] font-bold text-[#16A34A] tabular-nums shrink-0">
                    +₹{(tx.amount + (tx.bonus || 0)).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
