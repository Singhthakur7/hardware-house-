import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
  Webhook,
  X,
} from 'lucide-react';
import {
  CourierAggregatorProvider,
  CourierPartner,
  IntegrationSettings,
  StoreSettings,
} from '../types/store';
import {
  DEFAULT_COURIER_PARTNERS,
  normalizeCourierKey,
  resolveCourierBranding,
} from '../utils/courierBranding';

interface IntegrationsTabProps {
  settings: StoreSettings;
  courierPartners: CourierPartner[];
  onSaveSettings: (settings: StoreSettings) => Promise<void>;
  onSaveCourierPartner?: (partner: {
    id?: string;
    name: string;
    code: string;
    logoUrl: string;
    isActive?: boolean;
  }) => Promise<CourierPartner>;
  onDeleteCourierPartner?: (partnerId: string) => Promise<void>;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

const AGGREGATOR_PROVIDERS: Array<{
  id: CourierAggregatorProvider;
  label: string;
  tagline: string;
}> = [
  {
    id: 'manual',
    label: 'Manual AWB Entry',
    tagline: 'Super Admin assigns courier, AWB & routing code manually',
  },
  {
    id: 'shiprocket',
    label: 'Shiprocket Aggregator',
    tagline: 'Auto-assigns best courier (Delhivery, Xpressbees, Blue Dart, DTDC)',
  },
  {
    id: 'delhivery',
    label: 'Delhivery Direct B2B',
    tagline: 'Direct Delhivery Surface/LTL manifest & AWB generation',
  },
  {
    id: 'bluedart',
    label: 'Blue Dart Direct',
    tagline: 'Blue Dart Air/Surface AWB & routing code API',
  },
  {
    id: 'dtdc',
    label: 'DTDC B2B Cargo',
    tagline: 'DTDC corporate consignment booking & webhook updates',
  },
  {
    id: 'xpressbees',
    label: 'Xpressbees Direct',
    tagline: 'Direct Xpressbees surface & heavy shipment API',
  },
];

const DEFAULT_INTEGRATION_SETTINGS: IntegrationSettings = {
  courierProvider: 'manual',
  courierMode: 'sandbox',
  courierAutoAssignAwb: false,
  courierPickupLocation: 'Hardware House Primary Warehouse',
  courierAccountId: '',
  courierWebhookUrl: '',
  razorpayEnabled: false,
  razorpayMode: 'test',
  razorpayKeyId: '',
  razorpayEnablePartialCod: true,
  razorpayWebhookUrl: '',
};

export const IntegrationsTab: React.FC<IntegrationsTabProps> = ({
  settings,
  courierPartners,
  onSaveSettings,
  onSaveCourierPartner,
  onDeleteCourierPartner,
  onShowToast,
}) => {
  // Merge configured couriers with the 9 pre-seeded Indian courier codes so every major partner is visible
  const mergedCouriers = useMemo<CourierPartner[]>(() => {
    const byCode = new Map<string, CourierPartner>();
    DEFAULT_COURIER_PARTNERS.forEach((cp) => {
      byCode.set(normalizeCourierKey(cp.code), cp);
    });
    (courierPartners || []).forEach((cp) => {
      const key = normalizeCourierKey(cp.code || cp.name);
      if (key) byCode.set(key, cp);
    });
    return Array.from(byCode.values());
  }, [courierPartners]);

  // Integration settings state
  const initialCfg: IntegrationSettings = {
    ...DEFAULT_INTEGRATION_SETTINGS,
    ...(settings.integrationSettings || {}),
  };

  const [courierProvider, setCourierProvider] =
    useState<CourierAggregatorProvider>(
      initialCfg.courierProvider || 'manual'
    );
  const [courierMode, setCourierMode] = useState<'sandbox' | 'production'>(
    initialCfg.courierMode || 'sandbox'
  );
  const [autoAssignAwb, setAutoAssignAwb] = useState<boolean>(
    Boolean(initialCfg.courierAutoAssignAwb)
  );
  const [pickupLocationName, setPickupLocationName] = useState<string>(
    initialCfg.courierPickupLocation || 'Hardware House Primary Warehouse'
  );
  const [courierAccountId, setCourierAccountId] = useState<string>(
    initialCfg.courierAccountId || ''
  );
  const [courierWebhookUrl, setCourierWebhookUrl] = useState<string>(
    initialCfg.courierWebhookUrl ||
      settings.logisticsSettings?.dispatchAlertEndpoint ||
      ''
  );

  const [razorpayEnabled, setRazorpayEnabled] = useState<boolean>(
    Boolean(initialCfg.razorpayEnabled)
  );
  const [razorpayMode, setRazorpayMode] = useState<'test' | 'live'>(
    initialCfg.razorpayMode || 'test'
  );
  const [razorpayKeyId, setRazorpayKeyId] = useState<string>(
    initialCfg.razorpayKeyId || ''
  );
  const [partialCodOnlineAdvance, setPartialCodOnlineAdvance] =
    useState<boolean>(initialCfg.razorpayEnablePartialCod !== false);
  const [razorpayWebhookUrl, setRazorpayWebhookUrl] = useState<string>(
    initialCfg.razorpayWebhookUrl || ''
  );

  const [savingSettings, setSavingSettings] = useState(false);

  // Courier partner editor state
  const [editingCourierId, setEditingCourierId] = useState<string | null>(null);
  const [cpName, setCpName] = useState('');
  const [cpCode, setCpCode] = useState('');
  const [cpLogoUrl, setCpLogoUrl] = useState('');
  const [cpActive, setCpActive] = useState(true);
  const [savingCourier, setSavingCourier] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const cfg: IntegrationSettings = {
      ...DEFAULT_INTEGRATION_SETTINGS,
      ...(settings.integrationSettings || {}),
    };
    setCourierProvider(cfg.courierProvider || 'manual');
    setCourierMode(cfg.courierMode || 'sandbox');
    setAutoAssignAwb(Boolean(cfg.courierAutoAssignAwb));
    setPickupLocationName(
      cfg.courierPickupLocation || 'Hardware House Primary Warehouse'
    );
    setCourierAccountId(cfg.courierAccountId || '');
    setCourierWebhookUrl(
      cfg.courierWebhookUrl ||
        settings.logisticsSettings?.dispatchAlertEndpoint ||
        ''
    );
    setRazorpayEnabled(Boolean(cfg.razorpayEnabled));
    setRazorpayMode(cfg.razorpayMode || 'test');
    setRazorpayKeyId(cfg.razorpayKeyId || '');
    setPartialCodOnlineAdvance(cfg.razorpayEnablePartialCod !== false);
    setRazorpayWebhookUrl(cfg.razorpayWebhookUrl || '');
  }, [
    settings.integrationSettings,
    settings.logisticsSettings?.dispatchAlertEndpoint,
  ]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const resetCourierForm = () => {
    setEditingCourierId(null);
    setCpName('');
    setCpCode('');
    setCpLogoUrl('');
    setCpActive(true);
  };

  const handleEditCourier = (cp: CourierPartner) => {
    setEditingCourierId(cp.id);
    setCpName(cp.name);
    setCpCode(normalizeCourierKey(cp.code || cp.name));
    setCpLogoUrl(cp.logoUrl || '');
    setCpActive(cp.isActive !== false);
  };

  const handleUploadCourierLogo = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onShowToast('Please choose a PNG, JPG, WebP, or SVG image.', 'error');
      return;
    }

    setUploadingLogo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file'));
        reader.readAsDataURL(file);
      });
      setCpLogoUrl(dataUrl);
      onShowToast('Logo loaded! Click Save Courier Partner to apply.', 'success');
    } catch {
      onShowToast('Logo read failed. You can also paste an HTTPS logo URL.', 'error');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleSaveCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveCourierPartner) return;
    const cleanName = cpName.trim();
    const cleanCode = normalizeCourierKey(cpCode || cleanName);
    if (!cleanName || !cleanCode) {
      onShowToast('Enter a valid courier partner name and code.', 'error');
      return;
    }

    setSavingCourier(true);
    try {
      await onSaveCourierPartner({
        id: editingCourierId || undefined,
        name: cleanName,
        code: cleanCode,
        logoUrl: cpLogoUrl.trim(),
        isActive: cpActive,
      });
      onShowToast(`Saved courier partner "${cleanName}" (${cleanCode}).`, 'success');
      resetCourierForm();
    } catch {
      onShowToast('Could not save courier partner.', 'error');
    } finally {
      setSavingCourier(false);
    }
  };

  const handleToggleCourierActive = async (cp: CourierPartner) => {
    if (!onSaveCourierPartner) return;
    try {
      await onSaveCourierPartner({
        id: cp.id,
        name: cp.name,
        code: normalizeCourierKey(cp.code || cp.name),
        logoUrl: cp.logoUrl || '',
        isActive: cp.isActive === false,
      });
      onShowToast(
        `${cp.name} ${cp.isActive === false ? 'enabled' : 'paused'}.`,
        'info'
      );
    } catch {
      onShowToast('Could not update courier status.', 'error');
    }
  };

  const handleSaveIntegrations = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      razorpayEnabled &&
      razorpayKeyId.trim() &&
      !razorpayKeyId.trim().startsWith('rzp_')
    ) {
      onShowToast(
        'Razorpay Public Key ID should start with rzp_test_ or rzp_live_.',
        'error'
      );
      return;
    }

    setSavingSettings(true);
    try {
      const nextIntegrationSettings: IntegrationSettings = {
        courierProvider,
        courierMode,
        courierAutoAssignAwb: autoAssignAwb,
        courierPickupLocation: pickupLocationName.trim(),
        courierAccountId: courierAccountId.trim(),
        courierWebhookUrl: courierWebhookUrl.trim(),
        razorpayEnabled,
        razorpayMode,
        razorpayKeyId: razorpayKeyId.trim(),
        razorpayEnablePartialCod: partialCodOnlineAdvance,
        razorpayWebhookUrl: razorpayWebhookUrl.trim(),
      };

      await onSaveSettings({
        ...settings,
        integrationSettings: nextIntegrationSettings,
        logisticsSettings: {
          ...settings.logisticsSettings,
          dispatchAlertEndpoint:
            courierWebhookUrl.trim() ||
            settings.logisticsSettings?.dispatchAlertEndpoint ||
            '',
        },
      });
      onShowToast('Courier & Razorpay integration settings saved!', 'success');
    } catch {
      onShowToast('Could not save integration settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCopySnippet = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onShowToast('Copy failed — please select and copy manually.', 'info');
    }
  };

  const courierWebhookPayloadSample = `{
  "sub_order_id": "OD0001-HH0001-V001",
  "courier_code": "delhivery",
  "courier_name": "Delhivery",
  "courier_logo_url": "https://cdn.partner.com/delhivery.png",
  "awb_number": "52161710164566",
  "routing_code": "JOR/POD",
  "num_boxes": 2
}`;

  const razorpayWebhookPayloadSample = `{
  "sub_order_id": "OD0001-HH0001-V001",
  "payment_mode": "PARTIAL_COD",
  "advance_paid": 300.00,
  "cod_payable": 8670.00,
  "razorpay_order_id": "order_Q9k2L8xA12bCdE",
  "razorpay_payment_id": "pay_Q9k3M1yB99xYzW"
}`;

  const previewBranding = resolveCourierBranding(
    {
      courierCode: cpCode || 'delhivery',
      courierName: cpName || 'Delhivery',
      courierLogoUrl: cpLogoUrl,
    },
    mergedCouriers
  );

  return (
    <div className="space-y-6">
      {/* Top Architecture Banner */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#E85D1A]/15 text-[#FF8A3D] text-[11px] font-bold uppercase tracking-wider mb-2">
            <Webhook className="w-3.5 h-3.5" />
            <span>Plug-and-Play Third-Party Architecture</span>
          </div>
          <h2 className="text-lg font-extrabold text-white">
            Integrations — Courier Partners &amp; Razorpay
          </h2>
          <p className="text-xs text-neutral-400 mt-1 max-w-3xl leading-relaxed">
            Manage dynamic courier logos rendered on AWB Labels &amp; Pickup Challans,
            and configure where live Courier Aggregators (Shiprocket, Delhivery, Blue Dart,
            DTDC, Xpressbees) and Razorpay webhooks plug into your <code className="text-neutral-200 font-mono">sub_orders</code> table without changing any UI.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-xs">
          <span className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-bold">
            {mergedCouriers.filter((c) => c.isActive !== false).length} Active Couriers
          </span>
          <span
            className={`px-3 py-1.5 rounded-xl border font-bold ${
              razorpayEnabled
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-neutral-800 border-neutral-700 text-neutral-400'
            }`}
          >
            Razorpay: {razorpayEnabled ? razorpayMode.toUpperCase() : 'Standby'}
          </span>
        </div>
      </div>

      {/* SECTION 1: COURIER PARTNERS LOGO REGISTRY */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#E85D1A]" />
              <span>Courier Partner Logo Registry ({mergedCouriers.length})</span>
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Priority order on AWB Label &amp; Pickup Challan PDFs: (1) Live API{' '}
              <code className="text-neutral-300">courier_logo_url</code> → (2) Matched
              partner below by <code className="text-neutral-300">courier_code</code> /{' '}
              <code className="text-neutral-300">courier_name</code> → (3) Clean
              monochrome badge (never shows a broken image).
            </p>
          </div>
          {editingCourierId && (
            <button
              type="button"
              onClick={resetCourierForm}
              className="h-9 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        {/* Add / Edit Courier Form */}
        <form
          onSubmit={handleSaveCourier}
          className="bg-neutral-950 border border-neutral-800 rounded-2xl p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-neutral-300">
              {editingCourierId
                ? `Editing Courier: ${cpName}`
                : 'Add or Update Courier Partner Logo'}
            </p>
            <span className="text-[11px] text-neutral-500">
              Recommended: Transparent PNG / crisp monochrome logo (300×100px)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                Courier Display Name
              </label>
              <input
                type="text"
                value={cpName}
                onChange={(e) => {
                  setCpName(e.target.value);
                  if (!editingCourierId && !cpCode) {
                    setCpCode(normalizeCourierKey(e.target.value));
                  }
                }}
                placeholder="e.g. Delhivery"
                className="w-full h-10 px-3 rounded-xl bg-neutral-900 border border-neutral-700 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#E85D1A]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                API Courier Code (lowercase)
              </label>
              <input
                type="text"
                value={cpCode}
                onChange={(e) => setCpCode(e.target.value.toLowerCase())}
                placeholder="e.g. delhivery / bluedart"
                className="w-full h-10 px-3 rounded-xl bg-neutral-900 border border-neutral-700 text-sm font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#E85D1A]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                Logo Image URL (or Upload File)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={cpLogoUrl}
                  onChange={(e) => setCpLogoUrl(e.target.value)}
                  placeholder="https://.../courier-logo.png"
                  className="flex-1 h-10 px-3 rounded-xl bg-neutral-900 border border-neutral-700 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#E85D1A]"
                />
                <label className="h-10 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-bold text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                  {uploadingLogo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-[#E85D1A]" />
                  )}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadCourierLogo}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            {/* Live PDF Header Preview */}
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-bold text-neutral-400">
                AWB PDF Preview:
              </span>
              <div className="h-10 px-3 rounded-lg bg-white border border-neutral-300 flex items-center justify-center min-w-[130px]">
                {previewBranding.courierLogoUrl &&
                !failedLogos[previewBranding.courierLogoUrl] ? (
                  <img
                    src={previewBranding.courierLogoUrl}
                    alt={previewBranding.courierName}
                    onError={() =>
                      setFailedLogos((prev) => ({
                        ...prev,
                        [previewBranding.courierLogoUrl]: true,
                      }))
                    }
                    className="max-h-7 max-w-[120px] object-contain"
                  />
                ) : (
                  <span className="px-2 py-0.5 border border-neutral-900 text-neutral-950 text-[11px] font-black tracking-wider uppercase">
                    {previewBranding.badgeText}
                  </span>
                )}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-neutral-300 cursor-pointer ml-1">
                <input
                  type="checkbox"
                  checked={cpActive}
                  onChange={(e) => setCpActive(e.target.checked)}
                  className="rounded accent-[#E85D1A]"
                />
                <span>Active</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingCourier || !cpName.trim()}
              className="h-10 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#d35112] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {savingCourier ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : editingCourierId ? (
                <Save className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>
                {editingCourierId ? 'Update Courier Partner' : 'Save Courier Partner'}
              </span>
            </button>
          </div>
        </form>

        {/* Responsive Grid of Pre-Seeded & Custom Couriers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {mergedCouriers.map((cp) => {
            const branding = resolveCourierBranding(
              {
                courierCode: cp.code,
                courierName: cp.name,
                courierLogoUrl: cp.logoUrl,
              },
              mergedCouriers
            );
            const active = cp.isActive !== false;
            return (
              <div
                key={cp.id || cp.code}
                className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                  active
                    ? 'bg-neutral-950 border-neutral-800'
                    : 'bg-neutral-950/50 border-neutral-800/60 opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-extrabold text-white truncate">
                        {cp.name}
                      </p>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          active
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-neutral-800 text-neutral-400'
                        }`}
                      >
                        {active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                      code: <span className="text-neutral-200">{normalizeCourierKey(cp.code)}</span>
                    </p>
                  </div>

                  {/* White PDF Box Preview */}
                  <div className="h-9 px-2.5 rounded-lg bg-white border border-neutral-300 flex items-center justify-center shrink-0 min-w-[92px] max-w-[120px]">
                    {branding.courierLogoUrl &&
                    !failedLogos[branding.courierLogoUrl] ? (
                      <img
                        src={branding.courierLogoUrl}
                        alt={cp.name}
                        onError={() =>
                          setFailedLogos((prev) => ({
                            ...prev,
                            [branding.courierLogoUrl]: true,
                          }))
                        }
                        className="max-h-6 max-w-[100px] object-contain"
                      />
                    ) : (
                      <span className="text-[9.5px] font-black text-neutral-900 tracking-wider uppercase truncate">
                        {branding.badgeText}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-800/80">
                  <span className="text-[10.5px] text-neutral-500 flex items-center gap-1">
                    <ImageIcon className="w-3 h-3" />
                    {branding.courierLogoUrl ? 'Custom Logo Active' : 'Text Badge Fallback'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleEditCourier(cp)}
                      className="h-7 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{branding.courierLogoUrl ? 'Edit' : 'Add Logo'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleCourierActive(cp)}
                      className="h-7 px-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[11px] font-semibold text-neutral-300 cursor-pointer"
                    >
                      {active ? 'Pause' : 'Enable'}
                    </button>
                    {onDeleteCourierPartner && !cp.id.startsWith('cp-') && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await onDeleteCourierPartner(cp.id);
                            onShowToast(`Removed ${cp.name}.`, 'info');
                          } catch {
                            onShowToast(
                              `Could not remove ${cp.name}. Please try again.`,
                              'error'
                            );
                          }
                        }}
                        title="Delete custom courier"
                        className="h-7 w-7 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 2 & 3: LIVE COURIER API AGGREGATOR + RAZORPAY PAYMENT GATEWAY */}
      <form
        onSubmit={handleSaveIntegrations}
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        {/* LIVE COURIER API CONNECTOR */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#E85D1A]" />
                <span>Live Courier API Aggregator</span>
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Connect Shiprocket, Delhivery, Blue Dart, DTDC, or Xpressbees via
                Supabase Edge Functions to auto-populate AWBs &amp; routing codes.
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-neutral-950 border border-neutral-800 p-0.5 text-[11px] font-bold shrink-0">
              {(['sandbox', 'production'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCourierMode(m)}
                  className={`px-2.5 py-1 rounded-md capitalize transition cursor-pointer ${
                    courierMode === m
                      ? m === 'production'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#E85D1A] text-white'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {m === 'production' ? 'Live' : 'Sandbox'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                Active Shipping API Provider
              </label>
              <select
                value={courierProvider}
                onChange={(e) =>
                  setCourierProvider(e.target.value as CourierAggregatorProvider)
                }
                className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-sm text-white focus:outline-none focus:border-[#E85D1A]"
              >
                {AGGREGATOR_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.tagline}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                  Account / Channel ID (Non-Secret)
                </label>
                <input
                  type="text"
                  value={courierAccountId}
                  onChange={(e) => setCourierAccountId(e.target.value)}
                  placeholder="e.g. SR-CHN-48210"
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-sm font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#E85D1A]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                  Default Pickup Warehouse Code
                </label>
                <input
                  type="text"
                  value={pickupLocationName}
                  onChange={(e) => setPickupLocationName(e.target.value)}
                  placeholder="Primary Warehouse"
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#E85D1A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                AWB Status &amp; Tracking Webhook URL
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={courierWebhookUrl}
                  onChange={(e) => setCourierWebhookUrl(e.target.value)}
                  placeholder="https://<project>.supabase.co/functions/v1/courier-webhook"
                  className="flex-1 h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#E85D1A]"
                />
                {courierWebhookUrl && (
                  <button
                    type="button"
                    onClick={() => handleCopySnippet('courier_wh', courierWebhookUrl)}
                    className="h-10 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'courier_wh' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-neutral-950 border border-neutral-800 cursor-pointer">
              <input
                type="checkbox"
                checked={autoAssignAwb}
                onChange={(e) => setAutoAssignAwb(e.target.checked)}
                className="mt-0.5 rounded accent-[#E85D1A]"
              />
              <div>
                <p className="text-xs font-bold text-white">
                  Auto-request AWB after Vendor confirms Stock Availability
                </p>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  When connected via Edge Function, automatically books shipment for
                  available items only and writes{' '}
                  <code className="text-neutral-300">courier_code</code>,{' '}
                  <code className="text-neutral-300">awb_number</code>, and{' '}
                  <code className="text-neutral-300">routing_code</code>.
                </p>
              </div>
            </label>

            {/* Security + Schema Contract Box */}
            <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Expected Courier Webhook / Edge Function Payload</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopySnippet('courier_json', courierWebhookPayloadSample)
                  }
                  className="text-[11px] text-neutral-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'courier_json' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy JSON</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="text-[10.5px] font-mono text-neutral-300 bg-neutral-900/90 rounded-lg p-2.5 overflow-x-auto leading-relaxed">
                {courierWebhookPayloadSample}
              </pre>
              <p className="text-[10.5px] text-neutral-400">
                Keep private API tokens (e.g.{' '}
                <code className="text-neutral-300">SHIPROCKET_API_TOKEN</code>,{' '}
                <code className="text-neutral-300">DELHIVERY_TOKEN</code>) strictly in
                Supabase Edge Function Secrets — never in browser settings.
              </p>
            </div>
          </div>
        </div>

        {/* RAZORPAY PAYMENT GATEWAY CONNECTOR */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-sky-400" />
                  <span>Razorpay Payment Gateway</span>
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Configure Razorpay checkout &amp; webhook reconciliation for
                  Prepaid &amp; Partial COD online advance payments.
                </p>
              </div>
              <div className="inline-flex rounded-lg bg-neutral-950 border border-neutral-800 p-0.5 text-[11px] font-bold shrink-0">
                {(['test', 'live'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRazorpayMode(m)}
                    className={`px-2.5 py-1 rounded-md uppercase transition cursor-pointer ${
                      razorpayMode === m
                        ? m === 'live'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-sky-600 text-white'
                        : 'text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-950 border border-neutral-800 cursor-pointer">
              <div>
                <p className="text-xs font-extrabold text-white">
                  Enable Razorpay Online Checkout
                </p>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Captures <code className="text-neutral-300">razorpay_order_id</code>{' '}
                  &amp; <code className="text-neutral-300">razorpay_payment_id</code>{' '}
                  on every <code className="text-neutral-300">sub_orders</code> row.
                </p>
              </div>
              <input
                type="checkbox"
                checked={razorpayEnabled}
                onChange={(e) => setRazorpayEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-[#E85D1A]"
              />
            </label>

            <div>
              <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                Razorpay Public Key ID (Client-Safe Only)
              </label>
              <input
                type="text"
                value={razorpayKeyId}
                onChange={(e) => setRazorpayKeyId(e.target.value)}
                placeholder={
                  razorpayMode === 'live'
                    ? 'rzp_live_xxxxxxxxxxxxxx'
                    : 'rzp_test_xxxxxxxxxxxxxx'
                }
                className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-sm font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-sky-500"
              />
              <p className="text-[10.5px] text-neutral-500 mt-1">
                Store <code className="text-neutral-300">RAZORPAY_KEY_SECRET</code> &amp;
                Webhook Secret strictly inside Supabase Edge Function Secrets for
                server-side HMAC signature verification.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                Razorpay Payment Webhook URL
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={razorpayWebhookUrl}
                  onChange={(e) => setRazorpayWebhookUrl(e.target.value)}
                  placeholder="https://<project>.supabase.co/functions/v1/razorpay-webhook"
                  className="flex-1 h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-sky-500"
                />
                {razorpayWebhookUrl && (
                  <button
                    type="button"
                    onClick={() => handleCopySnippet('rzp_wh', razorpayWebhookUrl)}
                    className="h-10 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'rzp_wh' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-neutral-950 border border-neutral-800 cursor-pointer">
              <input
                type="checkbox"
                checked={partialCodOnlineAdvance}
                onChange={(e) => setPartialCodOnlineAdvance(e.target.checked)}
                className="mt-0.5 rounded accent-[#E85D1A]"
              />
              <div>
                <p className="text-xs font-bold text-white">
                  Collect Partial COD Advance via Razorpay
                </p>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Automatically splits total into{' '}
                  <code className="text-neutral-300">advance_paid</code> (online) and{' '}
                  <code className="text-neutral-300">cod_payable</code> (printed on AWB
                  Label &amp; adjusted if vendor marks any item unavailable).
                </p>
              </div>
            </label>

            <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" />
                  <span>Payment Reconciliation Fields on sub_orders</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopySnippet('rzp_json', razorpayWebhookPayloadSample)
                  }
                  className="text-[11px] text-neutral-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'rzp_json' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy JSON</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="text-[10.5px] font-mono text-neutral-300 bg-neutral-900/90 rounded-lg p-2.5 overflow-x-auto leading-relaxed">
                {razorpayWebhookPayloadSample}
              </pre>
            </div>
          </div>

          {/* Save All Integration Settings Button */}
          <div className="pt-2 border-t border-neutral-800 flex items-center justify-between gap-3">
            <span className="text-[11px] text-emerald-400 inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Schema-safe DB + local sync</span>
            </span>
            <button
              type="submit"
              disabled={savingSettings}
              className="h-10 px-5 rounded-xl bg-[#E85D1A] hover:bg-[#d35112] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
            >
              {savingSettings ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>Save Integration Settings</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
