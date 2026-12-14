import React, { useState } from 'react';
import { ArrowRight, Mail, Phone, ShieldCheck, Shirt, Sparkles, Truck } from 'lucide-react';
import type { Category, InventoryVariant, Language, Product, ProductReview, StoreConfig } from '../types/avitro';
import { TRANSLATIONS } from '../lib/i18n';
import { formatNpr, subscribeNewsletter } from '../lib/storeService';
import { GarmentVisual } from './GarmentVisual';

interface HomePageProps {
  lang: Language;
  config: StoreConfig;
  categories: Category[];
  products: Product[];
  inventory: InventoryVariant[];
  recentReviews: ProductReview[];
  onNavigate: (view: 'shop' | 'custom' | 'track' | 'account' | 'admin', opts?: { categoryId?: string; productId?: string }) => void;
}

export function HomePage({
  lang,
  config,
  categories,
  products,
  inventory,
  recentReviews,
  onNavigate,
}: HomePageProps) {
  const t = TRANSLATIONS[lang];
  const [activeTab, setActiveTab] = useState<'featured' | 'new' | 'best'>('featured');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [submittingNews, setSubmittingNews] = useState(false);

  const activeProducts = products.filter((p) => p.active);
  const showcaseProducts = activeProducts
    .filter((p) => {
      if (activeTab === 'featured') return p.featured || true;
      if (activeTab === 'new') return p.newArrival;
      return p.bestSeller;
    })
    .slice(0, 6);

  const getProductTotalStock = (productId: string) =>
    inventory.filter((v) => v.productId === productId).reduce((acc, v) => acc + v.currentStock, 0);

  const handleNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setSubmittingNews(true);
    setNewsletterStatus(null);
    try {
      await subscribeNewsletter(newsletterEmail);
      setNewsletterStatus({ type: 'ok', msg: 'Subscribed to AVITRO drop alerts.' });
      setNewsletterEmail('');
    } catch (err) {
      setNewsletterStatus({ type: 'err', msg: err instanceof Error ? err.message : 'Subscription failed.' });
    } finally {
      setSubmittingNews(false);
    }
  };

  return (
    <div className="bg-white text-zinc-950">
      {/* 1. HERO CAMPAIGN BANNER */}
      <section className="bg-zinc-950 text-white border-b border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <p className="text-xs font-medium tracking-wider text-lime-400">
                  {config.location} · Nepal Streetwear &amp; Print Studio
                </p>
                <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight leading-[0.95] uppercase [text-wrap:balance]">
                  {t.heroHeadline}
                </h1>
                <p className="text-base sm:text-lg text-zinc-300 max-w-xl leading-relaxed">
                  {t.heroSub}
                </p>
              </div>

              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onNavigate('shop')}
                    className="inline-flex items-center gap-2 bg-lime-400 text-zinc-950 px-6 py-3 text-sm font-semibold hover:bg-lime-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    {t.shopNow}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('custom')}
                    className="inline-flex items-center gap-2 border border-zinc-700 text-white px-6 py-3 text-sm font-semibold hover:border-lime-400 hover:text-lime-400 transition-colors whitespace-nowrap shrink-0"
                  >
                    {t.customPrintingCta}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-zinc-800 text-xs text-zinc-400">
                  <div>
                    <div className="text-white font-semibold">Hetauda Shop</div>
                    <div>Fast local &amp; Nepal delivery</div>
                  </div>
                  <div>
                    <div className="text-white font-semibold">Easy Payments</div>
                    <div>eSewa · Khalti · QR · Cash</div>
                  </div>
                  <div>
                    <div className="text-white font-semibold">Call or Email Us</div>
                    <div className="flex flex-col gap-0.5 mt-0.5">
                      <a
                        href={`tel:+977${(config.supportPhone || '9817215639').replace(/\D/g, '')}`}
                        className="text-lime-400 hover:underline font-mono-num font-medium"
                      >
                        {config.supportPhone || '9817215639'}
                      </a>
                      <a
                        href={`mailto:${config.supportEmail || 'Avitro123@gmail.com'}`}
                        className="text-zinc-300 hover:text-white underline-offset-2 hover:underline truncate"
                      >
                        {config.supportEmail || 'Avitro123@gmail.com'}
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-12 gap-4 items-stretch min-h-[340px]">
              <div className="col-span-8 relative overflow-hidden border border-zinc-800 bg-zinc-900">
                <img
                  src="/assets/aistudio/Avitro_Streetwear__Wear_Your_Identity_1e941c37.png"
                  alt="AVITRO Wear Your Identity campaign lookbook"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-zinc-200">
                  <span>AVITRO Studio Collection</span>
                  <span className="text-lime-400 font-medium">Hetauda, NP</span>
                </div>
              </div>
              <div className="col-span-4 relative overflow-hidden border border-zinc-800 bg-zinc-900 hidden sm:block">
                <img
                  src="/assets/aistudio/AVITRO_Define_Your_Style_Poster_94f285eb.png"
                  alt="AVITRO Define Your Style streetwear poster"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. CATEGORY DIRECTORY STRIP */}
      <section className="border-b border-zinc-200 bg-zinc-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="flex items-baseline justify-between mb-6">
            <h2 className="font-display text-2xl font-semibold tracking-tight uppercase">{t.shopByCategory}</h2>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="text-sm font-medium text-zinc-700 hover:text-zinc-950 underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Browse All Categories
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {categories
              .filter((c) => c.active)
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigate('shop', { categoryId: cat.id })}
                  className="text-left p-4 bg-white border border-zinc-200 hover:border-zinc-950 transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-zinc-950 truncate">
                      {lang === 'ne' && cat.nameNe ? cat.nameNe : cat.name}
                    </span>
                    <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-950 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <p className="text-xs text-zinc-500 mt-1 line-clamp-1">{cat.description}</p>
                </button>
              ))}
          </div>
        </div>
      </section>

      {/* 3. FEATURED / NEW ARRIVALS / BEST SELLERS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 pb-4 border-b border-zinc-200">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('featured')}
              className={`font-display text-xl sm:text-2xl uppercase tracking-tight transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'featured' ? 'text-zinc-950 underline decoration-lime-400 decoration-2 underline-offset-8' : 'text-zinc-400 hover:text-zinc-700'
              }`}
            >
              {t.featuredProducts}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('new')}
              className={`font-display text-xl sm:text-2xl uppercase tracking-tight transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'new' ? 'text-zinc-950 underline decoration-lime-400 decoration-2 underline-offset-8' : 'text-zinc-400 hover:text-zinc-700'
              }`}
            >
              {t.newArrivals}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('best')}
              className={`font-display text-xl sm:text-2xl uppercase tracking-tight transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'best' ? 'text-zinc-950 underline decoration-lime-400 decoration-2 underline-offset-8' : 'text-zinc-400 hover:text-zinc-700'
              }`}
            >
              {t.bestSellers}
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('shop')}
            className="text-sm font-medium text-zinc-950 hover:text-zinc-600 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            View Catalog
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {showcaseProducts.length === 0 ? (
          <div className="border border-zinc-200 bg-zinc-50 p-10 text-center space-y-3">
            <Shirt className="w-8 h-8 text-zinc-400 mx-auto" />
            <h3 className="font-semibold text-base text-zinc-950">No clothes added to this section yet</h3>
            <p className="text-sm text-zinc-600 max-w-md mx-auto">
              New clothes are coming soon. You can also send your own photo or logo to print on a T-shirt, hoodie, or jersey.
            </p>
            <div className="pt-2 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('custom')}
                className="px-4 py-2 bg-zinc-950 text-white text-sm font-medium hover:bg-zinc-800 transition-colors"
              >
                Print Custom Design
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {showcaseProducts.map((product) => {
              const totalStock = getProductTotalStock(product.id);
              return (
                <article
                  key={product.id}
                  onClick={() => onNavigate('shop', { productId: product.id })}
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
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-zinc-100">
                      <span className="font-mono-num font-semibold text-sm text-zinc-950">
                        {formatNpr(product.basePriceNpr)}
                      </span>
                      <span className="text-xs text-zinc-600 tabular-nums">
                        {totalStock > 0 ? `${totalStock} in stock` : 'Out of stock'}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. CUSTOM PRINTING PROMO & WHY CHOOSE AVITRO */}
      <section className="bg-zinc-950 text-white border-y border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 space-y-6 flex flex-col justify-between">
              <div className="space-y-4">
                <p className="text-xs font-medium text-lime-400">Hetauda Print Shop · Custom T-Shirts, Hoodies &amp; Jerseys</p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-tight [text-wrap:balance]">
                  {t.customSectionTitle}
                </h2>
                <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                  {t.customSectionSub}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-zinc-800 pt-6 text-sm">
                <div className="space-y-1">
                  <Sparkles className="w-4 h-4 text-lime-400" />
                  <div className="font-semibold">Clear Price First</div>
                  <p className="text-xs text-zinc-400">We share the exact shirt and print price before you pay.</p>
                </div>
                <div className="space-y-1">
                  <ShieldCheck className="w-4 h-4 text-lime-400" />
                  <div className="font-semibold">Private Design Notes</div>
                  <p className="text-xs text-zinc-400">Your team artwork and special notes stay strictly private.</p>
                </div>
                <div className="space-y-1">
                  <Truck className="w-4 h-4 text-lime-400" />
                  <div className="font-semibold">Home Delivery</div>
                  <p className="text-xs text-zinc-400">Pin your home on the map for quick delivery anywhere in Nepal.</p>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => onNavigate('custom')}
                  className="inline-flex items-center gap-2 bg-lime-400 text-zinc-950 px-6 py-3 text-sm font-semibold hover:bg-lime-300 transition-colors"
                >
                  Start Custom Print
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
              <div className="border border-zinc-800 overflow-hidden bg-zinc-900">
                <img
                  src="/assets/aistudio/Avitro_Identity_Business_Card_Mockup_b8cdde33.png"
                  alt="AVITRO brand identity and packaging"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="border border-zinc-800 overflow-hidden bg-zinc-900">
                <img
                  src="/assets/aistudio/AVITRO_Streetwear__Define_Your_Style_9de9ff66.png"
                  alt="AVITRO streetwear aesthetic showcase"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. VERIFIED REVIEWS & NEWSLETTER */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-7 space-y-6">
            <h2 className="font-display text-2xl font-semibold uppercase tracking-tight">{t.reviewsTitle}</h2>
            {recentReviews.length === 0 ? (
              <div className="border border-zinc-200 p-6 text-sm text-zinc-600">
                No customer reviews submitted yet. Verified buyers can leave product reviews directly on any product detail page.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {recentReviews.slice(0, 4).map((rev) => (
                  <div key={rev.id} className="border border-zinc-200 p-5 space-y-2">
                    <div className="flex items-center justify-between text-xs text-zinc-500">
                      <span className="font-semibold text-zinc-950">{rev.authorName}</span>
                      <span className="font-mono-num">{rev.rating}/5 ★</span>
                    </div>
                    <p className="text-sm text-zinc-700 leading-relaxed">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 border border-zinc-200 bg-zinc-50 p-6 sm:p-8 space-y-4">
            <h2 className="font-display text-2xl font-semibold uppercase tracking-tight">{t.newsletterTitle}</h2>
            <p className="text-sm text-zinc-600">{t.newsletterSub}</p>
            <form onSubmit={handleNewsletter} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="you@example.com"
                className="flex-1 px-3.5 py-2.5 bg-white border border-zinc-300 text-sm focus:outline-none focus:border-zinc-950"
              />
              <button
                type="submit"
                disabled={submittingNews}
                className="px-5 py-2.5 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {submittingNews ? 'Saving...' : t.subscribe}
              </button>
            </form>
            {newsletterStatus && (
              <p className={`text-xs font-medium ${newsletterStatus.type === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>
                {newsletterStatus.msg}
              </p>
            )}

            <div className="pt-4 border-t border-zinc-200 space-y-2 text-xs text-zinc-700">
              <div className="font-semibold text-zinc-950 uppercase tracking-wider">Contact AVITRO Store</div>
              <div className="flex flex-wrap items-center gap-4">
                <a
                  href={`tel:+977${(config.supportPhone || '9817215639').replace(/\D/g, '')}`}
                  className="inline-flex items-center gap-1.5 font-mono-num font-semibold text-zinc-950 hover:underline"
                >
                  <Phone className="w-3.5 h-3.5" />
                  {config.supportPhone || '9817215639'}
                </a>
                <a
                  href={`mailto:${config.supportEmail || 'Avitro123@gmail.com'}`}
                  className="inline-flex items-center gap-1.5 font-semibold text-zinc-950 hover:underline"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {config.supportEmail || 'Avitro123@gmail.com'}
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
