import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeIndianRupee,
  BellRing,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileVideo,
  LayoutDashboard,
  Lock,
  LogOut,
  Package,
  PhoneCall,
  Plus,
  Printer,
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
  Order,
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

type VendorTab = 'overview' | 'orders' | 'earnings' | 'products' | 'profile';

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
  onUpdateVendorOrderStatus: (
    order: Order,
    vendorId: string,
    status: VendorItemStatus
  ) => Promise<void>;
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
  const [orderListFilter, setOrderListFilter] = useState<'all' | 'rto'>('all');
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

  // Video upload progress by subOrderId
  const [videoUploadingMap, setVideoUploadingMap] = useState<
    Record<string, number | undefined>
  >({});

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

  useEffect(() => {
    if (activeVendor) {
      setProfShopName(activeVendor.shopName || '');
      setProfOwnerName(activeVendor.ownerName || '');
      setProfAddress(activeVendor.address || activeVendor.city || '');
      setProfPincode(activeVendor.pickupPincode || '203207');
      setProfWhatsapp(activeVendor.whatsappNumber || activeVendor.phone || '');
      setProfGstin(activeVendor.gstin || '');
      identifyVendorPushUser(activeVendor.vendorCode);
    }
  }, [activeVendor]);

  // Immediately enforce suspension if Super Admin blocks vendor while signed in
  useEffect(() => {
    if (!loggedInVendorId) return;
    if (vendors.length === 0) return;
    const found = vendors.find(
      (v) => v.vendorId === loggedInVendorId || v.id === loggedInVendorId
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
        p.name.toLowerCase().includes(q) ||
        p.subCategory.toLowerCase().includes(q)
    );
  }, [myProducts, productSearch]);

  // Strictly isolated Vendor Sub-Orders belonging ONLY to this vendor
  const mySubOrders = useMemo(() => {
    if (!activeVendor) return [];
    const results: Array<{
      masterOrder: Order;
      subOrder: VendorSubOrder;
    }> = [];

    orders.forEach((order) => {
      const subList = order.subOrders || [];
      subList.forEach((sub) => {
        if (
          sub.vendorId === activeVendor.id ||
          sub.vendorId === activeVendor.vendorId ||
          sub.vendorCode === activeVendor.vendorCode
        ) {
          results.push({ masterOrder: order, subOrder: sub });
        }
      });
    });

    return results;
  }, [orders, activeVendor]);

  const vendorStats = useMemo(() => {
    const lowOrOutOfStock = myProducts.filter(
      (p) => !p.inStock || p.stock <= 5
    ).length;
    const totalSales = mySubOrders.reduce((sum, entry) => {
      if (entry.masterOrder.orderStatus === 'Cancelled') return sum;
      return sum + entry.subOrder.subtotal;
    }, 0);
    const pendingVideoCount = mySubOrders.filter(
      (e) =>
        e.subOrder.status === 'New Order' ||
        e.subOrder.status === 'Video Rejected'
    ).length;
    const readyToDispatchCount = mySubOrders.filter(
      (e) => e.subOrder.status === 'Ready for Dispatch'
    ).length;

    return {
      totalProducts: myProducts.length,
      lowOrOutOfStock,
      totalSubOrders: mySubOrders.length,
      totalSales,
      pendingVideoCount,
      readyToDispatchCount,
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
          v.loginId.toLowerCase() === cleanedId ||
          v.phone.trim() === loginId.trim() ||
          (cleanedDigits.length >= 10 &&
            v.phone.replace(/\D/g, '').endsWith(cleanedDigits.slice(-10)))) &&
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
    identifyVendorPushUser(matched.vendorCode);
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
      if (activeVendor?.vendorCode) {
        identifyVendorPushUser(activeVendor.vendorCode);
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
      });
      onShowToast(
        'Vendor profile & WhatsApp alert number updated!',
        'success'
      );
    } catch {
      onShowToast('Could not update vendor profile.', 'error');
    }
  };

  // --- Own Product CRUD with Multi-Variants ---
  const openAddProduct = () => {
    if (!activeVendor) return;
    setEditingProduct(null);
    setPTitle('');
    setPCategory(categories[0]?.id || 'fasteners');
    setPSubCategory(categories[0]?.subCategories[0] || 'General');
    setPHsnCode('');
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
        price: 250,
        mrp: 320,
        stock: 40,
        sku: `${activeVendor.vendorCode}-SKU-01`,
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
    setPVariants(
      product.variants && product.variants.length > 0
        ? product.variants.map((v) => ({ ...v }))
        : [
            {
              id: `${product.id}-default`,
              label: product.unit,
              unit: product.unit,
              brand: activeVendor.shopName,
              price: product.price,
              mrp: product.mrp,
              stock: product.stock,
              sku: `${activeVendor.vendorCode}-${product.id.slice(-4).toUpperCase()}`,
            },
          ]
    );
    setProductModalOpen(true);
  };

  const handleAddVariantRow = () => {
    if (!activeVendor) return;
    setPVariants((prev) => [
      ...prev,
      {
        id: `var-${Date.now()}-${prev.length + 1}`,
        label: `Size / Variant ${prev.length + 1}`,
        unit: '1 Unit',
        brand: activeVendor.shopName,
        price: prev[0]?.price || 250,
        mrp: prev[0]?.mrp || 320,
        stock: 25,
        sku: `${activeVendor.vendorCode}-SKU-0${prev.length + 1}`,
      },
    ]);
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
      const cleanVariants: ProductVariant[] = pVariants.map((v, idx) => {
        const price = Math.max(1, Number(v.price) || 100);
        const mrp = Math.max(price, Number(v.mrp) || price);
        const stock = Math.max(0, Number(v.stock) || 0);
        return {
          id: v.id || `var-${Date.now()}-${idx + 1}`,
          label: v.label.trim() || v.unit.trim() || `Variant ${idx + 1}`,
          unit: v.unit.trim() || v.label.trim() || '1 Unit',
          brand: v.brand.trim() || activeVendor.shopName,
          price,
          mrp,
          stock,
          sku:
            v.sku.trim() ||
            `${activeVendor.vendorCode}-SKU-0${idx + 1}`,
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
        price: primary.price,
        mrp: primary.mrp,
        stock: totalStock,
        unit: primary.unit,
        moq: moqNum,
        inStock: totalStock > 0,
        isActive: editingProduct ? editingProduct.isActive : true,
        approvalStatus: 'approved',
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
        createdAt: editingProduct?.createdAt || new Date().toISOString(),
      };

      await onSaveProduct(payload);
      setProductModalOpen(false);
      onShowToast(
        editingProduct
          ? `Updated ${payload.name} (${cleanVariants.length} variants)`
          : `Published ${payload.name} under [${activeVendor.vendorCode}]`,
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
                label: `Sub-Orders & Video (${mySubOrders.length})`,
                Icon: ShoppingBag,
              },
              {
                id: 'earnings',
                label: 'Earnings & Commission',
                Icon: BadgeIndianRupee,
              },
              {
                id: 'products',
                label: `My Products & Variants (${myProducts.length})`,
                Icon: Package,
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
        {/* ==================== TAB 1: OVERVIEW ==================== */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="brand-gradient rounded-2xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md shadow-orange-500/15">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-black/30 text-white font-mono text-xs font-black">
                    {activeVendor.vendorCode}
                  </span>
                  <span className="text-xs font-semibold text-orange-100">
                    Verified B2B Supplier · Strict Data Isolation Active
                  </span>
                </div>
                <h2 className="text-xl font-extrabold mt-1">
                  {activeVendor.shopName}
                </h2>
                <p className="text-xs text-orange-100 mt-0.5">
                  Owner: {activeVendor.ownerName} · WhatsApp Alerts:{' '}
                  {activeVendor.whatsappNumber || activeVendor.phone}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="h-10 px-4 rounded-xl bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Video className="w-4 h-4 text-amber-400" />
                  <span>Sub-Orders ({mySubOrders.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('products');
                    openAddProduct();
                  }}
                  className="h-10 px-4 rounded-xl bg-white text-[#E85D1A] text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Product</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-4">
                <p className="text-xs font-medium text-neutral-500">
                  My Split Sub-Orders
                </p>
                <p className="mt-2 text-2xl font-extrabold text-neutral-950 tabular-nums">
                  {vendorStats.totalSubOrders}
                </p>
              </div>
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-4">
                <p className="text-xs font-medium text-neutral-500">
                  Needs Packing Video
                </p>
                <p className="mt-2 text-2xl font-extrabold text-amber-600 tabular-nums">
                  {vendorStats.pendingVideoCount}
                </p>
              </div>
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-4">
                <p className="text-xs font-medium text-neutral-500">
                  Shipping Label Unlocked
                </p>
                <p className="mt-2 text-2xl font-extrabold text-emerald-600 tabular-nums">
                  {vendorStats.readyToDispatchCount}
                </p>
              </div>
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-4">
                <p className="text-xs font-medium text-neutral-500">
                  Own B2B Sales
                </p>
                <p className="mt-2 text-2xl font-extrabold text-[#16A34A] tabular-nums">
                  {formatRupees(vendorStats.totalSales)}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: SUB-ORDERS, PACKING VIDEO & SHIPPING LABEL ==================== */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="bg-slate-900 text-white rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold flex items-center gap-2">
                  <Video className="w-4 h-4 text-amber-400" />
                  <span>
                    Mandatory Packing Video &amp; Auto Shipping Label Workflow
                  </span>
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Upload a packing video (max {MAX_PACKING_VIDEO_MB} MB) for each split
                  sub-order (
                  <code className="text-amber-300">
                    OD0001-HH0001-{activeVendor.vendorCode}
                  </code>
                  ). Shipping labels unlock automatically once Super Admin approves
                  your packing video.
                </p>
              </div>
            </div>

            {/* Orders vs RTO Orders Filter Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOrderListFilter('all')}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold transition ${
                  orderListFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-neutral-200 text-neutral-600 hover:text-neutral-900'
                }`}
              >
                All Sub-Orders ({mySubOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setOrderListFilter('rto')}
                className={`h-9 px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
                  orderListFilter === 'rto'
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'bg-orange-50 border border-orange-200 text-orange-800 hover:bg-orange-100'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  RTO Orders (
                  {
                    mySubOrders.filter(({ subOrder }) =>
                      isRtoStatus(subOrder.status)
                    ).length
                  }
                  )
                </span>
              </button>
            </div>

            {(() => {
              const displayedSubOrders =
                orderListFilter === 'rto'
                  ? mySubOrders.filter(({ subOrder }) =>
                      isRtoStatus(subOrder.status)
                    )
                  : mySubOrders;
              return displayedSubOrders.length === 0 ? (
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-10 text-center">
                <ShoppingBag className="w-10 h-10 text-neutral-300 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-neutral-900">
                  {orderListFilter === 'rto'
                    ? `No RTO orders for [${activeVendor.vendorCode}]`
                    : `No orders yet for [${activeVendor.vendorCode}]`}
                </h3>
                <p className="mt-1 text-xs text-neutral-500">
                  {orderListFilter === 'rto'
                    ? 'Returned-to-origin orders will appear here with one-click inventory restocking.'
                    : `When a customer places a B2B order containing items from ${activeVendor.shopName}, your split sub-order (OD0001-HH0001-${activeVendor.vendorCode}) will appear here.`}
                </p>
              </div>
            ) : (
              displayedSubOrders.map(({ masterOrder, subOrder }, subIdx) => {
                const isLabelUnlocked =
                  subOrder.shippingLabelUnlocked ||
                  subOrder.status === 'Ready for Dispatch' ||
                  subOrder.status === 'In Transit' ||
                  subOrder.status === 'Delivered';
                const subIsRto = isRtoStatus(subOrder.status);
                const vendorInvoiceSnap = ensureSubOrderInvoiceSnapshot(
                  subOrder,
                  masterOrder,
                  settings,
                  subIdx + 1
                );
                const uploadProgress = videoUploadingMap[subOrder.subOrderId];

                return (
                  <div
                    key={subOrder.subOrderId}
                    className={`bg-white border rounded-2xl p-4 shadow-2xs space-y-4 ${
                      subIsRto ? 'border-orange-300' : 'border-neutral-200'
                    }`}
                  >
                    {/* Top Row: Sub-Order ID, Invoice Number & Status Badge */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-neutral-100 pb-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm sm:text-base font-mono font-black text-slate-900">
                            {subOrder.subOrderId}
                          </span>
                          {subIsRto && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-gradient-to-r from-red-600 to-orange-600 text-white inline-flex items-center gap-1">
                              <RotateCcw className="w-2.5 h-2.5" />
                              {subOrder.status}
                            </span>
                          )}
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-orange-50 text-[#E85D1A] border border-orange-200">
                            Invoice: {vendorInvoiceSnap.invoiceNumber}
                          </span>
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            Master: {subOrder.masterOrderId}
                          </span>
                          <span
                            className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
                              subOrder.status === 'Ready for Dispatch' ||
                              subOrder.status === 'Delivered'
                                ? 'bg-emerald-100 text-emerald-800'
                                : subOrder.status === 'Pending Video Approval'
                                ? 'bg-amber-100 text-amber-800'
                                : subOrder.status === 'Video Rejected'
                                ? 'bg-red-100 text-red-800'
                                : subOrder.status === 'In Transit'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {subOrder.status}
                          </span>
                          {subOrder.holdVideoForClaim && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                              <ShieldAlert className="w-3 h-3" />
                              Video Held for Claim/Dispute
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
                          {activeDispatchMode === 'hub_pickup' && (
                            <span className="text-xs font-bold text-violet-900 bg-violet-50 border border-violet-200 px-2.5 py-0.5 rounded-lg">
                              Dispatch To: Hardware House Pickup Hub · Support:{' '}
                              {platformSupportPhone}
                            </span>
                          )}
                        </div>

                        {activeDispatchMode === 'courier_label' && (
                          <div className="mt-1.5 text-xs text-neutral-700 space-y-0.5">
                            <p>
                              Buyer: <strong>{masterOrder.customerName}</strong> ·{' '}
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
                            <p className="text-[11px] text-slate-600">
                              Courier:{' '}
                              <strong>
                                {subOrder.courierName ||
                                  subOrder.logisticsPartner ||
                                  masterOrder.courierName ||
                                  'Pending Assignment'}
                              </strong>{' '}
                              · AWB:{' '}
                              <span className="font-mono font-bold text-slate-900">
                                {subOrder.awbNumber ||
                                  subOrder.awbCode ||
                                  masterOrder.awbNumber ||
                                  'Pending AWB'}
                              </span>
                            </p>
                          </div>
                        )}

                        {activeDispatchMode === 'self_transport' && (
                          <div className="mt-1.5 text-xs text-neutral-700 space-y-0.5">
                            <p>
                              Buyer: <strong>{masterOrder.customerName}</strong> ·
                              Delivery: {masterOrder.customerAddress}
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

                      <div className="sm:text-right shrink-0">
                        <p className="text-xs text-neutral-500">
                          Sub-Order Total:{' '}
                          <strong className="text-neutral-900">
                            {formatRupees(subOrder.grandTotal)}
                          </strong>
                        </p>
                        <p className="text-xs font-extrabold text-[#E85D1A]">
                          {(subOrder.codBalanceToCollect ?? 0) <= 0
                            ? 'Prepaid Order (₹0 COD)'
                            : `COD Balance: ${formatRupees(subOrder.codBalanceToCollect)}`}
                        </p>
                      </div>
                    </div>

                    {/* Live 6-Step Tracking Timeline */}
                    <OrderTrackingTimeline
                      status={subOrder.status}
                      awbCode={subOrder.awbNumber || subOrder.awbCode}
                      logisticsPartner={
                        subOrder.courierName || subOrder.logisticsPartner
                      }
                      rejectionNote={subOrder.videoRejectionNote}
                      rtoReason={subOrder.rtoReason}
                    />

                    {/* Strictly ONLY this vendor's items with HSN */}
                    <div className="bg-neutral-50 border border-neutral-200/80 rounded-xl divide-y divide-neutral-200/60">
                      {subOrder.items.map((item, idx) => (
                        <div
                          key={`${subOrder.subOrderId}-item-${idx}`}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <p className="font-bold text-neutral-900">
                              {idx + 1}. {item.productName}
                            </p>
                            <p className="text-[11px] text-neutral-500">
                              Variant: {item.variantLabel || item.unit} · HSN:{' '}
                              <span className="font-mono font-semibold text-neutral-700">
                                {(item.hsnCode || item.hsn_code || '').trim() ||
                                  '-'}
                              </span>
                              {item.sku ? ` · SKU: ${item.sku}` : ''}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-extrabold text-neutral-950">
                              Qty: {item.qty} × ₹{item.unitPrice} ={' '}
                              {formatRupees(item.total)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Step 1: Mandatory Packing Video Upload Box */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                            <FileVideo className="w-4 h-4 text-[#E85D1A]" />
                            <span>
                              Step 1: Mandatory Packing Video (Max {MAX_PACKING_VIDEO_MB} MB)
                            </span>
                          </h4>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            Record or upload a 30–45 sec 720p packing video showing
                            items and sealed box label.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <label
                            className={`h-9 px-3.5 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs ${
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
                              Packing Video Proof Verified
                            </span>
                            <span className="text-emerald-400 font-bold shrink-0">
                              {subOrder.status === 'Pending Video Approval'
                                ? 'Sent for Admin Review'
                                : subOrder.status}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Step 2: Mode-Enforced Vendor Dispatch Slip PDF & Video-Locked Label */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Mode-specific Vendor PDF Button (strictly enforces Mode 1 / 2 / 3 privacy) */}
                        <button
                          type="button"
                          onClick={() => {
                            generateVendorDispatchSlipPDF({
                              mode: activeDispatchMode,
                              subOrder,
                              masterOrder,
                              settings,
                            });
                            onShowToast(
                              `Downloaded ${activeDispatchMeta.slipTitle} (${subOrder.subOrderId})!`,
                              'success'
                            );
                          }}
                          className="h-10 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-amber-400" />
                          <span>
                            Download {activeDispatchMeta.slipTitle} (PDF)
                          </span>
                        </button>

                        {/* SEPARATE DISPATCH / SHIPPING LABEL PREVIEW: Remains LOCKED until Packing Video is approved by Super Admin */}
                        {isLabelUnlocked ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLabelTarget({ subOrder, masterOrder })
                            }
                            className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                            <span>Preview / Print {activeDispatchMeta.slipTitle}</span>
                          </button>
                        ) : (
                          <div className="h-10 px-3.5 rounded-xl bg-neutral-100 border border-neutral-200 text-neutral-500 text-xs font-bold inline-flex items-center gap-2">
                            <Lock className="w-3.5 h-3.5 text-amber-600" />
                            <span>
                              Dispatch Label Locked (Requires Admin Video Approval)
                            </span>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            const itemSummary = subOrder.items
                              .map(
                                (it, idx) =>
                                  `${idx + 1}. ${it.productName} (${it.variantLabel || it.unit}) [HSN: ${(it.hsnCode || it.hsn_code || '').trim() || '-'}] x ${it.qty}`
                              )
                              .join('\n');
                            const routingLine =
                              activeDispatchMode === 'hub_pickup'
                                ? `Dispatch To: Hardware House Pickup Hub | Support: ${platformSupportPhone}`
                                : activeDispatchMode === 'courier_label'
                                ? `Buyer: ${masterOrder.customerName} (${extractCityStatePincode(masterOrder.customerAddress, masterOrder.customerPincode)}) | Support: ${platformSupportPhone} | Courier: ${subOrder.courierName || subOrder.logisticsPartner || 'Assigned by Hub'} | AWB: ${subOrder.awbNumber || subOrder.awbCode || 'Pending'}`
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
                                activeVendor.whatsappNumber || activeVendor.phone,
                                safeMsg
                              )
                            );
                          }}
                          className="h-10 px-3 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <WhatsAppIcon className="w-3.5 h-3.5" />
                          <span>WhatsApp Summary</span>
                        </button>
                      </div>

                      {/* Dispatch & RTO Status Transitions */}
                      {onUpdateSubOrderStatus && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isLabelUnlocked && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await onUpdateSubOrderStatus(
                                    masterOrder.id,
                                    subOrder.subOrderId,
                                    'In Transit'
                                  );
                                  onShowToast(
                                    `Sub-Order ${subOrder.subOrderId} marked In Transit!`,
                                    'success'
                                  );
                                }}
                                className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                                  subOrder.status === 'In Transit'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                                }`}
                              >
                                <Truck className="w-3.5 h-3.5" />
                                <span>Mark In Transit</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await onUpdateSubOrderStatus(
                                    masterOrder.id,
                                    subOrder.subOrderId,
                                    'Delivered'
                                  );
                                  onShowToast(
                                    `Sub-Order ${subOrder.subOrderId} marked Delivered!`,
                                    'success'
                                  );
                                }}
                                className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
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
                                    : 'RTO Initiated',
                              });
                            }}
                            className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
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
                                ? 'Update RTO Reason'
                                : 'Mark RTO Initiated'}
                            </span>
                          </button>

                          {subOrder.status === 'RTO Received' &&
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
                                className={`h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 ${
                                  subOrder.isRestocked
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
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
                      )}
                    </div>
                  </div>
                );
              })
            );
            })()}
          </div>
        )}

        {/* ==================== TAB 2B: EARNINGS & COMMISSION (ISOLATED) ==================== */}
        {activeTab === 'earnings' && (
          <VendorEarningsTab
            activeVendor={activeVendor}
            orders={orders}
            products={products}
            payouts={payouts}
            settings={settings}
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
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-orange-50 text-[#E85D1A] shrink-0">
                          {product.variants?.length || 1} Variants
                        </span>
                      </div>

                      <p className="text-xs font-extrabold text-[#E85D1A] tabular-nums">
                        From ₹{product.price}{' '}
                        <span className="text-neutral-500 font-normal">
                          · Total Stock: {product.stock} · MOQ {product.moq}
                        </span>
                      </p>

                      {product.variants && product.variants.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {product.variants.slice(0, 3).map((v) => (
                            <span
                              key={v.id}
                              className="text-[10px] px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 font-medium"
                            >
                              {v.label}: ₹{v.price} ({v.stock})
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            if (product.vendorId !== activeVendor.id) return;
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                    HSN Code
                  </label>
                  <input
                    type="text"
                    value={pHsnCode}
                    onChange={(e) => setPHsnCode(e.target.value.toUpperCase())}
                    placeholder="e.g. 83024110"
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-mono"
                  />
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
                          B2B Price (₹)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={v.price}
                          onChange={(e) =>
                            handleUpdateVariantRow(idx, {
                              price: Number(e.target.value),
                            })
                          }
                          className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs"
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
                    ? 'Saving...'
                    : editingProduct
                    ? 'Save Changes'
                    : 'Publish Product'}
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
                  if (confirmDelete.vendorId === activeVendor.id) {
                    await onDeleteProduct(confirmDelete.id);
                    onShowToast('Product deleted', 'info');
                  }
                  setConfirmDelete(null);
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
                  RTO orders are automatically excluded from commission &amp;
                  payout totals.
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
    </div>
  );
};
