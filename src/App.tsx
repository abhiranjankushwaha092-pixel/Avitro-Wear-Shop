import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { APIProvider } from '@vis.gl/react-google-maps';
import { ShoppingBag, X } from 'lucide-react';
import {
  auth,
  logOut,
  signInWithGoogle,
  testFirestoreConnection,
} from './lib/firebase';
import {
  DEFAULT_STORE_CONFIG,
  fetchCategories,
  fetchCoupons,
  fetchInventory,
  fetchMyCustomPrintRequests,
  fetchMyOrders,
  fetchPrivateProfile,
  fetchProducts,
  fetchStoreConfig,
  fetchSupportThreads,
  publishE2EEPublicKey,
  syncUserOnAuth,
} from './lib/storeService';
import { ensureUserE2EEIdentity, type StoredKeyRecord } from './lib/e2ee';
import { DEFAULT_CATEGORIES, TRANSLATIONS } from './lib/i18n';
import type {
  CartItem,
  Category,
  Coupon,
  CustomPrintRequest,
  InventoryVariant,
  Language,
  OrderRecord,
  Product,
  StoreConfig,
  SupportThread,
  UserProfilePrivate,
} from './types/avitro';
import { AvitroLogoMark } from './components/GarmentVisual';
import { HomePage } from './components/HomePage';
import { ShopCatalog } from './components/ShopCatalog';
import { CustomPrintingPage } from './components/CustomPrintingPage';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { OrderTrackingPage } from './components/OrderTrackingPage';
import { CustomerDashboard } from './components/CustomerDashboard';
import { AdminDashboard } from './components/AdminDashboard';

type AppView = 'home' | 'shop' | 'custom' | 'track' | 'account' | 'admin' | 'checkout';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [view, setView] = useState<AppView>('home');
  const [showAnnouncement, setShowAnnouncement] = useState(true);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // Auth & E2EE state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [e2eeKeyRecord, setE2eeKeyRecord] = useState<StoredKeyRecord | null>(null);
  const [authNotice, setAuthNotice] = useState<{ code: string; message: string } | null>(null);

  // Storefront data
  const [config, setConfig] = useState<StoreConfig>(DEFAULT_STORE_CONFIG);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<InventoryVariant[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [gatewayStatus, setGatewayStatus] = useState<{
    esewaMode: string;
    khaltiConfigured: boolean;
    maxUploadMb: number;
  }>({ esewaMode: 'sandbox', khaltiConfigured: false, maxUploadMb: 10 });

  // Customer data
  const [profile, setProfile] = useState<UserProfilePrivate | null>(null);
  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [myCustomReqs, setMyCustomReqs] = useState<CustomPrintRequest[]>([]);
  const [supportThreads, setSupportThreads] = useState<SupportThread[]>([]);

  // Navigation / Selection state
  const [shopCategoryFilter, setShopCategoryFilter] = useState<string>('all');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [trackOrderIdPrefill, setTrackOrderIdPrefill] = useState('');

  // Cart & Coupon
  const [cartOpen, setCartOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('avitro_cart_v1');
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  // Payment redirect callback state
  const [callbackOutcome, setCallbackOutcome] = useState<'esewa-success' | 'esewa-failed' | 'khalti-callback' | null>(null);
  const [callbackOrderId, setCallbackOrderId] = useState<string | null>(null);
  const [callbackEncodedData, setCallbackEncodedData] = useState<string | null>(null);
  const [callbackPidx, setCallbackPidx] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem('avitro_cart_v1', JSON.stringify(cart));
  }, [cart]);

  // Parse URL params for deep links & gateway callbacks
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentParam = params.get('payment');
    const orderIdParam = params.get('orderId');
    const viewParam = params.get('view') as AppView | null;

    if (
      (paymentParam === 'esewa-success' || paymentParam === 'esewa-failed' || paymentParam === 'khalti-callback') &&
      orderIdParam
    ) {
      setCallbackOutcome(paymentParam);
      setCallbackOrderId(orderIdParam);
      setCallbackEncodedData(params.get('data'));
      setCallbackPidx(params.get('pidx'));
      setView('checkout');
      window.history.replaceState({}, '', '/');
    } else if (viewParam && ['home', 'shop', 'custom', 'track', 'account', 'admin'].includes(viewParam)) {
      setView(viewParam);
    }
  }, []);

  const refreshPublicStore = useCallback(async () => {
    try {
      const [cfg, cats, prods, inv] = await Promise.all([
        fetchStoreConfig(),
        fetchCategories(),
        fetchProducts(),
        fetchInventory(),
      ]);
      setConfig(cfg);
      setCategories(cats);
      setProducts(prods);
      setInventory(inv);
    } catch (err) {
      console.error('Store refresh error:', err);
    }
  }, []);

  const refreshUserAccountData = useCallback(
    async (uid: string) => {
      try {
        const [prof, ords, cprs, thrs, coups] = await Promise.all([
          fetchPrivateProfile(uid),
          fetchMyOrders(uid),
          fetchMyCustomPrintRequests(uid),
          fetchSupportThreads(false),
          fetchCoupons(),
        ]);
        setProfile(prof);
        setMyOrders(ords);
        setMyCustomReqs(cprs);
        setSupportThreads(thrs);
        setCoupons(coups);
      } catch (err) {
        console.error('User data refresh error:', err);
      }
    },
    [],
  );

  // Startup connection & gateway health
  useEffect(() => {
    testFirestoreConnection();
    refreshPublicStore();
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setGatewayStatus({ esewaMode: d.esewaMode || 'sandbox', khaltiConfigured: Boolean(d.khaltiConfigured), maxUploadMb: d.maxUploadMb || 10 }))
      .catch(() => {});
  }, [refreshPublicStore]);

  // Listen for Case A Google Maps Platform quota exhaustion events
  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          const { isAdmin: adminFlag } = await syncUserOnAuth();
          setIsAdmin(adminFlag);
          const keyRec = await ensureUserE2EEIdentity(nextUser.uid);
          setE2eeKeyRecord(keyRec);
          await publishE2EEPublicKey({
            uid: nextUser.uid,
            displayName: nextUser.displayName || 'AVITRO User',
            role: adminFlag ? 'admin' : 'customer',
            publicKeyJwk: keyRec.publicKeyJwk,
            fingerprint: keyRec.fingerprint,
            keyVersion: keyRec.keyVersion,
          });
          if (adminFlag) {
            refreshPublicStore();
          }
          await refreshUserAccountData(nextUser.uid);
        } catch (err) {
          console.error('Auth sync error:', err);
        }
      } else {
        setIsAdmin(false);
        setE2eeKeyRecord(null);
        setProfile(null);
        setMyOrders([]);
        setMyCustomReqs([]);
        setSupportThreads([]);
      }
    });
    return unsub;
  }, [refreshPublicStore, refreshUserAccountData]);

  const handleSignIn = async () => {
    setAuthNotice(null);
    const outcome = await signInWithGoogle();
    if (!outcome.ok && outcome.message) {
      setAuthNotice({ code: outcome.code || 'auth/error', message: outcome.message });
    }
  };

  const handleNavigate = (
    nextView: AppView,
    opts?: { categoryId?: string; productId?: string },
  ) => {
    if (opts?.categoryId) setShopCategoryFilter(opts.categoryId);
    if (opts?.productId !== undefined) setSelectedProductId(opts.productId);
    else if (nextView !== 'shop') setSelectedProductId(null);
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddToCart = (
    product: Product,
    color: string,
    size: string,
    quantity: number,
    variantId: string,
  ) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.variantId === variantId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + quantity };
        return next;
      }
      return [
        ...prev,
        {
          productId: product.id,
          variantId,
          sku: product.sku,
          name: product.name,
          size,
          color,
          quantity,
          unitPriceNpr: product.basePriceNpr,
          costPriceNpr: product.costPriceNpr,
          imageUrl: product.imageUrl,
        },
      ];
    });
    setCartOpen(true);
  };

  const t = TRANSLATIONS[lang];
  const bagCount = cart.reduce((acc, i) => acc + i.quantity, 0);
  const callbackOrderRecord = callbackOrderId
    ? myOrders.find((o) => o.orderId === callbackOrderId) || null
    : null;

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="en" region="NP">
      <div className="min-h-screen flex flex-col bg-white text-zinc-950">
        {gmpQuotaExceeded && (
          <div className="no-print bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        {/* Slim Dismissible Announcement Strip */}
      {showAnnouncement && (
        <div className="no-print bg-zinc-950 text-zinc-200 text-xs px-4 py-1.5 border-b border-zinc-800">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <span className="truncate">
              {lang === 'ne' ? config.announcementNe : config.announcementEn}
            </span>
            <div className="flex items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => setLang((l) => (l === 'en' ? 'ne' : 'en'))}
                className="text-lime-400 hover:underline font-medium whitespace-nowrap"
              >
                {lang === 'en' ? 'नेपाली' : 'English'}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => handleNavigate('admin')}
                  className="text-zinc-200 hover:text-lime-400 font-medium whitespace-nowrap"
                >
                  {t.navAdmin}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAnnouncement(false)}
                aria-label="Dismiss announcement"
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="no-print sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="inline-flex items-center gap-2.5 text-zinc-950 whitespace-nowrap shrink-0"
          >
            <AvitroLogoMark className="w-7 h-6 text-zinc-950" />
            <span className="font-display text-2xl font-bold tracking-tight uppercase">AVITRO</span>
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className={`hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0 ${view === 'home' ? 'text-zinc-950 underline underline-offset-4' : ''}`}
            >
              {t.navHome}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('shop')}
              className={`hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0 ${view === 'shop' ? 'text-zinc-950 underline underline-offset-4' : ''}`}
            >
              {t.navShop}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('custom')}
              className={`hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0 ${view === 'custom' ? 'text-zinc-950 underline underline-offset-4' : ''}`}
            >
              {t.navCustom}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('track')}
              className={`hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0 ${view === 'track' ? 'text-zinc-950 underline underline-offset-4' : ''}`}
            >
              {t.navTrack}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('account')}
              className={`hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0 ${view === 'account' ? 'text-zinc-950 underline underline-offset-4' : ''}`}
            >
              {user ? t.navAccount : t.signInGoogle}
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4 text-lime-400" />
              <span className="font-mono-num">{lang === 'ne' ? `झोला (${bagCount})` : `Cart (${bagCount})`}</span>
            </button>
          </div>
        </div>

        {/* Mobile Compact Nav */}
        <div className="md:hidden border-t border-zinc-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium text-zinc-700">
          <button type="button" onClick={() => handleNavigate('home')} className="whitespace-nowrap shrink-0">{t.navHome}</button>
          <button type="button" onClick={() => handleNavigate('shop')} className="whitespace-nowrap shrink-0">{t.navShop}</button>
          <button type="button" onClick={() => handleNavigate('custom')} className="whitespace-nowrap shrink-0">{t.navCustom}</button>
          <button type="button" onClick={() => handleNavigate('track')} className="whitespace-nowrap shrink-0">{t.navTrack}</button>
          <button type="button" onClick={() => handleNavigate('account')} className="whitespace-nowrap shrink-0">{user ? t.navAccount : t.signInGoogle}</button>
          {isAdmin && (
            <button type="button" onClick={() => handleNavigate('admin')} className="whitespace-nowrap shrink-0 text-zinc-950 font-semibold">{t.navAdmin}</button>
          )}
        </div>
      </header>

      {/* Auth / Popup Blocked Recovery Notice */}
      {authNotice && (
        <div className="no-print bg-amber-50 border-b border-amber-200 px-4 py-3 text-xs text-amber-950">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <span className="font-medium">{authNotice.message}</span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleSignIn}
                className="px-3 py-1 bg-zinc-950 text-white font-semibold hover:bg-zinc-800"
              >
                Retry Sign In
              </button>
              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 border border-zinc-950 text-zinc-950 font-semibold hover:bg-amber-100"
              >
                Open in New Tab
              </a>
              <button
                type="button"
                onClick={() => setAuthNotice(null)}
                aria-label="Dismiss sign-in notice"
                className="text-amber-800 hover:text-zinc-950"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {!authReady ? (
          <div className="max-w-7xl mx-auto px-4 py-24 text-center text-sm text-zinc-500">
            Loading store...
          </div>
        ) : view === 'home' ? (
          <HomePage
            lang={lang}
            config={config}
            categories={categories}
            products={products}
            inventory={inventory}
            recentReviews={[]}
            onNavigate={handleNavigate}
          />
        ) : view === 'shop' ? (
          <ShopCatalog
            lang={lang}
            categories={categories}
            products={products}
            inventory={inventory}
            initialCategoryId={shopCategoryFilter}
            selectedProductId={selectedProductId}
            onSelectProduct={setSelectedProductId}
            onAddToCart={handleAddToCart}
            isSignedIn={Boolean(user)}
            onRequireSignIn={handleSignIn}
          />
        ) : view === 'custom' ? (
          <CustomPrintingPage
            lang={lang}
            config={config}
            isSignedIn={Boolean(user)}
            userEmail={user?.email || ''}
            userName={user?.displayName || ''}
            e2eeKeyRecord={e2eeKeyRecord}
            maxUploadMb={gatewayStatus.maxUploadMb}
            onRequireSignIn={handleSignIn}
            onSubmitted={() => {
              if (user) refreshUserAccountData(user.uid);
            }}
          />
        ) : view === 'checkout' ? (
          <CheckoutView
            lang={lang}
            config={config}
            items={cart}
            appliedCoupon={appliedCoupon}
            isSignedIn={Boolean(user)}
            userEmail={user?.email || ''}
            userName={user?.displayName || ''}
            profile={profile}
            e2eeKeyRecord={e2eeKeyRecord}
            gatewayStatus={gatewayStatus}
            activeOrderCallback={callbackOrderRecord}
            callbackOutcome={callbackOutcome}
            callbackEncodedData={callbackEncodedData}
            callbackPidx={callbackPidx}
            onRequireSignIn={handleSignIn}
            onOrderCompleted={() => {
              if (user) refreshUserAccountData(user.uid);
              refreshPublicStore();
            }}
            onClearCart={() => {
              setCart([]);
              setAppliedCoupon(null);
            }}
            onNavigateTrack={(orderId) => {
              setTrackOrderIdPrefill(orderId);
              setCallbackOutcome(null);
              setCallbackOrderId(null);
              handleNavigate('track');
            }}
          />
        ) : view === 'track' ? (
          <OrderTrackingPage lang={lang} initialOrderId={trackOrderIdPrefill} myOrders={myOrders} />
        ) : view === 'account' ? (
          <CustomerDashboard
            isSignedIn={Boolean(user)}
            uid={user?.uid || ''}
            userEmail={user?.email || ''}
            userName={user?.displayName || 'Customer'}
            config={config}
            profile={profile}
            orders={myOrders}
            customRequests={myCustomReqs}
            supportThreads={supportThreads}
            e2eeKeyRecord={e2eeKeyRecord}
            onRequireSignIn={handleSignIn}
            onSignOut={() => logOut()}
            onRefreshAccountData={() => {
              if (user) refreshUserAccountData(user.uid);
            }}
            onKeyRecordUpdated={setE2eeKeyRecord}
          />
        ) : (
          <AdminDashboard
            isAdmin={isAdmin}
            uid={user?.uid || ''}
            config={config}
            categories={categories}
            products={products}
            inventory={inventory}
            coupons={coupons}
            e2eeKeyRecord={e2eeKeyRecord}
            onRefreshStore={refreshPublicStore}
          />
        )}
      </main>

      {/* Shopping Bag Drawer */}
      <CartDrawer
        open={cartOpen}
        lang={lang}
        items={cart}
        coupons={coupons}
        appliedCoupon={appliedCoupon}
        onApplyCoupon={setAppliedCoupon}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(variantId, qty) => {
          if (qty <= 0) {
            setCart((prev) => prev.filter((i) => i.variantId !== variantId));
          } else {
            setCart((prev) => prev.map((i) => (i.variantId === variantId ? { ...i, quantity: qty } : i)));
          }
        }}
        onRemoveItem={(variantId) => setCart((prev) => prev.filter((i) => i.variantId !== variantId))}
        onProceedCheckout={() => {
          setCartOpen(false);
          setCallbackOutcome(null);
          setCallbackOrderId(null);
          handleNavigate('checkout');
        }}
      />

      {/* Footer */}
      <footer className="no-print bg-zinc-950 text-zinc-300 border-t border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 text-white">
              <AvitroLogoMark className="w-6 h-5" />
              <span className="font-display text-xl font-bold tracking-tight uppercase">AVITRO</span>
            </div>
            <p className="text-zinc-400 leading-relaxed">
              Wear Your Identity. Clothing retail &amp; custom printing studio based in Hetauda, Makwanpur, Nepal.
            </p>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-white uppercase tracking-wider">Storefront</div>
            <ul className="space-y-1.5 text-zinc-400">
              <li><button type="button" onClick={() => handleNavigate('shop')} className="hover:text-white">All Apparel</button></li>
              <li><button type="button" onClick={() => handleNavigate('custom')} className="hover:text-white">Custom Printing</button></li>
              <li><button type="button" onClick={() => handleNavigate('track')} className="hover:text-white">Track Order</button></li>
              <li><button type="button" onClick={() => handleNavigate('account')} className="hover:text-white">Customer Account</button></li>
            </ul>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-white uppercase tracking-wider">Easy Payments</div>
            <ul className="space-y-1.5 text-zinc-400">
              <li>eSewa Wallet</li>
              <li>Khalti Wallet</li>
              <li>Scan &amp; Pay QR</li>
              <li>Cash on Delivery (COD)</li>
            </ul>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-white uppercase tracking-wider">Store Info &amp; Contact</div>
            <ul className="space-y-1.5 text-zinc-400">
              <li>{config.location || 'Hetauda, Bagmati Province, Nepal'}</li>
              <li>
                Phone:{' '}
                <a
                  href={`tel:+977${(config.supportPhone || '9817215639').replace(/\D/g, '')}`}
                  className="hover:text-white font-mono-num"
                >
                  {config.supportPhone || '9817215639'}
                </a>
              </li>
              <li>
                Email:{' '}
                <a
                  href={`mailto:${config.supportEmail || 'Avitro123@gmail.com'}`}
                  className="hover:text-white"
                >
                  {config.supportEmail || 'Avitro123@gmail.com'}
                </a>
              </li>
              <li><a href="/sitemap.xml" target="_blank" rel="noreferrer" className="hover:text-white">Site Map</a></li>
              <li><button type="button" onClick={() => handleNavigate('admin')} className="hover:text-white">Admin Panel</button></li>
              <li>Prices in NPR (Nepalese Rupees)</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-zinc-800 py-4 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex flex-col sm:flex-row justify-between gap-2 text-[11px] text-zinc-500">
          <span>&copy; {new Date().getFullYear()} AVITRO. Hetauda, Nepal.</span>
          <span>Call {config.supportPhone || '9817215639'} · {config.supportEmail || 'Avitro123@gmail.com'}</span>
        </div>
      </footer>
    </div>
    </APIProvider>
  );
}
