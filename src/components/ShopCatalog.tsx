import React, { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, ArrowLeft, Check, Ruler } from 'lucide-react';
import type { Category, InventoryVariant, Language, Product, ProductReview } from '../types/avitro';
import { TRANSLATIONS } from '../lib/i18n';
import { formatNpr, fetchProductReviews, submitProductReview } from '../lib/storeService';
import { GarmentVisual } from './GarmentVisual';

interface ShopCatalogProps {
  lang: Language;
  categories: Category[];
  products: Product[];
  inventory: InventoryVariant[];
  initialCategoryId?: string;
  selectedProductId?: string | null;
  onSelectProduct: (productId: string | null) => void;
  onAddToCart: (product: Product, color: string, size: string, quantity: number, variantId: string) => void;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
}

export function ShopCatalog({
  lang,
  categories,
  products,
  inventory,
  initialCategoryId = 'all',
  selectedProductId,
  onSelectProduct,
  onAddToCart,
  isSignedIn,
  onRequireSignIn,
}: ShopCatalogProps) {
  const t = TRANSLATIONS[lang];
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryId || 'all');
  const [sizeFilter, setSizeFilter] = useState('all');
  const [colorFilter, setColorFilter] = useState('all');
  const [maxPrice, setMaxPrice] = useState<number>(10000);
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc'>('featured');

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const allColors = useMemo(() => {
    const set = new Set<string>();
    activeProducts.forEach((p) => p.colors.forEach((c) => set.add(c)));
    return Array.from(set);
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts
      .filter((p) => {
        if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
        if (sizeFilter !== 'all' && !p.sizes.includes(sizeFilter)) return false;
        if (colorFilter !== 'all' && !p.colors.includes(colorFilter)) return false;
        if (p.basePriceNpr > maxPrice) return false;
        if (q && !p.name.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q) && !p.description.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price-asc') return a.basePriceNpr - b.basePriceNpr;
        if (sortBy === 'price-desc') return b.basePriceNpr - a.basePriceNpr;
        return Number(Boolean(b.featured)) - Number(Boolean(a.featured));
      });
  }, [activeProducts, categoryFilter, sizeFilter, colorFilter, maxPrice, search, sortBy]);

  const selectedProduct = useMemo(
    () => activeProducts.find((p) => p.id === selectedProductId) || null,
    [activeProducts, selectedProductId],
  );

  if (selectedProduct) {
    return (
      <ProductDetailView
        lang={lang}
        product={selectedProduct}
        relatedProducts={activeProducts.filter((p) => p.id !== selectedProduct.id && p.categoryId === selectedProduct.categoryId).slice(0, 3)}
        inventory={inventory}
        onBack={() => onSelectProduct(null)}
        onSelectRelated={(id) => onSelectProduct(id)}
        onAddToCart={onAddToCart}
        isSignedIn={isSignedIn}
        onRequireSignIn={onRequireSignIn}
      />
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-zinc-200">
        <div>
          <p className="text-xs text-zinc-500">AVITRO Shop · Delivery Across Nepal</p>
          <h1 className="font-display text-4xl font-bold uppercase tracking-tight mt-1">All Clothes</h1>
        </div>
        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-72">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-zinc-950"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'featured' | 'price-asc' | 'price-desc')}
            className="px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-zinc-950"
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 bg-zinc-50 border border-zinc-200">
        <div>
          <label className="block text-xs font-medium text-zinc-600 mb-1">Category</label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-zinc-950"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-600 mb-1">Size</label>
          <select
            value={sizeFilter}
            onChange={(e) => setSizeFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-zinc-950"
          >
            <option value="all">All Sizes</option>
            {['S', 'M', 'L', 'XL', 'XXL'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-600 mb-1">Color</label>
          <select
            value={colorFilter}
            onChange={(e) => setColorFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-zinc-950"
          >
            <option value="all">All Colors</option>
            {allColors.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="flex items-center justify-between text-xs font-medium text-zinc-600 mb-1">
            <span>Max Price</span>
            <span className="font-mono-num text-zinc-950">{formatNpr(maxPrice)}</span>
          </label>
          <input
            type="range"
            min={500}
            max={10000}
            step={100}
            value={maxPrice}
            onChange={(e) => setMaxPrice(Number(e.target.value))}
            className="w-full accent-zinc-950 mt-1.5"
          />
        </div>
      </div>

      {filteredProducts.length === 0 ? (
        <div className="border border-zinc-200 p-12 text-center space-y-2 bg-white">
          <SlidersHorizontal className="w-6 h-6 text-zinc-400 mx-auto" />
          <p className="font-semibold text-zinc-950">No matching products found</p>
          <p className="text-sm text-zinc-600">
            {activeProducts.length === 0
              ? 'No products are currently published in the store catalog.'
              : 'Try clearing some category, size, color, or price filters.'}
          </p>
          {(categoryFilter !== 'all' || sizeFilter !== 'all' || colorFilter !== 'all' || search) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('all');
                setSizeFilter('all');
                setColorFilter('all');
                setMaxPrice(10000);
              }}
              className="mt-2 px-4 py-2 bg-zinc-950 text-white text-xs font-medium hover:bg-zinc-800"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {filteredProducts.map((product) => {
            const totalStock = inventory
              .filter((v) => v.productId === product.id)
              .reduce((acc, v) => acc + v.currentStock, 0);
            return (
              <article
                key={product.id}
                onClick={() => onSelectProduct(product.id)}
                className="group cursor-pointer border border-zinc-200 bg-white hover:border-zinc-950 transition-all hover:-translate-y-0.5 flex flex-col"
              >
                <div className="aspect-[4/3] w-full overflow-hidden border-b border-zinc-200">
                  <GarmentVisual
                    name={product.name}
                    categoryName={product.categoryName}
                    color={product.colors[0] || 'Black'}
                    imageUrl={product.imageUrl}
                    isPlaceholder={product.isPlaceholderImage}
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-zinc-500">
                      <span>{product.categoryName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{product.sku}</span>
                    </div>
                    <h3 className="mt-1 font-semibold text-base text-zinc-950 group-hover:underline underline-offset-4">
                      {product.name}
                    </h3>
                    <p className="text-xs text-zinc-500 mt-1">
                      Sizes: {product.sizes.join(', ')} · Colors: {product.colors.join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-zinc-100">
                    <span className="font-mono-num font-semibold text-sm text-zinc-950">
                      {formatNpr(product.basePriceNpr)}
                    </span>
                    <span className={`text-xs tabular-nums font-medium ${totalStock > 0 ? 'text-zinc-600' : 'text-red-600'}`}>
                      {totalStock > 0 ? `${totalStock} left` : 'Out of stock'}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ProductDetailView({
  lang,
  product,
  relatedProducts,
  inventory,
  onBack,
  onSelectRelated,
  onAddToCart,
  isSignedIn,
  onRequireSignIn,
}: {
  lang: Language;
  product: Product;
  relatedProducts: Product[];
  inventory: InventoryVariant[];
  onBack: () => void;
  onSelectRelated: (id: string) => void;
  onAddToCart: (product: Product, color: string, size: string, quantity: number, variantId: string) => void;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
}) {
  const t = TRANSLATIONS[lang];
  const [selectedColor, setSelectedColor] = useState(product.colors[0] || 'Black');
  const [selectedSize, setSelectedSize] = useState(product.sizes[0] || 'M');
  const [quantity, setQuantity] = useState(1);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewError, setReviewError] = useState('');

  React.useEffect(() => {
    setSelectedColor(product.colors[0] || 'Black');
    setSelectedSize(product.sizes[0] || 'M');
    setQuantity(1);
    setLoadingReviews(true);
    fetchProductReviews(product.id)
      .then(setReviews)
      .catch(() => setReviews([]))
      .finally(() => setLoadingReviews(false));
  }, [product]);

  const activeVariant = inventory.find(
    (v) =>
      v.productId === product.id &&
      v.color.toLowerCase() === selectedColor.toLowerCase() &&
      v.size.toLowerCase() === selectedSize.toLowerCase(),
  );

  const stockAvailable = activeVariant ? activeVariant.currentStock : 0;

  const handleAdd = () => {
    if (!activeVariant || stockAvailable < quantity) return;
    onAddToCart(product, selectedColor, selectedSize, quantity, activeVariant.id);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1800);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    if (!comment.trim()) return;
    setReviewError('');
    try {
      await submitProductReview(product.id, rating, comment, false);
      setComment('');
      const refreshed = await fetchProductReviews(product.id);
      setReviews(refreshed);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to post review.');
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-14">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-zinc-950"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Catalog
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-6 lg:sticky lg:top-24 border border-zinc-200 aspect-[4/3] overflow-hidden">
          <GarmentVisual
            name={product.name}
            categoryName={product.categoryName}
            color={selectedColor}
            imageUrl={product.imageUrl}
            isPlaceholder={product.isPlaceholderImage}
          />
        </div>

        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-2 border-b border-zinc-200 pb-5">
            <div className="flex items-center gap-2 text-xs text-zinc-500">
              <span>{product.categoryName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{activeVariant?.sku || product.sku}</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-tight">{product.name}</h1>
            <div className="flex items-baseline gap-4 pt-1">
              <span className="font-mono-num text-2xl font-semibold text-zinc-950">
                {formatNpr(product.basePriceNpr)}
              </span>
              <span className={`text-xs font-medium tabular-nums ${stockAvailable > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                {stockAvailable > 0 ? `${stockAvailable} available (${selectedColor} / ${selectedSize})` : 'Out of stock for this color & size'}
              </span>
            </div>
          </div>

          <p className="text-sm text-zinc-700 leading-relaxed">{product.description}</p>

          {/* Color Selector */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-zinc-950">
              Color: <span className="font-normal text-zinc-600">{selectedColor}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {product.colors.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSelectedColor(c)}
                  className={`px-3.5 py-2 text-xs font-medium border transition-colors ${
                    selectedColor === c
                      ? 'border-zinc-950 bg-zinc-950 text-white'
                      : 'border-zinc-300 bg-white text-zinc-800 hover:border-zinc-950'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* Size Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-950">
                Size: <span className="font-normal text-zinc-600">{selectedSize}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowSizeGuide(!showSizeGuide)}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 underline underline-offset-4"
              >
                <Ruler className="w-3.5 h-3.5" />
                {t.sizeGuide}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {product.sizes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSelectedSize(s)}
                  className={`min-w-[44px] px-3 py-2 text-xs font-semibold border transition-colors ${
                    selectedSize === s
                      ? 'border-zinc-950 bg-zinc-950 text-white'
                      : 'border-zinc-300 bg-white text-zinc-800 hover:border-zinc-950'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            {showSizeGuide && (
              <div className="p-4 border border-zinc-200 bg-zinc-50 text-xs space-y-2">
                <p className="font-semibold text-zinc-950">AVITRO Standard Garment Measurements (Inches)</p>
                <p className="text-zinc-600">{product.sizeGuideNote || 'Regular & Oversized fit reference'}</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-mono-num">
                    <thead>
                      <tr className="border-b border-zinc-200 text-zinc-500">
                        <th className="py-1">Size</th>
                        <th className="py-1">Chest</th>
                        <th className="py-1">Length</th>
                        <th className="py-1">Shoulder</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      <tr><td className="py-1">S</td><td>38&quot;</td><td>27&quot;</td><td>17.5&quot;</td></tr>
                      <tr><td className="py-1">M</td><td>40&quot;</td><td>28&quot;</td><td>18.5&quot;</td></tr>
                      <tr><td className="py-1">L</td><td>42&quot;</td><td>29&quot;</td><td>19.5&quot;</td></tr>
                      <tr><td className="py-1">XL</td><td>44&quot;</td><td>30&quot;</td><td>20.5&quot;</td></tr>
                      <tr><td className="py-1">XXL</td><td>46&quot;</td><td>31&quot;</td><td>21.5&quot;</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Quantity & Add to Bag */}
          <div className="flex items-center gap-3 pt-2">
            <div className="flex items-center border border-zinc-300">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="px-3 py-2.5 text-sm font-semibold hover:bg-zinc-100"
              >
                -
              </button>
              <span className="px-4 py-2.5 text-sm font-mono-num">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(Math.max(1, stockAvailable), q + 1))}
                className="px-3 py-2.5 text-sm font-semibold hover:bg-zinc-100"
              >
                +
              </button>
            </div>
            <button
              type="button"
              disabled={!activeVariant || stockAvailable < quantity}
              onClick={handleAdd}
              className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-6 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-zinc-500 transition-colors"
            >
              {addedFeedback ? (
                <>
                  <Check className="w-4 h-4 text-lime-400" />
                  Added to Cart
                </>
              ) : stockAvailable > 0 ? (
                t.addToCart
              ) : (
                t.outOfStock
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Customer Reviews */}
      <div className="border-t border-zinc-200 pt-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-2xl font-semibold uppercase tracking-tight">Customer Reviews ({reviews.length})</h2>
          {loadingReviews ? (
            <p className="text-sm text-zinc-500">Loading reviews...</p>
          ) : reviews.length === 0 ? (
            <p className="text-sm text-zinc-600">No reviews yet for this item. Be the first to review it.</p>
          ) : (
            <div className="space-y-3">
              {reviews.map((rev) => (
                <div key={rev.id} className="border border-zinc-200 p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-950">{rev.authorName}</span>
                    <span className="font-mono-num text-zinc-700">{rev.rating}/5 ★</span>
                  </div>
                  <p className="text-sm text-zinc-700">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleReviewSubmit} className="lg:col-span-5 border border-zinc-200 bg-zinc-50 p-6 space-y-4">
          <h3 className="font-semibold text-sm">Write a Review</h3>
          <div>
            <label className="block text-xs text-zinc-600 mb-1">Rating</label>
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white"
            >
              <option value={5}>5 — Excellent</option>
              <option value={4}>4 — Good</option>
              <option value={3}>3 — Fair</option>
              <option value={2}>2 — Below Expectations</option>
              <option value={1}>1 — Poor</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-600 mb-1">Comment</label>
            <textarea
              rows={3}
              required
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share fabric quality, fit, or print impression..."
              className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white"
            />
          </div>
          {reviewError && <p className="text-xs text-red-600">{reviewError}</p>}
          <button
            type="submit"
            className="w-full py-2.5 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800"
          >
            {isSignedIn ? 'Post Review' : 'Sign In to Post Review'}
          </button>
        </form>
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <div className="border-t border-zinc-200 pt-10 space-y-6">
          <h2 className="font-display text-2xl font-semibold uppercase tracking-tight">Related Products</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {relatedProducts.map((rel) => (
              <div
                key={rel.id}
                onClick={() => onSelectRelated(rel.id)}
                className="cursor-pointer border border-zinc-200 hover:border-zinc-950 transition-colors"
              >
                <div className="aspect-[4/3] border-b border-zinc-200">
                  <GarmentVisual
                    name={rel.name}
                    categoryName={rel.categoryName}
                    color={rel.colors[0] || 'Black'}
                    imageUrl={rel.imageUrl}
                    isPlaceholder={rel.isPlaceholderImage}
                  />
                </div>
                <div className="p-4 flex items-center justify-between">
                  <span className="font-semibold text-sm">{rel.name}</span>
                  <span className="font-mono-num text-xs font-semibold">{formatNpr(rel.basePriceNpr)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
