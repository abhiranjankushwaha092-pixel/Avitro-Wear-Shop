export type Language = 'en' | 'ne';

export type OrderStatus =
  | 'Pending Payment'
  | 'Payment Verification'
  | 'Confirmed'
  | 'Processing'
  | 'Printing / Production'
  | 'Packed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled'
  | 'Refunded';

export type PaymentMethod = 'esewa' | 'khalti' | 'qr' | 'cod';
export type PaymentStatus = 'pending' | 'verification_required' | 'paid' | 'failed' | 'refunded';

export interface StoreConfig {
  configId: string;
  storeName: string;
  tagline: string;
  location: string;
  supportPhone?: string;
  supportEmail?: string;
  announcementEn?: string;
  announcementNe?: string;
  merchantQrAccountName?: string;
  merchantQrProvider?: string;
  merchantQrInstructions?: string;
  merchantQrImageUrl?: string;
  merchantQrPayload?: string;
  adminE2eePubKeyJwk?: string;
  adminE2eeFingerprint?: string;
  hetaudaDeliveryNpr: number;
  bagmatiDeliveryNpr: number;
  nationwideDeliveryNpr: number;
  freeDeliveryThresholdNpr: number;
  esewaEnabled?: boolean;
  khaltiEnabled?: boolean;
  qrEnabled?: boolean;
  codEnabled?: boolean;
  ga4Id?: string;
  metaPixelId?: string;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  name: string;
  nameNe?: string;
  slug: string;
  description?: string;
  sortOrder: number;
  active: boolean;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  description: string;
  basePriceNpr: number;
  costPriceNpr: number;
  sku: string;
  sizes: string[];
  colors: string[];
  sizeGuideNote?: string;
  imageUrl?: string;
  isPlaceholderImage?: boolean;
  featured?: boolean;
  newArrival?: boolean;
  bestSeller?: boolean;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductReview {
  id: string;
  productId: string;
  userId: string;
  authorName: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  createdAt?: unknown;
}

export interface InventoryVariant {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  color: string;
  size: string;
  openingStock: number;
  purchases: number;
  sales: number;
  returnsCount: number;
  damagedStock: number;
  adjustments: number;
  currentStock: number;
  lowStockThreshold: number;
  updatedAt?: unknown;
}

export interface StockMovement {
  id: string;
  variantId: string;
  productId: string;
  sku: string;
  type: 'opening' | 'purchase' | 'sale' | 'return' | 'damaged' | 'adjustment';
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  referenceId?: string;
  note?: string;
  actorUid: string;
  createdAt?: unknown;
}

export interface CartItem {
  productId: string;
  variantId: string;
  sku: string;
  name: string;
  size: string;
  color: string;
  quantity: number;
  unitPriceNpr: number;
  costPriceNpr: number;
  imageUrl?: string;
}

export interface OrderItem {
  productId: string;
  variantId: string;
  sku: string;
  name: string;
  size: string;
  color: string;
  quantity: number;
  unitPriceNpr: number;
  costPriceNpr: number;
}

export interface OrderRecord {
  id: string;
  orderId: string;
  userId: string;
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
  deliveryChargeNpr: number;
  totalNpr: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  transactionRef: string;
  gatewayFeeNpr: number;
  amountReceivedNpr: number;
  refundAmountNpr: number;
  courierName?: string;
  courierTrackingRef?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  deliveryLabel?: string;
  deliveryEtaNote?: string;
  qrProofNote?: string;
  encryptedBrief?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomPrintRequest {
  id: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  garmentType: 'Basic T-shirt' | 'Oversized T-shirt' | 'Hoodie' | 'Jersey';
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
  status: 'Submitted' | 'Quoted' | 'Approved' | 'In Production' | 'Completed' | 'Rejected';
  garmentCostNpr: number;
  printingCostNpr: number;
  quotedTotalNpr: number;
  adminNotes?: string;
  linkedOrderId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed';
  value: number;
  minOrderNpr: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface SupportThread {
  id: string;
  userId: string;
  userName: string;
  subject: string;
  status: 'Open' | 'Resolved';
  relatedOrderId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportMessage {
  id: string;
  threadId: string;
  senderUid: string;
  senderRole: 'customer' | 'admin';
  ciphertext?: string;
  iv?: string;
  senderPubKey?: string;
  keyFingerprint?: string;
  plaintext?: string;
  isEncrypted: boolean;
  createdAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  title: string;
  category: string;
  amountNpr: number;
  referenceNote?: string;
  date: string;
  createdBy: string;
  createdAt?: unknown;
}

export type AccountingEntryType = 'income' | 'expense' | 'asset_transfer' | 'equity' | 'liability';

export type AccountingAccount =
  | 'Cash in Hand'
  | 'eSewa Wallet'
  | 'Khalti Wallet'
  | 'Bank Account'
  | 'COD Receivable'
  | 'Accounts Payable'
  | 'Owner Capital';

export interface AccountingEntry {
  id: string;
  entryDate: string;
  entryType: AccountingEntryType;
  account: string;
  category: string;
  title: string;
  counterparty?: string;
  amountNpr: number;
  paymentMode?: string;
  referenceNo?: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
}

export type BillPaymentMethod = 'cash' | 'esewa' | 'khalti' | 'qr' | 'bank' | 'credit';
export type BillPaymentStatus = 'paid' | 'partial' | 'unpaid' | 'void';

export interface BillItem {
  variantId?: string;
  sku?: string;
  name: string;
  details?: string;
  quantity: number;
  unitPriceNpr: number;
  costPriceNpr: number;
}

export interface BillRecord {
  id: string;
  billNo: string;
  billDate: string;
  sourceType: 'pos' | 'custom' | 'wholesale' | 'online';
  linkedOrderId?: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  customerPan?: string;
  items: BillItem[];
  subtotalNpr: number;
  discountNpr: number;
  vatEnabled: boolean;
  vatAmountNpr: number;
  deliveryChargeNpr: number;
  totalNpr: number;
  paidAmountNpr: number;
  dueAmountNpr: number;
  paymentMethod: BillPaymentMethod;
  paymentStatus: BillPaymentStatus;
  deductedStock: boolean;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfilePrivate {
  uid: string;
  email: string;
  phone?: string;
  province?: string;
  district?: string;
  municipality?: string;
  ward?: string;
  street?: string;
  encryptedAddressesPayload?: string;
  updatedAt?: unknown;
}

export const NEPAL_PROVINCES: { name: string; districts: string[] }[] = [
  {
    name: 'Bagmati Province',
    districts: ['Makwanpur', 'Kathmandu', 'Lalitpur', 'Bhaktapur', 'Chitwan', 'Kavrepalanchok', 'Nuwakot', 'Dhading', 'Sindhupalchok', 'Sindhuli', 'Ramechhap', 'Dolakha', 'Rasuwa'],
  },
  {
    name: 'Koshi Province',
    districts: ['Morang', 'Sunsari', 'Jhapa', 'Ilam', 'Dhankuta', 'Udayapur', 'Sankhuwasabha', 'Bhojpur', 'Terhathum', 'Panchthar', 'Taplejung', 'Khotang', 'Okhaldhunga', 'Solukhumbu'],
  },
  {
    name: 'Madhesh Province',
    districts: ['Parsa', 'Bara', 'Rautahat', 'Sarlahi', 'Mahottari', 'Dhanusha', 'Siraha', 'Saptari'],
  },
  {
    name: 'Gandaki Province',
    districts: ['Kaski', 'Tanahun', 'Nawalpur', 'Gorkha', 'Syangja', 'Lamjung', 'Baglung', 'Parbat', 'Myagdi', 'Manang', 'Mustang'],
  },
  {
    name: 'Lumbini Province',
    districts: ['Rupandehi', 'Dang', 'Banke', 'Kapilvastu', 'Palpa', 'Nawalparasi West', 'Gulmi', 'Arghakhanchi', 'Pyuthan', 'Rolpa', 'Bardiya', 'Eastern Rukum'],
  },
  {
    name: 'Karnali Province',
    districts: ['Surkhet', 'Dailekh', 'Jumla', 'Salyan', 'Jajarkot', 'Kalikot', 'Dolpa', 'Mugu', 'Humla', 'Western Rukum'],
  },
  {
    name: 'Sudurpashchim Province',
    districts: ['Kailali', 'Kanchanpur', 'Dadeldhura', 'Doti', 'Baitadi', 'Achham', 'Bajhang', 'Bajura', 'Darchula'],
  },
];

export const ORDER_STATUS_STEPS: OrderStatus[] = [
  'Pending Payment',
  'Payment Verification',
  'Confirmed',
  'Processing',
  'Printing / Production',
  'Packed',
  'Shipped',
  'Delivered',
];
