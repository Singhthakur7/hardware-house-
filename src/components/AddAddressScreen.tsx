import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Flag,
  Home,
  Map,
  MapPin,
  Phone,
  Signpost,
  User,
} from 'lucide-react';

export interface StructuredDeliveryAddress {
  fullName: string;
  mobile: string;
  houseNo: string;
  street: string;
  area: string;
  landmark: string;
  city: string;
  pincode: string;
  district: string;
  state: string;
  isDefault: boolean;
}

export const DEFAULT_ADDRESS_STORAGE_KEY = 'hh_default_delivery_address_v1';

const INDIAN_STATES: string[] = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Andaman and Nicobar Islands',
  'Lakshadweep',
];

export function isValidSixDigitPincode(pin?: string | null): boolean {
  return /^\d{6}$/.test(String(pin || '').trim());
}

export function extractSixDigitPincode(text?: string | null): string {
  const match = String(text || '').match(/\b(\d{6})\b/);
  return match ? match[1] : '';
}

export function formatStructuredAddress(addr: StructuredDeliveryAddress): string {
  const parts: string[] = [];
  const pushClean = (val?: string) => {
    const t = String(val || '').trim();
    if (t) parts.push(t);
  };

  pushClean(addr.houseNo);
  pushClean(addr.street);
  pushClean(addr.area);
  if (addr.landmark.trim()) {
    pushClean(
      /^near\b/i.test(addr.landmark.trim())
        ? addr.landmark.trim()
        : `Near ${addr.landmark.trim()}`
    );
  }
  pushClean(addr.city);
  if (
    addr.district.trim() &&
    addr.district.trim().toLowerCase() !== addr.city.trim().toLowerCase()
  ) {
    pushClean(addr.district);
  }

  const statePin = [addr.state.trim(), addr.pincode.trim()]
    .filter(Boolean)
    .join(' - ');
  if (statePin) parts.push(statePin);

  return parts.join(', ');
}

export function readSavedDefaultAddress(): StructuredDeliveryAddress | null {
  try {
    const raw = window.localStorage.getItem(DEFAULT_ADDRESS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StructuredDeliveryAddress>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      fullName: String(parsed.fullName || ''),
      mobile: String(parsed.mobile || '').replace(/\D/g, '').slice(-10),
      houseNo: String(parsed.houseNo || ''),
      street: String(parsed.street || ''),
      area: String(parsed.area || ''),
      landmark: String(parsed.landmark || ''),
      city: String(parsed.city || ''),
      pincode: String(parsed.pincode || '').replace(/\D/g, '').slice(0, 6),
      district: String(parsed.district || ''),
      state: String(parsed.state || ''),
      isDefault: Boolean(parsed.isDefault ?? true),
    };
  } catch {
    return null;
  }
}

export function saveDefaultAddressToStorage(
  addr: StructuredDeliveryAddress
): void {
  try {
    window.localStorage.setItem(
      DEFAULT_ADDRESS_STORAGE_KEY,
      JSON.stringify(addr)
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function parseLegacyAddressToStructured(params: {
  fullName?: string;
  mobile?: string;
  rawAddress?: string;
  isDefault?: boolean;
}): StructuredDeliveryAddress {
  const raw = String(params.rawAddress || '').trim();
  const pin = extractSixDigitPincode(raw);
  const withoutPin = pin
    ? raw.replace(new RegExp(`[-–,\\s]*${pin}\\b`), '').trim()
    : raw;

  let detectedState = '';
  let bodyWithoutState = withoutPin;
  for (const st of INDIAN_STATES) {
    const re = new RegExp(`(?:,\\s*|^)${st.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    if (re.test(bodyWithoutState)) {
      detectedState = st;
      bodyWithoutState = bodyWithoutState.replace(re, '').trim().replace(/,\s*$/, '');
      break;
    }
  }
  if (!detectedState && /\bUP\b/i.test(bodyWithoutState)) {
    detectedState = 'Uttar Pradesh';
    bodyWithoutState = bodyWithoutState.replace(/,?\s*\bUP\b\s*$/i, '').trim();
  }

  const segments = bodyWithoutState
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let houseNo = '';
  let street = '';
  let area = '';
  let landmark = '';
  let city = '';
  let district = '';

  if (segments.length >= 4) {
    houseNo = segments[0];
    street = segments[1];
    area = segments[2];
    city = segments[segments.length - 1];
    if (segments.length >= 5) {
      const mid = segments.slice(3, -1);
      const nearIdx = mid.findIndex((m) => /^near\b/i.test(m));
      if (nearIdx >= 0) {
        landmark = mid[nearIdx];
        const rest = mid.filter((_, i) => i !== nearIdx);
        if (rest.length > 0) district = rest[rest.length - 1];
      } else {
        district = mid[mid.length - 1];
      }
    }
  } else if (segments.length === 3) {
    houseNo = segments[0];
    street = segments[1];
    city = segments[2];
  } else if (segments.length === 2) {
    street = segments[0];
    city = segments[1];
  } else if (segments.length === 1) {
    street = segments[0];
  }

  return {
    fullName: String(params.fullName || '').trim(),
    mobile: String(params.mobile || '').replace(/\D/g, '').slice(-10),
    houseNo,
    street,
    area,
    landmark,
    city,
    pincode: pin,
    district,
    state: detectedState,
    isDefault: Boolean(params.isDefault ?? true),
  };
}

interface AddAddressScreenProps {
  initialValue: StructuredDeliveryAddress;
  highlightPincodeOnOpen?: boolean;
  onBack: () => void;
  onSave: (
    structured: StructuredDeliveryAddress,
    formattedAddress: string
  ) => void;
}

type FieldErrors = Partial<Record<keyof StructuredDeliveryAddress, string>>;

export const AddAddressScreen: React.FC<AddAddressScreenProps> = ({
  initialValue,
  highlightPincodeOnOpen = false,
  onBack,
  onSave,
}) => {
  const [form, setForm] = useState<StructuredDeliveryAddress>(() => ({
    ...initialValue,
    mobile: initialValue.mobile.replace(/\D/g, '').slice(0, 10),
    pincode: initialValue.pincode.replace(/\D/g, '').slice(0, 6),
  }));

  const [errors, setErrors] = useState<FieldErrors>(() =>
    highlightPincodeOnOpen && !isValidSixDigitPincode(initialValue.pincode)
      ? { pincode: '6-digit Pincode is required' }
      : {}
  );

  const stateListId = useMemo(() => 'hh-add-address-indian-states', []);

  const updateField = <K extends keyof StructuredDeliveryAddress>(
    key: K,
    value: StructuredDeliveryAddress[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const validateAll = (): FieldErrors => {
    const nextErrors: FieldErrors = {};

    if (form.fullName.trim().length < 2) {
      nextErrors.fullName = 'Please enter full name';
    }

    const cleanMobile = form.mobile.replace(/\D/g, '');
    if (cleanMobile.length === 0) {
      nextErrors.mobile = 'Mobile number is required';
    } else if (!/^\d{10}$/.test(cleanMobile)) {
      nextErrors.mobile = 'Enter a valid 10-digit mobile number';
    }

    if (form.houseNo.trim().length < 1) {
      nextErrors.houseNo = 'House / Flat / Shop No. is required';
    }

    if (form.street.trim().length < 2) {
      nextErrors.street = 'Building / Street / Road is required';
    }

    if (form.area.trim().length < 2) {
      nextErrors.area = 'Area / Locality / Colony is required';
    }

    if (form.city.trim().length < 2) {
      nextErrors.city = 'City is required';
    }

    const cleanPin = form.pincode.replace(/\D/g, '');
    if (cleanPin.length === 0) {
      nextErrors.pincode = '6-digit Pincode is required';
    } else if (!/^\d{6}$/.test(cleanPin)) {
      nextErrors.pincode = 'Pincode must be exactly 6 digits';
    }

    if (form.state.trim().length < 2) {
      nextErrors.state = 'State is required';
    }

    return nextErrors;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors = validateAll();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const normalized: StructuredDeliveryAddress = {
      fullName: form.fullName.trim(),
      mobile: form.mobile.replace(/\D/g, '').slice(0, 10),
      houseNo: form.houseNo.trim(),
      street: form.street.trim(),
      area: form.area.trim(),
      landmark: form.landmark.trim(),
      city: form.city.trim(),
      pincode: form.pincode.replace(/\D/g, '').slice(0, 6),
      district: form.district.trim(),
      state: form.state.trim(),
      isDefault: form.isDefault,
    };

    if (normalized.isDefault) {
      saveDefaultAddressToStorage(normalized);
    }

    const formatted = formatStructuredAddress(normalized);
    onSave(normalized, formatted);
  };

  const inputShellClass = (hasError?: boolean) =>
    `flex items-center gap-3 h-[52px] px-3.5 rounded-xl border bg-white transition-colors ${
      hasError
        ? 'border-rose-500 ring-1 ring-rose-500/20'
        : 'border-neutral-200 focus-within:border-[#EB6116]'
    }`;

  return (
    <div className="flex flex-col h-full bg-[#F5F6F8] relative overflow-hidden">
      {/* Header matching exact reference: Orange ← + "Add address" */}
      <header className="shrink-0 bg-white border-b border-neutral-100 px-4 h-14 flex items-center gap-4 safe-top z-20">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to checkout"
          className="w-9 h-9 -ml-1.5 rounded-full hover:bg-orange-50 flex items-center justify-center text-[#EB6116] active:scale-95 transition shrink-0"
        >
          <ArrowLeft className="w-[22px] h-[22px] stroke-[2.2]" />
        </button>
        <h1 className="text-[18px] font-semibold text-neutral-900 tracking-[-0.01em]">
          Add address
        </h1>
      </header>

      {/* Scrollable Form Cards */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-8 space-y-4"
      >
        {/* CARD 1: Contact Details */}
        <section className="bg-white rounded-2xl border border-neutral-100 shadow-[0_1px_4px_rgba(15,23,42,0.06)] p-4 space-y-3.5">
          {/* Full name * */}
          <div>
            <div className={inputShellClass(Boolean(errors.fullName))}>
              <User className="w-[18px] h-[18px] text-neutral-500 shrink-0 stroke-[1.8]" />
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
                placeholder="Full name *"
                autoComplete="name"
                className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none"
              />
            </div>
            {errors.fullName && (
              <p className="mt-1 pl-1 text-[11.5px] font-medium text-rose-600">
                {errors.fullName}
              </p>
            )}
          </div>

          {/* Mobile number * */}
          <div>
            <div className={inputShellClass(Boolean(errors.mobile))}>
              <Phone className="w-[18px] h-[18px] text-neutral-500 shrink-0 stroke-[1.8]" />
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={form.mobile}
                onChange={(e) =>
                  updateField(
                    'mobile',
                    e.target.value.replace(/\D/g, '').slice(0, 10)
                  )
                }
                placeholder="Mobile number *"
                autoComplete="tel"
                className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none tabular-nums"
              />
            </div>
            <div className="mt-1 px-1 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-rose-600">
                {errors.mobile || ''}
              </span>
              <span className="text-[11.5px] text-neutral-500 tabular-nums shrink-0">
                {form.mobile.length}/10
              </span>
            </div>
          </div>
        </section>

        {/* CARD 2: Address Details */}
        <section className="bg-white rounded-2xl border border-neutral-100 shadow-[0_1px_4px_rgba(15,23,42,0.06)] p-4 space-y-3.5">
          {/* House / Flat / Shop No. * */}
          <div>
            <div className={inputShellClass(Boolean(errors.houseNo))}>
              <Home className="w-[18px] h-[18px] text-neutral-500 shrink-0 stroke-[1.8]" />
              <input
                type="text"
                value={form.houseNo}
                onChange={(e) => updateField('houseNo', e.target.value)}
                placeholder="House / Flat / Shop No. *"
                className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none"
              />
            </div>
            {errors.houseNo && (
              <p className="mt-1 pl-1 text-[11.5px] font-medium text-rose-600">
                {errors.houseNo}
              </p>
            )}
          </div>

          {/* Building / Street / Road * */}
          <div>
            <div className={inputShellClass(Boolean(errors.street))}>
              <Signpost className="w-[18px] h-[18px] text-neutral-500 shrink-0 stroke-[1.8]" />
              <input
                type="text"
                value={form.street}
                onChange={(e) => updateField('street', e.target.value)}
                placeholder="Building / Street / Road *"
                className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none"
              />
            </div>
            {errors.street && (
              <p className="mt-1 pl-1 text-[11.5px] font-medium text-rose-600">
                {errors.street}
              </p>
            )}
          </div>

          {/* Area / Locality / Colony * */}
          <div>
            <div className={inputShellClass(Boolean(errors.area))}>
              <Building2 className="w-[18px] h-[18px] text-neutral-500 shrink-0 stroke-[1.8]" />
              <input
                type="text"
                value={form.area}
                onChange={(e) => updateField('area', e.target.value)}
                placeholder="Area / Locality / Colony *"
                className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none"
              />
            </div>
            {errors.area && (
              <p className="mt-1 pl-1 text-[11.5px] font-medium text-rose-600">
                {errors.area}
              </p>
            )}
          </div>

          {/* Landmark (recommended) */}
          <div>
            <div className={inputShellClass(false)}>
              <Flag className="w-[18px] h-[18px] text-neutral-500 shrink-0 stroke-[1.8]" />
              <input
                type="text"
                value={form.landmark}
                onChange={(e) => updateField('landmark', e.target.value)}
                placeholder="Landmark (recommended)"
                className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none"
              />
            </div>
            <p className="mt-1 pl-1 text-[11.5px] text-neutral-500">
              e.g. near a temple, school or shop
            </p>
          </div>

          {/* 2-Column Row: City * | Pincode * */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className={inputShellClass(Boolean(errors.city))}>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  placeholder="City *"
                  autoComplete="address-level2"
                  className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none"
                />
              </div>
              {errors.city && (
                <p className="mt-1 pl-1 text-[11.5px] font-medium text-rose-600">
                  {errors.city}
                </p>
              )}
            </div>

            <div>
              <div className={inputShellClass(Boolean(errors.pincode))}>
                <MapPin className="w-[18px] h-[18px] text-neutral-500 shrink-0 stroke-[1.8]" />
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={6}
                  value={form.pincode}
                  onChange={(e) =>
                    updateField(
                      'pincode',
                      e.target.value.replace(/\D/g, '').slice(0, 6)
                    )
                  }
                  placeholder="Pincode *"
                  autoComplete="postal-code"
                  className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none tabular-nums"
                />
              </div>
              <div className="mt-1 px-1 flex items-center justify-between gap-1">
                <span
                  className={`text-[11.5px] ${
                    errors.pincode
                      ? 'font-semibold text-rose-600'
                      : 'text-neutral-500'
                  }`}
                >
                  {errors.pincode ? errors.pincode : '6 digits'}
                </span>
                <span className="text-[11.5px] text-neutral-500 tabular-nums shrink-0">
                  {form.pincode.length}/6
                </span>
              </div>
            </div>
          </div>

          {/* 2-Column Row: District | State * */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className={inputShellClass(false)}>
                <input
                  type="text"
                  value={form.district}
                  onChange={(e) => updateField('district', e.target.value)}
                  placeholder="District"
                  className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className={inputShellClass(Boolean(errors.state))}>
                <Map className="w-[18px] h-[18px] text-neutral-500 shrink-0 stroke-[1.8]" />
                <input
                  type="text"
                  list={stateListId}
                  value={form.state}
                  onChange={(e) => updateField('state', e.target.value)}
                  placeholder="State *"
                  autoComplete="address-level1"
                  className="w-full h-full bg-transparent text-[14.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none"
                />
                <datalist id={stateListId}>
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st} />
                  ))}
                </datalist>
              </div>
              {errors.state && (
                <p className="mt-1 pl-1 text-[11.5px] font-medium text-rose-600">
                  {errors.state}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* CARD 3: Set as default address */}
        <section className="bg-white rounded-2xl border border-neutral-100 shadow-[0_1px_4px_rgba(15,23,42,0.06)] px-4 py-3.5 flex items-center justify-between gap-3">
          <span className="text-[14.5px] font-medium text-neutral-800">
            Set as default address
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={form.isDefault}
            aria-label="Set as default address"
            onClick={() => updateField('isDefault', !form.isDefault)}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
              form.isDefault ? 'bg-[#EB6116]' : 'bg-neutral-300'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                form.isDefault ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </section>

        {/* Full-Width Orange Rounded Save Address Button */}
        <button
          type="submit"
          className="w-full h-[52px] rounded-2xl bg-[#EB6116] hover:bg-[#D8540D] text-white text-[15.5px] font-bold shadow-[0_6px_18px_rgba(235,97,22,0.26)] active:scale-[0.985] transition cursor-pointer"
        >
          Save address
        </button>
      </form>
    </div>
  );
};
