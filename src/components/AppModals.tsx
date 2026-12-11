import React, { useState } from 'react';
import { BadgePercent, Bell, Check, Lock, X } from 'lucide-react';
import {
  NotificationItem,
  StoreSettings,
  UserProfile,
} from '../types/store';
import { isValidIndianGstin, normalizeIndianGstin } from '../lib/customerAuth';

interface NotificationsModalProps {
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  notifications,
  onClose,
  onMarkAllRead,
}) => (
  <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px] animate-fade-in">
    <div className="w-full max-w-[430px] bg-white rounded-t-3xl max-h-[82dvh] flex flex-col animate-slide-up shadow-2xl">
      <div className="w-10 h-1.5 rounded-full bg-neutral-300 mx-auto mt-3 mb-1 shrink-0" />
      <div className="px-5 py-3 border-b border-neutral-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bell className="w-5 h-5 text-[#E85D1A]" />
          <h2 className="text-[16px] font-bold text-neutral-900">Notifications</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onMarkAllRead}
            className="text-xs font-semibold text-[#E85D1A] px-2 py-1"
          >
            Mark all read
          </button>
          <button
            type="button"
            aria-label="Close notifications"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2.5 safe-bottom">
        {notifications.map((item) => (
          <div
            key={item.id}
            className={`p-3.5 rounded-2xl border ${
              item.read
                ? 'bg-white border-neutral-100'
                : 'bg-orange-50/50 border-orange-200/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13.5px] font-bold text-neutral-900">{item.title}</p>
              <span className="text-[10.5px] text-neutral-400 shrink-0">
                {item.time}
              </span>
            </div>
            <p className="mt-1 text-xs text-neutral-600 leading-relaxed">
              {item.message}
            </p>
          </div>
        ))}
      </div>
    </div>
  </div>
);

interface OffersModalProps {
  settings: StoreSettings;
  onClose: () => void;
  onGoToCategory: (catId: string) => void;
  onGoToWallet: () => void;
}

export const OffersModal: React.FC<OffersModalProps> = ({
  settings,
  onClose,
  onGoToCategory,
  onGoToWallet,
}) => (
  <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px] animate-fade-in">
    <div className="w-full max-w-[430px] bg-white rounded-t-3xl max-h-[82dvh] flex flex-col animate-slide-up shadow-2xl">
      <div className="w-10 h-1.5 rounded-full bg-neutral-300 mx-auto mt-3 mb-1 shrink-0" />
      <div className="px-5 py-3 border-b border-neutral-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BadgePercent className="w-5 h-5 text-[#E85D1A]" />
          <h2 className="text-[16px] font-bold text-neutral-900">
            Hardware House Offers
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close offers"
          onClick={onClose}
          className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-600"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 safe-bottom">
        <div className="p-4 rounded-2xl bg-[#FFF7ED] border border-orange-200/80">
          <span className="text-[10px] font-extrabold bg-[#FACC15] text-neutral-950 px-2 py-0.5 rounded">
            21% OFF
          </span>
          <h3 className="mt-2 text-[14.5px] font-bold text-neutral-900">
            Zincline Drywall Screw Wholesale Rate
          </h3>
          <p className="mt-1 text-xs text-neutral-600">
            Get 25×3.5mm Grey 1000 Pcs boxes at ₹235/box (MRP ₹299) on MOQ 5 units.
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToCategory('fasteners');
            }}
            className="mt-3 px-4 py-2 rounded-lg bg-[#E85D1A] text-white text-xs font-bold"
          >
            Shop Fasteners
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200/80">
          <span className="text-[10px] font-extrabold bg-[#16A34A] text-white px-2 py-0.5 rounded">
            FREE DELIVERY
          </span>
          <h3 className="mt-2 text-[14.5px] font-bold text-neutral-900">
            Zero Shipping Above ₹{(settings.freeDeliveryThreshold ?? 1500).toLocaleString('en-IN')}
          </h3>
          <p className="mt-1 text-xs text-neutral-600">
            Free site or shop delivery across Dadri, Greater Noida &amp; Surajpur.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200">
          <h3 className="text-[14.5px] font-bold text-neutral-900">
            Up to ₹250 Wallet Recharge Bonus
          </h3>
          <p className="mt-1 text-xs text-neutral-600">
            Recharge ₹2,500 for ₹100 extra or ₹5,000 for ₹250 bonus credit.
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToWallet();
            }}
            className="mt-3 px-4 py-2 rounded-lg bg-neutral-900 text-white text-xs font-bold"
          >
            Open Wallet
          </button>
        </div>
      </div>
    </div>
  </div>
);

interface EditProfileModalProps {
  profile: UserProfile;
  onSave: (updated: UserProfile) => void;
  onClose: () => void;
}

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  profile,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(profile.name || '');
  const [email, setEmail] = useState(profile.email || '');
  const [shopName, setShopName] = useState(profile.shopName || '');
  const [gstin, setGstin] = useState(profile.gstin || '');
  const [gstinError, setGstinError] = useState('');
  const [phone, setPhone] = useState(profile.phone || '');
  const [address, setAddress] = useState(profile.address || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const cleanGstin = normalizeIndianGstin(gstin);
    if (cleanGstin && !isValidIndianGstin(cleanGstin)) {
      setGstinError('Enter a valid 15-character GSTIN (e.g., 09ABCDE1234F1Z5) or leave blank.');
      return;
    }
    setGstinError('');
    onSave({
      ...profile,
      name: name.trim(),
      email: email.trim().toLowerCase() || profile.email,
      shopName: shopName.trim(),
      gstin: cleanGstin,
      phone: phone.replace(/\D/g, '').slice(-10) || profile.phone,
      address: address.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px] animate-fade-in">
      <div className="w-full max-w-[430px] max-h-[90dvh] flex flex-col bg-white rounded-t-3xl animate-slide-up shadow-2xl">
        <div className="w-10 h-1.5 rounded-full bg-neutral-300 mx-auto mt-3 mb-1 shrink-0" />
        <div className="px-5 py-3 border-b border-neutral-100 flex items-center justify-between shrink-0">
          <h2 className="text-[16px] font-bold text-neutral-900">Edit Profile</h2>
          <button
            type="button"
            aria-label="Close edit profile"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 overflow-y-auto safe-bottom">
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm focus:outline-none focus:border-[#E85D1A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Business / Firm Name <span className="text-neutral-400 font-normal">(Optional)</span>
            </label>
            <input
              type="text"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. Sharma Hardware & Plywood"
              className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm focus:outline-none focus:border-[#E85D1A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              GSTIN (15-digit GST Number){' '}
              <span className="text-neutral-400 font-normal">(Optional)</span>
            </label>
            <input
              type="text"
              maxLength={15}
              value={gstin}
              onChange={(e) => {
                setGstin(normalizeIndianGstin(e.target.value));
                if (gstinError) setGstinError('');
              }}
              placeholder="e.g. 09ABCDE1234F1Z5"
              className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm font-mono uppercase tracking-wide focus:outline-none focus:border-[#E85D1A]"
            />
            {gstinError ? (
              <p className="mt-1 text-[11px] font-semibold text-rose-600">
                {gstinError}
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-neutral-400">
                Saved GSTIN auto-fills at checkout &amp; prints on your Tax Invoice PDF.
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Email ID
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="yourname@gmail.com"
              className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm focus:outline-none focus:border-[#E85D1A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Mobile Number
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm focus:outline-none focus:border-[#E85D1A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Default Delivery Address
            </label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Shop / site address, City, Pincode"
              className="w-full p-3.5 rounded-xl border border-neutral-200 text-sm focus:outline-none focus:border-[#E85D1A] resize-none"
            />
          </div>
          <button
            type="submit"
            className="w-full h-[46px] rounded-xl bg-[#E85D1A] text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.985] transition"
          >
            <Check className="w-4 h-4" />
            <span>Save Changes</span>
          </button>
        </form>
      </div>
    </div>
  );
};

interface AdminPinModalProps {
  expectedPin: string;
  onUnlock: () => void;
  onClose: () => void;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({
  expectedPin,
  onUnlock,
  onClose,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.trim() === expectedPin) {
      setError('');
      onUnlock();
    } else {
      setError('Incorrect Admin PIN. Try again.');
      setPin('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px] animate-fade-in">
      <div className="w-full max-w-[340px] bg-white rounded-3xl p-5 shadow-2xl animate-scale-in">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-orange-50 text-[#E85D1A] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-[15.5px] font-bold text-neutral-900">
                Store Admin Access
              </h2>
              <p className="text-[11px] text-neutral-500">Enter 4-digit security PIN</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close PIN modal"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <input
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoFocus
            value={pin}
            onChange={(e) => {
              setPin(e.target.value);
              if (error) setError('');
            }}
            placeholder="••••"
            className="w-full h-12 px-4 rounded-xl border border-neutral-200 text-center text-xl font-extrabold tracking-[0.4em] focus:outline-none focus:border-[#E85D1A]"
          />
          {error && (
            <p className="text-xs font-semibold text-rose-600 text-center">{error}</p>
          )}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-xl bg-neutral-100 text-neutral-700 font-semibold text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-11 rounded-xl bg-[#E85D1A] text-white font-bold text-xs"
            >
              Unlock Dashboard
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface LogoutConfirmModalProps {
  onConfirm: () => void;
  onClose: () => void;
}

export const LogoutConfirmModal: React.FC<LogoutConfirmModalProps> = ({
  onConfirm,
  onClose,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px] animate-fade-in">
    <div className="w-full max-w-[340px] bg-white rounded-3xl p-5 shadow-2xl animate-scale-in text-center">
      <h2 className="text-[17px] font-bold text-neutral-900">Reset Session?</h2>
      <p className="mt-2 text-xs text-neutral-500 leading-relaxed">
        This will clear your current cart, wishlist, wallet balance, and reset profile
        fields to default. Placed orders and admin catalog items remain safe.
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="h-11 rounded-xl bg-neutral-100 text-neutral-700 font-semibold text-xs"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="h-11 rounded-xl bg-rose-600 text-white font-bold text-xs"
        >
          Reset Now
        </button>
      </div>
    </div>
  </div>
);
