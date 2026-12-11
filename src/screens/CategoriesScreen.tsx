import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Category, Product } from '../types/store';
import { HardwareArtwork } from '../components/HardwareArtwork';
import { ProductCard } from '../components/ProductCard';

interface CategoriesScreenProps {
  categories: Category[];
  products: Product[];
  selectedCategoryId: string;
  selectedSubCategory: string;
  brandOptions: string[];
  selectedBrand: string;
  excludedVendorNames?: Set<string>;
  onSelectBrand: (brand: string) => void;
  getCartQty: (productId: string) => number;
  onSelectCategory: (categoryId: string, subCategory?: string) => void;
  onOpenProduct: (productId: string) => void;
  onAddToCart: (product: Product) => void;
  onUpdateCartQty: (product: Product, qty: number) => void;
}

function getCleanProductBrands(
  product: Product,
  excludedVendorNames?: Set<string>
): string[] {
  const vendorLower = (product.vendorName || '').trim().toLowerCase();
  const list: string[] = [];
  const pushIfClean = (raw?: string) => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (lower === vendorLower || excludedVendorNames?.has(lower)) return;
    list.push(trimmed);
  };
  pushIfClean((product as Product & { brand?: string }).brand);
  product.variants?.forEach((v) => pushIfClean(v.brand));
  product.specifications?.forEach((s) => {
    if (s.key?.trim().toLowerCase() === 'brand') pushIfClean(s.value);
  });
  return list;
}

export const CategoriesScreen: React.FC<CategoriesScreenProps> = ({
  categories,
  products,
  selectedCategoryId,
  selectedSubCategory,
  brandOptions,
  selectedBrand,
  excludedVendorNames,
  onSelectBrand,
  getCartQty,
  onSelectCategory,
  onOpenProduct,
  onAddToCart,
  onUpdateCartQty,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const sidebarItems = useMemo(
    () => [
      { id: 'all', name: 'All', artworkKey: 'cat-all' as const, subCategories: [] as string[] },
      ...categories,
    ],
    [categories]
  );

  const activeCategory = useMemo(
    () => sidebarItems.find((c) => c.id === selectedCategoryId) || sidebarItems[0],
    [sidebarItems, selectedCategoryId]
  );

  const subCategoryTabs = useMemo(() => {
    if (activeCategory.id === 'all') return [];
    const subs = Array.isArray(activeCategory.subCategories)
      ? activeCategory.subCategories
      : [];
    return ['All', ...subs];
  }, [activeCategory]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const selectedBrandLower = selectedBrand.trim().toLowerCase();
    return products.filter((p) => {
      const cleanBrands = getCleanProductBrands(p, excludedVendorNames);
      const catMatch =
        activeCategory.id === 'all' || p.categoryId === activeCategory.id;
      const subMatch =
        activeCategory.id === 'all' ||
        selectedSubCategory === 'All' ||
        p.subCategory === selectedSubCategory;
      const brandMatch =
        selectedBrand === 'all' ||
        cleanBrands.some((b) => b.toLowerCase() === selectedBrandLower);
      const queryMatch =
        !q ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.subCategory || '').toLowerCase().includes(q) ||
        cleanBrands.some((b) => b.toLowerCase().includes(q));
      return catMatch && subMatch && brandMatch && queryMatch;
    });
  }, [
    products,
    activeCategory.id,
    selectedSubCategory,
    selectedBrand,
    query,
    excludedVendorNames,
  ]);

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Top Bar matching reference video */}
      <header className="shrink-0 bg-white border-b border-neutral-100 safe-top z-20">
        <div className="h-[54px] px-4 flex items-center justify-between gap-2">
          {searchOpen ? (
            <div className="flex-1 flex items-center gap-2 bg-neutral-100 rounded-xl px-3 h-10">
              <Search className="w-4 h-4 text-neutral-400 shrink-0" />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search in categories..."
                className="flex-1 bg-transparent text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setQuery('');
                  setSearchOpen(false);
                }}
                className="w-7 h-7 flex items-center justify-center text-neutral-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <div className="w-10" />
              <h1 className="text-[17px] font-bold text-neutral-900 text-center">
                Categories
              </h1>
              <button
                type="button"
                aria-label="Search categories"
                onClick={() => setSearchOpen(true)}
                className="w-10 h-10 flex items-center justify-center text-neutral-700 hover:bg-neutral-100 rounded-full active:scale-95 transition"
              >
                <Search className="w-5 h-5" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Split-Pane Layout matching reference video */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Vertical Scrollable Category Sidebar */}
        <aside
          aria-label="Hardware Categories"
          className="w-[88px] shrink-0 bg-[#FAFAFA] border-r border-neutral-100 overflow-y-auto no-scrollbar py-2.5 flex flex-col gap-1.5"
        >
          {sidebarItems.map((cat) => {
            const isActive = cat.id === activeCategory.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id, 'All')}
                className={`relative w-full px-2 py-2.5 flex flex-col items-center text-center transition-colors ${
                  isActive ? 'bg-orange-50/90' : 'hover:bg-neutral-100/70'
                }`}
              >
                {/* Left orange active bar indicator */}
                {isActive && (
                  <span className="absolute left-0 top-2 bottom-2 w-[3.5px] rounded-r-full bg-[#E85D1A]" />
                )}
                <div
                  className={`w-12 h-12 rounded-xl p-1.5 flex items-center justify-center transition-all ${
                    isActive
                      ? 'bg-white ring-2 ring-[#FF7A00]/40 shadow-xs'
                      : 'bg-white border border-neutral-100'
                  }`}
                >
                  <HardwareArtwork artworkKey={cat.artworkKey} />
                </div>
                <span
                  className={`mt-1.5 text-[11px] leading-tight line-clamp-2 ${
                    isActive
                      ? 'font-bold text-[#E85D1A]'
                      : 'font-medium text-neutral-600'
                  }`}
                >
                  {cat.name}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Right Pane: Sub-Category Filter Buttons + Vendor Filter + 2-Column Product Cards */}
        <main className="flex-1 flex flex-col min-w-0 bg-white overflow-hidden">
          {subCategoryTabs.length > 0 && (
            <div className="shrink-0 px-3 pt-2.5 pb-2 border-b border-neutral-100 flex items-center gap-2 overflow-x-auto no-scrollbar">
              {subCategoryTabs.map((sub) => {
                const isSelected = selectedSubCategory === sub;
                return (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => onSelectCategory(activeCategory.id, sub)}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-[#FFF0E6] text-[#E85D1A] border border-[#FF7A00]/40'
                        : 'bg-neutral-100 text-neutral-600 border border-transparent hover:bg-neutral-200/70'
                    }`}
                  >
                    {sub}
                  </button>
                );
              })}
            </div>
          )}

          {brandOptions.length > 0 && (
            <div className="shrink-0 px-3 py-2 border-b border-neutral-100 flex items-center justify-between gap-2 bg-[#FAFAFB]">
              <span className="text-[11px] font-semibold text-neutral-500 shrink-0">
                Brand:
              </span>
              <select
                aria-label="Filter by Brand"
                value={selectedBrand}
                onChange={(e) => onSelectBrand(e.target.value)}
                className="flex-1 h-8 px-2.5 rounded-lg border border-neutral-200 bg-white text-[11.5px] font-semibold text-neutral-800 focus:outline-none focus:border-[#E85D1A]"
              >
                <option value="all">All Brands</option>
                {brandOptions.map((brand) => (
                  <option key={brand} value={brand}>
                    {brand}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex-1 overflow-y-auto no-scrollbar px-3 pt-3 pb-6">
            {filteredProducts.length === 0 ? (
              <div className="py-16 text-center px-4">
                <p className="text-sm font-semibold text-neutral-700">
                  {products.length === 0
                    ? 'No products available yet'
                    : 'No products found here'}
                </p>
                <p className="mt-1 text-xs text-neutral-400">
                  {products.length === 0
                    ? 'Products added by approved vendors will appear here automatically.'
                    : 'Try another sub-category or clear your search filter.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-2.5 gap-y-4">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    cartQty={getCartQty(product.id)}
                    compact
                    onOpen={onOpenProduct}
                    onAdd={onAddToCart}
                    onUpdateQty={onUpdateCartQty}
                  />
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
