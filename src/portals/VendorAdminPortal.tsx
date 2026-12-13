import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeIndianRupee,
  BarChart3,
  BellRing,
  Boxes,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileVideo,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Package,
  PhoneCall,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  ShieldAlert,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  Upload,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import {
  ArtworkKey,
  Category,
  InvoiceSnapshot,
  Order,
  OrderItem,
  Product,
  ProductVariant,
  StoreSettings,
  SubOrderStatus,
  Vendor,
  VendorItemStatus,
  VendorPayout,
  VendorSubOrder,
} from '../types/store';
import { SESSION_KEYS, sanitizeImageUrl } from '../config';
import {
  MAX_PACKING_VIDEO_BYTES,
  MAX_PACKING_VIDEO_MB,
  uploadPackingVideoToCloudinary,
} from '../services/videoUploadService';
import {
  getPushPermissionStatus,
  identifyVendorPushUser,
  logoutPushUser,
  PushPermissionStatus,
  requestPushAlertPermission,
} from '../lib/notifications';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  formatRupees,
  openExternalSafe,
} from '../services/storeService';
import {
  getSubOrderVendorBaseTotal,
  isOrderItemAvailable,
  isRtoDeliveredStatus,
  isRtoStatus,
  RTO_REASON_PRESETS,
} from '../services/commissionService';
import {
  DISPATCH_MODE_META,
  extractCityStatePincode,
  getPlatformSupportPhone,
  resolveVendorDispatchMode,
} from '../services/dispatchPrivacyService';
import {
  ensureSubOrderInvoiceSnapshot,
  generateAwbShippingLabelPDF,
  generateInvoicePDF,
  generateInvoiceToVendorPDF,
  generatePickupChallanPDF,
  generateRtoDebitNotePDF,
  generateVendorDispatchSlipPDF,
} from '../services/invoiceService';
import {
  BrandLogo,
  ProductImage,
  WhatsAppIcon,
} from '../components/HardwareArtwork';
import { OrderTrackingTimeline } from '../components/OrderTrackingTimeline';
import { ShippingLabelModal } from '../components/ShippingLabelModal';
import { VendorEarningsTab } from '../components/VendorEarningsTab';
import { MultiImageUploader } from '../components/MultiImageUploader';
import { QuickStockManagementTab } from '../components/QuickStockManagementTab';
import { ProductAnalyticsTab } from '../components/ProductAnalyticsTab';
import { BillsInvoicesTab } from '../components/BillsInvoicesTab';

type VendorTab =
  | 'overview'
  | 'orders'
  | 'bills'
  | 'earnings'
  | 'products'
  | 'stock'
  | 'analytics'
  | 'profile';

interface VendorAdminPortalProps {
  vendors: Vendor[];
  products: Product[];
  orders: Order[];
  payouts?: VendorPayout[];
  categories: Category[];
  settings: StoreSettings;
  onBackToStore: () => void;
  onSaveProduct: (product: Product) => Promise<void>;
  onUpdateProduct: (productId: string, patch: Partial<Product>) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onUpdateVendor?: (vendorId: string, patch: Partial<Vendor>) => Promise<void>;
  onUploadSubOrderVideo?: (
    masterOrderId: string,
    subOrderId: string,
    videoUrl: string,
    videoName: string,
    publicId?: string
  ) => Promise<void>;
  onUpdateSubOrderStatus?: (
    masterOrderId: string,
    subOrderId: string,
    nextStatus: SubOrderStatus,
    rtoReason?: string
  ) => Promise<void>;
  onRestockSubOrder?: (
    masterOrderId: string,
    subOrderId: string
  ) => Promise<{ restockedUnits: number; alreadyRestocked: boolean }>;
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
    awbNumber?: string;
    buyerInvoiceNo?: string;
    vendorInvoiceNo?: string;
    stockConfirmedAt?: string;
    numBoxes?: number;
    updatedItems?: OrderItem[];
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
    invoiceSnapshot?: InvoiceSnapshot;
  }>;
  onUpdateVendorOrderStatus: (
    order: Order,
    vendorId: string,
    status: VendorItemStatus
  ) => Promise<void>;
  onUpdateStockInline?: (params: {
    productId: string;
    newStock: number;
    variantId?: string;
    sku?: string;
  }) => Promise<void>;
  onUpdateSubOrderBoxes?: (params: {
    masterOrderId: string;
    subOrderId: string;
    numBoxes: number;
  }) => Promise<void>;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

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

function readSavedVendorId(): string | null {
  try {
    return window.localStorage.getItem(SESSION_KEYS.vendorAdmin);
  } catch {
    return null;
  }
}

export const VendorAdminPortal: React.FC<VendorAdminPortalProps> = ({
  vendors,
  products,
  orders,
  payouts = [],
  categories,
  settings,
  onBackToStore,
  onSaveProduct,
  onUpdateProduct,
  onDeleteProduct,
  onUpdateVendor,
  onUploadSubOrderVideo,
  onUpdateSubOrderStatus,
  onRestockSubOrder,
  onConfirmSubOrderStock,
  onGenerateSubOrderAwb,
  onUpdateStockInline,
  onUpdateSubOrderBoxes,
  onShowToast,
}) => {
  const [loggedInVendorId, setLoggedInVendorId] = useState<string | null>(() =>
    readSavedVendorId()
  );
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [activeTab, setActiveTab] = useState<VendorTab>('overview');
  const [productSearch, setProductSearch] = useState('');
  const [orderListFilter, setOrderListFilter] = useState<
    | 'all'
    | 'new'
    | 'confirmed_to_pack'
    | 'packed'
    | 'in_transit'
    | 'paid'
    | 'delivered'
    | 'rto'
    | 'cancelled'
  >('all');
  const [ratingsInfoOpen, setRatingsInfoOpen] = useState(false);
  const [rtoTarget, setRtoTarget] = useState<{
    masterOrderId: string;
    subOrderId: string;
    nextStatus: SubOrderStatus;
  } | null>(null);
  const [rtoReasonPreset, setRtoReasonPreset] = useState<string>(
    RTO_REASON_PRESETS[0]
  );
  const [rtoCustomReason, setRtoCustomReason] = useState('');
  const [restockingSubId, setRestockingSubId] = useState<string | null>(null);
  const [vendorCancelTarget, setVendorCancelTarget] = useState<{
    masterOrderId: string;
    subOrderId: string;
  } | null>(null);
  const [vendorCancelReason, setVendorCancelReason] = useState('Out of Stock');
  const [vendorCancelSubmitting, setVendorCancelSubmitting] = useState(false);

  // Video upload progress by subOrderId
  const [videoUploadingMap, setVideoUploadingMap] = useState<
    Record<string, number | undefined>
  >({});

  // Per-item stock availability draft selections, confirmation loading, optimistic confirmed patch, and inline error map
  const [stockDraftsMap, setStockDraftsMap] = useState<
    Record<string, Record<number, 'available' | 'not_available'>>
  >({});
  const [confirmingStockMap, setConfirmingStockMap] = useState<
    Record<string, boolean>
  >({});
  const [generatingAwbMap, setGeneratingAwbMap] = useState<
    Record<string, boolean>
  >({});
  const [localConfirmedSubOrders, setLocalConfirmedSubOrders] = useState<
    Record<string, Partial<VendorSubOrder>>
  >({});
  const [stockConfirmErrorMap, setStockConfirmErrorMap] = useState<
    Record<string, string>
  >({});
  const [awbErrorMap, setAwbErrorMap] = useState<Record<string, string>>({});
  // Editable No. of Boxes & optional Weight (kg) per sub-order for Step 2 AWB & Pickup Challan
  const [boxCountDrafts, setBoxCountDrafts] = useState<Record<string, number>>(
    {}
  );
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});

  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [pushPerm, setPushPerm] = useState<PushPermissionStatus>(() =>
    getPushPermissionStatus()
  );

  // Shipping label & invoice modal state
  const [labelTarget, setLabelTarget] = useState<{
    subOrder: VendorSubOrder;
    masterOrder: Order;
  } | null>(null);

  // Product Form Modal with Dynamic Multi-Variants
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pCategory, setPCategory] = useState(categories[0]?.id || 'fasteners');
  const [pSubCategory, setPSubCategory] = useState('');
  const [pHsnCode, setPHsnCode] = useState('');
  const [pGstPercent, setPGstPercent] = useState('18');
  const [pMoq, setPMoq] = useState('1');
  const [pImages, setPImages] = useState<string[]>([]);
  const [pArtworkKey, setPArtworkKey] = useState<ArtworkKey>('drywall-screw');
  const [pDescription, setPDescription] = useState('');
  const [pVariants, setPVariants] = useState<ProductVariant[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);

  // Vendor Profile Editor state
  const [profShopName, setProfShopName] = useState('');
  const [profOwnerName, setProfOwnerName] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profPincode, setProfPincode] = useState('');
  const [profWhatsapp, setProfWhatsapp] = useState('');
  const [profGstin, setProfGstin] = useState('');
  const [profBankHolder, setProfBankHolder] = useState('');
  const [profBankName, setProfBankName] = useState('');
  const [profBankAccountNumber, setProfBankAccountNumber] = useState('');
  const [profBankIfsc, setProfBankIfsc] = useState('');
  const [profBankBranch, setProfBankBranch] = useState('');
  const [profBankUpiId, setProfBankUpiId] = useState('');

  // Live resolve vendor
  const activeVendor = useMemo(() => {
    if (!loggedInVendorId) return null;
    return (
      vendors.find(
        (v) =>
          v.vendorId === loggedInVendorId ||
          v.id === loggedInVendorId ||
          v.vendorCode?.toLowerCase() === loggedInVendorId.toLowerCase()
      ) || null
    );
  }, [vendors, loggedInVendorId]);

  const activeDispatchMode = useMemo(
    () => resolveVendorDispatchMode(activeVendor, settings),
    [activeVendor, settings]
  );
  const activeDispatchMeta = DISPATCH_MODE_META[activeDispatchMode];
  const platformSupportPhone = getPlatformSupportPhone(settings);
  const enablePackagingVideo = Boolean(settings.enablePackagingVideo);

  useEffect(() => {
    if (activeVendor) {
      setProfShopName(activeVendor.shopName || '');
      setProfOwnerName(activeVendor.ownerName || '');
      setProfAddress(activeVendor.address || activeVendor.city || '');
      setProfPincode(activeVendor.pickupPincode || '203207');
      setProfWhatsapp(activeVendor.whatsappNumber || activeVendor.phone || '');
      setProfGstin(activeVendor.gstin || '');
      setProfBankHolder(activeVendor.bankAccountHolder || '');
      setProfBankName(activeVendor.bankName || '');
      setProfBankAccountNumber(activeVendor.bankAccountNumber || '');
      setProfBankIfsc(activeVendor.bankIfsc || '');
      setProfBankBranch(activeVendor.bankBranch || '');
      setProfBankUpiId(activeVendor.bankUpiId || '');
      identifyVendorPushUser({
        id: activeVendor.id,
        vendorCode: activeVendor.vendorCode,
        phone: activeVendor.phone || activeVendor.whatsappNumber,
      });
    }
  }, [
    activeVendor?.id,
    activeVendor?.vendorCode,
    activeVendor?.shopName,
    activeVendor?.ownerName,
    activeVendor?.address,
    activeVendor?.city,
    activeVendor?.pickupPincode,
    activeVendor?.whatsappNumber,
    activeVendor?.phone,
    activeVendor?.gstin,
    activeVendor?.bankAccountHolder,
    activeVendor?.bankName,
    activeVendor?.bankAccountNumber,
    activeVendor?.bankIfsc,
    activeVendor?.bankBranch,
    activeVendor?.bankUpiId,
  ]);

  // Immediately enforce suspension if Super Admin blocks vendor while signed in
  useEffect(() => {
    if (!loggedInVendorId) return;
    if (vendors.length === 0) return;
    const found = vendors.find(
      (v) =>
        v.vendorId === loggedInVendorId ||
        v.id === loggedInVendorId ||
        v.vendorCode?.toLowerCase() === loggedInVendorId.toLowerCase()
    );
    if (!found) {
      setLoggedInVendorId(null);
      try {
        window.localStorage.removeItem(SESSION_KEYS.vendorAdmin);
      } catch {
        // ignore
      }
      return;
    }
    if (!found.isActive || found.status !== 'approved') {
      setLoggedInVendorId(null);
      setLoginError(
        'Your vendor account is currently inactive or suspended. Please contact Hardware House Admin.'
      );
      try {
        window.localStorage.removeItem(SESSION_KEYS.vendorAdmin);
      } catch {
        // ignore
      }
    }
  }, [vendors, loggedInVendorId]);

  // ==================== STRICT VENDOR DATA ISOLATION ====================
  const myProducts = useMemo(() => {
    if (!activeVendor) return [];
    return products.filter(
      (p) =>
        p.vendorId === activeVendor.id ||
        p.vendorId === activeVendor.vendorId ||
        (p.vendorCode && p.vendorCode === activeVendor.vendorCode)
    );
  }, [products, activeVendor]);

  const filteredMyProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return myProducts;
    return myProducts.filter(
      (p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.subCategory || '').toLowerCase().includes(q)
    );
  }, [myProducts, productSearch]);

  // Strictly isolated Vendor Sub-Orders belonging ONLY to this vendor (merged with local optimistic patches)
  const mySubOrders = useMemo(() => {
    if (!activeVendor) return [];
    const results: Array<{
      masterOrder: Order;
      subOrder: VendorSubOrder;
    }> = [];

    orders.forEach((order) => {
      const subList = order.subOrders || [];
      subList.forEach((rawSub) => {
        if (
          rawSub.vendorId === activeVendor.id ||
          rawSub.vendorId === activeVendor.vendorId ||
          rawSub.vendorCode === activeVendor.vendorCode
        ) {
          const patch = localConfirmedSubOrders[rawSub.subOrderId];
          const mergedSub: VendorSubOrder = patch
            ? {
                ...rawSub,
                ...patch,
                status:
                  rawSub.status !== 'New Order' && rawSub.status !== 'Packed'
                    ? rawSub.status
                    : patch.status || rawSub.status,
                buyerInvoiceNo: rawSub.buyerInvoiceNo || patch.buyerInvoiceNo,
                vendorInvoiceNo:
                  rawSub.vendorInvoiceNo || patch.vendorInvoiceNo,
                awbNumber: rawSub.awbNumber || patch.awbNumber,
                invoiceSnapshot:
                  rawSub.invoiceSnapshot || patch.invoiceSnapshot,
                debitNoteNumber:
                  rawSub.debitNoteNumber || patch.debitNoteNumber,
                debitNoteDate: rawSub.debitNoteDate || patch.debitNoteDate,
                cancellationReason:
                  rawSub.cancellationReason || patch.cancellationReason,
              }
            : rawSub;
          results.push({ masterOrder: order, subOrder: mergedSub });
        }
      });
    });

    return results;
  }, [orders, activeVendor, localConfirmedSubOrders]);

  const vendorStats = useMemo(() => {
    const outOfStockCount = myProducts.filter(
      (p) => !p.inStock || p.stock <= 0
    ).length;
    const lowOrOutOfStock = myProducts.filter(
      (p) => !p.inStock || p.stock <= 10
    ).length;

    // Count low-stock SKUs across all variants (<= 10 units remaining)
    const lowStockSkus = myProducts.reduce((acc, p) => {
      if (p.variants && p.variants.length > 0) {
        return (
          acc +
          p.variants.filter((v) => (Number(v.stock) || 0) <= 10).length
        );
      }
      return acc + ((Number(p.stock) || 0) <= 10 ? 1 : 0);
    }, 0);

    const totalSales = mySubOrders.reduce((sum, entry) => {
      if (
        entry.masterOrder.orderStatus === 'Cancelled' ||
        entry.subOrder.status === 'Cancelled' ||
        isRtoStatus(entry.subOrder.status)
      ) {
        return sum;
      }
      return sum + getSubOrderVendorBaseTotal(entry.subOrder);
    }, 0);

    const deliveredSales = mySubOrders.reduce((sum, entry) => {
      if (entry.subOrder.status !== 'Delivered') return sum;
      return sum + getSubOrderVendorBaseTotal(entry.subOrder);
    }, 0);

    const isSubConfirmed = (s: VendorSubOrder) =>
      Boolean(s.stockConfirmed || s.shippingLabelUnlocked || s.status !== 'New Order');
    const hasSubAwbAndInv = (s: VendorSubOrder) =>
      Boolean(String(s.buyerInvoiceNo || s.invoiceNumber || '').trim()) &&
      Boolean(String(s.awbNumber || s.awbCode || '').trim());

    const newCount = mySubOrders.filter((e) => {
      const isCancelled =
        e.masterOrder.orderStatus === 'Cancelled' ||
        e.subOrder.status === 'Cancelled';
      return (
        !isCancelled &&
        !isSubConfirmed(e.subOrder) &&
        (e.subOrder.status === 'New Order' ||
          e.subOrder.status === 'Pending Video Approval' ||
          e.subOrder.status === 'Video Rejected')
      );
    }).length;

    const confirmedToPackCount = mySubOrders.filter((e) => {
      const isCancelled =
        e.masterOrder.orderStatus === 'Cancelled' ||
        e.subOrder.status === 'Cancelled';
      return (
        !isCancelled &&
        !isRtoStatus(e.subOrder.status) &&
        e.subOrder.status !== 'In Transit' &&
        e.subOrder.status !== 'Delivered' &&
        isSubConfirmed(e.subOrder) &&
        !hasSubAwbAndInv(e.subOrder)
      );
    }).length;

    const packedCount = mySubOrders.filter((e) => {
      const isCancelled =
        e.masterOrder.orderStatus === 'Cancelled' ||
        e.subOrder.status === 'Cancelled';
      return (
        !isCancelled &&
        !isRtoStatus(e.subOrder.status) &&
        e.subOrder.status !== 'In Transit' &&
        e.subOrder.status !== 'Delivered' &&
        hasSubAwbAndInv(e.subOrder)
      );
    }).length;

    const inTransitCount = mySubOrders.filter(
      (e) =>
        e.masterOrder.orderStatus !== 'Cancelled' &&
        e.subOrder.status === 'In Transit'
    ).length;

    const paidCount = mySubOrders.filter(
      (e) =>
        e.masterOrder.orderStatus !== 'Cancelled' &&
        !isRtoStatus(e.subOrder.status) &&
        e.subOrder.status !== 'Cancelled' &&
        ((e.subOrder.codBalanceToCollect ?? 0) <= 0 ||
          e.subOrder.status === 'Delivered')
    ).length;

    const deliveredCount = mySubOrders.filter(
      (e) => e.subOrder.status === 'Delivered'
    ).length;

    const rtoCount = mySubOrders.filter((e) =>
      isRtoStatus(e.subOrder.status)
    ).length;

    const cancelledCount = mySubOrders.filter(
      (e) =>
        e.subOrder.status === 'Cancelled' ||
        e.masterOrder.orderStatus === 'Cancelled'
    ).length;

    const pendingVideoCount = mySubOrders.filter(
      (e) =>
        e.subOrder.status === 'New Order' ||
        e.subOrder.status === 'Video Rejected'
    ).length;

    const readyToDispatchCount = mySubOrders.filter(
      (e) => e.subOrder.status === 'Ready for Dispatch'
    ).length;

    // Dynamic Seller Phase & Rating calculation based on delivered orders and low RTO/cancellation rate
    const totalOutcomeOrders = deliveredCount + rtoCount + cancelledCount;
    const issueRate =
      totalOutcomeOrders > 0
        ? ((rtoCount + cancelledCount) / totalOutcomeOrders) * 100
        : 0;

    let sellerPhase: 1 | 2 | 3 = 1;
    let nextPhaseLabel = 'Phase 2';
    let phaseProgressPct = 35;
    let ordersNeededForNext = Math.max(0, 5 - deliveredCount);

    if (deliveredCount >= 25 && issueRate <= 15) {
      sellerPhase = 3;
      nextPhaseLabel = 'Phase 3 (Top Tier Unlocked)';
      phaseProgressPct = 100;
      ordersNeededForNext = 0;
    } else if (deliveredCount >= 5 || mySubOrders.length >= 3 || myProducts.length >= 4) {
      sellerPhase = 2;
      nextPhaseLabel = 'Phase 3';
      phaseProgressPct = Math.min(
        95,
        Math.max(45, Math.round((deliveredCount / 25) * 100))
      );
      ordersNeededForNext = Math.max(0, 25 - deliveredCount);
    } else {
      sellerPhase = 1;
      nextPhaseLabel = 'Phase 2';
      phaseProgressPct = Math.min(
        90,
        Math.max(20, Math.round((deliveredCount / 5) * 100))
      );
      ordersNeededForNext = Math.max(0, 5 - deliveredCount);
    }

    return {
      totalProducts: myProducts.length,
      outOfStockCount,
      lowOrOutOfStock,
      lowStockSkus,
      totalSubOrders: mySubOrders.length,
      totalSales,
      deliveredSales,
      newCount,
      confirmedToPackCount,
      packedCount,
      inTransitCount,
      paidCount,
      deliveredCount,
      rtoCount,
      cancelledCount,
      pendingVideoCount,
      readyToDispatchCount,
      sellerPhase,
      nextPhaseLabel,
      phaseProgressPct,
      ordersNeededForNext,
      issueRate: Math.round(issueRate * 10) / 10,
    };
  }, [myProducts, mySubOrders]);

  // --- Login Handler (supports Phone or Vendor Code V001 + Password) ---
  const handleVendorLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedId = loginId.trim().toLowerCase();
    const cleanedDigits = loginId.replace(/\D/g, '');
    const matched = vendors.find(
      (v) =>
        (v.vendorCode?.toLowerCase() === cleanedId ||
          (v.loginId || '').toLowerCase() === cleanedId ||
          (v.phone || '').trim() === loginId.trim() ||
          (cleanedDigits.length >= 10 &&
            (v.phone || '').replace(/\D/g, '').endsWith(cleanedDigits.slice(-10)))) &&
        v.password === password
    );

    if (!matched) {
      setLoginError(
        'Invalid Vendor Code / Phone Number or Password. Please verify your credentials.'
      );
      return;
    }

    if (!matched.isActive || matched.status !== 'approved') {
      setLoginError(
        'Your vendor account is pending approval or suspended. Please contact Hardware House Admin.'
      );
      return;
    }

    setLoginError('');
    setLoggedInVendorId(matched.id);
    identifyVendorPushUser({
      id: matched.id,
      vendorCode: matched.vendorCode,
      phone: matched.phone || matched.whatsappNumber,
    });
    try {
      window.localStorage.setItem(SESSION_KEYS.vendorAdmin, matched.id);
    } catch {
      // ignore
    }
    onShowToast(
      `Signed in as [${matched.vendorCode}] ${matched.shopName}`,
      'success'
    );
  };

  const handleLogout = () => {
    logoutPushUser();
    setLoggedInVendorId(null);
    setPassword('');
    try {
      window.localStorage.removeItem(SESSION_KEYS.vendorAdmin);
    } catch {
      // ignore
    }
    onShowToast('Logged out of Vendor Portal', 'info');
  };

  const handleEnableVendorAlerts = async () => {
    const res = await requestPushAlertPermission();
    setPushPerm(res.status);
    if (res.granted) {
      if (activeVendor) {
        identifyVendorPushUser({
          id: activeVendor.id,
          vendorCode: activeVendor.vendorCode,
          phone: activeVendor.phone || activeVendor.whatsappNumber,
        });
      }
      onShowToast('Order & video approval alerts enabled!', 'success');
    } else if (res.status === 'denied') {
      onShowToast(
        'Notifications are blocked in your browser settings.',
        'info'
      );
    } else {
      onShowToast('Alerts are available on your live browser or mobile app.', 'info');
    }
  };

  // --- Packing Video File Upload (25 MB Check + Live Progress Bar) ---
  const handlePackingVideoFileChange = async (
    masterOrderId: string,
    subOrderId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadSubOrderVideo) return;

    if (file.size > MAX_PACKING_VIDEO_BYTES) {
      onShowToast(
        `Packing video must be under ${MAX_PACKING_VIDEO_MB} MB. Please record a shorter clip (30–45 sec at 720p).`,
        'error'
      );
      return;
    }

    setVideoUploadingMap((prev) => ({ ...prev, [subOrderId]: 1 }));

    try {
      const uploaded = await uploadPackingVideoToCloudinary(file, (pct) => {
        setVideoUploadingMap((prev) => ({ ...prev, [subOrderId]: pct }));
      });

      await onUploadSubOrderVideo(
        masterOrderId,
        subOrderId,
        uploaded.secureUrl,
        file.name,
        uploaded.publicId
      );

      onShowToast(
        `Packing video uploaded for ${subOrderId}! Sent to Super Admin for verification.`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not upload packing video. Please try again.';
      onShowToast(msg, 'error');
    } finally {
      setVideoUploadingMap((prev) => {
        const next = { ...prev };
        delete next[subOrderId];
        return next;
      });
    }
  };

  // --- Save Vendor Profile & WhatsApp Alert Number ---
  const handleSaveVendorProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVendor || !onUpdateVendor) return;
    try {
      await onUpdateVendor(activeVendor.id, {
        shopName: profShopName.trim() || activeVendor.shopName,
        ownerName: profOwnerName.trim() || activeVendor.ownerName,
        address: profAddress.trim() || activeVendor.address,
        city: profAddress.trim() || activeVendor.city,
        pickupPincode: profPincode.trim() || '203207',
        whatsappNumber: profWhatsapp.trim() || activeVendor.phone,
        phone: profWhatsapp.trim() || activeVendor.phone,
        gstin: profGstin.trim(),
        bankAccountHolder: profBankHolder.trim(),
        bankName: profBankName.trim(),
        bankAccountNumber: profBankAccountNumber.trim(),
        bankIfsc: profBankIfsc.trim().toUpperCase(),
        bankBranch: profBankBranch.trim(),
        bankUpiId: profBankUpiId.trim(),
      });
      onShowToast(
        'Vendor profile, bank details & WhatsApp alert number updated!',
        'success'
      );
    } catch {
      onShowToast('Could not update vendor profile.', 'error');
    }
  };

  // --- Own Product CRUD with Multi-Variants (Strict Vendor Base Price Only) ---
  const openAddProduct = () => {
    if (!activeVendor) return;
    setEditingProduct(null);
    setPTitle('');
    setPCategory(categories[0]?.id || 'fasteners');
    setPSubCategory(categories[0]?.subCategories[0] || 'General');
    setPHsnCode('');
    setPGstPercent('18');
    setPMoq('1');
    setPImages([]);
    setPArtworkKey('drywall-screw');
    setPDescription('');
    setPVariants([
      {
        id: `var-${Date.now()}-1`,
        label: 'Standard Pack',
        unit: '1 Box',
        brand: activeVendor.shopName,
        vendorPrice: 250,
        sellingPrice: 250,
        price: 250,
        mrp: 320,
        stock: 40,
        sku: '',
      },
    ]);
    setProductModalOpen(true);
  };

  const openEditProduct = (product: Product) => {
    if (!activeVendor || product.vendorId !== activeVendor.id) return;
    setEditingProduct(product);
    setPTitle(product.name);
    setPCategory(product.categoryId);
    setPSubCategory(product.subCategory);
    setPHsnCode(product.hsnCode || '');
    setPGstPercent(String(product.gstPercent ?? 18));
    setPMoq(String(product.moq));
    const existingGallery =
      Array.isArray(product.images) && product.images.length > 0
        ? product.images.filter(Boolean).slice(0, 6)
        : product.imageUrl
        ? [product.imageUrl]
        : [];
    setPImages(existingGallery);
    setPArtworkKey(product.artworkKey);
    setPDescription(product.description);
    const fallbackVendorBase =
      typeof product.vendorPrice === 'number' && product.vendorPrice > 0
        ? product.vendorPrice
        : product.price;
    setPVariants(
      product.variants && product.variants.length > 0
        ? product.variants.map((v) => {
            const vBase =
              typeof v.vendorPrice === 'number' && v.vendorPrice > 0
                ? v.vendorPrice
                : fallbackVendorBase || v.price;
            return {
              ...v,
              vendorPrice: vBase,
            };
          })
        : [
            {
              id: `${product.id}-default`,
              label: product.unit,
              unit: product.unit,
              brand: activeVendor.shopName,
              vendorPrice: fallbackVendorBase,
              sellingPrice: product.sellingPrice ?? product.price,
              price: product.sellingPrice ?? product.price,
              mrp: product.mrp,
              stock: product.stock,
              sku:
                product.sku ||
                `${activeVendor.vendorCode}-${product.id.slice(-4).toUpperCase()}`,
            },
          ]
    );
    setProductModalOpen(true);
  };

  const handleAddVariantRow = () => {
    if (!activeVendor) return;
    setPVariants((prev) => {
      const baseRef = prev[0]?.vendorPrice ?? prev[0]?.price ?? 250;
      return [
        ...prev,
        {
          id: `var-${Date.now()}-${prev.length + 1}`,
          label: `Size / Variant ${prev.length + 1}`,
          unit: '1 Unit',
          brand: activeVendor.shopName,
          vendorPrice: baseRef,
          sellingPrice: baseRef,
          price: baseRef,
          mrp: prev[0]?.mrp || 320,
          stock: 25,
          sku: '',
        },
      ];
    });
  };

  const handleUpdateVariantRow = (
    idx: number,
    patch: Partial<ProductVariant>
  ) => {
    setPVariants((prev) =>
      prev.map((v, i) => (i === idx ? { ...v, ...patch } : v))
    );
  };

  const handleRemoveVariantRow = (idx: number) => {
    setPVariants((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)
    );
  };

  const handleSaveOwnProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVendor) return;
    if (!pTitle.trim() || pVariants.length === 0) {
      onShowToast(
        'Please enter a product title and at least 1 variant',
        'error'
      );
      return;
    }

    setIsSavingProduct(true);
    try {
      const existingVariants = editingProduct?.variants || [];
      const existingBaseProduct =
        editingProduct &&
        typeof editingProduct.vendorPrice === 'number' &&
        editingProduct.vendorPrice > 0
          ? editingProduct.vendorPrice
          : editingProduct?.price || 0;
      const existingSellProduct =
        editingProduct &&
        typeof editingProduct.sellingPrice === 'number' &&
        editingProduct.sellingPrice > 0
          ? editingProduct.sellingPrice
          : editingProduct?.price || 0;
      const existingAdminMarkupRatio =
        existingBaseProduct > 0 && existingSellProduct > existingBaseProduct
          ? existingSellProduct / existingBaseProduct
          : 1;

      const cleanVariants: ProductVariant[] = pVariants.map((v, idx) => {
        const vendorPrice = Math.max(
          1,
          Number(v.vendorPrice ?? v.price) || 100
        );
        const matchedExisting = existingVariants.find((ev) => ev.id === v.id);
        const prevExistingSell =
          matchedExisting?.sellingPrice ?? matchedExisting?.price ?? 0;
        const prevExistingBase =
          matchedExisting?.vendorPrice ?? matchedExisting?.price ?? 0;

        // Preserve Super Admin's selling_price or proportional markup when vendor edits their vendor_price
        let sellingPrice = vendorPrice;
        if (prevExistingSell > 0) {
          if (prevExistingBase > 0 && prevExistingBase !== vendorPrice) {
            const ratio = Math.max(1, prevExistingSell / prevExistingBase);
            sellingPrice = Math.max(vendorPrice, Math.round(vendorPrice * ratio));
          } else {
            sellingPrice = Math.max(vendorPrice, prevExistingSell);
          }
        } else if (existingAdminMarkupRatio > 1) {
          sellingPrice = Math.max(
            vendorPrice,
            Math.round(vendorPrice * existingAdminMarkupRatio)
          );
        }

        const mrp = Math.max(sellingPrice, Number(v.mrp) || sellingPrice);
        const stock = Math.max(0, Number(v.stock) || 0);
        return {
          id: v.id || `var-${Date.now()}-${idx + 1}`,
          label: v.label.trim() || v.unit.trim() || `Variant ${idx + 1}`,
          unit: v.unit.trim() || v.label.trim() || '1 Unit',
          brand: v.brand.trim() || activeVendor.shopName,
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
      const moqNum = Math.max(1, Number(pMoq) || 1);
      const sanitizedGallery = pImages
        .map((u) => sanitizeImageUrl(u))
        .filter((u): u is string => Boolean(u))
        .slice(0, 6);
      const cleanImg = sanitizedGallery[0] || '';
      const productId = editingProduct ? editingProduct.id : '';
      const gstPercentNum = Math.max(0, Math.min(28, Number(pGstPercent) || 0));

      // Mandatory Super Admin Approval Workflow:
      // Any NEW product OR any edit to TP (incl. GST) / GST% / previously rejected product
      // MUST go to `pending_approval` so it never publishes directly to buyers without Admin pricing approval.
      const priceOrGstChanged = editingProduct
        ? cleanVariants.length !== (editingProduct.variants || []).length ||
          (editingProduct.gstPercent ?? 18) !== gstPercentNum ||
          cleanVariants.some((cv, idx) => {
            const orig =
              (editingProduct.variants || []).find((ev) => ev.id === cv.id) ||
              (editingProduct.variants || [])[idx];
            const origTp = Number(
              orig?.vendorPrice ?? orig?.price ?? editingProduct.vendorPrice ?? 0
            );
            return Number(cv.vendorPrice ?? cv.price) !== origTp;
          })
        : true;

      const nextApprovalStatus =
        !editingProduct ||
        priceOrGstChanged ||
        editingProduct.approvalStatus !== 'approved'
          ? 'pending_approval'
          : 'approved';

      const payload: Product = {
        id: productId,
        productId,
        vendorId: activeVendor.id,
        vendorCode: activeVendor.vendorCode,
        vendorName: activeVendor.shopName,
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
        moq: moqNum,
        inStock: totalStock > 0,
        isActive: editingProduct ? editingProduct.isActive : true,
        approvalStatus: nextApprovalStatus,
        rejectionReason:
          nextApprovalStatus === 'pending_approval'
            ? ''
            : editingProduct?.rejectionReason,
        gstPercent: gstPercentNum,
        ordersPlaced: editingProduct?.ordersPlaced || 'Verified B2B Listing',
        rating: editingProduct?.rating || '4.8',
        deliveryText: editingProduct?.deliveryText || 'Est. delivery in 2–4 days',
        description:
          pDescription.trim() ||
          'Quality wholesale hardware product listed on Hardware House.',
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

      await onSaveProduct(payload);
      setProductModalOpen(false);
      onShowToast(
        nextApprovalStatus === 'pending_approval'
          ? `Submitted "${payload.name}" for Super Admin approval & customer pricing.`
          : `Updated ${payload.name} (${cleanVariants.length} variants)`,
        'success'
      );
    } catch {
      onShowToast('Could not save product listing. Please try again.', 'error');
    } finally {
      setIsSavingProduct(false);
    }
  };

  // ==================== VENDOR LOGIN SCREEN ====================
  if (!activeVendor) {
    return (
      <div className="min-h-[100dvh] bg-neutral-100 text-neutral-900 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-neutral-200 rounded-2xl p-6 sm:p-7 shadow-xl space-y-5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 hover:text-neutral-900 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Store</span>
            </button>
            <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-orange-50 text-[#E85D1A]">
              B2B Vendor Portal (/vendor)
            </span>
          </div>

          <div className="flex items-center gap-3.5">
            <BrandLogo className="w-12 h-12 shrink-0" />
            <div>
              <h1 className="text-xl font-extrabold text-neutral-950 tracking-tight">
                Vendor Partner Sign In
              </h1>
              <p className="text-xs text-neutral-500 mt-0.5">
                Sign in with your Vendor Code (e.g. V001) or registered Phone Number
              </p>
            </div>
          </div>

          {vendors.length === 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
              No vendor accounts are registered yet. Please ask the Super Admin
              to create your invite-only vendor account first.
            </div>
          )}

          <form onSubmit={handleVendorLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Vendor Code or Phone Number
              </label>
              <input
                type="text"
                required
                value={loginId}
                onChange={(e) => {
                  setLoginId(e.target.value);
                  if (loginError) setLoginError('');
                }}
                placeholder="e.g. V001 or 9811223344"
                className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm text-neutral-900 focus:outline-none focus:border-[#E85D1A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (loginError) setLoginError('');
                  }}
                  placeholder="Enter your vendor password"
                  className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-neutral-200 text-sm text-neutral-900 focus:outline-none focus:border-[#E85D1A]"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label="Toggle password visibility"
                  className="w-10 h-11 flex items-center justify-center text-neutral-400 hover:text-neutral-700 absolute right-0 top-0"
                >
                  {showPw ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="flex items-start gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white font-bold text-sm shadow-md shadow-orange-500/20 active:scale-[0.99] transition"
            >
              Sign In to Vendor Portal
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==================== VENDOR DASHBOARD ====================
  return (
    <div className="min-h-[100dvh] bg-[#F7F8FA] text-neutral-900 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-200 safe-top">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px] font-black">
                  {activeVendor.vendorCode}
                </span>
                <h1 className="text-sm sm:text-base font-extrabold text-neutral-950 truncate">
                  {activeVendor.shopName}
                </h1>
              </div>
              <p className="text-[11px] text-neutral-500 truncate">
                {settings.storeName} Vendor Portal · Pickup PIN:{' '}
                {activeVendor.pickupPincode || '203207'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pushPerm === 'default' && (
              <button
                type="button"
                onClick={handleEnableVendorAlerts}
                className="h-9 px-3 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-200 text-[#E85D1A] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Enable Order Alerts</span>
                <span className="sm:hidden">Alerts</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBackToStore}
              className="h-9 px-3 rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-50 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Store className="w-3.5 h-3.5 text-[#E85D1A]" />
              <span className="hidden sm:inline">Storefront</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="h-9 px-3 rounded-lg bg-neutral-100 hover:bg-rose-50 hover:text-rose-600 text-neutral-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Vendor Tabs */}
        <div className="max-w-6xl mx-auto px-4 flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-neutral-100">
          {(
            [
              { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
              {
                id: 'orders',
                label: enablePackagingVideo
                  ? `Sub-Orders & Video (${mySubOrders.length})`
                  : `Sub-Orders (${mySubOrders.length})`,
                Icon: ShoppingBag,
              },
              {
                id: 'bills',
                label: 'Bills & Invoices',
                Icon: Receipt,
              },
              {
                id: 'earnings',
                label: 'Payouts & Settlements',
                Icon: BadgeIndianRupee,
              },
              {
                id: 'products',
                label: `My Products & Variants (${myProducts.length})`,
                Icon: Package,
              },
              {
                id: 'stock',
                label: 'Update Stock',
                Icon: Boxes,
              },
              {
                id: 'analytics',
                label: 'Analytics',
                Icon: BarChart3,
              },
              {
                id: 'profile',
                label: 'Profile & WhatsApp Alert',
                Icon: UserCheck,
              },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3.5 py-3 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 border-b-2 transition ${
                  active
                    ? 'border-[#E85D1A] text-[#E85D1A]'
                    : 'border-transparent text-neutral-500 hover:text-neutral-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6 pb-16">
        {/* ==================== TAB 1: OVERVIEW (MINIMALIST WHITE B2B DASHBOARD) ==================== */}
        {activeTab === 'overview' &&
          (() => {
            const now = new Date();
            const hour = now.getHours();
            const timeGreeting =
              hour < 12
                ? 'Good morning'
                : hour < 17
                ? 'Good afternoon'
                : 'Good evening';
            const formattedToday = now.toLocaleDateString('en-GB', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });

            const kpiCards: Array<{
              key:
                | 'new'
                | 'packed'
                | 'in_transit'
                | 'paid'
                | 'delivered'
                | 'rto'
                | 'cancelled';
              label: string;
              count: number;
              cardClass: string;
              labelClass: string;
            }> = [
              {
                key: 'new',
                label: 'New',
                count: vendorStats.newCount,
                cardClass:
                  'bg-[#F0F7FF] border-[#CFE4FF] hover:border-blue-400',
                labelClass: 'text-blue-600',
              },
              {
                key: 'packed',
                label: 'Packed',
                count: vendorStats.packedCount,
                cardClass:
                  'bg-[#FAF5FF] border-[#E9D5FF] hover:border-purple-400',
                labelClass: 'text-purple-600',
              },
              {
                key: 'in_transit',
                label: 'In Transit',
                count: vendorStats.inTransitCount,
                cardClass:
                  'bg-[#FFF8F1] border-[#FED7AA] hover:border-orange-400',
                labelClass: 'text-[#D95D1E]',
              },
              {
                key: 'paid',
                label: 'Paid',
                count: vendorStats.paidCount,
                cardClass:
                  'bg-[#F0F9FF] border-[#BAE6FD] hover:border-sky-400',
                labelClass: 'text-sky-600',
              },
              {
                key: 'delivered',
                label: 'Delivered',
                count: vendorStats.deliveredCount,
                cardClass:
                  'bg-[#F0FDF4] border-[#BBF7D0] hover:border-emerald-400',
                labelClass: 'text-emerald-700',
              },
              {
                key: 'rto',
                label: 'RTO',
                count: vendorStats.rtoCount,
                cardClass:
                  'bg-[#FEF2F2] border-[#FECACA] hover:border-red-400',
                labelClass: 'text-red-600',
              },
              {
                key: 'cancelled',
                label: 'Cancelled',
                count: vendorStats.cancelledCount,
                cardClass:
                  'bg-[#FAFAFA] border-slate-200 hover:border-rose-300',
                labelClass:
                  'text-red-600 bg-red-50 px-2 py-0.5 rounded-md inline-block',
              },
            ];

            const inStockProducts = Math.max(
              0,
              vendorStats.totalProducts - vendorStats.outOfStockCount
            );
            const catalogHealthPct =
              vendorStats.totalProducts > 0
                ? Math.round(
                    (inStockProducts / vendorStats.totalProducts) * 100
                  )
                : 100;

            return (
              <div className="space-y-5">
                {/* 1. TOP HEADER BAR: Dynamic Greeting + Date on Left, Subtle Update Stock Button on Right */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div>
                    <h2 className="text-xl sm:text-[22px] font-bold text-slate-900 tracking-tight">
                      {timeGreeting},{' '}
                      {(activeVendor.shopName || 'VENDOR').toUpperCase()}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-slate-400 font-medium mt-0.5">
                      {formattedToday}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('stock')}
                    className="self-start sm:self-auto h-9 px-4 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/90 text-slate-700 text-xs font-semibold shadow-2xs transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Update Stock
                  </button>
                </div>

                {/* 2. 7-KPI ORDER STATUS STRIP (Single horizontal responsive row of crisp bordered cards) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                  {kpiCards.map((kpi) => (
                    <button
                      key={kpi.key}
                      type="button"
                      onClick={() => {
                        setOrderListFilter(kpi.key);
                        setActiveTab('orders');
                      }}
                      className={`group rounded-xl border px-3 py-4 text-center transition shadow-2xs cursor-pointer hover:shadow-xs active:scale-[0.99] ${kpi.cardClass}`}
                    >
                      <p className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums leading-tight">
                        {kpi.count}
                      </p>
                      <p
                        className={`mt-1.5 text-xs font-semibold whitespace-nowrap ${kpi.labelClass}`}
                      >
                        {kpi.label}
                      </p>
                    </button>
                  ))}
                </div>

                {/* 3. LOW / OUT-OF-STOCK ALERT BANNER */}
                <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 text-xs sm:text-[13px]">
                    <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
                    <div className="text-[#92400E]">
                      <strong className="font-bold">
                        {vendorStats.outOfStockCount > 0
                          ? `${vendorStats.outOfStockCount}/${vendorStats.totalProducts} catalog out of stock!`
                          : `${vendorStats.lowStockSkus} SKUs running low on stock`}
                      </strong>{' '}
                      <span className="text-[#B45309] font-medium">
                        {vendorStats.outOfStockCount > 0
                          ? `(${vendorStats.lowStockSkus} SKUs with ≤ 10 units remaining)`
                          : '(≤ 10 units remaining)'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('stock')}
                    className="self-end sm:self-auto text-xs font-bold text-[#B45309] hover:text-[#78350F] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Update Stock →
                  </button>
                </div>

                {/* 4. TWO-COLUMN MAIN CONTENT AREA (Left ~65% Recent Orders, Right ~35% Ratings/Phase + Catalogs) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* LEFT COLUMN (~65% width): Recent Orders Table (Strictly vendor_price ONLY) */}
                  <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-xl overflow-hidden shadow-2xs">
                    <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Recent Orders
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setOrderListFilter('all');
                          setActiveTab('orders');
                        }}
                        className="text-xs font-semibold text-[#D95D1E] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        View all →
                      </button>
                    </div>

                    {mySubOrders.length === 0 ? (
                      <div className="p-10 text-center space-y-2">
                        <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
                        <p className="text-xs font-bold text-slate-800">
                          No orders received yet
                        </p>
                        <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                          When a B2B customer orders items from{' '}
                          {activeVendor.shopName}, your split sub-order will
                          appear here calculated strictly on your base price.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-[#F8FAFC] border-b border-slate-100 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                              <th className="py-2.5 px-5">Date &amp; Time</th>
                              <th className="py-2.5 px-4">Order ID</th>
                              <th className="py-2.5 px-4">Items</th>
                              <th className="py-2.5 px-4">Amount</th>
                              <th className="py-2.5 px-5 text-right sm:text-left">
                                Status
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs">
                            {mySubOrders.slice(0, 8).map(({ masterOrder, subOrder }) => {
                              // Parse date & time cleanly
                              const rawDate =
                                subOrder.createdAt ||
                                masterOrder.createdAt ||
                                '';
                              const parsed = rawDate ? new Date(rawDate) : null;
                              const isValidDate =
                                parsed && !Number.isNaN(parsed.getTime());
                              const dateLine = isValidDate
                                ? parsed.toLocaleDateString('en-GB', {
                                    day: 'numeric',
                                    month: 'numeric',
                                    year: 'numeric',
                                  })
                                : masterOrder.createdAt || 'Today';
                              const timeLine = isValidDate
                                ? parsed
                                    .toLocaleTimeString('en-IN', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      hour12: true,
                                    })
                                    .toLowerCase()
                                : 'recent';

                              const totalUnits = subOrder.items.reduce(
                                (s, it) =>
                                  s + Math.max(1, Number(it.qty || it.quantity) || 1),
                                0
                              );
                              // Strictly ONLY vendor_price amount!
                              const vendorAmount =
                                getSubOrderVendorBaseTotal(subOrder);

                              const isCancelled =
                                subOrder.status === 'Cancelled' ||
                                masterOrder.orderStatus === 'Cancelled';
                              const isRto = isRtoStatus(subOrder.status);

                              let badgeLabel = 'PENDING';
                              let badgeClass =
                                'bg-blue-50 text-blue-600 border border-blue-100';

                              if (isCancelled) {
                                badgeLabel = 'CANCELLED';
                                badgeClass =
                                  'bg-rose-50 text-rose-600 border border-rose-100';
                              } else if (isRto) {
                                badgeLabel = 'RTO';
                                badgeClass =
                                  'bg-red-50 text-red-600 border border-red-100';
                              } else if (subOrder.status === 'Delivered') {
                                badgeLabel = 'DELIVERED';
                                badgeClass =
                                  'bg-emerald-50 text-emerald-700 border border-emerald-100';
                              } else if (subOrder.status === 'In Transit') {
                                badgeLabel = 'SHIPPED';
                                badgeClass =
                                  'bg-orange-50 text-[#D95D1E] border border-orange-100';
                              } else if (
                                subOrder.status === 'Packed' ||
                                subOrder.status === 'Ready for Dispatch'
                              ) {
                                badgeLabel = 'PACKED';
                                badgeClass =
                                  'bg-purple-50 text-purple-700 border border-purple-100';
                              } else if (subOrder.stockConfirmed) {
                                badgeLabel = 'CONFIRMED';
                                badgeClass =
                                  'bg-sky-50 text-sky-700 border border-sky-200';
                              }

                              return (
                                <tr
                                  key={subOrder.subOrderId}
                                  className="hover:bg-slate-50/70 transition"
                                >
                                  <td className="py-3 px-5 whitespace-nowrap">
                                    <p className="font-medium text-slate-800 tabular-nums">
                                      {dateLine}
                                    </p>
                                    <p className="text-[11px] text-slate-400 tabular-nums">
                                      {timeLine}
                                    </p>
                                  </td>
                                  <td className="py-3 px-4 whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOrderListFilter('all');
                                        setActiveTab('orders');
                                      }}
                                      className="font-semibold text-[#D95D1E] hover:underline font-mono text-xs cursor-pointer"
                                    >
                                      #{subOrder.subOrderId}
                                    </button>
                                  </td>
                                  <td className="py-3 px-4 font-medium text-slate-800 tabular-nums">
                                    {totalUnits}
                                  </td>
                                  <td className="py-3 px-4 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                    {formatRupees(vendorAmount)}
                                  </td>
                                  <td className="py-3 px-5 text-right sm:text-left whitespace-nowrap">
                                    <span
                                      className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase ${badgeClass}`}
                                    >
                                      {badgeLabel}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* RIGHT COLUMN (~35% width): Stacked My Ratings / Seller Phase + Your Catalogs Cards */}
                  <div className="lg:col-span-4 space-y-4">
                    {/* Card 4A: My Ratings / Seller Phase & Earnings */}
                    <div className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-4 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <h3 className="text-sm font-bold text-slate-900">
                          My Ratings &amp; Phase
                        </h3>
                        <button
                          type="button"
                          onClick={() => setRatingsInfoOpen(true)}
                          className="text-xs font-semibold text-[#D95D1E] hover:underline cursor-pointer whitespace-nowrap"
                        >
                          How ratings work?
                        </button>
                      </div>

                      {/* Delivered Revenue & Active Phase Summary */}
                      <div className="space-y-1">
                        <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                          Total Revenue (Delivered)
                        </p>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-2xl font-extrabold text-slate-500">
                            Phase {vendorStats.sellerPhase}
                          </p>
                          <p className="text-sm font-extrabold text-slate-800 tabular-nums">
                            {formatRupees(vendorStats.deliveredSales)}
                          </p>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Seller payout (as per base price) ·{' '}
                          <span className="font-semibold text-slate-600 tabular-nums">
                            {vendorStats.deliveredCount} delivered orders
                          </span>
                        </p>
                      </div>

                      {/* Blue Highlight Box for Seller Phase & Pending Settlement */}
                      <div className="bg-[#EEF2FF] border border-[#E0E7FF] rounded-xl p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-500">
                            Pending Settlement · Tier
                          </p>
                          <span className="text-[11px] font-bold text-indigo-600 tabular-nums">
                            {vendorStats.phaseProgressPct}% to{' '}
                            {vendorStats.nextPhaseLabel}
                          </span>
                        </div>
                        <p className="text-2xl font-extrabold text-indigo-500 leading-none">
                          Phase {vendorStats.sellerPhase}
                        </p>
                        <p className="text-[11px] text-indigo-500 font-medium">
                          Active order pipeline:{' '}
                          <strong className="font-bold tabular-nums">
                            {formatRupees(vendorStats.totalSales)}
                          </strong>{' '}
                          (at your base price)
                        </p>

                        {/* Progress bar toward next Seller Phase */}
                        <div className="w-full h-1.5 rounded-full bg-indigo-200/80 overflow-hidden">
                          <div
                            className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                            style={{ width: `${vendorStats.phaseProgressPct}%` }}
                          />
                        </div>

                        {enablePackagingVideo && vendorStats.pendingVideoCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setOrderListFilter('new');
                              setActiveTab('orders');
                            }}
                            className="pt-0.5 text-[11px] font-bold text-[#D95D1E] hover:underline flex items-center gap-1.5 cursor-pointer"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {vendorStats.pendingVideoCount} packing video(s)
                              pending upload
                            </span>
                          </button>
                        ) : (
                          <p className="pt-0.5 text-[11px] font-semibold text-indigo-600">
                            {vendorStats.ordersNeededForNext > 0
                              ? `${vendorStats.ordersNeededForNext} more delivered orders to unlock ${vendorStats.nextPhaseLabel}`
                              : 'Top B2B Supplier Phase active · Low RTO rate'}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Card 4B: Your Catalogs / Active Listings */}
                    <div className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-3 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">
                          Your Catalogs
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('products')}
                          className="text-xs font-semibold text-[#D95D1E] hover:underline cursor-pointer whitespace-nowrap"
                        >
                          View all →
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-medium text-slate-500">
                          Total products
                        </span>
                        <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                          {vendorStats.totalProducts}
                        </span>
                      </div>

                      {/* Clean Green Health Bar */}
                      <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-[#22C55E] rounded-full transition-all duration-300"
                          style={{ width: `${catalogHealthPct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                        <span>
                          In stock:{' '}
                          <strong className="text-emerald-700 tabular-nums">
                            {inStockProducts}
                          </strong>
                        </span>
                        <span>
                          Low stock:{' '}
                          <strong className="text-amber-700 tabular-nums">
                            {vendorStats.lowOrOutOfStock}
                          </strong>
                        </span>
                        <span>
                          Out of stock:{' '}
                          <strong className="text-rose-600 tabular-nums">
                            {vendorStats.outOfStockCount}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

        {/* ==================== TAB 2: SUB-ORDERS, STOCK AVAILABILITY & 4-STEP FULFILLMENT ==================== */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="bg-slate-900 text-white rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold flex items-center gap-2">
                  <Package className="w-4 h-4 text-amber-400" />
                  <span>
                    {enablePackagingVideo
                      ? '4-Stage Fulfillment Workflow (Confirm Stock → Generate AWB & Tax Invoice → Video & Challan → Dispatch)'
                      : '4-Stage Fulfillment Workflow (Confirm Stock → Generate AWB & Tax Invoice → Ready for Pickup & Challan → Dispatch)'}
                  </span>
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  <strong>1.</strong> Confirm Stock / Accept Order (no AWB or GST Invoice yet) ·{' '}
                  <strong>2.</strong> Enter Boxes/Weight &amp; Generate AWB + Tax Invoices ·{' '}
                  {enablePackagingVideo ? (
                    <>
                      <strong>3.</strong> Upload packing video (max {MAX_PACKING_VIDEO_MB} MB) &amp; click Ready for Pickup for Challan ·{' '}
                      <strong>4.</strong> Mark Dispatched / Delivered.
                    </>
                  ) : (
                    <>
                      <strong>3.</strong> Click Ready for Pickup to unlock Pickup Challan ·{' '}
                      <strong>4.</strong> Mark Dispatched / Delivered.
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* Stage-Synced Orders Filter Bar (Zero Disappearing Orders) */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  {
                    id: 'all',
                    label: `All (${mySubOrders.length})`,
                  },
                  {
                    id: 'new',
                    label: `Pending (${vendorStats.newCount})`,
                  },
                  {
                    id: 'confirmed_to_pack',
                    label: `Confirmed / To Pack (${vendorStats.confirmedToPackCount})`,
                  },
                  {
                    id: 'packed',
                    label: `Packed / AWB Ready (${vendorStats.packedCount})`,
                  },
                  {
                    id: 'in_transit',
                    label: `Dispatched (${vendorStats.inTransitCount})`,
                  },
                  {
                    id: 'paid',
                    label: `Paid (${vendorStats.paidCount})`,
                  },
                  {
                    id: 'delivered',
                    label: `Delivered (${vendorStats.deliveredCount})`,
                  },
                  {
                    id: 'rto',
                    label: `RTO (${vendorStats.rtoCount})`,
                  },
                  {
                    id: 'cancelled',
                    label: `Cancelled (${vendorStats.cancelledCount})`,
                  },
                ] as const
              ).map((tab) => {
                const active = orderListFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderListFilter(tab.id)}
                    className={`h-8 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                      active
                        ? tab.id === 'rto'
                          ? 'bg-orange-600 text-white shadow-2xs'
                          : tab.id === 'confirmed_to_pack'
                          ? 'bg-sky-700 text-white shadow-2xs'
                          : 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-white border border-neutral-200 text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {(() => {
              const displayedSubOrders = mySubOrders.filter(
                ({ masterOrder, subOrder }) => {
                  const isCancelled =
                    subOrder.status === 'Cancelled' ||
                    masterOrder.orderStatus === 'Cancelled';
                  const isConfirmed = Boolean(
                    subOrder.stockConfirmed ||
                      subOrder.shippingLabelUnlocked ||
                      subOrder.status !== 'New Order'
                  );
                  const hasAwbAndInv =
                    Boolean(
                      String(
                        subOrder.buyerInvoiceNo || subOrder.invoiceNumber || ''
                      ).trim()
                    ) &&
                    Boolean(
                      String(subOrder.awbNumber || subOrder.awbCode || '').trim()
                    );
                  if (orderListFilter === 'all') return true;
                  if (orderListFilter === 'new') {
                    return (
                      !isCancelled &&
                      !isConfirmed &&
                      (subOrder.status === 'New Order' ||
                        subOrder.status === 'Pending Video Approval' ||
                        subOrder.status === 'Video Rejected')
                    );
                  }
                  if (orderListFilter === 'confirmed_to_pack') {
                    return (
                      !isCancelled &&
                      !isRtoStatus(subOrder.status) &&
                      subOrder.status !== 'In Transit' &&
                      subOrder.status !== 'Delivered' &&
                      isConfirmed &&
                      !hasAwbAndInv
                    );
                  }
                  if (orderListFilter === 'packed') {
                    return (
                      !isCancelled &&
                      !isRtoStatus(subOrder.status) &&
                      subOrder.status !== 'In Transit' &&
                      subOrder.status !== 'Delivered' &&
                      hasAwbAndInv
                    );
                  }
                  if (orderListFilter === 'in_transit') {
                    return !isCancelled && subOrder.status === 'In Transit';
                  }
                  if (orderListFilter === 'paid') {
                    return (
                      !isCancelled &&
                      !isRtoStatus(subOrder.status) &&
                      ((subOrder.codBalanceToCollect ?? 0) <= 0 ||
                        subOrder.status === 'Delivered')
                    );
                  }
                  if (orderListFilter === 'delivered') {
                    return subOrder.status === 'Delivered';
                  }
                  if (orderListFilter === 'rto') {
                    return isRtoStatus(subOrder.status);
                  }
                  if (orderListFilter === 'cancelled') {
                    return isCancelled;
                  }
                  return true;
                }
              );
              return displayedSubOrders.length === 0 ? (
                <div className="bg-white border border-neutral-200/80 rounded-2xl p-10 text-center">
                  <ShoppingBag className="w-10 h-10 text-neutral-300 mx-auto mb-2" />
                  <h3 className="text-sm font-bold text-neutral-900">
                    {orderListFilter !== 'all'
                      ? `No "${orderListFilter.replace(/_/g, ' ').toUpperCase()}" orders for [${activeVendor.vendorCode}]`
                      : `No orders yet for [${activeVendor.vendorCode}]`}
                  </h3>
                  <p className="mt-1 text-xs text-neutral-500">
                    {orderListFilter !== 'all'
                      ? 'Try switching to "All" to view all split sub-orders.'
                      : `When a customer places a B2B order containing items from ${activeVendor.shopName}, your split sub-order (OD0001-HH0001-${activeVendor.vendorCode}) will appear here.`}
                  </p>
                </div>
              ) : (
                displayedSubOrders.map(({ masterOrder, subOrder }) => {

                  const subIsRto = isRtoStatus(subOrder.status);
                  const isSubCancelled =
                    subOrder.status === 'Cancelled' ||
                    masterOrder.orderStatus === 'Cancelled';
                  const isDispatchedOrDone =
                    subOrder.status === 'In Transit' ||
                    subOrder.status === 'Delivered' ||
                    subIsRto ||
                    isSubCancelled;
                  const isStockConfirmed = Boolean(
                    subOrder.stockConfirmed ||
                      subOrder.shippingLabelUnlocked ||
                      subOrder.status !== 'New Order'
                  );
                  const assignedBuyerInv =
                    isStockConfirmed && !isSubCancelled
                      ? String(
                          subOrder.buyerInvoiceNo ||
                            subOrder.invoiceNumber ||
                            ''
                        ).trim()
                      : '';
                  const assignedVendorInv =
                    isStockConfirmed && !isSubCancelled
                      ? String(subOrder.vendorInvoiceNo || '').trim()
                      : '';
                  const assignedAwb =
                    isStockConfirmed && !isSubCancelled
                      ? String(
                          subOrder.awbNumber || subOrder.awbCode || ''
                        ).trim()
                      : '';
                  const isStep2Unlocked =
                    isStockConfirmed &&
                    !isSubCancelled &&
                    Boolean(assignedBuyerInv) &&
                    Boolean(assignedAwb);
                  const isStep3Unlocked = isStep2Unlocked;
                  const isPickupChallanUnlocked =
                    isStep2Unlocked &&
                    (String(subOrder.status) === 'Ready for Pickup' ||
                      subOrder.status === 'Ready for Dispatch' ||
                      subOrder.status === 'In Transit' ||
                      subOrder.status === 'Delivered' ||
                      subIsRto);
                  const hasPackingVideo = Boolean(subOrder.packingVideoUrl);
                  const isStep4Unlocked = enablePackagingVideo
                    ? isStep2Unlocked &&
                      (hasPackingVideo ||
                        String(subOrder.status) === 'Ready for Pickup' ||
                        subOrder.status === 'Ready for Dispatch' ||
                        subOrder.status === 'In Transit' ||
                        subOrder.status === 'Delivered')
                    : isStep2Unlocked;
                  const currentBoxesForSub = Math.max(
                    1,
                    Math.min(
                      999,
                      Number(
                        boxCountDrafts[subOrder.subOrderId] ??
                          subOrder.numBoxes ??
                          1
                      ) || 1
                    )
                  );
                  const uploadProgress = videoUploadingMap[subOrder.subOrderId];
                  const isConfirmingStock = Boolean(
                    confirmingStockMap[subOrder.subOrderId]
                  );
                  const isGeneratingAwb = Boolean(
                    generatingAwbMap[subOrder.subOrderId]
                  );
                  const stockConfirmError =
                    stockConfirmErrorMap[subOrder.subOrderId] || '';
                  const awbError = awbErrorMap[subOrder.subOrderId] || '';
                  const weightDraftVal = weightDrafts[subOrder.subOrderId] ?? '';

                  // Resolve current draft or saved availability per item (every item defaults to 'available')
                  const savedDraft = stockDraftsMap[subOrder.subOrderId] || {};
                  const itemStates = (subOrder.items || []).map((item, idx) => {
                    const persisted: 'available' | 'not_available' =
                      isOrderItemAvailable(item) ? 'available' : 'not_available';
                    const current: 'available' | 'not_available' =
                      savedDraft[idx] ?? persisted;
                    const vUnit =
                      typeof item.vendorPrice === 'number' && item.vendorPrice > 0
                        ? item.vendorPrice
                        : typeof item.vendor_price === 'number' &&
                          item.vendor_price > 0
                        ? item.vendor_price
                        : item.unitPrice;
                    const qty = Math.max(1, Number(item.qty || item.quantity) || 1);
                    const vLineTotal = current === 'available' ? vUnit * qty : 0;
                    return {
                      item,
                      idx,
                      persisted,
                      current,
                      vUnit,
                      qty,
                      vLineTotal,
                    };
                  });

                  const hasDraftChanges = itemStates.some(
                    (row) => row.current !== row.persisted
                  );
                  const draftAvailableCount = itemStates.filter(
                    (r) => r.current === 'available'
                  ).length;
                  const draftUnavailableCount =
                    itemStates.length - draftAvailableCount;
                  const draftVendorSubtotal = itemStates.reduce(
                    (sum, r) => sum + r.vLineTotal,
                    0
                  );
                  const effectiveVendorTotal = hasDraftChanges
                    ? draftVendorSubtotal
                    : getSubOrderVendorBaseTotal(subOrder);

                  // BUTTON 1: Confirm Stock / Accept Order ONLY (ZERO AWB / ZERO GST Invoice)
                  const handleConfirmStockClick = async () => {
                    if (
                      !onConfirmSubOrderStock ||
                      isDispatchedOrDone ||
                      isStep2Unlocked ||
                      isConfirmingStock
                    ) {
                      return;
                    }
                    const payloadMap: Record<number, 'available' | 'not_available'> =
                      {};
                    itemStates.forEach((r) => {
                      payloadMap[r.idx] =
                        r.current === 'not_available'
                          ? 'not_available'
                          : 'available';
                    });
                    setStockConfirmErrorMap((prev) => {
                      if (!prev[subOrder.subOrderId]) return prev;
                      const next = { ...prev };
                      delete next[subOrder.subOrderId];
                      return next;
                    });
                    setConfirmingStockMap((prev) => ({
                      ...prev,
                      [subOrder.subOrderId]: true,
                    }));
                    try {
                      const res = await onConfirmSubOrderStock({
                        masterOrderId: masterOrder.id,
                        subOrderId: subOrder.subOrderId,
                        itemAvailabilities: payloadMap,
                      });
                      const confirmedStatus: SubOrderStatus =
                        res.nextStatus ||
                        (res.allUnavailable ? 'Cancelled' : 'New Order');
                      setLocalConfirmedSubOrders((prev) => ({
                        ...prev,
                        [subOrder.subOrderId]: {
                          stockConfirmed: !res.allUnavailable,
                          stockConfirmedAt:
                            res.stockConfirmedAt || new Date().toISOString(),
                          shippingLabelUnlocked: false,
                          status: confirmedStatus,
                          vendorSubtotal: res.recalculatedVendorSubtotal,
                          grandTotal: res.recalculatedGrandTotal,
                          codBalanceToCollect: res.recalculatedCodBalance,
                          awbNumber: '',
                          invoiceNumber: '',
                          buyerInvoiceNo: undefined,
                          vendorInvoiceNo: undefined,
                          cancellationReason: res.allUnavailable
                            ? 'Cancelled (Out of Stock)'
                            : undefined,
                          ...(Array.isArray(res.updatedItems) &&
                          res.updatedItems.length > 0
                            ? { items: res.updatedItems }
                            : {}),
                        },
                      }));
                      setStockDraftsMap((prev) => {
                        const next = { ...prev };
                        delete next[subOrder.subOrderId];
                        return next;
                      });
                      if (res.allUnavailable) {
                        onShowToast(
                          `All items unavailable — Sub-Order ${subOrder.subOrderId} marked Cancelled (Out of Stock). Zero GST invoice numbers consumed.`,
                          'info'
                        );
                      } else if (res.unavailableCount > 0) {
                        onShowToast(
                          `Stock confirmed! ${res.unavailableCount} item(s) excluded (Base: ${formatRupees(
                            res.recalculatedVendorSubtotal
                          )}). Now enter boxes & click "Generate AWB & Tax Invoice" in Step 2.`,
                          'success'
                        );
                      } else {
                        onShowToast(
                          `Stock confirmed (${res.availableCount} item(s))! Now enter boxes & click "Generate AWB & Tax Invoice" in Step 2.`,
                          'success'
                        );
                      }
                    } catch (err) {
                      console.error('[ConfirmStockAvailability] Failed to save:', err);
                      const errMsg =
                        err instanceof Error && err.message
                          ? err.message
                          : 'Could not save stock availability. Please try again.';
                      setStockConfirmErrorMap((prev) => ({
                        ...prev,
                        [subOrder.subOrderId]: errMsg,
                      }));
                      onShowToast(errMsg, 'error');
                    } finally {
                      setConfirmingStockMap((prev) => ({
                        ...prev,
                        [subOrder.subOrderId]: false,
                      }));
                    }
                  };

                  // BUTTON 2: Generate AWB & GST Tax Invoices (Buyer + Vendor) & Unlock Step 2 PDFs
                  const handleGenerateAwbClick = async () => {
                    if (
                      !onGenerateSubOrderAwb ||
                      !isStockConfirmed ||
                      isSubCancelled ||
                      isStep2Unlocked ||
                      isGeneratingAwb
                    ) {
                      return;
                    }
                    setAwbErrorMap((prev) => {
                      if (!prev[subOrder.subOrderId]) return prev;
                      const next = { ...prev };
                      delete next[subOrder.subOrderId];
                      return next;
                    });
                    setGeneratingAwbMap((prev) => ({
                      ...prev,
                      [subOrder.subOrderId]: true,
                    }));
                    try {
                      const parsedWeight = parseFloat(weightDraftVal);
                      const weightKg =
                        Number.isFinite(parsedWeight) && parsedWeight > 0
                          ? parsedWeight
                          : undefined;
                      const res = await onGenerateSubOrderAwb({
                        masterOrderId: masterOrder.id,
                        subOrderId: subOrder.subOrderId,
                        numBoxes: currentBoxesForSub,
                        weightKg,
                      });
                      setLocalConfirmedSubOrders((prev) => ({
                        ...prev,
                        [subOrder.subOrderId]: {
                          ...(prev[subOrder.subOrderId] || {}),
                          stockConfirmed: true,
                          stockConfirmedAt: res.invoiceDateIso,
                          shippingLabelUnlocked: true,
                          status: res.nextStatus,
                          awbNumber: res.awbNumber,
                          numBoxes: res.numBoxes,
                          invoiceNumber: res.buyerInvoiceNo,
                          buyerInvoiceNo: res.buyerInvoiceNo,
                          vendorInvoiceNo: res.vendorInvoiceNo,
                          ...(res.invoiceSnapshot
                            ? { invoiceSnapshot: res.invoiceSnapshot }
                            : {}),
                        },
                      }));
                      onShowToast(
                        `AWB (${res.awbNumber}) & GST Invoices (${res.buyerInvoiceNo}) generated! Shipping Label, Buyer Tax Invoice & Vendor Invoice unlocked.`,
                        'success'
                      );
                    } catch (err) {
                      console.error('[GenerateAwbAndInvoices] Failed:', err);
                      const errMsg =
                        err instanceof Error && err.message
                          ? err.message
                          : 'Could not generate AWB & Tax Invoice. Please try again.';
                      setAwbErrorMap((prev) => ({
                        ...prev,
                        [subOrder.subOrderId]: errMsg,
                      }));
                      onShowToast(errMsg, 'error');
                    } finally {
                      setGeneratingAwbMap((prev) => ({
                        ...prev,
                        [subOrder.subOrderId]: false,
                      }));
                    }
                  };

                  return (
                    <div
                      key={subOrder.subOrderId}
                      className={`bg-white border rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4 ${
                        subIsRto
                          ? 'border-orange-300'
                          : isSubCancelled
                          ? 'border-rose-200'
                          : 'border-slate-200'
                      }`}
                    >
                      {/* Top Header Bar matching reference: Order #ID + Date on left, Status + Step Action on right */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-base sm:text-lg font-extrabold font-mono text-slate-900">
                              Order #{subOrder.subOrderId}
                            </span>
                            {subIsRto && (
                              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-gradient-to-r from-red-600 to-orange-600 text-white inline-flex items-center gap-1">
                                <RotateCcw className="w-2.5 h-2.5" />
                                {subOrder.status}
                              </span>
                            )}
                            <span
                              className={`text-[11px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full ${
                                isSubCancelled
                                  ? 'bg-rose-100 text-rose-700'
                                  : subOrder.status === 'Ready for Dispatch' ||
                                    subOrder.status === 'Delivered'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : subOrder.status === 'Packed' && isStep2Unlocked
                                  ? 'bg-purple-100 text-purple-700'
                                  : isStockConfirmed && !isStep2Unlocked
                                  ? 'bg-sky-100 text-sky-800 border border-sky-200'
                                  : subOrder.status === 'Video Rejected'
                                  ? 'bg-red-100 text-red-700'
                                  : subOrder.status === 'In Transit'
                                  ? 'bg-indigo-100 text-indigo-700'
                                  : 'bg-blue-50 text-blue-600 border border-blue-100'
                              }`}
                            >
                              {isSubCancelled && subOrder.cancellationReason
                                ? subOrder.cancellationReason
                                : isStockConfirmed && !isStep2Unlocked && !isSubCancelled
                                ? 'CONFIRMED · TO PACK'
                                : isStep2Unlocked && subOrder.status === 'Packed'
                                ? 'PACKED · AWB READY'
                                : subOrder.status === 'New Order'
                                ? 'PENDING'
                                : subOrder.status}
                            </span>
                            <span className="text-[11px] font-mono font-semibold text-slate-500">
                              Master: {subOrder.masterOrderId} · Inv:{' '}
                              {assignedBuyerInv ? (
                                <span className="text-slate-700 font-bold">
                                  {assignedBuyerInv}
                                  {assignedVendorInv ? ` · ${assignedVendorInv}` : ''}
                                </span>
                              ) : (
                                <span className="text-amber-700 font-bold">
                                  Invoice Pending
                                </span>
                              )}
                              {subOrder.poRefNo ? ` · ${subOrder.poRefNo}` : ''}
                            </span>
                            {(isRtoDeliveredStatus(subOrder.status) ||
                              subOrder.status === 'Cancelled') &&
                              subOrder.debitNoteNumber && (
                                <span className="inline-flex items-center gap-1 text-[10.5px] font-mono font-extrabold px-2 py-0.5 rounded-full bg-rose-100 border border-rose-200 text-rose-800">
                                  CN: {subOrder.debitNoteNumber}
                                </span>
                              )}
                            {subOrder.holdVideoForClaim && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                                <ShieldAlert className="w-3 h-3" />
                                Video Held for Claim
                              </span>
                            )}
                          </div>

                          {/* Mode-Enforced Buyer Privacy & Routing Display */}
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border ${activeDispatchMeta.lightBadgeClass}`}
                            >
                              {activeDispatchMeta.shortLabel}
                            </span>
                          </div>

                          {activeDispatchMode === 'courier_label' && (
                            <div className="mt-1.5 text-xs text-slate-600 space-y-0.5">
                              <p>
                                Buyer:{' '}
                                <strong className="text-slate-900">
                                  {masterOrder.customerShopName &&
                                  masterOrder.customerShopName.trim().toLowerCase() !==
                                    (masterOrder.customerName || '').trim().toLowerCase()
                                    ? `${masterOrder.customerShopName} (${masterOrder.customerName})`
                                    : masterOrder.customerName}
                                </strong>
                                {(subOrder.buyerGstin ||
                                  masterOrder.buyerGstin ||
                                  subOrder.invoiceSnapshot?.customerDetails?.gstin) && (
                                  <>
                                    {' '}·{' '}
                                    <span className="font-mono font-bold text-slate-700">
                                      GSTIN:{' '}
                                      {subOrder.buyerGstin ||
                                        masterOrder.buyerGstin ||
                                        subOrder.invoiceSnapshot?.customerDetails?.gstin}
                                    </span>
                                  </>
                                )}{' '}
                                ·{' '}
                                <span className="font-semibold">
                                  {extractCityStatePincode(
                                    masterOrder.customerAddress,
                                    masterOrder.customerPincode
                                  )}
                                </span>{' '}
                                ·{' '}
                                <span className="font-mono font-bold text-sky-800">
                                  Support: {platformSupportPhone}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Courier:{' '}
                                <strong className="text-slate-800">
                                  {subOrder.courierName ||
                                    subOrder.logisticsPartner ||
                                    masterOrder.courierName ||
                                    'Assigned on Confirmation'}
                                </strong>{' '}
                                · AWB:{' '}
                                <span className="font-mono font-bold text-slate-900">
                                  {assignedAwb || 'Generated in Step 2'}
                                </span>
                              </p>
                            </div>
                          )}

                          {activeDispatchMode === 'self_transport' && (
                            <div className="mt-1.5 text-xs text-slate-700 space-y-0.5">
                              <p>
                                Buyer:{' '}
                                <strong>
                                  {masterOrder.customerShopName &&
                                  masterOrder.customerShopName.trim().toLowerCase() !==
                                    (masterOrder.customerName || '').trim().toLowerCase()
                                    ? `${masterOrder.customerShopName} (${masterOrder.customerName})`
                                    : masterOrder.customerName}
                                </strong>
                                {(subOrder.buyerGstin ||
                                  masterOrder.buyerGstin ||
                                  subOrder.invoiceSnapshot?.customerDetails?.gstin) && (
                                  <>
                                    {' '}·{' '}
                                    <span className="font-mono font-bold text-slate-800">
                                      GSTIN:{' '}
                                      {subOrder.buyerGstin ||
                                        masterOrder.buyerGstin ||
                                        subOrder.invoiceSnapshot?.customerDetails?.gstin}
                                    </span>
                                  </>
                                )}{' '}
                                · Delivery: {masterOrder.customerAddress}
                              </p>
                              <p className="text-[11px] font-bold text-amber-800">
                                Buyer Contact (Via Platform):{' '}
                                <span className="font-mono">
                                  {platformSupportPhone}
                                </span>
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-2">
                          <div>
                            <p className="text-xs text-slate-500">
                              Vendor Order Value:{' '}
                              <strong className="text-slate-900 tabular-nums">
                                {formatRupees(effectiveVendorTotal)}
                              </strong>
                            </p>
                            <p className="text-[11px] font-semibold text-emerald-700">
                              Calculated on Your Base Price
                            </p>
                          </div>
                          {!isStockConfirmed && !isSubCancelled && !isDispatchedOrDone && (
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              {onConfirmSubOrderStock && (
                                <button
                                  type="button"
                                  disabled={isConfirmingStock}
                                  onClick={handleConfirmStockClick}
                                  className="h-9 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                                >
                                  <Package className="w-3.5 h-3.5" />
                                  <span>
                                    {isConfirmingStock
                                      ? 'Confirming Stock...'
                                      : 'Confirm Stock / Accept Order'}
                                  </span>
                                </button>
                              )}
                              {onUpdateSubOrderStatus && (
                                <button
                                  type="button"
                                  disabled={isConfirmingStock}
                                  onClick={() => {
                                    setVendorCancelReason('Out of Stock');
                                    setVendorCancelTarget({
                                      masterOrderId: masterOrder.id,
                                      subOrderId: subOrder.subOrderId,
                                    });
                                  }}
                                  className="h-9 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-60 text-rose-700 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel / Reject Order</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Red Do-Not-Ship Alert Banner for Buyer Pre-Dispatch Cancellations */}
                      {isSubCancelled &&
                        (Boolean(subOrder.debitNoteNumber) ||
                          (subOrder.cancellationReason || '')
                            .toLowerCase()
                            .includes('buyer')) && (
                          <div className="rounded-xl bg-rose-600 text-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <AlertTriangle className="w-5 h-5 text-amber-200 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <p className="text-xs font-black uppercase tracking-wide">
                                  {subOrder.debitNoteNumber
                                    ? 'CANCELLED BY BUYER BEFORE DISPATCH — DO NOT SHIP'
                                    : 'CANCELLED BY BUYER — DO NOT PACK OR SHIP'}
                                </p>
                                <p className="text-[11px] text-rose-100 mt-0.5">
                                  {subOrder.cancellationReason ||
                                    'Order Cancelled by Buyer (Before Dispatch)'}
                                  {subOrder.debitNoteNumber
                                    ? ` · GST Credit Note Issued: ${subOrder.debitNoteNumber} (Original bill intact; adjusted via Credit Note).`
                                    : ' · Zero GST invoice or credit note issued.'}
                                </p>
                              </div>
                            </div>
                            {subOrder.debitNoteNumber && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await generateRtoDebitNotePDF({
                                      subOrder,
                                      masterOrder,
                                      settings,
                                      vendorGstin: activeVendor.gstin,
                                    });
                                    onShowToast(
                                      `Downloaded Credit Note PDF (${subOrder.debitNoteNumber})!`,
                                      'success'
                                    );
                                  } catch {
                                    onShowToast(
                                      'Could not generate Credit Note PDF. Please try again.',
                                      'error'
                                    );
                                  }
                                }}
                                className="h-9 px-3.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Credit Note (PDF)</span>
                              </button>
                            )}
                          </div>
                        )}

                      {/* Live Tracking Timeline */}
                      <OrderTrackingTimeline
                        status={subOrder.status}
                        awbCode={subOrder.awbNumber || subOrder.awbCode}
                        logisticsPartner={
                          subOrder.courierName || subOrder.logisticsPartner
                        }
                        rejectionNote={subOrder.videoRejectionNote}
                        rtoReason={subOrder.rtoReason}
                        cancellationReason={subOrder.cancellationReason}
                        stockConfirmed={isStockConfirmed}
                        hasPackingVideo={hasPackingVideo}
                        enablePackagingVideo={enablePackagingVideo}
                      />

                      {/* ==================== STEP 1: PER-ITEM STOCK AVAILABILITY TABLE (MATCHING REFERENCE IMAGE) ==================== */}
                      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center ${
                                isStockConfirmed
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[#E85D1A] text-white'
                              }`}
                            >
                              1
                            </span>
                            <h4 className="text-xs font-extrabold text-slate-900">
                              Step 1: Confirm Item Stock Availability
                            </h4>
                            {isStockConfirmed && !isSubCancelled && (
                              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Stock Confirmed ✓
                              </span>
                            )}
                            {isDispatchedOrDone && (
                              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 inline-flex items-center gap-1">
                                <Lock className="w-3 h-3" />
                                Locked
                              </span>
                            )}
                          </div>
                          {draftUnavailableCount > 0 && (
                            <span className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
                              {draftUnavailableCount} item(s) marked Not Available
                            </span>
                          )}
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-[#F8FAFC] border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                                <th className="py-2.5 px-4 w-14">S.No.</th>
                                <th className="py-2.5 px-3">Item Name</th>
                                <th className="py-2.5 px-3 text-center">Qty</th>
                                <th className="py-2.5 px-3 text-right">Rate</th>
                                <th className="py-2.5 px-3 text-right">Amount</th>
                                <th className="py-2.5 px-4 text-right">Availability</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                              {itemStates.map(
                                ({ item, idx, current, vUnit, qty, vLineTotal }) => {
                                  const isAvail = current === 'available';
                                  const skuDisplay =
                                    item.sku ||
                                    `${activeVendor.vendorCode}-${(
                                      item.hsnCode ||
                                      item.hsn_code ||
                                      '8302'
                                    ).slice(0, 8)}-${idx + 1}`;

                                  return (
                                    <tr
                                      key={`${subOrder.subOrderId}-item-${idx}`}
                                      className={
                                        isAvail
                                          ? 'bg-white hover:bg-slate-50/50'
                                          : 'bg-rose-50/35'
                                      }
                                    >
                                      <td className="py-3 px-4 font-semibold text-slate-600 tabular-nums">
                                        {idx + 1}
                                      </td>
                                      <td className="py-3 px-3 min-w-[200px]">
                                        <p
                                          className={`font-bold ${
                                            isAvail
                                              ? 'text-slate-900'
                                              : 'text-slate-400 line-through'
                                          }`}
                                        >
                                          {item.productName}{' '}
                                          {item.variantLabel
                                            ? `(${item.variantLabel})`
                                            : ''}
                                        </p>
                                        <p className="text-[11px] font-mono font-semibold text-[#D95D1E] mt-0.5">
                                          {skuDisplay}
                                          {(item.hsnCode || item.hsn_code) && (
                                            <span className="text-slate-400 font-normal">
                                              {' '}
                                              · HSN:{' '}
                                              {(item.hsnCode || item.hsn_code || '').trim()}
                                            </span>
                                          )}
                                        </p>
                                      </td>
                                      <td className="py-3 px-3 text-center font-semibold text-slate-800 tabular-nums">
                                        {qty}
                                      </td>
                                      <td className="py-3 px-3 text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                                        ₹
                                        {vUnit.toLocaleString('en-IN', {
                                          minimumFractionDigits: 2,
                                          maximumFractionDigits: 2,
                                        })}
                                      </td>
                                      <td
                                        className={`py-3 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                                          isAvail
                                            ? 'text-slate-900'
                                            : 'text-rose-500 line-through'
                                        }`}
                                      >
                                        ₹
                                        {vLineTotal.toLocaleString('en-IN', {
                                          minimumFractionDigits: 2,
                                          maximumFractionDigits: 2,
                                        })}
                                      </td>
                                      <td className="py-3 px-4 text-right whitespace-nowrap">
                                        <select
                                          aria-label={`Availability for ${item.productName}`}
                                          disabled={
                                            isDispatchedOrDone ||
                                            isStep2Unlocked ||
                                            isConfirmingStock
                                          }
                                          value={current}
                                          onChange={(e) => {
                                            const nextVal = e.target.value as
                                              | 'available'
                                              | 'not_available';
                                            setStockDraftsMap((prev) => ({
                                              ...prev,
                                              [subOrder.subOrderId]: {
                                                ...(prev[subOrder.subOrderId] || {}),
                                                [idx]: nextVal,
                                              },
                                            }));
                                          }}
                                          className={`h-8 px-2.5 pr-6 rounded-lg text-[11px] font-bold border transition focus:outline-none ${
                                            isAvail
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : 'bg-rose-50 text-rose-700 border-rose-200'
                                          } ${
                                            isDispatchedOrDone
                                              ? 'opacity-70 cursor-not-allowed'
                                              : 'cursor-pointer'
                                          }`}
                                        >
                                          <option value="available">Available</option>
                                          <option value="not_available">
                                            Not Available
                                          </option>
                                        </select>
                                      </td>
                                    </tr>
                                  );
                                }
                              )}
                            </tbody>
                          </table>
                        </div>

                        {/* Recalculated Base Subtotal Footer (Vendor Base Price ONLY) */}
                        <div className="px-4 py-3 border-t border-slate-100 bg-white flex flex-col items-end gap-1 text-xs">
                          <div className="flex items-center justify-between w-full max-w-xs text-slate-500">
                            <span>Available Items</span>
                            <span className="font-semibold text-slate-800 tabular-nums">
                              {draftAvailableCount} / {itemStates.length}
                            </span>
                          </div>
                          <div className="flex items-center justify-between w-full max-w-xs pt-1 border-t border-slate-100">
                            <span className="font-bold text-slate-900">
                              Vendor Base Total
                            </span>
                            <span className="text-sm font-extrabold text-slate-950 tabular-nums">
                              ₹
                              {draftVendorSubtotal.toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </div>
                        </div>

                        {/* Inline Error Banner if Supabase rejected the stock confirmation */}
                        {stockConfirmError && (
                          <div className="px-4 py-2.5 bg-rose-50 border-t border-rose-200 flex items-start gap-2 text-xs text-rose-800">
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="font-bold">
                                Stock confirmation failed
                              </p>
                              <p className="text-[11px] text-rose-700 break-words">
                                {stockConfirmError}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Bottom Soft Amber Confirmation Bar (BUTTON 1 ONLY — NO AWB / NO GST INVOICE) */}
                        <div className="px-4 py-3 bg-[#FFFBF2] border-t border-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <p className="text-[11.5px] text-slate-600">
                            {isDispatchedOrDone ? (
                              <span>
                                Stock availability is locked because this order is{' '}
                                <strong className="text-slate-800">
                                  {subOrder.cancellationReason || subOrder.status}
                                </strong>
                                .
                              </span>
                            ) : isStep2Unlocked ? (
                              <span>
                                Stock locked — AWB{' '}
                                <strong className="font-mono text-slate-900">
                                  {assignedAwb}
                                </strong>{' '}
                                &amp; GST Tax Invoice{' '}
                                <strong className="font-mono text-slate-900">
                                  {assignedBuyerInv}
                                </strong>{' '}
                                already generated.
                              </span>
                            ) : draftAvailableCount === 0 && itemStates.length > 0 ? (
                              <span className="text-rose-700 font-semibold">
                                All items marked Not Available — confirming will
                                automatically cancel this sub-order as{' '}
                                <strong>Cancelled (Out of Stock)</strong> (0 GST
                                invoice numbers consumed).
                              </span>
                            ) : isStockConfirmed && !hasDraftChanges ? (
                              <span className="text-sky-800 font-semibold">
                                Stock confirmed ✓ — NO AWB or GST Invoice generated
                                yet. Proceed to <strong>Step 2</strong> below to
                                enter boxes &amp; generate AWB + Tax Invoice.
                              </span>
                            ) : (
                              <>
                                Every item is available by default. Switch an item
                                to{' '}
                                <strong className="text-rose-600">
                                  Not Available
                                </strong>{' '}
                                only if out of stock. Confirming stock reserves the
                                order — <strong>NO AWB or GST Invoice</strong> is
                                created until Step 2.
                              </>
                            )}
                          </p>

                          {!isDispatchedOrDone &&
                            !isStep2Unlocked &&
                            onConfirmSubOrderStock && (
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={isConfirmingStock}
                                  onClick={handleConfirmStockClick}
                                  className={`h-9 px-4 rounded-lg text-xs font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
                                    draftAvailableCount === 0 &&
                                    itemStates.length > 0
                                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                      : !isStockConfirmed || hasDraftChanges
                                      ? 'bg-[#E85D1A] hover:bg-[#D45012] text-white shadow-xs'
                                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  } disabled:opacity-60`}
                                >
                                  {isConfirmingStock
                                    ? 'Confirming Stock...'
                                    : draftAvailableCount === 0 &&
                                      itemStates.length > 0
                                    ? 'Cancel Order (Out of Stock)'
                                    : isStockConfirmed && !hasDraftChanges
                                    ? 'Stock Confirmed ✓'
                                    : 'Confirm Stock / Accept Order'}
                                </button>
                              </div>
                            )}
                        </div>
                      </div>

                      {/* ==================== STEP 2: GENERATE AWB & GST TAX INVOICES (BUTTON 2 + UNLOCKED PDFS) ==================== */}
                      <div
                        className={`rounded-xl border p-3.5 space-y-3 ${
                          isStep2Unlocked
                            ? 'bg-white border-slate-200'
                            : isStockConfirmed && !isSubCancelled
                            ? 'bg-sky-50/50 border-sky-200'
                            : 'bg-slate-50/80 border-slate-200/80 opacity-80'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center ${
                                isStep2Unlocked
                                  ? 'bg-emerald-600 text-white'
                                  : isStockConfirmed && !isSubCancelled
                                  ? 'bg-sky-600 text-white'
                                  : 'bg-slate-300 text-slate-600'
                              }`}
                            >
                              2
                            </span>
                            <div>
                              <h4 className="text-xs font-extrabold text-slate-900">
                                Step 2: Generate AWB &amp; GST Tax Invoices
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                {isStep2Unlocked
                                  ? enablePackagingVideo
                                    ? 'Paste the AWB label on the box, put Buyer Tax Invoice inside, and record the packing video before marking Ready for Pickup.'
                                    : 'Paste the AWB Shipping Label on the box & pack Buyer Tax Invoice inside, then mark Ready for Pickup in Step 3 to unlock Pickup Challan.'
                                  : isStockConfirmed && !isSubCancelled
                                  ? 'Pack the confirmed items, enter No. of Boxes & Weight (optional), then click "Generate AWB & Tax Invoice" to issue official GST invoices & unlock PDFs.'
                                  : 'Complete Step 1 (Confirm Stock / Accept Order) first to unlock AWB & Tax Invoice generation.'}
                              </p>
                            </div>
                          </div>
                          {!isStockConfirmed || isSubCancelled ? (
                            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" />
                              Confirm Stock in Step 1 First
                            </span>
                          ) : !isStep2Unlocked ? (
                            <span className="text-[11px] font-bold text-sky-800 bg-sky-100 border border-sky-200 px-2.5 py-1 rounded-lg inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" />
                              PDFs Locked Until AWB Generated
                            </span>
                          ) : (
                            <span className="text-[11px] font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                              AWB: {assignedAwb} · {assignedBuyerInv}
                            </span>
                          )}
                        </div>

                        {/* STAGE 2 ACTION BAR: Packing Inputs + BUTTON 2 (Generate AWB & Tax Invoice) */}
                        {isStockConfirmed && !isSubCancelled && !isStep2Unlocked && (
                          <div className="space-y-2.5">
                            {awbError && (
                              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-800">
                                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                <p className="text-[11px] font-semibold break-words">
                                  {awbError}
                                </p>
                              </div>
                            )}

                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white border border-sky-200 rounded-xl p-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <label className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-9 text-[11px] font-bold text-slate-700">
                                  <Boxes className="w-3.5 h-3.5 text-sky-600" />
                                  <span>No. of Boxes:</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={999}
                                    value={currentBoxesForSub}
                                    onChange={(e) => {
                                      const parsed = Math.max(
                                        1,
                                        Math.min(
                                          999,
                                          parseInt(e.target.value || '1', 10) || 1
                                        )
                                      );
                                      setBoxCountDrafts((prev) => ({
                                        ...prev,
                                        [subOrder.subOrderId]: parsed,
                                      }));
                                    }}
                                    className="w-14 text-center font-mono font-bold text-slate-900 bg-transparent focus:outline-none"
                                  />
                                </label>
                                <label className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-9 text-[11px] font-bold text-slate-700">
                                  <span>Weight (kg):</span>
                                  <input
                                    type="number"
                                    step="0.1"
                                    min={0}
                                    placeholder="Optional"
                                    value={weightDraftVal}
                                    onChange={(e) =>
                                      setWeightDrafts((prev) => ({
                                        ...prev,
                                        [subOrder.subOrderId]: e.target.value,
                                      }))
                                    }
                                    className="w-20 text-center font-mono font-semibold text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-400"
                                  />
                                </label>
                              </div>

                              {onGenerateSubOrderAwb && (
                                <button
                                  type="button"
                                  disabled={isGeneratingAwb || hasDraftChanges}
                                  title={
                                    hasDraftChanges
                                      ? 'Save your updated stock availability in Step 1 first'
                                      : 'Generate AWB & official Buyer + Vendor GST Tax Invoices'
                                  }
                                  onClick={handleGenerateAwbClick}
                                  className="h-9 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-55 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs whitespace-nowrap cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>
                                    {isGeneratingAwb
                                      ? 'Generating AWB & Tax Invoice...'
                                      : 'Generate AWB & Tax Invoice'}
                                  </span>
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-semibold">
                                <Lock className="w-3 h-3 text-slate-400" />
                                AWB Shipping Label PDF
                              </span>
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-semibold">
                                <Lock className="w-3 h-3 text-slate-400" />
                                Buyer Tax Invoice PDF
                              </span>
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-semibold">
                                <Lock className="w-3 h-3 text-slate-400" />
                                Invoice to Vendor PDF
                              </span>
                            </div>
                          </div>
                        )}

                        {isStep2Unlocked && (() => {
                          const currentBoxes = Math.max(
                            1,
                            Math.min(
                              999,
                              Number(
                                boxCountDrafts[subOrder.subOrderId] ??
                                  subOrder.numBoxes ??
                                  1
                              ) || 1
                            )
                          );
                          const effectiveSubOrder: VendorSubOrder = {
                            ...subOrder,
                            numBoxes: currentBoxes,
                          };
                          const persistBoxesIfChanged = async () => {
                            if (
                              onUpdateSubOrderBoxes &&
                              currentBoxes !== (subOrder.numBoxes || 1)
                            ) {
                              try {
                                await onUpdateSubOrderBoxes({
                                  masterOrderId: masterOrder.id,
                                  subOrderId: subOrder.subOrderId,
                                  numBoxes: currentBoxes,
                                });
                              } catch {
                                // Non-fatal; PDF still uses currentBoxes
                              }
                            }
                          };

                          return (
                            <div className="space-y-2.5">
                              {/* Editable Number of Boxes control before Pickup Challan / AWB download */}
                              <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                                <label
                                  htmlFor={`boxes-${subOrder.subOrderId}`}
                                  className="text-[11px] font-bold text-slate-700 inline-flex items-center gap-1.5"
                                >
                                  <Boxes className="w-3.5 h-3.5 text-slate-500" />
                                  <span>No. of Boxes (Printed on Pickup Challan):</span>
                                </label>
                                <input
                                  id={`boxes-${subOrder.subOrderId}`}
                                  type="number"
                                  min={1}
                                  max={999}
                                  value={currentBoxes}
                                  onChange={(e) => {
                                    const parsed = Math.max(
                                      1,
                                      Math.min(
                                        999,
                                        parseInt(e.target.value || '1', 10) || 1
                                      )
                                    );
                                    setBoxCountDrafts((prev) => ({
                                      ...prev,
                                      [subOrder.subOrderId]: parsed,
                                    }));
                                  }}
                                  onBlur={() => {
                                    void persistBoxesIfChanged();
                                  }}
                                  className="w-20 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-slate-900"
                                />
                                {onUpdateSubOrderBoxes &&
                                  currentBoxes !== (subOrder.numBoxes || 1) && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await persistBoxesIfChanged();
                                        onShowToast(
                                          `Saved box count (${currentBoxes}) for ${subOrder.subOrderId}`,
                                          'success'
                                        );
                                      }}
                                      className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                                    >
                                      Save Boxes
                                    </button>
                                  )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await persistBoxesIfChanged();
                                      await generateAwbShippingLabelPDF({
                                        subOrder: effectiveSubOrder,
                                        masterOrder,
                                        settings,
                                        courierPartners: settings.courierPartners,
                                        hideBuyerPhone: true,
                                      });
                                      onShowToast(
                                        `Downloaded AWB Shipping Label PDF (${subOrder.subOrderId})!`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not generate AWB Shipping Label PDF. Please try again.',
                                        'error'
                                      );
                                    }
                                  }}
                                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>AWB Label (PDF)</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setLabelTarget({
                                      subOrder: effectiveSubOrder,
                                      masterOrder,
                                    })
                                  }
                                  className="h-9 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>Preview Label</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={!assignedBuyerInv}
                                  title={
                                    assignedBuyerInv
                                      ? `Download Invoice to Vendor (${assignedVendorInv || assignedBuyerInv})`
                                      : 'Invoice Pending — confirm stock first'
                                  }
                                  onClick={async () => {
                                    if (!assignedBuyerInv) return;
                                    try {
                                      await generateInvoiceToVendorPDF({
                                        subOrder: effectiveSubOrder,
                                        masterOrder,
                                        settings,
                                        vendorGstin: activeVendor.gstin,
                                      });
                                      onShowToast(
                                        `Downloaded Invoice to Vendor PDF (${assignedVendorInv || subOrder.subOrderId})!`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not generate Invoice to Vendor PDF. Please try again.',
                                        'error'
                                      );
                                    }
                                  }}
                                  className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>
                                    {assignedBuyerInv
                                      ? 'Invoice to Vendor (PDF)'
                                      : 'Invoice Pending'}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  disabled={!assignedBuyerInv}
                                  title={
                                    assignedBuyerInv
                                      ? `Download Buyer Tax Invoice (${assignedBuyerInv})`
                                      : 'Invoice Pending — confirm stock first'
                                  }
                                  onClick={async () => {
                                    if (!assignedBuyerInv) return;
                                    try {
                                      const buyerSnap = ensureSubOrderInvoiceSnapshot(
                                        effectiveSubOrder,
                                        masterOrder,
                                        settings,
                                        1
                                      );
                                      await generateInvoicePDF(buyerSnap, undefined, {
                                        hideBuyerPhone: true,
                                      });
                                      onShowToast(
                                        `Downloaded Buyer Tax Invoice PDF (${assignedBuyerInv})!`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not generate Buyer Tax Invoice PDF. Please try again.',
                                        'error'
                                      );
                                    }
                                  }}
                                  className="h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>
                                    {assignedBuyerInv
                                      ? 'Buyer Tax Invoice (PDF)'
                                      : 'Invoice Pending'}
                                  </span>
                                </button>

                                {activeDispatchMode !== 'courier_label' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await generateVendorDispatchSlipPDF({
                                          mode: activeDispatchMode,
                                          subOrder: effectiveSubOrder,
                                          masterOrder,
                                          settings,
                                        });
                                        onShowToast(
                                          `Downloaded ${activeDispatchMeta.slipTitle} (${subOrder.subOrderId})!`,
                                          'success'
                                        );
                                      } catch {
                                        onShowToast(
                                          'Could not generate Dispatch Slip PDF. Please try again.',
                                          'error'
                                        );
                                      }
                                    }}
                                    className="h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>{activeDispatchMeta.slipTitle}</span>
                                  </button>
                                )}

                            <button
                              type="button"
                              onClick={() => {
                                const availList = (subOrder.items || []).filter(
                                  (it) => isOrderItemAvailable(it)
                                );
                                const itemSummary = availList
                                  .map(
                                    (it, idx) =>
                                      `${idx + 1}. ${it.productName} (${it.variantLabel || it.unit}) [HSN: ${(it.hsnCode || it.hsn_code || '').trim() || '-'}] x ${it.qty}`
                                  )
                                  .join('\n');
                                const routingLine =
                                  activeDispatchMode === 'courier_label'
                                    ? `Buyer: ${masterOrder.customerName} (${extractCityStatePincode(masterOrder.customerAddress, masterOrder.customerPincode)}) | Support: ${platformSupportPhone} | Courier: ${subOrder.courierName || subOrder.logisticsPartner || 'Assigned'} | AWB: ${subOrder.awbNumber || subOrder.awbCode || 'Pending'}`
                                    : `Deliver To: ${masterOrder.customerName}, ${masterOrder.customerAddress} | Buyer Contact (Via Platform): ${platformSupportPhone}`;
                                const safeMsg = [
                                  `📦 *DISPATCH ORDER — ${subOrder.subOrderId}*`,
                                  `*Mode:* ${activeDispatchMeta.shortLabel}`,
                                  routingLine,
                                  `----------------`,
                                  itemSummary,
                                ].join('\n');
                                openExternalSafe(
                                  buildWhatsAppUrl(
                                    activeVendor.whatsappNumber ||
                                      activeVendor.phone,
                                    safeMsg
                                  )
                                );
                              }}
                              className="h-9 px-3 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5" />
                              <span>WhatsApp Summary</span>
                            </button>
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* ==================== STEP 3: UPLOAD PACKAGING VIDEO (FEATURE-FLAGGED — HIDDEN WHEN ON HOLD) ==================== */}
                      {enablePackagingVideo && (
                      <div
                        className={`rounded-xl border p-3.5 space-y-3 ${
                          isStep3Unlocked
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-slate-50/60 border-slate-200/70 opacity-75'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <span
                              className={`w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5 ${
                                hasPackingVideo
                                  ? 'bg-emerald-600 text-white'
                                  : isStep3Unlocked
                                  ? 'bg-[#E85D1A] text-white'
                                  : 'bg-slate-300 text-slate-600'
                              }`}
                            >
                              3
                            </span>
                            <div>
                              <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                                <FileVideo className="w-4 h-4 text-[#E85D1A]" />
                                <span>
                                  Step 3: Upload Packaging Video with Pasted Shipping
                                  Label (Max {MAX_PACKING_VIDEO_MB} MB)
                                </span>
                              </h4>
                              <p className="text-[11px] text-slate-600 mt-0.5">
                                Strictly after pasting Step 2&apos;s shipping label on
                                the parcel: record a 30–45 sec 720p video showing the
                                confirmed items and the sealed box with the label
                                clearly visible.
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isStep3Unlocked ? (
                              <label
                                className={`h-9 px-3.5 rounded-lg bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs ${
                                  uploadProgress !== undefined
                                    ? 'opacity-60 pointer-events-none'
                                    : ''
                                }`}
                              >
                                <Upload className="w-3.5 h-3.5" />
                                <span>
                                  {uploadProgress !== undefined
                                    ? `Uploading ${uploadProgress}%...`
                                    : subOrder.packingVideoUrl
                                    ? 'Re-Upload Packing Video'
                                    : 'Record / Upload Packing Video'}
                                </span>
                                <input
                                  type="file"
                                  accept="video/*"
                                  capture="environment"
                                  disabled={uploadProgress !== undefined}
                                  onChange={(e) =>
                                    handlePackingVideoFileChange(
                                      masterOrder.id,
                                      subOrder.subOrderId,
                                      e
                                    )
                                  }
                                  className="hidden"
                                />
                              </label>
                            ) : (
                              <span className="h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-slate-500 text-[11px] font-bold inline-flex items-center gap-1.5">
                                <Lock className="w-3.5 h-3.5 text-amber-600" />
                                <span>Unlock After Step 1 &amp; 2</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Real-time Upload Progress Bar (0% -> 100%) */}
                        {uploadProgress !== undefined && (
                          <div className="bg-white border border-orange-200 rounded-xl p-3 space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                              <span>Uploading packing video...</span>
                              <span className="text-[#E85D1A] tabular-nums">
                                {uploadProgress}%
                              </span>
                            </div>
                            <div className="w-full h-2.5 rounded-full bg-orange-100 overflow-hidden">
                              <div
                                className="h-full bg-[#E85D1A] transition-all duration-200"
                                style={{ width: `${uploadProgress}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {/* Auto-Cleaned After Retention Period Message */}
                        {subOrder.videoAutoCleaned && !subOrder.packingVideoUrl && (
                          <div className="bg-neutral-100 border border-neutral-200 rounded-xl p-3 text-xs font-semibold text-neutral-600 flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-neutral-500 shrink-0" />
                            <span>
                              Packing video auto-cleaned after retention period
                            </span>
                          </div>
                        )}

                        {/* Video Preview Player */}
                        {subOrder.packingVideoUrl && (
                          <div className="bg-black rounded-xl overflow-hidden border border-slate-800">
                            <video
                              src={subOrder.packingVideoUrl}
                              controls
                              playsInline
                              className="w-full max-h-52 object-contain bg-black"
                            />
                            <div className="px-3 py-1.5 bg-slate-900 text-slate-200 text-[11px] flex items-center justify-between">
                              <span className="truncate">
                                Packing Video Proof Saved (Box + Label Verified)
                              </span>
                              <span className="text-emerald-400 font-bold shrink-0">
                                {subOrder.status}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                      )}

                      {/* ==================== FINAL STEP: READY FOR PICKUP / GENERATE PICKUP CHALLAN & HANDOVER ==================== */}
                      {onUpdateSubOrderStatus && (
                        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 ${
                                isPickupChallanUnlocked
                                  ? 'bg-emerald-600 text-white'
                                  : isStep4Unlocked
                                  ? 'bg-[#E85D1A] text-white'
                                  : 'bg-slate-300 text-slate-600'
                              }`}
                            >
                              {enablePackagingVideo ? 4 : 3}
                            </span>
                            <div>
                              <h4 className="text-xs font-extrabold text-slate-900">
                                Step {enablePackagingVideo ? 4 : 3}: Ready for
                                Pickup &amp; Pickup Challan
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                {isSubCancelled
                                  ? 'Order cancelled — pickup actions disabled.'
                                  : isPickupChallanUnlocked
                                  ? 'Pickup Challan is unlocked! Hand over parcel to courier executive and get it signed.'
                                  : isStep4Unlocked
                                  ? 'Click "Ready for Pickup / Generate Pickup Challan" once packed to unlock the Pickup Challan PDF.'
                                  : enablePackagingVideo
                                  ? 'Upload the packing video in Step 3 to unlock Pickup Challan.'
                                  : 'Generate AWB & Tax Invoice in Step 2 to unlock Pickup Challan.'}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {isStep4Unlocked && !isSubCancelled && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await onUpdateSubOrderStatus(
                                        masterOrder.id,
                                        subOrder.subOrderId,
                                        'Ready for Dispatch'
                                      );
                                      onShowToast(
                                        `Sub-Order ${subOrder.subOrderId} marked Ready for Pickup — Pickup Challan unlocked!`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not update sub-order status. Please try again.',
                                        'error'
                                      );
                                    }
                                  }}
                                  className={`h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                                    subOrder.status === 'Ready for Dispatch' ||
                                    String(subOrder.status) === 'Ready for Pickup'
                                      ? 'bg-amber-600 text-white'
                                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                                  }`}
                                >
                                  <Package className="w-3.5 h-3.5" />
                                  <span>
                                    {isPickupChallanUnlocked
                                      ? 'Ready for Pickup ✓'
                                      : 'Ready for Pickup / Generate Pickup Challan'}
                                  </span>
                                </button>

                                {isPickupChallanUnlocked ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        if (
                                          onUpdateSubOrderBoxes &&
                                          currentBoxesForSub !==
                                            (subOrder.numBoxes || 1)
                                        ) {
                                          try {
                                            await onUpdateSubOrderBoxes({
                                              masterOrderId: masterOrder.id,
                                              subOrderId: subOrder.subOrderId,
                                              numBoxes: currentBoxesForSub,
                                            });
                                          } catch {
                                            // Non-fatal
                                          }
                                        }
                                        await generatePickupChallanPDF({
                                          subOrder: {
                                            ...subOrder,
                                            numBoxes: currentBoxesForSub,
                                          },
                                          masterOrder,
                                          settings,
                                          courierPartners:
                                            settings.courierPartners,
                                          mode: activeDispatchMode,
                                          numBoxes: currentBoxesForSub,
                                          priceMode: 'selling',
                                          hideBuyerPhone: true,
                                        });
                                        onShowToast(
                                          `Downloaded Pickup Challan PDF (${currentBoxesForSub} box${currentBoxesForSub > 1 ? 'es' : ''})!`,
                                          'success'
                                        );
                                      } catch {
                                        onShowToast(
                                          'Could not generate Pickup Challan PDF. Please try again.',
                                          'error'
                                        );
                                      }
                                    }}
                                    className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5 text-amber-400" />
                                    <span>Pickup Challan (PDF)</span>
                                  </button>
                                ) : (
                                  <span className="h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-slate-500 text-[11px] font-bold inline-flex items-center gap-1.5">
                                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                                    <span>Pickup Challan Locked</span>
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await onUpdateSubOrderStatus(
                                        masterOrder.id,
                                        subOrder.subOrderId,
                                        'In Transit'
                                      );
                                      onShowToast(
                                        `Sub-Order ${subOrder.subOrderId} marked Dispatched (In Transit)!`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not update sub-order status. Please try again.',
                                        'error'
                                      );
                                    }
                                  }}
                                  className={`h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                                    subOrder.status === 'In Transit'
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                                  }`}
                                >
                                  <Truck className="w-3.5 h-3.5" />
                                  <span>Mark Dispatched</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await onUpdateSubOrderStatus(
                                        masterOrder.id,
                                        subOrder.subOrderId,
                                        'Delivered'
                                      );
                                      onShowToast(
                                        `Sub-Order ${subOrder.subOrderId} marked Delivered!`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not update sub-order status. Please try again.',
                                        'error'
                                      );
                                    }
                                  }}
                                  className={`h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                                    subOrder.status === 'Delivered'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  }`}
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Mark Delivered</span>
                                </button>
                              </>
                            )}

                            {!isSubCancelled && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRtoReasonPreset(RTO_REASON_PRESETS[0]);
                                  setRtoCustomReason(subOrder.rtoReason || '');
                                  setRtoTarget({
                                    masterOrderId: masterOrder.id,
                                    subOrderId: subOrder.subOrderId,
                                    nextStatus:
                                      subOrder.status === 'RTO Initiated'
                                        ? 'RTO Received'
                                        : subOrder.status === 'RTO Received'
                                        ? 'RTO Delivered'
                                        : subOrder.status === 'RTO Delivered'
                                        ? 'RTO Delivered'
                                        : 'RTO Initiated',
                                  });
                                }}
                                className={`h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                                  subIsRto
                                    ? 'bg-orange-600 text-white hover:bg-orange-700'
                                    : 'bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100'
                                }`}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>
                                  {subOrder.status === 'RTO Initiated'
                                    ? 'Mark RTO Received'
                                    : subOrder.status === 'RTO Received'
                                    ? 'Mark RTO Delivered'
                                    : isRtoDeliveredStatus(subOrder.status)
                                    ? 'Update RTO Reason'
                                    : 'Mark RTO Initiated'}
                                </span>
                              </button>
                            )}

                            {(isRtoDeliveredStatus(subOrder.status) ||
                              subOrder.status === 'Cancelled') &&
                              subOrder.debitNoteNumber && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await generateRtoDebitNotePDF({
                                        subOrder,
                                        masterOrder,
                                        settings,
                                        vendorGstin: activeVendor.gstin,
                                      });
                                      onShowToast(
                                        `Downloaded Credit Note PDF (${subOrder.debitNoteNumber})!`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not generate Credit Note PDF. Please try again.',
                                        'error'
                                      );
                                    }
                                  }}
                                  className="h-9 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Download Credit Note (PDF)</span>
                                </button>
                              )}

                            {(subOrder.status === 'RTO Received' ||
                              isRtoDeliveredStatus(subOrder.status)) &&
                              onRestockSubOrder && (
                                <button
                                  type="button"
                                  disabled={
                                    Boolean(subOrder.isRestocked) ||
                                    restockingSubId === subOrder.subOrderId
                                  }
                                  onClick={async () => {
                                    setRestockingSubId(subOrder.subOrderId);
                                    try {
                                      const res = await onRestockSubOrder(
                                        masterOrder.id,
                                        subOrder.subOrderId
                                      );
                                      onShowToast(
                                        res.alreadyRestocked
                                          ? `Sub-Order ${subOrder.subOrderId} already restocked.`
                                          : `Restocked ${res.restockedUnits} returned unit(s) into your stock!`,
                                        'success'
                                      );
                                    } catch {
                                      onShowToast(
                                        'Could not restock returned inventory.',
                                        'error'
                                      );
                                    } finally {
                                      setRestockingSubId(null);
                                    }
                                  }}
                                  className={`h-9 px-3 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 ${
                                    subOrder.isRestocked
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                      : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                                  }`}
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>
                                    {subOrder.isRestocked
                                      ? 'Inventory Restocked ✓'
                                      : restockingSubId === subOrder.subOrderId
                                      ? 'Restocking...'
                                      : 'Restock Inventory'}
                                  </span>
                                </button>
                              )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              );
            })()}
          </div>
        )}

        {/* ==================== TAB 2A: DATE-WISE BILLS & INVOICES ==================== */}
        {activeTab === 'bills' && (
          <BillsInvoicesTab
            mode="vendor"
            activeVendor={activeVendor}
            orders={orders}
            products={products}
            settings={settings}
            onShowToast={onShowToast}
          />
        )}

        {/* ==================== TAB 2B: PAYOUTS & SETTLEMENTS (STRICTLY VENDOR TP) ==================== */}
        {activeTab === 'earnings' && (
          <VendorEarningsTab
            activeVendor={activeVendor}
            orders={orders}
            products={products}
            payouts={payouts}
            settings={settings}
            onShowToast={onShowToast}
          />
        )}

        {/* ==================== TAB 3: MY PRODUCTS & DYNAMIC VARIANT MANAGER ==================== */}
        {activeTab === 'products' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search your products & variants..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl bg-white border border-neutral-200 text-xs focus:outline-none focus:border-[#E85D1A]"
                />
              </div>
              <button
                type="button"
                onClick={openAddProduct}
                className="h-10 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product with Variants</span>
              </button>
            </div>

            {filteredMyProducts.length === 0 ? (
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-10 text-center">
                <Package className="w-10 h-10 text-neutral-300 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-neutral-900">
                  No products available yet
                </h3>
                <p className="mt-1 text-xs text-neutral-500">
                  Add your hardware items and multiple size/pack variants under{' '}
                  <strong>
                    [{activeVendor.vendorCode}] {activeVendor.shopName}
                  </strong>
                  .
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredMyProducts.map((product) => (
                  <div
                    key={product.id}
                    className="bg-white border border-neutral-200/80 rounded-2xl p-3.5 flex gap-3.5"
                  >
                    <div className="w-16 h-16 rounded-xl bg-neutral-100 p-1.5 shrink-0">
                      <ProductImage
                        imageUrl={product.imageUrl}
                        artworkKey={product.artworkKey}
                        alt={product.name}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xs sm:text-sm font-bold text-neutral-900 line-clamp-1">
                          {product.name}
                        </h3>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                            product.approvalStatus === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : product.approvalStatus === 'rejected'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {product.approvalStatus === 'approved'
                            ? 'Approved & Live'
                            : product.approvalStatus === 'rejected'
                            ? 'Rejected'
                            : 'Pending Approval'}
                        </span>
                      </div>

                      <p className="text-xs font-extrabold text-[#E85D1A] tabular-nums">
                        TP (incl. GST): ₹{product.vendorPrice ?? product.price}{' '}
                        <span className="text-neutral-500 font-normal">
                          · GST {product.gstPercent ?? 18}% · HSN:{' '}
                          {product.hsnCode || '—'} · Stock: {product.stock}
                        </span>
                      </p>

                      {product.approvalStatus === 'rejected' &&
                        product.rejectionReason && (
                          <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1">
                            Admin Note: {product.rejectionReason}
                          </p>
                        )}

                      {product.variants && product.variants.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {product.variants.slice(0, 3).map((v) => (
                            <span
                              key={v.id}
                              className="text-[10px] px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 font-medium"
                            >
                              {v.label}: ₹{v.vendorPrice ?? v.price} ({v.stock})
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            if (product.vendorId !== activeVendor.id) return;
                            try {
                              const nextActive = !product.isActive;
                              await onUpdateProduct(product.id, {
                                isActive: nextActive,
                                inStock: nextActive && product.stock > 0,
                              });
                              onShowToast(
                                nextActive
                                  ? 'Product set Active'
                                  : 'Product marked Inactive',
                                'info'
                              );
                            } catch {
                              onShowToast(
                                'Could not update product status. Please try again.',
                                'error'
                              );
                            }
                          }}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold ${
                            product.isActive && product.inStock
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-neutral-100 text-neutral-600'
                          }`}
                        >
                          {product.isActive && product.inStock
                            ? 'Active · In Stock'
                            : 'Inactive / OOS'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditProduct(product)}
                          className="h-7 px-2.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-[11px] font-semibold flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit &amp; Variants</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(product)}
                          className="h-7 px-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold"
                          aria-label="Delete product"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3B: QUICK INLINE STOCK MANAGEMENT (OWN PRODUCTS) ==================== */}
        {activeTab === 'stock' && (
          <QuickStockManagementTab
            isSuperAdmin={false}
            products={myProducts}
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
        )}

        {/* ==================== TAB 3C: PRODUCT ANALYTICS DASHBOARD (OWN PRODUCTS) ==================== */}
        {activeTab === 'analytics' && (
          <ProductAnalyticsTab
            isSuperAdmin={false}
            products={myProducts}
            orders={orders}
          />
        )}

        {/* ==================== TAB 4: VENDOR PROFILE & WHATSAPP ALERT NUMBER ==================== */}
        {activeTab === 'profile' && (
          <div className="max-w-xl bg-white border border-neutral-200/80 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-neutral-950">
                  Vendor Profile &amp; WhatsApp Alert Setup
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Keep your Pickup Address, Pincode, GSTIN, and WhatsApp Alert
                  Number up to date for sub-order alerts and shipping labels.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono text-xs font-black">
                {activeVendor.vendorCode}
              </span>
            </div>

            <form onSubmit={handleSaveVendorProfile} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Shop / Business Name
                  </label>
                  <input
                    type="text"
                    required
                    value={profShopName}
                    onChange={(e) => setProfShopName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Owner Name
                  </label>
                  <input
                    type="text"
                    required
                    value={profOwnerName}
                    onChange={(e) => setProfOwnerName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    WhatsApp Alert Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={profWhatsapp}
                    onChange={(e) => setProfWhatsapp(e.target.value)}
                    placeholder="919811223344"
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Pickup Pincode
                  </label>
                  <input
                    type="text"
                    required
                    value={profPincode}
                    onChange={(e) => setProfPincode(e.target.value)}
                    placeholder="203207"
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Vendor GSTIN (Optional)
                  </label>
                  <input
                    type="text"
                    value={profGstin}
                    onChange={(e) => setProfGstin(e.target.value.toUpperCase())}
                    placeholder="09AABCU9603R1ZM"
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Pickup Warehouse / Shop Address
                </label>
                <input
                  type="text"
                  required
                  value={profAddress}
                  onChange={(e) => setProfAddress(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                />
              </div>

              {/* Bank Account Details (For Payouts & Settlements) */}
              <div className="pt-3 mt-1 border-t border-neutral-200/80 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200/80 flex items-center justify-center shrink-0">
                    <Landmark className="w-3.5 h-3.5 text-emerald-700" />
                  </div>
                  <div>
                    <h3 className="text-xs font-extrabold text-neutral-900">
                      Bank Account Details (For Payouts &amp; Settlements)
                    </h3>
                    <p className="text-[11px] text-neutral-500">
                      Used by Hardware House to settle your vendor payouts directly.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Account Holder Name
                    </label>
                    <input
                      type="text"
                      value={profBankHolder}
                      onChange={(e) => setProfBankHolder(e.target.value)}
                      placeholder="e.g. Agrawal Industries"
                      className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Bank Name
                    </label>
                    <input
                      type="text"
                      value={profBankName}
                      onChange={(e) => setProfBankName(e.target.value)}
                      placeholder="e.g. HDFC Bank / State Bank of India"
                      className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Account Number
                    </label>
                    <input
                      type="text"
                      value={profBankAccountNumber}
                      onChange={(e) => setProfBankAccountNumber(e.target.value)}
                      placeholder="Enter bank account number"
                      className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      IFSC Code
                    </label>
                    <input
                      type="text"
                      value={profBankIfsc}
                      onChange={(e) =>
                        setProfBankIfsc(e.target.value.toUpperCase())
                      }
                      placeholder="e.g. HDFC0001234"
                      className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-mono uppercase"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Branch Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={profBankBranch}
                      onChange={(e) => setProfBankBranch(e.target.value)}
                      placeholder="e.g. Aligarh Main Branch"
                      className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      UPI ID (Optional)
                    </label>
                    <input
                      type="text"
                      value={profBankUpiId}
                      onChange={(e) => setProfBankUpiId(e.target.value)}
                      placeholder="e.g. shopname@okaxis"
                      className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-extrabold shadow-sm"
              >
                Save Vendor Profile &amp; WhatsApp Alert Number
              </button>
            </form>

            <div className="pt-2 border-t border-neutral-100 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() =>
                  openExternalSafe(
                    buildWhatsAppUrl(
                      settings.whatsappNumber,
                      `Hello ${settings.storeName} Super Admin, I am [${activeVendor.vendorCode}] ${activeVendor.shopName}.`
                    )
                  )
                }
                className="flex-1 h-10 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <WhatsAppIcon className="w-4 h-4" />
                <span>WhatsApp Super Admin</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openExternalSafe(buildTelUrl(settings.whatsappNumber))
                }
                className="flex-1 h-10 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Call Admin ({settings.displayPhone})</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* ==================== ADD / EDIT PRODUCT WITH DYNAMIC MULTI-VARIANTS MODAL ==================== */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-2xl bg-white rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl animate-scale-in">
            <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-bold text-neutral-950">
                  {editingProduct
                    ? 'Edit Product & Dynamic Variants'
                    : 'Add New B2B Product & Variants'}
                </h2>
                <p className="text-[11px] text-neutral-500">
                  Vendor:{' '}
                  <strong>
                    [{activeVendor.vendorCode}] {activeVendor.shopName}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-neutral-100 text-neutral-600 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveOwnProduct}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Product Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={pTitle}
                    onChange={(e) => setPTitle(e.target.value)}
                    placeholder="e.g. Zinctek High-Grip Drywall Screw"
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs focus:outline-none focus:border-[#E85D1A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Min Order Qty (MOQ)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={pMoq}
                    onChange={(e) => setPMoq(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Category
                  </label>
                  <select
                    value={pCategory}
                    onChange={(e) => {
                      setPCategory(e.target.value);
                      const c = categories.find((x) => x.id === e.target.value);
                      if (c?.subCategories[0])
                        setPSubCategory(c.subCategories[0]);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Sub-Category
                  </label>
                  <input
                    type="text"
                    value={pSubCategory}
                    onChange={(e) => setPSubCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    HSN Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={pHsnCode}
                    onChange={(e) => setPHsnCode(e.target.value.toUpperCase())}
                    placeholder="e.g. 83013000"
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    GST % *
                  </label>
                  <select
                    value={pGstPercent}
                    onChange={(e) => setPGstPercent(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-bold bg-white"
                  >
                    <option value="0">0% GST</option>
                    <option value="5">5% GST</option>
                    <option value="12">12% GST</option>
                    <option value="18">18% GST</option>
                    <option value="28">28% GST</option>
                  </select>
                </div>
              </div>

              {/* Dynamic Multi-Variants Editor */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-extrabold text-slate-900">
                      Dynamic Size / Brand / Pack Variants ({pVariants.length})
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Add multiple sizes (e.g. 1 inch, 2 inch, 4 inch) with distinct
                      B2B prices &amp; stock.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddVariantRow}
                    className="h-8 px-3 rounded-lg bg-[#E85D1A] text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Variant</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {pVariants.map((v, idx) => (
                    <div
                      key={v.id}
                      className="bg-white border border-slate-200 rounded-xl p-2.5 grid grid-cols-2 sm:grid-cols-6 gap-2 items-end"
                    >
                      <div className="col-span-2 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-600">
                          Size / Variant Label *
                        </label>
                        <input
                          type="text"
                          required
                          value={v.label}
                          onChange={(e) =>
                            handleUpdateVariantRow(idx, {
                              label: e.target.value,
                              unit: e.target.value,
                            })
                          }
                          placeholder="e.g. 25x3.5mm (1000 Pcs)"
                          className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600">
                          Brand
                        </label>
                        <input
                          type="text"
                          value={v.brand}
                          onChange={(e) =>
                            handleUpdateVariantRow(idx, {
                              brand: e.target.value,
                            })
                          }
                          className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600">
                          TP (incl. GST) (₹) *
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={v.vendorPrice ?? v.price}
                          onChange={(e) =>
                            handleUpdateVariantRow(idx, {
                              vendorPrice: Number(e.target.value),
                            })
                          }
                          className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600">
                          Stock
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={v.stock}
                          onChange={(e) =>
                            handleUpdateVariantRow(idx, {
                              stock: Number(e.target.value),
                            })
                          }
                          className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="flex-1">
                          <label className="block text-[10px] font-bold text-slate-600">
                            SKU
                          </label>
                          <input
                            type="text"
                            value={v.sku}
                            onChange={(e) =>
                              handleUpdateVariantRow(idx, {
                                sku: e.target.value,
                              })
                            }
                            placeholder="Auto-SKU"
                            className="w-full h-8 px-2 rounded-lg border border-slate-200 text-[10px] font-mono"
                          />
                        </div>
                        {pVariants.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveVariantRow(idx)}
                            className="h-8 w-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 mt-3.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Multiple Product Photos (Up to 6 Images) */}
              <div className="space-y-2.5">
                <MultiImageUploader
                  images={pImages}
                  onChange={setPImages}
                  maxImages={6}
                  variant="light"
                  onNotify={onShowToast}
                />
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-neutral-600">
                    Fallback Icon (when no photo):
                  </span>
                  <select
                    value={pArtworkKey}
                    onChange={(e) =>
                      setPArtworkKey(e.target.value as ArtworkKey)
                    }
                    className="h-8 px-2.5 rounded-lg bg-white border border-neutral-300 text-[11px]"
                  >
                    {ARTWORK_OPTIONS.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={pDescription}
                  onChange={(e) => setPDescription(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-neutral-200 text-xs resize-none"
                />
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] font-semibold text-amber-900">
                New listings and TP price changes are sent to Super Admin Approval before going live on the Customer Storefront.
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="h-10 px-4 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="h-10 px-5 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] disabled:opacity-60 text-white text-xs font-bold"
                >
                  {isSavingProduct
                    ? 'Submitting...'
                    : editingProduct
                    ? 'Save & Submit'
                    : 'Submit for Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM DELETE OWN PRODUCT MODAL ==================== */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-neutral-200 rounded-2xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-neutral-950">
              Delete Product?
            </h3>
            <p className="text-xs text-neutral-600">
              Are you sure you want to delete{' '}
              <strong className="text-neutral-900">{confirmDelete.name}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="h-9 px-3.5 rounded-lg border border-neutral-200 text-xs font-semibold text-neutral-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    if (confirmDelete.vendorId === activeVendor.id) {
                      await onDeleteProduct(confirmDelete.id);
                      onShowToast('Product deleted', 'info');
                    }
                    setConfirmDelete(null);
                  } catch {
                    onShowToast('Could not delete product. Please try again.', 'error');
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

      {/* ==================== MODE-ENFORCED DISPATCH / SHIPPING LABEL MODAL ==================== */}
      {labelTarget && (
        <ShippingLabelModal
          subOrder={labelTarget.subOrder}
          masterOrder={labelTarget.masterOrder}
          settings={settings}
          dispatchMode={activeDispatchMode}
          isSuperAdmin={false}
          onClose={() => setLabelTarget(null)}
        />
      )}

      {/* ==================== VENDOR RTO STATUS & REASON MODAL ==================== */}
      {rtoTarget && onUpdateSubOrderStatus && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-orange-200 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-orange-600" />
                  <span>Update RTO Status · {rtoTarget.subOrderId}</span>
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Original Vendor Bill stays intact; a separate GST Credit Note
                  is auto-generated on RTO Delivered.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRtoTarget(null)}
                className="w-8 h-8 rounded-lg bg-neutral-100 text-neutral-500 hover:text-neutral-900 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const finalReason =
                  rtoReasonPreset === 'Other'
                    ? rtoCustomReason.trim() || 'Other'
                    : rtoCustomReason.trim()
                    ? `${rtoReasonPreset} — ${rtoCustomReason.trim()}`
                    : rtoReasonPreset;
                try {
                  await onUpdateSubOrderStatus(
                    rtoTarget.masterOrderId,
                    rtoTarget.subOrderId,
                    rtoTarget.nextStatus,
                    finalReason
                  );
                  onShowToast(
                    `Sub-Order ${rtoTarget.subOrderId} marked ${rtoTarget.nextStatus}`,
                    'success'
                  );
                  setRtoTarget(null);
                  setRtoCustomReason('');
                } catch {
                  onShowToast('Could not update RTO status.', 'error');
                }
              }}
              className="p-5 space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  RTO Status
                </label>
                <select
                  value={rtoTarget.nextStatus}
                  onChange={(e) =>
                    setRtoTarget((prev) =>
                      prev
                        ? {
                            ...prev,
                            nextStatus: e.target.value as SubOrderStatus,
                          }
                        : null
                    )
                  }
                  className="w-full h-10 px-3 rounded-xl border border-neutral-300 text-xs font-bold text-slate-900"
                >
                  <option value="RTO Initiated">RTO Initiated</option>
                  <option value="RTO Received">RTO Received</option>
                  <option value="RTO Delivered">
                    RTO Delivered (Return Delivered)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  RTO Reason
                </label>
                <select
                  value={rtoReasonPreset}
                  onChange={(e) => setRtoReasonPreset(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-neutral-300 text-xs text-slate-900"
                >
                  {RTO_REASON_PRESETS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Additional Note (Optional)
                </label>
                <input
                  type="text"
                  value={rtoCustomReason}
                  onChange={(e) => setRtoCustomReason(e.target.value)}
                  placeholder="Optional courier note..."
                  className="w-full h-10 px-3 rounded-xl border border-neutral-300 text-xs text-slate-900"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRtoTarget(null)}
                  className="h-9 px-4 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-xs font-extrabold text-white"
                >
                  Confirm {rtoTarget.nextStatus}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== HOW SELLER RATINGS & PHASES WORK MODAL ==================== */}
      {ratingsInfoOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  How Seller Phases &amp; Ratings Work
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Hardware House B2B Supplier Tier Progression
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRatingsInfoOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-600">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    Phase 1 · Onboarding Supplier
                  </span>
                  {vendorStats.sellerPhase === 1 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-700">
                      Current
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  0–4 delivered B2B sub-orders. Mandatory packing video review
                  before shipping label unlock.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-[#EEF2FF] border border-[#E0E7FF] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-indigo-950">
                    Phase 2 · Verified B2B Partner
                  </span>
                  {vendorStats.sellerPhase === 2 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-600 text-white">
                      Current
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-indigo-800/80">
                  5–24 delivered orders or active catalog with consistent stock
                  availability and fast packing video uploads.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-950">
                    Phase 3 · Priority Hub Supplier
                  </span>
                  {vendorStats.sellerPhase === 3 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-600 text-white">
                      Current
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-emerald-800/80">
                  25+ delivered sub-orders with ≤ 15% RTO/cancellation rate.
                  Priority payout settlement and featured catalog placement.
                </p>
              </div>

              <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100">
                <span>
                  Your Delivered Orders:{' '}
                  <strong className="text-slate-800 tabular-nums">
                    {vendorStats.deliveredCount}
                  </strong>
                </span>
                <span>
                  RTO / Cancel Rate:{' '}
                  <strong className="text-slate-800 tabular-nums">
                    {vendorStats.issueRate}%
                  </strong>
                </span>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setRatingsInfoOpen(false)}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Invoice Vendor Cancel / Reject Order Modal (Zero GST Invoice / Zero Payout) */}
      {vendorCancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 bg-rose-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="text-sm font-extrabold">
                  Cancel / Reject Un-Invoiced Order
                </span>
              </div>
              <button
                type="button"
                disabled={vendorCancelSubmitting}
                onClick={() => setVendorCancelTarget(null)}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-left">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs">
                <p className="font-mono font-bold text-slate-900">
                  Sub-Order: {vendorCancelTarget.subOrderId}
                </p>
                <p className="text-[11px] text-slate-600 mt-1">
                  This order has not been invoiced yet. Cancelling marks it as{' '}
                  <strong>Cancelled</strong> with ₹0 invoice and ₹0 payout.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">
                  Cancellation Reason
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Out of Stock',
                    'Damaged / Defective Stock',
                    'Unable to Dispatch',
                    'Pricing / Packaging Issue',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={vendorCancelSubmitting}
                      onClick={() => setVendorCancelReason(preset)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        vendorCancelReason === preset
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={vendorCancelReason}
                  disabled={vendorCancelSubmitting}
                  onChange={(e) => setVendorCancelReason(e.target.value)}
                  placeholder="Enter reason (e.g. Out of Stock)..."
                  maxLength={140}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={vendorCancelSubmitting}
                  onClick={() => setVendorCancelTarget(null)}
                  className="h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Keep Order
                </button>
                <button
                  type="button"
                  disabled={vendorCancelSubmitting || !onUpdateSubOrderStatus}
                  onClick={async () => {
                    if (!vendorCancelTarget || !onUpdateSubOrderStatus) return;
                    setVendorCancelSubmitting(true);
                    try {
                      const cleanReason =
                        vendorCancelReason.trim() || 'Cancelled by Seller (Out of Stock)';
                      await onUpdateSubOrderStatus(
                        vendorCancelTarget.masterOrderId,
                        vendorCancelTarget.subOrderId,
                        'Cancelled',
                        cleanReason
                      );
                      setLocalConfirmedSubOrders((prev) => ({
                        ...prev,
                        [vendorCancelTarget.subOrderId]: {
                          status: 'Cancelled',
                          cancellationReason: cleanReason,
                          vendorNetPayout: 0,
                        },
                      }));
                      onShowToast(
                        `Order ${vendorCancelTarget.subOrderId} marked Cancelled (₹0 invoice / ₹0 payout).`,
                        'info'
                      );
                      setVendorCancelTarget(null);
                    } catch (err) {
                      onShowToast(
                        err instanceof Error
                          ? err.message
                          : 'Could not cancel this order. Please try again.',
                        'error'
                      );
                    } finally {
                      setVendorCancelSubmitting(false);
                    }
                  }}
                  className="h-10 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
                >
                  {vendorCancelSubmitting ? 'Cancelling...' : 'Confirm Cancel'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
