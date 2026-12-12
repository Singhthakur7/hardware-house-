import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Edit3,
  FolderTree,
  ImagePlus,
  Package,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  ArtworkKey,
  Category,
  Order,
  OrderStatus,
  Product,
  ProductSpec,
  PromoBanner,
  StoreSettings,
} from '../types/store';
import { formatRupees } from '../services/storeService';
import { ProductImage } from '../components/HardwareArtwork';
import {
  IN_HOUSE_VENDOR_ID,
  IN_HOUSE_VENDOR_NAME,
  sanitizeImageUrl,
} from '../config';

type AdminTab = 'products' | 'categories' | 'orders' | 'settings';

interface AdminPanelProps {
  products: Product[];
  categories: Category[];
  orders: Order[];
  banners: PromoBanner[];
  settings: StoreSettings;
  onClose: () => void;
  onSaveProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onToggleStock: (productId: string) => void;
  onSaveCategories: (categories: Category[]) => void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onSaveSettings: (settings: StoreSettings) => void;
  onSaveBanners: (banners: PromoBanner[]) => void;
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
];

const ORDER_STATUSES: OrderStatus[] = ['Pending', 'Confirmed', 'Shipped', 'Delivered'];

export const AdminPanel: React.FC<AdminPanelProps> = ({
  products,
  categories,
  orders,
  banners,
  settings,
  onClose,
  onSaveProduct,
  onDeleteProduct,
  onToggleStock,
  onSaveCategories,
  onUpdateOrderStatus,
  onSaveSettings,
  onSaveBanners,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [productSearch, setProductSearch] = useState('');

  // Product Form Modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productFormOpen, setProductFormOpen] = useState(false);

  const [pName, setPName] = useState('');
  const [pCategoryId, setPCategoryId] = useState(categories[0]?.id || 'fasteners');
  const [pSubCategory, setPSubCategory] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pMrp, setPMrp] = useState('');
  const [pUnit, setPUnit] = useState('1 Piece');
  const [pMoq, setPMoq] = useState('1');
  const [pDeliveryText, setPDeliveryText] = useState('Est. delivery in 3–5 days');
  const [pImageUrl, setPImageUrl] = useState('');
  const [pArtworkKey, setPArtworkKey] = useState<ArtworkKey>('drywall-screw');
  const [pDescription, setPDescription] = useState('');
  const [pInStock, setPInStock] = useState(true);
  const [pSpecs, setPSpecs] = useState<ProductSpec[]>([
    { key: 'Material', value: '' },
  ]);

  // Delete confirmation inside Admin (no window.confirm)
  const [pendingDeleteProductId, setPendingDeleteProductId] = useState<string | null>(null);

  // Category state
  const [newCatName, setNewCatName] = useState('');
  const [newSubByCat, setNewSubByCat] = useState<Record<string, string>>({});
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  // Settings form state
  const [sName, setSName] = useState(settings.storeName);
  const [sLocation, setSLocation] = useState(settings.location);
  const [sWhatsapp, setSWhatsapp] = useState(settings.whatsappNumber);
  const [sDisplayPhone, setSDisplayPhone] = useState(settings.displayPhone);
  const [sAddress, setSAddress] = useState(settings.address);
  const [sPin, setSPin] = useState(settings.adminPin);
  const [sFreeThreshold, setSFreeThreshold] = useState(
    String(settings.freeDeliveryThreshold)
  );
  const [sDeliveryCharge, setSDeliveryCharge] = useState(
    String(settings.deliveryCharge)
  );

  // Banner editor state
  const [bBadge, setBBadge] = useState('');
  const [bTitle, setBTitle] = useState('');
  const [bSubtitle, setBSubtitle] = useState('');
  const [bCta, setBCta] = useState('Shop Now');
  const [bCatId, setBCatId] = useState(categories[0]?.id || 'fasteners');

  const openAddProduct = () => {
    const firstCat = categories[0];
    setEditingProduct(null);
    setPName('');
    setPCategoryId(firstCat?.id || 'fasteners');
    setPSubCategory(firstCat?.subCategories[0] || 'General');
    setPPrice('');
    setPMrp('');
    setPUnit('1 Piece');
    setPMoq('1');
    setPDeliveryText('Est. delivery in 3–5 days');
    setPImageUrl('');
    setPArtworkKey('drywall-screw');
    setPDescription('');
    setPInStock(true);
    setPSpecs([
      { key: 'Material', value: '' },
      { key: 'Finish', value: '' },
    ]);
    setProductFormOpen(true);
  };

  const openEditProduct = (product: Product) => {
    setEditingProduct(product);
    setPName(product.name);
    setPCategoryId(product.categoryId);
    setPSubCategory(product.subCategory);
    setPPrice(String(product.price));
    setPMrp(String(product.mrp));
    setPUnit(product.unit);
    setPMoq(String(product.moq));
    setPDeliveryText(product.deliveryText);
    setPImageUrl(product.imageUrl || '');
    setPArtworkKey(product.artworkKey);
    setPDescription(product.description);
    setPInStock(product.inStock);
    setPSpecs(
      product.specifications.length > 0
        ? product.specifications.map((s) => ({ ...s }))
        : [{ key: '', value: '' }]
    );
    setProductFormOpen(true);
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

  const handleSubmitProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = Number(pPrice);
    const mrpNum = Number(pMrp) || priceNum;
    const moqNum = Math.max(1, Number(pMoq) || 1);

    if (!pName.trim() || Number.isNaN(priceNum) || priceNum <= 0) {
      onShowToast('Enter valid product name and price', 'error');
      return;
    }

    const cleanedSpecs = pSpecs
      .map((s) => ({ key: s.key.trim(), value: s.value.trim() }))
      .filter((s) => s.key && s.value);

    const productId = editingProduct ? editingProduct.id : `prod-${Date.now()}`;
    const trimmedName = pName.trim();
    const trimmedUnit = pUnit.trim() || '1 Piece';
    const safeImageUrl = sanitizeImageUrl(pImageUrl);
    const matchedCategory = categories.find((c) => c.id === pCategoryId);
    const nextStock = editingProduct?.stock ?? (pInStock ? 100 : 0);

    const nextProduct: Product = {
      id: productId,
      productId,
      vendorId: editingProduct?.vendorId || IN_HOUSE_VENDOR_ID,
      vendorName: editingProduct?.vendorName || IN_HOUSE_VENDOR_NAME,
      name: trimmedName,
      title: trimmedName,
      categoryId: pCategoryId,
      category: matchedCategory?.name || pCategoryId,
      subCategory: pSubCategory.trim() || 'General',
      vendorPrice: editingProduct?.vendorPrice ?? priceNum,
      sellingPrice: priceNum,
      price: priceNum,
      mrp: Math.max(priceNum, mrpNum),
      stock: nextStock,
      unit: trimmedUnit,
      moq: moqNum,
      inStock: pInStock,
      isActive: editingProduct?.isActive ?? true,
      approvalStatus: editingProduct?.approvalStatus || 'approved',
      ordersPlaced: editingProduct?.ordersPlaced || 'New Arrival',
      rating: editingProduct?.rating || '0.0 (0 reviews)',
      deliveryText: pDeliveryText.trim() || 'Est. delivery in 4–7 days',
      description:
        pDescription.trim() ||
        'Quality hardware supply sourced directly by Hardware House.',
      specifications: cleanedSpecs,
      variants:
        editingProduct?.variants && editingProduct.variants.length > 0
          ? editingProduct.variants
          : [
              {
                id: `${productId}-default`,
                label: trimmedUnit,
                unit: trimmedUnit,
                brand: editingProduct?.vendorName || IN_HOUSE_VENDOR_NAME,
                vendorPrice: editingProduct?.vendorPrice ?? priceNum,
                sellingPrice: priceNum,
                price: priceNum,
                mrp: Math.max(priceNum, mrpNum),
                stock: nextStock,
                sku: `HH-${productId.slice(-6).toUpperCase()}`,
              },
            ],
      imageUrl: safeImageUrl,
      images: safeImageUrl ? [safeImageUrl] : editingProduct?.images,
      artworkKey: pArtworkKey,
      popular: editingProduct?.popular ?? true,
      createdAt: editingProduct?.createdAt || new Date().toISOString(),
    };

    onSaveProduct(nextProduct);
    setProductFormOpen(false);
    onShowToast(
      editingProduct ? 'Product updated live!' : 'New product added to store!',
      'success'
    );
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) return;
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (categories.some((c) => c.id === id)) {
      onShowToast('Category already exists', 'error');
      return;
    }
    onSaveCategories([
      ...categories,
      {
        id,
        name,
        artworkKey: 'cat-fasteners',
        subCategories: ['General'],
      },
    ]);
    setNewCatName('');
    onShowToast(`Added category "${name}"`, 'success');
  };

  const handleRenameCategory = (catId: string) => {
    const trimmed = editingCatName.trim();
    if (!trimmed) return;
    onSaveCategories(
      categories.map((c) => (c.id === catId ? { ...c, name: trimmed } : c))
    );
    setEditingCatId(null);
    onShowToast('Category renamed', 'success');
  };

  const handleDeleteCategory = (catId: string) => {
    if (categories.length <= 1) {
      onShowToast('At least one category must remain', 'error');
      return;
    }
    onSaveCategories(categories.filter((c) => c.id !== catId));
    onShowToast('Category removed', 'info');
  };

  const handleAddSubCategory = (catId: string) => {
    const val = (newSubByCat[catId] || '').trim();
    if (!val) return;
    onSaveCategories(
      categories.map((c) =>
        c.id === catId && !c.subCategories.includes(val)
          ? { ...c, subCategories: [...c.subCategories, val] }
          : c
      )
    );
    setNewSubByCat((prev) => ({ ...prev, [catId]: '' }));
    onShowToast(`Added sub-category "${val}"`, 'success');
  };

  const handleRemoveSubCategory = (catId: string, sub: string) => {
    onSaveCategories(
      categories.map((c) =>
        c.id === catId
          ? { ...c, subCategories: c.subCategories.filter((s) => s !== sub) }
          : c
      )
    );
  };

  const handleSaveSettingsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = sPin.trim();
    if (cleanPin.length < 4) {
      onShowToast('Admin PIN must be at least 4 characters', 'error');
      return;
    }
    onSaveSettings({
      ...settings,
      storeName: sName.trim() || 'Hardware House',
      location: sLocation.trim() || 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001',
      whatsappNumber: sWhatsapp.replace(/\D/g, '') || '917830831124',
      displayPhone: sDisplayPhone.trim() || '+91 7830831124',
      supportPhone: sDisplayPhone.trim() || '+91 7830831124',
      address: sAddress.trim() || 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001',
      adminPin: cleanPin,
      freeDeliveryThreshold: Math.max(0, Number(sFreeThreshold) || 1500),
      deliveryCharge: Math.max(0, Number(sDeliveryCharge) || 60),
    });
    onShowToast('Store settings saved & synced live!', 'success');
  };

  const handleAddBanner = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bTitle.trim()) {
      onShowToast('Enter a banner headline', 'error');
      return;
    }
    const nextBanner: PromoBanner = {
      id: `banner-${Date.now()}`,
      badge: bBadge.trim().toUpperCase() || 'SPECIAL OFFER',
      title: bTitle.trim(),
      subtitle: bSubtitle.trim() || 'Direct wholesale pricing at Hardware House',
      ctaText: bCta.trim() || 'Shop Now',
      targetCategoryId: bCatId,
      accentFrom: '#FF7A00',
      accentTo: '#D9480F',
      artworkKey: 'drywall-screw',
    };
    onSaveBanners([nextBanner, ...banners]);
    setBBadge('');
    setBTitle('');
    setBSubtitle('');
    onShowToast('Promotional banner added!', 'success');
  };

  const filteredProducts = products.filter((p) => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.name || '').toLowerCase().includes(q) ||
      (p.subCategory || '').toLowerCase().includes(q)
    );
  });

  const selectedCatObj = categories.find((c) => c.id === pCategoryId);

  return (
    <div className="flex flex-col h-full bg-[#F6F7F9]">
      {/* Admin Top Header */}
      <header className="shrink-0 bg-neutral-900 text-white safe-top z-20">
        <div className="h-[56px] px-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Exit Admin Panel"
              className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-white active:scale-95 transition shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[15.5px] font-bold truncate">
                Admin Dashboard
              </h1>
              <p className="text-[11px] text-neutral-400 truncate">
                {settings.storeName} · Live Store Sync
              </p>
            </div>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#E85D1A] text-white shrink-0">
            {products.length} Items
          </span>
        </div>

        {/* 4 Clean Admin Tabs */}
        <div className="grid grid-cols-4 border-t border-white/10">
          {(
            [
              { id: 'products', label: 'Products', Icon: Package },
              { id: 'categories', label: 'Categories', Icon: FolderTree },
              { id: 'orders', label: `Orders (${orders.length})`, Icon: ShoppingBag },
              { id: 'settings', label: 'Settings', Icon: Settings },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`py-2.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-semibold border-b-2 transition ${
                  active
                    ? 'border-[#FF7A00] text-[#FF7A00] bg-white/5'
                    : 'border-transparent text-neutral-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-full px-1">{label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-4 pb-8">
        {/* TAB 1: PRODUCTS */}
        {activeTab === 'products' && (
          <div className="space-y-3.5">
            <div className="flex items-center gap-2">
              <div className="flex-1 relative">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search products..."
                  className="w-full h-10 pl-9 pr-3 bg-white rounded-xl border border-neutral-200 text-xs focus:outline-none focus:border-[#E85D1A]"
                />
              </div>
              <button
                type="button"
                onClick={openAddProduct}
                className="h-10 px-3.5 rounded-xl bg-[#E85D1A] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 active:scale-95 transition"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  className="bg-white rounded-2xl border border-neutral-200/80 p-3 flex items-center gap-3 shadow-2xs"
                >
                  <div className="w-14 h-14 rounded-xl bg-neutral-100 p-1.5 shrink-0">
                    <ProductImage
                      imageUrl={product.imageUrl}
                      artworkKey={product.artworkKey}
                      alt={product.name}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-bold text-neutral-900 line-clamp-1">
                      {product.name}
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                      ₹{product.price}{' '}
                      <span className="line-through text-neutral-400">
                        ₹{product.mrp}
                      </span>{' '}
                      · MOQ {product.moq} · {product.unit}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleStock(product.id)}
                        className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md border ${
                          product.inStock
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {product.inStock ? 'In Stock' : 'Out of Stock'}
                      </button>
                      <span className="text-[10.5px] text-neutral-400">
                        {product.specifications.length} specs
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Edit ${product.name}`}
                      onClick={() => openEditProduct(product)}
                      className="w-8 h-8 rounded-lg bg-neutral-100 text-neutral-700 flex items-center justify-center active:scale-95"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${product.name}`}
                      onClick={() => setPendingDeleteProductId(product.id)}
                      className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center active:scale-95"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2: CATEGORIES */}
        {activeTab === 'categories' && (
          <div className="space-y-4">
            <form
              onSubmit={handleAddCategory}
              className="bg-white rounded-2xl border border-neutral-200/80 p-3.5 flex items-center gap-2"
            >
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="New main category (e.g. Power Tools)"
                className="flex-1 h-10 px-3 rounded-xl border border-neutral-200 text-xs focus:outline-none focus:border-[#E85D1A]"
              />
              <button
                type="submit"
                className="h-10 px-3.5 rounded-xl bg-[#E85D1A] text-white text-xs font-bold shrink-0"
              >
                Add
              </button>
            </form>

            <div className="space-y-3">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="bg-white rounded-2xl border border-neutral-200/80 p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    {editingCatId === cat.id ? (
                      <div className="flex-1 flex items-center gap-2">
                        <input
                          type="text"
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          className="flex-1 h-9 px-3 rounded-lg border border-[#E85D1A] text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameCategory(cat.id)}
                          className="w-9 h-9 rounded-lg bg-[#E85D1A] text-white flex items-center justify-center"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <h3 className="text-[14px] font-bold text-neutral-900">
                            {cat.name}
                          </h3>
                          <p className="text-[11px] text-neutral-400">
                            {cat.subCategories.length} sub-categories
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setEditingCatName(cat.name);
                            }}
                            className="w-8 h-8 rounded-lg bg-neutral-100 text-neutral-700 flex items-center justify-center"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat.id)}
                            className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Sub-category chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {cat.subCategories.map((sub) => (
                      <span
                        key={sub}
                        className="inline-flex items-center gap-1 bg-neutral-100 text-neutral-700 text-[11px] font-semibold px-2.5 py-1 rounded-lg"
                      >
                        {sub}
                        <button
                          type="button"
                          aria-label={`Remove ${sub}`}
                          onClick={() => handleRemoveSubCategory(cat.id, sub)}
                          className="text-neutral-400 hover:text-rose-600"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>

                  {/* Add sub-category */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newSubByCat[cat.id] || ''}
                      onChange={(e) =>
                        setNewSubByCat((prev) => ({
                          ...prev,
                          [cat.id]: e.target.value,
                        }))
                      }
                      placeholder="Add sub-category..."
                      className="flex-1 h-9 px-3 rounded-lg border border-neutral-200 text-xs focus:outline-none focus:border-[#E85D1A]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddSubCategory(cat.id)}
                      className="h-9 px-3 rounded-lg bg-neutral-900 text-white text-xs font-bold"
                    >
                      + Sub
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: ORDERS */}
        {activeTab === 'orders' && (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <div className="py-16 text-center bg-white rounded-2xl border border-neutral-200/80 p-6">
                <ShoppingBag className="w-10 h-10 text-neutral-300 mx-auto mb-2" />
                <p className="text-sm font-bold text-neutral-800">No Orders Yet</p>
                <p className="mt-1 text-xs text-neutral-500">
                  Customer orders placed from the storefront Cart will appear here
                  instantly.
                </p>
              </div>
            ) : (
              orders.map((order) => (
                <div
                  key={order.id}
                  className="bg-white rounded-2xl border border-neutral-200/80 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[14px] font-extrabold text-neutral-900 tabular-nums">
                        {order.id}
                      </p>
                      <p className="text-[11px] text-neutral-500">
                        {order.customerName} · +91 {order.mobile}
                      </p>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        {order.address} · {order.paymentMode}
                      </p>
                    </div>
                    <span className="text-[14px] font-extrabold text-[#E85D1A] tabular-nums">
                      {formatRupees(order.total, true)}
                    </span>
                  </div>

                  <div className="bg-neutral-50 rounded-xl p-2.5 text-xs space-y-1">
                    {order.items.map((item, idx) => (
                      <div key={idx} className="flex justify-between gap-2">
                        <span className="truncate text-neutral-700">
                          {item.name} × {item.quantity}
                        </span>
                        <span className="font-bold text-neutral-900 shrink-0 tabular-nums">
                          ₹{item.subtotal}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* One-tap Order Status Updater */}
                  <div>
                    <p className="text-[10.5px] font-semibold text-neutral-500 mb-1.5">
                      Update Order Status:
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {ORDER_STATUSES.map((st) => {
                        const active = order.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onUpdateOrderStatus(order.id, st)}
                            className={`py-1.5 rounded-lg text-[10.5px] font-bold transition ${
                              active
                                ? 'bg-[#E85D1A] text-white shadow-xs'
                                : 'bg-neutral-100 text-neutral-600'
                            }`}
                          >
                            {st}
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

        {/* TAB 4: STORE SETTINGS & BANNERS */}
        {activeTab === 'settings' && (
          <div className="space-y-4">
            <form
              onSubmit={handleSaveSettingsSubmit}
              className="bg-white rounded-2xl border border-neutral-200/80 p-4 space-y-3"
            >
              <h2 className="text-[14.5px] font-bold text-neutral-900">
                Store Configuration
              </h2>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Store Name
                  </label>
                  <input
                    type="text"
                    value={sName}
                    onChange={(e) => setSName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Location Caption
                  </label>
                  <input
                    type="text"
                    value={sLocation}
                    onChange={(e) => setSLocation(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    WhatsApp Digits (91...)
                  </label>
                  <input
                    type="tel"
                    value={sWhatsapp}
                    onChange={(e) => setSWhatsapp(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Display Phone
                  </label>
                  <input
                    type="text"
                    value={sDisplayPhone}
                    onChange={(e) => setSDisplayPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Full Store Address
                </label>
                <input
                  type="text"
                  value={sAddress}
                  onChange={(e) => setSAddress(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Admin PIN
                  </label>
                  <input
                    type="text"
                    value={sPin}
                    onChange={(e) => setSPin(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Free Del. (₹)
                  </label>
                  <input
                    type="number"
                    value={sFreeThreshold}
                    onChange={(e) => setSFreeThreshold(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Del. Fee (₹)
                  </label>
                  <input
                    type="number"
                    value={sDeliveryCharge}
                    onChange={(e) => setSDeliveryCharge(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#E85D1A] text-white font-bold text-xs active:scale-[0.985] transition"
              >
                Save Store Settings
              </button>
            </form>

            {/* Promotional Banners Manager */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 p-4 space-y-3">
              <h2 className="text-[14.5px] font-bold text-neutral-900">
                Promotional Banners ({banners.length})
              </h2>

              <form onSubmit={handleAddBanner} className="space-y-2.5 pb-3 border-b border-neutral-100">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={bBadge}
                    onChange={(e) => setBBadge(e.target.value)}
                    placeholder="Tag (e.g. FESTIVE SALE)"
                    className="h-9 px-3 rounded-lg border border-neutral-200 text-xs"
                  />
                  <select
                    value={bCatId}
                    onChange={(e) => setBCatId(e.target.value)}
                    className="h-9 px-2.5 rounded-lg border border-neutral-200 text-xs bg-white"
                  >
                    <option value="all">All Hardware</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={bTitle}
                  onChange={(e) => setBTitle(e.target.value)}
                  placeholder="Banner headline *"
                  className="w-full h-9 px-3 rounded-lg border border-neutral-200 text-xs"
                />
                <input
                  type="text"
                  value={bSubtitle}
                  onChange={(e) => setBSubtitle(e.target.value)}
                  placeholder="Short description..."
                  className="w-full h-9 px-3 rounded-lg border border-neutral-200 text-xs"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={bCta}
                    onChange={(e) => setBCta(e.target.value)}
                    placeholder="Button text"
                    className="flex-1 h-9 px-3 rounded-lg border border-neutral-200 text-xs"
                  />
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-neutral-900 text-white text-xs font-bold"
                  >
                    + Add Banner
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {banners.map((b) => (
                  <div
                    key={b.id}
                    className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-100 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-neutral-900 truncate">
                        {b.title}
                      </p>
                      <p className="text-[11px] text-neutral-500 truncate">
                        {b.badge} · {b.ctaText}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (banners.length <= 1) {
                          onShowToast('Keep at least one banner', 'error');
                          return;
                        }
                        onSaveBanners(banners.filter((item) => item.id !== b.id));
                        onShowToast('Banner deleted', 'info');
                      }}
                      className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal with Dynamic Specifications Builder */}
      {productFormOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] animate-fade-in">
          <div className="w-full max-w-[430px] bg-white rounded-t-3xl max-h-[92dvh] flex flex-col animate-slide-up shadow-2xl">
            <div className="px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between shrink-0">
              <h2 className="text-[16px] font-bold text-neutral-900">
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button
                type="button"
                onClick={() => setProductFormOpen(false)}
                className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitProduct}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 safe-bottom"
            >
              <div>
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="e.g. Zincline Drywall Screw 25*3.5 Grey (1000Pcs)"
                  className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs focus:outline-none focus:border-[#E85D1A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Category
                  </label>
                  <select
                    value={pCategoryId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPCategoryId(nextId);
                      const cat = categories.find((c) => c.id === nextId);
                      if (cat && cat.subCategories[0]) {
                        setPSubCategory(cat.subCategories[0]);
                      }
                    }}
                    className="w-full h-10 px-2.5 rounded-xl border border-neutral-200 text-xs bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Sub-Category
                  </label>
                  <input
                    type="text"
                    list="admin-subcategories"
                    value={pSubCategory}
                    onChange={(e) => setPSubCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                  />
                  <datalist id="admin-subcategories">
                    {(selectedCatObj?.subCategories || []).map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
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
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs tabular-nums"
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
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs tabular-nums"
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
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Unit / Pack Size
                  </label>
                  <input
                    type="text"
                    value={pUnit}
                    onChange={(e) => setPUnit(e.target.value)}
                    placeholder="1000 Pcs / 1 Pair"
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Delivery Text
                  </label>
                  <input
                    type="text"
                    value={pDeliveryText}
                    onChange={(e) => setPDeliveryText(e.target.value)}
                    placeholder="Est. delivery in 4–7 days"
                    className="w-full h-10 px-3 rounded-xl border border-neutral-200 text-xs"
                  />
                </div>
              </div>

              {/* Image URL + Local Upload Preview + Fallback Artwork Selector */}
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200/80 space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl bg-white border border-neutral-200 p-1 shrink-0">
                    <ProductImage
                      imageUrl={pImageUrl}
                      artworkKey={pArtworkKey}
                      alt="Preview"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <input
                      type="url"
                      value={pImageUrl.startsWith('data:') ? '' : pImageUrl}
                      onChange={(e) => setPImageUrl(e.target.value)}
                      placeholder="Paste Image URL (optional)"
                      className="w-full h-8 px-2.5 rounded-lg border border-neutral-200 bg-white text-[11px]"
                    />
                    <div className="flex items-center gap-2">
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
                      {pImageUrl && (
                        <button
                          type="button"
                          onClick={() => setPImageUrl('')}
                          className="text-[11px] font-semibold text-rose-600"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold text-neutral-500 mb-1">
                    Default Hardware Artwork (Fallback)
                  </label>
                  <select
                    value={pArtworkKey}
                    onChange={(e) => setPArtworkKey(e.target.value as ArtworkKey)}
                    className="w-full h-8 px-2.5 rounded-lg border border-neutral-200 bg-white text-[11px]"
                  >
                    {ARTWORK_OPTIONS.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={pDescription}
                  onChange={(e) => setPDescription(e.target.value)}
                  placeholder="Describe material grade, application, and box contents..."
                  className="w-full p-3 rounded-xl border border-neutral-200 text-xs resize-none"
                />
              </div>

              {/* Dynamic Specifications Builder */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-bold text-neutral-900">
                    Product Specifications
                  </label>
                  <button
                    type="button"
                    onClick={() => setPSpecs((prev) => [...prev, { key: '', value: '' }])}
                    className="text-[11px] font-bold text-[#E85D1A] flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Spec Row</span>
                  </button>
                </div>

                {pSpecs.map((spec, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={spec.key}
                      onChange={(e) =>
                        setPSpecs((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, key: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Key (e.g. Head)"
                      className="w-[42%] h-9 px-2.5 rounded-lg border border-neutral-200 text-xs"
                    />
                    <input
                      type="text"
                      value={spec.value}
                      onChange={(e) =>
                        setPSpecs((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, value: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Value (e.g. Bugle head)"
                      className="flex-1 h-9 px-2.5 rounded-lg border border-neutral-200 text-xs"
                    />
                    <button
                      type="button"
                      aria-label="Remove spec row"
                      onClick={() =>
                        setPSpecs((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="w-8 h-9 rounded-lg bg-neutral-100 text-neutral-500 flex items-center justify-center shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-neutral-800 pt-1">
                <input
                  type="checkbox"
                  checked={pInStock}
                  onChange={(e) => setPInStock(e.target.checked)}
                  className="w-4 h-4 accent-[#E85D1A]"
                />
                <span>Product is currently In Stock</span>
              </label>

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#E85D1A] text-white font-bold text-sm active:scale-[0.985] transition"
              >
                {editingProduct ? 'Save Product Changes' : 'Publish Product Live'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Custom Delete Product Confirmation Modal (WebView-safe, no window.confirm) */}
      {pendingDeleteProductId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 animate-fade-in">
          <div className="w-full max-w-[320px] bg-white rounded-3xl p-5 shadow-2xl animate-scale-in text-center">
            <h3 className="text-[16px] font-bold text-neutral-900">Delete Product?</h3>
            <p className="mt-1.5 text-xs text-neutral-500">
              This removes the item immediately from the live storefront catalog.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDeleteProductId(null)}
                className="h-10 rounded-xl bg-neutral-100 text-neutral-700 font-semibold text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteProduct(pendingDeleteProductId);
                  setPendingDeleteProductId(null);
                  onShowToast('Product deleted', 'info');
                }}
                className="h-10 rounded-xl bg-rose-600 text-white font-bold text-xs"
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
