import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeIndianRupee,
  Ban,
  BarChart3,
  Bell,
  BellRing,
  Boxes,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FileVideo,
  Image as ImageIcon,
  ImagePlus,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  Link2,
  Loader2,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Package,
  Palette,
  Percent,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  Trash2,
  Truck,
  Upload,
  Users,
  Video,
  Wallet,
  Webhook,
  X,
  XCircle,
} from 'lucide-react';
import {
  ApprovalStatus,
  ArtworkKey,
  Category,
  CourierPartner,
  Order,
  OrderStatus,
  Product,
  ProductVariant,
  StoreSettings,
  SubOrderStatus,
  ThemeSettings,
  Vendor,
  VendorDispatchMode,
  VendorPayout,
  VendorPayoutMode,
  VendorSubOrder,
} from '../types/store';
import {
  IN_HOUSE_VENDOR_NAME,
  SESSION_KEYS,
  SUPER_ADMIN_CONFIG,
  escapeCsvCell,
  generateStrongPassword,
  sanitizeImageUrl,
} from '../config';
import { uploadImageToSupabaseStorage } from '../lib/supabaseClient';
import {
  getPushPermissionStatus,
  identifyAdminPushUser,
  logoutPushUser,
  normalizePhoneForPush,
  NotificationTargetType,
  PushPermissionStatus,
  requestPushAlertPermission,
  sendPushNotification,
} from '../lib/notifications';
import {
  buildOrderWhatsAppMessage,
  buildVendorSubOrderWhatsAppAlert,
  buildWhatsAppUrl,
  formatRupees,
  openExternalSafe,
} from '../services/storeService';
import {
  getNextVendorCode,
  marketplaceService,
} from '../services/marketplaceService';
import {
  getSubOrderVendorBaseTotal,
  isOrderItemAvailable,
  isRtoDeliveredStatus,
  isRtoStatus,
  isZeroCommissionStatus,
  RTO_REASON_PRESETS,
} from '../services/commissionService';
import {
  DISPATCH_MODE_LIST,
  DISPATCH_MODE_META,
  getPlatformAddress,
  getPlatformEmail,
  getPlatformSupportPhone,
  normalizeDispatchMode,
  resolveVendorDispatchMode,
} from '../services/dispatchPrivacyService';
import {
  ensureSubOrderInvoiceSnapshot,
  generateAwbShippingLabelPDF,
  generateBulkBuyerInvoicesPDF,
  generateInvoicePDF,
  generateInvoiceToVendorPDF,
  generateOcnPDF,
  generatePickupChallanPDF,
  generateRtoDebitNotePDF,
} from '../services/invoiceService';
import {
  BrandLogo,
  ProductImage,
  WhatsAppIcon,
} from '../components/HardwareArtwork';
import { OrderTrackingTimeline } from '../components/OrderTrackingTimeline';
import { ShippingLabelModal } from '../components/ShippingLabelModal';
import { InvoiceReceiptModal } from '../components/InvoiceReceiptModal';
import { CommissionPayoutsTab } from '../components/CommissionPayoutsTab';
import { MultiImageUploader } from '../components/MultiImageUploader';
import { QuickStockManagementTab } from '../components/QuickStockManagementTab';
import { ProductAnalyticsTab } from '../components/ProductAnalyticsTab';
import { PendingProductApprovalsTab } from '../components/PendingProductApprovalsTab';
import { BillsInvoicesTab } from '../components/BillsInvoicesTab';
import { BuyersLedgerTab } from '../components/BuyersLedgerTab';
import { IntegrationsTab } from '../components/IntegrationsTab';
import { WalletRequestsTab } from '../components/WalletRequestsTab';
import { walletService } from '../services/walletService';
import {
  createBanner,
  deleteBanner,
  fetchAllBanners,
  StorefrontBanner,
  toggleBannerStatus,
  uploadBannerImageToCloudinary,
} from '../services/bannerService';

type SuperTab =
  | 'dashboard'
  | 'approvals'
  | 'video-queue'
  | 'orders'
  | 'bills'
  | 'buyers'
  | 'commissions'
  | 'wallet-requests'
  | 'vendors'
  | 'products'
  | 'stock'
  | 'analytics'
  | 'banners'
  | 'notifications'
  | 'logistics'
  | 'integrations'
  | 'settings';

type BroadcastAudienceChoice =
  | 'all'
  | 'customers'
  | 'vendors'
  | 'specific_vendor'
  | 'specific_customer';

interface SentBroadcastRecord {
  id: string;
  audienceLabel: string;
  title: string;
  message: string;
  url: string;
  recipients?: number;
  sentAt: string;
}

interface SuperAdminPortalProps {
  vendors: Vendor[];
  products: Product[];
  orders: Order[];
  payouts?: VendorPayout[];
  categories: Category[];
  settings: StoreSettings;
  isLiveFirebase: boolean;
  firebaseHasProducts: boolean;
  onBackToStore: () => void;
  onSaveVendor: (vendor: Vendor) => Promise<void>;
  onUpdateVendor: (vendorId: string, patch: Partial<Vendor>) => Promise<void>;
  onDeleteVendor: (vendorId: string) => Promise<void>;
  onSaveProduct: (product: Product) => Promise<void>;
  onUpdateProduct: (productId: string, patch: Partial<Product>) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    rtoReason?: string
  ) => Promise<void>;
  onApproveSubOrderVideo?: (
    masterOrderId: string,
    subOrderId: string
  ) => Promise<void>;
  onRejectSubOrderVideo?: (
    masterOrderId: string,
    subOrderId: string,
    rejectionNote: string
  ) => Promise<void>;
  onToggleSubOrderClaimHold?: (
    masterOrderId: string,
    subOrderId: string,
    holdForClaim: boolean
  ) => Promise<void>;
  onUpdateSubOrderStatus?: (
    masterOrderId: string,
    subOrderId: string,
    nextStatus: SubOrderStatus,
    rtoReason?: string
  ) => Promise<void>;
  onConfirmSubOrderStock?: (params: {
    masterOrderId: string;
    subOrderId: string;
    itemAvailabilities: Record<number, 'available' | 'not_available'>;
    numBoxes?: number;
  }) => Promise<{
    allUnavailable: boolean;
    availableCount: number;
    unavailableCount: number;
    recalculatedVendorSubtotal: number;
    recalculatedGrandTotal: number;
    recalculatedCodBalance: number;
    nextStatus?: SubOrderStatus;
    stockConfirmedAt?: string;
  }>;
  onGenerateSubOrderAwb?: (params: {
    masterOrderId: string;
    subOrderId: string;
    numBoxes?: number;
    weightKg?: number;
  }) => Promise<{
    nextStatus: SubOrderStatus;
    awbNumber: string;
    buyerInvoiceNo: string;
    vendorInvoiceNo: string;
    invoiceDateIso: string;
    numBoxes: number;
    weightKg?: number;
  }>;
  onRestockSubOrder?: (
    masterOrderId: string,
    subOrderId: string
  ) => Promise<{ restockedUnits: number; alreadyRestocked: boolean }>;
  onRestockMasterOrder?: (
    masterOrderId: string
  ) => Promise<{ restockedUnits: number; alreadyRestocked: boolean }>;
  onRecordPayout?: (input: {
    vendorId: string;
    vendorCode: string;
    vendorName: string;
    amount: number;
    paymentMode: VendorPayoutMode;
    transactionRef: string;
    payoutDate: string;
    notes?: string;
  }) => Promise<void>;
  onCleanExpiredVideos?: () => Promise<{
    cleanedCount: number;
    retentionDays: number;
  }>;
  onUpdateOrderCourier?: (params: {
    masterOrderId: string;
    subOrderId?: string;
    courierName: string;
    courierLogoUrl?: string;
    awbNumber: string;
    numBoxes?: number;
  }) => Promise<void>;
  courierPartners?: CourierPartner[];
  onSaveCourierPartner?: (partner: {
    id?: string;
    name: string;
    code: string;
    logoUrl: string;
    isActive?: boolean;
  }) => Promise<CourierPartner>;
  onDeleteCourierPartner?: (partnerId: string) => Promise<void>;
  onUpdateStockInline?: (params: {
    productId: string;
    newStock: number;
    variantId?: string;
    sku?: string;
  }) => Promise<void>;
  onSaveSettings: (settings: StoreSettings) => Promise<void>;
  onSeedStarterCatalog?: () => Promise<void>;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Packed',
  'Shipped',
  'Delivered',
  'Cancelled',
  'RTO Initiated',
  'RTO Received',
  'RTO Delivered',
];

const SUB_ORDER_STATUSES: SubOrderStatus[] = [
  'New Order',
  'Pending Video Approval',
  'Video Rejected',
  'Packed',
  'Ready for Dispatch',
  'In Transit',
  'Delivered',
  'Cancelled',
  'RTO Initiated',
  'RTO Received',
  'RTO Delivered',
];

const ARTWORK_OPTIONS: { key: ArtworkKey; label: string }[] = [
  { key: 'drywall-screw', label: 'Drywall Screw' },
  { key: 'butt-hinge', label: 'Butt Hinge' },
  { key: 'tower-bolt', label: 'Tower Bolt' },
  { key: 'door-closer', label: 'Door Closer' },
  { key: 'ss-aldrop', label: 'SS Aldrop' },
  { key: 'hex-bolt', label: 'Hex Nut Bolt' },
  { key: 'self-drilling-screw', label: 'Metal Screw' },
  { key: 'anchor-fastener', label: 'Anchor Fastener' },
  { key: 'wall-plug', label: 'Nylon Wall Plug' },
  { key: 'mortise-lock', label: 'Mortise Lock' },
  { key: 'brass-padlock', label: 'Brass Padlock' },
  { key: 'rim-lock', label: 'Rim Lock' },
  { key: 'drawer-lock', label: 'Drawer Lock' },
  { key: 'upvc-pipe', label: 'uPVC / CPVC Pipe' },
  { key: 'opc-cement', label: 'OPC / PPC Cement' },
  { key: 'marine-plywood', label: 'Marine Plywood' },
  { key: 'acrylic-paint', label: 'Acrylic Paint Bucket' },
];

const ADMIN_THEME_STORAGE_KEY = 'hh_super_admin_theme';

function readAdminTheme(): 'night' | 'day' {
  try {
    return window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY) === 'day'
      ? 'day'
      : 'night';
  } catch {
    return 'night';
  }
}

function readSuperSession(): boolean {
  try {
    return (
      window.localStorage.getItem(SESSION_KEYS.superAdmin) === 'authenticated'
    );
  } catch {
    return false;
  }
}

export const SuperAdminPortal: React.FC<SuperAdminPortalProps> = ({
  vendors,
  products,
  orders,
  payouts = [],
  categories,
  settings,
  onBackToStore,
  onSaveVendor,
  onUpdateVendor,
  onDeleteVendor,
  onSaveProduct,
  onUpdateProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onApproveSubOrderVideo,
  onRejectSubOrderVideo,
  onToggleSubOrderClaimHold,
  onUpdateSubOrderStatus,
  onConfirmSubOrderStock,
  onGenerateSubOrderAwb,
  onRestockSubOrder,
  onRestockMasterOrder,
  onRecordPayout,
  onCleanExpiredVideos,
  onUpdateOrderCourier,
  courierPartners = [],
  onSaveCourierPartner,
  onDeleteCourierPartner,
  onUpdateStockInline,
  onSaveSettings,
  onShowToast,
}) => {
  const [isAuthed, setIsAuthed] = useState<boolean>(() => readSuperSession());
  const [adminTheme, setAdminTheme] = useState<'night' | 'day'>(() =>
    readAdminTheme()
  );
  const toggleAdminTheme = () => {
    setAdminTheme((prev) => {
      const next: 'night' | 'day' = prev === 'day' ? 'night' : 'day';
      try {
        window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage quota / private mode errors
      }
      return next;
    });
  };
  const [loginEmail, setLoginEmail] = useState('admin@hardwarehouse.com');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [activeTab, setActiveTab] = useState<SuperTab>('dashboard');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [pendingWalletRequestsCount, setPendingWalletRequestsCount] =
    useState<number>(0);

  useEffect(() => {
    if (!isAuthed) return;
    let active = true;
    void walletService
      .fetchPendingWalletRequestsCount()
      .then((count) => {
        if (active) setPendingWalletRequestsCount(count);
      })
      .catch(() => {
        // Non-blocking badge fetch
      });
    return () => {
      active = false;
    };
  }, [isAuthed]);

  // --- Banners Management State (Cloudinary Upload + Supabase `banners` table) ---
  const [bannersList, setBannersList] = useState<StorefrontBanner[]>([]);
  const [bannersLoading, setBannersLoading] = useState(false);
  const [bannersError, setBannersError] = useState('');
  const [bannerUploading, setBannerUploading] = useState(false);
  const [bannerSaving, setBannerSaving] = useState(false);
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerTargetLink, setBannerTargetLink] = useState('');
  const [bannerSortOrder, setBannerSortOrder] = useState('0');
  const [bannerIsActive, setBannerIsActive] = useState(true);
  const [bannerActionId, setBannerActionId] = useState<string | null>(null);
  const [bannerDeleteConfirmId, setBannerDeleteConfirmId] = useState<
    string | null
  >(null);
  const bannerFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadBanners = useCallback(async () => {
    setBannersLoading(true);
    setBannersError('');
    try {
      const rows = await fetchAllBanners();
      setBannersList(rows);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not load banners.';
      setBannersError(msg);
    } finally {
      setBannersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthed || activeTab !== 'banners') return;
    void loadBanners();
  }, [isAuthed, activeTab, loadBanners]);

  const handleBannerFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBannerUploading(true);
    try {
      const uploaded = await uploadBannerImageToCloudinary(file);
      setBannerImageUrl(uploaded.secureUrl);
      onShowToast('Banner image uploaded to Cloudinary!', 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to upload banner image to Cloudinary.';
      onShowToast(msg, 'error');
    } finally {
      setBannerUploading(false);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bannerImageUrl.trim()) {
      onShowToast('Please upload a banner image first.', 'error');
      return;
    }

    setBannerSaving(true);
    try {
      const parsedSort = Number.parseInt(bannerSortOrder, 10);
      const created = await createBanner({
        imageUrl: bannerImageUrl.trim(),
        title: bannerTitle.trim(),
        targetLink: bannerTargetLink.trim(),
        sortOrder: Number.isFinite(parsedSort) ? parsedSort : 0,
        isActive: bannerIsActive,
      });

      setBannersList((prev) =>
        [created, ...prev].sort((a, b) => {
          if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
          return (
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        })
      );
      setBannersError('');
      setBannerImageUrl('');
      setBannerTitle('');
      setBannerTargetLink('');
      setBannerSortOrder('0');
      setBannerIsActive(true);
      onShowToast('Banner saved successfully!', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not save banner.';
      onShowToast(msg, 'error');
    } finally {
      setBannerSaving(false);
    }
  };

  const handleToggleBannerStatus = async (banner: StorefrontBanner) => {
    setBannerActionId(banner.id);
    try {
      const updated = await toggleBannerStatus(banner.id, !banner.isActive);
      setBannersList((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      onShowToast(
        updated.isActive ? 'Banner activated.' : 'Banner set to inactive.',
        'info'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not update banner status.';
      onShowToast(msg, 'error');
    } finally {
      setBannerActionId(null);
    }
  };

  const handleDeleteBanner = async (bannerId: string) => {
    setBannerActionId(bannerId);
    try {
      await deleteBanner(bannerId);
      setBannersList((prev) => prev.filter((item) => item.id !== bannerId));
      setBannerDeleteConfirmId(null);
      onShowToast('Banner deleted.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not delete banner.';
      onShowToast(msg, 'error');
    } finally {
      setBannerActionId(null);
    }
  };

  // --- Horizontal Tab Bar Slider State & Handlers ---
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [canScrollTabsLeft, setCanScrollTabsLeft] = useState(false);
  const [canScrollTabsRight, setCanScrollTabsRight] = useState(false);

  const updateTabsScrollState = useCallback(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollTabsLeft(el.scrollLeft > 4);
    setCanScrollTabsRight(maxScrollLeft - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    if (!isAuthed) return;
    const el = tabsScrollRef.current;
    if (!el) return;

    const rafId = window.requestAnimationFrame(() => {
      updateTabsScrollState();
    });

    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
        updateTabsScrollState();
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('resize', updateTabsScrollState);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateTabsScrollState();
      });
      resizeObserver.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener('wheel', handleWheel);
      window.removeEventListener('resize', updateTabsScrollState);
      resizeObserver?.disconnect();
    };
  }, [
    isAuthed,
    settings.enablePackagingVideo,
    pendingWalletRequestsCount,
    orders.length,
    vendors.length,
    products.length,
    updateTabsScrollState,
  ]);

  useEffect(() => {
    if (!isAuthed) return;
    const activeBtn = tabButtonRefs.current[activeTab];
    if (activeBtn) {
      activeBtn.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
    const timer = window.setTimeout(updateTabsScrollState, 320);
    return () => window.clearTimeout(timer);
  }, [activeTab, isAuthed, updateTabsScrollState]);

  const scrollTabsBy = (delta: number) => {
    const el = tabsScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };
  const [pushPerm, setPushPerm] = useState<PushPermissionStatus>(() =>
    getPushPermissionStatus()
  );

  // --- Broadcast Notification Composer State ---
  const [bcAudience, setBcAudience] = useState<BroadcastAudienceChoice>('all');
  const [bcVendorCode, setBcVendorCode] = useState('');
  const [bcCustomerPhone, setBcCustomerPhone] = useState('');
  const [bcTitle, setBcTitle] = useState('');
  const [bcMessage, setBcMessage] = useState('');
  const [bcUrl, setBcUrl] = useState<'/' | '/vendor' | '/admin'>('/');
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);
  const [broadcastFeedback, setBroadcastFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [recentBroadcasts, setRecentBroadcasts] = useState<
    SentBroadcastRecord[]
  >([]);

  // Master Order Lookup & Modals
  const [masterOrderQuery, setMasterOrderQuery] = useState('');
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] =
    useState<Order | null>(null);
  const [selectedInvoiceSubOrderId, setSelectedInvoiceSubOrderId] = useState<
    string | undefined
  >(undefined);
  const [selectedShippingLabel, setSelectedShippingLabel] = useState<{
    subOrder: VendorSubOrder;
    masterOrder: Order;
  } | null>(null);
  const [rejectionNotesMap, setRejectionNotesMap] = useState<
    Record<string, string>
  >({});

  // --- Vendor Management State ---
  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [vCode, setVCode] = useState('');
  const [vShopName, setVShopName] = useState('');
  const [vOwnerName, setVOwnerName] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vWhatsapp, setVWhatsapp] = useState('');
  const [vPincode, setVPincode] = useState('203207');
  const [vCity, setVCity] = useState('Dadri, Greater Noida');
  const [vGstin, setVGstin] = useState('');
  const [vLoginId, setVLoginId] = useState('');
  const [vPassword, setVPassword] = useState('');
  const [vDispatchMode, setVDispatchMode] = useState<'' | VendorDispatchMode>(
    ''
  );
  const [resetPwVendor, setResetPwVendor] = useState<Vendor | null>(null);
  const [newResetPw, setNewResetPw] = useState('');
  const [confirmDeleteVendor, setConfirmDeleteVendor] =
    useState<Vendor | null>(null);

  // --- Products Moderation State ---
  const [prodSearch, setProdSearch] = useState('');
  const [prodVendorFilter, setProdVendorFilter] = useState('all');
  const [prodCategoryFilter, setProdCategoryFilter] = useState('all');
  const [prodApprovalFilter, setProdApprovalFilter] = useState<
    'all' | ApprovalStatus
  >('all');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pVendorId, setPVendorId] = useState('');
  const [pTitle, setPTitle] = useState('');
  const [pCategory, setPCategory] = useState(categories[0]?.id || 'fasteners');
  const [pSubCategory, setPSubCategory] = useState('');
  const [pHsnCode, setPHsnCode] = useState('');
  const [pGstPercent, setPGstPercent] = useState('18');
  const [pMoq, setPMoq] = useState('1');
  const [pImages, setPImages] = useState<string[]>([]);
  const [pArtworkKey, setPArtworkKey] = useState<ArtworkKey>('drywall-screw');
  const [pDescription, setPDescription] = useState('');
  const [pApproval, setPApproval] = useState<ApprovalStatus>('approved');
  const [pIsActive, setPIsActive] = useState(true);
  const [pVariants, setPVariants] = useState<ProductVariant[]>([]);
  const [pMarkupPercent, setPMarkupPercent] = useState('10');
  const [confirmDeleteProduct, setConfirmDeleteProduct] =
    useState<Product | null>(null);

  // --- Orders Filter, Live Sync, Courier/AWB & RTO Prompt State ---
  const [orderVendorFilter, setOrderVendorFilter] = useState('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    | 'all'
    | 'pending_confirmation'
    | 'confirmed_ready'
    | 'dispatched'
    | 'delivered'
    | 'cancelled'
    | 'rto'
    | OrderStatus
  >('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [ordersRefreshing, setOrdersRefreshing] = useState(false);

  const handleRefreshOrdersNow = useCallback(async (silent = false) => {
    if (!silent) setOrdersRefreshing(true);
    try {
      await marketplaceService.refreshLiveData();
    } finally {
      if (!silent) setOrdersRefreshing(false);
    }
  }, []);

  // Keep Super Admin orders synced immediately on login, tab switch, focus, and short poll
  // so newly placed orders appear instantly even before any vendor confirms stock
  useEffect(() => {
    if (!isAuthed) return;
    if (
      activeTab === 'orders' ||
      activeTab === 'dashboard' ||
      activeTab === 'bills' ||
      activeTab === 'buyers'
    ) {
      void marketplaceService.refreshLiveData();
    }
  }, [isAuthed, activeTab]);

  useEffect(() => {
    if (!isAuthed) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void marketplaceService.refreshLiveData();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    const pollInterval =
      activeTab === 'orders' || activeTab === 'dashboard'
        ? window.setInterval(() => {
            if (document.visibilityState === 'visible') {
              void marketplaceService.refreshLiveData();
            }
          }, 10000)
        : null;

    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      if (pollInterval !== null) {
        window.clearInterval(pollInterval);
      }
    };
  }, [isAuthed, activeTab]);

  // --- Monthly / Date-Range Bulk Buyer Bills Export & Print State ---
  const [bulkBillsMonth, setBulkBillsMonth] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  });
  const [bulkBillsFromDate, setBulkBillsFromDate] = useState<string>('');
  const [bulkBillsToDate, setBulkBillsToDate] = useState<string>('');
  const [bulkBillsBusy, setBulkBillsBusy] = useState<
    null | 'download' | 'print'
  >(null);

  const [courierDrafts, setCourierDrafts] = useState<
    Record<
      string,
      {
        courierName: string;
        courierLogoUrl?: string;
        awbNumber: string;
        numBoxes?: number;
      }
    >
  >({});
  const [savingCourierKey, setSavingCourierKey] = useState<string | null>(null);
  const [adminSubActionBusyKey, setAdminSubActionBusyKey] = useState<string | null>(
    null
  );
  const [rtoPromptTarget, setRtoPromptTarget] = useState<
    | { kind: 'master'; orderId: string; nextStatus: OrderStatus }
    | {
        kind: 'sub';
        masterOrderId: string;
        subOrderId: string;
        nextStatus: SubOrderStatus;
      }
    | null
  >(null);
  const [rtoReasonPreset, setRtoReasonPreset] = useState<string>(
    RTO_REASON_PRESETS[0]
  );
  const [rtoCustomReason, setRtoCustomReason] = useState('');
  const [restockingKey, setRestockingKey] = useState<string | null>(null);

  // --- Logistics Partner Setup State ---
  const [logPartnerName, setLogPartnerName] = useState(
    settings.logisticsSettings?.partnerName || 'Delhivery B2B Surface'
  );
  const [logServiceToken, setLogServiceToken] = useState(
    settings.logisticsSettings?.merchantCode || ''
  );
  const [logCallbackUrl, setLogCallbackUrl] = useState(
    settings.logisticsSettings?.dispatchAlertEndpoint || ''
  );
  const [logWarehouseName, setLogWarehouseName] = useState(
    settings.logisticsSettings?.pickupWarehouseName ||
      'Hardware House Central Hub, Sabji Mandi, Jaiganj, Aligarh'
  );
  const [logWarehousePincode, setLogWarehousePincode] = useState(
    settings.logisticsSettings?.pickupPincode || '202001'
  );
  const [logBaseDelivery, setLogBaseDelivery] = useState(
    String(settings.logisticsSettings?.baseDeliveryChargePerVendor ?? 150)
  );
  const [logPerKgRate, setLogPerKgRate] = useState(
    String(settings.logisticsSettings?.perKgRate ?? 15)
  );

  // --- WhatsApp Alert Setup, GST, Packing Video Retention & 3-Color Theme State ---
  const [waAdminNumber, setWaAdminNumber] = useState(
    settings.whatsappSettings?.adminNotifyPhone || settings.whatsappNumber
  );
  const [waEndpointUrl, setWaEndpointUrl] = useState(
    settings.whatsappSettings?.alertServiceEndpoint || ''
  );
  const [waAutoAlerts, setWaAutoAlerts] = useState(
    settings.whatsappSettings?.enableAutoOrderAlerts ?? true
  );

  const [gstEnabledSetting, setGstEnabledSetting] = useState(
    Boolean(settings.gstSettings?.enableGst ?? settings.enableGST)
  );
  const [gstinSetting, setGstinSetting] = useState(
    settings.gstSettings?.gstinNumber || '09AABCH2026H1Z5'
  );
  const [gstPercentSetting, setGstPercentSetting] = useState(
    String(
      settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18
    )
  );
  const [companyLegalNameInput, setCompanyLegalNameInput] = useState(
    settings.legalName || ''
  );
  const [companyCinInput, setCompanyCinInput] = useState(
    settings.companyCin || ''
  );
  const [companyStateNameInput, setCompanyStateNameInput] = useState(
    settings.companyStateName || ''
  );
  const [companyStateCodeInput, setCompanyStateCodeInput] = useState(
    settings.companyStateCode || ''
  );
  const [allowVendorBuyerInvoiceInput, setAllowVendorBuyerInvoiceInput] =
    useState(Boolean(settings.allowVendorPrintBuyerInvoice));

  const [enablePackagingVideoInput, setEnablePackagingVideoInput] = useState(
    Boolean(settings.enablePackagingVideo)
  );
  const [videoRetentionDays, setVideoRetentionDays] = useState(
    String(settings.videoAutoDeleteDays ?? 15)
  );
  const [isCleaningVideos, setIsCleaningVideos] = useState(false);

  const [sStoreName, setSStoreName] = useState(settings.storeName);
  const [sLogoUrl, setSLogoUrl] = useState(
    settings.themeSettings?.logoUrl || ''
  );
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [sSupportPhone, setSSupportPhone] = useState(
    getPlatformSupportPhone(settings)
  );
  const [sPlatformEmail, setSPlatformEmail] = useState(
    getPlatformEmail(settings)
  );
  const [sLocation, setSLocation] = useState(getPlatformAddress(settings));
  const [sDefaultDispatchMode, setSDefaultDispatchMode] =
    useState<VendorDispatchMode>(
      normalizeDispatchMode(settings.defaultDispatchMode) || 'courier_label'
    );

  // Dynamic Courier Partners Manager state
  const [cpEditId, setCpEditId] = useState<string | undefined>(undefined);
  const [cpName, setCpName] = useState('');
  const [cpCode, setCpCode] = useState('');
  const [cpLogoUrl, setCpLogoUrl] = useState('');
  const [cpUploading, setCpUploading] = useState(false);
  const [cpSaving, setCpSaving] = useState(false);
  const [failedCpLogos, setFailedCpLogos] = useState<Record<string, boolean>>({});

  const [sAdminPassword, setSAdminPassword] = useState(
    settings.adminPassword || SUPER_ADMIN_CONFIG.password
  );
  const [sPrimaryColor, setSPrimaryColor] = useState(
    settings.themeSettings?.primaryColor || '#F97316'
  );
  const [sSecondaryColor, setSSecondaryColor] = useState(
    settings.themeSettings?.secondaryColor || '#1E293B'
  );
  const [sAccentColor, setSAccentColor] = useState(
    settings.themeSettings?.accentColor || '#EA580C'
  );

  // Sync local form states when live settings update from DB
  useEffect(() => {
    setSStoreName(settings.storeName);
    setSLogoUrl(settings.themeSettings?.logoUrl || '');
    setSSupportPhone(getPlatformSupportPhone(settings));
    setSPlatformEmail(getPlatformEmail(settings));
    setSLocation(getPlatformAddress(settings));
    setSDefaultDispatchMode(
      normalizeDispatchMode(settings.defaultDispatchMode) || 'courier_label'
    );
    setSPrimaryColor(settings.themeSettings?.primaryColor || '#F97316');
    setSSecondaryColor(settings.themeSettings?.secondaryColor || '#1E293B');
    setSAccentColor(settings.themeSettings?.accentColor || '#EA580C');
    setGstEnabledSetting(
      Boolean(settings.gstSettings?.enableGst ?? settings.enableGST)
    );
    setGstinSetting(settings.gstSettings?.gstinNumber || '09AABCH2026H1Z5');
    setGstPercentSetting(
      String(
        settings.gstSettings?.defaultGstPercent ?? settings.gstPercent ?? 18
      )
    );
    setEnablePackagingVideoInput(Boolean(settings.enablePackagingVideo));
    setVideoRetentionDays(String(settings.videoAutoDeleteDays ?? 15));
    setSAdminPassword(settings.adminPassword || SUPER_ADMIN_CONFIG.password);
    setLogPartnerName(
      settings.logisticsSettings?.partnerName || 'Delhivery B2B Surface'
    );
    setLogServiceToken(settings.logisticsSettings?.merchantCode || '');
    setLogCallbackUrl(settings.logisticsSettings?.dispatchAlertEndpoint || '');
    setLogBaseDelivery(
      String(settings.logisticsSettings?.baseDeliveryChargePerVendor ?? 150)
    );
    setWaAdminNumber(
      settings.whatsappSettings?.adminNotifyPhone || settings.whatsappNumber
    );
    setWaEndpointUrl(settings.whatsappSettings?.alertServiceEndpoint || '');
  }, [settings]);

  const enablePackagingVideo = Boolean(settings.enablePackagingVideo);

  // If packaging video feature flag is disabled, redirect away from video-queue
  useEffect(() => {
    if (!enablePackagingVideo && activeTab === 'video-queue') {
      setActiveTab('dashboard');
    }
  }, [enablePackagingVideo, activeTab]);

  // Tag Super Admin push identity whenever signed in
  useEffect(() => {
    if (isAuthed) {
      identifyAdminPushUser();
    }
  }, [isAuthed]);

  // --- Auth Handlers ---
  const handleSuperLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const expectedPw = settings.adminPassword || SUPER_ADMIN_CONFIG.password;
    const emailMatch =
      !loginEmail.trim() ||
      loginEmail.trim().toLowerCase() ===
        SUPER_ADMIN_CONFIG.email.toLowerCase();

    if (
      emailMatch &&
      (loginPassword === expectedPw ||
        loginPassword === SUPER_ADMIN_CONFIG.password)
    ) {
      setIsAuthed(true);
      setLoginError('');
      identifyAdminPushUser();
      try {
        window.localStorage.setItem(SESSION_KEYS.superAdmin, 'authenticated');
      } catch {
        // ignore
      }
      onShowToast('Welcome to Super Admin Panel', 'success');
    } else {
      setLoginError('Invalid Super Admin Email or Password.');
    }
  };

  const handleLogout = () => {
    logoutPushUser();
    setIsAuthed(false);
    setLoginPassword('');
    try {
      window.localStorage.removeItem(SESSION_KEYS.superAdmin);
    } catch {
      // ignore
    }
    onShowToast('Logged out of Super Admin Panel', 'info');
  };

  const handleEnableAdminAlerts = async () => {
    const res = await requestPushAlertPermission();
    setPushPerm(res.status);
    if (res.granted) {
      identifyAdminPushUser();
      onShowToast('Admin order & packing video alerts enabled!', 'success');
    } else if (res.status === 'denied') {
      onShowToast(
        'Notifications are blocked in your browser settings.',
        'info'
      );
    } else {
      onShowToast(
        'Alerts are available on your live browser or mobile app.',
        'info'
      );
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBroadcastFeedback(null);

    const cleanTitle = bcTitle.trim();
    const cleanMessage = bcMessage.trim();
    if (!cleanTitle || !cleanMessage) {
      setBroadcastFeedback({
        type: 'error',
        text: 'Please enter both a notification title and message.',
      });
      return;
    }

    let targetType: NotificationTargetType = 'all';
    let phone: string | undefined;
    let vendorId: string | undefined;
    let vendorCode: string | undefined;
    let vendorPhone: string | undefined;
    let audienceLabel = 'All Users';

    if (bcAudience === 'all') {
      targetType = 'all';
      audienceLabel = 'All Users';
    } else if (bcAudience === 'customers') {
      targetType = 'customers';
      audienceLabel = 'All Customers / Retailers';
    } else if (bcAudience === 'vendors') {
      targetType = 'vendors';
      audienceLabel = 'All Vendors';
    } else if (bcAudience === 'specific_vendor') {
      const selectedCode = (bcVendorCode || vendors[0]?.vendorCode || '')
        .trim()
        .toUpperCase();
      if (!selectedCode) {
        setBroadcastFeedback({
          type: 'error',
          text: 'Please select a vendor to notify.',
        });
        return;
      }
      const vMatch = vendors.find(
        (v) => v.vendorCode.toUpperCase() === selectedCode
      );
      targetType = 'specific_vendor';
      vendorId = vMatch?.id;
      vendorCode = selectedCode;
      const vPhone10 = normalizePhoneForPush(
        vMatch?.phone || vMatch?.whatsappNumber || ''
      );
      vendorPhone = vPhone10.length === 10 ? vPhone10 : undefined;
      audienceLabel = vMatch
        ? `Vendor [${selectedCode}] ${vMatch.shopName}`
        : `Vendor [${selectedCode}]`;
    } else if (bcAudience === 'specific_customer') {
      const cleanPhone = normalizePhoneForPush(bcCustomerPhone);
      if (cleanPhone.length !== 10) {
        setBroadcastFeedback({
          type: 'error',
          text: 'Please enter a valid 10-digit customer phone number.',
        });
        return;
      }
      targetType = 'specific_customer';
      phone = cleanPhone;
      audienceLabel = `Customer (+91 ${cleanPhone})`;
    }

    setIsSendingBroadcast(true);
    try {
      const result = await sendPushNotification({
        targetType,
        phone,
        vendorId,
        vendorCode,
        vendorPhone,
        title: cleanTitle,
        message: cleanMessage,
        url: bcUrl,
      });

      if (result.success && result.id) {
        const countLabel =
          typeof result.recipients === 'number' && result.recipients > 0
            ? ` (${result.recipients} recipient${result.recipients === 1 ? '' : 's'} reached)`
            : '';
        setBroadcastFeedback({
          type: 'success',
          text: `Broadcast sent to ${audienceLabel}${countLabel}!`,
        });
        setRecentBroadcasts((prev) => [
          {
            id: result.id || `bc-${Date.now()}`,
            audienceLabel,
            title: cleanTitle,
            message: cleanMessage,
            url: bcUrl,
            recipients: result.recipients,
            sentAt: new Date().toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
          ...prev,
        ]);
        setBcTitle('');
        setBcMessage('');
        onShowToast(
          `Broadcast sent to ${audienceLabel}${countLabel}!`,
          'success'
        );
      } else if (result.noSubscribedRecipients) {
        const warningMessage =
          result.warning ||
          'No active push-subscribed device matched this target yet. Ask the customer/vendor to open the app once and allow notifications.';
        setBroadcastFeedback({
          type: 'warning',
          text: warningMessage,
        });
        onShowToast(warningMessage, 'info');
      } else {
        const errorMessage =
          result.error || 'No recipients matched in OneSignal';
        setBroadcastFeedback({
          type: 'error',
          text: errorMessage,
        });
        onShowToast(errorMessage, 'error');
      }
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  // --- Flatten all Vendor Sub-Orders across all Master Orders ---
  const allSubOrders = useMemo(() => {
    const list: Array<{
      masterOrder: Order;
      subOrder: VendorSubOrder;
    }> = [];
    orders.forEach((order) => {
      (order.subOrders || []).forEach((sub) => {
        list.push({ masterOrder: order, subOrder: sub });
      });
    });
    return list;
  }, [orders]);

  const pendingVideoSubOrders = useMemo(
    () =>
      allSubOrders.filter(
        (item) => item.subOrder.status === 'Pending Video Approval'
      ),
    [allSubOrders]
  );

  // --- Dashboard Metrics ---
  const stats = useMemo(() => {
    const activeVendors = vendors.filter((v) => v.isActive).length;
    const validOrders = orders.filter((o) => o.orderStatus !== 'Cancelled');
    const totalRevenue = validOrders.reduce(
      (sum, o) => sum + (o.grandTotal || o.totalAmount),
      0
    );
    const totalAdvanceCollected = validOrders.reduce(
      (sum, o) => sum + (o.advancePayableNow ?? 2 * o.deliveryCharge),
      0
    );
    const totalPendingCod = validOrders.reduce((sum, o) => {
      if (o.orderStatus === 'Delivered') return sum;
      const adv = o.advancePayableNow ?? 2 * o.deliveryCharge;
      return (
        sum +
        (o.remainingCodBalance ??
          Math.max(0, (o.grandTotal || o.totalAmount) - adv))
      );
    }, 0);

    return {
      totalVendors: vendors.length,
      activeVendors,
      totalMasterOrders: orders.length,
      totalSubOrders: allSubOrders.length,
      pendingVideoApprovals: pendingVideoSubOrders.length,
      totalRevenue,
      totalAdvanceCollected,
      totalPendingCod,
    };
  }, [vendors, orders, allSubOrders, pendingVideoSubOrders]);

  // Products waiting for mandatory Super Admin approval before publishing
  const pendingApprovalProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.approvalStatus === 'pending_approval' ||
          p.approvalStatus === 'pending'
      ),
    [products]
  );

  // Per-vendor Principal-to-Principal TP purchase summary
  const vendorRevenueMap = useMemo(() => {
    const map = new Map<string, { sales: number; subOrdersCount: number }>();
    orders.forEach((o) => {
      if (isZeroCommissionStatus(o.orderStatus)) return;
      (o.subOrders || []).forEach((sub) => {
        if (isZeroCommissionStatus(sub.status)) return;
        const vObj = vendors.find(
          (x) =>
            x.id === sub.vendorId ||
            x.vendorId === sub.vendorId ||
            (sub.vendorCode &&
              x.vendorCode?.toUpperCase() === sub.vendorCode.toUpperCase())
        );
        const key = vObj ? vObj.id : sub.vendorId;
        const baseTotal = getSubOrderVendorBaseTotal(sub);
        const prev = map.get(key) || {
          sales: 0,
          subOrdersCount: 0,
        };
        map.set(key, {
          sales: prev.sales + baseTotal,
          subOrdersCount: prev.subOrdersCount + 1,
        });
      });
    });
    return map;
  }, [orders, vendors]);

  // Sort all Master Orders strictly newest-first (createdAt DESC, fallback OD numeric suffix DESC)
  const sortedOrders = useMemo(() => {
    const parseOdSeq = (id?: string): number => {
      const m = String(id || '').match(/^OD0*(\d+)$/i);
      return m ? parseInt(m[1], 10) : 0;
    };
    return [...orders].sort((a, b) => {
      const timeA = Date.parse(a.createdAt || '') || 0;
      const timeB = Date.parse(b.createdAt || '') || 0;
      if (timeB !== timeA) return timeB - timeA;
      return parseOdSeq(b.orderId || b.id) - parseOdSeq(a.orderId || a.id);
    });
  }, [orders]);

  // Master Order Lookup Results (newest first; includes unconfirmed orders immediately)
  const masterLookupOrders = useMemo(() => {
    const q = masterOrderQuery.trim().toLowerCase();
    if (!q) return sortedOrders.slice(0, 8);
    return sortedOrders.filter(
      (o) =>
        (o.id || '').toLowerCase().includes(q) ||
        (o.invoiceNumber || '').toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.customerPhone || '').includes(q) ||
        (o.subOrders || []).some(
          (s) =>
            (s.subOrderId || '').toLowerCase().includes(q) ||
            (s.vendorCode || '').toLowerCase().includes(q) ||
            (s.vendorName || '').toLowerCase().includes(q)
        )
    );
  }, [sortedOrders, masterOrderQuery]);

  // --- Filtered Vendors ---
  const filteredVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter(
      (v) =>
        (v.vendorCode || '').toLowerCase().includes(q) ||
        (v.shopName || '').toLowerCase().includes(q) ||
        (v.ownerName || '').toLowerCase().includes(q) ||
        (v.phone || '').includes(q)
    );
  }, [vendors, vendorSearch]);

  // --- Filtered Products ---
  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodVendorFilter !== 'all' && p.vendorId !== prodVendorFilter) {
        return false;
      }
      if (prodCategoryFilter !== 'all' && p.categoryId !== prodCategoryFilter) {
        return false;
      }
      if (prodApprovalFilter !== 'all') {
        if (
          prodApprovalFilter === 'pending_approval' ||
          prodApprovalFilter === 'pending'
        ) {
          if (
            p.approvalStatus !== 'pending_approval' &&
            p.approvalStatus !== 'pending'
          ) {
            return false;
          }
        } else if (p.approvalStatus !== prodApprovalFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.vendorName || '').toLowerCase().includes(q) ||
        (p.vendorCode || '').toLowerCase().includes(q)
      );
    });
  }, [
    products,
    prodSearch,
    prodVendorFilter,
    prodCategoryFilter,
    prodApprovalFilter,
  ]);

  const isSubOrderPendingVendorConfirmation = useCallback(
    (sub: VendorSubOrder): boolean =>
      !sub.stockConfirmed && (sub.status === 'New Order' || !sub.status),
    []
  );

  const getSubOrderAssignedInvoice = useCallback(
    (sub: VendorSubOrder): string => {
      if (isSubOrderPendingVendorConfirmation(sub)) return '';
      return String(sub.buyerInvoiceNo || sub.invoiceNumber || '').trim();
    },
    [isSubOrderPendingVendorConfirmation]
  );

  const isOrderPendingConfirmation = useCallback(
    (o: Order): boolean => {
      if (
        o.orderStatus === 'Cancelled' ||
        isRtoStatus(o.orderStatus) ||
        o.orderStatus === 'Delivered'
      ) {
        return false;
      }
      const subs = o.subOrders || [];
      if (subs.length > 0) {
        return subs.some((s) => isSubOrderPendingVendorConfirmation(s));
      }
      return o.orderStatus === 'Pending';
    },
    [isSubOrderPendingVendorConfirmation]
  );

  const isOrderConfirmedReady = useCallback(
    (o: Order): boolean => {
      if (
        o.orderStatus === 'Cancelled' ||
        isRtoStatus(o.orderStatus) ||
        o.orderStatus === 'Delivered' ||
        o.orderStatus === 'Shipped'
      ) {
        return false;
      }
      const subs = o.subOrders || [];
      if (subs.length > 0) {
        return subs.some(
          (s) =>
            Boolean(s.stockConfirmed) ||
            s.status === 'Packed' ||
            s.status === 'Ready for Dispatch' ||
            s.status === 'Pending Video Approval'
        );
      }
      return o.orderStatus === 'Confirmed' || o.orderStatus === 'Packed';
    },
    []
  );

  const isOrderDispatched = useCallback((o: Order): boolean => {
    if (o.orderStatus === 'Cancelled' || isRtoStatus(o.orderStatus)) {
      return false;
    }
    return (
      o.orderStatus === 'Shipped' ||
      (o.subOrders || []).some((s) => s.status === 'In Transit')
    );
  }, []);

  const isOrderDelivered = useCallback((o: Order): boolean => {
    const subs = o.subOrders || [];
    return (
      o.orderStatus === 'Delivered' ||
      (subs.length > 0 && subs.every((s) => s.status === 'Delivered'))
    );
  }, []);

  const isOrderCancelled = useCallback((o: Order): boolean => {
    const subs = o.subOrders || [];
    return (
      o.orderStatus === 'Cancelled' ||
      (subs.length > 0 && subs.every((s) => s.status === 'Cancelled'))
    );
  }, []);

  const rtoOrdersCount = useMemo(() => {
    return sortedOrders.filter(
      (o) =>
        isRtoStatus(o.orderStatus) ||
        (o.subOrders || []).some((s) => isRtoStatus(s.status))
    ).length;
  }, [sortedOrders]);

  const orderFilterCounts = useMemo(
    () => ({
      all: sortedOrders.length,
      pending_confirmation: sortedOrders.filter(isOrderPendingConfirmation)
        .length,
      confirmed_ready: sortedOrders.filter(isOrderConfirmedReady).length,
      dispatched: sortedOrders.filter(isOrderDispatched).length,
      delivered: sortedOrders.filter(isOrderDelivered).length,
      cancelled: sortedOrders.filter(isOrderCancelled).length,
      rto: rtoOrdersCount,
    }),
    [
      sortedOrders,
      isOrderPendingConfirmation,
      isOrderConfirmedReady,
      isOrderDispatched,
      isOrderDelivered,
      isOrderCancelled,
      rtoOrdersCount,
    ]
  );

  // --- Confirmed Buyer Tax Invoices matching Selected Month / Date Range (Sequential GST Order) ---
  const monthlyConfirmedBuyerBills = useMemo(() => {
    const useCustomRange = Boolean(bulkBillsFromDate || bulkBillsToDate);
    const toLocalYmd = (iso?: string): string => {
      if (!iso) return '';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '';
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    };

    const matched: Array<{
      order: Order;
      sub: VendorSubOrder;
      invoiceNumber: string;
      invoiceSeqNum: number;
      invoiceDateYmd: string;
      subIdx: number;
    }> = [];

    sortedOrders.forEach((order) => {
      if (order.orderStatus === 'Cancelled') return;
      (order.subOrders || []).forEach((sub, subIdx) => {
        if (sub.status === 'Cancelled') return;
        const assignedInv = getSubOrderAssignedInvoice(sub);
        // Strictly include only sub-orders with a real generated Buyer Tax Invoice (HH/2627/xxxxx)
        const invMatch = assignedInv.match(/^HH\/\d{4}\/0*(\d+)$/i);
        if (!invMatch) return;

        const dateYmd = toLocalYmd(
          sub.stockConfirmedAt || sub.createdAt || order.createdAt
        );
        if (!dateYmd) return;

        if (useCustomRange) {
          if (bulkBillsFromDate && dateYmd < bulkBillsFromDate) return;
          if (bulkBillsToDate && dateYmd > bulkBillsToDate) return;
        } else if (bulkBillsMonth) {
          if (!dateYmd.startsWith(`${bulkBillsMonth}-`)) return;
        }

        matched.push({
          order,
          sub,
          invoiceNumber: assignedInv,
          invoiceSeqNum: parseInt(invMatch[1], 10) || 0,
          invoiceDateYmd: dateYmd,
          subIdx,
        });
      });
    });

    // Sort in ascending GST invoice sequence order (HH/2627/00001, 00002, ...)
    matched.sort((a, b) => {
      if (a.invoiceSeqNum !== b.invoiceSeqNum) {
        return a.invoiceSeqNum - b.invoiceSeqNum;
      }
      return a.invoiceNumber.localeCompare(b.invoiceNumber);
    });

    return matched;
  }, [
    sortedOrders,
    bulkBillsMonth,
    bulkBillsFromDate,
    bulkBillsToDate,
    getSubOrderAssignedInvoice,
  ]);

  const monthlyConfirmedBillsTotal = useMemo(
    () =>
      monthlyConfirmedBuyerBills.reduce(
        (sum, entry) => sum + Number(entry.sub.grandTotal || 0),
        0
      ),
    [monthlyConfirmedBuyerBills]
  );

  const bulkBillsPeriodLabel = useMemo(() => {
    if (bulkBillsFromDate || bulkBillsToDate) {
      return `${bulkBillsFromDate || 'Start'} to ${bulkBillsToDate || 'Today'}`;
    }
    if (!bulkBillsMonth) return 'All Time';
    const [yy, mm] = bulkBillsMonth.split('-').map(Number);
    if (!yy || !mm) return bulkBillsMonth;
    return new Date(yy, mm - 1, 1).toLocaleDateString('en-IN', {
      month: 'short',
      year: 'numeric',
    });
  }, [bulkBillsMonth, bulkBillsFromDate, bulkBillsToDate]);

  const handleBulkBuyerBillsAction = useCallback(
    async (mode: 'download' | 'print') => {
      if (bulkBillsBusy) return;
      if (monthlyConfirmedBuyerBills.length === 0) {
        onShowToast(
          `No confirmed Buyer Tax Invoices found for ${bulkBillsPeriodLabel}.`,
          'info'
        );
        return;
      }

      setBulkBillsBusy(mode);
      try {
        const snapshots = monthlyConfirmedBuyerBills.map((entry) =>
          ensureSubOrderInvoiceSnapshot(
            entry.sub,
            entry.order,
            settings,
            entry.subIdx + 1
          )
        );
        const fileSlug =
          bulkBillsFromDate || bulkBillsToDate
            ? `${bulkBillsFromDate || 'start'}_to_${bulkBillsToDate || 'today'}`
            : bulkBillsMonth || 'all';
        const fileName = `HardwareHouse_BuyerBills_${fileSlug}.pdf`;

        const res = await generateBulkBuyerInvoicesPDF({
          snapshots,
          fileName,
          mode,
        });

        onShowToast(
          mode === 'download'
            ? `Downloaded ${res.count} Buyer Tax Invoice(s) in ${fileName}!`
            : `Opened ${res.count} Buyer Tax Invoice(s) for printing (${bulkBillsPeriodLabel})!`,
          'success'
        );
      } catch (err) {
        console.error('[BulkBuyerBills] Failed:', err);
        onShowToast(
          `Could not ${mode === 'download' ? 'generate combined PDF' : 'open print preview'}. Please try again.`,
          'error'
        );
      } finally {
        setBulkBillsBusy(null);
      }
    },
    [
      bulkBillsBusy,
      monthlyConfirmedBuyerBills,
      bulkBillsPeriodLabel,
      bulkBillsFromDate,
      bulkBillsToDate,
      bulkBillsMonth,
      settings,
      onShowToast,
    ]
  );

  // --- Filtered Orders (Newest First; NEVER hides unconfirmed orders in All Orders) ---
  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return sortedOrders.filter((o) => {
      if (orderStatusFilter === 'rto') {
        const hasRto =
          isRtoStatus(o.orderStatus) ||
          (o.subOrders || []).some((s) => isRtoStatus(s.status));
        if (!hasRto) return false;
      } else if (orderStatusFilter === 'pending_confirmation') {
        if (!isOrderPendingConfirmation(o)) return false;
      } else if (orderStatusFilter === 'confirmed_ready') {
        if (!isOrderConfirmedReady(o)) return false;
      } else if (orderStatusFilter === 'dispatched') {
        if (!isOrderDispatched(o)) return false;
      } else if (orderStatusFilter === 'delivered') {
        if (!isOrderDelivered(o)) return false;
      } else if (orderStatusFilter === 'cancelled') {
        if (!isOrderCancelled(o)) return false;
      } else if (
        orderStatusFilter !== 'all' &&
        o.orderStatus !== orderStatusFilter
      ) {
        return false;
      }
      if (orderVendorFilter !== 'all') {
        const matchesVendor =
          (o.items || []).some((i) => i.vendorId === orderVendorFilter) ||
          (o.subOrders || []).some((s) => s.vendorId === orderVendorFilter);
        if (!matchesVendor) return false;
      }
      if (!q) return true;
      const qDigits = q.replace(/\D/g, '');
      const orderPhones = `${o.customerPhone || ''} ${o.phone || ''} ${o.mobile || ''}`;
      return (
        (o.orderId || '').toLowerCase().includes(q) ||
        (o.id || '').toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.customerShopName || '').toLowerCase().includes(q) ||
        (o.buyerGstin || '').toLowerCase().includes(q) ||
        (o.buyerInvoiceNo || o.invoiceNumber || '').toLowerCase().includes(q) ||
        orderPhones.toLowerCase().includes(q) ||
        (qDigits.length >= 3 && orderPhones.replace(/\D/g, '').includes(qDigits)) ||
        (o.subOrders || []).some(
          (s) =>
            (s.subOrderId || '').toLowerCase().includes(q) ||
            (s.buyerInvoiceNo || s.invoiceNumber || '').toLowerCase().includes(q) ||
            (s.vendorInvoiceNo || '').toLowerCase().includes(q) ||
            (s.ocnNumber || '').toLowerCase().includes(q) ||
            (s.debitNoteNumber || '').toLowerCase().includes(q)
        )
      );
    });
  }, [
    sortedOrders,
    orderStatusFilter,
    orderVendorFilter,
    orderSearch,
    isOrderPendingConfirmation,
    isOrderConfirmedReady,
    isOrderDispatched,
    isOrderDelivered,
    isOrderCancelled,
  ]);

  const handleConfirmRtoStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rtoPromptTarget) return;
    const finalReason =
      rtoReasonPreset === 'Other'
        ? rtoCustomReason.trim() || 'Other'
        : rtoCustomReason.trim()
        ? `${rtoReasonPreset} — ${rtoCustomReason.trim()}`
        : rtoReasonPreset;

    try {
      if (rtoPromptTarget.kind === 'master') {
        await onUpdateOrderStatus(
          rtoPromptTarget.orderId,
          rtoPromptTarget.nextStatus,
          finalReason
        );
        onShowToast(
          `Order ${rtoPromptTarget.orderId} marked ${rtoPromptTarget.nextStatus}`,
          'success'
        );
      } else if (onUpdateSubOrderStatus) {
        await onUpdateSubOrderStatus(
          rtoPromptTarget.masterOrderId,
          rtoPromptTarget.subOrderId,
          rtoPromptTarget.nextStatus,
          finalReason
        );
        onShowToast(
          `Sub-Order ${rtoPromptTarget.subOrderId} marked ${rtoPromptTarget.nextStatus}`,
          'success'
        );
      }
      setRtoPromptTarget(null);
      setRtoCustomReason('');
    } catch {
      onShowToast('Could not update RTO status.', 'error');
    }
  };

  // --- Vendor Modal Openers ---
  const openCreateVendor = () => {
    const nextCode = getNextVendorCode(vendors);
    setEditingVendor(null);
    setVCode(nextCode);
    setVShopName('');
    setVOwnerName('');
    setVPhone('');
    setVWhatsapp('');
    setVPincode('203207');
    setVCity('Dadri, Greater Noida');
    setVGstin('');
    setVLoginId(nextCode);
    setVPassword(generateStrongPassword());
    setVDispatchMode('');
    setVendorModalOpen(true);
  };

  const openEditVendor = (vendor: Vendor) => {
    setEditingVendor(vendor);
    setVCode(vendor.vendorCode || 'V001');
    setVShopName(vendor.shopName);
    setVOwnerName(vendor.ownerName);
    setVPhone(vendor.phone);
    setVWhatsapp(vendor.whatsappNumber || vendor.phone);
    setVPincode(vendor.pickupPincode || '203207');
    setVCity(vendor.address || vendor.city);
    setVGstin(vendor.gstin || '');
    setVLoginId(vendor.loginId || vendor.phone);
    setVPassword(vendor.password);
    setVDispatchMode(normalizeDispatchMode(vendor.dispatchMode) || '');
    setVendorModalOpen(true);
  };

  const handleSaveVendorForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedShop = vShopName.trim();
    const cleanedOwner = vOwnerName.trim();
    const cleanedPw = vPassword.trim();

    if (!cleanedShop || !cleanedOwner || !cleanedPw) {
      onShowToast('Please fill all required vendor fields', 'error');
      return;
    }

    const vendorId = editingVendor ? editingVendor.id : '';
    const vendorCode = (vCode.trim() || getNextVendorCode(vendors)).toUpperCase();
    const phoneDigits = vPhone.replace(/\D/g, '') || vWhatsapp.replace(/\D/g, '');
    if (!phoneDigits) {
      onShowToast('Please enter a valid vendor phone / WhatsApp number', 'error');
      return;
    }
    const whatsappDigits = vWhatsapp.replace(/\D/g, '') || phoneDigits;

    const payload: Vendor = {
      id: vendorId,
      vendorId,
      vendorCode,
      shopName: cleanedShop,
      ownerName: cleanedOwner,
      phone: phoneDigits,
      whatsappNumber: whatsappDigits,
      address: vCity.trim() || 'Dadri, Greater Noida',
      city: vCity.trim() || 'Dadri, Greater Noida',
      pickupPincode: vPincode.trim() || '203207',
      gstin: vGstin.trim().toUpperCase(),
      status: editingVendor ? editingVendor.status : 'approved',
      loginId: vLoginId.trim() || phoneDigits,
      password: cleanedPw,
      commissionPercent: 0,
      customCommissionPercent: null,
      dispatchMode: vDispatchMode || null,
      isActive: editingVendor ? editingVendor.isActive : true,
      createdAt: editingVendor?.createdAt || new Date().toISOString(),
    };

    try {
      await onSaveVendor(payload);
      setVendorModalOpen(false);
      onShowToast(
        editingVendor
          ? `Vendor [${vendorCode}] ${cleanedShop} updated!`
          : `Vendor [${vendorCode}] ${cleanedShop} created!`,
        'success'
      );
    } catch {
      onShowToast('Could not save vendor. Please verify details.', 'error');
    }
  };

  const buildVendorInviteText = (v: Vendor) =>
    [
      `Hello *${v.ownerName}* (*${v.shopName}*),`,
      `Your B2B Vendor account on *${settings.storeName}* is active!`,
      ``,
      `*Vendor Code:* ${v.vendorCode}`,
      `*Portal URL:* ${window.location.origin}/vendor`,
      `*Login Phone / Code:* ${v.phone} (or ${v.vendorCode})`,
      `*Password:* ${v.password}`,
    ].join('\n');

  const handleCopyCredentials = async (v: Vendor) => {
    try {
      await navigator.clipboard.writeText(buildVendorInviteText(v));
      onShowToast(`Copied credentials for [${v.vendorCode}]`, 'success');
    } catch {
      onShowToast(`Code: ${v.vendorCode} | Pass: ${v.password}`, 'info');
    }
  };

  // --- Product Modal Openers ---
  const openCreateProduct = () => {
    if (vendors.length === 0) {
      onShowToast(
        'Please create at least one vendor account before adding a product.',
        'info'
      );
      setActiveTab('vendors');
      return;
    }
    setEditingProduct(null);
    setPVendorId(vendors[0].id);
    setPTitle('');
    setPCategory(categories[0]?.id || 'fasteners');
    setPSubCategory(categories[0]?.subCategories[0] || 'General');
    setPHsnCode('');
    setPGstPercent(String(settings.gstPercent ?? 18));
    setPMoq('1');
    setPImages([]);
    setPArtworkKey('drywall-screw');
    setPDescription('');
    setPApproval('approved');
    setPIsActive(true);
    setPMarkupPercent('10');
    setPVariants([
      {
        id: `var-${Date.now()}-1`,
        label: 'Standard Pack',
        unit: '1 Box',
        brand: vendors[0].shopName || IN_HOUSE_VENDOR_NAME,
        vendorPrice: 220,
        sellingPrice: 250,
        price: 250,
        mrp: 320,
        stock: 50,
        sku: '',
      },
    ]);
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setPVendorId(p.vendorId || vendors[0]?.id || '');
    setPTitle(p.name);
    setPCategory(p.categoryId);
    setPSubCategory(p.subCategory);
    setPHsnCode(p.hsnCode || '');
    setPGstPercent(String(p.gstPercent ?? settings.gstPercent ?? 18));
    setPMoq(String(p.moq));
    const existingGallery =
      Array.isArray(p.images) && p.images.length > 0
        ? p.images.filter(Boolean).slice(0, 6)
        : p.imageUrl
        ? [p.imageUrl]
        : [];
    setPImages(existingGallery);
    setPArtworkKey(p.artworkKey);
    setPDescription(p.description);
    setPApproval(
      p.approvalStatus === 'pending' ? 'pending_approval' : p.approvalStatus
    );
    setPIsActive(p.isActive);
    const baseP = Number(p.vendorPrice ?? p.price) || 100;
    const sellP = Number(p.sellingPrice ?? p.price) || baseP;
    const currentPct =
      baseP > 0 ? Math.max(0, Math.round(((sellP - baseP) / baseP) * 100)) : 10;
    setPMarkupPercent(String(currentPct));
    setPVariants(
      p.variants && p.variants.length > 0
        ? p.variants.map((v) => {
            const vBase =
              typeof v.vendorPrice === 'number' && v.vendorPrice > 0
                ? v.vendorPrice
                : typeof p.vendorPrice === 'number' && p.vendorPrice > 0
                ? p.vendorPrice
                : v.price;
            const vSell =
              typeof v.sellingPrice === 'number' && v.sellingPrice > 0
                ? v.sellingPrice
                : v.price || sellP;
            return {
              ...v,
              vendorPrice: vBase,
              sellingPrice: vSell,
              price: vSell,
            };
          })
        : [
            {
              id: `${p.id}-default`,
              label: p.unit,
              unit: p.unit,
              brand: p.vendorName,
              vendorPrice: baseP,
              sellingPrice: sellP,
              price: sellP,
              mrp: p.mrp,
              stock: p.stock,
              sku: p.sku || `HH-${p.id.slice(-4).toUpperCase()}`,
            },
          ]
    );
    setProductModalOpen(true);
  };

  const handleBrandLogoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onShowToast('Please choose a logo image under 5 MB', 'error');
      return;
    }

    setIsUploadingLogo(true);
    try {
      const publicUrl = await uploadImageToSupabaseStorage(file, 'branding');
      setSLogoUrl(publicUrl);
      onShowToast('Brand logo uploaded! Click Save Settings to apply.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not upload brand logo.';
      onShowToast(msg, 'error');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleCourierLogoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onShowToast('Please choose a courier logo image under 5 MB', 'error');
      return;
    }
    setCpUploading(true);
    try {
      const publicUrl = await uploadImageToSupabaseStorage(file, 'couriers');
      setCpLogoUrl(publicUrl);
      onShowToast('Courier partner logo uploaded!', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not upload courier logo.';
      onShowToast(msg, 'error');
    } finally {
      setCpUploading(false);
    }
  };

  const handleSaveCourierPartnerForm = async () => {
    if (!onSaveCourierPartner) return;
    if (!cpName.trim()) {
      onShowToast('Enter a courier partner name (e.g. Delhivery, Blue Dart)', 'error');
      return;
    }
    setCpSaving(true);
    try {
      await onSaveCourierPartner({
        id: cpEditId,
        name: cpName.trim(),
        code: (cpCode.trim() || cpName.replace(/[^A-Za-z0-9]/g, '')).toUpperCase(),
        logoUrl: cpLogoUrl.trim(),
      });
      setCpEditId(undefined);
      setCpName('');
      setCpCode('');
      setCpLogoUrl('');
      onShowToast('Courier partner saved!', 'success');
    } catch {
      onShowToast('Could not save courier partner.', 'error');
    } finally {
      setCpSaving(false);
    }
  };

  const handleSaveProductForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pTitle.trim() || pVariants.length === 0) {
      onShowToast(
        'Please enter a product title and at least 1 variant',
        'error'
      );
      return;
    }

    const vendorObj =
      vendors.find((v) => v.id === pVendorId || v.vendorId === pVendorId) ||
      vendors[0];
    if (!vendorObj) {
      onShowToast('Please select a valid vendor for this product.', 'error');
      return;
    }

    const vendorName = vendorObj.shopName || IN_HOUSE_VENDOR_NAME;
    const vendorCode = vendorObj.vendorCode || 'V001';

    const cleanVariants: ProductVariant[] = pVariants.map((v, idx) => {
      const vendorPrice = Math.max(
        1,
        Number(v.vendorPrice ?? v.price) || 100
      );
      const sellingPrice = Math.max(
        1,
        Number(v.sellingPrice ?? v.price) || vendorPrice
      );
      const mrp = Math.max(sellingPrice, Number(v.mrp) || sellingPrice);
      const stock = Math.max(0, Number(v.stock) || 0);
      return {
        id: v.id || `var-${Date.now()}-${idx + 1}`,
        label: v.label.trim() || v.unit.trim() || `Variant ${idx + 1}`,
        unit: v.unit.trim() || v.label.trim() || '1 Unit',
        brand: v.brand.trim() || vendorName,
        vendorPrice,
        sellingPrice,
        price: sellingPrice,
        mrp,
        stock,
        sku: v.sku.trim(),
      };
    });

    const primary = cleanVariants[0];
    const totalStock = cleanVariants.reduce((s, v) => s + v.stock, 0);
    const productId = editingProduct ? editingProduct.id : '';
    const sanitizedGallery = pImages
      .map((u) => sanitizeImageUrl(u))
      .filter((u): u is string => Boolean(u))
      .slice(0, 6);
    const cleanImg = sanitizedGallery[0] || '';

    const payload: Product = {
      id: productId,
      productId,
      vendorId: vendorObj.id,
      vendorCode,
      vendorName,
      name: pTitle.trim(),
      title: pTitle.trim(),
      categoryId: pCategory,
      category: pCategory,
      subCategory: pSubCategory.trim() || 'General',
      vendorPrice: primary.vendorPrice ?? primary.price,
      sellingPrice: primary.sellingPrice ?? primary.price,
      price: primary.sellingPrice ?? primary.price,
      mrp: primary.mrp,
      stock: totalStock,
      sku: primary.sku,
      unit: primary.unit,
      moq: Math.max(1, Number(pMoq) || 1),
      inStock: totalStock > 0 && pIsActive,
      isActive: pIsActive,
      approvalStatus: pApproval,
      rejectionReason:
        pApproval === 'approved' ? '' : editingProduct?.rejectionReason || '',
      gstPercent: Math.max(0, Math.min(28, Number(pGstPercent) || 18)),
      ordersPlaced: editingProduct?.ordersPlaced || 'Verified Wholesale Listing',
      rating: editingProduct?.rating || '4.8',
      deliveryText: editingProduct?.deliveryText || 'Est. delivery in 2–5 days',
      description:
        pDescription.trim() ||
        'Quality hardware product available on Hardware House.',
      specifications: editingProduct?.specifications || [],
      variants: cleanVariants,
      hsnCode: pHsnCode.trim().toUpperCase(),
      imageUrl: cleanImg,
      images: sanitizedGallery,
      artworkKey: pArtworkKey,
      popular: true,
      productViews: editingProduct?.productViews ?? 0,
      addToCartCount: editingProduct?.addToCartCount ?? 0,
      unitsSold: editingProduct?.unitsSold ?? 0,
      createdAt: editingProduct?.createdAt || new Date().toISOString(),
    };

    try {
      await onSaveProduct(payload);
      setProductModalOpen(false);
      onShowToast(
        editingProduct ? 'Product updated!' : 'Product added to catalog!',
        'success'
      );
    } catch {
      onShowToast('Could not save product.', 'error');
    }
  };

  // --- Mandatory Product Approval Handlers ---
  const handleApprovePendingProduct = async (
    product: Product,
    updates: {
      sellingPricesByVariantId: Record<string, number>;
      hsnCode: string;
      gstPercent: number;
    }
  ) => {
    const baseVariants: ProductVariant[] =
      product.variants && product.variants.length > 0
        ? product.variants
        : [
            {
              id: `${product.id}-default`,
              label: product.unit || '1 Box',
              unit: product.unit || '1 Box',
              brand: product.vendorName,
              vendorPrice: product.vendorPrice ?? product.price,
              sellingPrice: product.sellingPrice ?? product.price,
              price: product.sellingPrice ?? product.price,
              mrp: product.mrp,
              stock: product.stock,
              sku: product.sku || '',
            },
          ];

    const updatedVariants = baseVariants.map((v) => {
      const nextSell =
        updates.sellingPricesByVariantId[v.id] ??
        v.sellingPrice ??
        v.price ??
        v.vendorPrice ??
        100;
      const cleanSell = Math.max(1, Math.round(Number(nextSell) || 1));
      return {
        ...v,
        vendorPrice: v.vendorPrice ?? v.price,
        sellingPrice: cleanSell,
        price: cleanSell,
        mrp: Math.max(v.mrp || 0, cleanSell),
      };
    });

    const primary = updatedVariants[0];
    await onUpdateProduct(product.id, {
      variants: updatedVariants,
      sellingPrice: primary.sellingPrice ?? primary.price,
      price: primary.sellingPrice ?? primary.price,
      mrp: primary.mrp,
      hsnCode: updates.hsnCode.trim().toUpperCase(),
      gstPercent: updates.gstPercent,
      approvalStatus: 'approved',
      rejectionReason: '',
      isActive: true,
    });

    onShowToast(
      `Approved & published "${product.name}" live at ₹${primary.sellingPrice}!`,
      'success'
    );
  };

  const handleRejectPendingProduct = async (
    product: Product,
    reason: string
  ) => {
    await onUpdateProduct(product.id, {
      approvalStatus: 'rejected',
      rejectionReason: reason.trim(),
    });
    onShowToast(
      `Rejected "${product.name}". Reason is now visible to [${product.vendorCode}].`,
      'info'
    );
  };

  // --- Save Logistics Partner Setup ---
  const handleSaveLogisticsSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    const baseDel = Math.max(50, Number(logBaseDelivery) || 150);
    const perKg = Math.max(1, Number(logPerKgRate) || 15);
    await onSaveSettings({
      ...settings,
      deliveryCharge: baseDel,
      logisticsSettings: {
        partnerName: logPartnerName,
        merchantCode: logServiceToken.trim(),
        dispatchAlertEndpoint: logCallbackUrl.trim(),
        pickupWarehouseName: logWarehouseName.trim(),
        pickupPincode: logWarehousePincode.trim() || '202001',
        baseDeliveryChargePerVendor: baseDel,
        perKgRate: perKg,
        enableLiveTracking: true,
      },
    });
    onShowToast('Logistics Partner Setup saved!', 'success');
  };

  // --- Save WhatsApp Alert Setup, GST, Video Retention & 3-Color Theme ---
  const handleSaveGlobalSettingsAndTheme = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextTheme: ThemeSettings = {
      primaryColor: sPrimaryColor,
      secondaryColor: sSecondaryColor,
      accentColor: sAccentColor,
      brandName: sStoreName.trim() || 'Hardware House',
      logoUrl: sLogoUrl.trim(),
      contactPhone: sSupportPhone.trim() || '+91 7830831124',
    };

    const gstPct = Math.max(0, Math.min(28, Number(gstPercentSetting) || 18));
    const retDays = Number(videoRetentionDays) || 15;

    const cleanPhone = sSupportPhone.trim() || '+91 7830831124';
    const cleanEmail = sPlatformEmail.trim() || 'support@hardwarehouse.in';
    const cleanAddress =
      sLocation.trim() || 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001';

    await onSaveSettings({
      ...settings,
      storeName: sStoreName.trim() || 'Hardware House',
      legalName: companyLegalNameInput.trim(),
      companyCin: companyCinInput.trim().toUpperCase(),
      companyStateName: companyStateNameInput.trim(),
      companyStateCode: companyStateCodeInput.replace(/\D/g, '').slice(0, 2),
      allowVendorPrintBuyerInvoice: allowVendorBuyerInvoiceInput,
      supportPhone: cleanPhone,
      displayPhone: cleanPhone,
      platformSupportPhone: cleanPhone,
      platformEmail: cleanEmail,
      whatsappNumber: waAdminNumber.replace(/\D/g, '') || '917830831124',
      location: cleanAddress,
      address: cleanAddress,
      platformAddress: cleanAddress,
      defaultDispatchMode: sDefaultDispatchMode,
      enableGST: gstEnabledSetting,
      gstPercent: gstPct,
      enablePackagingVideo: enablePackagingVideoInput,
      videoAutoDeleteDays: retDays,
      adminPassword: sAdminPassword.trim() || 'Admin@2026',
      whatsappSettings: {
        adminNotifyPhone: waAdminNumber.replace(/\D/g, '') || '917830831124',
        alertServiceEndpoint: waEndpointUrl.trim(),
        enableAutoOrderAlerts: waAutoAlerts,
      },
      gstSettings: {
        enableGst: gstEnabledSetting,
        gstinNumber: gstinSetting.trim() || '09AABCH2026H1Z5',
        defaultGstPercent: gstPct,
      },
      themeSettings: nextTheme,
    });
    onShowToast(
      'Platform Settings, Dispatch Privacy Mode, GST & Theme saved live!',
      'success'
    );
  };

  const handleManualCleanExpiredVideos = async () => {
    if (!onCleanExpiredVideos) return;
    setIsCleaningVideos(true);
    try {
      const res = await onCleanExpiredVideos();
      if (res.cleanedCount > 0) {
        onShowToast(
          `Cleaned ${res.cleanedCount} expired packing video(s) older than ${res.retentionDays} days!`,
          'success'
        );
      } else {
        onShowToast(
          `No expired delivered videos older than ${res.retentionDays} days found.`,
          'info'
        );
      }
    } catch {
      onShowToast('Could not run expired video cleanup check.', 'error');
    } finally {
      setIsCleaningVideos(false);
    }
  };

  // --- Export CSV ---
  const handleExportOrdersCsv = () => {
    if (filteredOrders.length === 0) {
      onShowToast('No orders to export', 'info');
      return;
    }
    const headers = [
      'Master Order ID',
      'Sub-Order IDs',
      'Date',
      'Customer Name',
      'Phone',
      'Grand Total (INR)',
      'Advance Paid (INR)',
      'COD Balance (INR)',
      'Status',
    ];
    const rows = filteredOrders.map((o) => {
      const subStr = (o.subOrders || []).map((s) => s.subOrderId).join(' | ');
      const adv = o.advancePayableNow ?? 2 * o.deliveryCharge;
      const cod = o.remainingCodBalance ?? Math.max(0, o.grandTotal - adv);
      return [
        escapeCsvCell(o.orderId),
        escapeCsvCell(subStr),
        escapeCsvCell(o.createdAt),
        escapeCsvCell(o.customerName),
        escapeCsvCell(o.phone),
        escapeCsvCell(o.grandTotal),
        escapeCsvCell(adv),
        escapeCsvCell(cod),
        escapeCsvCell(o.orderStatus),
      ].join(',');
    });
    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hardware-house-b2b-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 100);
    onShowToast('Exported Master & Sub-Orders CSV', 'success');
  };

  // ==================== LOGIN SCREEN ====================
  if (!isAuthed) {
    return (
      <div
        className={`min-h-[100dvh] bg-neutral-950 text-white flex flex-col items-center justify-center p-4 transition-colors duration-200 ${
          adminTheme === 'day' ? 'super-admin-day-mode' : ''
        }`}
      >
        <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-400 hover:text-white transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Storefront</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleAdminTheme}
                aria-label={
                  adminTheme === 'day'
                    ? 'Switch Super Admin to Night Mode'
                    : 'Switch Super Admin to Day Mode'
                }
                title={
                  adminTheme === 'day'
                    ? 'Switch to Night Mode'
                    : 'Switch to Day Mode'
                }
                className="h-7 px-2.5 rounded-lg border border-neutral-700 bg-neutral-800/70 hover:bg-neutral-800 text-[11px] font-semibold text-neutral-200 inline-flex items-center gap-1 transition cursor-pointer"
              >
                {adminTheme === 'day' ? (
                  <>
                    <Moon className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Night</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>Day</span>
                  </>
                )}
              </button>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E85D1A]">
                <Shield className="w-3.5 h-3.5" />
                Super Admin (/admin)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <BrandLogo className="w-12 h-12 shrink-0" />
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-white">
                {settings.storeName}
              </h1>
              <p className="text-xs text-neutral-400 mt-0.5">
                B2B Multi-Vendor Control Tower &amp; Video Approval Desk
              </p>
            </div>
          </div>

          <form onSubmit={handleSuperLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                Super Admin Email
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => {
                  setLoginEmail(e.target.value);
                  if (loginError) setLoginError('');
                }}
                placeholder="admin@hardwarehouse.com"
                className="w-full h-11 px-3.5 rounded-xl bg-neutral-950 border border-neutral-800 text-sm text-white focus:outline-none focus:border-[#E85D1A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                Super Admin Password
              </label>
              <div className="relative">
                <input
                  type={showLoginPw ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => {
                    setLoginPassword(e.target.value);
                    if (loginError) setLoginError('');
                  }}
                  placeholder="Enter Super Admin password"
                  className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-neutral-950 border border-neutral-800 text-sm text-white focus:outline-none focus:border-[#E85D1A]"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPw((v) => !v)}
                  className="w-10 h-11 flex items-center justify-center text-neutral-400 hover:text-white absolute right-0 top-0"
                >
                  {showLoginPw ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {loginError && (
              <p className="text-xs font-semibold text-rose-400 bg-rose-950/60 border border-rose-800/60 rounded-xl px-3 py-2">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white font-bold text-sm shadow-lg shadow-orange-600/25 active:scale-[0.99] transition"
            >
              Sign In to Super Admin
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==================== AUTHENTICATED SUPER ADMIN DASHBOARD ====================
  return (
    <div
      className={`min-h-[100dvh] bg-neutral-950 text-neutral-100 flex flex-col overflow-x-hidden transition-colors duration-200 ${
        adminTheme === 'day' ? 'super-admin-day-mode' : ''
      }`}
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-neutral-900/95 backdrop-blur-md border-b border-neutral-800 safe-top">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold text-white truncate">
                  {settings.storeName} · Super Admin
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-800/60">
                  B2B Control Tower
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 truncate">
                Principal-to-Principal B2B Trading · Product Approvals ·
                Logistics &amp; Theme
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pushPerm === 'default' && (
              <button
                type="button"
                onClick={handleEnableAdminAlerts}
                className="h-9 px-3 rounded-lg bg-[#E85D1A]/20 hover:bg-[#E85D1A]/30 border border-[#E85D1A]/40 text-xs font-bold text-[#FF8A3D] flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Enable Order Alerts</span>
                <span className="sm:hidden">Alerts</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleAdminTheme}
              aria-label={
                adminTheme === 'day'
                  ? 'Switch Super Admin to Night Mode'
                  : 'Switch Super Admin to Day Mode'
              }
              title={
                adminTheme === 'day'
                  ? 'Switch to Night Mode (Dark Theme)'
                  : 'Switch to Day Mode (Light Theme)'
              }
              className="h-9 px-2.5 sm:px-3 rounded-lg border border-neutral-700 bg-neutral-800/70 hover:bg-neutral-800 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
            >
              {adminTheme === 'day' ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="hidden sm:inline">Night Mode</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="hidden sm:inline">Day Mode</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="h-9 px-3 rounded-lg border border-neutral-700 bg-neutral-800/70 hover:bg-neutral-800 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Store className="w-3.5 h-3.5 text-[#E85D1A]" />
              <span className="hidden sm:inline">View Storefront</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="h-9 px-3 rounded-lg bg-neutral-800 hover:bg-rose-950 hover:text-rose-300 text-xs font-semibold text-neutral-300 flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs (Scrollable Horizontal Slider with Left/Right Arrows on Desktop & Mobile) */}
        <div className="flex max-w-7xl w-full mx-auto px-2 sm:px-4 items-center gap-1.5 border-t border-neutral-800/80">
          {(canScrollTabsLeft || canScrollTabsRight) && (
            <button
              type="button"
              aria-label="Scroll tabs left"
              title="Scroll tabs left"
              disabled={!canScrollTabsLeft}
              onClick={() => scrollTabsBy(-260)}
              className={`w-7 h-7 rounded-lg border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white flex items-center justify-center shrink-0 transition cursor-pointer ${
                canScrollTabsLeft
                  ? 'opacity-100'
                  : 'opacity-25 pointer-events-none'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}

          <div
            ref={tabsScrollRef}
            onScroll={updateTabsScrollState}
            className="flex flex-1 min-w-0 flex-nowrap items-center gap-1 overflow-x-auto scroll-smooth no-scrollbar"
          >
            {(
              [
                {
                  id: 'dashboard' as SuperTab,
                  label: 'Overview & Lookup',
                  Icon: LayoutDashboard,
                },
                {
                  id: 'approvals' as SuperTab,
                  label: `Pending Approvals`,
                  badge: pendingApprovalProducts.length,
                  Icon: Clock,
                },
                ...(enablePackagingVideo
                  ? [
                      {
                        id: 'video-queue' as SuperTab,
                        label: `Packing Video Queue`,
                        badge: pendingVideoSubOrders.length,
                        Icon: FileVideo,
                      },
                    ]
                  : []),
                {
                  id: 'orders' as SuperTab,
                  label: `Orders (${orders.length})`,
                  Icon: ShoppingBag,
                },
                {
                  id: 'bills' as SuperTab,
                  label: 'Bills & Invoices',
                  Icon: FileText,
                },
                {
                  id: 'buyers' as SuperTab,
                  label: 'Buyers & Ledger',
                  Icon: Users,
                },
                {
                  id: 'commissions' as SuperTab,
                  label: 'Payouts & Settlements',
                  Icon: BadgeIndianRupee,
                },
                {
                  id: 'wallet-requests' as SuperTab,
                  label: 'Wallet Requests',
                  badge: pendingWalletRequestsCount,
                  Icon: Wallet,
                },
                {
                  id: 'vendors' as SuperTab,
                  label: `Vendors (${vendors.length})`,
                  Icon: Users,
                },
                {
                  id: 'products' as SuperTab,
                  label: `Products (${products.length})`,
                  Icon: Package,
                },
                {
                  id: 'stock' as SuperTab,
                  label: 'Stock',
                  Icon: Boxes,
                },
                {
                  id: 'analytics' as SuperTab,
                  label: 'Analytics',
                  Icon: BarChart3,
                },
                {
                  id: 'banners' as SuperTab,
                  label: 'Banners',
                  Icon: ImageIcon,
                },
                {
                  id: 'notifications' as SuperTab,
                  label: 'Broadcast & Notifications',
                  Icon: Megaphone,
                },
                {
                  id: 'logistics' as SuperTab,
                  label: 'Logistics Setup',
                  Icon: Truck,
                },
                {
                  id: 'integrations' as SuperTab,
                  label: 'Integrations (Courier & Razorpay)',
                  Icon: Webhook,
                },
                {
                  id: 'settings' as SuperTab,
                  label: 'Settings & Theme',
                  Icon: Palette,
                },
              ] as Array<{
                id: SuperTab;
                label: string;
                badge?: number;
                Icon: React.ComponentType<{ className?: string }>;
              }>
            ).map(({ id, label, badge, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  ref={(el) => {
                    tabButtonRefs.current[id] = el;
                  }}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`px-3.5 py-3 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 border-b-2 transition ${
                    active
                      ? 'border-[#E85D1A] text-[#E85D1A]'
                      : 'border-transparent text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                  {typeof badge === 'number' && badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black leading-none">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {(canScrollTabsLeft || canScrollTabsRight) && (
            <button
              type="button"
              aria-label="Scroll tabs right"
              title="Scroll tabs right"
              disabled={!canScrollTabsRight}
              onClick={() => scrollTabsBy(260)}
              className={`w-7 h-7 rounded-lg border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white flex items-center justify-center shrink-0 transition cursor-pointer ${
                canScrollTabsRight
                  ? 'opacity-100'
                  : 'opacity-25 pointer-events-none'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 md:px-4 py-4 md:py-6 pb-24 md:pb-16">
        {/* ==================== TAB 1: OVERVIEW & MASTER ORDER LOOKUP ==================== */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {/* KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                {
                  label: 'Total Vendors',
                  value: `${stats.activeVendors} / ${stats.totalVendors}`,
                  sub: 'V001, V002, V003...',
                  color: 'text-emerald-400',
                  onClick: () => setActiveTab('vendors'),
                },
                {
                  label: 'Master Orders',
                  value: stats.totalMasterOrders,
                  sub: `${stats.totalSubOrders} split sub-orders`,
                  color: 'text-sky-400',
                  onClick: () => setActiveTab('orders'),
                },
                enablePackagingVideo
                  ? {
                      label: 'Pending Video Queue',
                      value: stats.pendingVideoApprovals,
                      sub: 'Awaiting claim check',
                      color: 'text-amber-400',
                      onClick: () => setActiveTab('video-queue'),
                    }
                  : {
                      label: 'Pending Approvals',
                      value: pendingApprovalProducts.length,
                      sub: 'Vendor SKUs to price',
                      color: 'text-amber-400',
                      onClick: () => setActiveTab('approvals'),
                    },
                {
                  label: 'Total B2B Revenue',
                  value: formatRupees(stats.totalRevenue),
                  sub: 'Gross B2B GMV',
                  color: 'text-white',
                },
                {
                  label: 'Advance Collected',
                  value: formatRupees(stats.totalAdvanceCollected),
                  sub: '2× Delivery Prepaid',
                  color: 'text-emerald-400',
                },
                {
                  label: 'Pending COD Balance',
                  value: formatRupees(stats.totalPendingCod),
                  sub: 'Collect on delivery',
                  color: 'text-[#E85D1A]',
                },
              ].map((card) => (
                <div
                  key={card.label}
                  onClick={card.onClick}
                  className={`bg-neutral-900 border border-neutral-800 rounded-2xl p-4 ${
                    card.onClick
                      ? 'cursor-pointer hover:border-neutral-700 transition'
                      : ''
                  }`}
                >
                  <p className="text-[11px] font-semibold text-neutral-400">
                    {card.label}
                  </p>
                  <p
                    className={`mt-1.5 text-lg sm:text-xl font-extrabold tabular-nums ${card.color}`}
                  >
                    {card.value}
                  </p>
                  <p className="mt-1 text-[10.5px] text-neutral-500">
                    {card.sub}
                  </p>
                </div>
              ))}
            </div>

            {/* Master Order Search & Split Sub-Order Inspector */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#E85D1A]" />
                    <span>
                      Master Order Lookup (e.g. OD0001 or OD0001-HH0001-V001)
                    </span>
                  </h2>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Search any Master Order ID or Vendor Sub-Order ID to inspect
                    all split vendor sub-orders, packing videos, and combined
                    invoices.
                  </p>
                </div>

                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={masterOrderQuery}
                    onChange={(e) => setMasterOrderQuery(e.target.value)}
                    placeholder="Search OD0001, V001, customer..."
                    className="w-full h-10 pl-10 pr-4 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A]"
                  />
                </div>
              </div>

              {masterLookupOrders.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-500">
                  No orders yet. When a B2B order is placed from the storefront,
                  <code className="text-amber-400 mx-1">OD0001</code> and its
                  split vendor sub-orders will appear here.
                </div>
              ) : (
                <div className="space-y-3">
                  {masterLookupOrders.map((order) => {
                    const subOrders = order.subOrders || [];
                    const adv =
                      order.advancePayableNow ?? 2 * order.deliveryCharge;
                    const cod =
                      order.remainingCodBalance ??
                      Math.max(0, order.grandTotal - adv);

                    return (
                      <div
                        key={order.id}
                        className="bg-neutral-950 border border-neutral-800 rounded-2xl p-4 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-800 pb-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-mono font-black text-white">
                                {order.id}
                              </span>
                              {(() => {
                                const confirmedInvs = subOrders
                                  .map((s) => getSubOrderAssignedInvoice(s))
                                  .filter(Boolean);
                                return confirmedInvs.length > 0 ? (
                                  <span className="text-xs font-mono text-neutral-400">
                                    {confirmedInvs[0]}
                                    {confirmedInvs.length > 1
                                      ? ` (+${confirmedInvs.length - 1})`
                                      : ''}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-amber-950/70 border border-amber-700/60 text-amber-300">
                                    Invoice Pending
                                  </span>
                                );
                              })()}
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-950 text-indigo-300 border border-indigo-800">
                                {subOrders.length} Split Sub-Order(s)
                              </span>
                            </div>
                            <p className="text-xs text-neutral-400 mt-1">
                              Buyer:{' '}
                              <strong className="text-white">
                                {order.customerShopName &&
                                order.customerShopName.trim().toLowerCase() !==
                                  (order.customerName || '').trim().toLowerCase()
                                  ? `${order.customerShopName} (${order.customerName})`
                                  : order.customerName}
                              </strong>{' '}
                              (+91 {order.customerPhone})
                              {order.buyerGstin && (
                                <>
                                  {' '}·{' '}
                                  <span className="font-mono font-bold text-amber-300">
                                    GSTIN: {order.buyerGstin}
                                  </span>
                                </>
                              )}{' '}
                              · {order.customerAddress}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="text-right mr-2">
                              <p className="text-sm font-extrabold text-white">
                                Total: {formatRupees(order.grandTotal)}
                              </p>
                              <p className="text-[11px] text-emerald-400 font-bold">
                                Adv: {formatRupees(adv)} · COD:{' '}
                                <span className="text-[#E85D1A]">
                                  {formatRupees(cod)}
                                </span>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedInvoiceSubOrderId('master');
                                setSelectedInvoiceOrder(order);
                              }}
                              className="h-9 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-bold text-white inline-flex items-center gap-1.5"
                            >
                              <Receipt className="w-3.5 h-3.5 text-[#E85D1A]" />
                              <span>View Invoices</span>
                            </button>
                            {(() => {
                              const confirmedSubs = (order.subOrders || []).filter(
                                (s) => Boolean(getSubOrderAssignedInvoice(s))
                              );
                              if (confirmedSubs.length === 0) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={() => {
                                    confirmedSubs.forEach((s, idx) => {
                                      const snap = ensureSubOrderInvoiceSnapshot(
                                        s,
                                        order,
                                        settings,
                                        idx + 1
                                      );
                                      if ((snap.invoiceNumber || '').trim()) {
                                        generateInvoicePDF(snap);
                                      }
                                    });
                                    onShowToast(
                                      `Downloaded ${confirmedSubs.length} confirmed GST Tax Invoice PDF(s) for ${order.id}!`,
                                      'success'
                                    );
                                  }}
                                  className="h-9 px-3 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-xs font-extrabold text-white inline-flex items-center gap-1.5"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>
                                    Confirmed Invoice{confirmedSubs.length > 1 ? 's' : ''} PDF
                                  </span>
                                </button>
                              );
                            })()}
                            <button
                              type="button"
                              onClick={() => {
                                const msg = buildOrderWhatsAppMessage(
                                  order,
                                  settings
                                );
                                openExternalSafe(
                                  buildWhatsAppUrl(order.customerPhone, msg)
                                );
                              }}
                              className="h-9 px-3 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5" />
                              <span>Send WhatsApp Alert</span>
                            </button>
                          </div>
                        </div>

                        {/* Split Sub-Orders Table inside Master Order */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {subOrders.map((sub, subIdx) => {
                            const assignedBuyerInv =
                              getSubOrderAssignedInvoice(sub);
                            const subSnap = assignedBuyerInv
                              ? ensureSubOrderInvoiceSnapshot(
                                  sub,
                                  order,
                                  settings,
                                  subIdx + 1
                                )
                              : null;
                            return (
                              <div
                                key={sub.subOrderId}
                                className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 flex flex-col justify-between gap-2.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs font-mono font-black text-amber-400">
                                        {sub.subOrderId}
                                      </span>
                                      {assignedBuyerInv ? (
                                        <span className="text-[10.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200">
                                          {assignedBuyerInv}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-700/60 text-amber-300">
                                          Invoice Pending
                                        </span>
                                      )}
                                      {(isRtoDeliveredStatus(sub.status) ||
                                        sub.status === 'Cancelled') &&
                                        sub.debitNoteNumber && (
                                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-rose-950 border border-rose-700/70 text-rose-200">
                                            CN: {sub.debitNoteNumber}
                                          </span>
                                        )}
                                      {sub.status === 'Cancelled' &&
                                        sub.ocnNumber && (
                                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-950 border border-amber-700/70 text-amber-200">
                                            OCN: {sub.ocnNumber}
                                          </span>
                                        )}
                                      {sub.holdVideoForClaim && (
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800">
                                          Claim Hold Active
                                        </span>
                                      )}
                                      {sub.videoAutoCleaned && (
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400">
                                          Video Auto-Cleaned
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs font-bold text-white mt-0.5">
                                      [{sub.vendorCode}] {sub.vendorName}
                                    </p>
                                    <p className="text-[11px] text-neutral-400">
                                      {sub.items.length} SKU(s) · Subtotal:{' '}
                                      {formatRupees(sub.subtotal)} · COD:{' '}
                                      {formatRupees(sub.codBalanceToCollect)}
                                    </p>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                      isSubOrderPendingVendorConfirmation(sub)
                                        ? 'bg-amber-950/80 text-amber-300 border border-amber-700/70'
                                        : sub.status === 'Ready for Dispatch' ||
                                          sub.status === 'Delivered'
                                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                        : sub.status ===
                                          'Pending Video Approval'
                                        ? 'bg-amber-950 text-amber-300 border border-amber-800'
                                        : sub.status === 'Video Rejected'
                                        ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                        : 'bg-neutral-800 text-neutral-300'
                                    }`}
                                  >
                                    {isSubOrderPendingVendorConfirmation(sub)
                                      ? 'Pending Vendor Confirmation'
                                      : sub.status}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-800/80">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={!subSnap}
                                      title={
                                        subSnap
                                          ? `Download Tax Invoice PDF (${assignedBuyerInv})`
                                          : 'Tax Invoice will be generated after vendor confirms stock'
                                      }
                                      onClick={() => {
                                        if (!subSnap) return;
                                        generateInvoicePDF(subSnap);
                                        onShowToast(
                                          `Downloaded Tax Invoice PDF (${subSnap.invoiceNumber})!`,
                                          'success'
                                        );
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[11px] font-bold inline-flex items-center gap-1"
                                    >
                                      <Download className="w-3 h-3 text-[#E85D1A]" />
                                      <span>
                                        {assignedBuyerInv
                                          ? `${assignedBuyerInv} PDF`
                                          : 'Invoice Pending'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedInvoiceSubOrderId(
                                          sub.subOrderId
                                        );
                                        setSelectedInvoiceOrder(order);
                                      }}
                                      className="h-7 px-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[11px] font-semibold inline-flex items-center gap-1"
                                    >
                                      <Receipt className="w-3 h-3 text-amber-400" />
                                      <span>View</span>
                                    </button>
                                    {(isRtoDeliveredStatus(sub.status) ||
                                      sub.status === 'Cancelled') &&
                                      sub.debitNoteNumber && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            try {
                                              const vObj = vendors.find(
                                                (v) =>
                                                  v.id === sub.vendorId ||
                                                  v.vendorId === sub.vendorId ||
                                                  (!!sub.vendorCode &&
                                                    v.vendorCode?.toUpperCase() ===
                                                      sub.vendorCode.toUpperCase())
                                              );
                                              await generateRtoDebitNotePDF({
                                                subOrder: sub,
                                                masterOrder: order,
                                                settings,
                                                vendorGstin: vObj?.gstin,
                                              });
                                              onShowToast(
                                                `Downloaded Credit Note PDF (${sub.debitNoteNumber})!`,
                                                'success'
                                              );
                                            } catch {
                                              onShowToast(
                                                'Could not generate Credit Note PDF.',
                                                'error'
                                              );
                                            }
                                          }}
                                          className="h-7 px-2.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-700/70 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1"
                                        >
                                          <Download className="w-3 h-3" />
                                          <span>Download Credit Note (PDF)</span>
                                        </button>
                                      )}
                                    {sub.status === 'Cancelled' &&
                                      sub.ocnNumber && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            try {
                                              await generateOcnPDF({
                                                subOrder: sub,
                                                masterOrder: order,
                                                settings,
                                              });
                                              onShowToast(
                                                `Downloaded OCN PDF (${sub.ocnNumber})!`,
                                                'success'
                                              );
                                            } catch {
                                              onShowToast(
                                                'Could not generate OCN PDF.',
                                                'error'
                                              );
                                            }
                                          }}
                                          className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Download className="w-3 h-3" />
                                          <span>Download OCN (PDF)</span>
                                        </button>
                                      )}
                                    {enablePackagingVideo && sub.packingVideoUrl && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setActiveTab('video-queue')
                                        }
                                        className="h-7 px-2.5 rounded-lg bg-amber-500/20 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1"
                                      >
                                        <Video className="w-3 h-3" />
                                        <span>Review Video</span>
                                      </button>
                                    )}
                                    {enablePackagingVideo &&
                                      onToggleSubOrderClaimHold && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            try {
                                              const nextHold =
                                                !sub.holdVideoForClaim;
                                              await onToggleSubOrderClaimHold(
                                                order.id,
                                                sub.subOrderId,
                                                nextHold
                                              );
                                              onShowToast(
                                                nextHold
                                                  ? `Video held for claim/dispute on ${sub.subOrderId} (protected from auto-delete).`
                                                  : `Claim hold removed on ${sub.subOrderId}.`,
                                                'info'
                                              );
                                            } catch {
                                              onShowToast(
                                                'Could not update claim hold. Please try again.',
                                                'error'
                                              );
                                            }
                                          }}
                                          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                                            sub.holdVideoForClaim
                                              ? 'bg-rose-600 text-white'
                                              : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                                          }`}
                                        >
                                          <ShieldAlert className="w-3 h-3" />
                                          <span>
                                            {sub.holdVideoForClaim
                                              ? 'Video Held (Claim)'
                                              : 'Hold Video (Claim)'}
                                          </span>
                                        </button>
                                      )}
                                    {sub.shippingLabelUnlocked && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedShippingLabel({
                                            subOrder: sub,
                                            masterOrder: order,
                                          })
                                        }
                                        className="h-7 px-2.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                                      >
                                        <Printer className="w-3 h-3" />
                                        <span>Shipping Label</span>
                                      </button>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const msg =
                                        buildVendorSubOrderWhatsAppAlert(
                                          sub,
                                          order,
                                          settings
                                        );
                                      openExternalSafe(
                                        buildWhatsAppUrl(
                                          sub.vendorPhone ||
                                            settings.whatsappNumber,
                                          msg
                                        )
                                      );
                                    }}
                                    className="h-7 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-emerald-400 text-[11px] font-bold inline-flex items-center gap-1"
                                  >
                                    <WhatsAppIcon className="w-3 h-3" />
                                    <span>Alert Vendor</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 1B: MANDATORY PENDING PRODUCT APPROVALS ==================== */}
        {activeTab === 'approvals' && (
          <PendingProductApprovalsTab
            products={products}
            onApproveProduct={handleApprovePendingProduct}
            onRejectProduct={handleRejectPendingProduct}
            onShowToast={onShowToast}
          />
        )}

        {/* ==================== TAB 2: PACKING VIDEO APPROVAL QUEUE (FEATURE FLAGGED) ==================== */}
        {activeTab === 'video-queue' && enablePackagingVideo && (
          <div className="space-y-4">
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <FileVideo className="w-5 h-5 text-amber-400" />
                  <span>
                    Packing Video Approval Queue (Claim Protection System)
                  </span>
                </h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Watch the vendor&apos;s uploaded packing video before unlocking
                  their Shipping Label. Toggle{' '}
                  <strong className="text-rose-300">
                    Hold Video (Claim/Dispute)
                  </strong>{' '}
                  to protect any video from automatic retention cleanup.
                </p>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-amber-950/80 border border-amber-800 text-amber-300 text-xs font-extrabold">
                {pendingVideoSubOrders.length} Sub-Order(s) Pending Review
              </span>
            </div>

            {allSubOrders.filter(
              (x) => x.subOrder.packingVideoUrl || x.subOrder.videoAutoCleaned
            ).length === 0 ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-12 text-center space-y-2">
                <Video className="w-10 h-10 text-neutral-600 mx-auto" />
                <h3 className="text-sm font-bold text-white">
                  No Packing Videos Uploaded Yet
                </h3>
                <p className="text-xs text-neutral-400 max-w-md mx-auto">
                  When a vendor uploads a packing video in the Vendor Portal (
                  <code>/vendor</code>), it will appear here with a built-in video
                  player for Super Admin approval.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {allSubOrders
                  .filter(
                    (x) =>
                      x.subOrder.packingVideoUrl || x.subOrder.videoAutoCleaned
                  )
                  .map(({ masterOrder, subOrder }) => {
                    const noteVal =
                      rejectionNotesMap[subOrder.subOrderId] || '';
                    return (
                      <div
                        key={subOrder.subOrderId}
                        className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-mono font-black text-amber-400">
                                {subOrder.subOrderId}
                              </span>
                              {subOrder.holdVideoForClaim && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-950 text-rose-300 border border-rose-700">
                                  Held for Claim/Dispute
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-bold text-white mt-0.5">
                              Vendor: [{subOrder.vendorCode}]{' '}
                              {subOrder.vendorName}
                            </p>
                            <p className="text-[11px] text-neutral-400">
                              Buyer: {masterOrder.customerName} · Sub-Order:{' '}
                              {formatRupees(subOrder.grandTotal)}
                            </p>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                              subOrder.status === 'Pending Video Approval'
                                ? 'bg-amber-950 text-amber-300 border border-amber-700'
                                : subOrder.status === 'Video Rejected'
                                ? 'bg-rose-950 text-rose-300 border border-rose-700'
                                : 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                            }`}
                          >
                            {subOrder.status}
                          </span>
                        </div>

                        {/* Built-in HTML5 Video Player or Auto-Cleaned Notice */}
                        {subOrder.videoAutoCleaned &&
                        !subOrder.packingVideoUrl ? (
                          <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 text-xs text-neutral-400 flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span>
                              Packing video auto-cleaned after retention period
                            </span>
                          </div>
                        ) : (
                          <div className="bg-black rounded-xl overflow-hidden border border-neutral-800">
                            <video
                              src={subOrder.packingVideoUrl}
                              controls
                              playsInline
                              className="w-full max-h-60 object-contain bg-black"
                            />
                            <div className="px-3 py-1.5 bg-neutral-950 text-[11px] text-neutral-400 flex items-center justify-between">
                              <span>Packing Video Proof</span>
                              {subOrder.packingVideoUploadedAt && (
                                <span>
                                  Uploaded:{' '}
                                  {(() => {
                                    const d = new Date(
                                      subOrder.packingVideoUploadedAt
                                    );
                                    return Number.isNaN(d.getTime())
                                      ? subOrder.packingVideoUploadedAt
                                      : d.toLocaleTimeString('en-IN');
                                  })()}
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Claim Protection Hold Toggle */}
                        {onToggleSubOrderClaimHold && (
                          <div className="flex items-center justify-between bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2">
                            <div>
                              <p className="text-xs font-bold text-white">
                                Hold Video (Claim/Dispute)
                              </p>
                              <p className="text-[11px] text-neutral-400">
                                Prevents automatic deletion after delivery
                                retention window
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const nextHold = !subOrder.holdVideoForClaim;
                                  await onToggleSubOrderClaimHold(
                                    masterOrder.id,
                                    subOrder.subOrderId,
                                    nextHold
                                  );
                                  onShowToast(
                                    nextHold
                                      ? `Claim hold enabled for ${subOrder.subOrderId}. Video will NOT be auto-deleted.`
                                      : `Claim hold disabled for ${subOrder.subOrderId}.`,
                                    'info'
                                  );
                                } catch {
                                  onShowToast(
                                    'Could not update claim hold. Please try again.',
                                    'error'
                                  );
                                }
                              }}
                              className={`h-8 px-3 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 ${
                                subOrder.holdVideoForClaim
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                              }`}
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>
                                {subOrder.holdVideoForClaim
                                  ? 'Claim Hold ON'
                                  : 'Hold Video'}
                              </span>
                            </button>
                          </div>
                        )}

                        {/* Packed Items Summary */}
                        <div className="bg-neutral-950 rounded-xl p-2.5 text-xs space-y-1">
                          {subOrder.items.map((it, idx) => {
                            const isAvail = isOrderItemAvailable(it);
                            return (
                              <div
                                key={`${subOrder.subOrderId}-${idx}`}
                                className={`flex items-center justify-between gap-2 ${
                                  isAvail ? 'text-neutral-300' : 'text-neutral-500'
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <span className={isAvail ? '' : 'line-through'}>
                                    {idx + 1}. {it.productName} ({it.variantLabel})
                                  </span>
                                  {!isAvail && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-950/90 border border-rose-700/70 text-rose-300 text-[9.5px] font-bold">
                                      Unavailable / Removed by Seller
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`font-bold shrink-0 ${
                                    isAvail
                                      ? 'text-white'
                                      : 'line-through text-neutral-500'
                                  }`}
                                >
                                  Qty: {it.qty}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        {/* Approval / Rejection Controls */}
                        {subOrder.packingVideoUrl && (
                          <div className="space-y-2 pt-1">
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!onApproveSubOrderVideo) return;
                                  try {
                                    await onApproveSubOrderVideo(
                                      masterOrder.id,
                                      subOrder.subOrderId
                                    );
                                    onShowToast(
                                      `Approved ${subOrder.subOrderId}! Shipping label unlocked for [${subOrder.vendorCode}].`,
                                      'success'
                                    );
                                  } catch {
                                    onShowToast(
                                      'Could not approve packing video. Please try again.',
                                      'error'
                                    );
                                  }
                                }}
                                className="flex-1 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>
                                  Approve for Dispatch &amp; Unlock Label
                                </span>
                              </button>

                              {subOrder.shippingLabelUnlocked && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedShippingLabel({
                                      subOrder,
                                      masterOrder,
                                    })
                                  }
                                  className="h-10 px-3.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold flex items-center gap-1.5"
                                >
                                  <Printer className="w-4 h-4 text-[#E85D1A]" />
                                  <span>View Label</span>
                                </button>
                              )}
                            </div>

                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={noteVal}
                                onChange={(e) =>
                                  setRejectionNotesMap((prev) => ({
                                    ...prev,
                                    [subOrder.subOrderId]: e.target.value,
                                  }))
                                }
                                placeholder="Reason for rejection (e.g. Box seal not visible)"
                                className="flex-1 h-9 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!onRejectSubOrderVideo) return;
                                  try {
                                    await onRejectSubOrderVideo(
                                      masterOrder.id,
                                      subOrder.subOrderId,
                                      noteVal
                                    );
                                    onShowToast(
                                      `Rejected video for ${subOrder.subOrderId}. Vendor requested to re-upload.`,
                                      'info'
                                    );
                                  } catch {
                                    onShowToast(
                                      'Could not reject packing video. Please try again.',
                                      'error'
                                    );
                                  }
                                }}
                                className="h-9 px-3.5 rounded-xl bg-rose-950/90 hover:bg-rose-900 text-rose-200 border border-rose-800 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject &amp; Re-Upload</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: ALL MASTER ORDERS, SUB-ORDERS & RTO ==================== */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {/* Quick Status Filter Pills (Default: All Orders, Newest First) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    {
                      id: 'all',
                      label: `All Orders (${orderFilterCounts.all})`,
                      activeCls: 'bg-white text-neutral-950',
                      idleCls:
                        'bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white',
                    },
                    {
                      id: 'pending_confirmation',
                      label: `Pending Confirmation (${orderFilterCounts.pending_confirmation})`,
                      activeCls:
                        'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20',
                      idleCls:
                        'bg-amber-950/80 border border-amber-700/60 text-amber-300 hover:bg-amber-900/80',
                    },
                    {
                      id: 'confirmed_ready',
                      label: `Confirmed / AWB Ready (${orderFilterCounts.confirmed_ready})`,
                      activeCls: 'bg-emerald-600 text-white',
                      idleCls:
                        'bg-emerald-950/70 border border-emerald-800/60 text-emerald-300 hover:bg-emerald-900/80',
                    },
                    {
                      id: 'dispatched',
                      label: `Dispatched (${orderFilterCounts.dispatched})`,
                      activeCls: 'bg-sky-600 text-white',
                      idleCls:
                        'bg-neutral-900 border border-neutral-800 text-sky-300 hover:text-white',
                    },
                    {
                      id: 'delivered',
                      label: `Delivered (${orderFilterCounts.delivered})`,
                      activeCls: 'bg-emerald-700 text-white',
                      idleCls:
                        'bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white',
                    },
                    {
                      id: 'cancelled',
                      label: `Cancelled (${orderFilterCounts.cancelled})`,
                      activeCls: 'bg-rose-600 text-white',
                      idleCls:
                        'bg-rose-950/60 border border-rose-800/60 text-rose-300 hover:bg-rose-900',
                    },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setOrderStatusFilter(pill.id)}
                    className={`h-9 px-3.5 rounded-xl text-xs font-bold transition ${
                      orderStatusFilter === pill.id
                        ? pill.activeCls
                        : pill.idleCls
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setOrderStatusFilter('rto')}
                  className={`h-9 px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
                    orderStatusFilter === 'rto'
                      ? 'bg-orange-600 text-white shadow-md shadow-orange-600/25'
                      : 'bg-orange-950/60 border border-orange-800/70 text-orange-300 hover:bg-orange-950'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>RTO Orders ({rtoOrdersCount})</span>
                </button>
              </div>

              <button
                type="button"
                disabled={ordersRefreshing}
                onClick={() => void handleRefreshOrdersNow(false)}
                className="h-9 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-bold text-neutral-200 inline-flex items-center gap-1.5 disabled:opacity-50 transition"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#E85D1A] ${
                    ordersRefreshing ? 'animate-spin' : ''
                  }`}
                />
                <span>{ordersRefreshing ? 'Refreshing...' : 'Refresh'}</span>
              </button>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
                <div className="relative">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search OD0001, customer, phone..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A]"
                  />
                </div>
                <select
                  value={orderVendorFilter}
                  onChange={(e) => setOrderVendorFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white"
                >
                  <option value="all">Filter by Vendor: All</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      [{v.vendorCode}] {v.shopName}
                    </option>
                  ))}
                </select>
                <select
                  value={orderStatusFilter}
                  onChange={(e) =>
                    setOrderStatusFilter(
                      e.target.value as
                        | 'all'
                        | 'pending_confirmation'
                        | 'confirmed_ready'
                        | 'dispatched'
                        | 'delivered'
                        | 'cancelled'
                        | 'rto'
                        | OrderStatus
                    )
                  }
                  className="h-10 px-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white"
                >
                  <option value="all">Order Status: All</option>
                  <option value="pending_confirmation">
                    Pending Vendor Confirmation
                  </option>
                  <option value="confirmed_ready">Confirmed / AWB Ready</option>
                  <option value="dispatched">Dispatched</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="rto">RTO Orders Only</option>
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleExportOrdersCsv}
                className="h-10 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
              >
                <Download className="w-4 h-4 text-[#E85D1A]" />
                <span>Export B2B Orders (CSV)</span>
              </button>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-10 text-center">
                <p className="text-sm font-semibold text-neutral-400">
                  {orderStatusFilter === 'rto'
                    ? 'No RTO orders found.'
                    : orderStatusFilter === 'pending_confirmation'
                    ? 'No orders awaiting vendor confirmation.'
                    : orderStatusFilter === 'all'
                    ? 'No orders yet.'
                    : 'No orders match the selected filter.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredOrders.map((order) => {
                  const adv =
                    order.advancePayableNow ?? 2 * order.deliveryCharge;
                  const cod =
                    order.remainingCodBalance ??
                    Math.max(0, order.grandTotal - adv);
                  const masterIsRto = isRtoStatus(order.orderStatus);

                  return (
                    <div
                      key={order.orderId}
                      className={`bg-neutral-900 border rounded-2xl p-4 space-y-3 ${
                        masterIsRto
                          ? 'border-orange-700/70'
                          : 'border-neutral-800'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-mono font-extrabold text-white">
                              {order.orderId}
                            </span>
                            {(() => {
                              const confirmedInvs = (order.subOrders || [])
                                .map((s) => getSubOrderAssignedInvoice(s))
                                .filter(Boolean);
                              return confirmedInvs.length > 0 ? (
                                <span className="px-2 py-0.5 rounded-md text-[10.5px] font-mono font-bold bg-neutral-800 text-neutral-200">
                                  {confirmedInvs[0]}
                                  {confirmedInvs.length > 1
                                    ? ` (+${confirmedInvs.length - 1})`
                                    : ''}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-950/70 border border-amber-700/60 text-amber-300">
                                  Invoice Pending
                                </span>
                              );
                            })()}
                            {isOrderPendingConfirmation(order) && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-950/80 border border-amber-700/70 text-amber-300 inline-flex items-center gap-1">
                                <Clock className="w-2.5 h-2.5" />
                                Pending Vendor Confirmation
                              </span>
                            )}
                            {masterIsRto && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-gradient-to-r from-red-600 to-orange-600 text-white inline-flex items-center gap-1">
                                <RotateCcw className="w-2.5 h-2.5" />
                                {order.orderStatus}
                              </span>
                            )}
                            <span className="text-xs text-neutral-400">
                              {order.createdAt}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-neutral-800 text-neutral-300">
                              {order.paymentMode}
                            </span>
                          </div>
                          <p className="text-xs text-neutral-300 mt-1">
                            <strong>
                              {order.customerShopName &&
                              order.customerShopName.trim().toLowerCase() !==
                                (order.customerName || '').trim().toLowerCase()
                                ? `${order.customerShopName} (${order.customerName})`
                                : order.customerName}
                            </strong>{' '}
                            · +91 {order.phone}
                            {order.buyerGstin && (
                              <>
                                {' '}·{' '}
                                <span className="font-mono font-bold text-amber-300">
                                  GSTIN: {order.buyerGstin}
                                </span>
                              </>
                            )}{' '}
                            · {order.address}
                          </p>
                          {order.rtoReason && (
                            <p className="text-[11px] text-orange-300 font-semibold mt-1">
                              RTO Reason: {order.rtoReason}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-right mr-2">
                            <span className="text-base font-extrabold text-white tabular-nums block">
                              {formatRupees(order.grandTotal)}
                            </span>
                            <span className="text-[11px] text-emerald-400 font-bold">
                              Adv: {formatRupees(adv)} · COD:{' '}
                              {formatRupees(cod)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedInvoiceSubOrderId('master');
                              setSelectedInvoiceOrder(order);
                            }}
                            className="h-9 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-bold text-white inline-flex items-center gap-1.5"
                          >
                            <Receipt className="w-3.5 h-3.5 text-[#E85D1A]" />
                            <span>View Invoices</span>
                          </button>
                          {(() => {
                            const confirmedSubs = (order.subOrders || []).filter(
                              (s) => Boolean(getSubOrderAssignedInvoice(s))
                            );
                            if (confirmedSubs.length === 0) return null;
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  confirmedSubs.forEach((s, idx) => {
                                    const snap = ensureSubOrderInvoiceSnapshot(
                                      s,
                                      order,
                                      settings,
                                      idx + 1
                                    );
                                    if ((snap.invoiceNumber || '').trim()) {
                                      generateInvoicePDF(snap);
                                    }
                                  });
                                  onShowToast(
                                    `Downloaded ${confirmedSubs.length} confirmed GST Tax Invoice PDF(s) for ${order.id}!`,
                                    'success'
                                  );
                                }}
                                className="h-9 px-3 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-xs font-extrabold text-white inline-flex items-center gap-1.5"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>
                                  Confirmed PDF{confirmedSubs.length > 1 ? 's' : ''}
                                </span>
                              </button>
                            );
                          })()}
                          <select
                            value={order.orderStatus}
                            onChange={async (e) => {
                              const next = e.target.value as OrderStatus;
                              if (isRtoStatus(next)) {
                                setRtoReasonPreset(RTO_REASON_PRESETS[0]);
                                setRtoCustomReason(order.rtoReason || '');
                                setRtoPromptTarget({
                                  kind: 'master',
                                  orderId: order.orderId,
                                  nextStatus: next,
                                });
                                return;
                              }
                              try {
                                await onUpdateOrderStatus(order.orderId, next);
                                onShowToast(
                                  `Master Order ${order.orderId} marked ${next}`,
                                  'success'
                                );
                              } catch {
                                onShowToast(
                                  'Could not update master order status.',
                                  'error'
                                );
                              }
                            }}
                            className="h-9 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-xs font-bold text-white"
                          >
                            {ORDER_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>

                          {order.orderStatus === 'RTO Received' &&
                            onRestockMasterOrder && (
                              <button
                                type="button"
                                disabled={
                                  Boolean(order.isRestocked) ||
                                  restockingKey === order.orderId
                                }
                                onClick={async () => {
                                  setRestockingKey(order.orderId);
                                  try {
                                    const res = await onRestockMasterOrder(
                                      order.orderId
                                    );
                                    onShowToast(
                                      res.alreadyRestocked
                                        ? `Order ${order.orderId} is already restocked.`
                                        : `Restocked ${res.restockedUnits} unit(s) back to inventory!`,
                                      'success'
                                    );
                                  } catch {
                                    onShowToast(
                                      'Could not restock inventory.',
                                      'error'
                                    );
                                  } finally {
                                    setRestockingKey(null);
                                  }
                                }}
                                className={`h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 ${
                                  order.isRestocked
                                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-800 cursor-default'
                                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                }`}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>
                                  {order.isRestocked
                                    ? 'Inventory Restocked ✓'
                                    : restockingKey === order.orderId
                                    ? 'Restocking...'
                                    : 'Restock Inventory'}
                                </span>
                              </button>
                            )}
                        </div>
                      </div>

                      {/* Sub-Orders List */}
                      {order.subOrders && order.subOrders.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-neutral-800">
                          {order.subOrders.map((sub, subIdx) => {
                            const assignedBuyerInv =
                              getSubOrderAssignedInvoice(sub);
                            const assignedAwb = String(
                              sub.awbNumber || sub.awbCode || ''
                            ).trim();
                            const isSubPendingConfirm =
                              isSubOrderPendingVendorConfirmation(sub);
                            const isStep2DocsReady = Boolean(
                              !isSubPendingConfirm &&
                                sub.status !== 'Cancelled' &&
                                assignedBuyerInv &&
                                assignedAwb
                            );
                            const isSubConfirmedAwaitingAwb = Boolean(
                              !isSubPendingConfirm &&
                                sub.status !== 'Cancelled' &&
                                !isStep2DocsReady
                            );
                            const subSnap = isStep2DocsReady
                              ? ensureSubOrderInvoiceSnapshot(
                                  sub,
                                  order,
                                  settings,
                                  subIdx + 1
                                )
                              : null;
                            const subIsRto = isRtoStatus(sub.status);
                            const isStep3PickupReady =
                              isStep2DocsReady &&
                              (String(sub.status) === 'Ready for Pickup' ||
                                sub.status === 'Ready for Dispatch' ||
                                sub.status === 'In Transit' ||
                                sub.status === 'Delivered' ||
                                subIsRto);
                            return (
                              <div
                                key={sub.subOrderId}
                                className={`bg-neutral-950 border rounded-xl p-3 space-y-2 ${
                                  subIsRto
                                    ? 'border-orange-700/70'
                                    : 'border-neutral-800'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <span className="text-xs font-mono font-black text-amber-400">
                                      {sub.subOrderId}
                                    </span>
                                    <span className="text-[11px] font-mono font-bold text-neutral-300 ml-2">
                                      (Buyer:{' '}
                                      {assignedBuyerInv ? (
                                        assignedBuyerInv
                                      ) : (
                                        <span className="text-amber-300">
                                          Invoice Pending
                                        </span>
                                      )}
                                      {assignedBuyerInv && sub.vendorInvoiceNo
                                        ? ` · Vendor: ${sub.vendorInvoiceNo}`
                                        : ''}
                                      {sub.poRefNo ? ` · ${sub.poRefNo}` : ''})
                                    </span>
                                    <span className="text-xs font-bold text-white ml-2">
                                      [{sub.vendorCode}] {sub.vendorName}
                                    </span>
                                    {isSubPendingConfirm && (
                                      <span className="ml-2 px-2 py-0.5 rounded bg-amber-950/80 border border-amber-700/70 text-amber-300 text-[10px] font-black uppercase inline-flex items-center gap-1">
                                        <Clock className="w-2.5 h-2.5" />
                                        Pending Vendor Confirmation
                                      </span>
                                    )}
                                    {isSubConfirmedAwaitingAwb && (
                                      <span className="ml-2 px-2 py-0.5 rounded bg-sky-950/90 border border-sky-700/80 text-sky-300 text-[10px] font-black uppercase inline-flex items-center gap-1">
                                        <Package className="w-2.5 h-2.5" />
                                        Stock Confirmed · AWB Pending
                                      </span>
                                    )}
                                    {subIsRto && (
                                      <span className="ml-2 px-1.5 py-0.5 rounded bg-orange-600 text-white text-[10px] font-black uppercase">
                                        {sub.status}
                                      </span>
                                    )}
                                    {(isRtoDeliveredStatus(sub.status) ||
                                      sub.status === 'Cancelled') &&
                                      sub.debitNoteNumber && (
                                        <span className="ml-2 px-2 py-0.5 rounded bg-rose-950 border border-rose-700/70 text-rose-200 text-[10px] font-mono font-bold">
                                          CN: {sub.debitNoteNumber}
                                        </span>
                                      )}
                                    {sub.status === 'Cancelled' && (
                                      <>
                                        <span className="ml-2 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black uppercase">
                                          {sub.cancellationReason || 'Cancelled'}
                                        </span>
                                        {sub.ocnNumber && (
                                          <span className="ml-2 px-2 py-0.5 rounded bg-amber-950 border border-amber-700/70 text-amber-200 text-[10px] font-mono font-bold">
                                            OCN: {sub.ocnNumber}
                                          </span>
                                        )}
                                        {Number(
                                          sub.advanceAllocated ??
                                            sub.advancePaid ??
                                            order.advancePayableNow ??
                                            0
                                        ) > 0 && (
                                          <span className="ml-2 px-2 py-0.5 rounded bg-amber-950/90 border border-amber-700/70 text-amber-300 text-[10px] font-bold">
                                            Advance Paid — Refund Pending
                                          </span>
                                        )}
                                      </>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-bold text-neutral-300">
                                      Selling Total: {formatRupees(sub.grandTotal)} ·
                                      Vendor Base:{' '}
                                      {formatRupees(getSubOrderVendorBaseTotal(sub))} ·
                                      COD: {formatRupees(sub.codBalanceToCollect)}
                                    </span>
                                    {isSubPendingConfirm &&
                                      sub.status !== 'Cancelled' &&
                                      onConfirmSubOrderStock && (
                                        <button
                                          type="button"
                                          disabled={
                                            adminSubActionBusyKey ===
                                            `confirm:${sub.subOrderId}`
                                          }
                                          onClick={async () => {
                                            setAdminSubActionBusyKey(
                                              `confirm:${sub.subOrderId}`
                                            );
                                            try {
                                              const availMap: Record<
                                                number,
                                                'available' | 'not_available'
                                              > = {};
                                              (sub.items || []).forEach((_, idx) => {
                                                availMap[idx] = 'available';
                                              });
                                              await onConfirmSubOrderStock({
                                                masterOrderId: order.id,
                                                subOrderId: sub.subOrderId,
                                                itemAvailabilities: availMap,
                                              });
                                              onShowToast(
                                                `Stock confirmed for ${sub.subOrderId}. Click "Generate AWB & Tax Invoice" next when ready to pack.`,
                                                'success'
                                              );
                                            } catch (err) {
                                              onShowToast(
                                                err instanceof Error && err.message
                                                  ? err.message
                                                  : 'Could not confirm stock.',
                                                'error'
                                              );
                                            } finally {
                                              setAdminSubActionBusyKey(null);
                                            }
                                          }}
                                          className="h-7 px-2.5 rounded-lg bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-55 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <CheckCircle2 className="w-3 h-3" />
                                          <span>
                                            {adminSubActionBusyKey ===
                                            `confirm:${sub.subOrderId}`
                                              ? 'Confirming...'
                                              : 'Confirm Stock'}
                                          </span>
                                        </button>
                                      )}
                                    {isSubConfirmedAwaitingAwb &&
                                      onGenerateSubOrderAwb && (
                                        <button
                                          type="button"
                                          disabled={
                                            adminSubActionBusyKey ===
                                            `awb:${sub.subOrderId}`
                                          }
                                          onClick={async () => {
                                            setAdminSubActionBusyKey(
                                              `awb:${sub.subOrderId}`
                                            );
                                            try {
                                              const res =
                                                await onGenerateSubOrderAwb({
                                                  masterOrderId: order.id,
                                                  subOrderId: sub.subOrderId,
                                                  numBoxes:
                                                    courierDrafts[sub.subOrderId]
                                                      ?.numBoxes ??
                                                    sub.numBoxes ??
                                                    1,
                                                });
                                              onShowToast(
                                                `Generated AWB (${res.awbNumber}) & GST Invoice (${res.buyerInvoiceNo}) for ${sub.subOrderId}!`,
                                                'success'
                                              );
                                            } catch (err) {
                                              onShowToast(
                                                err instanceof Error && err.message
                                                  ? err.message
                                                  : 'Could not generate AWB & Tax Invoice.',
                                                'error'
                                              );
                                            } finally {
                                              setAdminSubActionBusyKey(null);
                                            }
                                          }}
                                          className="h-7 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-55 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Printer className="w-3 h-3" />
                                          <span>
                                            {adminSubActionBusyKey ===
                                            `awb:${sub.subOrderId}`
                                              ? 'Generating AWB...'
                                              : 'Generate AWB & Tax Invoice'}
                                          </span>
                                        </button>
                                      )}
                                    {onUpdateSubOrderStatus && (
                                      <select
                                        value={sub.status}
                                        onChange={async (e) => {
                                          const next = e.target
                                            .value as SubOrderStatus;
                                          if (isRtoStatus(next)) {
                                            setRtoReasonPreset(
                                              RTO_REASON_PRESETS[0]
                                            );
                                            setRtoCustomReason(
                                              sub.rtoReason || ''
                                            );
                                            setRtoPromptTarget({
                                              kind: 'sub',
                                              masterOrderId: order.orderId,
                                              subOrderId: sub.subOrderId,
                                              nextStatus: next,
                                            });
                                            return;
                                          }
                                          try {
                                            await onUpdateSubOrderStatus(
                                              order.orderId,
                                              sub.subOrderId,
                                              next
                                            );
                                            onShowToast(
                                              `Sub-Order ${sub.subOrderId} marked ${next}`,
                                              'success'
                                            );
                                          } catch {
                                            onShowToast(
                                              'Could not update sub-order status.',
                                              'error'
                                            );
                                          }
                                        }}
                                        className="h-7 px-2 rounded-lg bg-neutral-900 border border-neutral-700 text-[11px] font-bold text-white"
                                      >
                                        {SUB_ORDER_STATUSES.filter(
                                          (st) =>
                                            enablePackagingVideo ||
                                            (st !== 'Pending Video Approval' &&
                                              st !== 'Video Rejected') ||
                                            sub.status === st
                                        ).map((st) => (
                                          <option key={st} value={st}>
                                            {st}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                    {(sub.status === 'RTO Received' ||
                                      isRtoDeliveredStatus(sub.status)) &&
                                      onRestockSubOrder && (
                                        <button
                                          type="button"
                                          disabled={
                                            Boolean(sub.isRestocked) ||
                                            restockingKey === sub.subOrderId
                                          }
                                          onClick={async () => {
                                            setRestockingKey(sub.subOrderId);
                                            try {
                                              const res =
                                                await onRestockSubOrder(
                                                  order.orderId,
                                                  sub.subOrderId
                                                );
                                              onShowToast(
                                                res.alreadyRestocked
                                                  ? `Sub-Order ${sub.subOrderId} already restocked.`
                                                  : `Restocked ${res.restockedUnits} unit(s) for ${sub.subOrderId}!`,
                                                'success'
                                              );
                                            } catch {
                                              onShowToast(
                                                'Could not restock sub-order items.',
                                                'error'
                                              );
                                            } finally {
                                              setRestockingKey(null);
                                            }
                                          }}
                                          className={`h-7 px-2.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 ${
                                            sub.isRestocked
                                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800 cursor-default'
                                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                          }`}
                                        >
                                          <RotateCcw className="w-3 h-3" />
                                          <span>
                                            {sub.isRestocked
                                              ? 'Restocked ✓'
                                              : restockingKey === sub.subOrderId
                                              ? 'Restocking...'
                                              : 'Restock Inventory'}
                                          </span>
                                        </button>
                                      )}
                                    <button
                                      type="button"
                                      disabled={!subSnap}
                                      title={
                                        subSnap
                                          ? `Download Buyer Tax Invoice PDF (${assignedBuyerInv})`
                                          : 'Tax Invoice unlocks in Step 2 after AWB & Tax Invoice generation'
                                      }
                                      onClick={() => {
                                        if (!subSnap) return;
                                        generateInvoicePDF(subSnap);
                                        onShowToast(
                                          `Downloaded Buyer Tax Invoice PDF (${subSnap.invoiceNumber})!`,
                                          'success'
                                        );
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[11px] font-bold inline-flex items-center gap-1"
                                    >
                                      <Download className="w-3 h-3 text-[#E85D1A]" />
                                      <span>
                                        {assignedBuyerInv
                                          ? 'Buyer Tax Invoice'
                                          : 'Invoice Pending'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!isStep3PickupReady}
                                      title={
                                        isStep3PickupReady
                                          ? `Download Pickup Challan PDF (${sub.subOrderId})`
                                          : 'Pickup Challan unlocks in Step 3 once status is Ready for Dispatch / Ready for Pickup'
                                      }
                                      onClick={() => {
                                        if (!isStep3PickupReady) return;
                                        generatePickupChallanPDF({
                                          subOrder: sub,
                                          masterOrder: order,
                                          settings: {
                                            ...settings,
                                            courierPartners:
                                              courierPartners.length > 0
                                                ? courierPartners
                                                : settings.courierPartners,
                                          },
                                          courierPartners:
                                            courierPartners.length > 0
                                              ? courierPartners
                                              : settings.courierPartners,
                                          numBoxes:
                                            courierDrafts[sub.subOrderId]
                                              ?.numBoxes ??
                                            sub.numBoxes ??
                                            1,
                                          priceMode: 'selling',
                                          hideBuyerPhone: true,
                                        });
                                        onShowToast(
                                          `Downloaded Pickup Challan PDF (${sub.subOrderId})!`,
                                          'success'
                                        );
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed text-amber-300 text-[11px] font-bold inline-flex items-center gap-1"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>
                                        {isStep3PickupReady
                                          ? 'Pickup Challan'
                                          : 'Challan Locked'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!assignedBuyerInv}
                                      title={
                                        assignedBuyerInv
                                          ? `Download Invoice to Vendor PDF (${sub.vendorInvoiceNo || sub.subOrderId})`
                                          : 'Vendor Invoice unlocks in Step 2 after AWB & Tax Invoice generation'
                                      }
                                      onClick={() => {
                                        if (!assignedBuyerInv) return;
                                        const vObj = vendors.find(
                                          (v) =>
                                            v.id === sub.vendorId ||
                                            v.vendorId === sub.vendorId ||
                                            (!!sub.vendorCode &&
                                              v.vendorCode?.toUpperCase() ===
                                                sub.vendorCode.toUpperCase())
                                        );
                                        generateInvoiceToVendorPDF({
                                          subOrder: sub,
                                          masterOrder: order,
                                          settings,
                                          vendorGstin: vObj?.gstin,
                                        });
                                        onShowToast(
                                          `Downloaded Invoice to Vendor PDF (${sub.vendorInvoiceNo || sub.subOrderId})!`,
                                          'success'
                                        );
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-indigo-900/80 hover:bg-indigo-800 disabled:opacity-45 disabled:cursor-not-allowed text-indigo-200 text-[11px] font-bold inline-flex items-center gap-1"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>
                                        {assignedBuyerInv
                                          ? 'Invoice to Vendor'
                                          : 'Invoice Pending'}
                                      </span>
                                    </button>
                                    {(isRtoDeliveredStatus(sub.status) ||
                                      sub.status === 'Cancelled') &&
                                      sub.debitNoteNumber && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            try {
                                              const vObj = vendors.find(
                                                (v) =>
                                                  v.id === sub.vendorId ||
                                                  v.vendorId === sub.vendorId ||
                                                  (!!sub.vendorCode &&
                                                    v.vendorCode?.toUpperCase() ===
                                                      sub.vendorCode.toUpperCase())
                                              );
                                              await generateRtoDebitNotePDF({
                                                subOrder: sub,
                                                masterOrder: order,
                                                settings,
                                                vendorGstin: vObj?.gstin,
                                              });
                                              onShowToast(
                                                `Downloaded Credit Note PDF (${sub.debitNoteNumber})!`,
                                                'success'
                                              );
                                            } catch {
                                              onShowToast(
                                                'Could not generate Credit Note PDF.',
                                                'error'
                                              );
                                            }
                                          }}
                                          className="h-7 px-2.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-700/70 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1"
                                        >
                                          <Download className="w-3 h-3" />
                                          <span>Download Credit Note (PDF)</span>
                                        </button>
                                      )}
                                    {sub.status === 'Cancelled' &&
                                      sub.ocnNumber && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            try {
                                              await generateOcnPDF({
                                                subOrder: sub,
                                                masterOrder: order,
                                                settings,
                                              });
                                              onShowToast(
                                                `Downloaded OCN PDF (${sub.ocnNumber})!`,
                                                'success'
                                              );
                                            } catch {
                                              onShowToast(
                                                'Could not generate OCN PDF.',
                                                'error'
                                              );
                                            }
                                          }}
                                          className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Download className="w-3 h-3" />
                                          <span>Download OCN (PDF)</span>
                                        </button>
                                      )}
                                    <button
                                      type="button"
                                      disabled={!isStep2DocsReady}
                                      title={
                                        isStep2DocsReady
                                          ? `Download AWB Shipping Label PDF (${assignedAwb})`
                                          : 'AWB Shipping Label unlocks in Step 2 after Generate AWB & Tax Invoice'
                                      }
                                      onClick={() => {
                                        if (!isStep2DocsReady) return;
                                        generateAwbShippingLabelPDF({
                                          subOrder: sub,
                                          masterOrder: order,
                                          settings,
                                          courierPartners:
                                            courierPartners.length > 0
                                              ? courierPartners
                                              : settings.courierPartners,
                                          hideBuyerPhone: true,
                                        });
                                        onShowToast(
                                          `Downloaded AWB Label PDF (${sub.subOrderId})!`,
                                          'success'
                                        );
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[11px] font-bold inline-flex items-center gap-1"
                                    >
                                      <Printer className="w-3 h-3" />
                                      <span>
                                        {isStep2DocsReady
                                          ? 'AWB Label PDF'
                                          : 'AWB Pending'}
                                      </span>
                                    </button>
                                    {onToggleSubOrderClaimHold && (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            const nextHold =
                                              !sub.holdVideoForClaim;
                                            await onToggleSubOrderClaimHold(
                                              order.id,
                                              sub.subOrderId,
                                              nextHold
                                            );
                                            onShowToast(
                                              nextHold
                                                ? `Claim hold enabled for ${sub.subOrderId}`
                                                : `Claim hold disabled for ${sub.subOrderId}`,
                                              'info'
                                            );
                                          } catch {
                                            onShowToast(
                                              'Could not update claim hold.',
                                              'error'
                                            );
                                          }
                                        }}
                                        className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                                          sub.holdVideoForClaim
                                            ? 'bg-rose-600 text-white'
                                            : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                                        }`}
                                      >
                                        <ShieldAlert className="w-3 h-3" />
                                        <span>
                                          {sub.holdVideoForClaim
                                            ? 'Held for Claim'
                                            : 'Hold Video (Claim)'}
                                        </span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={!isStep2DocsReady}
                                      title={
                                        isStep2DocsReady
                                          ? `Preview AWB Shipping Label (${assignedAwb})`
                                          : 'AWB preview unlocks after vendor confirms stock & generates AWB'
                                      }
                                      onClick={() => {
                                        if (!isStep2DocsReady) return;
                                        setSelectedShippingLabel({
                                          subOrder: sub,
                                          masterOrder: order,
                                        });
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 disabled:opacity-45 disabled:cursor-not-allowed text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Preview AWB</span>
                                    </button>
                                  </div>
                                </div>
                                {/* Sub-Order Item Availability Breakdown */}
                                {Array.isArray(sub.items) && sub.items.length > 0 && (
                                  <div className="bg-neutral-900/70 border border-neutral-800/80 rounded-lg p-2 space-y-1 text-[11px]">
                                    {sub.items.map((it, itIdx) => {
                                      const avail = isOrderItemAvailable(it);
                                      const qty = Math.max(
                                        1,
                                        Number(it.qty || it.quantity || 1)
                                      );
                                      const sellingLine = Number(
                                        it.total ??
                                          it.subtotal ??
                                          (it.sellingPrice ??
                                            it.unitPrice ??
                                            it.price ??
                                            0) * qty
                                      );
                                      return (
                                        <div
                                          key={`${sub.subOrderId}-it-${itIdx}`}
                                          className={`flex flex-wrap items-center justify-between gap-2 ${
                                            avail
                                              ? 'text-neutral-200'
                                              : 'text-neutral-500'
                                          }`}
                                        >
                                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                            <span
                                              className={
                                                avail ? 'font-semibold' : 'line-through'
                                              }
                                            >
                                              {itIdx + 1}. {it.productName} (
                                              {it.variantLabel || it.unit}) × {qty}
                                            </span>
                                            {!avail && (
                                              <span className="px-1.5 py-0.5 rounded bg-rose-950 border border-rose-700/80 text-rose-300 text-[9.5px] font-extrabold">
                                                Unavailable / Removed by Seller
                                              </span>
                                            )}
                                          </div>
                                          <span className="font-mono font-bold shrink-0">
                                            {avail ? (
                                              formatRupees(sellingLine)
                                            ) : (
                                              <>
                                                <span className="line-through mr-1.5 text-neutral-600">
                                                  {formatRupees(sellingLine)}
                                                </span>
                                                <span className="text-rose-400">
                                                  ₹0
                                                </span>
                                              </>
                                            )}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                                {onUpdateOrderCourier && (
                                  <div className="pt-2 border-t border-neutral-800/80 flex flex-wrap items-center gap-2">
                                    <span className="text-[10px] font-bold uppercase text-neutral-400 inline-flex items-center gap-1">
                                      <Truck className="w-3 h-3 text-sky-400" />
                                      Courier / AWB:
                                    </span>
                                    {courierPartners.length > 0 && (
                                      <select
                                        value={
                                          courierPartners.find(
                                            (cp) =>
                                              (cp.name || '').toLowerCase() ===
                                              (
                                                courierDrafts[sub.subOrderId]
                                                  ?.courierName ??
                                                sub.courierName ??
                                                sub.logisticsPartner ??
                                                ''
                                              ).toLowerCase()
                                          )?.id || ''
                                        }
                                        onChange={(e) => {
                                          const picked = courierPartners.find(
                                            (cp) => cp.id === e.target.value
                                          );
                                          if (!picked) return;
                                          setCourierDrafts((prev) => ({
                                            ...prev,
                                            [sub.subOrderId]: {
                                              courierName: picked.name,
                                              courierLogoUrl: picked.logoUrl,
                                              awbNumber:
                                                prev[sub.subOrderId]
                                                  ?.awbNumber ??
                                                sub.awbNumber ??
                                                sub.awbCode ??
                                                '',
                                              numBoxes:
                                                prev[sub.subOrderId]
                                                  ?.numBoxes ??
                                                sub.numBoxes ??
                                                1,
                                            },
                                          }));
                                        }}
                                        className="h-7 px-2 rounded-lg bg-neutral-900 border border-neutral-700 text-[11px] font-bold text-sky-300"
                                      >
                                        <option value="">
                                          Select Partner...
                                        </option>
                                        {courierPartners.map((cp) => (
                                          <option key={cp.id} value={cp.id}>
                                            {cp.name} ({cp.code})
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                    <input
                                      type="text"
                                      value={
                                        courierDrafts[sub.subOrderId]
                                          ?.courierName ??
                                        sub.courierName ??
                                        sub.logisticsPartner ??
                                        ''
                                      }
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const matched = courierPartners.find(
                                          (cp) =>
                                            (cp.name || '').toLowerCase() ===
                                              val.trim().toLowerCase() ||
                                            (cp.code || '').toLowerCase() ===
                                              val.trim().toLowerCase()
                                        );
                                        setCourierDrafts((prev) => ({
                                          ...prev,
                                          [sub.subOrderId]: {
                                            courierName: val,
                                            courierLogoUrl:
                                              matched?.logoUrl ??
                                              prev[sub.subOrderId]
                                                ?.courierLogoUrl ??
                                              sub.courierLogoUrl ??
                                              '',
                                            awbNumber:
                                              prev[sub.subOrderId]?.awbNumber ??
                                              sub.awbNumber ??
                                              sub.awbCode ??
                                              '',
                                            numBoxes:
                                              prev[sub.subOrderId]?.numBoxes ??
                                              sub.numBoxes ??
                                              1,
                                          },
                                        }));
                                      }}
                                      placeholder="Courier Name"
                                      className="h-7 px-2.5 rounded-lg bg-neutral-900 border border-neutral-700 text-[11px] text-white w-36"
                                    />
                                    <input
                                      type="text"
                                      value={
                                        courierDrafts[sub.subOrderId]
                                          ?.awbNumber ??
                                        sub.awbNumber ??
                                        sub.awbCode ??
                                        ''
                                      }
                                      onChange={(e) =>
                                        setCourierDrafts((prev) => ({
                                          ...prev,
                                          [sub.subOrderId]: {
                                            courierName:
                                              prev[sub.subOrderId]
                                                ?.courierName ??
                                              sub.courierName ??
                                              sub.logisticsPartner ??
                                              '',
                                            courierLogoUrl:
                                              prev[sub.subOrderId]
                                                ?.courierLogoUrl ??
                                              sub.courierLogoUrl ??
                                              '',
                                            awbNumber: e.target.value,
                                            numBoxes:
                                              prev[sub.subOrderId]?.numBoxes ??
                                              sub.numBoxes ??
                                              1,
                                          },
                                        }))
                                      }
                                      placeholder="AWB / Tracking No."
                                      className="h-7 px-2.5 rounded-lg bg-neutral-900 border border-neutral-700 text-[11px] font-mono text-white w-40"
                                    />
                                    <label className="inline-flex items-center gap-1 text-[10px] font-bold text-neutral-400">
                                      <span>Boxes:</span>
                                      <input
                                        type="number"
                                        min={1}
                                        max={999}
                                        value={
                                          courierDrafts[sub.subOrderId]
                                            ?.numBoxes ??
                                          sub.numBoxes ??
                                          1
                                        }
                                        onChange={(e) =>
                                          setCourierDrafts((prev) => ({
                                            ...prev,
                                            [sub.subOrderId]: {
                                              courierName:
                                                prev[sub.subOrderId]
                                                  ?.courierName ??
                                                sub.courierName ??
                                                sub.logisticsPartner ??
                                                '',
                                              courierLogoUrl:
                                                prev[sub.subOrderId]
                                                  ?.courierLogoUrl ??
                                                sub.courierLogoUrl ??
                                                '',
                                              awbNumber:
                                                prev[sub.subOrderId]
                                                  ?.awbNumber ??
                                                sub.awbNumber ??
                                                sub.awbCode ??
                                                '',
                                              numBoxes: Math.max(
                                                1,
                                                Number(e.target.value) || 1
                                              ),
                                            },
                                          }))
                                        }
                                        className="h-7 w-14 px-2 rounded-lg bg-neutral-900 border border-neutral-700 text-[11px] font-mono text-white text-center"
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      disabled={
                                        savingCourierKey === sub.subOrderId
                                      }
                                      onClick={async () => {
                                        const draft = courierDrafts[
                                          sub.subOrderId
                                        ] || {
                                          courierName:
                                            sub.courierName ||
                                            sub.logisticsPartner ||
                                            '',
                                          courierLogoUrl:
                                            sub.courierLogoUrl || '',
                                          awbNumber:
                                            sub.awbNumber || sub.awbCode || '',
                                          numBoxes: sub.numBoxes || 1,
                                        };
                                        const matchedCp = courierPartners.find(
                                          (cp) =>
                                            (cp.name || '').toLowerCase() ===
                                              (draft.courierName || '')
                                                .trim()
                                                .toLowerCase() ||
                                            (cp.code || '').toLowerCase() ===
                                              (draft.courierName || '')
                                                .trim()
                                                .toLowerCase()
                                        );
                                        setSavingCourierKey(sub.subOrderId);
                                        try {
                                          await onUpdateOrderCourier({
                                            masterOrderId: order.orderId,
                                            subOrderId: sub.subOrderId,
                                            courierName: draft.courierName,
                                            courierLogoUrl:
                                              draft.courierLogoUrl ||
                                              matchedCp?.logoUrl ||
                                              '',
                                            awbNumber: draft.awbNumber,
                                            numBoxes: draft.numBoxes || 1,
                                          });
                                          onShowToast(
                                            `Saved Courier, Logo, AWB & Boxes for ${sub.subOrderId}`,
                                            'success'
                                          );
                                        } catch {
                                          onShowToast(
                                            'Could not save Courier / AWB details.',
                                            'error'
                                          );
                                        } finally {
                                          setSavingCourierKey(null);
                                        }
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-bold"
                                    >
                                      {savingCourierKey === sub.subOrderId
                                        ? 'Saving...'
                                        : 'Save AWB'}
                                    </button>
                                  </div>
                                )}
                                {sub.videoAutoCleaned && (
                                  <p className="text-[11px] text-neutral-400">
                                    Packing video auto-cleaned after retention
                                    period
                                  </p>
                                )}
                                <OrderTrackingTimeline
                                  status={sub.status}
                                  awbCode={sub.awbCode}
                                  logisticsPartner={sub.logisticsPartner}
                                  rejectionNote={sub.videoRejectionNote}
                                  rtoReason={sub.rtoReason}
                                  enablePackagingVideo={enablePackagingVideo}
                                  compact
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3A: DATE-WISE BILLS & TAX INVOICES + MONTHLY BULK BUYER BILLS ==================== */}
        {activeTab === 'bills' && (
          <div className="space-y-4">
            {/* Monthly / Date-Range Bulk Buyer Tax Invoices Export & Print Bar (Moved here from Orders tab) */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center shrink-0">
                    <Receipt className="w-4 h-4 text-[#E85D1A]" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-extrabold text-white">
                        Monthly Buyer Bills Export / Print
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          monthlyConfirmedBuyerBills.length > 0
                            ? 'bg-emerald-950/70 border-emerald-800/60 text-emerald-300'
                            : 'bg-amber-950/80 border-amber-700/60 text-amber-300'
                        }`}
                      >
                        {monthlyConfirmedBuyerBills.length} Confirmed Buyer{' '}
                        {monthlyConfirmedBuyerBills.length === 1
                          ? 'Invoice'
                          : 'Invoices'}
                        {monthlyConfirmedBuyerBills.length > 0
                          ? ` · Total: ${formatRupees(monthlyConfirmedBillsTotal)}`
                          : ''}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-0.5">
                      Bulk-export or print all confirmed GST Buyer Tax Invoices (
                      <span className="font-mono text-neutral-300">
                        HH/2627/...
                      </span>
                      ) for{' '}
                      <strong className="text-neutral-200">
                        {bulkBillsPeriodLabel}
                      </strong>{' '}
                      (1 bill per A4 page, sequential GST order).
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      bulkBillsBusy !== null ||
                      monthlyConfirmedBuyerBills.length === 0
                    }
                    onClick={() => void handleBulkBuyerBillsAction('download')}
                    className="h-9 px-3.5 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    {bulkBillsBusy === 'download' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {bulkBillsBusy === 'download'
                        ? 'Generating Combined PDF...'
                        : 'Download All Month Bills (Combined PDF)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      bulkBillsBusy !== null ||
                      monthlyConfirmedBuyerBills.length === 0
                    }
                    onClick={() => void handleBulkBuyerBillsAction('print')}
                    className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-neutral-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    {bulkBillsBusy === 'print' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Printer className="w-3.5 h-3.5 text-[#E85D1A]" />
                    )}
                    <span>
                      {bulkBillsBusy === 'print'
                        ? 'Preparing Print...'
                        : 'Print Month Bills'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-2.5 pt-2 border-t border-neutral-800/80">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="admin-bulk-bills-month"
                    className="text-[10.5px] font-bold uppercase tracking-wide text-neutral-400 inline-flex items-center gap-1"
                  >
                    <Calendar className="w-3 h-3 text-[#E85D1A]" />
                    <span>Select Month</span>
                  </label>
                  <input
                    id="admin-bulk-bills-month"
                    type="month"
                    value={bulkBillsMonth}
                    onChange={(e) => {
                      setBulkBillsMonth(e.target.value);
                      if (bulkBillsFromDate || bulkBillsToDate) {
                        setBulkBillsFromDate('');
                        setBulkBillsToDate('');
                      }
                    }}
                    className="h-9 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-semibold text-white focus:outline-none focus:border-[#E85D1A]"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="admin-bulk-bills-from"
                    className="text-[10.5px] font-bold uppercase tracking-wide text-neutral-400"
                  >
                    From Date (Optional)
                  </label>
                  <input
                    id="admin-bulk-bills-from"
                    type="date"
                    value={bulkBillsFromDate}
                    onChange={(e) => setBulkBillsFromDate(e.target.value)}
                    className="h-9 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-semibold text-white focus:outline-none focus:border-[#E85D1A]"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="admin-bulk-bills-to"
                    className="text-[10.5px] font-bold uppercase tracking-wide text-neutral-400"
                  >
                    To Date (Optional)
                  </label>
                  <input
                    id="admin-bulk-bills-to"
                    type="date"
                    value={bulkBillsToDate}
                    onChange={(e) => setBulkBillsToDate(e.target.value)}
                    className="h-9 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-semibold text-white focus:outline-none focus:border-[#E85D1A]"
                  />
                </div>

                {(bulkBillsFromDate || bulkBillsToDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setBulkBillsFromDate('');
                      setBulkBillsToDate('');
                    }}
                    className="h-9 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-bold text-neutral-200 transition cursor-pointer"
                  >
                    Reset to Month
                  </button>
                )}

                {monthlyConfirmedBuyerBills.length === 0 && (
                  <p className="text-[11px] font-semibold text-amber-300 bg-amber-950/80 border border-amber-700/60 px-3 py-1.5 rounded-xl ml-auto">
                    No confirmed Buyer Tax Invoices found for{' '}
                    {bulkBillsPeriodLabel} (unconfirmed &amp; cancelled orders
                    are excluded).
                  </p>
                )}
              </div>
            </div>

            <BillsInvoicesTab
              mode="admin"
              orders={orders}
              vendors={vendors}
              products={products}
              settings={settings}
              onViewOrder={(subOrderId, masterOrderId) => {
                setOrderSearch(subOrderId || masterOrderId);
                setActiveTab('orders');
              }}
              onShowToast={onShowToast}
            />
          </div>
        )}

        {/* ==================== TAB 3A-2: BUYERS DIRECTORY, INSTANT LOOKUP & TALLY LEDGER ==================== */}
        {activeTab === 'buyers' && (
          <BuyersLedgerTab
            orders={orders}
            settings={settings}
            onViewOrder={(subOrderId, masterOrderId) => {
              setOrderSearch(subOrderId || masterOrderId);
              setActiveTab('orders');
            }}
            onShowToast={onShowToast}
          />
        )}

        {/* ==================== TAB 3B: PRINCIPAL-TO-PRINCIPAL VENDOR PAYOUTS & SETTLEMENTS ==================== */}
        {activeTab === 'commissions' && (
          <CommissionPayoutsTab
            vendors={vendors}
            orders={orders}
            products={products}
            categories={categories}
            payouts={payouts}
            settings={settings}
            onSaveSettings={onSaveSettings}
            onRecordPayout={async (input) => {
              if (!onRecordPayout) {
                throw new Error('Payout recording is not configured.');
              }
              await onRecordPayout(input);
            }}
            onShowToast={onShowToast}
          />
        )}

        {/* ==================== TAB 3C: BUYER WALLET TOP-UP REQUESTS ==================== */}
        {activeTab === 'wallet-requests' && (
          <WalletRequestsTab
            onPendingCountChange={setPendingWalletRequestsCount}
            onShowToast={onShowToast}
          />
        )}

        {/* ==================== TAB 4: VENDOR MANAGEMENT (V001, V002...) ==================== */}
        {activeTab === 'vendors' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={vendorSearch}
                  onChange={(e) => setVendorSearch(e.target.value)}
                  placeholder="Search by Vendor Code (V001), shop, owner..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A]"
                />
              </div>

              <button
                type="button"
                onClick={openCreateVendor}
                className="h-10 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-orange-600/20 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Create Vendor ({getNextVendorCode(vendors)})</span>
              </button>
            </div>

            {filteredVendors.length === 0 ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-10 text-center space-y-2">
                <Users className="w-10 h-10 text-neutral-600 mx-auto" />
                <h3 className="text-sm font-bold text-white">
                  No vendors added yet
                </h3>
                <p className="text-xs text-neutral-400">
                  Click &ldquo;Create Vendor ({getNextVendorCode(vendors)})&rdquo;
                  above to onboard your first B2B hardware vendor.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredVendors.map((v) => {
                  const vRev = vendorRevenueMap.get(v.id) || {
                    sales: 0,
                    subOrdersCount: 0,
                  };
                  const vProdCount = products.filter(
                    (p) => p.vendorId === v.id
                  ).length;

                  return (
                    <div
                      key={v.id}
                      className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex flex-col justify-between gap-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-xs font-black">
                              {v.vendorCode}
                            </span>
                            <h3 className="text-sm font-extrabold text-white truncate">
                              {v.shopName}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                v.isActive
                                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                  : 'bg-rose-950 text-rose-300 border border-rose-800'
                              }`}
                            >
                              {v.isActive ? 'Approved & Active' : 'Suspended'}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-950/70 text-emerald-300 border border-emerald-800/60 inline-flex items-center gap-1">
                              TP Buy-Sell
                            </span>
                            {(() => {
                              const resolvedMode = resolveVendorDispatchMode(
                                v,
                                settings
                              );
                              const meta = DISPATCH_MODE_META[resolvedMode];
                              const isCustom = Boolean(v.dispatchMode);
                              return (
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border inline-flex items-center gap-1 ${meta.badgeClass}`}
                                  title={meta.description}
                                >
                                  <ShieldCheck className="w-2.5 h-2.5" />
                                  {isCustom
                                    ? meta.shortLabel
                                    : `Global · ${meta.shortLabel}`}
                                </span>
                              );
                            })()}
                          </div>
                          <p className="text-xs text-neutral-400 mt-1">
                            Owner:{' '}
                            <strong className="text-neutral-200">
                              {v.ownerName}
                            </strong>{' '}
                            · PIN: {v.pickupPincode || '203207'}
                          </p>
                          <p className="text-xs text-neutral-400 mt-0.5">
                            WhatsApp Alert: +{v.whatsappNumber || v.phone}
                            {v.gstin ? ` · GSTIN: ${v.gstin}` : ''}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="text-[11px] text-neutral-400">
                            {vProdCount} Products · {vRev.subOrdersCount}{' '}
                            Sub-Orders
                          </p>
                          <p className="text-sm font-extrabold text-emerald-400 tabular-nums mt-0.5">
                            {formatRupees(vRev.sales)}
                          </p>
                        </div>
                      </div>

                      <div className="bg-neutral-950 border border-neutral-800/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="truncate">
                          <span className="text-neutral-500">Login Phone: </span>
                          <span className="font-mono text-neutral-200">
                            {v.phone}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyCredentials(v)}
                            className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-semibold flex items-center gap-1"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openExternalSafe(
                                buildWhatsAppUrl(
                                  v.whatsappNumber || v.phone,
                                  buildVendorInviteText(v)
                                )
                              )
                            }
                            className="px-2 py-1 rounded-lg bg-[#25D366]/20 hover:bg-[#25D366]/30 text-[#25D366] text-[11px] font-bold flex items-center gap-1"
                          >
                            <WhatsAppIcon className="w-3 h-3" />
                            <span>Send Invite</span>
                          </button>
                        </div>
                      </div>

                      {/* Read-Only Vendor Bank Account Details for Payouts */}
                      {(() => {
                        const hasBank = Boolean(
                          v.bankAccountHolder ||
                            v.bankName ||
                            v.bankAccountNumber ||
                            v.bankIfsc ||
                            v.bankBranch ||
                            v.bankUpiId
                        );
                        return (
                          <div className="bg-neutral-950/90 border border-neutral-800/80 rounded-xl px-3 py-2.5 text-[11px] space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-emerald-400 inline-flex items-center gap-1.5">
                                <Landmark className="w-3.5 h-3.5" />
                                <span>Bank Details (Payouts)</span>
                              </span>
                              {hasBank && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const lines = [
                                      `Vendor: [${v.vendorCode}] ${v.shopName}`,
                                      v.bankAccountHolder
                                        ? `Account Holder: ${v.bankAccountHolder}`
                                        : '',
                                      v.bankName ? `Bank: ${v.bankName}` : '',
                                      v.bankAccountNumber
                                        ? `Account No: ${v.bankAccountNumber}`
                                        : '',
                                      v.bankIfsc ? `IFSC: ${v.bankIfsc}` : '',
                                      v.bankBranch
                                        ? `Branch: ${v.bankBranch}`
                                        : '',
                                      v.bankUpiId
                                        ? `UPI ID: ${v.bankUpiId}`
                                        : '',
                                    ].filter(Boolean);
                                    navigator.clipboard
                                      ?.writeText(lines.join('\n'))
                                      .then(() =>
                                        onShowToast(
                                          `Copied bank details for [${v.vendorCode}] ${v.shopName}`,
                                          'success'
                                        )
                                      )
                                      .catch(() =>
                                        onShowToast(
                                          'Could not copy bank details.',
                                          'error'
                                        )
                                      );
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-800/60 text-emerald-300 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>Copy Bank</span>
                                </button>
                              )}
                            </div>

                            {hasBank ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-neutral-300">
                                {v.bankAccountHolder && (
                                  <p className="truncate">
                                    <span className="text-neutral-500">
                                      Holder:{' '}
                                    </span>
                                    <span className="font-semibold text-neutral-100">
                                      {v.bankAccountHolder}
                                    </span>
                                  </p>
                                )}
                                {v.bankName && (
                                  <p className="truncate">
                                    <span className="text-neutral-500">
                                      Bank:{' '}
                                    </span>
                                    <span className="font-semibold text-neutral-100">
                                      {v.bankName}
                                    </span>
                                  </p>
                                )}
                                {v.bankAccountNumber && (
                                  <p className="truncate font-mono">
                                    <span className="text-neutral-500 font-sans">
                                      A/C:{' '}
                                    </span>
                                    <span className="text-amber-300 font-bold">
                                      {v.bankAccountNumber}
                                    </span>
                                  </p>
                                )}
                                {v.bankIfsc && (
                                  <p className="truncate font-mono">
                                    <span className="text-neutral-500 font-sans">
                                      IFSC:{' '}
                                    </span>
                                    <span className="text-neutral-100 font-bold">
                                      {v.bankIfsc}
                                    </span>
                                  </p>
                                )}
                                {v.bankBranch && (
                                  <p className="truncate">
                                    <span className="text-neutral-500">
                                      Branch:{' '}
                                    </span>
                                    <span>{v.bankBranch}</span>
                                  </p>
                                )}
                                {v.bankUpiId && (
                                  <p className="truncate font-mono">
                                    <span className="text-neutral-500 font-sans">
                                      UPI:{' '}
                                    </span>
                                    <span className="text-sky-300 font-semibold">
                                      {v.bankUpiId}
                                    </span>
                                  </p>
                                )}
                              </div>
                            ) : (
                              <p className="text-neutral-500 italic">
                                Bank account details not added by vendor yet.
                              </p>
                            )}
                          </div>
                        );
                      })()}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditVendor(v)}
                          className="h-8 px-3 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-200 flex items-center gap-1.5"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetPwVendor(v);
                            setNewResetPw(generateStrongPassword());
                          }}
                          className="h-8 px-3 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-200 flex items-center gap-1.5"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                          <span>Reset Password</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const nextState = !v.isActive;
                              await onUpdateVendor(v.id, {
                                isActive: nextState,
                                status: nextState ? 'approved' : 'blocked',
                              });
                              onShowToast(
                                nextState
                                  ? `Activated [${v.vendorCode}] ${v.shopName}`
                                  : `Suspended [${v.vendorCode}] ${v.shopName}`,
                                'info'
                              );
                            } catch {
                              onShowToast(
                                'Could not update vendor status. Please try again.',
                                'error'
                              );
                            }
                          }}
                          className={`h-8 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
                            v.isActive
                              ? 'bg-amber-950/80 hover:bg-amber-900/80 text-amber-300 border border-amber-800/60'
                              : 'bg-emerald-950/80 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-800/60'
                          }`}
                        >
                          {v.isActive ? (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              <span>Suspend</span>
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteVendor(v)}
                          className="h-8 px-2.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-300 text-xs font-semibold flex items-center gap-1 ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 5: ALL PRODUCTS & VARIANTS ==================== */}
        {activeTab === 'products' && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 flex-1">
                <div className="relative">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Search title or vendor code..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A]"
                  />
                </div>

                <select
                  value={prodVendorFilter}
                  onChange={(e) => setProdVendorFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white"
                >
                  <option value="all">All Vendors</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      [{v.vendorCode}] {v.shopName}
                    </option>
                  ))}
                </select>

                <select
                  value={prodCategoryFilter}
                  onChange={(e) => setProdCategoryFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white"
                >
                  <option value="all">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  value={prodApprovalFilter}
                  onChange={(e) =>
                    setProdApprovalFilter(
                      e.target.value as 'all' | ApprovalStatus
                    )
                  }
                  className="h-10 px-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white"
                >
                  <option value="all">All Approval States</option>
                  <option value="approved">Approved &amp; Live</option>
                  <option value="pending_approval">Pending Approval</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              <button
                type="button"
                onClick={openCreateProduct}
                className="h-10 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </button>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-10 text-center space-y-2">
                <Package className="w-10 h-10 text-neutral-600 mx-auto" />
                <h3 className="text-sm font-bold text-white">
                  No products available yet
                </h3>
                <p className="text-xs text-neutral-400">
                  Add products here or from any registered vendor account in the
                  Vendor Portal.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredProducts.map((p) => {
                  const vBase =
                    typeof p.vendorPrice === 'number' && p.vendorPrice > 0
                      ? p.vendorPrice
                      : p.price;
                  const sPrice =
                    typeof p.sellingPrice === 'number' && p.sellingPrice > 0
                      ? p.sellingPrice
                      : p.price;
                  const marginAmt = sPrice - vBase;
                  const marginPct =
                    vBase > 0 ? Math.round((marginAmt / vBase) * 100) : 0;

                  return (
                    <div
                      key={p.id}
                      className="bg-neutral-900 border border-neutral-800 rounded-2xl p-3.5 flex gap-3.5"
                    >
                      <div className="w-16 h-16 rounded-xl bg-neutral-800 p-1.5 shrink-0">
                        <ProductImage
                          imageUrl={p.imageUrl}
                          artworkKey={p.artworkKey}
                          alt={p.name}
                          className="w-full h-full object-contain"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-xs sm:text-sm font-bold text-white line-clamp-1">
                              {p.name}
                            </h3>
                            <p className="text-[11px] text-neutral-400 truncate">
                              Vendor:{' '}
                              <strong className="text-amber-400">
                                [{p.vendorCode || 'V001'}] {p.vendorName}
                              </strong>{' '}
                              · {p.variants?.length || 1} Variant(s) · Stock:{' '}
                              <strong className="text-white">{p.stock}</strong>
                            </p>
                          </div>
                          <span className="text-xs font-extrabold text-[#E85D1A] shrink-0">
                            Selling: ₹{sPrice}
                          </span>
                        </div>

                        {/* Dual Pricing, Approval Status & Admin Margin Badge Row */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                          {p.approvalStatus === 'pending_approval' ||
                          p.approvalStatus === 'pending' ? (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-300 font-bold">
                              Pending Approval
                            </span>
                          ) : p.approvalStatus === 'rejected' ? (
                            <span className="px-2 py-0.5 rounded bg-rose-950/80 border border-rose-800 text-rose-300 font-bold">
                              Rejected
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-800/60 text-emerald-300 font-bold">
                              Approved &amp; Live
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 font-semibold">
                            Vendor TP: <strong className="text-white">₹{vBase}</strong>
                          </span>
                          <span className="px-2 py-0.5 rounded bg-orange-950/60 border border-orange-800/60 text-orange-300 font-semibold">
                            Customer Selling: <strong className="text-[#E85D1A]">₹{sPrice}</strong>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              marginAmt > 0
                                ? 'bg-emerald-950/70 border border-emerald-800/60 text-emerald-300'
                                : 'bg-neutral-800 text-neutral-400'
                            }`}
                          >
                            Margin: {marginAmt >= 0 ? `+₹${marginAmt}` : `-₹${Math.abs(marginAmt)}`} ({marginPct}%)
                          </span>
                          {p.hsnCode && (
                            <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 font-mono">
                              HSN: {p.hsnCode}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 font-semibold">
                            GST {p.gstPercent ?? 18}%
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {(p.approvalStatus === 'pending_approval' ||
                            p.approvalStatus === 'pending') && (
                            <button
                              type="button"
                              onClick={() => setActiveTab('approvals')}
                              className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold flex items-center gap-1"
                            >
                              <Clock className="w-3 h-3" />
                              <span>Review &amp; Approve</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="h-7 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-semibold flex items-center gap-1"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Set Selling Price &amp; Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProduct(p)}
                            className="h-7 px-2 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 text-[11px] font-semibold ml-auto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 5B: QUICK INLINE STOCK MANAGEMENT ==================== */}
        {activeTab === 'stock' && (
          <div className="bg-white text-neutral-900 rounded-2xl p-4 sm:p-5 shadow-xl">
            <QuickStockManagementTab
              isSuperAdmin={true}
              products={products}
              vendors={vendors}
              onUpdateStockInline={async (params) => {
                if (onUpdateStockInline) {
                  await onUpdateStockInline(params);
                } else {
                  await onUpdateProduct(params.productId, {
                    stock: params.newStock,
                    inStock: params.newStock > 0,
                  });
                }
              }}
              onShowToast={onShowToast}
            />
          </div>
        )}

        {/* ==================== TAB 5C: PRODUCT ANALYTICS DASHBOARD ==================== */}
        {activeTab === 'analytics' && (
          <div className="bg-white text-neutral-900 rounded-2xl p-4 sm:p-5 shadow-xl">
            <ProductAnalyticsTab
              isSuperAdmin={true}
              products={products}
              orders={orders}
              vendors={vendors}
            />
          </div>
        )}

        {/* ==================== TAB 6: LOGISTICS PARTNER SETUP & LIVE TRACKING ==================== */}
        {activeTab === 'logistics' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Logistics Partner Configuration Card */}
            <form
              onSubmit={handleSaveLogisticsSetup}
              className="lg:col-span-5 bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4 h-fit"
            >
              <div>
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Truck className="w-5 h-5 text-[#E85D1A]" />
                  <span>Logistics Partner Setup</span>
                </h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Configure your B2B courier partner and delivery charge rate
                  used for Partial COD (Advance = 2 × Delivery Charge).
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Active Logistics / Courier Partner
                </label>
                <select
                  value={logPartnerName}
                  onChange={(e) =>
                    setLogPartnerName(
                      e.target.value as typeof logPartnerName
                    )
                  }
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                >
                  <option value="Delhivery B2B Surface">
                    Delhivery B2B Surface
                  </option>
                  <option value="Shiprocket B2B Cargo">
                    Shiprocket B2B Cargo
                  </option>
                  <option value="BlueDart Express">BlueDart Express</option>
                  <option value="Local Tempo Fleet">
                    Hardware House Local Tempo Fleet
                  </option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Base Delivery / Vendor (₹)
                  </label>
                  <input
                    type="number"
                    min={50}
                    value={logBaseDelivery}
                    onChange={(e) => setLogBaseDelivery(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Per-Kg Rate (₹/kg)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={logPerKgRate}
                    onChange={(e) => setLogPerKgRate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Courier Account Token / Merchant ID
                </label>
                <input
                  type="text"
                  value={logServiceToken}
                  onChange={(e) => setLogServiceToken(e.target.value)}
                  placeholder="Enter courier partner token"
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Live Tracking Callback URL
                </label>
                <input
                  type="url"
                  value={logCallbackUrl}
                  onChange={(e) => setLogCallbackUrl(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Central Hub Name
                  </label>
                  <input
                    type="text"
                    value={logWarehouseName}
                    onChange={(e) => setLogWarehouseName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Hub Pickup Pincode
                  </label>
                  <input
                    type="text"
                    value={logWarehousePincode}
                    onChange={(e) => setLogWarehousePincode(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-extrabold shadow-lg shadow-orange-600/20"
              >
                Save Logistics Partner Setup
              </button>
            </form>

            {/* Live Sub-Order Dispatch & Tracking Board */}
            <div className="lg:col-span-7 bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    Live Sub-Order Dispatch &amp; Tracking Timeline
                  </h3>
                  <p className="text-xs text-neutral-400">
                    Real-time 6-step tracking across all vendor sub-orders
                  </p>
                </div>
                <span className="text-xs font-bold text-emerald-400">
                  {logPartnerName}
                </span>
              </div>

              {allSubOrders.length === 0 ? (
                <div className="py-12 text-center text-xs text-neutral-500">
                  No active sub-orders to track yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {allSubOrders.map(({ masterOrder, subOrder }) => (
                    <div
                      key={subOrder.subOrderId}
                      className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-mono font-black text-amber-400">
                            {subOrder.subOrderId}
                          </span>
                          <span className="text-xs font-bold text-white ml-2">
                            [{subOrder.vendorCode}] {subOrder.vendorName} →{' '}
                            {masterOrder.customerName}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {onUpdateSubOrderStatus && (
                            <select
                              value={subOrder.status}
                              onChange={async (e) => {
                                const next = e.target.value as SubOrderStatus;
                                await onUpdateSubOrderStatus(
                                  masterOrder.id,
                                  subOrder.subOrderId,
                                  next
                                );
                                onShowToast(
                                  `${subOrder.subOrderId} status updated to ${next}`,
                                  'success'
                                );
                              }}
                              className="h-8 px-2.5 rounded-lg bg-neutral-900 border border-neutral-700 text-[11px] font-bold text-white"
                            >
                              <option value="New Order">New Order</option>
                              {(enablePackagingVideo ||
                                subOrder.status ===
                                  'Pending Video Approval') && (
                                <option value="Pending Video Approval">
                                  Pending Video Approval
                                </option>
                              )}
                              {(enablePackagingVideo ||
                                subOrder.status === 'Video Rejected') && (
                                <option value="Video Rejected">
                                  Video Rejected
                                </option>
                              )}
                              <option value="Ready for Dispatch">
                                Ready for Dispatch
                              </option>
                              <option value="In Transit">In Transit</option>
                              <option value="Delivered">Delivered</option>
                            </select>
                          )}
                        </div>
                      </div>

                      <OrderTrackingTimeline
                        status={subOrder.status}
                        awbCode={subOrder.awbCode}
                        logisticsPartner={subOrder.logisticsPartner}
                        rejectionNote={subOrder.videoRejectionNote}
                        enablePackagingVideo={enablePackagingVideo}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB: INTEGRATIONS (COURIER & RAZORPAY) ==================== */}
        {activeTab === 'integrations' && (
          <IntegrationsTab
            settings={settings}
            courierPartners={
              courierPartners.length > 0
                ? courierPartners
                : settings.courierPartners || []
            }
            onSaveSettings={onSaveSettings}
            onSaveCourierPartner={onSaveCourierPartner}
            onDeleteCourierPartner={onDeleteCourierPartner}
            onShowToast={onShowToast}
          />
        )}

        {/* ==================== TAB 7: WHATSAPP ALERT SETUP, GST, VIDEO RETENTION & 3-COLOR THEME MANAGER ==================== */}
        {activeTab === 'settings' && (
          <form
            onSubmit={handleSaveGlobalSettingsAndTheme}
            className="grid grid-cols-1 lg:grid-cols-2 gap-6"
          >
            {/* Left Column: WhatsApp Alert Setup, GST & Packing Video Retention */}
            <div className="space-y-6">
              {/* WhatsApp Alert Setup */}
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
                <div>
                  <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                    <WhatsAppIcon className="w-5 h-5 text-[#25D366]" />
                    <span>WhatsApp Alert Setup</span>
                  </h2>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Configure Super Admin WhatsApp number and automated alert
                    routing when new Master &amp; Vendor Sub-Orders are placed.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Super Admin WhatsApp Number (with 91)
                  </label>
                  <input
                    type="text"
                    required
                    value={waAdminNumber}
                    onChange={(e) => setWaAdminNumber(e.target.value)}
                    placeholder="917830831124"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    WhatsApp Alert Automation Endpoint URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={waEndpointUrl}
                    onChange={(e) => setWaEndpointUrl(e.target.value)}
                    placeholder="https://alerts.hardwarehouse.in/order-notify"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl bg-neutral-950 border border-neutral-800 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-white">
                      Automatic Sub-Order WhatsApp Alerts
                    </p>
                    <p className="text-[11px] text-neutral-400">
                      Notify vendor &amp; Super Admin when an order is split
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={waAutoAlerts}
                    onChange={(e) => setWaAutoAlerts(e.target.checked)}
                    className="w-4 h-4 accent-[#E85D1A]"
                  />
                </label>
              </div>

              {/* Optional GST Manager (Disabled by Default) */}
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-emerald-400" />
                      <span>Optional GST Tax Settings</span>
                    </h2>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      Disabled (OFF) by default. When turned ON, GST is
                      calculated on checkout and displayed on B2B invoices.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={gstEnabledSetting}
                    onClick={() => setGstEnabledSetting((v) => !v)}
                    className={`w-12 h-6 rounded-full transition-colors p-0.5 ${
                      gstEnabledSetting ? 'bg-[#E85D1A]' : 'bg-neutral-700'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                        gstEnabledSetting ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1">
                      Company Legal Name (For PDFs)
                    </label>
                    <input
                      type="text"
                      value={companyLegalNameInput}
                      onChange={(e) => setCompanyLegalNameInput(e.target.value)}
                      placeholder="e.g. Hardware House Wholesale Pvt. Ltd."
                      className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1">
                      Company CIN (Optional)
                    </label>
                    <input
                      type="text"
                      value={companyCinInput}
                      onChange={(e) =>
                        setCompanyCinInput(e.target.value.toUpperCase())
                      }
                      placeholder="e.g. U46633UP2026PTC000001"
                      className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1">
                      Store GSTIN Number
                    </label>
                    <input
                      type="text"
                      value={gstinSetting}
                      onChange={(e) => setGstinSetting(e.target.value)}
                      placeholder="09AABCH2026H1Z5"
                      className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1">
                      Default GST Percentage (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={28}
                      value={gstPercentSetting}
                      onChange={(e) => setGstPercentSetting(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1">
                      State Name (Auto-detected from GSTIN if blank)
                    </label>
                    <input
                      type="text"
                      value={companyStateNameInput}
                      onChange={(e) => setCompanyStateNameInput(e.target.value)}
                      placeholder="e.g. Uttar Pradesh"
                      className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1">
                      GST State Code (2 digits)
                    </label>
                    <input
                      type="text"
                      maxLength={2}
                      value={companyStateCodeInput}
                      onChange={(e) =>
                        setCompanyStateCodeInput(
                          e.target.value.replace(/\D/g, '').slice(0, 2)
                        )
                      }
                      placeholder="e.g. 09"
                      className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-950 border border-neutral-800 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-white">
                      Allow Vendors to Print Buyer Tax Invoice (Box Insert)
                    </p>
                    <p className="text-[11px] text-neutral-400">
                      When ON, vendors can download the Buyer Tax Invoice PDF to
                      insert inside the parcel box (strictly hides vendor name).
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={allowVendorBuyerInvoiceInput}
                    onChange={(e) =>
                      setAllowVendorBuyerInvoiceInput(e.target.checked)
                    }
                    className="w-4 h-4 accent-[#E85D1A] shrink-0"
                  />
                </label>
              </div>

              {/* Feature Flag: Packaging Video Workflow (On Hold by Default) */}
              <details className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 group">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <FileVideo className="w-4 h-4 text-amber-400" />
                      <span>
                        Advanced Feature Flag: Packaging Video Module
                      </span>
                    </h2>
                    <p className="text-[11px] text-neutral-400 mt-0.5">
                      Currently{' '}
                      <strong
                        className={
                          enablePackagingVideoInput
                            ? 'text-emerald-400'
                            : 'text-neutral-300'
                        }
                      >
                        {enablePackagingVideoInput
                          ? 'ENABLED'
                          : 'ON HOLD (Disabled)'}
                      </strong>{' '}
                      — hidden from vendor &amp; admin fulfillment until
                      re-enabled for 3rd-party integration.
                    </p>
                  </div>
                  <span className="text-[11px] font-bold text-neutral-400 group-open:rotate-180 transition">
                    ▾
                  </span>
                </summary>

                <div className="mt-4 pt-4 border-t border-neutral-800 space-y-4">
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-950 border border-neutral-800">
                    <div>
                      <p className="text-xs font-bold text-white">
                        Enable Packaging Video Requirement
                      </p>
                      <p className="text-[11px] text-neutral-400">
                        Keep OFF to let vendors dispatch immediately after stock
                        confirmation without uploading packing videos.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enablePackagingVideoInput}
                      onClick={() => setEnablePackagingVideoInput((v) => !v)}
                      className={`w-12 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                        enablePackagingVideoInput
                          ? 'bg-[#E85D1A]'
                          : 'bg-neutral-700'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                          enablePackagingVideoInput
                            ? 'translate-x-6'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {enablePackagingVideoInput && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-300 mb-1">
                          Auto-Delete Packing Videos After (Days)
                        </label>
                        <select
                          value={videoRetentionDays}
                          onChange={(e) =>
                            setVideoRetentionDays(e.target.value)
                          }
                          className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-bold text-white"
                        >
                          <option value="7">7 Days After Delivery</option>
                          <option value="10">10 Days After Delivery</option>
                          <option value="15">
                            15 Days After Delivery (Recommended)
                          </option>
                        </select>
                      </div>

                      <button
                        type="button"
                        disabled={isCleaningVideos}
                        onClick={handleManualCleanExpiredVideos}
                        className="h-10 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 disabled:opacity-60 text-amber-400 text-xs font-extrabold flex items-center justify-center gap-1.5 border border-neutral-700"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isCleaningVideos ? 'animate-spin' : ''
                          }`}
                        />
                        <span>
                          {isCleaningVideos
                            ? 'Cleaning Expired Videos...'
                            : 'Clean Expired Videos Now'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </details>
              {/* 3-Mode Vendor Dispatch & Privacy System */}
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
                <div>
                  <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-violet-400" />
                    <span>Vendor Dispatch &amp; Buyer Privacy Mode</span>
                  </h2>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Control what buyer details vendors can see on orders and
                    dispatch slips. Can be overridden per vendor in the Vendors
                    tab.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                    Default Vendor Dispatch &amp; Privacy Mode
                  </label>
                  <select
                    value={sDefaultDispatchMode}
                    onChange={(e) =>
                      setSDefaultDispatchMode(
                        e.target.value as VendorDispatchMode
                      )
                    }
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-bold text-white"
                  >
                    {DISPATCH_MODE_LIST.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.fullLabel}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-neutral-400 mt-1.5 leading-relaxed">
                    {(
                      DISPATCH_MODE_META[sDefaultDispatchMode] ||
                      DISPATCH_MODE_META.courier_label
                    ).description}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DISPATCH_MODE_LIST.map((m) => {
                    const selected = sDefaultDispatchMode === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => setSDefaultDispatchMode(m.value)}
                        className={`p-2.5 rounded-xl border text-left transition ${
                          selected
                            ? 'bg-neutral-800 border-[#E85D1A] text-white'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                        }`}
                      >
                        <p className="text-[11px] font-extrabold leading-tight">
                          {m.shortLabel}
                        </p>
                        <p className="text-[10px] text-neutral-400 mt-1 leading-snug">
                          {m.slipTitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Live 3-Color Theme & Branding Manager */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4 h-fit">
              <div>
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Palette className="w-5 h-5 text-[#E85D1A]" />
                  <span>Platform Identity, Contact &amp; 3-Color Theme</span>
                </h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Platform Address &amp; Support Phone appear on Customer Bills,
                  Return-To Shipping Labels, and masked vendor contacts.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Platform / Store Name
                  </label>
                  <input
                    type="text"
                    required
                    value={sStoreName}
                    onChange={(e) => setSStoreName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Platform Support Phone
                  </label>
                  <input
                    type="text"
                    required
                    value={sSupportPhone}
                    onChange={(e) => setSSupportPhone(e.target.value)}
                    placeholder="+91 7830831124"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Platform Address (Hub &amp; Invoices)
                  </label>
                  <input
                    type="text"
                    required
                    value={sLocation}
                    onChange={(e) => setSLocation(e.target.value)}
                    placeholder="Sabji Mandi, Jaiganj, Aligarh, UP - 202001"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Platform Official Email (PDF Invoices)
                  </label>
                  <input
                    type="email"
                    value={sPlatformEmail}
                    onChange={(e) => setSPlatformEmail(e.target.value)}
                    placeholder="support@hardwarehouse.in"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Super Admin Password
                  </label>
                  <input
                    type="text"
                    required
                    value={sAdminPassword}
                    onChange={(e) => setSAdminPassword(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>
              </div>

              {/* Brand Logo Upload & URL */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 space-y-2">
                <label className="block text-xs font-semibold text-neutral-300">
                  Brand Logo — Shown on All 4 PDFs (Upload Image or Paste URL)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={sLogoUrl}
                    onChange={(e) => setSLogoUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 h-9 px-3 rounded-lg bg-neutral-900 border border-neutral-800 text-xs text-white"
                  />
                  <label
                    className={`h-9 px-3 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                      isUploadingLogo ? 'opacity-60 pointer-events-none' : ''
                    }`}
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-[#E85D1A]" />
                    <span>
                      {isUploadingLogo ? 'Uploading...' : 'Upload Logo'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingLogo}
                      onChange={handleBrandLogoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Dynamic Courier Partners Manager (`courier_partners`) */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-sky-400" />
                      <span>Dynamic Courier Partners &amp; Logos (AWB &amp; Pickup Challan)</span>
                    </h4>
                    <p className="text-[11px] text-neutral-400 mt-0.5">
                      Add courier partners (Delhivery, Shiprocket, Blue Dart, DTDC, Xpressbees, etc.) with optional logos. Assigned partner logo automatically prints on AWB Labels &amp; Pickup Challans.
                    </p>
                  </div>
                </div>

                {/* Add / Edit Courier Partner Row */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={cpName}
                    onChange={(e) => setCpName(e.target.value)}
                    placeholder="Courier Name (e.g. Blue Dart)"
                    className="sm:col-span-3 h-9 px-3 rounded-lg bg-neutral-900 border border-neutral-800 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={cpCode}
                    onChange={(e) => setCpCode(e.target.value.toUpperCase())}
                    placeholder="Code (e.g. BLUEDART)"
                    className="sm:col-span-2 h-9 px-3 rounded-lg bg-neutral-900 border border-neutral-800 text-xs font-mono text-white"
                  />
                  <input
                    type="url"
                    value={cpLogoUrl}
                    onChange={(e) => setCpLogoUrl(e.target.value)}
                    placeholder="Logo URL (optional)"
                    className="sm:col-span-4 h-9 px-3 rounded-lg bg-neutral-900 border border-neutral-800 text-xs text-white"
                  />
                  <div className="sm:col-span-3 flex items-center gap-1.5">
                    <label
                      className={`h-9 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                        cpUploading ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-sky-400" />
                      <span>{cpUploading ? '...' : 'Logo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={cpUploading}
                        onChange={handleCourierLogoUpload}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={cpSaving}
                      onClick={handleSaveCourierPartnerForm}
                      className="flex-1 h-9 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      {cpSaving ? 'Saving...' : cpEditId ? 'Update' : 'Add Partner'}
                    </button>
                  </div>
                </div>

                {/* Configured Courier Partners List */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {courierPartners.map((cp) => (
                    <div
                      key={cp.id}
                      className="flex items-center justify-between gap-2 bg-neutral-900 border border-neutral-800 rounded-lg px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {cp.logoUrl && !failedCpLogos[cp.logoUrl] ? (
                          <img
                            src={cp.logoUrl}
                            alt={cp.name}
                            onError={() =>
                              setFailedCpLogos((prev) => ({
                                ...prev,
                                [cp.logoUrl]: true,
                              }))
                            }
                            className="h-7 w-14 object-contain rounded bg-white p-0.5 shrink-0"
                          />
                        ) : (
                          <span className="h-7 px-2 rounded bg-neutral-800 border border-neutral-700 text-[10px] font-mono font-extrabold text-sky-300 inline-flex items-center shrink-0">
                            {cp.code}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {cp.name}
                          </p>
                          <p className="text-[10px] font-mono text-neutral-500 truncate">
                            {cp.code} · {cp.logoUrl ? 'Logo Set' : 'Text Badge'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setCpEditId(cp.id);
                            setCpName(cp.name);
                            setCpCode(cp.code);
                            setCpLogoUrl(cp.logoUrl);
                          }}
                          className="h-6 px-2 rounded bg-neutral-800 hover:bg-neutral-700 text-[10px] font-bold text-neutral-200 cursor-pointer"
                        >
                          Edit
                        </button>
                        {onDeleteCourierPartner && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await onDeleteCourierPartner(cp.id);
                                onShowToast(`Removed ${cp.name}`, 'info');
                              } catch {
                                onShowToast(
                                  `Could not remove ${cp.name}.`,
                                  'error'
                                );
                              }
                            }}
                            className="h-6 px-1.5 rounded bg-rose-950/80 hover:bg-rose-900 text-rose-300 text-[10px] font-bold cursor-pointer"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3-Color Pickers */}
              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 space-y-1.5">
                  <label className="block text-[11px] font-bold text-neutral-300">
                    1. Primary Brand
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={sPrimaryColor}
                      onChange={(e) => setSPrimaryColor(e.target.value)}
                      className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                    />
                    <span className="text-xs font-mono text-white">
                      {sPrimaryColor}
                    </span>
                  </div>
                </div>

                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 space-y-1.5">
                  <label className="block text-[11px] font-bold text-neutral-300">
                    2. Secondary Dark
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={sSecondaryColor}
                      onChange={(e) => setSSecondaryColor(e.target.value)}
                      className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                    />
                    <span className="text-xs font-mono text-white">
                      {sSecondaryColor}
                    </span>
                  </div>
                </div>

                <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 space-y-1.5">
                  <label className="block text-[11px] font-bold text-neutral-300">
                    3. Accent Highlight
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={sAccentColor}
                      onChange={(e) => setSAccentColor(e.target.value)}
                      className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                    />
                    <span className="text-xs font-mono text-white">
                      {sAccentColor}
                    </span>
                  </div>
                </div>
              </div>

              {/* Live Preview Swatch Bar */}
              <div className="p-3 rounded-xl border border-neutral-800 bg-neutral-950 flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-300">
                  Live 3-Color Palette Preview
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className="px-3 py-1 rounded-lg text-xs font-extrabold text-white"
                    style={{ backgroundColor: sPrimaryColor }}
                  >
                    Primary
                  </span>
                  <span
                    className="px-3 py-1 rounded-lg text-xs font-extrabold text-white border border-neutral-700"
                    style={{ backgroundColor: sSecondaryColor }}
                  >
                    Secondary
                  </span>
                  <span
                    className="px-3 py-1 rounded-lg text-xs font-extrabold text-slate-950"
                    style={{ backgroundColor: sAccentColor }}
                  >
                    Accent
                  </span>
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-sm font-extrabold shadow-lg shadow-orange-600/20"
              >
                Save WhatsApp, GST, Retention &amp; Theme Settings
              </button>
            </div>
          </form>
        )}

        {/* ==================== TAB: BANNERS MANAGEMENT (CLOUDINARY + SUPABASE) ==================== */}
        {activeTab === 'banners' && (
          <div className="space-y-6">
            {/* Header Bar */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-[#E85D1A]" />
                  <span>Storefront Banners</span>
                </h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Upload promotional banner images directly to Cloudinary and
                  manage active homepage banners in Supabase.
                </p>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-950/70 border border-emerald-800/60 text-emerald-300 text-xs font-bold">
                  {bannersList.filter((b) => b.isActive).length} Active /{' '}
                  {bannersList.length} Total
                </span>
                <button
                  type="button"
                  onClick={() => void loadBanners()}
                  disabled={bannersLoading}
                  className="h-9 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-bold text-neutral-200 flex items-center gap-1.5 disabled:opacity-50 transition"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${bannersLoading ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Add New Banner Form Card */}
            <form
              onSubmit={handleSaveBanner}
              className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <ImagePlus className="w-4 h-4 text-[#E85D1A]" />
                  <span>Upload &amp; Add New Banner</span>
                </h3>
                {bannerImageUrl && (
                  <button
                    type="button"
                    onClick={() => setBannerImageUrl('')}
                    disabled={bannerUploading || bannerSaving}
                    className="text-xs font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear Image</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left: Cloudinary Image Upload & Live Preview */}
                <div className="lg:col-span-5 space-y-3">
                  <input
                    ref={bannerFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleBannerFileChange}
                    className="hidden"
                  />

                  {bannerImageUrl ? (
                    <div className="space-y-2.5">
                      <div className="relative rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 aspect-[16/7]">
                        <img
                          src={bannerImageUrl}
                          alt={bannerTitle || 'Uploaded banner preview'}
                          className="w-full h-full object-cover"
                        />
                        {bannerUploading && (
                          <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2">
                            <Loader2 className="w-6 h-6 text-[#E85D1A] animate-spin" />
                            <span className="text-xs font-bold text-white">
                              Uploading new image...
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => bannerFileInputRef.current?.click()}
                          disabled={bannerUploading || bannerSaving}
                          className="h-9 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-bold text-neutral-200 flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5 text-[#E85D1A]" />
                          <span>Replace Image</span>
                        </button>
                        <div className="min-w-0 flex-1 px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-400 truncate">
                          {bannerImageUrl}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => bannerFileInputRef.current?.click()}
                      disabled={bannerUploading || bannerSaving}
                      className="w-full aspect-[16/7] rounded-xl border-2 border-dashed border-neutral-700 hover:border-[#E85D1A] bg-neutral-950/70 flex flex-col items-center justify-center gap-2 p-4 text-center transition disabled:opacity-60"
                    >
                      {bannerUploading ? (
                        <>
                          <Loader2 className="w-7 h-7 text-[#E85D1A] animate-spin" />
                          <span className="text-xs font-bold text-white">
                            Uploading image to Cloudinary...
                          </span>
                          <span className="text-[11px] text-neutral-400">
                            Please wait while we generate your secure image URL
                          </span>
                        </>
                      ) : (
                        <>
                          <div className="w-11 h-11 rounded-xl bg-[#E85D1A]/15 border border-[#E85D1A]/30 flex items-center justify-center">
                            <Upload className="w-5 h-5 text-[#E85D1A]" />
                          </div>
                          <span className="text-xs font-extrabold text-white">
                            Click to Choose Banner Image
                          </span>
                          <span className="text-[11px] text-neutral-400">
                            JPG, PNG, or WebP (max 10 MB) &middot; Recommended
                            16:6 wide ratio
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* Right: Banner Metadata Inputs */}
                <div className="lg:col-span-7 space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-bold text-neutral-300 mb-1">
                        Title (Optional)
                      </label>
                      <input
                        type="text"
                        value={bannerTitle}
                        onChange={(e) => setBannerTitle(e.target.value)}
                        placeholder="e.g. Bulk Fasteners Monsoon Sale"
                        maxLength={120}
                        className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#E85D1A]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-neutral-300 mb-1">
                        Target Category / Link (Optional)
                      </label>
                      <div className="relative">
                        <Link2 className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          list="admin-banner-category-suggestions"
                          value={bannerTargetLink}
                          onChange={(e) => setBannerTargetLink(e.target.value)}
                          placeholder="Category ID or https://..."
                          maxLength={300}
                          className="w-full h-10 pl-8 pr-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#E85D1A]"
                        />
                        <datalist id="admin-banner-category-suggestions">
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </datalist>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-center">
                    <div>
                      <label className="block text-[11px] font-bold text-neutral-300 mb-1">
                        Sort Order (Lower shows first)
                      </label>
                      <input
                        type="number"
                        value={bannerSortOrder}
                        onChange={(e) => setBannerSortOrder(e.target.value)}
                        min={-999}
                        max={9999}
                        className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A]"
                      />
                    </div>

                    <div className="flex items-center justify-between h-10 px-3.5 mt-0 sm:mt-4 rounded-xl bg-neutral-950 border border-neutral-800">
                      <span className="text-xs font-bold text-neutral-200">
                        Active on Storefront
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={bannerIsActive}
                        onClick={() => setBannerIsActive((prev) => !prev)}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                          bannerIsActive ? 'bg-emerald-600' : 'bg-neutral-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                            bannerIsActive ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <div className="pt-1 flex justify-end">
                    <button
                      type="submit"
                      disabled={
                        !bannerImageUrl || bannerUploading || bannerSaving
                      }
                      className="w-full sm:w-auto h-10 px-5 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-orange-600/20 transition"
                    >
                      {bannerSaving ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Saving Banner...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
                          <span>Save Banner</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </form>

            {/* Saved Banners Grid */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-white">
                  Saved Banners ({bannersList.length})
                </h3>
                <span className="text-[11px] text-neutral-400">
                  Ordered by Sort Order (ascending)
                </span>
              </div>

              {bannersError && (
                <div className="rounded-xl border border-amber-800/60 bg-amber-950/80 p-3.5 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-300 space-y-1">
                    <p className="font-bold">{bannersError}</p>
                  </div>
                </div>
              )}

              {bannersLoading && bannersList.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-neutral-400">
                  <Loader2 className="w-6 h-6 text-[#E85D1A] animate-spin" />
                  <span className="text-xs font-semibold">
                    Loading saved banners...
                  </span>
                </div>
              ) : bannersList.length === 0 ? (
                <div className="py-12 rounded-xl border border-dashed border-neutral-800 bg-neutral-950/60 flex flex-col items-center justify-center gap-2 text-center px-4">
                  <ImageIcon className="w-8 h-8 text-neutral-500" />
                  <p className="text-xs font-bold text-neutral-300">
                    No banners uploaded yet
                  </p>
                  <p className="text-[11px] text-neutral-500 max-w-sm">
                    Upload your first banner image above and click Save Banner
                    to store it in Supabase.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {bannersList.map((banner) => {
                    const isBusy = bannerActionId === banner.id;
                    const confirmingDelete =
                      bannerDeleteConfirmId === banner.id;
                    return (
                      <div
                        key={banner.id}
                        className="rounded-2xl border border-neutral-800 bg-neutral-950 overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-[16/7] bg-neutral-900 overflow-hidden">
                          <img
                            src={banner.imageUrl}
                            alt={banner.title || 'Storefront banner'}
                            loading="lazy"
                            className={`w-full h-full object-cover transition ${
                              banner.isActive ? '' : 'opacity-50 grayscale'
                            }`}
                          />
                          <div className="absolute top-2 left-2 flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                                banner.isActive
                                  ? 'bg-emerald-950/80 border-emerald-700 text-emerald-300'
                                  : 'bg-neutral-900/90 border-neutral-700 text-neutral-400'
                              }`}
                            >
                              {banner.isActive ? 'ACTIVE' : 'INACTIVE'}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-black/75 text-white border border-white/10">
                              Order #{banner.sortOrder}
                            </span>
                          </div>
                        </div>

                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <p className="text-xs font-extrabold text-white truncate">
                              {banner.title || 'Untitled Banner'}
                            </p>
                            {banner.targetLink ? (
                              <p className="text-[11px] text-neutral-400 truncate flex items-center gap-1">
                                <Link2 className="w-3 h-3 shrink-0 text-[#E85D1A]" />
                                <span className="truncate">
                                  {banner.targetLink}
                                </span>
                              </p>
                            ) : (
                              <p className="text-[11px] text-neutral-500">
                                No target link set
                              </p>
                            )}
                          </div>

                          <div className="pt-2.5 border-t border-neutral-800 flex items-center justify-between gap-2">
                            {/* Active / Inactive Switch */}
                            <button
                              type="button"
                              role="switch"
                              aria-checked={banner.isActive}
                              disabled={isBusy}
                              onClick={() =>
                                void handleToggleBannerStatus(banner)
                              }
                              className="flex items-center gap-2 text-xs font-bold text-neutral-200 disabled:opacity-50"
                            >
                              <span
                                className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                                  banner.isActive
                                    ? 'bg-emerald-600'
                                    : 'bg-neutral-700'
                                }`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                                    banner.isActive
                                      ? 'translate-x-4.5'
                                      : 'translate-x-0.5'
                                  }`}
                                />
                              </span>
                              <span className="text-[11px]">
                                {banner.isActive ? 'Active' : 'Inactive'}
                              </span>
                            </button>

                            {/* Delete with inline confirm */}
                            {confirmingDelete ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleDeleteBanner(banner.id)
                                  }
                                  className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3 h-3" />
                                  )}
                                  <span>Confirm</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setBannerDeleteConfirmId(null)}
                                  className="h-7 px-2 rounded-lg bg-neutral-800 text-neutral-300 text-[11px] font-semibold"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setBannerDeleteConfirmId(banner.id)
                                }
                                className="h-8 px-2.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 border border-rose-800/60 text-rose-300 text-[11px] font-bold flex items-center gap-1 transition disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB: NOTIFICATIONS / MANUAL BROADCAST ==================== */}
        {activeTab === 'notifications' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Column: Broadcast Composer */}
            <form
              onSubmit={handleSendBroadcast}
              className="lg:col-span-7 bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                    <Megaphone className="w-5 h-5 text-[#E85D1A]" />
                    <span>Send Broadcast Notification</span>
                  </h2>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Send instant announcements, festive deals, or order updates
                    to all subscribers, customers, vendors, or a specific user.
                  </p>
                </div>
                {pushPerm === 'default' && (
                  <button
                    type="button"
                    onClick={handleEnableAdminAlerts}
                    className="h-8 px-3 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[#FF8A3D] text-[11px] font-bold flex items-center gap-1.5 shrink-0"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Enable Alerts</span>
                  </button>
                )}
              </div>

              {/* Audience Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-neutral-300">
                  Target Audience
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'all', label: 'All Users' },
                      { id: 'customers', label: 'All Customers' },
                      { id: 'vendors', label: 'All Vendors' },
                      { id: 'specific_vendor', label: 'Specific Vendor' },
                      { id: 'specific_customer', label: 'Specific Customer' },
                    ] as const
                  ).map((opt) => {
                    const active = bcAudience === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setBcAudience(opt.id);
                          setBroadcastFeedback(null);
                          if (
                            opt.id === 'specific_vendor' &&
                            !bcVendorCode &&
                            vendors.length > 0
                          ) {
                            setBcVendorCode(vendors[0].vendorCode);
                          }
                        }}
                        className={`px-3 py-2.5 rounded-xl text-xs font-bold border text-left transition ${
                          active
                            ? 'bg-[#E85D1A]/15 border-[#E85D1A] text-white'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Conditional Specific Vendor Picker */}
              {bcAudience === 'specific_vendor' && (
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Select Vendor
                  </label>
                  {vendors.length === 0 ? (
                    <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-neutral-400">
                      No vendors added yet. Create a vendor account first to
                      target them directly.
                    </div>
                  ) : (
                    <select
                      value={bcVendorCode || vendors[0]?.vendorCode || ''}
                      onChange={(e) => setBcVendorCode(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-bold text-white"
                    >
                      {vendors.map((v) => (
                        <option key={v.id} value={v.vendorCode}>
                          [{v.vendorCode}] {v.shopName} ({v.ownerName})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Conditional Specific Customer Phone Input */}
              {bcAudience === 'specific_customer' && (
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Customer Mobile Number (10 Digits)
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={bcCustomerPhone}
                    onChange={(e) => setBcCustomerPhone(e.target.value)}
                    placeholder="e.g. 9811223344"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A]"
                  />
                </div>
              )}

              {/* Title Input */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Notification Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={bcTitle}
                  onChange={(e) => setBcTitle(e.target.value)}
                  placeholder="e.g. Weekend Wholesale Offer — Flat 10% Off Fasteners"
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A]"
                />
              </div>

              {/* Message Body */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Message Body *
                </label>
                <textarea
                  rows={4}
                  required
                  maxLength={500}
                  value={bcMessage}
                  onChange={(e) => setBcMessage(e.target.value)}
                  placeholder="Write your alert message here..."
                  className="w-full p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E85D1A] resize-none"
                />
              </div>

              {/* Optional Destination Page */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Destination Page (When Tapped)
                </label>
                <select
                  value={bcUrl}
                  onChange={(e) =>
                    setBcUrl(e.target.value as '/' | '/vendor' | '/admin')
                  }
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-semibold text-white"
                >
                  <option value="/">Storefront Home (/)</option>
                  <option value="/vendor">Vendor Portal (/vendor)</option>
                  <option value="/admin">Super Admin Panel (/admin)</option>
                </select>
              </div>

              {broadcastFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold flex items-start gap-2 border ${
                    broadcastFeedback.type === 'success'
                      ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                      : broadcastFeedback.type === 'warning'
                      ? 'bg-amber-950/60 border-amber-700/80 text-amber-200'
                      : 'bg-rose-950/60 border-rose-800 text-rose-300'
                  }`}
                >
                  {broadcastFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{broadcastFeedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  isSendingBroadcast ||
                  (bcAudience === 'specific_vendor' && vendors.length === 0)
                }
                className="w-full h-11 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-60 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-orange-600/20 transition"
              >
                {isSendingBroadcast ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sending Broadcast...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Send Broadcast</span>
                  </>
                )}
              </button>
            </form>

            {/* Right Column: Recently Sent Broadcasts (Session Log) & Automated Alerts Overview */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#E85D1A]" />
                    <span>Recently Sent Broadcasts</span>
                  </h3>
                  <span className="text-[11px] font-bold text-neutral-400">
                    {recentBroadcasts.length} sent
                  </span>
                </div>

                {recentBroadcasts.length === 0 ? (
                  <div className="py-8 text-center bg-neutral-950 border border-neutral-800/80 rounded-xl px-4">
                    <Megaphone className="w-7 h-7 text-neutral-600 mx-auto mb-2" />
                    <p className="text-xs font-semibold text-neutral-300">
                      No broadcasts sent in this session yet
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-1">
                      Notifications you send from the form will appear here with
                      delivery counts.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                    {recentBroadcasts.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-orange-500/15 text-[#FF8A3D]">
                            {item.audienceLabel}
                          </span>
                          <span className="text-[10.5px] text-neutral-500">
                            {item.sentAt}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-white">
                          {item.title}
                        </p>
                        <p className="text-[11.5px] text-neutral-400 leading-relaxed">
                          {item.message}
                        </p>
                        <div className="flex items-center justify-between pt-1 text-[10.5px] text-neutral-500">
                          <span>Opens: {item.url}</span>
                          {typeof item.recipients === 'number' && (
                            <span className="text-emerald-400 font-semibold">
                              {item.recipients} reached
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-2">
                <h4 className="text-xs font-extrabold text-white">
                  Active Automated Order Alerts
                </h4>
                <ul className="space-y-1.5 text-[11.5px] text-neutral-400">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>New B2B Order → Alerts Super Admin &amp; Split Vendors</span>
                  </li>
                  {enablePackagingVideo && (
                    <>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>
                          Packing Video Uploaded → Alerts Super Admin Queue
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>
                          Video Approved / Rejected → Alerts Vendor Instantly
                        </span>
                      </li>
                    </>
                  )}
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Dispatched / In Transit / Delivered → Alerts Customer</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ==================== CREATE / EDIT VENDOR MODAL ==================== */}
      {vendorModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 md:p-4 animate-fade-in">
          <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl p-4 md:p-5 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-xs font-black">
                  {vCode}
                </span>
                <h2 className="text-base font-bold text-white">
                  {editingVendor ? 'Edit Vendor Account' : 'Create New Vendor'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setVendorModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveVendorForm} className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Vendor Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={vCode}
                    onChange={(e) => setVCode(e.target.value.toUpperCase())}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono font-bold text-amber-400"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Shop / Business Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={vShopName}
                    onChange={(e) => setVShopName(e.target.value)}
                    placeholder="e.g. Sharma Hardware & Tools"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Owner Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={vOwnerName}
                    onChange={(e) => setVOwnerName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Phone / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    value={vWhatsapp}
                    onChange={(e) => {
                      setVWhatsapp(e.target.value);
                      setVPhone(e.target.value);
                    }}
                    placeholder="919811223344"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Pickup Address / City
                  </label>
                  <input
                    type="text"
                    value={vCity}
                    onChange={(e) => setVCity(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Pickup PIN
                  </label>
                  <input
                    type="text"
                    value={vPincode}
                    onChange={(e) => setVPincode(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Vendor GSTIN (Optional)
                  </label>
                  <input
                    type="text"
                    value={vGstin}
                    onChange={(e) => setVGstin(e.target.value.toUpperCase())}
                    placeholder="09AABCU9603R1ZM"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Dispatch &amp; Privacy Mode
                  </label>
                  <select
                    value={vDispatchMode}
                    onChange={(e) =>
                      setVDispatchMode(
                        e.target.value as '' | VendorDispatchMode
                      )
                    }
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-semibold text-white"
                  >
                    <option value="">
                      Use Global Default (
                      {
                        (
                          DISPATCH_MODE_META[
                            normalizeDispatchMode(settings.defaultDispatchMode) ||
                              'courier_label'
                          ] || DISPATCH_MODE_META.courier_label
                        ).shortLabel
                      }
                      )
                    </option>
                    <option value="courier_label">
                      Courier Label Mode
                    </option>
                    <option value="self_transport">
                      Self-Transport (Hide Phone Only)
                    </option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-neutral-300">
                      Vendor Password *
                    </label>
                    <button
                      type="button"
                      onClick={() => setVPassword(generateStrongPassword())}
                      className="text-[11px] font-bold text-[#E85D1A] hover:underline"
                    >
                      Auto-Generate
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={vPassword}
                    onChange={(e) => setVPassword(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVendorModalOpen(false)}
                  className="h-10 px-4 rounded-xl bg-neutral-800 text-xs font-semibold text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-xs font-bold text-white"
                >
                  {editingVendor ? 'Update Vendor' : 'Save Vendor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== RESET VENDOR PASSWORD MODAL ==================== */}
      {resetPwVendor && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">
              Reset Password · [{resetPwVendor.vendorCode}]{' '}
              {resetPwVendor.shopName}
            </h3>
            <input
              type="text"
              value={newResetPw}
              onChange={(e) => setNewResetPw(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetPwVendor(null)}
                className="h-9 px-3.5 rounded-lg bg-neutral-800 text-xs font-semibold text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!newResetPw.trim()) return;
                  try {
                    await onUpdateVendor(resetPwVendor.id, {
                      password: newResetPw.trim(),
                    });
                    onShowToast(
                      `Password updated for [${resetPwVendor.vendorCode}]`,
                      'success'
                    );
                    setResetPwVendor(null);
                  } catch {
                    onShowToast(
                      'Could not update vendor password. Please try again.',
                      'error'
                    );
                  }
                }}
                className="h-9 px-4 rounded-lg bg-[#E85D1A] text-white text-xs font-bold"
              >
                Save Password
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM DELETE VENDOR MODAL ==================== */}
      {confirmDeleteVendor && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">
              Delete Vendor Account?
            </h3>
            <p className="text-xs text-neutral-400">
              Remove{' '}
              <strong className="text-white">
                [{confirmDeleteVendor.vendorCode}] {confirmDeleteVendor.shopName}
              </strong>
              ?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteVendor(null)}
                className="h-9 px-3.5 rounded-lg bg-neutral-800 text-xs font-semibold text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onDeleteVendor(confirmDeleteVendor.id);
                    onShowToast(
                      `Deleted ${confirmDeleteVendor.shopName}`,
                      'info'
                    );
                    setConfirmDeleteVendor(null);
                  } catch {
                    onShowToast(
                      'Could not delete vendor. Please try again.',
                      'error'
                    );
                  }
                }}
                className="h-9 px-4 rounded-lg bg-rose-600 text-white text-xs font-bold"
              >
                Delete Vendor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== ADD / EDIT PRODUCT MODAL (SUPER ADMIN) ==================== */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-white">
                {editingProduct
                  ? 'Edit Product & Dynamic Variants'
                  : 'Add New B2B Product'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveProductForm}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Assign Vendor
                  </label>
                  <select
                    value={pVendorId}
                    onChange={(e) => setPVendorId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  >
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        [{v.vendorCode}] {v.shopName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Product Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={pTitle}
                    onChange={(e) => setPTitle(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Category
                  </label>
                  <select
                    value={pCategory}
                    onChange={(e) => setPCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    HSN Code
                  </label>
                  <input
                    type="text"
                    value={pHsnCode}
                    onChange={(e) => setPHsnCode(e.target.value.toUpperCase())}
                    placeholder="e.g. 83024110"
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    GST %
                  </label>
                  <select
                    value={pGstPercent}
                    onChange={(e) => setPGstPercent(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-bold text-white"
                  >
                    {[0, 5, 12, 18, 28].map((r) => (
                      <option key={r} value={String(r)}>
                        {r}% GST
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Approval Status
                  </label>
                  <select
                    value={pApproval}
                    onChange={(e) =>
                      setPApproval(e.target.value as ApprovalStatus)
                    }
                    className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-bold text-white"
                  >
                    <option value="approved">Approved &amp; Live</option>
                    <option value="pending_approval">Pending Approval</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Fallback Artwork Icon
                </label>
                <select
                  value={pArtworkKey}
                  onChange={(e) =>
                    setPArtworkKey(e.target.value as ArtworkKey)
                  }
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                >
                  {ARTWORK_OPTIONS.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>

              <MultiImageUploader
                images={pImages}
                onChange={setPImages}
                maxImages={6}
                variant="dark"
                onNotify={onShowToast}
              />

              {/* Variants Editor with Dual Pricing (Vendor Base Price + Customer Selling Price & Admin Markup) */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-white">
                      Dual Pricing &amp; Dynamic Variants ({pVariants.length})
                    </span>
                    <p className="text-[11px] text-neutral-400">
                      Vendors only see <strong className="text-neutral-200">Vendor Base Price</strong>. Customers only see <strong className="text-[#E85D1A]">Customer Selling Price</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPVariants((prev) => {
                        const baseRef = prev[0]?.vendorPrice ?? prev[0]?.price ?? 220;
                        const sellRef = prev[0]?.sellingPrice ?? prev[0]?.price ?? 250;
                        return [
                          ...prev,
                          {
                            id: `var-${Date.now()}-${prev.length + 1}`,
                            label: `Size ${prev.length + 1}`,
                            unit: '1 Box',
                            brand: IN_HOUSE_VENDOR_NAME,
                            vendorPrice: baseRef,
                            sellingPrice: sellRef,
                            price: sellRef,
                            mrp: Math.max(sellRef + 50, 300),
                            stock: 40,
                            sku: '',
                          },
                        ];
                      })
                    }
                    className="h-7 px-2.5 rounded-lg bg-[#E85D1A] text-white text-[11px] font-bold flex items-center gap-1 self-start sm:self-auto"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Variant</span>
                  </button>
                </div>

                {/* Quick Admin Markup % Helper */}
                <div className="bg-neutral-900/90 border border-neutral-800 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-neutral-300 font-semibold flex items-center gap-1.5">
                    <Percent className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Quick Admin Markup Helper:</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={500}
                      step="0.5"
                      value={pMarkupPercent}
                      onChange={(e) => setPMarkupPercent(e.target.value)}
                      className="w-16 h-7 px-2 rounded-lg bg-neutral-950 border border-neutral-700 text-xs font-bold text-white text-center"
                    />
                    <span className="text-xs font-bold text-neutral-400">%</span>
                    <button
                      type="button"
                      onClick={() => {
                        const pct = Math.max(0, Number(pMarkupPercent) || 0);
                        setPVariants((prev) =>
                          prev.map((v) => {
                            const base = Math.max(
                              1,
                              Number(v.vendorPrice ?? v.price) || 100
                            );
                            const nextSell = Math.max(
                              base,
                              Math.round(base * (1 + pct / 100))
                            );
                            return {
                              ...v,
                              vendorPrice: base,
                              sellingPrice: nextSell,
                              price: nextSell,
                              mrp: Math.max(v.mrp || nextSell, nextSell),
                            };
                          })
                        );
                        onShowToast(
                          `Applied +${pct}% markup over Vendor Base Price across all variants!`,
                          'info'
                        );
                      }}
                      className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                    >
                      Apply % Markup to All
                    </button>
                  </div>
                </div>

                {pVariants.map((v, idx) => {
                  const vBase = Number(v.vendorPrice ?? v.price) || 0;
                  const vSell = Number(v.sellingPrice ?? v.price) || 0;
                  const marginRs = vSell - vBase;
                  const marginPct =
                    vBase > 0 ? Math.round((marginRs / vBase) * 100) : 0;

                  return (
                    <div
                      key={v.id}
                      className="bg-neutral-900 p-2.5 rounded-xl border border-neutral-800 space-y-2"
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                        <div className="col-span-2 sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-neutral-400 mb-0.5">
                            Size / Variant Label
                          </label>
                          <input
                            type="text"
                            value={v.label}
                            onChange={(e) =>
                              setPVariants((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        label: e.target.value,
                                        unit: e.target.value,
                                      }
                                    : x
                                )
                              )
                            }
                            placeholder="Size / Label"
                            className="w-full h-8 px-2 rounded bg-neutral-950 border border-neutral-800 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-neutral-400 mb-0.5">
                            Brand
                          </label>
                          <input
                            type="text"
                            value={v.brand}
                            onChange={(e) =>
                              setPVariants((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, brand: e.target.value } : x
                                )
                              )
                            }
                            placeholder="Brand"
                            className="w-full h-8 px-2 rounded bg-neutral-950 border border-neutral-800 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-amber-400 mb-0.5">
                            Vendor Base (₹)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={v.vendorPrice ?? v.price}
                            onChange={(e) => {
                              const nextBase = Number(e.target.value);
                              setPVariants((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        vendorPrice: nextBase,
                                      }
                                    : x
                                )
                              );
                            }}
                            placeholder="Vendor Base"
                            className="w-full h-8 px-2 rounded bg-neutral-950 border border-amber-700/60 text-xs font-bold text-amber-300"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-orange-400 mb-0.5">
                            Selling Price (₹)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={v.sellingPrice ?? v.price}
                            onChange={(e) => {
                              const nextSell = Number(e.target.value);
                              setPVariants((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        sellingPrice: nextSell,
                                        price: nextSell,
                                      }
                                    : x
                                )
                              );
                            }}
                            placeholder="Selling Price"
                            className="w-full h-8 px-2 rounded bg-neutral-950 border border-orange-600/70 text-xs font-bold text-white"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 col-span-2 sm:col-span-1">
                          <div>
                            <label className="block text-[10px] font-semibold text-neutral-400 mb-0.5">
                              Stock
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={v.stock}
                              onChange={(e) =>
                                setPVariants((prev) =>
                                  prev.map((x, i) =>
                                    i === idx
                                      ? { ...x, stock: Number(e.target.value) }
                                      : x
                                  )
                                )
                              }
                              placeholder="Stock"
                              className="w-full h-8 px-2 rounded bg-neutral-950 border border-neutral-800 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-neutral-400 mb-0.5">
                              SKU
                            </label>
                            <input
                              type="text"
                              value={v.sku}
                              onChange={(e) =>
                                setPVariants((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, sku: e.target.value } : x
                                  )
                                )
                              }
                              placeholder="Auto-SKU"
                              className="w-full h-8 px-1.5 rounded bg-neutral-950 border border-neutral-800 text-[11px] font-mono text-white"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] pt-0.5">
                        <span className="text-neutral-400">
                          Admin Margin on Variant:{' '}
                          <strong
                            className={
                              marginRs >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }
                          >
                            {marginRs >= 0
                              ? `+₹${marginRs}`
                              : `-₹${Math.abs(marginRs)}`}{' '}
                            ({marginPct}%)
                          </strong>
                        </span>
                        {pVariants.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPVariants((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="text-rose-400 hover:text-rose-300 font-semibold flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="h-10 px-4 rounded-xl bg-neutral-800 text-xs font-semibold text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-60 text-xs font-bold text-white"
                >
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM DELETE PRODUCT MODAL ==================== */}
      {confirmDeleteProduct && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Delete Product?</h3>
            <p className="text-xs text-neutral-400">
              Delete{' '}
              <strong className="text-white">
                {confirmDeleteProduct.name}
              </strong>
              ?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProduct(null)}
                className="h-9 px-3.5 rounded-lg bg-neutral-800 text-xs font-semibold text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onDeleteProduct(confirmDeleteProduct.id);
                    onShowToast('Product deleted', 'info');
                    setConfirmDeleteProduct(null);
                  } catch {
                    onShowToast(
                      'Could not delete product. Please try again.',
                      'error'
                    );
                  }
                }}
                className="h-9 px-4 rounded-lg bg-rose-600 text-white text-xs font-bold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== COMBINED MASTER & VENDOR INVOICE MODAL ==================== */}
      {selectedInvoiceOrder && (
        <InvoiceReceiptModal
          order={selectedInvoiceOrder}
          settings={settings}
          initialSubOrderId={selectedInvoiceSubOrderId}
          onClose={() => {
            setSelectedInvoiceOrder(null);
            setSelectedInvoiceSubOrderId(undefined);
          }}
          onShowToast={onShowToast}
        />
      )}

      {/* ==================== SHIPPING LABEL MODAL ==================== */}
      {selectedShippingLabel && (
        <ShippingLabelModal
          subOrder={selectedShippingLabel.subOrder}
          masterOrder={selectedShippingLabel.masterOrder}
          settings={settings}
          isSuperAdmin={true}
          onClose={() => setSelectedShippingLabel(null)}
        />
      )}

      {/* ==================== RTO REASON MODAL ==================== */}
      {rtoPromptTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-neutral-900 border border-orange-700/60 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-orange-400" />
                  <span>Mark {rtoPromptTarget.nextStatus}</span>
                </h3>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  {rtoPromptTarget.kind === 'master'
                    ? `Master Order ${rtoPromptTarget.orderId}`
                    : `Sub-Order ${rtoPromptTarget.subOrderId}`}{' '}
                  · Original Vendor Bill stays intact; a separate GST Credit Note
                  adjusts settlement on RTO Delivered.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRtoPromptTarget(null)}
                className="w-8 h-8 rounded-lg bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmRtoStatus} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  RTO Reason (Optional)
                </label>
                <select
                  value={rtoReasonPreset}
                  onChange={(e) => setRtoReasonPreset(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                >
                  {RTO_REASON_PRESETS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Additional Note / Custom Reason
                </label>
                <input
                  type="text"
                  value={rtoCustomReason}
                  onChange={(e) => setRtoCustomReason(e.target.value)}
                  placeholder="Optional courier remarks or details..."
                  className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRtoPromptTarget(null)}
                  className="h-9 px-4 rounded-xl bg-neutral-800 text-xs font-semibold text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-xs font-extrabold text-white"
                >
                  Confirm {rtoPromptTarget.nextStatus}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MOBILE MORE DRAWER (< 768px ONLY) ==================== */}
      {mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full bg-neutral-900 border-t border-neutral-800 rounded-t-3xl p-4 pb-6 max-h-[82dvh] overflow-y-auto space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-neutral-700 mx-auto" />
            <div className="flex items-center justify-between px-1">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Admin Control Sections
                </h3>
                <p className="text-[11px] text-neutral-400">
                  All management tabs &amp; quick actions
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="w-9 h-9 rounded-xl bg-neutral-800 text-neutral-300 flex items-center justify-center"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  {
                    id: 'approvals' as SuperTab,
                    label: 'Pending Approvals',
                    badge: pendingApprovalProducts.length,
                    Icon: Clock,
                  },
                  ...(enablePackagingVideo
                    ? [
                        {
                          id: 'video-queue' as SuperTab,
                          label: 'Video Queue',
                          badge: pendingVideoSubOrders.length,
                          Icon: FileVideo,
                        },
                      ]
                    : []),
                  {
                    id: 'bills' as SuperTab,
                    label: 'Bills & Invoices',
                    Icon: FileText,
                  },
                  {
                    id: 'buyers' as SuperTab,
                    label: 'Buyers & Ledger',
                    Icon: Users,
                  },
                  {
                    id: 'commissions' as SuperTab,
                    label: 'Payouts & Settlements',
                    Icon: BadgeIndianRupee,
                  },
                  {
                    id: 'wallet-requests' as SuperTab,
                    label: 'Wallet Requests',
                    badge: pendingWalletRequestsCount,
                    Icon: Wallet,
                  },
                  {
                    id: 'stock' as SuperTab,
                    label: 'Update Stock',
                    Icon: Boxes,
                  },
                  {
                    id: 'analytics' as SuperTab,
                    label: 'Product Analytics',
                    Icon: BarChart3,
                  },
                  {
                    id: 'banners' as SuperTab,
                    label: 'Banners',
                    Icon: ImageIcon,
                  },
                  {
                    id: 'notifications' as SuperTab,
                    label: 'Broadcast & Alerts',
                    Icon: Megaphone,
                  },
                  {
                    id: 'logistics' as SuperTab,
                    label: 'Logistics Setup',
                    Icon: Truck,
                  },
                  {
                    id: 'integrations' as SuperTab,
                    label: 'Integrations (Courier & Razorpay)',
                    Icon: Webhook,
                  },
                  {
                    id: 'settings' as SuperTab,
                    label: 'Settings & Theme',
                    Icon: Palette,
                  },
                ] as Array<{
                  id: SuperTab;
                  label: string;
                  badge?: number;
                  Icon: React.ComponentType<{ className?: string }>;
                }>
              ).map(({ id, label, badge, Icon }) => {
                const isSelected = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveTab(id);
                      setMobileMoreOpen(false);
                    }}
                    className={`min-h-[54px] px-3 py-2.5 rounded-2xl border text-left flex items-center gap-2.5 transition active:scale-[0.98] ${
                      isSelected
                        ? 'bg-[#E85D1A]/15 border-[#E85D1A]/60 text-[#FF8A3D]'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-200 hover:bg-neutral-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-bold block truncate">
                        {label}
                      </span>
                    </div>
                    {typeof badge === 'number' && badge > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black shrink-0">
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Quick RTO Filter Shortcut */}
              <button
                type="button"
                onClick={() => {
                  setOrderStatusFilter('rto');
                  setActiveTab('orders');
                  setMobileMoreOpen(false);
                }}
                className="min-h-[54px] px-3 py-2.5 rounded-2xl border bg-orange-950/50 border-orange-800/60 text-orange-300 text-left flex items-center gap-2.5 active:scale-[0.98] transition"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-bold block truncate">
                    RTO Orders
                  </span>
                </div>
                {rtoOrdersCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-[10px] font-black shrink-0">
                    {rtoOrdersCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MOBILE FIXED BOTTOM NAVIGATION BAR (< 768px ONLY) ==================== */}
      <nav
        aria-label="Mobile Admin Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-neutral-900/95 backdrop-blur-md border-t border-neutral-800 safe-bottom"
      >
        <div className="grid grid-cols-5 h-16 px-1">
          {(
            [
              {
                id: 'dashboard',
                label: 'Home',
                Icon: LayoutDashboard,
              },
              {
                id: 'orders',
                label: 'Orders',
                badge: orders.length,
                Icon: ShoppingBag,
              },
              {
                id: 'vendors',
                label: 'Vendors',
                Icon: Users,
              },
              {
                id: 'products',
                label: 'Products',
                Icon: Package,
              },
            ] as Array<{
              id: SuperTab;
              label: string;
              badge?: number;
              Icon: React.ComponentType<{ className?: string }>;
            }>
          ).map(({ id, label, badge, Icon }) => {
            const active = activeTab === id && !mobileMoreOpen;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setMobileMoreOpen(false);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
                  active ? 'text-[#E85D1A]' : 'text-neutral-400'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {typeof badge === 'number' && badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#E85D1A] text-white text-[9px] font-black flex items-center justify-center">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span className="truncate max-w-full">{label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMoreOpen((prev) => !prev)}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
              mobileMoreOpen ||
              ![
                'dashboard',
                'orders',
                'vendors',
                'products',
              ].includes(activeTab)
                ? 'text-[#E85D1A]'
                : 'text-neutral-400'
            }`}
          >
            <div className="relative">
              <Menu className="w-5 h-5" />
              {pendingApprovalProducts.length +
                (enablePackagingVideo ? pendingVideoSubOrders.length : 0) >
                0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black flex items-center justify-center">
                  {pendingApprovalProducts.length +
                    (enablePackagingVideo ? pendingVideoSubOrders.length : 0)}
                </span>
              )}
            </div>
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
