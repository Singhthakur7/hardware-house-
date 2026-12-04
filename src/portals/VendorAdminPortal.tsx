import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Edit3,
  Eye,
  EyeOff,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  Package,
  PhoneCall,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ArtworkKey,
  Category,
  Order,
  Product,
  StoreSettings,
  Vendor,
  VendorItemStatus,
} from '../types/store';
import { SESSION_KEYS, sanitizeImageUrl } from '../config';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  formatRupees,
  openExternalSafe,
} from '../services/storeService';
import { BrandLogo, ProductImage, WhatsAppIcon } from '../components/HardwareArtwork';

type VendorTab = 'overview' | 'products' | 'orders' | 'profile';

interface VendorAdminPortalProps {
  vendors: Vendor[];
  products: Product[];
  orders: Order[];
  categories: Category[];
  settings: StoreSettings;
  onBackToStore: () => void;
  onSaveProduct: (product: Product) => Promise<void>;
  onUpdateProduct: (productId: string, patch: Partial<Product>) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onUpdateVendorOrderStatus: (
    order: Order,
    vendorId: string,
    status: VendorItemStatus
  ) => Promise<void>;
  onShowToast: (text: string, type?: 'success' | 'info' | 'error') => void;
}

const FULFILLMENT_STEPS: { id: VendorItemStatus; label: string }[] = [
  { id: 'pending', label: 'Pending' },
  { id: 'packed', label: 'Packed' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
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
  categories,
  settings,
  onBackToStore,
  onSaveProduct,
  onUpdateProduct,
  onDeleteProduct,
  onUpdateVendorOrderStatus,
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

  // Product Form Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pCategory, setPCategory] = useState(categories[0]?.id || 'fasteners');
  const [pSubCategory, setPSubCategory] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pMrp, setPMrp] = useState('');
  const [pStock, setPStock] = useState('25');
  const [pUnit, setPUnit] = useState('1 Piece');
  const [pMoq, setPMoq] = useState('1');
  const [pImageUrl, setPImageUrl] = useState('');
  const [pArtworkKey, setPArtworkKey] = useState<ArtworkKey>('drywall-screw');
  const [pDescription, setPDescription] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);

  // Live resolve vendor from Firebase /vendors
  const activeVendor = useMemo(() => {
    if (!loggedInVendorId) return null;
    return vendors.find((v) => v.vendorId === loggedInVendorId) || null;
  }, [vendors, loggedInVendorId]);

  // Immediately enforce suspension if Super Admin blocks vendor while signed in
  useEffect(() => {
    if (!loggedInVendorId) return;
    if (vendors.length === 0) return; // wait for sync
    const found = vendors.find((v) => v.vendorId === loggedInVendorId);
    if (!found) {
      setLoggedInVendorId(null);
      try {
        window.localStorage.removeItem(SESSION_KEYS.vendorAdmin);
      } catch {
        // ignore
      }
      return;
    }
    if (!found.isActive) {
      setLoggedInVendorId(null);
      setLoginError(
        'Your vendor account is suspended. Please contact Hardware House Admin.'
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
    return products.filter((p) => p.vendorId === activeVendor.vendorId);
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

  // Filter orders to ONLY those containing at least one item for this vendor,
  // and strip ALL other vendors' items before rendering!
  const myOrders = useMemo(() => {
    if (!activeVendor) return [];
    return orders
      .map((order) => {
        const ownItems = order.items.filter(
          (i) => i.vendorId === activeVendor.vendorId
        );
        if (ownItems.length === 0) return null;
        const ownSubtotal = ownItems.reduce((sum, i) => sum + i.subtotal, 0);
        return {
          order,
          ownItems,
          ownSubtotal,
          currentStatus: ownItems[0].vendorItemStatus || 'pending',
        };
      })
      .filter(Boolean) as {
      order: Order;
      ownItems: Order['items'];
      ownSubtotal: number;
      currentStatus: VendorItemStatus;
    }[];
  }, [orders, activeVendor]);

  const vendorStats = useMemo(() => {
    const lowOrOutOfStock = myProducts.filter(
      (p) => !p.inStock || p.stock <= 5
    ).length;
    const totalSales = myOrders.reduce((sum, entry) => {
      if (entry.order.orderStatus === 'Cancelled') return sum;
      return sum + entry.ownSubtotal;
    }, 0);
    return {
      totalProducts: myProducts.length,
      lowOrOutOfStock,
      totalOrders: myOrders.length,
      totalSales,
    };
  }, [myProducts, myOrders]);

  // --- Login Handler (No Registration Allowed) ---
  const handleVendorLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedId = loginId.trim().toLowerCase();
    const matched = vendors.find(
      (v) => v.loginId.toLowerCase() === cleanedId && v.password === password
    );

    if (!matched) {
      setLoginError('Invalid Login ID or Password.');
      return;
    }

    if (!matched.isActive) {
      setLoginError(
        'Your vendor account is suspended. Please contact Hardware House Admin.'
      );
      return;
    }

    setLoginError('');
    setLoggedInVendorId(matched.vendorId);
    try {
      window.localStorage.setItem(SESSION_KEYS.vendorAdmin, matched.vendorId);
    } catch {
      // ignore
    }
    onShowToast(`Welcome, ${matched.shopName}!`, 'success');
  };

  const handleLogout = () => {
    setLoggedInVendorId(null);
    setPassword('');
    try {
      window.localStorage.removeItem(SESSION_KEYS.vendorAdmin);
    } catch {
      // ignore
    }
    onShowToast('Logged out of Vendor Panel', 'info');
  };

  // --- Own Product CRUD (strictly scoped to activeVendor.vendorId) ---
  const openAddProduct = () => {
    setEditingProduct(null);
    setPTitle('');
    setPCategory(categories[0]?.id || 'fasteners');
    setPSubCategory(categories[0]?.subCategories[0] || 'General');
    setPPrice('');
    setPMrp('');
    setPStock('25');
    setPUnit('1 Piece');
    setPMoq('1');
    setPImageUrl('');
    setPArtworkKey('drywall-screw');
    setPDescription('');
    setProductModalOpen(true);
  };

  const openEditProduct = (product: Product) => {
    if (!activeVendor || product.vendorId !== activeVendor.vendorId) return;
    setEditingProduct(product);
    setPTitle(product.name);
    setPCategory(product.categoryId);
    setPSubCategory(product.subCategory);
    setPPrice(String(product.price));
    setPMrp(String(product.mrp));
    setPStock(String(product.stock));
    setPUnit(product.unit);
    setPMoq(String(product.moq));
    setPImageUrl(product.imageUrl || '');
    setPArtworkKey(product.artworkKey);
    setPDescription(product.description);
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
        onShowToast('Product photo uploaded', 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveOwnProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVendor) return;
    const priceNum = Number(pPrice);
    const mrpNum = Number(pMrp) || priceNum;
    const stockNum = Math.max(0, Number(pStock) || 0);
    const moqNum = Math.max(1, Number(pMoq) || 1);

    if (!pTitle.trim() || Number.isNaN(priceNum) || priceNum <= 0) {
      onShowToast('Please enter a valid title and price', 'error');
      return;
    }

    const cleanImg = sanitizeImageUrl(pImageUrl);
    const productId = editingProduct ? editingProduct.id : `prod_${Date.now()}`;
    const approvalStatus = editingProduct
      ? editingProduct.approvalStatus
      : settings.requireProductApproval
      ? 'pending'
      : 'approved';

    const payload: Product = {
      id: productId,
      productId,
      vendorId: activeVendor.vendorId,
      vendorName: activeVendor.shopName,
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
      isActive: editingProduct ? editingProduct.isActive : true,
      approvalStatus,
      ordersPlaced: editingProduct?.ordersPlaced || 'New Arrival',
      rating: editingProduct?.rating || '0.0 (0 reviews)',
      deliveryText: editingProduct?.deliveryText || 'Est. delivery in 3–5 days',
      description:
        pDescription.trim() ||
        `Genuine hardware product supplied by ${activeVendor.shopName}.`,
      specifications: editingProduct?.specifications || [],
      imageUrl: cleanImg,
      images: cleanImg ? [cleanImg] : [],
      artworkKey: pArtworkKey,
      popular: true,
      createdAt: editingProduct?.createdAt || new Date().toISOString(),
    };

    await onSaveProduct(payload);
    setProductModalOpen(false);
    onShowToast(
      editingProduct
        ? 'Product updated!'
        : approvalStatus === 'pending'
        ? 'Product submitted for Super Admin approval'
        : 'Product published live to Hardware House!',
      'success'
    );
  };

  // ==================== INVITE-ONLY LOGIN SCREEN (NO SIGN-UP) ====================
  if (!activeVendor) {
    return (
      <div className="min-h-[100dvh] bg-neutral-100 text-neutral-900 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 shadow-xl">
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 hover:text-neutral-900 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Store</span>
            </button>
            <span className="text-[11px] font-bold text-[#E85D1A]">
              Vendor Portal
            </span>
          </div>

          <div className="flex items-center gap-3.5 mb-6">
            <BrandLogo className="w-12 h-12 shrink-0" />
            <div>
              <h1 className="text-xl font-extrabold text-neutral-950 tracking-tight">
                Vendor Login
              </h1>
              <p className="text-xs text-neutral-500 mt-0.5">
                {settings.storeName} Seller &amp; Inventory Desk
              </p>
            </div>
          </div>

          <form onSubmit={handleVendorLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Login ID / Email
              </label>
              <input
                type="text"
                required
                value={loginId}
                onChange={(e) => {
                  setLoginId(e.target.value);
                  if (loginError) setLoginError('');
                }}
                placeholder="Enter your assigned Login ID"
                className="w-full h-11 px-3.5 rounded-xl border border-neutral-200 text-sm text-neutral-900 focus:outline-none focus:border-[#E85D1A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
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
                  placeholder="Enter your password"
                  className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-neutral-200 text-sm text-neutral-900 focus:outline-none focus:border-[#E85D1A]"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label="Toggle password visibility"
                  className="w-10 h-11 flex items-center justify-center text-neutral-400 hover:text-neutral-700 absolute right-0 top-0"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
              Sign In to Vendor Panel
            </button>
          </form>

          {/* Mandatory Footer Note — Strictly NO Sign-Up Option */}
          <div className="mt-6 pt-4 border-t border-neutral-100 text-center space-y-2">
            <p className="text-xs font-medium text-neutral-500">
              Vendor accounts are created by Hardware House Admin only.
            </p>
            <button
              type="button"
              onClick={() =>
                openExternalSafe(
                  buildWhatsAppUrl(
                    settings.whatsappNumber,
                    `Hello ${settings.storeName} Admin, I would like to request a Vendor account.`
                  )
                )
              }
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#16A34A] hover:underline"
            >
              <WhatsAppIcon className="w-3.5 h-3.5" />
              <span>Contact Admin ({settings.displayPhone})</span>
            </button>
          </div>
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
              <h1 className="text-sm sm:text-base font-extrabold text-neutral-950 truncate">
                {activeVendor.shopName}
              </h1>
              <p className="text-[11px] text-neutral-500 truncate">
                {settings.storeName} Vendor Panel · {activeVendor.city}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
                id: 'products',
                label: `My Products (${myProducts.length})`,
                Icon: Package,
              },
              {
                id: 'orders',
                label: `My Orders (${myOrders.length})`,
                Icon: ShoppingBag,
              },
              { id: 'profile', label: 'My Profile', Icon: UserCheck },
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
                <p className="text-xs font-medium text-orange-100">
                  Verified Hardware House Partner
                </p>
                <h2 className="text-xl font-extrabold mt-0.5">
                  {activeVendor.shopName}
                </h2>
                <p className="text-xs text-orange-100 mt-1">
                  Owner: {activeVendor.ownerName} · Commission:{' '}
                  {activeVendor.commissionPercent}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('products');
                  openAddProduct();
                }}
                className="h-10 px-4 rounded-xl bg-white text-[#E85D1A] text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Product</span>
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-4">
                <p className="text-xs font-medium text-neutral-500">
                  Total Own Products
                </p>
                <p className="mt-2 text-2xl font-extrabold text-neutral-950 tabular-nums">
                  {vendorStats.totalProducts}
                </p>
              </div>
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-4">
                <p className="text-xs font-medium text-neutral-500">
                  Low / Out of Stock
                </p>
                <p className="mt-2 text-2xl font-extrabold text-amber-600 tabular-nums">
                  {vendorStats.lowOrOutOfStock}
                </p>
              </div>
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-4">
                <p className="text-xs font-medium text-neutral-500">Own Orders</p>
                <p className="mt-2 text-2xl font-extrabold text-neutral-950 tabular-nums">
                  {vendorStats.totalOrders}
                </p>
              </div>
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-4">
                <p className="text-xs font-medium text-neutral-500">
                  Own Total Sales
                </p>
                <p className="mt-2 text-2xl font-extrabold text-[#16A34A] tabular-nums">
                  {formatRupees(vendorStats.totalSales)}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: MY PRODUCTS MANAGER ==================== */}
        {activeTab === 'products' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search your products..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl bg-white border border-neutral-200 text-xs focus:outline-none focus:border-[#E85D1A]"
                />
              </div>
              <button
                type="button"
                onClick={openAddProduct}
                className="h-10 px-4 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Product</span>
              </button>
            </div>

            {filteredMyProducts.length === 0 ? (
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-10 text-center">
                <Package className="w-10 h-10 text-neutral-300 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-neutral-900">
                  No products listed yet
                </h3>
                <p className="mt-1 text-xs text-neutral-500">
                  Add your hardware items here. They will automatically appear under{' '}
                  <strong>{activeVendor.shopName}</strong>.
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
                          className={`text-[10.5px] font-bold shrink-0 ${
                            product.approvalStatus === 'approved'
                              ? 'text-[#16A34A]'
                              : product.approvalStatus === 'pending'
                              ? 'text-amber-600'
                              : 'text-rose-600'
                          }`}
                        >
                          {product.approvalStatus === 'approved'
                            ? 'Live'
                            : product.approvalStatus === 'pending'
                            ? 'Pending Approval'
                            : 'Rejected'}
                        </span>
                      </div>

                      <p className="text-xs font-extrabold text-[#E85D1A] tabular-nums">
                        ₹{product.price}{' '}
                        <span className="text-neutral-400 line-through font-normal">
                          ₹{product.mrp}
                        </span>{' '}
                        <span className="text-neutral-500 font-normal">
                          · Stock: {product.stock} · MOQ {product.moq}
                        </span>
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            if (product.vendorId !== activeVendor.vendorId) return;
                            const nextActive = !product.isActive;
                            await onUpdateProduct(product.id, {
                              isActive: nextActive,
                              inStock: nextActive && product.stock > 0,
                            });
                            onShowToast(
                              nextActive
                                ? 'Product set Active'
                                : 'Product marked Out of Stock / Inactive',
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
                          <span>Edit</span>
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

        {/* ==================== TAB 3: MY ORDERS MANAGER (STRICTLY ISOLATED) ==================== */}
        {activeTab === 'orders' && (
          <div className="space-y-3.5">
            {myOrders.length === 0 ? (
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-10 text-center">
                <ShoppingBag className="w-10 h-10 text-neutral-300 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-neutral-900">No orders yet</h3>
                <p className="mt-1 text-xs text-neutral-500">
                  When customers order items from {activeVendor.shopName}, only your
                  items and subtotal will appear here.
                </p>
              </div>
            ) : (
              myOrders.map(({ order, ownItems, ownSubtotal, currentStatus }) => (
                <div
                  key={order.orderId}
                  className="bg-white border border-neutral-200/80 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-neutral-950 tabular-nums">
                        {order.orderId}
                      </p>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        {order.customerName} · +91 {order.phone} · {order.address}
                      </p>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        {order.createdAt} · {order.paymentMethod}
                      </p>
                    </div>
                    <div className="sm:text-right">
                      <p className="text-[11px] text-neutral-500">Your Subtotal</p>
                      <p className="text-base font-extrabold text-[#E85D1A] tabular-nums">
                        {formatRupees(ownSubtotal, true)}
                      </p>
                    </div>
                  </div>

                  {/* Strictly ONLY this vendor's line items */}
                  <div className="bg-neutral-50 border border-neutral-100 rounded-xl divide-y divide-neutral-200/60">
                    {ownItems.map((item, idx) => (
                      <div
                        key={`${order.orderId}-own-${idx}`}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="font-semibold text-neutral-800 truncate">
                          {item.title} ({item.unit}) × {item.qty}
                        </span>
                        <span className="font-bold text-neutral-950 tabular-nums shrink-0">
                          ₹{item.subtotal.toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Fulfillment Status Controls */}
                  <div>
                    <p className="text-[11px] font-semibold text-neutral-500 mb-1.5">
                      Update Fulfillment Status:
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {FULFILLMENT_STEPS.map(({ id, label }) => {
                        const active = currentStatus === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={async () => {
                              await onUpdateVendorOrderStatus(
                                order,
                                activeVendor.vendorId,
                                id
                              );
                              onShowToast(
                                `Order ${order.orderId} updated to ${label}`,
                                'success'
                              );
                            }}
                            className={`h-8 rounded-lg text-[11px] font-bold transition ${
                              active
                                ? 'bg-[#E85D1A] text-white'
                                : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* ==================== TAB 4: MY PROFILE (READ-ONLY) ==================== */}
        {activeTab === 'profile' && (
          <div className="max-w-xl bg-white border border-neutral-200/80 rounded-2xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-neutral-950">
                Vendor Shop Profile (Read-Only)
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Account credentials and commission terms are managed by{' '}
                {settings.storeName} Super Admin.
              </p>
            </div>

            <div className="divide-y divide-neutral-100 text-xs">
              {[
                { label: 'Shop Name', value: activeVendor.shopName },
                { label: 'Owner Name', value: activeVendor.ownerName },
                { label: 'Login ID', value: activeVendor.loginId },
                { label: 'Phone', value: activeVendor.phone || 'Not provided' },
                { label: 'City', value: activeVendor.city },
                {
                  label: 'Assigned Commission',
                  value: `${activeVendor.commissionPercent}%`,
                },
                {
                  label: 'Account Status',
                  value: activeVendor.isActive ? 'Active' : 'Suspended',
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <span className="text-neutral-500 font-medium">{row.label}</span>
                  <span className="font-bold text-neutral-900">{row.value}</span>
                </div>
              ))}
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() =>
                  openExternalSafe(
                    buildWhatsAppUrl(
                      settings.whatsappNumber,
                      `Hello ${settings.storeName} Super Admin, I am ${activeVendor.ownerName} (${activeVendor.shopName}). I need assistance with my vendor account / password.`
                    )
                  )
                }
                className="flex-1 h-11 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <WhatsAppIcon className="w-4 h-4" />
                <span>WhatsApp Super Admin</span>
              </button>
              <button
                type="button"
                onClick={() => openExternalSafe(buildTelUrl(settings.whatsappNumber))}
                className="flex-1 h-11 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Call Admin ({settings.displayPhone})</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* ==================== ADD / EDIT OWN PRODUCT MODAL ==================== */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-lg bg-white rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl animate-scale-in">
            <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-bold text-neutral-950">
                  {editingProduct ? 'Edit Product' : 'Add New Product'}
                </h2>
                <p className="text-[11px] text-neutral-500">
                  Listed under: <strong>{activeVendor.shopName}</strong>
                  {!editingProduct && settings.requireProductApproval
                    ? ' · Requires Admin Approval'
                    : ''}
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
              className="flex-1 overflow-y-auto p-5 space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Product Title *
                </label>
                <input
                  type="text"
                  required
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  placeholder="e.g. Heavy Brass Tower Bolt 10 Inch"
                  className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs focus:outline-none focus:border-[#E85D1A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Category
                  </label>
                  <select
                    value={pCategory}
                    onChange={(e) => {
                      setPCategory(e.target.value);
                      const c = categories.find((x) => x.id === e.target.value);
                      if (c?.subCategories[0]) setPSubCategory(c.subCategories[0]);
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
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    MRP (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={pMrp}
                    onChange={(e) => setPMrp(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Stock Qty
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    MOQ
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={pMoq}
                    onChange={(e) => setPMoq(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Unit / Pack Size
                </label>
                <input
                  type="text"
                  value={pUnit}
                  onChange={(e) => setPUnit(e.target.value)}
                  placeholder="e.g. 1 Piece / 1000 Pcs Box"
                  className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                />
              </div>

              {/* Image URL / Upload */}
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center gap-3">
                <div className="w-14 h-14 rounded-lg bg-white border border-neutral-200 p-1 shrink-0">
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
                    placeholder="Paste Image URL (optional)"
                    className="w-full h-8 px-2.5 rounded-lg bg-white border border-neutral-200 text-[11px]"
                  />
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-neutral-300 text-[11px] font-semibold text-neutral-700 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5 text-[#E85D1A]" />
                      <span>Upload Photo</span>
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
                      className="h-7 px-2 rounded-lg bg-white border border-neutral-200 text-[11px] text-neutral-600"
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
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={pDescription}
                  onChange={(e) => setPDescription(e.target.value)}
                  placeholder="Material, dimensions, finish, and packing details..."
                  className="w-full p-3 rounded-xl border border-neutral-200 text-xs resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="h-10 px-4 rounded-xl bg-neutral-100 text-neutral-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-[#E85D1A] hover:bg-[#D45012] text-white text-xs font-bold"
                >
                  {editingProduct ? 'Save Changes' : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM DELETE OWN PRODUCT ==================== */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-xs bg-white rounded-2xl p-5 text-center space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-neutral-950">Delete Product?</h3>
            <p className="text-xs text-neutral-500">
              Remove <strong>{confirmDelete.name}</strong> from your shop catalog?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="h-10 rounded-xl bg-neutral-100 text-neutral-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (confirmDelete.vendorId === activeVendor.vendorId) {
                    await onDeleteProduct(confirmDelete.id);
                    onShowToast('Product deleted', 'info');
                  }
                  setConfirmDelete(null);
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
