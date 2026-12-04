import React, { useMemo, useState } from 'react';
import {
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Store,
  Trash2,
  UploadCloud,
  Users,
  X,
  XCircle,
  ArrowLeft,
} from 'lucide-react';
import {
  ApprovalStatus,
  ArtworkKey,
  Category,
  Order,
  OrderStatus,
  Product,
  ProductSpec,
  StoreSettings,
  Vendor,
} from '../types/store';
import {
  IN_HOUSE_VENDOR_ID,
  IN_HOUSE_VENDOR_NAME,
  SESSION_KEYS,
  SUPER_ADMIN_CONFIG,
  escapeCsvCell,
  generateStrongPassword,
  sanitizeImageUrl,
} from '../config';
import {
  buildWhatsAppUrl,
  formatRupees,
  openExternalSafe,
} from '../services/storeService';
import { BrandLogo, ProductImage, WhatsAppIcon } from '../components/HardwareArtwork';

type SuperTab = 'dashboard' | 'vendors' | 'products' | 'orders' | 'settings';

interface SuperAdminPortalProps {
  vendors: Vendor[];
  products: Product[];
  orders: Order[];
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
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onSaveSettings: (settings: StoreSettings) => Promise<void>;
  onSeedStarterCatalog: () => Promise<void>;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Shipped',
  'Delivered',
  'Cancelled',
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
];

function readSuperSession(): boolean {
  try {
    return window.localStorage.getItem(SESSION_KEYS.superAdmin) === 'authenticated';
  } catch {
    return false;
  }
}

export const SuperAdminPortal: React.FC<SuperAdminPortalProps> = ({
  vendors,
  products,
  orders,
  categories,
  settings,
  isLiveFirebase,
  firebaseHasProducts,
  onBackToStore,
  onSaveVendor,
  onUpdateVendor,
  onDeleteVendor,
  onSaveProduct,
  onUpdateProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onSaveSettings,
  onSeedStarterCatalog,
  onShowToast,
}) => {
  const [isAuthed, setIsAuthed] = useState<boolean>(() => readSuperSession());
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [activeTab, setActiveTab] = useState<SuperTab>('dashboard');

  // --- Vendor Management State ---
  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [vShopName, setVShopName] = useState('');
  const [vOwnerName, setVOwnerName] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vCity, setVCity] = useState('Dadri, Greater Noida');
  const [vLoginId, setVLoginId] = useState('');
  const [vPassword, setVPassword] = useState('');
  const [vCommission, setVCommission] = useState(
    String(settings.defaultCommissionPercent)
  );
  const [resetPwVendor, setResetPwVendor] = useState<Vendor | null>(null);
  const [newResetPw, setNewResetPw] = useState('');
  const [confirmDeleteVendor, setConfirmDeleteVendor] = useState<Vendor | null>(null);

  // --- Products Moderation State ---
  const [prodSearch, setProdSearch] = useState('');
  const [prodVendorFilter, setProdVendorFilter] = useState('all');
  const [prodCategoryFilter, setProdCategoryFilter] = useState('all');
  const [prodApprovalFilter, setProdApprovalFilter] = useState<'all' | ApprovalStatus>('all');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pVendorId, setPVendorId] = useState(IN_HOUSE_VENDOR_ID);
  const [pTitle, setPTitle] = useState('');
  const [pCategory, setPCategory] = useState(categories[0]?.id || 'fasteners');
  const [pSubCategory, setPSubCategory] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pMrp, setPMrp] = useState('');
  const [pStock, setPStock] = useState('50');
  const [pUnit, setPUnit] = useState('1 Piece');
  const [pMoq, setPMoq] = useState('1');
  const [pImageUrl, setPImageUrl] = useState('');
  const [pArtworkKey, setPArtworkKey] = useState<ArtworkKey>('drywall-screw');
  const [pDescription, setPDescription] = useState('');
  const [pApproval, setPApproval] = useState<ApprovalStatus>('approved');
  const [pIsActive, setPIsActive] = useState(true);
  const [pSpecs, setPSpecs] = useState<ProductSpec[]>([{ key: 'Material', value: '' }]);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<Product | null>(null);

  // --- Orders Management State ---
  const [orderVendorFilter, setOrderVendorFilter] = useState('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [orderSearch, setOrderSearch] = useState('');

  // --- Global Settings State ---
  const [sStoreName, setSStoreName] = useState(settings.storeName);
  const [sSupportPhone, setSSupportPhone] = useState(
    settings.supportPhone || settings.displayPhone
  );
  const [sWhatsapp, setSWhatsapp] = useState(settings.whatsappNumber);
  const [sLocation, setSLocation] = useState(settings.location);
  const [sCommission, setSCommission] = useState(
    String(settings.defaultCommissionPercent)
  );
  const [sRequireApproval, setSRequireApproval] = useState(
    Boolean(settings.requireProductApproval)
  );
  const [sAnnouncement, setSAnnouncement] = useState(
    settings.announcementBanner || ''
  );

  // --- Auth Handlers ---
  const handleSuperLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      loginEmail.trim().toLowerCase() === SUPER_ADMIN_CONFIG.email.toLowerCase() &&
      loginPassword === SUPER_ADMIN_CONFIG.password
    ) {
      setIsAuthed(true);
      setLoginError('');
      try {
        window.localStorage.setItem(SESSION_KEYS.superAdmin, 'authenticated');
      } catch {
        // ignore
      }
      onShowToast('Welcome back, Super Admin', 'success');
    } else {
      setLoginError('Invalid Super Admin email or password.');
    }
  };

  const handleLogout = () => {
    setIsAuthed(false);
    setLoginPassword('');
    try {
      window.localStorage.removeItem(SESSION_KEYS.superAdmin);
    } catch {
      // ignore
    }
    onShowToast('Signed out of Super Admin', 'info');
  };

  // --- Copy Vendor Credentials Helper ---
  const buildCredentialsMessage = (vendor: {
    shopName: string;
    loginId: string;
    password: string;
  }) => {
    const portalUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/vendor-admin`
        : '/vendor-admin';
    return [
      `🛠️ *${settings.storeName} — Vendor Portal Access*`,
      ``,
      `*Shop Name:* ${vendor.shopName}`,
      `*Vendor Login URL:* ${portalUrl}`,
      `*Login ID:* ${vendor.loginId}`,
      `*Password:* ${vendor.password}`,
      ``,
      `Login here to add products, update stock, and manage your customer orders.`,
    ].join('\n');
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onShowToast(label, 'success');
    } catch {
      onShowToast('Copy failed — please copy manually', 'error');
    }
  };

  // --- Analytics / KPIs ---
  const metrics = useMemo(() => {
    const activeVendors = vendors.filter((v) => v.isActive).length;
    const suspendedVendors = vendors.length - activeVendors;
    const approvedProducts = products.filter((p) => p.approvalStatus === 'approved').length;
    const pendingProducts = products.filter((p) => p.approvalStatus === 'pending').length;

    const commissionByVendor = new Map<string, number>();
    vendors.forEach((v) => commissionByVendor.set(v.vendorId, v.commissionPercent));
    commissionByVendor.set(IN_HOUSE_VENDOR_ID, 0);

    let totalRevenue = 0;
    let totalCommission = 0;

    const vendorSummaryMap = new Map<
      string,
      {
        vendorId: string;
        shopName: string;
        isActive: boolean;
        commissionPercent: number;
        productCount: number;
        orderIds: Set<string>;
        grossSales: number;
        estCommission: number;
      }
    >();

    // Seed In-House row + all created vendors
    vendorSummaryMap.set(IN_HOUSE_VENDOR_ID, {
      vendorId: IN_HOUSE_VENDOR_ID,
      shopName: `${IN_HOUSE_VENDOR_NAME} (In-House)`,
      isActive: true,
      commissionPercent: 0,
      productCount: 0,
      orderIds: new Set(),
      grossSales: 0,
      estCommission: 0,
    });

    vendors.forEach((v) => {
      vendorSummaryMap.set(v.vendorId, {
        vendorId: v.vendorId,
        shopName: v.shopName,
        isActive: v.isActive,
        commissionPercent: v.commissionPercent,
        productCount: 0,
        orderIds: new Set(),
        grossSales: 0,
        estCommission: 0,
      });
    });

    products.forEach((p) => {
      const row = vendorSummaryMap.get(p.vendorId);
      if (row) row.productCount += 1;
    });

    orders.forEach((order) => {
      if (order.orderStatus === 'Cancelled') return;
      totalRevenue += order.totalAmount;
      order.items.forEach((item) => {
        if (item.vendorItemStatus === 'cancelled') return;
        const commPct =
          commissionByVendor.get(item.vendorId) ?? settings.defaultCommissionPercent;
        const itemComm = (item.subtotal * commPct) / 100;
        totalCommission += itemComm;

        const row = vendorSummaryMap.get(item.vendorId);
        if (row) {
          row.orderIds.add(order.orderId);
          row.grossSales += item.subtotal;
          row.estCommission += itemComm;
        }
      });
    });

    return {
      activeVendors,
      suspendedVendors,
      approvedProducts,
      pendingProducts,
      totalRevenue,
      totalCommission,
      vendorSummary: Array.from(vendorSummaryMap.values()),
    };
  }, [vendors, products, orders, settings.defaultCommissionPercent]);

  // --- Vendor CRUD ---
  const openCreateVendor = () => {
    setEditingVendor(null);
    setVShopName('');
    setVOwnerName('');
    setVPhone('');
    setVCity('Dadri, Greater Noida');
    setVLoginId('');
    setVPassword(generateStrongPassword(10));
    setVCommission(String(settings.defaultCommissionPercent));
    setVendorModalOpen(true);
  };

  const openEditVendor = (v: Vendor) => {
    setEditingVendor(v);
    setVShopName(v.shopName);
    setVOwnerName(v.ownerName);
    setVPhone(v.phone);
    setVCity(v.city);
    setVLoginId(v.loginId);
    setVPassword(v.password);
    setVCommission(String(v.commissionPercent));
    setVendorModalOpen(true);
  };

  const handleSaveVendorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLogin = vLoginId.trim().toLowerCase();
    if (!vShopName.trim() || !vOwnerName.trim() || !cleanLogin || !vPassword.trim()) {
      onShowToast('Please fill all required vendor fields', 'error');
      return;
    }

    const duplicate = vendors.find(
      (v) =>
        v.loginId.toLowerCase() === cleanLogin &&
        v.vendorId !== editingVendor?.vendorId
    );
    if (duplicate) {
      onShowToast('A vendor with this Login ID already exists', 'error');
      return;
    }

    const vendorObj: Vendor = {
      vendorId: editingVendor ? editingVendor.vendorId : `vnd_${Date.now()}`,
      shopName: vShopName.trim(),
      ownerName: vOwnerName.trim(),
      phone: vPhone.trim(),
      city: vCity.trim() || 'Greater Noida',
      loginId: cleanLogin,
      password: vPassword.trim(),
      commissionPercent: Math.max(0, Math.min(100, Number(vCommission) || 0)),
      isActive: editingVendor ? editingVendor.isActive : true,
      createdAt: editingVendor ? editingVendor.createdAt : new Date().toISOString(),
    };

    await onSaveVendor(vendorObj);
    setVendorModalOpen(false);
    onShowToast(
      editingVendor
        ? `Updated ${vendorObj.shopName}`
        : `Vendor "${vendorObj.shopName}" created! Copy credentials to share.`,
      'success'
    );
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwVendor || newResetPw.trim().length < 4) {
      onShowToast('Password must be at least 4 characters', 'error');
      return;
    }
    await onUpdateVendor(resetPwVendor.vendorId, { password: newResetPw.trim() });
    onShowToast(`Password updated for ${resetPwVendor.shopName}`, 'success');
    setResetPwVendor(null);
    setNewResetPw('');
  };

  // --- Product CRUD ---
  const openAddProduct = () => {
    setEditingProduct(null);
    setPVendorId(IN_HOUSE_VENDOR_ID);
    setPTitle('');
    setPCategory(categories[0]?.id || 'fasteners');
    setPSubCategory(categories[0]?.subCategories[0] || 'General');
    setPPrice('');
    setPMrp('');
    setPStock('50');
    setPUnit('1 Piece');
    setPMoq('1');
    setPImageUrl('');
    setPArtworkKey('drywall-screw');
    setPDescription('');
    setPApproval('approved');
    setPIsActive(true);
    setPSpecs([{ key: 'Material', value: '' }]);
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setPVendorId(p.vendorId || IN_HOUSE_VENDOR_ID);
    setPTitle(p.name);
    setPCategory(p.categoryId);
    setPSubCategory(p.subCategory);
    setPPrice(String(p.price));
    setPMrp(String(p.mrp));
    setPStock(String(p.stock));
    setPUnit(p.unit);
    setPMoq(String(p.moq));
    setPImageUrl(p.imageUrl || '');
    setPArtworkKey(p.artworkKey);
    setPDescription(p.description);
    setPApproval(p.approvalStatus);
    setPIsActive(p.isActive);
    setPSpecs(
      p.specifications.length > 0
        ? p.specifications.map((s) => ({ ...s }))
        : [{ key: '', value: '' }]
    );
    setProductModalOpen(true);
  };

  const handleLocalImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      onShowToast('Please choose an image under 1.5 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPImageUrl(reader.result);
        onShowToast('Image preview loaded', 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = Number(pPrice);
    const mrpNum = Number(pMrp) || priceNum;
    const stockNum = Math.max(0, Number(pStock) || 0);
    const moqNum = Math.max(1, Number(pMoq) || 1);

    if (!pTitle.trim() || Number.isNaN(priceNum) || priceNum <= 0) {
      onShowToast('Enter valid product title and price', 'error');
      return;
    }

    const vendorObj = vendors.find((v) => v.vendorId === pVendorId);
    const vendorName =
      pVendorId === IN_HOUSE_VENDOR_ID
        ? IN_HOUSE_VENDOR_NAME
        : vendorObj?.shopName || IN_HOUSE_VENDOR_NAME;

    const cleanImg = sanitizeImageUrl(pImageUrl);
    const cleanedSpecs = pSpecs
      .map((s) => ({ key: s.key.trim(), value: s.value.trim() }))
      .filter((s) => s.key && s.value);

    const productId = editingProduct ? editingProduct.id : `prod_${Date.now()}`;
    const payload: Product = {
      id: productId,
      productId,
      vendorId: pVendorId,
      vendorName,
      name: pTitle.trim(),
      title: pTitle.trim(),
      categoryId: pCategory,
      category: pCategory,
      subCategory: pSubCategory.trim() || 'General',
      price: priceNum,
      mrp: Math.max(priceNum, mrpNum),
      stock: stockNum,
      unit: pUnit.trim() || '1 Piece',
      moq: moqNum,
      inStock: stockNum > 0,
      isActive: pIsActive,
      approvalStatus: pApproval,
      ordersPlaced: editingProduct?.ordersPlaced || 'New Listing',
      rating: editingProduct?.rating || '0.0 (0 reviews)',
      deliveryText: editingProduct?.deliveryText || 'Est. delivery in 3–5 days',
      description:
        pDescription.trim() || 'Verified hardware item on Hardware House Marketplace.',
      specifications: cleanedSpecs,
      imageUrl: cleanImg,
      images: cleanImg ? [cleanImg] : [],
      artworkKey: pArtworkKey,
      popular: editingProduct?.popular ?? true,
      createdAt: editingProduct?.createdAt || new Date().toISOString(),
    };

    await onSaveProduct(payload);
    setProductModalOpen(false);
    onShowToast(
      editingProduct ? 'Product updated live!' : 'Product added to marketplace!',
      'success'
    );
  };

  // --- CSV Export ---
  const handleExportOrdersCsv = () => {
    const headers = [
      'Order ID',
      'Date',
      'Customer Name',
      'Phone',
      'Address',
      'Payment Method',
      'Order Status',
      'Vendors Involved',
      'Items Summary',
      'Total Amount (INR)',
    ];
    const rows = filteredOrders.map((o) => {
      const vendorNames = Array.from(new Set(o.items.map((i) => i.vendorName))).join(' | ');
      const itemSummary = o.items
        .map((i) => `${i.title} [${i.vendorName}] x${i.qty} (₹${i.subtotal})`)
        .join(' ; ');
      return [
        o.orderId,
        o.createdAt,
        o.customerName,
        o.phone,
        o.address,
        o.paymentMethod,
        o.orderStatus,
        vendorNames,
        itemSummary,
        o.totalAmount,
      ]
        .map(escapeCsvCell)
        .join(',');
    });
    const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hardware-house-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onShowToast(`Exported ${filteredOrders.length} orders to CSV`, 'success');
  };

  // --- Filters ---
  const filteredVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter(
      (v) =>
        v.shopName.toLowerCase().includes(q) ||
        v.ownerName.toLowerCase().includes(q) ||
        v.loginId.toLowerCase().includes(q) ||
        v.city.toLowerCase().includes(q)
    );
  }, [vendors, vendorSearch]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodVendorFilter !== 'all' && p.vendorId !== prodVendorFilter) return false;
      if (prodCategoryFilter !== 'all' && p.categoryId !== prodCategoryFilter) return false;
      if (prodApprovalFilter !== 'all' && p.approvalStatus !== prodApprovalFilter)
        return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.vendorName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [products, prodSearch, prodVendorFilter, prodCategoryFilter, prodApprovalFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.orderStatus !== orderStatusFilter)
        return false;
      if (
        orderVendorFilter !== 'all' &&
        !o.items.some((i) => i.vendorId === orderVendorFilter)
      ) {
        return false;
      }
      if (
        q &&
        !o.orderId.toLowerCase().includes(q) &&
        !o.customerName.toLowerCase().includes(q) &&
        !o.phone.includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, orderVendorFilter, orderStatusFilter, orderSearch]);

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      ...settings,
      storeName: sStoreName.trim() || 'Hardware House',
      supportPhone: sSupportPhone.trim() || '+91 7830831124',
      displayPhone: sSupportPhone.trim() || '+91 7830831124',
      whatsappNumber: sWhatsapp.replace(/\D/g, '') || '917830831124',
      location: sLocation.trim() || 'Dadri, Greater Noida',
      defaultCommissionPercent: Math.max(0, Math.min(100, Number(sCommission) || 10)),
      requireProductApproval: sRequireApproval,
      announcementBanner: sAnnouncement.trim(),
    });
    onShowToast('Global marketplace settings saved!', 'success');
  };

  // ==================== LOGIN SCREEN ====================
  if (!isAuthed) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl">
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Storefront</span>
            </button>
            <span className="text-[11px] font-semibold text-orange-400">
              Super Admin Portal
            </span>
          </div>

          <div className="flex items-center gap-3.5 mb-6">
            <BrandLogo className="w-12 h-12 shrink-0" />
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                {settings.storeName} Executive
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Multi-Vendor Control &amp; Moderation Center
              </p>
            </div>
          </div>

          <form onSubmit={handleSuperLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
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
                placeholder="superadmin@hardwarehouse.com"
                className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF7A00]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Password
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
                  placeholder="Enter executive password"
                  className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF7A00]"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPw((v) => !v)}
                  aria-label="Toggle password visibility"
                  className="w-10 h-11 flex items-center justify-center text-slate-400 hover:text-white absolute right-0 top-0"
                >
                  {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <p className="text-xs font-semibold text-rose-400 bg-rose-950/50 border border-rose-800/60 rounded-lg px-3 py-2">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#E85D1A] hover:bg-[#F25C05] text-white font-bold text-sm shadow-lg shadow-orange-950/40 active:scale-[0.99] transition"
            >
              Sign In to Super Admin
            </button>
          </form>

          <p className="mt-6 pt-4 border-t border-slate-800 text-[11px] text-slate-500 text-center">
            Restricted access · Authorized {settings.storeName} administrators only
          </p>
        </div>
      </div>
    );
  }

  // ==================== EXECUTIVE DASHBOARD ====================
  return (
    <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Executive Header */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 safe-top">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold text-white truncate">
                  {settings.storeName} Super Admin
                </h1>
                <span className="hidden sm:inline-block text-[11px] font-medium text-slate-400">
                  · {isLiveFirebase ? 'Firebase RTDB Live' : 'Local Sync Mode'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Invite-Only Multi-Vendor Console
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToStore}
              className="h-9 px-3 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Store className="w-3.5 h-3.5 text-[#FF7A00]" />
              <span className="hidden sm:inline">View Storefront</span>
              <span className="sm:hidden">Store</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-rose-950/60 hover:text-rose-300 text-slate-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-slate-800/80">
          {(
            [
              { id: 'dashboard', label: 'Master Dashboard', Icon: LayoutDashboard },
              { id: 'vendors', label: `Vendors (${vendors.length})`, Icon: Users },
              {
                id: 'products',
                label: `Products (${products.length})`,
                Icon: Package,
                badge: metrics.pendingProducts,
              },
              { id: 'orders', label: `Orders (${orders.length})`, Icon: ShoppingBag },
              { id: 'settings', label: 'Global Settings', Icon: Settings },
            ] as {
              id: SuperTab;
              label: string;
              Icon: React.FC<{ className?: string }>;
              badge?: number;
            }[]
          ).map(({ id, label, Icon, badge }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`relative px-3.5 py-3 text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 border-b-2 transition ${
                  active
                    ? 'border-[#FF7A00] text-[#FF7A00]'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
                {badge && badge > 0 ? (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold tabular-nums">
                    {badge} pending
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6 pb-16">
        {/* ==================== TAB 1: MASTER DASHBOARD ==================== */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {isLiveFirebase && !firebaseHasProducts && (
              <div className="bg-slate-900 border border-orange-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-white">
                    Firebase Realtime Database is connected and ready
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Your `/products` node is currently empty. You can import the starter
                    Hardware House catalog or add products manually.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await onSeedStarterCatalog();
                    onShowToast('Starter hardware catalog synced to Firebase!', 'success');
                  }}
                  className="h-10 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#F25C05] text-white text-xs font-bold flex items-center justify-center gap-2 shrink-0"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>Import Starter Catalog</span>
                </button>
              </div>
            )}

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs font-medium text-slate-400">Total Vendors</p>
                <p className="mt-2 text-2xl font-extrabold text-white tabular-nums">
                  {vendors.length}
                </p>
                <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                  <span className="text-emerald-400 font-semibold">
                    {metrics.activeVendors} Active
                  </span>{' '}
                  ·{' '}
                  <span className="text-rose-400 font-semibold">
                    {metrics.suspendedVendors} Suspended
                  </span>
                </p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs font-medium text-slate-400">Total Products</p>
                <p className="mt-2 text-2xl font-extrabold text-white tabular-nums">
                  {products.length}
                </p>
                <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                  <span className="text-emerald-400 font-semibold">
                    {metrics.approvedProducts} Approved
                  </span>{' '}
                  ·{' '}
                  <span className="text-amber-400 font-semibold">
                    {metrics.pendingProducts} Pending
                  </span>
                </p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs font-medium text-slate-400">Total Orders</p>
                <p className="mt-2 text-2xl font-extrabold text-white tabular-nums">
                  {orders.length}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Live multi-vendor checkout
                </p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs font-medium text-slate-400">
                  Marketplace Revenue
                </p>
                <p className="mt-2 text-2xl font-extrabold text-[#FF7A00] tabular-nums">
                  {formatRupees(metrics.totalRevenue)}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Excludes cancelled orders
                </p>
              </div>

              <div className="col-span-2 lg:col-span-1 bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs font-medium text-slate-400">
                  Est. Platform Commission
                </p>
                <p className="mt-2 text-2xl font-extrabold text-emerald-400 tabular-nums">
                  {formatRupees(metrics.totalCommission, true)}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Based on vendor commission %
                </p>
              </div>
            </div>

            {/* Vendor-wise Sales & Orders Summary Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#FF7A00]" />
                  <h2 className="text-sm font-bold text-white">
                    Vendor-wise Sales &amp; Commission Summary
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('vendors');
                    openCreateVendor();
                  }}
                  className="h-9 px-3 rounded-lg bg-[#E85D1A] hover:bg-[#F25C05] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Vendor</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[640px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-950/50">
                      <th className="px-5 py-3">Vendor / Shop</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Products</th>
                      <th className="px-4 py-3 text-right">Orders</th>
                      <th className="px-4 py-3 text-right">Gross Sales</th>
                      <th className="px-4 py-3 text-right">Comm. %</th>
                      <th className="px-5 py-3 text-right">Est. Commission</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {metrics.vendorSummary.map((row) => (
                      <tr key={row.vendorId} className="hover:bg-slate-800/40">
                        <td className="px-5 py-3.5 font-semibold text-white">
                          {row.shopName}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`text-[11px] font-semibold ${
                              row.isActive ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {row.isActive ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right text-slate-300 tabular-nums">
                          {row.productCount}
                        </td>
                        <td className="px-4 py-3.5 text-right text-slate-300 tabular-nums">
                          {row.orderIds.size}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-white tabular-nums">
                          {formatRupees(row.grossSales)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-slate-400 tabular-nums">
                          {row.commissionPercent}%
                        </td>
                        <td className="px-5 py-3.5 text-right font-bold text-emerald-400 tabular-nums">
                          {formatRupees(row.estCommission, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: VENDOR MANAGEMENT ==================== */}
        {activeTab === 'vendors' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={vendorSearch}
                  onChange={(e) => setVendorSearch(e.target.value)}
                  placeholder="Search vendors by shop, owner, login ID, or city..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF7A00]"
                />
              </div>
              <button
                type="button"
                onClick={openCreateVendor}
                className="h-10 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#F25C05] text-white text-xs font-bold flex items-center justify-center gap-2 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Create New Vendor</span>
              </button>
            </div>

            {filteredVendors.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center">
                <Users className="w-10 h-10 text-slate-600 mx-auto mb-3" />
                <h3 className="text-sm font-bold text-white">No vendor accounts yet</h3>
                <p className="mt-1 text-xs text-slate-400 max-w-sm mx-auto">
                  Vendor sign-up is disabled publicly. Click &ldquo;Create New Vendor&rdquo;
                  to provision an account and copy their login credentials for WhatsApp.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredVendors.map((v) => {
                  const vendorProdCount = products.filter(
                    (p) => p.vendorId === v.vendorId
                  ).length;
                  return (
                    <div
                      key={v.vendorId}
                      className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-bold text-white truncate">
                              {v.shopName}
                            </h3>
                            <span
                              className={`text-[11px] font-semibold ${
                                v.isActive ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              · {v.isActive ? 'Active' : 'Suspended'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {v.ownerName} · {v.city} · {v.phone}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-[#FF7A00] tabular-nums shrink-0">
                          {v.commissionPercent}% comm.
                        </span>
                      </div>

                      {/* Credentials Strip */}
                      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Login ID</span>
                          <span className="font-mono text-slate-200 truncate">
                            {v.loginId}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Password</span>
                          <span className="font-mono text-slate-200">{v.password}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Catalog Items</span>
                          <span className="text-slate-300 font-semibold tabular-nums">
                            {vendorProdCount} product(s)
                          </span>
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              buildCredentialsMessage(v),
                              'Vendor login details copied for WhatsApp!'
                            )
                          }
                          className="flex-1 min-w-[140px] h-9 px-3 rounded-lg bg-[#E85D1A] hover:bg-[#F25C05] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Login Details</span>
                        </button>

                        {v.phone && (
                          <button
                            type="button"
                            onClick={() =>
                              openExternalSafe(
                                buildWhatsAppUrl(v.phone, buildCredentialsMessage(v))
                              )
                            }
                            aria-label="Send credentials on WhatsApp"
                            className="h-9 px-3 rounded-lg bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-bold flex items-center gap-1.5"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => openEditVendor(v)}
                          className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center justify-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetPwVendor(v);
                            setNewResetPw(generateStrongPassword(10));
                          }}
                          className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center justify-center gap-1"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>Password</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onUpdateVendor(v.vendorId, { isActive: !v.isActive });
                            onShowToast(
                              v.isActive
                                ? `${v.shopName} suspended & hidden from store`
                                : `${v.shopName} re-activated!`,
                              v.isActive ? 'info' : 'success'
                            );
                          }}
                          className={`h-8 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 ${
                            v.isActive
                              ? 'bg-amber-950/60 hover:bg-amber-900/60 text-amber-300'
                              : 'bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300'
                          }`}
                        >
                          {v.isActive ? (
                            <>
                              <Ban className="w-3 h-3" />
                              <span>Suspend</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteVendor(v)}
                          className="h-8 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 text-[11px] font-semibold flex items-center justify-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: PRODUCTS MODERATION ==================== */}
        {activeTab === 'products' && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="Search products or vendor name..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF7A00]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={prodVendorFilter}
                  onChange={(e) => setProdVendorFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200"
                >
                  <option value="all">All Vendors</option>
                  <option value={IN_HOUSE_VENDOR_ID}>
                    {IN_HOUSE_VENDOR_NAME} (In-House)
                  </option>
                  {vendors.map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.shopName}
                    </option>
                  ))}
                </select>

                <select
                  value={prodCategoryFilter}
                  onChange={(e) => setProdCategoryFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200"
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
                    setProdApprovalFilter(e.target.value as 'all' | ApprovalStatus)
                  }
                  className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending Approval</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>

                <button
                  type="button"
                  onClick={openAddProduct}
                  className="h-10 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#F25C05] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Product</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex gap-3.5"
                >
                  <div className="w-16 h-16 rounded-xl bg-white p-1.5 shrink-0 flex items-center justify-center">
                    <ProductImage
                      imageUrl={product.imageUrl}
                      artworkKey={product.artworkKey}
                      alt={product.name}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs sm:text-sm font-bold text-white line-clamp-1">
                        {product.name}
                      </h3>
                      <span
                        className={`text-[10.5px] font-bold shrink-0 ${
                          product.approvalStatus === 'approved'
                            ? 'text-emerald-400'
                            : product.approvalStatus === 'pending'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {product.approvalStatus === 'approved'
                          ? 'Approved'
                          : product.approvalStatus === 'pending'
                          ? 'Pending'
                          : 'Rejected'}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-400 truncate">
                      Sold by: <span className="text-slate-200 font-medium">{product.vendorName}</span> ·{' '}
                      {product.subCategory} · Stock {product.stock}
                    </p>

                    <p className="text-xs font-extrabold text-[#FF7A00] tabular-nums">
                      ₹{product.price}{' '}
                      <span className="text-slate-500 line-through font-normal">
                        ₹{product.mrp}
                      </span>{' '}
                      <span className="text-slate-400 font-normal">
                        · {product.unit} · MOQ {product.moq}
                      </span>
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {product.approvalStatus !== 'approved' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onUpdateProduct(product.id, {
                              approvalStatus: 'approved',
                              isActive: true,
                            });
                            onShowToast('Product approved & live!', 'success');
                          }}
                          className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          <span>Approve</span>
                        </button>
                      )}
                      {product.approvalStatus !== 'rejected' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onUpdateProduct(product.id, {
                              approvalStatus: 'rejected',
                            });
                            onShowToast('Product rejected', 'info');
                          }}
                          className="h-7 px-2.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-300 text-[11px] font-semibold flex items-center gap-1"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Reject</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await onUpdateProduct(product.id, {
                            isActive: !product.isActive,
                          });
                          onShowToast(
                            product.isActive ? 'Product hidden' : 'Product activated',
                            'info'
                          );
                        }}
                        className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold"
                      >
                        {product.isActive ? 'Active' : 'Inactive'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditProduct(product)}
                        className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProduct(product)}
                        className="h-7 px-2 rounded-lg bg-slate-800 hover:bg-rose-950 text-rose-400 text-[11px] font-semibold"
                        aria-label="Delete product"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {filteredProducts.length === 0 && (
                <div className="col-span-full bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
                  No products match the current filters.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 4: ALL ORDERS MANAGEMENT ==================== */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search by Order ID, customer name, or phone..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF7A00]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={orderVendorFilter}
                  onChange={(e) => setOrderVendorFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200"
                >
                  <option value="all">All Vendors</option>
                  <option value={IN_HOUSE_VENDOR_ID}>
                    {IN_HOUSE_VENDOR_NAME} (In-House)
                  </option>
                  {vendors.map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.shopName}
                    </option>
                  ))}
                </select>

                <select
                  value={orderStatusFilter}
                  onChange={(e) =>
                    setOrderStatusFilter(e.target.value as 'all' | OrderStatus)
                  }
                  className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200"
                >
                  <option value="all">All Statuses</option>
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleExportOrdersCsv}
                  disabled={filteredOrders.length === 0}
                  className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-[#FF7A00]" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
                No customer orders found for these filters.
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredOrders.map((order) => (
                  <div
                    key={order.orderId}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-white tabular-nums">
                            {order.orderId}
                          </span>
                          <span className="text-xs text-slate-400">
                            · {order.createdAt} · {order.paymentMethod}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1">
                          {order.customerName} · +91 {order.phone} · {order.address}
                        </p>
                      </div>
                      <p className="text-base font-extrabold text-[#FF7A00] tabular-nums">
                        {formatRupees(order.totalAmount, true)}
                      </p>
                    </div>

                    {/* Vendor-attributed line items */}
                    <div className="bg-slate-950 border border-slate-800/90 rounded-xl divide-y divide-slate-800/70">
                      {order.items.map((item, idx) => (
                        <div
                          key={`${order.orderId}-${idx}`}
                          className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-100 truncate">
                              {item.title} × {item.qty}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Vendor:{' '}
                              <span className="text-orange-300 font-semibold">
                                {item.vendorName}
                              </span>{' '}
                              · Vendor Fulfillment:{' '}
                              <span className="capitalize text-slate-200 font-medium">
                                {item.vendorItemStatus}
                              </span>
                            </p>
                          </div>
                          <span className="font-bold text-white tabular-nums shrink-0">
                            ₹{item.subtotal.toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Status Update Controls */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ORDER_STATUSES.map((st) => {
                        const active = order.orderStatus === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={async () => {
                              await onUpdateOrderStatus(order.orderId, st);
                              onShowToast(`Order ${order.orderId} marked ${st}`, 'success');
                            }}
                            className={`h-8 px-3 rounded-lg text-[11px] font-bold transition ${
                              active
                                ? st === 'Cancelled'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-[#E85D1A] text-white'
                                : 'bg-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 5: GLOBAL SETTINGS ==================== */}
        {activeTab === 'settings' && (
          <form
            onSubmit={handleSaveGlobalSettings}
            className="max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-bold text-white">
                Global Marketplace Controls
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Synced directly to `/storeSettings` in Firebase Realtime Database.
              </p>
            </div>

            {/* Approval Moderation Toggle */}
            <label className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <div>
                <p className="text-sm font-bold text-white">
                  Require Super Admin Approval before Vendor Products go live
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  When enabled, new products submitted by Vendors start as
                  &ldquo;Pending Approval&rdquo; until you approve them in Products
                  Moderation.
                </p>
              </div>
              <input
                type="checkbox"
                checked={sRequireApproval}
                onChange={(e) => setSRequireApproval(e.target.checked)}
                className="w-5 h-5 mt-1 accent-[#E85D1A] shrink-0"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Store Name
                </label>
                <input
                  type="text"
                  value={sStoreName}
                  onChange={(e) => setSStoreName(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Default Vendor Commission (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={sCommission}
                  onChange={(e) => setSCommission(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Support Phone (Displayed)
                </label>
                <input
                  type="text"
                  value={sSupportPhone}
                  onChange={(e) => setSSupportPhone(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  WhatsApp Digits (91...)
                </label>
                <input
                  type="tel"
                  value={sWhatsapp}
                  onChange={(e) => setSWhatsapp(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Store Location
              </label>
              <input
                type="text"
                value={sLocation}
                onChange={(e) => setSLocation(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Storefront Announcement Banner (Optional)
              </label>
              <input
                type="text"
                value={sAnnouncement}
                onChange={(e) => setSAnnouncement(e.target.value)}
                placeholder="e.g. Same-day dispatch in Dadri & Greater Noida on orders before 4 PM"
                className="w-full h-10 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <button
              type="submit"
              className="h-11 px-6 rounded-xl bg-[#E85D1A] hover:bg-[#F25C05] text-white text-sm font-bold shadow-lg shadow-orange-950/30"
            >
              Save Global Settings
            </button>
          </form>
        )}
      </main>

      {/* ==================== CREATE / EDIT VENDOR MODAL ==================== */}
      {vendorModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl animate-scale-in">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#FF7A00]" />
                <h2 className="text-base font-bold text-white">
                  {editingVendor ? 'Edit Vendor Account' : 'Create New Vendor'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setVendorModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveVendorSubmit}
              className="flex-1 overflow-y-auto p-5 space-y-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Shop Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={vShopName}
                    onChange={(e) => setVShopName(e.target.value)}
                    placeholder="e.g. Sharma Hardware & Fittings"
                    className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Owner Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={vOwnerName}
                    onChange={(e) => setVOwnerName(e.target.value)}
                    placeholder="e.g. Amit Sharma"
                    className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Phone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={vPhone}
                    onChange={(e) => setVPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    City *
                  </label>
                  <input
                    type="text"
                    required
                    value={vCity}
                    onChange={(e) => setVCity(e.target.value)}
                    placeholder="Dadri, Greater Noida"
                    className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Commission %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={vCommission}
                    onChange={(e) => setVCommission(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Login ID (Username / Email) *
                </label>
                <input
                  type="text"
                  required
                  value={vLoginId}
                  onChange={(e) => setVLoginId(e.target.value)}
                  placeholder="e.g. sharmahardware or amit@shop.com"
                  className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Password *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={vPassword}
                    onChange={(e) => setVPassword(e.target.value)}
                    className="flex-1 h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setVPassword(generateStrongPassword(10))}
                    className="h-10 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Auto-Generate</span>
                  </button>
                </div>
              </div>

              {vShopName && vLoginId && vPassword && (
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      buildCredentialsMessage({
                        shopName: vShopName.trim(),
                        loginId: vLoginId.trim().toLowerCase(),
                        password: vPassword.trim(),
                      }),
                      'Formatted credentials copied to clipboard!'
                    )
                  }
                  className="w-full h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-orange-300 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Credentials (WhatsApp Ready)</span>
                </button>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVendorModalOpen(false)}
                  className="h-10 px-4 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-[#E85D1A] hover:bg-[#F25C05] text-white text-xs font-bold"
                >
                  {editingVendor ? 'Save Vendor Changes' : 'Create Vendor Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== RESET VENDOR PASSWORD MODAL ==================== */}
      {resetPwVendor && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <form
            onSubmit={handleResetPasswordSubmit}
            className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl animate-scale-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Reset Password — {resetPwVendor.shopName}
              </h3>
              <button
                type="button"
                onClick={() => setResetPwVendor(null)}
                className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Login ID: <span className="font-mono text-slate-200">{resetPwVendor.loginId}</span>
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                required
                value={newResetPw}
                onChange={(e) => setNewResetPw(e.target.value)}
                className="flex-1 h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
              />
              <button
                type="button"
                onClick={() => setNewResetPw(generateStrongPassword(10))}
                className="h-10 px-3 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold"
              >
                Generate
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  copyText(
                    buildCredentialsMessage({
                      shopName: resetPwVendor.shopName,
                      loginId: resetPwVendor.loginId,
                      password: newResetPw.trim(),
                    }),
                    'Updated credentials copied!'
                  )
                }
                className="h-9 px-3 rounded-lg bg-slate-800 text-orange-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setResetPwVendor(null)}
                  className="h-9 px-3.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-[#E85D1A] text-white text-xs font-bold"
                >
                  Update Password
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== ADD / EDIT PRODUCT MODAL ==================== */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl animate-scale-in">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <h2 className="text-base font-bold text-white">
                {editingProduct ? 'Edit Marketplace Product' : 'Add Product'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveProductSubmit}
              className="flex-1 overflow-y-auto p-5 space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Assign to Vendor / Store
                </label>
                <select
                  value={pVendorId}
                  onChange={(e) => setPVendorId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value={IN_HOUSE_VENDOR_ID}>
                    {IN_HOUSE_VENDOR_NAME} (In-House)
                  </option>
                  {vendors.map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.shopName} ({v.isActive ? 'Active' : 'Suspended'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Product Title *
                </label>
                <input
                  type="text"
                  required
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  placeholder="e.g. Heavy Duty Brass Mortise Lock 8 Inch"
                  className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={pCategory}
                    onChange={(e) => {
                      setPCategory(e.target.value);
                      const c = categories.find((x) => x.id === e.target.value);
                      if (c?.subCategories[0]) setPSubCategory(c.subCategories[0]);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Sub-Category
                  </label>
                  <input
                    type="text"
                    value={pSubCategory}
                    onChange={(e) => setPSubCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    MRP (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={pMrp}
                    onChange={(e) => setPMrp(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Stock
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    MOQ
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={pMoq}
                    onChange={(e) => setPMoq(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Unit / Pack
                  </label>
                  <input
                    type="text"
                    value={pUnit}
                    onChange={(e) => setPUnit(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Approval Status
                  </label>
                  <select
                    value={pApproval}
                    onChange={(e) => setPApproval(e.target.value as ApprovalStatus)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    <option value="approved">Approved (Live)</option>
                    <option value="pending">Pending Approval</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </div>

              {/* Image URL / Upload */}
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-3">
                <div className="w-14 h-14 rounded-lg bg-white p-1 shrink-0">
                  <ProductImage
                    imageUrl={pImageUrl}
                    artworkKey={pArtworkKey}
                    alt="Preview"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex-1 space-y-2">
                  <input
                    type="url"
                    value={pImageUrl.startsWith('data:') ? '' : pImageUrl}
                    onChange={(e) => setPImageUrl(e.target.value)}
                    placeholder="Image URL (optional)"
                    className="w-full h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white"
                  />
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-[11px] font-semibold cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5 text-[#FF7A00]" />
                      <span>Upload Image</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLocalImageUpload}
                        className="hidden"
                      />
                    </label>
                    <select
                      value={pArtworkKey}
                      onChange={(e) => setPArtworkKey(e.target.value as ArtworkKey)}
                      className="h-7 px-2 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300"
                    >
                      {ARTWORK_OPTIONS.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={pDescription}
                  onChange={(e) => setPDescription(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white resize-none"
                />
              </div>

              {/* Specifications */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">
                    Specifications
                  </span>
                  <button
                    type="button"
                    onClick={() => setPSpecs((prev) => [...prev, { key: '', value: '' }])}
                    className="text-[11px] font-bold text-[#FF7A00]"
                  >
                    + Add Row
                  </button>
                </div>
                {pSpecs.map((spec, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={spec.key}
                      onChange={(e) =>
                        setPSpecs((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r))
                        )
                      }
                      placeholder="Key"
                      className="w-2/5 h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={spec.value}
                      onChange={(e) =>
                        setPSpecs((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, value: e.target.value } : r
                          )
                        )
                      }
                      placeholder="Value"
                      className="flex-1 h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setPSpecs((prev) => prev.filter((_, i) => i !== idx))}
                      className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={pIsActive}
                  onChange={(e) => setPIsActive(e.target.checked)}
                  className="w-4 h-4 accent-[#E85D1A]"
                />
                <span>Product Active on Storefront</span>
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="h-10 px-4 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-[#E85D1A] hover:bg-[#F25C05] text-white text-xs font-bold"
                >
                  {editingProduct ? 'Save Changes' : 'Publish Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM DELETE VENDOR ==================== */}
      {confirmDeleteVendor && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-5 text-center space-y-4">
            <h3 className="text-base font-bold text-white">Delete Vendor?</h3>
            <p className="text-xs text-slate-400">
              Remove <strong className="text-white">{confirmDeleteVendor.shopName}</strong>?
              They will lose portal access immediately and their products will no longer
              appear on the storefront.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteVendor(null)}
                className="h-10 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteVendor(confirmDeleteVendor.vendorId);
                  onShowToast(`Deleted vendor ${confirmDeleteVendor.shopName}`, 'info');
                  setConfirmDeleteVendor(null);
                }}
                className="h-10 rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                Delete Vendor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM DELETE PRODUCT ==================== */}
      {confirmDeleteProduct && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-5 text-center space-y-4">
            <h3 className="text-base font-bold text-white">Delete Product?</h3>
            <p className="text-xs text-slate-400">
              Permanently remove{' '}
              <strong className="text-white">{confirmDeleteProduct.name}</strong> from
              Firebase `/products`?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteProduct(null)}
                className="h-10 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteProduct(confirmDeleteProduct.id);
                  onShowToast('Product deleted', 'info');
                  setConfirmDeleteProduct(null);
                }}
                className="h-10 rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
