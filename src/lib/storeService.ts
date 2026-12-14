import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  AccountingEntry,
  BillPaymentMethod,
  BillPaymentStatus,
  BillRecord,
  Category,
  Coupon,
  CustomPrintRequest,
  ExpenseRecord,
  InventoryVariant,
  OrderItem,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductReview,
  StockMovement,
  StoreConfig,
  SupportMessage,
  SupportThread,
  UserProfilePrivate,
} from '../types/avitro';
import { DEFAULT_CATEGORIES } from './i18n';

export const DEFAULT_STORE_CONFIG: StoreConfig = {
  configId: 'public',
  storeName: 'AVITRO',
  tagline: 'Wear Your Identity.',
  location: 'Hetauda, Nepal',
  supportPhone: '9817215639',
  supportEmail: 'Avitro123@gmail.com',
  announcementEn: 'Hetauda Local & Nationwide Nepal Delivery · Custom Printing Studio',
  announcementNe: 'हेटौंडा लोकल र नेपालभरि डेलिभरी · कस्टम प्रिन्टिङ स्टुडियो',
  merchantQrAccountName: 'AVITRO Clothing & Custom Printing (Hetauda)',
  merchantQrProvider: 'Fonepay / NepalPay Merchant QR',
  merchantQrInstructions:
    'Scan using eSewa, Khalti, or Mobile Banking. Enter your Order ID in remarks and submit the transaction reference below for Admin verification.',
  merchantQrImageUrl: '',
  merchantQrPayload: '',
  hetaudaDeliveryNpr: 100,
  bagmatiDeliveryNpr: 150,
  nationwideDeliveryNpr: 220,
  freeDeliveryThresholdNpr: 4500,
  esewaEnabled: true,
  khaltiEnabled: true,
  qrEnabled: true,
  codEnabled: true,
  ga4Id: '',
  metaPixelId: '',
};

export function formatNpr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `NPR ${safe.toLocaleString('en-NP', { maximumFractionDigits: 0 })}`;
}

export function sanitizeSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120) || 'item';
}

export function makeSafeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function makeTrackingKey(orderId: string, phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const last4 = digits.slice(-4) || '0000';
  return `${orderId}_${last4}`;
}

// ==================== STORE CONFIG & CATEGORIES ====================
export async function fetchStoreConfig(): Promise<StoreConfig> {
  const path = 'storeConfig/public';
  try {
    const snap = await getDoc(doc(db, 'storeConfig', 'public'));
    if (snap.exists()) {
      return {
        ...DEFAULT_STORE_CONFIG,
        ...(snap.data() as Partial<StoreConfig>),
        supportPhone: (snap.data() as Partial<StoreConfig>).supportPhone || DEFAULT_STORE_CONFIG.supportPhone,
        supportEmail: (snap.data() as Partial<StoreConfig>).supportEmail || DEFAULT_STORE_CONFIG.supportEmail,
      };
    }
    return DEFAULT_STORE_CONFIG;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStoreConfig(config: StoreConfig): Promise<void> {
  const path = 'storeConfig/public';
  try {
    await setDoc(doc(db, 'storeConfig', 'public'), {
      configId: 'public',
      storeName: config.storeName.slice(0, 80),
      tagline: config.tagline.slice(0, 120),
      location: config.location.slice(0, 120),
      supportPhone: (config.supportPhone || DEFAULT_STORE_CONFIG.supportPhone || '').slice(0, 40),
      supportEmail: (config.supportEmail || DEFAULT_STORE_CONFIG.supportEmail || '').slice(0, 160),
      announcementEn: (config.announcementEn || '').slice(0, 200),
      announcementNe: (config.announcementNe || '').slice(0, 200),
      merchantQrAccountName: (config.merchantQrAccountName || '').slice(0, 120),
      merchantQrProvider: (config.merchantQrProvider || '').slice(0, 80),
      merchantQrInstructions: (config.merchantQrInstructions || '').slice(0, 400),
      merchantQrImageUrl: (config.merchantQrImageUrl || '').slice(0, 600),
      merchantQrPayload: (config.merchantQrPayload || '').slice(0, 800),
      adminE2eePubKeyJwk: (config.adminE2eePubKeyJwk || '').slice(0, 1200),
      adminE2eeFingerprint: (config.adminE2eeFingerprint || '').slice(0, 128),
      hetaudaDeliveryNpr: Math.max(0, Number(config.hetaudaDeliveryNpr) || 0),
      bagmatiDeliveryNpr: Math.max(0, Number(config.bagmatiDeliveryNpr) || 0),
      nationwideDeliveryNpr: Math.max(0, Number(config.nationwideDeliveryNpr) || 0),
      freeDeliveryThresholdNpr: Math.max(0, Number(config.freeDeliveryThresholdNpr) || 0),
      esewaEnabled: config.esewaEnabled ?? true,
      khaltiEnabled: config.khaltiEnabled ?? true,
      qrEnabled: config.qrEnabled ?? true,
      codEnabled: config.codEnabled ?? true,
      ga4Id: (config.ga4Id || '').slice(0, 40),
      metaPixelId: (config.metaPixelId || '').slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCategories(): Promise<Category[]> {
  const path = 'categories';
  try {
    const q = query(collection(db, path), orderBy('sortOrder', 'asc'), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) {
      return DEFAULT_CATEGORIES;
    }
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCategory(cat: Category): Promise<void> {
  const path = `categories/${cat.id}`;
  try {
    await setDoc(doc(db, 'categories', cat.id), {
      name: cat.name.slice(0, 80),
      nameNe: (cat.nameNe || cat.name).slice(0, 80),
      slug: sanitizeSlug(cat.slug || cat.name),
      description: (cat.description || '').slice(0, 300),
      sortOrder: Number(cat.sortOrder) || 1,
      active: Boolean(cat.active),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function initializeDefaultCategories(): Promise<void> {
  const batch = writeBatch(db);
  for (const cat of DEFAULT_CATEGORIES) {
    batch.set(doc(db, 'categories', cat.id), {
      name: cat.name,
      nameNe: cat.nameNe,
      slug: cat.slug,
      description: cat.description,
      sortOrder: cat.sortOrder,
      active: cat.active,
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'categories');
  }
}

// ==================== PRODUCTS, INVENTORY & REVIEWS ====================
export async function fetchProducts(): Promise<Product[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchInventory(): Promise<InventoryVariant[]> {
  const path = 'inventory';
  try {
    const q = query(collection(db, path), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryVariant, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProductWithVariants(
  product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  initialStockPerVariant: number,
  isNew: boolean,
): Promise<string> {
  const productId = product.id || makeSafeId('prod');
  const actorUid = auth.currentUser?.uid || 'admin';
  const path = `products/${productId}`;
  try {
    const existingSnap = isNew ? null : await getDoc(doc(db, 'products', productId));
    const payload: Record<string, unknown> = {
      name: product.name.slice(0, 140),
      slug: sanitizeSlug(product.slug || product.name),
      categoryId: product.categoryId.slice(0, 128),
      categoryName: product.categoryName.slice(0, 80),
      description: product.description.slice(0, 2000),
      basePriceNpr: Math.max(0, Number(product.basePriceNpr) || 0),
      costPriceNpr: Math.max(0, Number(product.costPriceNpr) || 0),
      sku: product.sku.slice(0, 64),
      sizes: product.sizes.slice(0, 10),
      colors: product.colors.slice(0, 12),
      sizeGuideNote: (product.sizeGuideNote || 'Chest: S 38" · M 40" · L 42" · XL 44" · XXL 46"').slice(0, 600),
      imageUrl: (product.imageUrl || '').slice(0, 600),
      isPlaceholderImage: Boolean(product.isPlaceholderImage ?? !product.imageUrl),
      featured: Boolean(product.featured),
      newArrival: Boolean(product.newArrival),
      bestSeller: Boolean(product.bestSeller),
      active: Boolean(product.active),
      updatedAt: serverTimestamp(),
      createdAt: existingSnap?.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    };

    await setDoc(doc(db, 'products', productId), payload);

    // Ensure variation inventory rows exist for every color × size
    const batch = writeBatch(db);
    for (const color of product.colors.slice(0, 12)) {
      for (const size of product.sizes.slice(0, 10)) {
        const variantId = `${productId}_${sanitizeSlug(color)}_${sanitizeSlug(size)}`.slice(0, 120);
        const varRef = doc(db, 'inventory', variantId);
        const varSnap = await getDoc(varRef);
        if (!varSnap.exists()) {
          const stock = Math.max(0, Number(initialStockPerVariant) || 0);
          batch.set(varRef, {
            productId,
            sku: `${product.sku}-${sanitizeSlug(color).toUpperCase()}-${size}`.slice(0, 80),
            productName: product.name.slice(0, 140),
            color,
            size,
            openingStock: stock,
            purchases: 0,
            sales: 0,
            returnsCount: 0,
            damagedStock: 0,
            adjustments: 0,
            currentStock: stock,
            lowStockThreshold: 5,
            updatedAt: serverTimestamp(),
          });
          if (stock > 0) {
            const movId = makeSafeId('mov');
            batch.set(doc(db, 'stockMovements', movId), {
              variantId,
              productId,
              sku: `${product.sku}-${sanitizeSlug(color).toUpperCase()}-${size}`.slice(0, 80),
              type: 'opening',
              quantityDelta: stock,
              previousStock: 0,
              newStock: stock,
              referenceId: productId,
              note: 'Opening stock initialized on product creation',
              actorUid,
              createdAt: serverTimestamp(),
            });
          }
        }
      }
    }
    await batch.commit();
    return productId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

export async function adjustInventoryStock(
  variant: InventoryVariant,
  type: 'purchase' | 'return' | 'damaged' | 'adjustment',
  quantity: number,
  note: string,
): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) throw new Error('Authentication required.');
  const path = `inventory/${variant.id}`;
  try {
    const qty = Math.trunc(quantity);
    if (qty === 0) return;

    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'inventory', variant.id);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Variant not found.');
      const cur = snap.data() as InventoryVariant;

      let delta = qty;
      let purchases = cur.purchases;
      let returnsCount = cur.returnsCount;
      let damagedStock = cur.damagedStock;
      let adjustments = cur.adjustments;

      if (type === 'purchase') {
        delta = Math.abs(qty);
        purchases += delta;
      } else if (type === 'return') {
        delta = Math.abs(qty);
        returnsCount += delta;
      } else if (type === 'damaged') {
        delta = -Math.abs(qty);
        damagedStock += Math.abs(qty);
      } else {
        adjustments += qty;
      }

      const newStock = Math.max(0, cur.currentStock + delta);
      tx.update(ref, {
        purchases,
        returnsCount,
        damagedStock,
        adjustments,
        currentStock: newStock,
        updatedAt: serverTimestamp(),
      });

      const movId = makeSafeId('mov');
      tx.set(doc(db, 'stockMovements', movId), {
        variantId: variant.id,
        productId: cur.productId,
        sku: cur.sku,
        type,
        quantityDelta: delta,
        previousStock: cur.currentStock,
        newStock,
        referenceId: 'ADMIN-MANUAL',
        note: note.slice(0, 300),
        actorUid,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchStockMovements(): Promise<StockMovement[]> {
  const path = 'stockMovements';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockMovement, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchProductReviews(productId: string): Promise<ProductReview[]> {
  const path = `products/${productId}/reviews`;
  try {
    const q = query(collection(db, 'products', productId, 'reviews'), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductReview, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitProductReview(
  productId: string,
  rating: number,
  comment: string,
  verifiedPurchase: boolean,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to submit a review.');
  const reviewId = makeSafeId('rev');
  const path = `products/${productId}/reviews/${reviewId}`;
  try {
    await setDoc(doc(db, 'products', productId, 'reviews', reviewId), {
      productId,
      userId: user.uid,
      authorName: (user.displayName || 'AVITRO Customer').slice(0, 80),
      rating: Math.min(5, Math.max(1, Math.round(rating))),
      comment: comment.trim().slice(0, 1000),
      verifiedPurchase,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ==================== COUPONS ====================
export async function fetchCoupons(): Promise<Coupon[]> {
  const path = 'coupons';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCoupon(coupon: Omit<Coupon, 'id' | 'updatedAt'> & { id?: string }): Promise<void> {
  const id = coupon.id || sanitizeSlug(coupon.code).toUpperCase();
  const path = `coupons/${id}`;
  try {
    await setDoc(doc(db, 'coupons', id), {
      code: coupon.code.trim().toUpperCase().slice(0, 32),
      discountType: coupon.discountType,
      value: Math.max(1, Number(coupon.value) || 0),
      minOrderNpr: Math.max(0, Number(coupon.minOrderNpr) || 0),
      maxUses: Math.max(1, Number(coupon.maxUses) || 100),
      usedCount: Math.max(0, Number(coupon.usedCount) || 0),
      active: Boolean(coupon.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ==================== ORDERS & ATOMIC STOCK DEDUCTION ====================
export async function placeOrderInFirestore(params: {
  orderId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  province: string;
  district: string;
  municipality: string;
  ward: string;
  street: string;
  items: OrderItem[];
  subtotalNpr: number;
  discountNpr: number;
  couponCode?: string;
  couponId?: string;
  deliveryChargeNpr: number;
  totalNpr: number;
  paymentMethod: PaymentMethod;
  transactionRef: string;
  deliveryLat?: number;
  deliveryLng?: number;
  deliveryLabel?: string;
  qrProofNote?: string;
  encryptedBrief?: string;
}): Promise<OrderRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to complete your order.');

  const paymentStatus: PaymentStatus =
    params.paymentMethod === 'qr' ? 'verification_required' : 'pending';

  const orderStatus: OrderStatus =
    params.paymentMethod === 'cod'
      ? 'Confirmed'
      : params.paymentMethod === 'qr'
        ? 'Payment Verification'
        : 'Pending Payment';

  const trackingKey = makeTrackingKey(params.orderId, params.customerPhone);
  const path = `orders/${params.orderId}`;

  try {
    await runTransaction(db, async (tx) => {
      // 1. Verify and deduct stock if COD (immediate confirmed sale); for online/QR, deduct on verification/confirmation
      // Wait: to prevent overselling, check stock availability for all items!
      const variantSnaps = [];
      for (const item of params.items) {
        if (item.variantId && !item.variantId.startsWith('custom-')) {
          const vRef = doc(db, 'inventory', item.variantId);
          const vSnap = await tx.get(vRef);
          variantSnaps.push({ item, vRef, vSnap });
        }
      }

      let couponSnap = null;
      let couponRef = null;
      if (params.couponId) {
        couponRef = doc(db, 'coupons', params.couponId);
        couponSnap = await tx.get(couponRef);
      }

      for (const { item, vRef, vSnap } of variantSnaps) {
        if (vSnap.exists()) {
          const vData = vSnap.data() as InventoryVariant;
          if (vData.currentStock < item.quantity) {
            throw new Error(`Insufficient stock for ${item.name} (${item.color} / ${item.size}). Available: ${vData.currentStock}`);
          }
          // Deduct stock immediately for Confirmed COD orders; online orders deduct upon verified payment confirmation
          if (orderStatus === 'Confirmed') {
            const newStock = vData.currentStock - item.quantity;
            tx.update(vRef, {
              sales: vData.sales + item.quantity,
              currentStock: newStock,
              updatedAt: serverTimestamp(),
            });
            const movId = makeSafeId('mov');
            tx.set(doc(db, 'stockMovements', movId), {
              variantId: item.variantId,
              productId: item.productId,
              sku: item.sku,
              type: 'sale',
              quantityDelta: -item.quantity,
              previousStock: vData.currentStock,
              newStock,
              referenceId: params.orderId,
              note: `COD Order ${params.orderId}`,
              actorUid: user.uid,
              createdAt: serverTimestamp(),
            });
          }
        }
      }

      if (couponRef && couponSnap?.exists()) {
        const c = couponSnap.data() as Coupon;
        if (c.active && c.usedCount < c.maxUses) {
          tx.update(couponRef, {
            usedCount: c.usedCount + 1,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const orderPayload: Record<string, unknown> = {
        orderId: params.orderId,
        userId: user.uid,
        customerName: params.customerName.slice(0, 120),
        customerPhone: params.customerPhone.slice(0, 30),
        customerEmail: params.customerEmail.slice(0, 160),
        province: params.province.slice(0, 60),
        district: params.district.slice(0, 60),
        municipality: params.municipality.slice(0, 80),
        ward: params.ward.slice(0, 20),
        street: params.street.slice(0, 240),
        items: params.items.slice(0, 50),
        subtotalNpr: params.subtotalNpr,
        discountNpr: params.discountNpr,
        couponCode: (params.couponCode || '').slice(0, 32),
        deliveryChargeNpr: params.deliveryChargeNpr,
        totalNpr: params.totalNpr,
        paymentMethod: params.paymentMethod,
        paymentStatus,
        orderStatus,
        transactionRef: params.transactionRef.slice(0, 128),
        gatewayFeeNpr: 0,
        amountReceivedNpr: 0,
        refundAmountNpr: 0,
        courierName: '',
        courierTrackingRef: '',
        deliveryLabel: (params.deliveryLabel || '').slice(0, 200),
        deliveryEtaNote: '',
        qrProofNote: (params.qrProofNote || '').slice(0, 300),
        encryptedBrief: (params.encryptedBrief || '').slice(0, 8000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof params.deliveryLat === 'number' && Number.isFinite(params.deliveryLat)) {
        orderPayload.deliveryLat = params.deliveryLat;
      }
      if (typeof params.deliveryLng === 'number' && Number.isFinite(params.deliveryLng)) {
        orderPayload.deliveryLng = params.deliveryLng;
      }

      tx.set(doc(db, 'orders', params.orderId), orderPayload);
      tx.set(doc(db, 'orderTracking', trackingKey), {
        orderId: params.orderId,
        userId: user.uid,
        orderStatus,
        paymentStatus,
        paymentMethod: params.paymentMethod,
        totalNpr: params.totalNpr,
        courierName: '',
        courierTrackingRef: '',
        deliveryEtaNote: '',
        updatedAt: serverTimestamp(),
      });
    });

    const createdSnap = await getDoc(doc(db, 'orders', params.orderId));
    return { id: createdSnap.id, ...(createdSnap.data() as Omit<OrderRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function completeVerifiedOnlinePayment(
  order: OrderRecord,
  verified: boolean,
  refId: string,
  gatewayFeeNpr: number,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');
  const path = `orders/${order.orderId}`;
  const trackingKey = makeTrackingKey(order.orderId, order.customerPhone);
  try {
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'orders', order.orderId);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found.');
      const current = orderSnap.data() as OrderRecord;

      // Prevent duplicate processing
      if (current.paymentStatus === 'paid') return;

      const nextPaymentStatus: PaymentStatus = verified ? 'paid' : 'failed';
      const nextOrderStatus: OrderStatus = verified ? 'Confirmed' : 'Pending Payment';

      if (verified) {
        for (const item of current.items) {
          if (item.variantId && !item.variantId.startsWith('custom-')) {
            const vRef = doc(db, 'inventory', item.variantId);
            const vSnap = await tx.get(vRef);
            if (vSnap.exists()) {
              const vData = vSnap.data() as InventoryVariant;
              const newStock = Math.max(0, vData.currentStock - item.quantity);
              tx.update(vRef, {
                sales: vData.sales + item.quantity,
                currentStock: newStock,
                updatedAt: serverTimestamp(),
              });
              const movId = makeSafeId('mov');
              tx.set(doc(db, 'stockMovements', movId), {
                variantId: item.variantId,
                productId: item.productId,
                sku: item.sku,
                type: 'sale',
                quantityDelta: -item.quantity,
                previousStock: vData.currentStock,
                newStock,
                referenceId: current.orderId,
                note: `Verified ${current.paymentMethod.toUpperCase()} payment (${refId})`,
                actorUid: user.uid,
                createdAt: serverTimestamp(),
              });
            }
          }
        }
      }

      tx.update(orderRef, {
        paymentStatus: nextPaymentStatus,
        orderStatus: nextOrderStatus,
        transactionRef: refId.slice(0, 128),
        gatewayFeeNpr: Math.max(0, gatewayFeeNpr),
        amountReceivedNpr: verified ? current.totalNpr : 0,
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'orderTracking', trackingKey),
        {
          orderId: current.orderId,
          userId: current.userId,
          orderStatus: nextOrderStatus,
          paymentStatus: nextPaymentStatus,
          paymentMethod: current.paymentMethod,
          totalNpr: current.totalNpr,
          courierName: current.courierName || '',
          courierTrackingRef: current.courierTrackingRef || '',
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitQrPaymentReference(order: OrderRecord, note: string): Promise<void> {
  const path = `orders/${order.orderId}`;
  try {
    await updateDoc(doc(db, 'orders', order.orderId), {
      qrProofNote: note.slice(0, 300),
      paymentStatus: 'verification_required',
      orderStatus: 'Payment Verification',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateOrder(
  order: OrderRecord,
  updates: {
    orderStatus?: OrderStatus;
    paymentStatus?: PaymentStatus;
    amountReceivedNpr?: number;
    refundAmountNpr?: number;
    gatewayFeeNpr?: number;
    courierName?: string;
    courierTrackingRef?: string;
    deliveryEtaNote?: string;
  },
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin authentication required.');
  const path = `orders/${order.orderId}`;
  const trackingKey = makeTrackingKey(order.orderId, order.customerPhone);

  try {
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'orders', order.orderId);
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Order not found.');
      const cur = snap.data() as OrderRecord;

      const nextStatus = updates.orderStatus ?? cur.orderStatus;
      const nextPaymentStatus = updates.paymentStatus ?? cur.paymentStatus;

      // If transitioning from Payment Verification/Pending to Confirmed & paid for QR/online, deduct stock once
      const shouldDeductNow =
        cur.paymentStatus !== 'paid' &&
        nextPaymentStatus === 'paid' &&
        cur.orderStatus !== 'Confirmed';

      if (shouldDeductNow) {
        for (const item of cur.items) {
          if (item.variantId && !item.variantId.startsWith('custom-')) {
            const vRef = doc(db, 'inventory', item.variantId);
            const vSnap = await tx.get(vRef);
            if (vSnap.exists()) {
              const vData = vSnap.data() as InventoryVariant;
              const newStock = Math.max(0, vData.currentStock - item.quantity);
              tx.update(vRef, {
                sales: vData.sales + item.quantity,
                currentStock: newStock,
                updatedAt: serverTimestamp(),
              });
              const movId = makeSafeId('mov');
              tx.set(doc(db, 'stockMovements', movId), {
                variantId: item.variantId,
                productId: item.productId,
                sku: item.sku,
                type: 'sale',
                quantityDelta: -item.quantity,
                previousStock: vData.currentStock,
                newStock,
                referenceId: cur.orderId,
                note: `Admin verified settlement for ${cur.orderId}`,
                actorUid: user.uid,
                createdAt: serverTimestamp(),
              });
            }
          }
        }
      }

      tx.update(orderRef, {
        orderStatus: nextStatus,
        paymentStatus: nextPaymentStatus,
        amountReceivedNpr: updates.amountReceivedNpr ?? cur.amountReceivedNpr,
        refundAmountNpr: updates.refundAmountNpr ?? cur.refundAmountNpr,
        gatewayFeeNpr: updates.gatewayFeeNpr ?? cur.gatewayFeeNpr,
        courierName: (updates.courierName ?? cur.courierName ?? '').slice(0, 80),
        courierTrackingRef: (updates.courierTrackingRef ?? cur.courierTrackingRef ?? '').slice(0, 100),
        deliveryEtaNote: (updates.deliveryEtaNote ?? cur.deliveryEtaNote ?? '').slice(0, 200),
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'orderTracking', trackingKey),
        {
          orderId: cur.orderId,
          userId: cur.userId,
          orderStatus: nextStatus,
          paymentStatus: nextPaymentStatus,
          paymentMethod: cur.paymentMethod,
          totalNpr: cur.totalNpr,
          courierName: (updates.courierName ?? cur.courierName ?? '').slice(0, 80),
          courierTrackingRef: (updates.courierTrackingRef ?? cur.courierTrackingRef ?? '').slice(0, 100),
          deliveryEtaNote: (updates.deliveryEtaNote ?? cur.deliveryEtaNote ?? '').slice(0, 200),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchMyOrders(uid: string): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllOrdersAdmin(): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function trackOrderPublic(orderId: string, phoneLast4: string) {
  const cleanId = orderId.trim();
  const cleanDigits = phoneLast4.replace(/\D/g, '').slice(-4);
  if (!cleanId || cleanDigits.length !== 4) {
    throw new Error('Enter both your Order ID and the last 4 digits of your phone number.');
  }
  const key = `${cleanId}_${cleanDigits}`;
  const path = `orderTracking/${key}`;
  try {
    const snap = await getDoc(doc(db, 'orderTracking', key));
    if (!snap.exists()) return null;
    return snap.data() as {
      orderId: string;
      orderStatus: OrderStatus;
      paymentStatus: PaymentStatus;
      paymentMethod: PaymentMethod;
      totalNpr: number;
      courierName?: string;
      courierTrackingRef?: string;
      deliveryEtaNote?: string;
      updatedAt?: unknown;
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ==================== CUSTOM PRINTING REQUESTS ====================
export async function submitCustomPrintRequest(data: {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  garmentType: CustomPrintRequest['garmentType'];
  size: string;
  color: string;
  quantity: number;
  printPositions: string[];
  artworkUrl: string;
  artworkFileName: string;
  artworkMimeType?: string;
  artworkSizeBytes?: number;
  instructions?: string;
  encryptedInstructions?: string;
  deliveryAddress: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to submit a custom printing request.');
  const reqId = makeSafeId('cpr');
  const path = `customPrintRequests/${reqId}`;
  try {
    await setDoc(doc(db, 'customPrintRequests', reqId), {
      userId: user.uid,
      customerName: data.customerName.slice(0, 120),
      customerPhone: data.customerPhone.slice(0, 30),
      customerEmail: data.customerEmail.slice(0, 160),
      garmentType: data.garmentType,
      size: data.size.slice(0, 16),
      color: data.color.slice(0, 40),
      quantity: Math.max(1, Math.min(10000, Math.round(data.quantity))),
      printPositions: data.printPositions.slice(0, 4),
      artworkUrl: data.artworkUrl.slice(0, 600),
      artworkFileName: data.artworkFileName.slice(0, 200),
      artworkMimeType: (data.artworkMimeType || 'image/png').slice(0, 80),
      artworkSizeBytes: Number(data.artworkSizeBytes) || 0,
      instructions: (data.instructions || '').slice(0, 1500),
      encryptedInstructions: (data.encryptedInstructions || '').slice(0, 8000),
      deliveryAddress: data.deliveryAddress.slice(0, 300),
      status: 'Submitted',
      garmentCostNpr: 0,
      printingCostNpr: 0,
      quotedTotalNpr: 0,
      adminNotes: '',
      linkedOrderId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reqId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchMyCustomPrintRequests(uid: string): Promise<CustomPrintRequest[]> {
  const path = 'customPrintRequests';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomPrintRequest, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllCustomPrintRequestsAdmin(): Promise<CustomPrintRequest[]> {
  const path = 'customPrintRequests';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomPrintRequest, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminQuoteCustomRequest(
  requestId: string,
  garmentCostNpr: number,
  printingCostNpr: number,
  adminNotes: string,
  status: CustomPrintRequest['status'] = 'Quoted',
  linkedOrderId?: string,
): Promise<void> {
  const path = `customPrintRequests/${requestId}`;
  try {
    const total = Math.max(0, garmentCostNpr) + Math.max(0, printingCostNpr);
    const updatePayload: Record<string, unknown> = {
      garmentCostNpr: Math.max(0, garmentCostNpr),
      printingCostNpr: Math.max(0, printingCostNpr),
      quotedTotalNpr: total,
      adminNotes: adminNotes.slice(0, 1000),
      status,
      updatedAt: serverTimestamp(),
    };
    if (linkedOrderId !== undefined) {
      updatePayload.linkedOrderId = linkedOrderId.slice(0, 64);
    }
    await updateDoc(doc(db, 'customPrintRequests', requestId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function customerApproveCustomQuote(requestId: string): Promise<void> {
  const path = `customPrintRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'customPrintRequests', requestId), {
      status: 'Approved',
      linkedOrderId: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ==================== USER PROFILE, E2EE KEYS & SUPPORT ====================
export async function syncUserOnAuth(): Promise<{ isAdmin: boolean }> {
  const user = auth.currentUser;
  if (!user) return { isAdmin: false };

  const pubPath = `users/${user.uid}`;
  const privPath = `users/${user.uid}/private/profile`;

  try {
    const pubSnap = await getDoc(doc(db, 'users', user.uid));
    if (!pubSnap.exists()) {
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        displayName: (user.displayName || 'AVITRO Customer').slice(0, 100),
        preferredLang: 'en',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const privSnap = await getDoc(doc(db, 'users', user.uid, 'private', 'profile'));
    if (!privSnap.exists()) {
      await setDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
        uid: user.uid,
        email: (user.email || '').slice(0, 160),
        phone: '',
        province: 'Bagmati Province',
        district: 'Makwanpur',
        municipality: 'Hetauda',
        ward: '',
        street: '',
        encryptedAddressesPayload: '',
        updatedAt: serverTimestamp(),
      });
    }

    let isAdmin =
      Boolean(user.emailVerified) &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    if (!isAdmin) {
      try {
        const admSnap = await getDoc(doc(db, 'admins', user.uid));
        isAdmin = admSnap.exists();
      } catch {
        isAdmin = false;
      }
    }
    return { isAdmin };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${pubPath} | ${privPath}`);
  }
}

export async function fetchPrivateProfile(uid: string): Promise<UserProfilePrivate | null> {
  const path = `users/${uid}/private/profile`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'profile'));
    return snap.exists() ? (snap.data() as UserProfilePrivate) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePrivateProfile(
  uid: string,
  profile: Partial<UserProfilePrivate>,
): Promise<void> {
  const path = `users/${uid}/private/profile`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'private', 'profile'),
      {
        uid,
        email: (profile.email || auth.currentUser?.email || '').slice(0, 160),
        phone: (profile.phone || '').slice(0, 30),
        province: (profile.province || '').slice(0, 60),
        district: (profile.district || '').slice(0, 60),
        municipality: (profile.municipality || '').slice(0, 80),
        ward: (profile.ward || '').slice(0, 20),
        street: (profile.street || '').slice(0, 200),
        encryptedAddressesPayload: (profile.encryptedAddressesPayload || '').slice(0, 12000),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function publishE2EEPublicKey(params: {
  uid: string;
  displayName: string;
  role: 'customer' | 'admin';
  publicKeyJwk: JsonWebKey;
  fingerprint: string;
  keyVersion: number;
}): Promise<void> {
  const path = `e2eeKeys/${params.uid}`;
  const jwkString = JSON.stringify(params.publicKeyJwk);
  try {
    await setDoc(doc(db, 'e2eeKeys', params.uid), {
      uid: params.uid,
      displayName: params.displayName.slice(0, 100),
      role: params.role,
      publicKeyJwk: jwkString.slice(0, 1200),
      fingerprint: params.fingerprint.slice(0, 128),
      keyVersion: params.keyVersion,
      updatedAt: serverTimestamp(),
    });

    // If admin, also mirror public key in storeConfig/public so customers can encrypt briefs to AVITRO
    if (params.role === 'admin') {
      const cfg = await fetchStoreConfig();
      await saveStoreConfig({
        ...cfg,
        adminE2eePubKeyJwk: jwkString.slice(0, 1200),
        adminE2eeFingerprint: params.fingerprint.slice(0, 128),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserE2EEPublicKey(uid: string): Promise<{
  publicKeyJwk: JsonWebKey;
  fingerprint: string;
} | null> {
  const path = `e2eeKeys/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'e2eeKeys', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as { publicKeyJwk: string; fingerprint: string };
    return {
      publicKeyJwk: JSON.parse(data.publicKeyJwk) as JsonWebKey,
      fingerprint: data.fingerprint,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createSupportThread(subject: string, relatedOrderId?: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const threadId = makeSafeId('thr');
  const path = `supportThreads/${threadId}`;
  try {
    await setDoc(doc(db, 'supportThreads', threadId), {
      userId: user.uid,
      userName: (user.displayName || 'Customer').slice(0, 100),
      subject: subject.trim().slice(0, 160),
      status: 'Open',
      relatedOrderId: (relatedOrderId || '').slice(0, 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return threadId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchSupportThreads(isAdmin: boolean): Promise<SupportThread[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'supportThreads';
  try {
    const q = isAdmin
      ? query(collection(db, path), orderBy('updatedAt', 'desc'), limit(100))
      : query(collection(db, path), where('userId', '==', user.uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportThread, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchThreadMessages(threadId: string): Promise<SupportMessage[]> {
  const path = `supportThreads/${threadId}/messages`;
  try {
    const q = query(collection(db, 'supportThreads', threadId, 'messages'), orderBy('createdAt', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportMessage, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendSupportMessage(params: {
  threadId: string;
  senderRole: 'customer' | 'admin';
  isEncrypted: boolean;
  ciphertext?: string;
  iv?: string;
  senderPubKey?: string;
  keyFingerprint?: string;
  plaintext?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const msgId = makeSafeId('msg');
  const path = `supportThreads/${params.threadId}/messages/${msgId}`;
  try {
    await setDoc(doc(db, 'supportThreads', params.threadId, 'messages', msgId), {
      threadId: params.threadId,
      senderUid: user.uid,
      senderRole: params.senderRole,
      ciphertext: (params.ciphertext || '').slice(0, 16000),
      iv: (params.iv || '').slice(0, 128),
      senderPubKey: (params.senderPubKey || '').slice(0, 1200),
      keyFingerprint: (params.keyFingerprint || '').slice(0, 128),
      plaintext: (params.plaintext || '').slice(0, 2000),
      isEncrypted: params.isEncrypted,
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'supportThreads', params.threadId), {
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ==================== EXPENSES, CUSTOMERS & NEWSLETTER ====================
export async function fetchExpensesAdmin(): Promise<ExpenseRecord[]> {
  const path = 'expenses';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addExpenseAdmin(expense: Omit<ExpenseRecord, 'id' | 'createdBy' | 'createdAt'>): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin auth required.');
  const id = makeSafeId('exp');
  const path = `expenses/${id}`;
  try {
    await setDoc(doc(db, 'expenses', id), {
      title: expense.title.slice(0, 140),
      category: expense.category.slice(0, 60),
      amountNpr: Math.max(0, Number(expense.amountNpr) || 0),
      referenceNote: (expense.referenceNote || '').slice(0, 400),
      date: expense.date.slice(0, 20),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteExpenseAdmin(expenseId: string): Promise<void> {
  const path = `expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAccountingEntriesAdmin(): Promise<AccountingEntry[]> {
  const path = 'accountingEntries';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(400));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AccountingEntry, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAccountingEntryAdmin(
  entry: Omit<AccountingEntry, 'id' | 'createdBy' | 'createdAt'>,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin auth required.');
  const id = makeSafeId('acc');
  const path = `accountingEntries/${id}`;
  try {
    await setDoc(doc(db, 'accountingEntries', id), {
      entryDate: entry.entryDate.slice(0, 20),
      entryType: entry.entryType,
      account: entry.account.slice(0, 60),
      category: entry.category.slice(0, 60),
      title: entry.title.slice(0, 140),
      counterparty: (entry.counterparty || '').slice(0, 120),
      amountNpr: Math.max(0, Number(entry.amountNpr) || 0),
      paymentMode: (entry.paymentMode || '').slice(0, 40),
      referenceNo: (entry.referenceNo || '').slice(0, 80),
      notes: (entry.notes || '').slice(0, 400),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAccountingEntryAdmin(entryId: string): Promise<void> {
  const path = `accountingEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'accountingEntries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==================== BILLING & POS INVOICES ====================
export async function fetchBillsAdmin(): Promise<BillRecord[]> {
  const path = 'bills';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(400));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BillRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createBillAdmin(params: {
  billNo: string;
  billDate: string;
  sourceType: BillRecord['sourceType'];
  linkedOrderId?: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  customerPan?: string;
  items: BillRecord['items'];
  subtotalNpr: number;
  discountNpr: number;
  vatEnabled: boolean;
  vatAmountNpr: number;
  deliveryChargeNpr: number;
  totalNpr: number;
  paidAmountNpr: number;
  paymentMethod: BillPaymentMethod;
  deductStock: boolean;
  notes?: string;
}): Promise<BillRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin authentication required.');
  const id = makeSafeId('bill');
  const path = `bills/${id}`;

  const totalNpr = Math.max(0, Math.round(params.totalNpr));
  const paidAmountNpr = Math.min(totalNpr, Math.max(0, Math.round(params.paidAmountNpr)));
  const dueAmountNpr = Math.max(0, totalNpr - paidAmountNpr);
  const paymentStatus: BillPaymentStatus =
    dueAmountNpr === 0 ? 'paid' : paidAmountNpr > 0 ? 'partial' : 'unpaid';

  try {
    await runTransaction(db, async (tx) => {
      const variantSnaps = [];
      if (params.deductStock) {
        for (const item of params.items) {
          if (item.variantId && !item.variantId.startsWith('custom-')) {
            const vRef = doc(db, 'inventory', item.variantId);
            const vSnap = await tx.get(vRef);
            variantSnaps.push({ item, vRef, vSnap });
          }
        }
      }

      for (const { item, vRef, vSnap } of variantSnaps) {
        if (vSnap.exists()) {
          const vData = vSnap.data() as InventoryVariant;
          if (vData.currentStock < item.quantity) {
            throw new Error(`Insufficient stock for ${item.name}. Available: ${vData.currentStock}`);
          }
          const newStock = vData.currentStock - item.quantity;
          tx.update(vRef, {
            sales: vData.sales + item.quantity,
            currentStock: newStock,
            updatedAt: serverTimestamp(),
          });
          const movId = makeSafeId('mov');
          tx.set(doc(db, 'stockMovements', movId), {
            variantId: item.variantId,
            productId: vData.productId,
            sku: vData.sku,
            type: 'sale',
            quantityDelta: -item.quantity,
            previousStock: vData.currentStock,
            newStock,
            referenceId: params.billNo.slice(0, 40),
            note: `POS Bill ${params.billNo}`,
            actorUid: user.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      tx.set(doc(db, 'bills', id), {
        billNo: params.billNo.trim().slice(0, 40),
        billDate: params.billDate.slice(0, 20),
        sourceType: params.sourceType,
        linkedOrderId: (params.linkedOrderId || '').slice(0, 64),
        customerName: params.customerName.trim().slice(0, 120),
        customerPhone: (params.customerPhone || '').trim().slice(0, 30),
        customerAddress: (params.customerAddress || '').trim().slice(0, 240),
        customerPan: (params.customerPan || '').trim().slice(0, 30),
        items: params.items.slice(0, 50),
        subtotalNpr: Math.max(0, Math.round(params.subtotalNpr)),
        discountNpr: Math.max(0, Math.round(params.discountNpr)),
        vatEnabled: Boolean(params.vatEnabled),
        vatAmountNpr: Math.max(0, Math.round(params.vatAmountNpr)),
        deliveryChargeNpr: Math.max(0, Math.round(params.deliveryChargeNpr)),
        totalNpr,
        paidAmountNpr,
        dueAmountNpr,
        paymentMethod: params.paymentMethod,
        paymentStatus,
        deductedStock: Boolean(params.deductStock),
        notes: (params.notes || '').trim().slice(0, 400),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const createdSnap = await getDoc(doc(db, 'bills', id));
    return { id: createdSnap.id, ...(createdSnap.data() as Omit<BillRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function recordBillPaymentAdmin(
  bill: BillRecord,
  additionalPaymentNpr: number,
  paymentMethod?: BillPaymentMethod,
): Promise<void> {
  const path = `bills/${bill.id}`;
  try {
    const nextPaid = Math.min(bill.totalNpr, Math.max(0, bill.paidAmountNpr + Math.round(additionalPaymentNpr)));
    const nextDue = Math.max(0, bill.totalNpr - nextPaid);
    const nextStatus: BillPaymentStatus =
      nextDue === 0 ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid';
    await updateDoc(doc(db, 'bills', bill.id), {
      paidAmountNpr: nextPaid,
      dueAmountNpr: nextDue,
      paymentStatus: nextStatus,
      paymentMethod: paymentMethod ?? bill.paymentMethod,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function voidBillAdmin(billId: string): Promise<void> {
  const path = `bills/${billId}`;
  try {
    await updateDoc(doc(db, 'bills', billId), {
      paymentStatus: 'void',
      dueAmountNpr: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBillAdmin(billId: string): Promise<void> {
  const path = `bills/${billId}`;
  try {
    await deleteDoc(doc(db, 'bills', billId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCustomersAdmin() {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as { uid: string; displayName: string; preferredLang: string }) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function subscribeNewsletter(email: string): Promise<void> {
  const clean = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
    throw new Error('Please enter a valid email address.');
  }
  const id = makeSafeId('sub');
  const path = `newsletter/${id}`;
  try {
    await setDoc(doc(db, 'newsletter', id), {
      email: clean.slice(0, 160),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
