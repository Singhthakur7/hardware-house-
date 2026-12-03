import React from 'react';
import { Home, LayoutGrid, ShoppingCart, Wallet, User } from 'lucide-react';
import { TabId } from '../types/store';

interface BottomNavProps {
  activeTab: TabId;
  cartCount: number;
  onSelectTab: (tab: TabId) => void;
}

const TABS: { id: TabId; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'categories', label: 'Categories', Icon: LayoutGrid },
  { id: 'cart', label: 'Cart', Icon: ShoppingCart },
  { id: 'wallet', label: 'Wallet', Icon: Wallet },
  { id: 'profile', label: 'Profile', Icon: User },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  cartCount,
  onSelectTab,
}) => {
  return (
    <nav
      aria-label="Primary Navigation"
      className="shrink-0 bg-white border-t border-neutral-200 safe-bottom z-30"
    >
      <div className="grid grid-cols-5 h-[62px]">
        {TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className="relative flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors active:scale-95"
            >
              {/* Top orange active indicator line matching reference video */}
              {isActive && (
                <span className="absolute top-0 left-3 right-3 h-[3px] rounded-b-full bg-[#E85D1A]" />
              )}
              <div className="relative">
                <Icon
                  className={`w-[22px] h-[22px] transition-colors ${
                    isActive ? 'text-[#E85D1A] stroke-[2.2]' : 'text-neutral-600 stroke-[1.8]'
                  }`}
                />
                {id === 'cart' && cartCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#E85D1A] text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm">
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                )}
              </div>
              <span
                className={`text-[11px] leading-none whitespace-nowrap ${
                  isActive
                    ? 'font-semibold text-[#E85D1A]'
                    : 'font-medium text-neutral-600'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
