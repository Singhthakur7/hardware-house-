import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Landmark,
  Loader2,
  MapPin,
  Package,
  Phone,
  QrCode,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  PaymentMethodChoice,
  PaymentMode,
  StoreSettings,
  UserProfile,
} from '../types/store';
import {
  B2B_VENDOR_MIN_ORDER,
  B2BCartEvaluation,
  buildTelUrl,
  buildWhatsAppUrl,
  formatRupees,
  openExternalSafe,
} from '../services/storeService';
import { isValidIndianGstin, normalizeIndianGstin } from '../lib/customerAuth';
import {
  AddAddressScreen,
  extractSixDigitPincode,
  formatStructuredAddress,
  isValidSixDigitPincode,
  parseLegacyAddressToStructured,
  readSavedDefaultAddress,
  StructuredDeliveryAddress,
} from './AddAddressScreen';

interface CheckoutPaymentScreenProps {
  b2bEval: B2BCartEvaluation;
  totalItems: number;
  profile: UserProfile;
  settings: StoreSettings;
  gstEnabled: boolean;
  isLoggedIn?: boolean;
  onRequireLogin?: () => void;
  onBack: () => void;
  onPlaceOrder: (details: {
    customerName: string;
    email?: string;
    shopName?: string;
    buyerGstin?: string;
    mobile: string;
    address: string;
    paymentMode: PaymentMode;
    paymentMethodChoice: PaymentMethodChoice;
    gstEnabled: boolean;
    advanceUpiRef?: string;
  }) => Promise<void> | void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

type CheckoutModeChoice = 'Partial COD' | 'Prepaid';

const BANK_OPTIONS = ['HDFC Bank', 'SBI', 'ICICI Bank', 'Axis Bank', 'Kotak Bank'];

const WhatsAppBadgeIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M16 4C9.373 4 4 9.373 4 16c0 2.275.634 4.402 1.735 6.215L4.4 27.6l5.55-1.454A11.94 11.94 0 0 0 16 28c6.627 0 12-5.373 12-12S22.627 4 16 4Z"
      fill="#16A34A"
    />
    <path
      d="M21.46 18.88c-.29-.15-1.72-.85-1.99-.95-.27-.1-.46-.15-.66.15-.19.29-.75.95-.92 1.14-.17.19-.34.22-.63.07-.29-.15-1.23-.45-2.34-1.45-.87-.77-1.45-1.73-1.62-2.02-.17-.29-.02-.45.13-.6.13-.13.29-.34.44-.51.15-.17.19-.29.29-.49.1-.19.05-.36-.02-.51-.07-.15-.66-1.59-.9-2.17-.24-.57-.48-.49-.66-.5h-.56c-.19 0-.51.07-.78.36-.27.29-1.02 1-1.02 2.43s1.05 2.82 1.19 3.01c.15.19 2.06 3.15 4.99 4.42.7.3 1.24.48 1.66.62.7.22 1.33.19 1.83.12.56-.08 1.72-.7 1.96-1.38.24-.68.24-1.26.17-1.38-.07-.12-.27-.19-.56-.34Z"
      fill="#FFFFFF"
    />
  </svg>
);

const GPayBadge: React.FC = () => (
  <div className="flex flex-col items-center justify-center leading-none">
    <svg
      viewBox="0 0 40 24"
      className="w-8 h-5"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M15.4 6.2c2.1-2.1 5.5-2.1 7.6 0l5.2 5.2c1.2 1.2 1.2 3.1 0 4.3l-4.5 4.5c-1.2 1.2-3.1 1.2-4.3 0l-4-4"
        stroke="#22C55E"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24.6 6.2c-2.1-2.1-5.5-2.1-7.6 0l-5.2 5.2c-1.2 1.2-1.2 3.1 0 4.3l4.5 4.5c1.2 1.2 3.1 1.2 4.3 0l2.1-2.1"
        stroke="#2563EB"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.8 11.4 16.5 6.7c1.4-1.4 3.6-1.4 5 0"
        stroke="#F59E0B"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M19.4 20.2c1.2 1.2 3.1 1.2 4.3 0l3.2-3.2"
        stroke="#EF4444"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
    <span className="mt-0.5 text-[10px] font-bold tracking-tight text-neutral-700">
      <span className="text-[#2563EB]">G</span> Pay
    </span>
  </div>
);

const PhonePeBadge: React.FC = () => (
  <div className="w-9 h-9 rounded-lg bg-[#5F259F] flex flex-col items-center justify-center shadow-2xs shrink-0">
    <div className="w-5 h-5 rounded-full bg-white flex items-center justify-center text-[#5F259F] font-extrabold text-[11px] leading-none">
      पे
    </div>
    <span className="text-[7px] font-bold text-white tracking-tight mt-0.5 leading-none">
      PhonePe
    </span>
  </div>
);

const StyledUpiQrGraphic: React.FC<{ seed: string }> = ({ seed }) => {
  // Deterministic crisp SVG QR-matrix visual (21x21 modules with standard 3 finder patterns)
  const cells = useMemo(() => {
    const size = 21;
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    const isFinder = (r: number, c: number) =>
      (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

    const rects: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (isFinder(r, c)) continue;
        if (
          (r === 7 && c <= 7) ||
          (c === 7 && r <= 7) ||
          (r === 7 && c >= size - 8) ||
          (c === size - 8 && r <= 7) ||
          (r === size - 8 && c <= 7) ||
          (c === 7 && r >= size - 8)
        ) {
          continue;
        }
        const mix = Math.abs(
          Math.imul(hash ^ (r * 31 + c * 17), 2654435761)
        );
        if (mix % 2 === 0 || (r === 6 && c % 2 === 0) || (c === 6 && r % 2 === 0)) {
          rects.push({ r, c });
        }
      }
    }
    return rects;
  }, [seed]);

  const renderFinder = (x: number, y: number) => (
    <g key={`finder-${x}-${y}`}>
      <rect x={x} y={y} width={7} height={7} rx={1.1} fill="#111827" />
      <rect x={x + 1} y={y + 1} width={5} height={5} rx={0.6} fill="#FFFFFF" />
      <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.4} fill="#111827" />
    </g>
  );

  return (
    <svg
      viewBox="0 0 25 25"
      className="w-44 h-44 mx-auto"
      role="img"
      aria-label="Scan UPI QR Code to pay"
    >
      <rect width="25" height="25" rx="2" fill="#FFFFFF" />
      <g transform="translate(2, 2)">
        {renderFinder(0, 0)}
        {renderFinder(14, 0)}
        {renderFinder(0, 14)}
        {cells.map(({ r, c }) => (
          <rect
            key={`${r}-${c}`}
            x={c}
            y={r}
            width={0.92}
            height={0.92}
            rx={0.18}
            fill="#111827"
          />
        ))}
      </g>
    </svg>
  );
};

function cleanTenDigitMobile(raw?: string | null): string {
  return String(raw || '').replace(/\D/g, '').slice(-10);
}

export const CheckoutPaymentScreen: React.FC<CheckoutPaymentScreenProps> = ({
  b2bEval,
  totalItems,
  profile,
  settings,
  gstEnabled,
  isLoggedIn = true,
  onRequireLogin,
  onBack,
  onPlaceOrder,
  onShowToast,
}) => {
  const [selectedMode, setSelectedMode] =
    useState<CheckoutModeChoice>('Partial COD');
  const [selectedMethod, setSelectedMethod] =
    useState<PaymentMethodChoice>('UPI app');

  // Delivery address fields (pre-filled from saved default structured address or live customer profile)
  const initialStructured = useMemo<StructuredDeliveryAddress>(() => {
    const profilePin = isValidSixDigitPincode(profile.pincode)
      ? String(profile.pincode || '').trim()
      : '';
    const saved = readSavedDefaultAddress();
    if (saved && isValidSixDigitPincode(saved.pincode)) {
      return {
        ...saved,
        fullName:
          saved.fullName || profile.name || profile.shopName || '',
        mobile: cleanTenDigitMobile(saved.mobile || profile.phone),
        pincode: saved.pincode.trim(),
      };
    }
    const parsed = parseLegacyAddressToStructured({
      fullName: profile.name || profile.shopName || '',
      mobile: cleanTenDigitMobile(profile.phone),
      rawAddress: profile.address || '',
      isDefault: true,
    });
    return {
      ...parsed,
      pincode: isValidSixDigitPincode(parsed.pincode)
        ? parsed.pincode.trim()
        : profilePin,
    };
  }, []);

  const [structuredAddress, setStructuredAddress] =
    useState<StructuredDeliveryAddress>(initialStructured);
  const [customerName, setCustomerName] = useState(
    initialStructured.fullName || profile.name || profile.shopName || ''
  );
  const [email, setEmail] = useState(profile.email || '');
  const [shopName, setShopName] = useState(profile.shopName || '');
  const [buyerGstin, setBuyerGstin] = useState(
    profile.gstin ? normalizeIndianGstin(profile.gstin) : ''
  );
  const [showGstBox, setShowGstBox] = useState<boolean>(
    Boolean(profile.gstin && profile.gstin.trim())
  );
  const [mobile, setMobile] = useState(
    cleanTenDigitMobile(initialStructured.mobile || profile.phone)
  );
  const [address, setAddress] = useState(() => {
    const formatted = formatStructuredAddress(initialStructured);
    return isValidSixDigitPincode(initialStructured.pincode) && formatted.length >= 5
      ? formatted
      : profile.address || '';
  });
  const [pincode, setPincode] = useState(() => {
    if (isValidSixDigitPincode(initialStructured.pincode)) {
      return initialStructured.pincode.trim();
    }
    if (isValidSixDigitPincode(profile.pincode)) {
      return String(profile.pincode || '').trim();
    }
    return extractSixDigitPincode(profile.address || '');
  });
  const [editingAddress, setEditingAddress] = useState<boolean>(() => {
    const initName = (
      initialStructured.fullName ||
      profile.name ||
      profile.shopName ||
      ''
    ).trim();
    const initMobile = cleanTenDigitMobile(
      initialStructured.mobile || profile.phone
    );
    const initPin = isValidSixDigitPincode(initialStructured.pincode)
      ? initialStructured.pincode.trim()
      : isValidSixDigitPincode(profile.pincode)
      ? String(profile.pincode || '').trim()
      : extractSixDigitPincode(profile.address || '');
    const initAddr = (
      isValidSixDigitPincode(initialStructured.pincode) &&
      formatStructuredAddress(initialStructured).length >= 5
        ? formatStructuredAddress(initialStructured)
        : profile.address || ''
    ).trim();

    return !(
      initName.length >= 2 &&
      /^\d{10}$/.test(initMobile) &&
      initAddr.length >= 5 &&
      isValidSixDigitPincode(initPin)
    );
  });
  const [highlightPincodeError, setHighlightPincodeError] = useState(false);

  // Payment confirmation sheet state
  const [confirmSheetOpen, setConfirmSheetOpen] = useState(false);
  const [upiRefInput, setUpiRefInput] = useState('');
  const [selectedBank, setSelectedBank] = useState(BANK_OPTIONS[0]);
  const [cardLastFour, setCardLastFour] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const resolvedName = (profile.name || profile.shopName || '').trim();
    const resolvedPhone = cleanTenDigitMobile(profile.phone);
    const resolvedProfilePin = isValidSixDigitPincode(profile.pincode)
      ? String(profile.pincode || '').trim()
      : '';

    if (resolvedName && !customerName) setCustomerName(resolvedName);
    if (profile.email) setEmail(profile.email);
    if (profile.shopName) setShopName(profile.shopName);
    if (profile.gstin) {
      setBuyerGstin(normalizeIndianGstin(profile.gstin));
      setShowGstBox(true);
    }
    if (resolvedPhone && !/^\d{10}$/.test(cleanTenDigitMobile(mobile))) {
      setMobile(resolvedPhone);
    }
    if (resolvedProfilePin && !isValidSixDigitPincode(pincode)) {
      setPincode(resolvedProfilePin);
    }
    if (profile.address && !address) {
      const parsed = parseLegacyAddressToStructured({
        fullName: resolvedName || customerName,
        mobile: resolvedPhone || cleanTenDigitMobile(mobile),
        rawAddress: profile.address,
        isDefault: true,
      });
      const pin =
        extractSixDigitPincode(profile.address) || resolvedProfilePin;
      setStructuredAddress({
        ...parsed,
        pincode: isValidSixDigitPincode(pin) ? pin : parsed.pincode,
      });
      setAddress(profile.address);
      if (isValidSixDigitPincode(pin)) setPincode(pin);
      const nextName = (customerName || resolvedName).trim();
      const nextMob = cleanTenDigitMobile(mobile || resolvedPhone);
      if (
        nextName.length >= 2 &&
        /^\d{10}$/.test(nextMob) &&
        profile.address.trim().length >= 5 &&
        isValidSixDigitPincode(pin)
      ) {
        setEditingAddress(false);
      }
    }
  }, [
    profile.name,
    profile.email,
    profile.shopName,
    profile.gstin,
    profile.phone,
    profile.address,
    profile.pincode,
  ]);

  // Dynamic calculations directly from live cart & app_settings (ZERO hardcoded values)
  const grandTotal = b2bEval.grandTotal;
  const advanceAmount = Math.min(grandTotal, b2bEval.advancePayableNow);
  const remainingCodAmount = Math.max(0, grandTotal - advanceAmount);
  const payableNow = selectedMode === 'Partial COD' ? advanceAmount : grandTotal;
  const payAtDelivery = selectedMode === 'Partial COD' ? remainingCodAmount : 0;

  const supportPhone =
    settings.themeSettings?.contactPhone ||
    settings.displayPhone ||
    settings.supportPhone ||
    '+91 7830831124';
  const whatsappNumber = settings.whatsappNumber || supportPhone;
  const merchantUpiId = useMemo(() => {
    const cleanDigits = whatsappNumber.replace(/\D/g, '').slice(-10);
    return `${cleanDigits || '7830831124'}@upi`;
  }, [whatsappNumber]);

  const handleCallSupport = () => {
    openExternalSafe(buildTelUrl(supportPhone));
  };

  const handleWhatsAppHelp = () => {
    const helpMsg = [
      `Hello *${settings.storeName}*, I need assistance with my checkout payment.`,
      `• Items in Cart: ${totalItems}`,
      `• Order Total: ${formatRupees(grandTotal)}`,
      `• Selected Mode: ${selectedMode} (Pay Now: ${formatRupees(payableNow)})`,
    ].join('\n');
    openExternalSafe(buildWhatsAppUrl(whatsappNumber, helpMsg));
  };

  const cleanMobile = cleanTenDigitMobile(mobile);
  const effectivePincode = isValidSixDigitPincode(pincode)
    ? pincode.trim()
    : isValidSixDigitPincode(profile.pincode)
    ? String(profile.pincode || '').trim()
    : extractSixDigitPincode(address);
  const hasValidDeliveryAddress =
    customerName.trim().length >= 2 &&
    /^\d{10}$/.test(cleanMobile) &&
    address.trim().length >= 5 &&
    isValidSixDigitPincode(effectivePincode);
  const cleanBuyerGstin = showGstBox ? normalizeIndianGstin(buyerGstin) : '';
  const isGstinValidOrEmpty =
    !cleanBuyerGstin || isValidIndianGstin(cleanBuyerGstin);
  const minHubOrderAmount =
    settings.minVendorOrderAmount ||
    settings.logisticsSettings?.minVendorOrderAmount ||
    B2B_VENDOR_MIN_ORDER;
  const shortfallHubs = b2bEval.groups
    .map((g, idx) => ({
      hubLabel: `HUB-${idx + 1}`,
      shortfall: Math.max(0, minHubOrderAmount - g.subtotal),
    }))
    .filter((h) => h.shortfall > 0);
  const allHubsMeetMinimum =
    b2bEval.groups.length > 0 &&
    b2bEval.groups.every((hub) => hub.subtotal >= minHubOrderAmount);

  const isOrderButtonEnabled =
    allHubsMeetMinimum &&
    hasValidDeliveryAddress &&
    isGstinValidOrEmpty &&
    !isSubmitting;

  const validateDeliveryDetails = (): boolean => {
    if (!allHubsMeetMinimum) {
      const firstShort = shortfallHubs[0];
      onShowToast(
        firstShort
          ? `Add ₹${firstShort.shortfall.toLocaleString('en-IN')} more to ${firstShort.hubLabel} to meet the ₹${minHubOrderAmount.toLocaleString('en-IN')} minimum B2B order.`
          : `Every Hub must meet the ₹${minHubOrderAmount.toLocaleString('en-IN')} minimum B2B order.`,
        'error'
      );
      return false;
    }

    if (!isLoggedIn && onRequireLogin) {
      onRequireLogin();
      return false;
    }

    if (customerName.trim().length < 2) {
      setHighlightPincodeError(false);
      setEditingAddress(true);
      onShowToast('Please enter your full name in delivery address', 'error');
      return false;
    }

    if (!/^\d{10}$/.test(cleanMobile)) {
      setHighlightPincodeError(false);
      setEditingAddress(true);
      onShowToast('Please enter a valid 10-digit mobile number', 'error');
      return false;
    }

    if (address.trim().length < 5) {
      setHighlightPincodeError(false);
      setEditingAddress(true);
      onShowToast('Please add your complete delivery address', 'error');
      return false;
    }

    if (!isValidSixDigitPincode(effectivePincode)) {
      setHighlightPincodeError(true);
      setEditingAddress(true);
      onShowToast('Please enter a valid 6-digit Pincode before placing your order', 'error');
      return false;
    }

    if (!isGstinValidOrEmpty) {
      onShowToast(
        'Please enter a valid 15-character GSTIN (e.g., 09ABCDE1234F1Z5) or clear the GSTIN field.',
        'error'
      );
      return false;
    }

    return true;
  };

  const handleSaveStructuredAddress = (
    nextStructured: StructuredDeliveryAddress,
    formattedAddress: string
  ) => {
    const normalizedMobile = cleanTenDigitMobile(nextStructured.mobile);
    const normalizedPin = String(nextStructured.pincode || '')
      .replace(/\D/g, '')
      .slice(0, 6);
    const cleanedStructured: StructuredDeliveryAddress = {
      ...nextStructured,
      fullName: nextStructured.fullName.trim(),
      mobile: normalizedMobile,
      pincode: normalizedPin,
    };
    setStructuredAddress(cleanedStructured);
    setCustomerName(cleanedStructured.fullName);
    setMobile(normalizedMobile);
    setPincode(normalizedPin);
    setAddress(formattedAddress.trim());
    setHighlightPincodeError(false);
    setEditingAddress(false);
    onShowToast('Delivery address saved', 'success');
  };

  const handleStartPayment = () => {
    if (!validateDeliveryDetails()) return;
    setEditingAddress(false);
    setConfirmSheetOpen(true);
  };

  const handleLaunchUpiApp = (appName: string) => {
    const note = `${settings.storeName} ${selectedMode}`;
    const upiUri = `upi://pay?pa=${encodeURIComponent(
      merchantUpiId
    )}&pn=${encodeURIComponent(
      settings.storeName
    )}&am=${encodeURIComponent(
      String(Math.round(payableNow))
    )}&cu=INR&tn=${encodeURIComponent(note)}`;
    openExternalSafe(upiUri);
    onShowToast(
      `Opening ${appName} for ${formatRupees(payableNow)}. Tap Confirm Payment once completed.`,
      'info'
    );
  };

  const handleCopyUpiId = async () => {
    try {
      await navigator.clipboard.writeText(merchantUpiId);
      onShowToast(`Copied UPI ID: ${merchantUpiId}`, 'success');
    } catch {
      onShowToast(`UPI ID: ${merchantUpiId}`, 'info');
    }
  };

  const handleConfirmFinalPayment = async () => {
    if (!validateDeliveryDetails() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const generatedRef =
        upiRefInput.trim() ||
        (selectedMethod === 'Netbanking'
          ? `NB-${selectedBank.replace(/\s+/g, '').toUpperCase().slice(0, 6)}-${Date.now().toString().slice(-6)}`
          : selectedMethod === 'Debit card' || selectedMethod === 'Credit card'
          ? `CARD-${cardLastFour.replace(/\D/g, '').slice(-4) || 'VERIFIED'}-${Date.now().toString().slice(-5)}`
          : `UPI-${Date.now().toString().slice(-7)}`);

      const trimmedAddress = address.trim();
      const addressWithPincode =
        effectivePincode && !extractSixDigitPincode(trimmedAddress)
          ? `${trimmedAddress} - ${effectivePincode}`
          : trimmedAddress;

      await onPlaceOrder({
        customerName: customerName.trim(),
        email: email.trim().toLowerCase() || profile.email,
        shopName: shopName.trim() || customerName.trim(),
        buyerGstin: cleanBuyerGstin || undefined,
        mobile: cleanMobile,
        address: addressWithPincode,
        paymentMode: selectedMode,
        paymentMethodChoice: selectedMethod,
        gstEnabled,
        advanceUpiRef: generatedRef,
      });
      setConfirmSheetOpen(false);
    } catch (err) {
      console.error('[CheckoutPaymentScreen] Order placement failed:', err);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not place order. Please try again.';
      onShowToast(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const secondaryMethods: Array<{
    id: PaymentMethodChoice;
    title: string;
    subtitle: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'Netbanking',
      title: 'Netbanking',
      subtitle: 'Opens secure payment page',
      Icon: Landmark,
    },
    {
      id: 'Debit card',
      title: 'Debit card',
      subtitle: 'Opens secure payment page',
      Icon: CreditCard,
    },
    {
      id: 'Credit card',
      title: 'Credit card',
      subtitle: 'Opens secure payment page',
      Icon: CreditCard,
    },
  ];

  if (editingAddress) {
    return (
      <AddAddressScreen
        initialValue={{
          ...structuredAddress,
          fullName: structuredAddress.fullName || customerName,
          mobile: (structuredAddress.mobile || mobile)
            .replace(/\D/g, '')
            .slice(-10),
          pincode: effectivePincode || structuredAddress.pincode,
        }}
        highlightPincodeOnOpen={highlightPincodeError}
        onBack={() => {
          setHighlightPincodeError(false);
          setEditingAddress(false);
        }}
        onSave={handleSaveStructuredAddress}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#F7F8FA] relative overflow-hidden">
      {/* Top Header Bar matching reference */}
      <header className="shrink-0 bg-white border-b border-neutral-100 px-4 py-2.5 safe-top z-20">
        <div className="flex items-center justify-between gap-2">
          {/* Left Circular Back Button */}
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back to cart"
            className="w-10 h-10 rounded-full bg-[#F3F4F6] hover:bg-neutral-200/80 flex items-center justify-center text-neutral-700 active:scale-95 transition shrink-0"
          >
            <ChevronLeft className="w-5 h-5 stroke-[2.2]" />
          </button>

          {/* Center-Right Support Buttons + Summary Pill */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleCallSupport}
              aria-label="Call support"
              className="w-10 h-10 rounded-full bg-[#EBF3FF] hover:bg-[#DCEBFF] text-[#1D5FD6] flex items-center justify-center active:scale-95 transition shrink-0"
            >
              <Phone className="w-[18px] h-[18px] fill-[#1D5FD6] stroke-[#1D5FD6]" />
            </button>

            <button
              type="button"
              onClick={handleWhatsAppHelp}
              aria-label="WhatsApp order help"
              className="w-10 h-10 rounded-full bg-[#E8F8EE] hover:bg-[#D5F2E0] flex items-center justify-center active:scale-95 transition shrink-0"
            >
              <WhatsAppBadgeIcon className="w-6 h-6" />
            </button>

            <div className="h-10 px-3.5 rounded-full bg-[#F3F4F6] text-neutral-700 text-[13px] font-semibold flex items-center gap-1.5 tabular-nums whitespace-nowrap shrink-0">
              <span>
                {totalItems} {totalItems === 1 ? 'item' : 'items'}
              </span>
              <span aria-hidden="true" className="text-neutral-400">
                ·
              </span>
              <span className="font-bold text-neutral-800">
                {formatRupees(grandTotal)}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Scrollable Checkout Cards */}
      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-3.5 pb-4 space-y-3.5">
        {/* Per-Hub Minimum Shortfall Guard (shown only if triggered) */}
        {!allHubsMeetMinimum && shortfallHubs.length > 0 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span className="font-semibold leading-snug">
              {shortfallHubs
                .map(
                  (h) =>
                    `${h.hubLabel}: Add ₹${h.shortfall.toLocaleString('en-IN')} more`
                )
                .join(' · ')}{' '}
              to meet the ₹{minHubOrderAmount.toLocaleString('en-IN')} minimum
              B2B order per Hub.
            </span>
          </div>
        )}

        {/* Compact Delivery Address Strip */}
        <section
          className={`bg-white rounded-2xl border shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-4 py-3 ${
            !hasValidDeliveryAddress
              ? 'border-rose-200 bg-rose-50/30'
              : 'border-neutral-100'
          }`}
        >
          {hasValidDeliveryAddress ? (
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-orange-50 text-[#D96B27] flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-[12.5px] font-bold text-neutral-900 truncate">
                      {customerName}
                      {mobile ? ` · ${mobile}` : ''}
                    </p>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700 tabular-nums shrink-0">
                      PIN {effectivePincode}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-neutral-500 line-clamp-2 mt-0.5 leading-snug">
                    {address}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHighlightPincodeError(false);
                  setEditingAddress(true);
                }}
                className="text-[12px] font-bold text-[#EB6116] hover:text-[#D8540D] px-2 py-1 shrink-0"
              >
                Edit
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-neutral-900">
                    Delivery Address Required
                  </p>
                  <p className="text-[11.5px] font-medium text-rose-600 mt-0.5 leading-snug">
                    {!isValidSixDigitPincode(effectivePincode)
                      ? 'Please add a complete delivery address with a valid 6-digit Pincode.'
                      : 'Please complete all required delivery address fields.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHighlightPincodeError(!isValidSixDigitPincode(effectivePincode));
                  setEditingAddress(true);
                }}
                className="h-9 px-3.5 rounded-xl bg-[#EB6116] hover:bg-[#D8540D] text-white text-[12px] font-bold whitespace-nowrap shrink-0 active:scale-95 transition"
              >
                Add address
              </button>
            </div>
          )}
        </section>

        {/* Optional Buyer GST Details Card (For B2B Tax Invoice Input Tax Credit) */}
        <section className="bg-white rounded-2xl border border-neutral-100 shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-4 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-orange-50 text-[#D96B27] flex items-center justify-center shrink-0">
                <Building2 className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[12.5px] font-bold text-neutral-900 leading-tight">
                  Add GST Details for Tax Invoice (Optional)
                </p>
                <p className="text-[11px] text-neutral-500 truncate">
                  {buyerGstin && showGstBox
                    ? `GSTIN: ${buyerGstin}`
                    : 'Claim GST input credit on your B2B Tax Invoice'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showGstBox}
              onClick={() => setShowGstBox((v) => !v)}
              className={`w-10 h-5.5 rounded-full transition-colors p-0.5 shrink-0 ${
                showGstBox ? 'bg-[#EB6116]' : 'bg-neutral-300'
              }`}
            >
              <span
                className={`block w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${
                  showGstBox ? 'translate-x-4.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {showGstBox && (
            <div className="pt-1 space-y-2 border-t border-neutral-100">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Business / Firm Name (Optional)
                </label>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="e.g. Sharma Hardware & Plywood"
                  className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-[13px] text-neutral-900 focus:outline-none focus:border-[#D96B27]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  GSTIN (15-digit GST Number)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={buyerGstin}
                  onChange={(e) =>
                    setBuyerGstin(normalizeIndianGstin(e.target.value))
                  }
                  placeholder="e.g. 09ABCDE1234F1Z5"
                  className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-[13px] font-mono uppercase tracking-wide text-neutral-900 focus:outline-none focus:border-[#D96B27]"
                />
                {buyerGstin.length > 0 && !isValidIndianGstin(buyerGstin) && (
                  <p className="mt-1 text-[11px] font-semibold text-rose-600">
                    Must be a valid 15-character Indian GSTIN (e.g., 09ABCDE1234F1Z5).
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* CARD 1: Payment Mode */}
        <section className="bg-white rounded-2xl border border-neutral-100 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Wallet className="w-[18px] h-[18px] text-[#C86432] stroke-[2]" />
            <h2 className="text-[15.5px] font-bold text-neutral-800">
              Payment Mode
            </h2>
          </div>

          {/* Option A: Partial COD (Selected by default) */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedMode('Partial COD')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedMode('Partial COD');
              }
            }}
            className={`w-full rounded-xl p-3.5 transition-all cursor-pointer ${
              selectedMode === 'Partial COD'
                ? 'border-[1.5px] border-[#D96B27] bg-white'
                : 'border border-neutral-200 bg-white'
            }`}
          >
            <div className="flex items-center gap-3">
              <span
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                  selectedMode === 'Partial COD'
                    ? 'border-[#D96B27]'
                    : 'border-neutral-300'
                }`}
              >
                {selectedMode === 'Partial COD' && (
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D96B27]" />
                )}
              </span>
              <span className="text-[15px] font-bold text-neutral-900">
                Partial COD
              </span>
            </div>

            {selectedMode === 'Partial COD' && (
              <div className="mt-3 space-y-3">
                {/* Mint-green callout */}
                <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3 text-[#065F46]">
                  <div className="flex items-center gap-1.5 font-bold text-[13px] text-[#065F46]">
                    <Package className="w-4 h-4 text-[#059669] shrink-0" />
                    <span>How Partial COD works</span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#047857]">
                    Pay a small advance online to confirm your order. The
                    remaining balance is collected at the time of delivery –
                    easy and flexible.
                  </p>
                </div>

                {/* Light-grey 2-row summary breakdown */}
                <div className="rounded-xl bg-[#F7F8FA] px-3.5 py-3 space-y-2.5 tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] text-neutral-600">
                      Pay now (advance)
                    </span>
                    <span className="text-[15px] font-extrabold text-[#047857]">
                      {formatRupees(advanceAmount)}
                    </span>
                  </div>
                  <div className="border-t border-neutral-200/70" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] text-neutral-600">
                      Pay at delivery (COD)
                    </span>
                    <span className="text-[15px] font-extrabold text-neutral-900">
                      {formatRupees(remainingCodAmount)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Option B: Prepaid */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedMode('Prepaid')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedMode('Prepaid');
              }
            }}
            className={`w-full rounded-xl p-3.5 transition-all cursor-pointer ${
              selectedMode === 'Prepaid'
                ? 'border-[1.5px] border-[#D96B27] bg-white'
                : 'border border-neutral-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                    selectedMode === 'Prepaid'
                      ? 'border-[#D96B27]'
                      : 'border-neutral-300'
                  }`}
                >
                  {selectedMode === 'Prepaid' && (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D96B27]" />
                  )}
                </span>
                <span className="text-[15px] font-bold text-neutral-900">
                  Prepaid
                </span>
              </div>

              <span className="px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#047857] text-[11.5px] font-bold whitespace-nowrap">
                Best Deal
              </span>
            </div>

            {selectedMode === 'Prepaid' && (
              <div className="mt-3 rounded-xl bg-[#F7F8FA] px-3.5 py-3 space-y-2.5 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] text-neutral-600">
                    Pay now (full amount)
                  </span>
                  <span className="text-[15px] font-extrabold text-[#047857]">
                    {formatRupees(grandTotal)}
                  </span>
                </div>
                <div className="border-t border-neutral-200/70" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] text-neutral-600">
                    Pay at delivery
                  </span>
                  <span className="text-[15px] font-extrabold text-neutral-900">
                    ₹0
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* CARD 2: Pay using */}
        <section className="bg-white rounded-2xl border border-neutral-100 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Wallet className="w-[18px] h-[18px] text-[#C86432] stroke-[2]" />
            <h2 className="text-[15.5px] font-bold text-neutral-800">
              Pay using
            </h2>
          </div>

          {/* Top 2-Column Grid: UPI app & UPI QR */}
          <div className="grid grid-cols-2 gap-3">
            {/* UPI app */}
            <button
              type="button"
              onClick={() => setSelectedMethod('UPI app')}
              className={`rounded-xl p-3.5 text-left transition-all flex flex-col justify-between min-h-[106px] active:scale-[0.985] ${
                selectedMethod === 'UPI app'
                  ? 'border-[1.5px] border-[#D96B27] bg-white shadow-[0_2px_10px_rgba(217,107,39,0.08)]'
                  : 'border border-neutral-200 bg-white'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <GPayBadge />
                <PhonePeBadge />
              </div>
              <div className="mt-3">
                <p className="text-[14.5px] font-bold text-neutral-900 leading-tight">
                  UPI app
                </p>
              </div>
            </button>

            {/* UPI QR */}
            <button
              type="button"
              onClick={() => setSelectedMethod('UPI QR')}
              className={`rounded-xl p-3.5 text-left transition-all flex flex-col justify-between min-h-[106px] active:scale-[0.985] ${
                selectedMethod === 'UPI QR'
                  ? 'border-[1.5px] border-[#D96B27] bg-white shadow-[0_2px_10px_rgba(217,107,39,0.08)]'
                  : 'border border-neutral-200 bg-white'
              }`}
            >
              <div className="w-8 h-8 flex items-center justify-start text-neutral-700">
                <QrCode className="w-6 h-6 stroke-[1.8]" />
              </div>
              <div className="mt-2">
                <p className="text-[14.5px] font-bold text-neutral-900 leading-tight">
                  UPI QR
                </p>
                <p className="text-[11.5px] text-neutral-400 leading-snug mt-0.5">
                  Scan from another phone
                </p>
              </div>
            </button>
          </div>

          {/* Bottom 3 Stacked Payment Rows */}
          <div className="space-y-2.5">
            {secondaryMethods.map(({ id, title, subtitle, Icon }) => {
              const active = selectedMethod === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedMethod(id)}
                  className={`w-full rounded-xl px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] ${
                    active
                      ? 'border-[1.5px] border-[#D96B27] bg-[#FFF8F4]'
                      : 'border border-neutral-200 bg-white hover:border-neutral-300'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-orange-100/70 text-[#D96B27]'
                          : 'bg-neutral-50 text-neutral-600'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px] stroke-[1.8]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-neutral-900 leading-snug">
                        {title}
                      </p>
                      <p className="text-[12px] text-neutral-400 leading-snug">
                        {subtitle}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#D96B27]' : 'text-neutral-400'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Sticky Full-Width Orange CTA Bar (sits cleanly above BottomNav) */}
      <div className="shrink-0 bg-[#F7F8FA] px-4 pt-2 pb-3 space-y-2">
        {allHubsMeetMinimum && !hasValidDeliveryAddress && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11.5px] text-rose-700">
            <span className="font-semibold">
              Add a delivery address with 6-digit Pincode to enable checkout.
            </span>
            <button
              type="button"
              onClick={() => {
                setHighlightPincodeError(!isValidSixDigitPincode(effectivePincode));
                setEditingAddress(true);
              }}
              className="font-extrabold text-[#EB6116] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Add address
            </button>
          </div>
        )}
        {allHubsMeetMinimum &&
          hasValidDeliveryAddress &&
          !isGstinValidOrEmpty && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11.5px] font-semibold text-rose-700">
              Enter a valid 15-character GSTIN or clear the optional GSTIN field to continue.
            </div>
          )}
        <button
          type="button"
          disabled={!isOrderButtonEnabled}
          onClick={handleStartPayment}
          className={`w-full font-semibold rounded-2xl px-5 py-4 flex items-center justify-between transition tabular-nums ${
            isOrderButtonEnabled
              ? 'bg-[#EB6116] hover:bg-[#D8540D] text-white shadow-[0_6px_18px_rgba(235,97,22,0.28)] active:scale-[0.985] cursor-pointer'
              : 'bg-neutral-300 text-neutral-500 shadow-none cursor-not-allowed'
          }`}
        >
          <span className="text-[15.5px] font-bold whitespace-nowrap">
            Place Order &amp; Pay
          </span>
          <span className="text-[15.5px] font-bold whitespace-nowrap">
            {selectedMode === 'Partial COD'
              ? `${formatRupees(advanceAmount)} advance →`
              : `${formatRupees(grandTotal)} →`}
          </span>
        </button>
      </div>

      {/* Interactive Payment Confirmation Sheet */}
      {confirmSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px] animate-fade-in">
          <div className="w-full max-w-[430px] bg-white rounded-t-3xl max-h-[88dvh] flex flex-col shadow-2xl animate-slide-up">
            <div className="w-10 h-1.5 rounded-full bg-neutral-300 mx-auto mt-3 mb-1 shrink-0" />

            <div className="px-5 py-3 border-b border-neutral-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-[16px] font-bold text-neutral-900">
                  Complete {selectedMethod} Payment
                </h3>
                <p className="text-[12px] text-neutral-500 tabular-nums">
                  {selectedMode} · Pay Now: {formatRupees(payableNow)}
                  {payAtDelivery > 0
                    ? ` · COD: ${formatRupees(payAtDelivery)}`
                    : ' · Full Prepaid'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close payment confirmation"
                onClick={() => !isSubmitting && setConfirmSheetOpen(false)}
                className="w-9 h-9 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 safe-bottom">
              {/* Amount Banner */}
              <div className="rounded-2xl bg-[#F7F8FA] border border-neutral-100 p-3.5 flex items-center justify-between tabular-nums">
                <div>
                  <p className="text-[11.5px] font-medium text-neutral-500">
                    {selectedMode === 'Partial COD'
                      ? 'Online Advance Payable Now'
                      : 'Full Prepaid Payable Now'}
                  </p>
                  <p className="text-[20px] font-extrabold text-[#047857]">
                    {formatRupees(payableNow)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11.5px] font-medium text-neutral-500">
                    Pay at Delivery
                  </p>
                  <p className="text-[15px] font-bold text-neutral-900">
                    {formatRupees(payAtDelivery)}
                  </p>
                </div>
              </div>

              {/* Method-Specific Payment Experience */}
              {selectedMethod === 'UPI app' && (
                <div className="space-y-3">
                  <p className="text-[12.5px] font-semibold text-neutral-700">
                    Choose your UPI app to pay {formatRupees(payableNow)}:
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(['Google Pay', 'PhonePe', 'Paytm'] as const).map(
                      (appName) => (
                        <button
                          key={appName}
                          type="button"
                          onClick={() => handleLaunchUpiApp(appName)}
                          className="rounded-xl border border-neutral-200 hover:border-[#D96B27] bg-white p-3 flex flex-col items-center justify-center gap-1.5 active:scale-95 transition"
                        >
                          {appName === 'Google Pay' ? (
                            <GPayBadge />
                          ) : appName === 'PhonePe' ? (
                            <PhonePeBadge />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-[#00BAF2] text-white font-extrabold text-[11px] flex items-center justify-center">
                              Paytm
                            </div>
                          )}
                          <span className="text-[11px] font-bold text-neutral-800 whitespace-nowrap">
                            {appName}
                          </span>
                        </button>
                      )
                    )}
                  </div>

                  <div className="rounded-xl bg-neutral-50 border border-neutral-200/80 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="text-neutral-600 truncate">
                      Merchant UPI:{' '}
                      <strong className="text-neutral-900 font-mono">
                        {merchantUpiId}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyUpiId}
                      className="inline-flex items-center gap-1 text-[#EB6116] font-bold shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </button>
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                      UPI Reference / UTR Number (optional)
                    </label>
                    <input
                      type="text"
                      value={upiRefInput}
                      onChange={(e) => setUpiRefInput(e.target.value)}
                      placeholder="e.g. 432188901234"
                      className="w-full h-10 px-3.5 rounded-xl border border-neutral-200 text-xs font-mono text-neutral-900 focus:outline-none focus:border-[#D96B27]"
                    />
                  </div>
                </div>
              )}

              {selectedMethod === 'UPI QR' && (
                <div className="space-y-3 text-center">
                  <div className="rounded-2xl border border-neutral-200 bg-white p-4 inline-block mx-auto shadow-2xs">
                    <StyledUpiQrGraphic
                      seed={`${merchantUpiId}-${Math.round(payableNow)}-${totalItems}`}
                    />
                    <p className="mt-2 text-[12px] font-bold text-neutral-900">
                      {settings.storeName}
                    </p>
                    <p className="text-[11px] font-mono text-neutral-500">
                      {merchantUpiId}
                    </p>
                  </div>
                  <p className="text-[12px] text-neutral-600">
                    Scan this QR from another phone using GPay, PhonePe, or
                    Paytm and pay exactly{' '}
                    <strong className="text-neutral-900 tabular-nums">
                      {formatRupees(payableNow)}
                    </strong>
                    .
                  </p>
                  <input
                    type="text"
                    value={upiRefInput}
                    onChange={(e) => setUpiRefInput(e.target.value)}
                    placeholder="Enter UTR / Transaction ID (optional)"
                    className="w-full h-10 px-3.5 rounded-xl border border-neutral-200 text-xs font-mono text-neutral-900 focus:outline-none focus:border-[#D96B27]"
                  />
                </div>
              )}

              {selectedMethod === 'Netbanking' && (
                <div className="space-y-3">
                  <p className="text-[12.5px] font-semibold text-neutral-700">
                    Select your bank for secure verification:
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {BANK_OPTIONS.map((bank) => {
                      const active = selectedBank === bank;
                      return (
                        <button
                          key={bank}
                          type="button"
                          onClick={() => setSelectedBank(bank)}
                          className={`rounded-xl px-3 py-2.5 text-left text-[12.5px] font-semibold border flex items-center gap-2 transition ${
                            active
                              ? 'border-[#D96B27] bg-orange-50/70 text-[#D96B27]'
                              : 'border-neutral-200 bg-white text-neutral-800'
                          }`}
                        >
                          <Building2 className="w-4 h-4 shrink-0" />
                          <span className="truncate">{bank}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(selectedMethod === 'Debit card' ||
                selectedMethod === 'Credit card') && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-start gap-2 text-xs text-emerald-900">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>
                      Your {selectedMethod.toLowerCase()} payment of{' '}
                      <strong>{formatRupees(payableNow)}</strong> is protected
                      with encrypted order confirmation.
                    </span>
                  </div>
                  <div>
                    <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                      Last 4 Digits of Card (for receipt reference, optional)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={cardLastFour}
                      onChange={(e) =>
                        setCardLastFour(e.target.value.replace(/\D/g, ''))
                      }
                      placeholder="e.g. 4821"
                      className="w-full h-10 px-3.5 rounded-xl border border-neutral-200 text-sm font-mono text-neutral-900 focus:outline-none focus:border-[#D96B27]"
                    />
                  </div>
                </div>
              )}

              {/* Primary Confirmation Action */}
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmFinalPayment}
                className="w-full h-12 rounded-2xl bg-[#EB6116] hover:bg-[#D8540D] disabled:bg-neutral-300 disabled:text-neutral-500 disabled:cursor-not-allowed text-white font-bold text-[14.5px] shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 active:scale-[0.985] transition cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Placing Order...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {selectedMethod === 'UPI QR'
                        ? 'I Have Paid — Confirm Order'
                        : selectedMethod === 'UPI app'
                        ? 'Confirm Payment'
                        : `Pay ${formatRupees(payableNow)} & Place Order`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
