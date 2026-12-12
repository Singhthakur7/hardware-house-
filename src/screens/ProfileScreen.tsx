import React, { useRef } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  ClipboardList,
  Download,
  Gift,
  Heart,
  HelpCircle,
  LogOut,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Receipt,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  CustomerAuthSession,
  ProfileSubScreen,
  StoreSettings,
  UserProfile,
} from '../types/store';
import { formatRupees } from '../services/storeService';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface ProfileScreenProps {
  profile: UserProfile;
  settings: StoreSettings;
  walletBalance: number;
  ordersCount: number;
  wishlistCount: number;
  onEditProfile: () => void;
  onOpenWallet: () => void;
  onOpenSubScreen: (sub: ProfileSubScreen) => void;
  onOpenLogoutConfirm: () => void;
  onTriggerAdminPin: () => void;
  onOpenPortal: (portal: 'super-admin' | 'vendor-admin') => void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
  customerSession?: CustomerAuthSession | null;
  onOpenCustomerLogin?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  profile,
  settings,
  walletBalance,
  ordersCount,
  wishlistCount,
  onEditProfile,
  onOpenWallet,
  onOpenSubScreen,
  onOpenLogoutConfirm,
  onTriggerAdminPin,
  onOpenPortal,
  onShowToast,
  customerSession = null,
  onOpenCustomerLogin,
}) => {
  // Hidden Admin Panel trigger: 5 taps on footer within 3 seconds
  const tapTimestampsRef = useRef<number[]>([]);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const handleFooterTap = () => {
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((ts) => now - ts <= 3000);
    recent.push(now);
    tapTimestampsRef.current = recent;

    if (recent.length >= 5) {
      tapTimestampsRef.current = [];
      onTriggerAdminPin();
    }
  };

  const handleInstallClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) onShowToast('Hardware House app installed!', 'success');
    } else if (isIOS) {
      onShowToast(
        'Tap Safari Share icon → "Add to Home Screen" to install Hardware House.',
        'info'
      );
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#FAFAFB]">
      <div className="flex-1 overflow-y-auto no-scrollbar pb-8">
        {/* Orange Gradient Top Header (Exact Video Match + Verified Customer Session) */}
        <div className="brand-gradient safe-top px-4 pt-4 pb-5 text-white rounded-b-[22px] shadow-sm">
          {customerSession ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h1 className="text-[20px] font-extrabold text-white truncate">
                      {profile.name || customerSession.name}
                    </h1>
                    <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                  </div>
                  <p className="mt-0.5 text-[13px] font-medium text-orange-100 tabular-nums">
                    +91 {profile.phone || customerSession.phone}
                  </p>
                  {(profile.email || customerSession.email) && (
                    <p className="text-[11.5px] text-orange-100/90 truncate">
                      {profile.email || customerSession.email}
                    </p>
                  )}
                  {(profile.shopName || customerSession.shop_name) &&
                    (profile.shopName || customerSession.shop_name || '')
                      .trim()
                      .toLowerCase() !==
                      (profile.name || customerSession.name || '')
                        .trim()
                        .toLowerCase() && (
                      <p className="text-[11.5px] font-semibold text-white/95 truncate mt-0.5">
                        {profile.shopName || customerSession.shop_name}
                      </p>
                    )}
                  {(profile.gstin || customerSession.buyer_gstin) && (
                    <p className="mt-1 inline-flex items-center px-2 py-0.5 rounded-md bg-white/18 text-[10.5px] font-mono font-bold text-white tracking-wide">
                      GSTIN: {profile.gstin || customerSession.buyer_gstin}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onEditProfile}
                  className="shrink-0 px-3.5 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[12px] font-semibold backdrop-blur-xs active:scale-95 transition whitespace-nowrap"
                >
                  Edit Profile
                </button>
              </div>

              {/* Editable Address Bar matching reference video */}
              <button
                type="button"
                onClick={onEditProfile}
                className="mt-4 w-full px-3.5 py-2.5 rounded-xl bg-white/18 hover:bg-white/24 flex items-center justify-between gap-2 text-left transition active:scale-[0.99]"
              >
                <span className="text-[12.5px] text-white/95 truncate">
                  <span className="font-semibold">Add. </span>
                  {profile.address || 'Add delivery address at checkout'}
                </span>
                <Pencil className="w-4 h-4 text-white shrink-0" />
              </button>
            </>
          ) : (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="text-[20px] font-extrabold text-white truncate">
                    Welcome to {settings.storeName}
                  </h1>
                  <p className="mt-0.5 text-[12.5px] text-orange-100">
                    Sign in with mobile OTP to order &amp; view order history
                  </p>
                </div>
              </div>
              {onOpenCustomerLogin && (
                <button
                  type="button"
                  onClick={onOpenCustomerLogin}
                  className="w-full h-11 rounded-xl bg-white text-[#E85D1A] text-sm font-extrabold shadow-sm active:scale-[0.99] transition"
                >
                  Login with Mobile OTP
                </button>
              )}
            </div>
          )}
        </div>

        {/* 3 Quick Action Cards Row (Order History, Transactions, Help Center) */}
        <div className="px-4 mt-4 grid grid-cols-3 gap-2.5">
          {[
            {
              id: 'orders' as const,
              label: 'Order History',
              badge: ordersCount > 0 ? ordersCount : undefined,
              Icon: ClipboardList,
            },
            {
              id: 'transactions' as const,
              label: 'Transactions',
              badge: undefined,
              Icon: Receipt,
            },
            {
              id: 'help' as const,
              label: 'Help Center',
              badge: undefined,
              Icon: HelpCircle,
            },
          ].map(({ id, label, badge, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onOpenSubScreen(id)}
              className="relative bg-white rounded-2xl border border-neutral-200/70 py-3.5 px-2 flex flex-col items-center justify-center gap-2 shadow-2xs active:scale-95 transition"
            >
              {badge !== undefined && (
                <span className="absolute top-2 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E85D1A] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {badge}
                </span>
              )}
              <Icon className="w-[22px] h-[22px] text-neutral-700 stroke-[1.8]" />
              <span className="text-[11.5px] font-semibold text-neutral-800 whitespace-nowrap">
                {label}
              </span>
            </button>
          ))}
        </div>

        {/* Soft-Peach My Wallet Summary Card (Exact Video Match) */}
        <div className="px-4 mt-4">
          <div className="bg-[#FFF4EB] border border-[#FED7AA]/70 rounded-2xl overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={onOpenWallet}
              className="w-full px-4 py-3 flex items-center justify-between border-b border-[#FED7AA]/60 active:bg-orange-100/40 transition"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#E85D1A]/15 text-[#E85D1A] flex items-center justify-center">
                  <Wallet className="w-4 h-4" />
                </span>
                <span className="text-[14.5px] font-bold text-neutral-900">
                  My Wallet
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-neutral-600" />
            </button>

            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="text-[13.5px] text-neutral-700">
                Your Balance{' '}
                <span className="font-extrabold text-neutral-950 text-[15px] tabular-nums ml-1">
                  {formatRupees(walletBalance, true)}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenWallet}
                className="px-3.5 py-2 rounded-lg bg-white border border-neutral-200 text-[12px] font-bold text-neutral-800 shadow-2xs active:scale-95 transition whitespace-nowrap"
              >
                Add Balance
              </button>
            </div>
          </div>
        </div>

        {/* "Your Information" Card */}
        <section className="px-4 mt-5">
          <h2 className="text-[15px] font-bold text-neutral-900 mb-2.5">
            Your Information
          </h2>
          <div className="bg-white rounded-2xl border border-neutral-200/70 divide-y divide-neutral-100 shadow-2xs overflow-hidden">
            {[
              {
                id: 'transactions' as const,
                label: 'Recent Transactions',
                Icon: Receipt,
                extra: null,
              },
              {
                id: 'suggest' as const,
                label: 'Suggest a Product',
                Icon: MessageSquarePlus,
                extra: null,
              },
              {
                id: 'wishlist' as const,
                label: 'My Wishlist',
                Icon: Heart,
                extra:
                  wishlistCount > 0 ? (
                    <span className="text-xs font-bold text-[#E85D1A] tabular-nums">
                      {wishlistCount}
                    </span>
                  ) : null,
              },
            ].map(({ id, label, Icon, extra }) => (
              <button
                key={label}
                type="button"
                onClick={() => onOpenSubScreen(id)}
                className="w-full px-4 min-h-[52px] flex items-center justify-between gap-3 hover:bg-neutral-50 active:bg-neutral-100/70 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className="w-[19px] h-[19px] text-neutral-600 shrink-0 stroke-[1.8]" />
                  <span className="text-[13.5px] font-medium text-neutral-800 truncate">
                    {label}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {extra}
                  <ArrowUpRight className="w-4 h-4 text-neutral-400" />
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* "Other Information" Card */}
        <section className="px-4 mt-5">
          <h2 className="text-[15px] font-bold text-neutral-900 mb-2.5">
            Other Information
          </h2>
          <div className="bg-white rounded-2xl border border-neutral-200/70 divide-y divide-neutral-100 shadow-2xs overflow-hidden">
            {[
              {
                id: 'serviceable' as const,
                label: 'Serviceable Area List',
                Icon: MapPin,
              },
              {
                id: 'refer' as const,
                label: 'Refer & Earn',
                Icon: Gift,
              },
              {
                id: 'terms' as const,
                label: 'Terms & Privacy Policy',
                Icon: ShieldCheck,
              },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onOpenSubScreen(id)}
                className="w-full px-4 min-h-[52px] flex items-center justify-between gap-3 hover:bg-neutral-50 active:bg-neutral-100/70 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className="w-[19px] h-[19px] text-neutral-600 shrink-0 stroke-[1.8]" />
                  <span className="text-[13.5px] font-medium text-neutral-800 truncate">
                    {label}
                  </span>
                </div>
                <ArrowUpRight className="w-4 h-4 text-neutral-400 shrink-0" />
              </button>
            ))}

            {/* Optional In-App Install Row (only visible when installable and not already standalone) */}
            {!isInstalled && (isInstallable || isIOS) && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="w-full px-4 min-h-[52px] flex items-center justify-between gap-3 hover:bg-orange-50/50 active:bg-orange-50 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Download className="w-[19px] h-[19px] text-[#E85D1A] shrink-0 stroke-[1.9]" />
                  <span className="text-[13.5px] font-semibold text-[#E85D1A] truncate">
                    Install Hardware House App
                  </span>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#E85D1A] shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenLogoutConfirm}
              className="w-full px-4 min-h-[52px] flex items-center justify-between gap-3 hover:bg-rose-50/40 active:bg-rose-50 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <LogOut className="w-[19px] h-[19px] text-neutral-600 shrink-0 stroke-[1.8]" />
                <span className="text-[13.5px] font-medium text-neutral-800 truncate">
                  {customerSession ? 'Logout' : 'Reset Session'}
                </span>
              </div>
              <ArrowUpRight className="w-4 h-4 text-neutral-400 shrink-0" />
            </button>
          </div>
        </section>

        {/* Footer Caption — Tap 5 times within 3 seconds to open Hidden Admin PIN modal */}
        <div className="mt-7 px-4 text-center space-y-1.5">
          <button
            type="button"
            onClick={handleFooterTap}
            className="text-[12px] font-medium text-neutral-500 py-1.5 px-4 rounded-lg active:text-neutral-700"
          >
            {settings.storeName} •{' '}
            {!settings.location ||
            /dadri|greater noida|203207/i.test(settings.location)
              ? 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001'
              : settings.location}
          </button>
          <div className="flex items-center justify-center gap-3 text-[11px] text-neutral-400">
            <button
              type="button"
              onClick={() => onOpenPortal('vendor-admin')}
              className="hover:text-[#E85D1A] transition"
            >
              Vendor Portal
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onOpenPortal('super-admin')}
              className="hover:text-[#E85D1A] transition"
            >
              Super Admin
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
