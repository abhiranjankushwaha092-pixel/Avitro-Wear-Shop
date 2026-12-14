import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Lock,
  MapPin,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ORDER_STATUS_STEPS,
  type AccountingEntry,
  type BillRecord,
  type Category,
  type Coupon,
  type CustomPrintRequest,
  type ExpenseRecord,
  type InventoryVariant,
  type OrderRecord,
  type OrderStatus,
  type PaymentStatus,
  type Product,
  type StockMovement,
  type StoreConfig,
  type SupportMessage,
  type SupportThread,
} from '../types/avitro';
import {
  adjustInventoryStock,
  adminQuoteCustomRequest,
  adminUpdateOrder,
  deleteProduct,
  fetchAccountingEntriesAdmin,
  fetchAllCustomPrintRequestsAdmin,
  fetchAllOrdersAdmin,
  fetchBillsAdmin,
  fetchCustomersAdmin,
  fetchExpensesAdmin,
  fetchStockMovements,
  fetchSupportThreads,
  fetchThreadMessages,
  fetchUserE2EEPublicKey,
  formatNpr,
  initializeDefaultCategories,
  makeSafeId,
  placeOrderInFirestore,
  saveCategory,
  saveCoupon,
  saveProductWithVariants,
  saveStoreConfig,
  sendSupportMessage,
} from '../lib/storeService';
import { decryptFromPeer, encryptForPeer, exportEncryptedKeyBackup, type EncryptedEnvelope, type StoredKeyRecord } from '../lib/e2ee';
import { authFetch } from '../lib/firebase';
import { DeliveryRouteMap } from './DeliveryRouteMap';
import { BillInvoiceModal } from './BillInvoiceModal';
import { AdminBillingTab } from './AdminBillingTab';
import { AdminAccountingTab } from './AdminAccountingTab';

interface AdminDashboardProps {
  isAdmin: boolean;
  uid: string;
  config: StoreConfig;
  categories: Category[];
  products: Product[];
  inventory: InventoryVariant[];
  coupons: Coupon[];
  e2eeKeyRecord: StoredKeyRecord | null;
  onRefreshStore: () => void;
}

type AdminTab =
  | 'overview'
  | 'billing'
  | 'products'
  | 'inventory'
  | 'orders'
  | 'custom'
  | 'customers'
  | 'coupons'
  | 'finance'
  | 'settings';

export function AdminDashboard({
  isAdmin,
  uid,
  config,
  categories,
  products,
  inventory,
  coupons,
  e2eeKeyRecord,
  onRefreshStore,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [accountingEntries, setAccountingEntries] = useState<AccountingEntry[]>([]);
  const [customReqs, setCustomReqs] = useState<CustomPrintRequest[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [customers, setCustomers] = useState<{ id: string; uid: string; displayName: string; preferredLang: string }[]>([]);
  const [threads, setThreads] = useState<SupportThread[]>([]);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');
  const [mapOrderId, setMapOrderId] = useState<string | null>(null);
  const [billOrderModal, setBillOrderModal] = useState<OrderRecord | null>(null);

  // Product Form
  const [editingProdId, setEditingProdId] = useState<string | undefined>(undefined);
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCatId, setProdCatId] = useState(categories[0]?.id || 'cat-oversized-tshirts');
  const [prodPrice, setProdPrice] = useState(1499);
  const [prodCost, setProdCost] = useState(750);
  const [prodSizes, setProdSizes] = useState('S,M,L,XL,XXL');
  const [prodColors, setProdColors] = useState('Black,White');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodInitStock, setProdInitStock] = useState(10);
  const [prodFeatured, setProdFeatured] = useState(true);
  const [prodNew, setProdNew] = useState(true);
  const [prodBest, setProdBest] = useState(false);

  // Category Form
  const [catName, setCatName] = useState('');
  const [catNameNe, setCatNameNe] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Stock Adjustment
  const [stockModalVariant, setStockModalVariant] = useState<InventoryVariant | null>(null);
  const [stockAdjType, setStockAdjType] = useState<'purchase' | 'return' | 'damaged' | 'adjustment'>('purchase');
  const [stockAdjQty, setStockAdjQty] = useState(5);
  const [stockAdjNote, setStockAdjNote] = useState('');

  // Order Edit / Decryption
  const [decodedBriefs, setDecodedBriefs] = useState<Record<string, string>>({});
  const [orderDrafts, setOrderDrafts] = useState<
    Record<
      string,
      {
        orderStatus: OrderStatus;
        paymentStatus: PaymentStatus;
        amountReceivedNpr: number;
        refundAmountNpr: number;
        gatewayFeeNpr: number;
        courierName: string;
        courierTrackingRef: string;
        deliveryEtaNote: string;
      }
    >
  >({});

  // Custom Print Quote Form
  const [quoteDrafts, setQuoteDrafts] = useState<
    Record<string, { garmentCost: number; printingCost: number; notes: string }>
  >({});

  // Support E2EE chat
  const [activeThread, setActiveThread] = useState<SupportThread | null>(null);
  const [threadMessages, setThreadMessages] = useState<(SupportMessage & { decodedText?: string })[]>([]);
  const [adminReply, setAdminReply] = useState('');

  // Coupon Form
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percent' | 'fixed'>('percent');
  const [couponValue, setCouponValue] = useState(10);
  const [couponMinOrder, setCouponMinOrder] = useState(1000);
  const [couponMaxUses, setCouponMaxUses] = useState(100);

  // Settings Form & Server Secret Keys Status
  const [cfgDraft, setCfgDraft] = useState<StoreConfig>(config);
  const [secretsStatus, setSecretsStatus] = useState<{
    esewaMerchantCodeMode: string;
    esewaSecretConfigured: boolean;
    khaltiSecretConfigured: boolean;
    geminiKeyConfigured: boolean;
    serverSigningActive: boolean;
  } | null>(null);
  const [adminBackupPass, setAdminBackupPass] = useState('');
  const [adminBackupJson, setAdminBackupJson] = useState('');
  const [qrUploading, setQrUploading] = useState(false);
  const [qrSettingsPreviewUrl, setQrSettingsPreviewUrl] = useState('');

  const loadAdminData = React.useCallback(async () => {
    if (!isAdmin) return;
    setLoadingAdmin(true);
    try {
      const [ords, bils, acctEntries, cprs, movs, exps, custs, thrs] = await Promise.all([
        fetchAllOrdersAdmin(),
        fetchBillsAdmin(),
        fetchAccountingEntriesAdmin(),
        fetchAllCustomPrintRequestsAdmin(),
        fetchStockMovements(),
        fetchExpensesAdmin(),
        fetchCustomersAdmin(),
        fetchSupportThreads(true),
      ]);
      authFetch('/api/admin/secrets-status')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) setSecretsStatus(data);
        })
        .catch(() => {});
      setOrders(ords);
      setBills(bils);
      setAccountingEntries(acctEntries);
      setCustomReqs(cprs);
      setMovements(movs);
      setExpenses(exps);
      setCustomers(custs);
      setThreads(thrs);

      const drafts: typeof orderDrafts = {};
      ords.forEach((o) => {
        drafts[o.id] = {
          orderStatus: o.orderStatus,
          paymentStatus: o.paymentStatus,
          amountReceivedNpr: o.amountReceivedNpr,
          refundAmountNpr: o.refundAmountNpr,
          gatewayFeeNpr: o.gatewayFeeNpr,
          courierName: o.courierName || '',
          courierTrackingRef: o.courierTrackingRef || '',
          deliveryEtaNote: o.deliveryEtaNote || '',
        };
      });
      setOrderDrafts(drafts);

      const qDrafts: typeof quoteDrafts = {};
      cprs.forEach((r) => {
        qDrafts[r.id] = {
          garmentCost: r.garmentCostNpr || 0,
          printingCost: r.printingCostNpr || 0,
          notes: r.adminNotes || '',
        };
      });
      setQuoteDrafts(qDrafts);
    } finally {
      setLoadingAdmin(false);
    }
  }, [isAdmin]);

  React.useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  React.useEffect(() => {
    setCfgDraft(config);
  }, [config]);

  const metrics = useMemo(() => {
    const totalOrders = orders.length;
    const totalSalesNpr = orders
      .filter((o) => o.orderStatus !== 'Cancelled' && o.orderStatus !== 'Refunded')
      .reduce((acc, o) => acc + o.totalNpr, 0);
    const pendingOrders = orders.filter(
      (o) => !['Delivered', 'Cancelled', 'Refunded'].includes(o.orderStatus),
    ).length;
    const completedOrders = orders.filter((o) => o.orderStatus === 'Delivered').length;
    const pendingPayments = orders.filter(
      (o) => o.paymentStatus === 'pending' || o.paymentStatus === 'verification_required',
    ).length;
    const lowStockCount = inventory.filter((v) => v.currentStock <= v.lowStockThreshold).length;
    const customReqCount = customReqs.filter((r) => r.status === 'Submitted' || r.status === 'Approved').length;
    return {
      totalOrders,
      totalSalesNpr,
      pendingOrders,
      completedOrders,
      pendingPayments,
      lowStockCount,
      customReqCount,
    };
  }, [orders, inventory, customReqs]);

  if (!isAdmin) {
    return (
      <section className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 text-zinc-400 mx-auto" />
        <h1 className="font-display text-3xl font-bold uppercase tracking-tight">Admin Access Restricted</h1>
        <p className="text-sm text-zinc-600">
          Sign in with an authorized AVITRO administrator account to manage inventory, orders, QR verifications, custom printing quotes, and financial reports.
        </p>
      </section>
    );
  }

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cat = categories.find((c) => c.id === prodCatId) || categories[0];
    const sizes = prodSizes.split(',').map((s) => s.trim()).filter(Boolean);
    const colors = prodColors.split(',').map((c) => c.trim()).filter(Boolean);
    await saveProductWithVariants(
      {
        id: editingProdId,
        name: prodName.trim(),
        slug: prodName.trim(),
        categoryId: cat.id,
        categoryName: cat.name,
        description: prodDesc.trim() || 'Premium AVITRO apparel.',
        basePriceNpr: prodPrice,
        costPriceNpr: prodCost,
        sku: prodSku.trim().toUpperCase(),
        sizes: sizes.length ? sizes : ['S', 'M', 'L', 'XL'],
        colors: colors.length ? colors : ['Black'],
        imageUrl: prodImageUrl.trim(),
        isPlaceholderImage: !prodImageUrl.trim(),
        featured: prodFeatured,
        newArrival: prodNew,
        bestSeller: prodBest,
        active: true,
      },
      prodInitStock,
      !editingProdId,
    );
    setEditingProdId(undefined);
    setProdName('');
    setProdSku('');
    setProdDesc('');
    setProdImageUrl('');
    setStatusBanner('Product and variation stock rows saved.');
    onRefreshStore();
    loadAdminData();
  };

  const handleDecryptBrief = async (key: string, envelopeStr: string, context: string) => {
    if (!e2eeKeyRecord || !envelopeStr) return;
    try {
      const env = JSON.parse(envelopeStr) as EncryptedEnvelope;
      const decoded = await decryptFromPeer(
        e2eeKeyRecord,
        env.senderPubKeyJwk,
        env.iv,
        env.ciphertext,
        context,
      );
      setDecodedBriefs((prev) => ({ ...prev, [key]: decoded }));
    } catch {
      setDecodedBriefs((prev) => ({ ...prev, [key]: '[Unable to decrypt — sender used a rotated or different key]' }));
    }
  };

  const handleExportOrdersCsv = () => {
    const headers = [
      'Order ID',
      'Customer',
      'Phone',
      'Province',
      'District',
      'Subtotal NPR',
      'Discount NPR',
      'Delivery NPR',
      'Total NPR',
      'Payment Method',
      'Payment Status',
      'Order Status',
      'Amount Received NPR',
      'Gateway Fee NPR',
      'Refund NPR',
      'Tx Ref',
      'Courier Tracking',
    ];
    const rows = orders.map((o) => [
      o.orderId,
      `"${o.customerName.replace(/"/g, '""')}"`,
      o.customerPhone,
      o.province,
      o.district,
      o.subtotalNpr,
      o.discountNpr,
      o.deliveryChargeNpr,
      o.totalNpr,
      o.paymentMethod,
      o.paymentStatus,
      o.orderStatus,
      o.amountReceivedNpr,
      o.gatewayFeeNpr,
      o.refundAmountNpr,
      o.transactionRef,
      o.courierTrackingRef || '',
    ]);
    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `avitro-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openSupportThread = async (thr: SupportThread) => {
    setActiveThread(thr);
    const raw = await fetchThreadMessages(thr.id);
    const customerKey = await fetchUserE2EEPublicKey(thr.userId);
    const decoded = await Promise.all(
      raw.map(async (m) => {
        if (!m.isEncrypted) return { ...m, decodedText: m.plaintext || '' };
        if (!e2eeKeyRecord || !customerKey) return { ...m, decodedText: '[Encrypted — customer key missing]' };
        try {
          const peerPub =
            m.senderUid === uid
              ? customerKey.publicKeyJwk
              : m.senderPubKey
                ? (JSON.parse(m.senderPubKey) as JsonWebKey)
                : customerKey.publicKeyJwk;
          const text = await decryptFromPeer(e2eeKeyRecord, peerPub, m.iv || '', m.ciphertext || '', 'avitro-support-chat');
          return { ...m, decodedText: text };
        } catch {
          return { ...m, decodedText: '[Encrypted with rotated key]' };
        }
      }),
    );
    setThreadMessages(decoded);
  };

  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !adminReply.trim()) return;
    const customerKey = await fetchUserE2EEPublicKey(activeThread.userId);
    if (e2eeKeyRecord && customerKey) {
      const env = await encryptForPeer(
        e2eeKeyRecord,
        customerKey.publicKeyJwk,
        adminReply.trim(),
        'avitro-support-chat',
      );
      await sendSupportMessage({
        threadId: activeThread.id,
        senderRole: 'admin',
        isEncrypted: true,
        ciphertext: env.ciphertext,
        iv: env.iv,
        senderPubKey: JSON.stringify(env.senderPubKeyJwk),
        keyFingerprint: env.senderFingerprint,
      });
    } else {
      await sendSupportMessage({
        threadId: activeThread.id,
        senderRole: 'admin',
        isEncrypted: false,
        plaintext: adminReply.trim(),
      });
    }
    setAdminReply('');
    await openSupportThread(activeThread);
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <p className="text-xs text-zinc-500">AVITRO Operations Console · Hetauda, Nepal</p>
          <h1 className="font-display text-4xl font-bold uppercase tracking-tight mt-1">Admin Dashboard</h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadAdminData}
            className="px-4 py-2 border border-zinc-300 text-xs font-semibold hover:border-zinc-950"
          >
            {loadingAdmin ? 'Refreshing...' : 'Refresh Live Data'}
          </button>
          <button
            type="button"
            onClick={handleExportOrdersCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800"
          >
            <Download className="w-3.5 h-3.5" />
            Export Orders CSV
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="p-3 border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-900 flex justify-between">
          <span>{statusBanner}</span>
          <button type="button" onClick={() => setStatusBanner('')} className="underline">Dismiss</button>
        </div>
      )}

      {/* Admin Module Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 pb-4">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'billing', label: `Billing & POS (${bills.length})` },
          { id: 'products', label: 'Products & Categories' },
          { id: 'inventory', label: 'Inventory' },
          { id: 'orders', label: `Orders & QR (${orders.length})` },
          { id: 'custom', label: `Custom Printing (${customReqs.length})` },
          { id: 'customers', label: 'Customers & E2EE Support' },
          { id: 'coupons', label: 'Coupons' },
          { id: 'finance', label: 'Accounting & Reports' },
          { id: 'settings', label: 'Settings' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as AdminTab)}
            className={`px-3.5 py-2 text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-zinc-950 text-white border-zinc-950'
                : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-950'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'Total Orders', value: metrics.totalOrders },
              { label: 'Total Sales', value: formatNpr(metrics.totalSalesNpr) },
              { label: 'Pending Orders', value: metrics.pendingOrders },
              { label: 'Completed Orders', value: metrics.completedOrders },
              { label: 'Pending Payments', value: metrics.pendingPayments },
              { label: 'Low Stock Variants', value: metrics.lowStockCount },
              { label: 'Custom Print Queue', value: metrics.customReqCount },
            ].map((stat) => (
              <div key={stat.label} className="border border-zinc-200 bg-white p-4 space-y-1">
                <div className="text-[11px] text-zinc-500">{stat.label}</div>
                <div className="font-mono-num text-lg font-bold text-zinc-950">{stat.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-zinc-200 p-5 bg-white space-y-3">
              <h2 className="font-semibold text-sm">Low Stock Alerts (&le; 5 units)</h2>
              {inventory.filter((v) => v.currentStock <= v.lowStockThreshold).length === 0 ? (
                <p className="text-xs text-zinc-500">No low-stock variants right now.</p>
              ) : (
                <div className="divide-y divide-zinc-100 text-xs">
                  {inventory
                    .filter((v) => v.currentStock <= v.lowStockThreshold)
                    .slice(0, 8)
                    .map((v) => (
                      <div key={v.id} className="py-2 flex items-center justify-between">
                        <span>
                          {v.productName} ({v.color} / {v.size})
                        </span>
                        <span className="font-mono-num font-bold text-red-600 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {v.currentStock} left
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="border border-zinc-200 p-5 bg-white space-y-3">
              <h2 className="font-semibold text-sm">QR &amp; Pending Payment Verifications</h2>
              {orders.filter((o) => o.paymentStatus === 'verification_required' || o.paymentStatus === 'pending').length === 0 ? (
                <p className="text-xs text-zinc-500">No orders awaiting payment verification.</p>
              ) : (
                <div className="divide-y divide-zinc-100 text-xs">
                  {orders
                    .filter((o) => o.paymentStatus === 'verification_required' || o.paymentStatus === 'pending')
                    .slice(0, 8)
                    .map((o) => (
                      <div key={o.id} className="py-2 flex items-center justify-between">
                        <div>
                          <span className="font-mono-num font-semibold">{o.orderId}</span>
                          <span className="text-zinc-500 ml-2">{o.paymentMethod.toUpperCase()}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTab('orders')}
                          className="underline font-semibold"
                        >
                          Review ({formatNpr(o.totalNpr)})
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PRODUCTS & CATEGORIES */}
      {tab === 'products' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleSaveProduct} className="lg:col-span-5 border border-zinc-200 bg-white p-6 space-y-3">
            <h2 className="font-semibold text-base">
              {editingProdId ? 'Edit Product' : 'Add New Product'}
            </h2>
            <input
              type="text"
              required
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="Product Name (e.g. AVITRO Heavyweight Boxy Tee)"
              className="w-full px-3 py-2 text-sm border border-zinc-300"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={prodSku}
                onChange={(e) => setProdSku(e.target.value)}
                placeholder="SKU (e.g. AVT-OT-01)"
                className="px-3 py-2 text-sm border border-zinc-300 uppercase font-mono-num"
              />
              <select
                value={prodCatId}
                onChange={(e) => setProdCatId(e.target.value)}
                className="px-3 py-2 text-sm border border-zinc-300 bg-white"
              >
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-600 mb-0.5">Selling (NPR)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={prodPrice}
                  onChange={(e) => setProdPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-600 mb-0.5">Cost Ref (NPR)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={prodCost}
                  onChange={(e) => setProdCost(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-600 mb-0.5">Opening Stock/Var</label>
                <input
                  type="number"
                  min={0}
                  value={prodInitStock}
                  onChange={(e) => setProdInitStock(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={prodSizes}
                onChange={(e) => setProdSizes(e.target.value)}
                placeholder="Sizes: S,M,L,XL,XXL"
                className="px-3 py-2 text-xs border border-zinc-300"
              />
              <input
                type="text"
                value={prodColors}
                onChange={(e) => setProdColors(e.target.value)}
                placeholder="Colors: Black,White,Charcoal"
                className="px-3 py-2 text-xs border border-zinc-300"
              />
            </div>
            <input
              type="url"
              value={prodImageUrl}
              onChange={(e) => setProdImageUrl(e.target.value)}
              placeholder="Optional Product Photo URL (blank uses Studio Garment Placeholder)"
              className="w-full px-3 py-2 text-xs border border-zinc-300"
            />
            <textarea
              rows={2}
              value={prodDesc}
              onChange={(e) => setProdDesc(e.target.value)}
              placeholder="Fabric GSM, fit notes, print finish..."
              className="w-full px-3 py-2 text-xs border border-zinc-300"
            />
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={prodFeatured} onChange={(e) => setProdFeatured(e.target.checked)} />
                Featured
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={prodNew} onChange={(e) => setProdNew(e.target.checked)} />
                New Arrival
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={prodBest} onChange={(e) => setProdBest(e.target.checked)} />
                Best Seller
              </label>
            </div>
            <div className="flex gap-2 pt-2">
              <button type="submit" className="flex-1 py-2.5 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800">
                {editingProdId ? 'Update Product' : 'Save Product & Variants'}
              </button>
              {editingProdId && (
                <button
                  type="button"
                  onClick={() => setEditingProdId(undefined)}
                  className="px-4 py-2.5 border border-zinc-300 text-xs font-semibold"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 space-y-6">
            <div className="border border-zinc-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm">Catalog Products ({products.length})</h2>
              </div>
              {products.length === 0 ? (
                <p className="text-xs text-zinc-500">No products in catalog yet. Use the form on the left to add products.</p>
              ) : (
                <div className="divide-y divide-zinc-200 text-xs">
                  {products.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="font-semibold text-zinc-950">{p.name}</div>
                        <div className="text-zinc-500">
                          {p.categoryName} · {p.sku} · <span className="font-mono-num">{formatNpr(p.basePriceNpr)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProdId(p.id);
                            setProdName(p.name);
                            setProdSku(p.sku);
                            setProdCatId(p.categoryId);
                            setProdPrice(p.basePriceNpr);
                            setProdCost(p.costPriceNpr);
                            setProdSizes(p.sizes.join(','));
                            setProdColors(p.colors.join(','));
                            setProdDesc(p.description);
                            setProdImageUrl(p.imageUrl || '');
                            setProdFeatured(Boolean(p.featured));
                            setProdNew(Boolean(p.newArrival));
                            setProdBest(Boolean(p.bestSeller));
                          }}
                          className="px-2.5 py-1 border border-zinc-300 hover:border-zinc-950"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteProduct(p.id);
                            onRefreshStore();
                          }}
                          className="p-1 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Categories Manager */}
            <div className="border border-zinc-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm">Category Management ({categories.length})</h2>
                <button
                  type="button"
                  onClick={async () => {
                    await initializeDefaultCategories();
                    onRefreshStore();
                    setStatusBanner('Default 8 AVITRO categories synced to Firestore.');
                  }}
                  className="text-xs underline font-semibold"
                >
                  Sync 8 Core Categories
                </button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!catName.trim()) return;
                  await saveCategory({
                    id: makeSafeId('cat'),
                    name: catName.trim(),
                    nameNe: catNameNe.trim() || catName.trim(),
                    slug: catName.trim(),
                    description: catDesc.trim(),
                    sortOrder: categories.length + 1,
                    active: true,
                  });
                  setCatName('');
                  setCatNameNe('');
                  setCatDesc('');
                  onRefreshStore();
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-2"
              >
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Category Name"
                  className="px-2.5 py-1.5 text-xs border border-zinc-300"
                />
                <input
                  type="text"
                  value={catNameNe}
                  onChange={(e) => setCatNameNe(e.target.value)}
                  placeholder="Nepali Name"
                  className="px-2.5 py-1.5 text-xs border border-zinc-300"
                />
                <input
                  type="text"
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Description"
                  className="px-2.5 py-1.5 text-xs border border-zinc-300"
                />
                <button type="submit" className="px-3 py-1.5 bg-zinc-950 text-white text-xs font-semibold inline-flex items-center justify-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* INVENTORY */}
      {tab === 'inventory' && (
        <div className="space-y-8">
          <div className="border border-zinc-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-600">
                <tr>
                  <th className="p-3">Variation (Product / Color / Size)</th>
                  <th className="p-3">SKU</th>
                  <th className="p-3 text-right">Opening</th>
                  <th className="p-3 text-right">Purchases</th>
                  <th className="p-3 text-right">Sales</th>
                  <th className="p-3 text-right">Returns</th>
                  <th className="p-3 text-right">Damaged</th>
                  <th className="p-3 text-right">Current Stock</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 font-mono-num">
                {inventory.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-6 text-center text-zinc-500 font-sans">
                      No variation inventory rows yet. Add a product first.
                    </td>
                  </tr>
                ) : (
                  inventory.map((v) => (
                    <tr key={v.id} className="hover:bg-zinc-50">
                      <td className="p-3 font-sans font-medium text-zinc-950">
                        {v.productName} · {v.color} / {v.size}
                      </td>
                      <td className="p-3 text-zinc-600">{v.sku}</td>
                      <td className="p-3 text-right">{v.openingStock}</td>
                      <td className="p-3 text-right">{v.purchases}</td>
                      <td className="p-3 text-right">{v.sales}</td>
                      <td className="p-3 text-right">{v.returnsCount}</td>
                      <td className="p-3 text-right">{v.damagedStock}</td>
                      <td className={`p-3 text-right font-bold ${v.currentStock <= v.lowStockThreshold ? 'text-red-600' : 'text-zinc-950'}`}>
                        {v.currentStock}
                      </td>
                      <td className="p-3 text-right font-sans">
                        <button
                          type="button"
                          onClick={() => setStockModalVariant(v)}
                          className="px-2.5 py-1 border border-zinc-300 hover:border-zinc-950 text-xs font-medium"
                        >
                          Adjust
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {stockModalVariant && (
            <div className="border border-zinc-950 bg-zinc-50 p-5 space-y-3 max-w-xl">
              <h3 className="font-semibold text-sm">
                Adjust Stock: {stockModalVariant.productName} ({stockModalVariant.color} / {stockModalVariant.size})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={stockAdjType}
                  onChange={(e) => setStockAdjType(e.target.value as typeof stockAdjType)}
                  className="px-3 py-2 text-xs border border-zinc-300 bg-white"
                >
                  <option value="purchase">New Purchase (+)</option>
                  <option value="return">Customer Return (+)</option>
                  <option value="damaged">Damaged Stock (-)</option>
                  <option value="adjustment">Manual Adjustment (+/-)</option>
                </select>
                <input
                  type="number"
                  value={stockAdjQty}
                  onChange={(e) => setStockAdjQty(Number(e.target.value))}
                  className="px-3 py-2 text-xs border border-zinc-300 bg-white font-mono-num"
                />
                <input
                  type="text"
                  value={stockAdjNote}
                  onChange={(e) => setStockAdjNote(e.target.value)}
                  placeholder="Reason / batch note"
                  className="px-3 py-2 text-xs border border-zinc-300 bg-white"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await adjustInventoryStock(stockModalVariant, stockAdjType, stockAdjQty, stockAdjNote || 'Admin adjustment');
                    setStockModalVariant(null);
                    setStockAdjNote('');
                    onRefreshStore();
                    loadAdminData();
                  }}
                  className="px-4 py-2 bg-zinc-950 text-white text-xs font-semibold"
                >
                  Commit Movement
                </button>
                <button
                  type="button"
                  onClick={() => setStockModalVariant(null)}
                  className="px-4 py-2 border border-zinc-300 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Stock Movement History */}
          <div className="border border-zinc-200 bg-white p-5 space-y-3">
            <h2 className="font-semibold text-sm">Stock Movement Audit Log ({movements.length})</h2>
            <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100 text-xs">
              {movements.map((m) => (
                <div key={m.id} className="py-2 flex flex-wrap justify-between gap-2">
                  <span>
                    <strong className="uppercase">{m.type}</strong> · <span className="font-mono-num">{m.sku}</span> · {m.note}
                  </span>
                  <span className="font-mono-num">
                    {m.previousStock} &rarr; <strong>{m.newStock}</strong> ({m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ORDERS & QR VERIFICATION */}
      {tab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="border border-zinc-200 p-8 text-sm text-zinc-500 bg-white">No orders placed yet.</div>
          ) : (
            orders.map((ord) => {
              const draft = orderDrafts[ord.id];
              if (!draft) return null;
              return (
                <div key={ord.id} className="border border-zinc-200 bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-3">
                    <div>
                      <span className="font-mono-num font-bold text-sm">{ord.orderId}</span>
                      <span className="text-xs text-zinc-600 ml-3">
                        {ord.customerName} ({ord.customerPhone}) · {ord.municipality}-{ord.ward}, {ord.district}
                      </span>
                    </div>
                    <div className="font-mono-num text-sm font-bold">
                      {formatNpr(ord.totalNpr)} · {ord.paymentMethod.toUpperCase()}
                    </div>
                  </div>

                  {ord.qrProofNote && (
                    <div className="p-3 bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      Customer QR Reference Submitted: <strong className="font-mono-num">{ord.qrProofNote}</strong>
                    </div>
                  )}

                  {(typeof ord.deliveryLat === 'number' && typeof ord.deliveryLng === 'number') || ord.deliveryLabel ? (
                    <div className="p-3 bg-zinc-50 border border-zinc-200 text-xs space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono-num text-zinc-700">
                          <MapPin className="w-3.5 h-3.5 text-zinc-950" />
                          Delivery Location: {ord.deliveryLabel || `${ord.deliveryLat}, ${ord.deliveryLng}`}
                        </span>
                        {typeof ord.deliveryLat === 'number' && typeof ord.deliveryLng === 'number' && (
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setMapOrderId(mapOrderId === ord.id ? null : ord.id)}
                              className="px-2.5 py-1 border border-zinc-950 bg-white text-zinc-950 font-semibold hover:bg-zinc-100"
                            >
                              {mapOrderId === ord.id ? 'Hide Delivery Map' : 'Show Delivery Map & Route'}
                            </button>
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${ord.deliveryLat},${ord.deliveryLng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold underline text-zinc-950"
                            >
                              Open Pin Coordinates
                            </a>
                          </div>
                        )}
                      </div>
                      {mapOrderId === ord.id &&
                        typeof ord.deliveryLat === 'number' &&
                        typeof ord.deliveryLng === 'number' && (
                          <DeliveryRouteMap
                            destinationLat={ord.deliveryLat}
                            destinationLng={ord.deliveryLng}
                            destinationLabel={ord.deliveryLabel}
                            title={`Route to ${ord.customerName}`}
                          />
                        )}
                    </div>
                  ) : null}

                  {ord.encryptedBrief && (
                    <div className="p-3 bg-zinc-50 border border-zinc-200 text-xs flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-emerald-700" />
                        {decodedBriefs[ord.id] || 'Encrypted delivery brief attached (ECDH P-256 + AES-256-GCM)'}
                      </span>
                      {!decodedBriefs[ord.id] && (
                        <button
                          type="button"
                          onClick={() => handleDecryptBrief(ord.id, ord.encryptedBrief!, 'avitro-order-brief')}
                          className="underline font-semibold shrink-0"
                        >
                          Decrypt Locally
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] text-zinc-500">Order Status</label>
                      <select
                        value={draft.orderStatus}
                        onChange={(e) =>
                          setOrderDrafts((p) => ({
                            ...p,
                            [ord.id]: { ...p[ord.id], orderStatus: e.target.value as OrderStatus },
                          }))
                        }
                        className="w-full px-2 py-1.5 border border-zinc-300 bg-white"
                      >
                        {[...ORDER_STATUS_STEPS, 'Cancelled', 'Refunded'].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500">Payment Status</label>
                      <select
                        value={draft.paymentStatus}
                        onChange={(e) =>
                          setOrderDrafts((p) => ({
                            ...p,
                            [ord.id]: { ...p[ord.id], paymentStatus: e.target.value as PaymentStatus },
                          }))
                        }
                        className="w-full px-2 py-1.5 border border-zinc-300 bg-white"
                      >
                        {['pending', 'verification_required', 'paid', 'failed', 'refunded'].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500">Received (NPR)</label>
                      <input
                        type="number"
                        value={draft.amountReceivedNpr}
                        onChange={(e) =>
                          setOrderDrafts((p) => ({
                            ...p,
                            [ord.id]: { ...p[ord.id], amountReceivedNpr: Number(e.target.value) },
                          }))
                        }
                        className="w-full px-2 py-1.5 border border-zinc-300 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500">Gateway Fee</label>
                      <input
                        type="number"
                        value={draft.gatewayFeeNpr}
                        onChange={(e) =>
                          setOrderDrafts((p) => ({
                            ...p,
                            [ord.id]: { ...p[ord.id], gatewayFeeNpr: Number(e.target.value) },
                          }))
                        }
                        className="w-full px-2 py-1.5 border border-zinc-300 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500">Refund (NPR)</label>
                      <input
                        type="number"
                        value={draft.refundAmountNpr}
                        onChange={(e) =>
                          setOrderDrafts((p) => ({
                            ...p,
                            [ord.id]: { ...p[ord.id], refundAmountNpr: Number(e.target.value) },
                          }))
                        }
                        className="w-full px-2 py-1.5 border border-zinc-300 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500">Courier Name</label>
                      <input
                        type="text"
                        value={draft.courierName}
                        onChange={(e) =>
                          setOrderDrafts((p) => ({
                            ...p,
                            [ord.id]: { ...p[ord.id], courierName: e.target.value },
                          }))
                        }
                        placeholder="e.g. Local / Courier"
                        className="w-full px-2 py-1.5 border border-zinc-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500">Tracking Ref</label>
                      <input
                        type="text"
                        value={draft.courierTrackingRef}
                        onChange={(e) =>
                          setOrderDrafts((p) => ({
                            ...p,
                            [ord.id]: { ...p[ord.id], courierTrackingRef: e.target.value },
                          }))
                        }
                        placeholder="AWB / Ref"
                        className="w-full px-2 py-1.5 border border-zinc-300 font-mono-num"
                      />
                    </div>
                  </div>
                  <div className="text-xs">
                    <label className="block text-[11px] text-zinc-500 mb-1">Online Delivery ETA / Dispatch Note</label>
                    <input
                      type="text"
                      value={draft.deliveryEtaNote}
                      onChange={(e) =>
                        setOrderDrafts((p) => ({
                          ...p,
                          [ord.id]: { ...p[ord.id], deliveryEtaNote: e.target.value },
                        }))
                      }
                      placeholder="e.g. Dispatched from Hetauda Main Road · ETA Today 4:00 PM"
                      className="w-full px-2.5 py-1.5 border border-zinc-300"
                    />
                  </div>

                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setBillOrderModal(ord)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-zinc-300 text-xs font-semibold hover:border-zinc-950"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Bill
                    </button>
                    {ord.paymentMethod === 'qr' && ord.paymentStatus !== 'paid' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateOrder(ord, {
                            paymentStatus: 'paid',
                            orderStatus: 'Confirmed',
                            amountReceivedNpr: ord.totalNpr,
                          });
                          setStatusBanner(`Verified QR settlement & confirmed ${ord.orderId}`);
                          loadAdminData();
                          onRefreshStore();
                        }}
                        className="px-3.5 py-1.5 bg-lime-400 text-zinc-950 text-xs font-bold hover:bg-lime-300"
                      >
                        Verify QR &amp; Confirm Order
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await adminUpdateOrder(ord, draft);
                        setStatusBanner(`Updated ${ord.orderId}`);
                        loadAdminData();
                        onRefreshStore();
                      }}
                      className="px-4 py-1.5 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800"
                    >
                      Save Order Changes
                    </button>
                  </div>
                </div>
              );
            })
          )}
          {billOrderModal && (
            <BillInvoiceModal
              order={billOrderModal}
              storeName={config.storeName}
              storeLocation={config.location}
              storePhone={config.supportPhone}
              storeEmail={config.supportEmail}
              onClose={() => setBillOrderModal(null)}
            />
          )}
        </div>
      )}

      {/* CUSTOM PRINTING REQUESTS & QUOTATION ENGINE */}
      {tab === 'custom' && (
        <div className="space-y-4">
          {customReqs.length === 0 ? (
            <div className="border border-zinc-200 p-8 text-sm text-zinc-500 bg-white">
              No custom printing requests submitted yet.
            </div>
          ) : (
            customReqs.map((req) => {
              const qd = quoteDrafts[req.id] || { garmentCost: 0, printingCost: 0, notes: '' };
              return (
                <div key={req.id} className="border border-zinc-200 bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-3">
                    <div>
                      <span className="font-mono-num font-bold text-sm">{req.id}</span>
                      <span className="text-xs text-zinc-600 ml-3">
                        {req.customerName} ({req.customerPhone}) · {req.garmentType} · {req.color}/{req.size} × {req.quantity}
                      </span>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 bg-zinc-100 border border-zinc-200">{req.status}</span>
                  </div>

                  <div className="text-xs text-zinc-700 flex flex-wrap gap-5">
                    <span>Positions: <strong>{req.printPositions.join(', ')}</strong></span>
                    <span>Delivery: {req.deliveryAddress}</span>
                    <a href={req.artworkUrl} target="_blank" rel="noreferrer" className="underline font-semibold text-zinc-950">
                      Open Uploaded Artwork ({req.artworkFileName})
                    </a>
                  </div>

                  {req.encryptedInstructions ? (
                    <div className="p-3 bg-zinc-50 border border-zinc-200 text-xs flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-emerald-700" />
                        {decodedBriefs[req.id] || 'Encrypted print brief attached'}
                      </span>
                      {!decodedBriefs[req.id] && (
                        <button
                          type="button"
                          onClick={() => handleDecryptBrief(req.id, req.encryptedInstructions!, 'avitro-custom-brief')}
                          className="underline font-semibold"
                        >
                          Decrypt Brief
                        </button>
                      )}
                    </div>
                  ) : (
                    req.instructions && <p className="text-xs text-zinc-600">Instructions: {req.instructions}</p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-zinc-100 text-xs">
                    <div>
                      <label className="block text-[11px] text-zinc-500">Garment Cost (NPR)</label>
                      <input
                        type="number"
                        value={qd.garmentCost}
                        onChange={(e) =>
                          setQuoteDrafts((p) => ({ ...p, [req.id]: { ...qd, garmentCost: Number(e.target.value) } }))
                        }
                        className="w-full px-2.5 py-1.5 border border-zinc-300 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500">Printing Cost (NPR)</label>
                      <input
                        type="number"
                        value={qd.printingCost}
                        onChange={(e) =>
                          setQuoteDrafts((p) => ({ ...p, [req.id]: { ...qd, printingCost: Number(e.target.value) } }))
                        }
                        className="w-full px-2.5 py-1.5 border border-zinc-300 font-mono-num"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-zinc-500">Admin Quotation Notes</label>
                      <input
                        type="text"
                        value={qd.notes}
                        onChange={(e) =>
                          setQuoteDrafts((p) => ({ ...p, [req.id]: { ...qd, notes: e.target.value } }))
                        }
                        placeholder="Production lead time, DTF/screen details..."
                        className="w-full px-2.5 py-1.5 border border-zinc-300"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono-num text-sm font-bold">
                      Total Quote: {formatNpr(qd.garmentCost + qd.printingCost)}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminQuoteCustomRequest(req.id, qd.garmentCost, qd.printingCost, qd.notes, 'Quoted');
                          setStatusBanner(`Quotation sent for ${req.id}`);
                          loadAdminData();
                        }}
                        className="px-3.5 py-1.5 bg-zinc-950 text-white text-xs font-semibold"
                      >
                        Send Quote to Customer
                      </button>
                      {req.status === 'Approved' && !req.linkedOrderId && (
                        <button
                          type="button"
                          onClick={async () => {
                            const newOrderId = `AVT-CPR-${Math.floor(100000 + Math.random() * 900000)}`;
                            await placeOrderInFirestore({
                              orderId: newOrderId,
                              customerName: req.customerName,
                              customerPhone: req.customerPhone,
                              customerEmail: req.customerEmail,
                              province: 'Bagmati Province',
                              district: 'Makwanpur',
                              municipality: 'Hetauda',
                              ward: '1',
                              street: req.deliveryAddress,
                              items: [
                                {
                                  productId: req.id,
                                  variantId: `custom-${req.id}`,
                                  sku: `CPR-${req.size}`,
                                  name: `Custom ${req.garmentType} (${req.printPositions.join('+')})`,
                                  size: req.size,
                                  color: req.color,
                                  quantity: req.quantity,
                                  unitPriceNpr: Math.round(req.quotedTotalNpr / Math.max(1, req.quantity)),
                                  costPriceNpr: Math.round(req.garmentCostNpr / Math.max(1, req.quantity)),
                                },
                              ],
                              subtotalNpr: req.quotedTotalNpr,
                              discountNpr: 0,
                              deliveryChargeNpr: 0,
                              totalNpr: req.quotedTotalNpr,
                              paymentMethod: 'qr',
                              transactionRef: `CPR-${req.id}`,
                            });
                            await adminQuoteCustomRequest(
                              req.id,
                              req.garmentCostNpr,
                              req.printingCostNpr,
                              req.adminNotes || '',
                              'In Production',
                              newOrderId,
                            );
                            setStatusBanner(`Converted ${req.id} into Order ${newOrderId}`);
                            loadAdminData();
                          }}
                          className="px-3.5 py-1.5 bg-lime-400 text-zinc-950 text-xs font-bold"
                        >
                          Convert Approved Quote to Order
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* CUSTOMERS & E2EE SUPPORT */}
      {tab === 'customers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-6">
            <div className="border border-zinc-200 bg-white p-5 space-y-3">
              <h2 className="font-semibold text-sm">Registered Customers ({customers.length})</h2>
              <div className="divide-y divide-zinc-100 text-xs max-h-60 overflow-y-auto">
                {customers.map((c) => (
                  <div key={c.id} className="py-2 flex justify-between">
                    <span className="font-medium text-zinc-950">{c.displayName}</span>
                    <span className="font-mono-num text-zinc-500">{c.uid.slice(0, 10)}...</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-zinc-200 bg-white p-5 space-y-3">
              <h2 className="font-semibold text-sm">Support Threads ({threads.length})</h2>
              <div className="divide-y divide-zinc-100 text-xs">
                {threads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openSupportThread(t)}
                    className={`w-full text-left py-2.5 px-2 hover:bg-zinc-50 ${activeThread?.id === t.id ? 'bg-zinc-100 font-semibold' : ''}`}
                  >
                    <div>{t.subject}</div>
                    <div className="text-zinc-500">{t.userName} · {t.status}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 border border-zinc-200 bg-white flex flex-col min-h-[420px]">
            {!activeThread ? (
              <div className="flex-1 flex items-center justify-center p-8 text-sm text-zinc-500">
                Select a customer thread to decrypt &amp; reply.
              </div>
            ) : (
              <>
                <div className="px-5 py-3 border-b border-zinc-200 bg-zinc-50 text-xs font-semibold">
                  {activeThread.subject} — {activeThread.userName}
                </div>
                <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[360px]">
                  {threadMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-[80%] p-3 border text-xs ${
                        m.senderRole === 'admin'
                          ? 'ml-auto bg-zinc-950 text-white border-zinc-950'
                          : 'bg-zinc-50 text-zinc-900 border-zinc-200'
                      }`}
                    >
                      <div className="opacity-70 text-[10px] mb-1">
                        {m.senderRole === 'admin' ? 'You (Admin)' : activeThread.userName} {m.isEncrypted ? '· E2EE' : ''}
                      </div>
                      <p>{m.decodedText}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendAdminReply} className="p-3 border-t border-zinc-200 flex gap-2">
                  <input
                    type="text"
                    required
                    value={adminReply}
                    onChange={(e) => setAdminReply(e.target.value)}
                    placeholder="Reply (encrypted end-to-end)..."
                    className="flex-1 px-3 py-2 text-sm border border-zinc-300"
                  />
                  <button type="submit" className="px-4 py-2 bg-zinc-950 text-white text-xs font-semibold inline-flex items-center gap-1">
                    <Send className="w-3.5 h-3.5" /> Reply
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* COUPONS */}
      {tab === 'coupons' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!couponCode.trim()) return;
              await saveCoupon({
                code: couponCode,
                discountType: couponType,
                value: couponValue,
                minOrderNpr: couponMinOrder,
                maxUses: couponMaxUses,
                usedCount: 0,
                active: true,
              });
              setCouponCode('');
              onRefreshStore();
              setStatusBanner('Coupon saved.');
            }}
            className="lg:col-span-5 border border-zinc-200 bg-white p-6 space-y-3"
          >
            <h2 className="font-semibold text-base">Create Discount Coupon</h2>
            <input
              type="text"
              required
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              placeholder="Code (e.g. HETAUDA10)"
              className="w-full px-3 py-2 text-sm border border-zinc-300 uppercase font-mono-num"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={couponType}
                onChange={(e) => setCouponType(e.target.value as 'percent' | 'fixed')}
                className="px-3 py-2 text-sm border border-zinc-300 bg-white"
              >
                <option value="percent">Percentage (%)</option>
                <option value="fixed">Fixed NPR</option>
              </select>
              <input
                type="number"
                required
                min={1}
                value={couponValue}
                onChange={(e) => setCouponValue(Number(e.target.value))}
                placeholder="Value"
                className="px-3 py-2 text-sm border border-zinc-300 font-mono-num"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-500">Min Order (NPR)</label>
                <input
                  type="number"
                  value={couponMinOrder}
                  onChange={(e) => setCouponMinOrder(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-500">Max Uses</label>
                <input
                  type="number"
                  value={couponMaxUses}
                  onChange={(e) => setCouponMaxUses(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 font-mono-num"
                />
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 bg-zinc-950 text-white text-xs font-semibold">
              Save Coupon
            </button>
          </form>

          <div className="lg:col-span-7 border border-zinc-200 bg-white p-5 space-y-3">
            <h2 className="font-semibold text-sm">Active Coupons ({coupons.length})</h2>
            <div className="divide-y divide-zinc-100 text-xs">
              {coupons.map((c) => (
                <div key={c.id} className="py-3 flex items-center justify-between">
                  <div>
                    <span className="font-mono-num font-bold">{c.code}</span>
                    <span className="text-zinc-600 ml-3">
                      {c.discountType === 'percent' ? `${c.value}% off` : formatNpr(c.value)} · Min {formatNpr(c.minOrderNpr)} · Used {c.usedCount}/{c.maxUses}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await saveCoupon({ ...c, active: !c.active });
                      onRefreshStore();
                    }}
                    className="px-2.5 py-1 border border-zinc-300 font-semibold"
                  >
                    {c.active ? 'Disable' : 'Enable'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* BILLING & POS */}
      {tab === 'billing' && (
        <AdminBillingTab
          config={config}
          products={products}
          inventory={inventory}
          orders={orders}
          bills={bills}
          onReloadAdmin={loadAdminData}
          onRefreshStore={onRefreshStore}
          onBanner={setStatusBanner}
        />
      )}

      {/* ACCOUNTING & REPORTS */}
      {tab === 'finance' && (
        <AdminAccountingTab
          products={products}
          inventory={inventory}
          orders={orders}
          bills={bills}
          expenses={expenses}
          accountingEntries={accountingEntries}
          onReloadAdmin={loadAdminData}
          onBanner={setStatusBanner}
        />
      )}

      {/* WEBSITE SETTINGS */}
      {tab === 'settings' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveStoreConfig(cfgDraft);
            setStatusBanner('Store settings, delivery zones, and merchant QR info saved.');
            onRefreshStore();
          }}
          className="border border-zinc-200 bg-white p-6 space-y-5 max-w-3xl"
        >
          <h2 className="font-semibold text-base">Website, Shipping &amp; Payment Settings</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-zinc-600 mb-1">Store Phone Number</label>
              <input
                type="tel"
                value={cfgDraft.supportPhone || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, supportPhone: e.target.value })}
                placeholder="9817215639"
                className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Store Email Address</label>
              <input
                type="email"
                value={cfgDraft.supportEmail || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, supportEmail: e.target.value })}
                placeholder="Avitro123@gmail.com"
                className="w-full px-3 py-2 border border-zinc-300"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Announcement (EN)</label>
              <input
                type="text"
                value={cfgDraft.announcementEn || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, announcementEn: e.target.value })}
                className="w-full px-3 py-2 border border-zinc-300"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Announcement (NE)</label>
              <input
                type="text"
                value={cfgDraft.announcementNe || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, announcementNe: e.target.value })}
                className="w-full px-3 py-2 border border-zinc-300"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Hetauda Local Delivery (NPR)</label>
              <input
                type="number"
                value={cfgDraft.hetaudaDeliveryNpr}
                onChange={(e) => setCfgDraft({ ...cfgDraft, hetaudaDeliveryNpr: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Bagmati Courier Delivery (NPR)</label>
              <input
                type="number"
                value={cfgDraft.bagmatiDeliveryNpr}
                onChange={(e) => setCfgDraft({ ...cfgDraft, bagmatiDeliveryNpr: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Nationwide Courier Delivery (NPR)</label>
              <input
                type="number"
                value={cfgDraft.nationwideDeliveryNpr}
                onChange={(e) => setCfgDraft({ ...cfgDraft, nationwideDeliveryNpr: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Free Delivery Threshold (NPR)</label>
              <input
                type="number"
                value={cfgDraft.freeDeliveryThresholdNpr}
                onChange={(e) => setCfgDraft({ ...cfgDraft, freeDeliveryThresholdNpr: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Merchant QR Account Name</label>
              <input
                type="text"
                value={cfgDraft.merchantQrAccountName || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, merchantQrAccountName: e.target.value })}
                className="w-full px-3 py-2 border border-zinc-300"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Merchant QR Provider</label>
              <input
                type="text"
                value={cfgDraft.merchantQrProvider || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, merchantQrProvider: e.target.value })}
                className="w-full px-3 py-2 border border-zinc-300"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">GA4 Measurement ID</label>
              <input
                type="text"
                value={cfgDraft.ga4Id || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, ga4Id: e.target.value })}
                placeholder="G-XXXXXXXXXX"
                className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Meta Pixel ID</label>
              <input
                type="text"
                value={cfgDraft.metaPixelId || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, metaPixelId: e.target.value })}
                placeholder="Optional"
                className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
              />
            </div>
          </div>

          {/* Official Merchant QR Setup */}
          <div className="border border-zinc-200 bg-zinc-50 p-4 space-y-3 text-xs">
            <div className="font-semibold text-sm text-zinc-950">Merchant Payment QR Setup</div>
            <p className="text-zinc-600">
              Upload your verified bank/Fonepay/eSewa merchant QR PNG/JPG image OR paste your EMVCo Merchant QR payload string below. When left blank, checkout renders an order-reference QR for manual Admin settlement verification.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-600 mb-1">Official Merchant QR Image URL</label>
                <input
                  type="text"
                  value={cfgDraft.merchantQrImageUrl || ''}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, merchantQrImageUrl: e.target.value })}
                  placeholder="/uploads/... or https://..."
                  className="w-full px-3 py-2 border border-zinc-300 bg-white"
                />
              </div>
              <div>
                <label className="block text-zinc-600 mb-1">Upload Merchant QR Image (PNG / JPG)</label>
                <label className="inline-flex items-center gap-2 px-3 py-2 border border-zinc-300 bg-white cursor-pointer hover:border-zinc-950 w-full">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{qrUploading ? 'Uploading QR...' : 'Choose QR Image File'}</span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setQrUploading(true);
                      try {
                        const fd = new FormData();
                        fd.append('artwork', file);
                        const resp = await authFetch('/api/uploads/custom-design', {
                          method: 'POST',
                          body: fd,
                        });
                        const data = await resp.json();
                        if (resp.ok && data.url) {
                          setCfgDraft((prev) => ({ ...prev, merchantQrImageUrl: data.url }));
                        }
                      } finally {
                        setQrUploading(false);
                      }
                    }}
                  />
                </label>
              </div>
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Verified EMVCo / Fonepay / NepalPay QR Payload String (Optional)</label>
              <input
                type="text"
                value={cfgDraft.merchantQrPayload || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, merchantQrPayload: e.target.value })}
                placeholder="Paste raw merchant QR string if not uploading an image"
                className="w-full px-3 py-2 border border-zinc-300 bg-white font-mono-num"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">QR Payment Instructions Shown to Customers</label>
              <input
                type="text"
                value={cfgDraft.merchantQrInstructions || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, merchantQrInstructions: e.target.value })}
                className="w-full px-3 py-2 border border-zinc-300 bg-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={async () => {
                  const r = await fetch('/api/payments/qr/preview', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      totalAmount: 1000,
                      merchantAccountName: cfgDraft.merchantQrAccountName,
                      merchantProvider: cfgDraft.merchantQrProvider,
                      merchantQrPayload: cfgDraft.merchantQrPayload,
                    }),
                  });
                  const d = await r.json();
                  if (r.ok && d.qrDataUrl) setQrSettingsPreviewUrl(d.qrDataUrl);
                }}
                className="px-3 py-1.5 border border-zinc-950 bg-white font-semibold hover:bg-zinc-100"
              >
                Preview Current QR
              </button>
              {(cfgDraft.merchantQrImageUrl || qrSettingsPreviewUrl) && (
                <img
                  src={cfgDraft.merchantQrImageUrl || qrSettingsPreviewUrl}
                  alt="Merchant QR Preview"
                  className="w-24 h-24 object-contain border border-zinc-300 bg-white p-1"
                />
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-xs pt-2">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={cfgDraft.esewaEnabled ?? true} onChange={(e) => setCfgDraft({ ...cfgDraft, esewaEnabled: e.target.checked })} />
              eSewa Enabled
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={cfgDraft.khaltiEnabled ?? true} onChange={(e) => setCfgDraft({ ...cfgDraft, khaltiEnabled: e.target.checked })} />
              Khalti Enabled
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={cfgDraft.qrEnabled ?? true} onChange={(e) => setCfgDraft({ ...cfgDraft, qrEnabled: e.target.checked })} />
              Merchant QR Enabled
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={cfgDraft.codEnabled ?? true} onChange={(e) => setCfgDraft({ ...cfgDraft, codEnabled: e.target.checked })} />
              COD Enabled
            </label>
          </div>

          <button type="submit" className="px-6 py-2.5 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800">
            Save Store Configuration
          </button>

          <div className="border-t border-zinc-200 pt-6 space-y-4">
            <h3 className="font-semibold text-sm text-zinc-950">Server Secret Keys &amp; E2EE Key Status</h3>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Live merchant secret keys must only be stored in server-side environment secrets (<strong>Settings &rarr; Secrets</strong> in AI Studio) and are never exposed to the browser.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 border border-zinc-200 bg-zinc-50 flex justify-between">
                <span>ESEWA_MERCHANT_CODE</span>
                <span className="font-mono-num font-semibold">{secretsStatus?.esewaMerchantCodeMode || 'Sandbox (EPAYTEST)'}</span>
              </div>
              <div className="p-3 border border-zinc-200 bg-zinc-50 flex justify-between">
                <span>ESEWA_SECRET_KEY</span>
                <span className="font-mono-num font-semibold">{secretsStatus?.esewaSecretConfigured ? 'Configured (Live/Custom)' : 'Sandbox Fallback'}</span>
              </div>
              <div className="p-3 border border-zinc-200 bg-zinc-50 flex justify-between">
                <span>KHALTI_SECRET_KEY</span>
                <span className="font-mono-num font-semibold">{secretsStatus?.khaltiSecretConfigured ? 'Configured' : 'Pending Merchant Key'}</span>
              </div>
              <div className="p-3 border border-zinc-200 bg-zinc-50 flex justify-between">
                <span>AVITRO_SERVER_SECRET</span>
                <span className="font-mono-num font-semibold">{secretsStatus?.serverSigningActive ? 'Active (256-bit HMAC)' : 'Active'}</span>
              </div>
            </div>

            {e2eeKeyRecord && (
              <div className="p-4 border border-zinc-200 bg-zinc-50 space-y-2 text-xs">
                <div className="font-semibold text-zinc-950">Admin E2EE Identity Key (ECDH P-256)</div>
                <div className="font-mono-num text-zinc-700 break-all">Fingerprint: {e2eeKeyRecord.fingerprint}</div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="password"
                    value={adminBackupPass}
                    onChange={(e) => setAdminBackupPass(e.target.value)}
                    placeholder="Passphrase (min 8 chars) to export Admin key"
                    className="flex-1 min-w-[200px] px-3 py-1.5 border border-zinc-300 bg-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (adminBackupPass.length < 8) return;
                      const out = await exportEncryptedKeyBackup(e2eeKeyRecord, adminBackupPass);
                      setAdminBackupJson(out);
                    }}
                    className="px-3 py-1.5 bg-zinc-950 text-white font-semibold"
                  >
                    Export Admin E2EE Key
                  </button>
                </div>
                {adminBackupJson && (
                  <textarea
                    readOnly
                    rows={3}
                    value={adminBackupJson}
                    className="w-full p-2 font-mono-num text-[11px] border border-zinc-300 bg-white"
                  />
                )}
              </div>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
