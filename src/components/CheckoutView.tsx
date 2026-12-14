import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Lock, Printer, QrCode, RefreshCw, ShieldCheck, Truck } from 'lucide-react';
import {
  NEPAL_PROVINCES,
  type CartItem,
  type Coupon,
  type Language,
  type OrderRecord,
  type PaymentMethod,
  type StoreConfig,
  type UserProfilePrivate,
} from '../types/avitro';
import { TRANSLATIONS } from '../lib/i18n';
import { authFetch } from '../lib/firebase';
import {
  completeVerifiedOnlinePayment,
  formatNpr,
  placeOrderInFirestore,
  submitQrPaymentReference,
} from '../lib/storeService';
import { encryptForPeer, type StoredKeyRecord } from '../lib/e2ee';
import { DeliveryMapPicker, type ParsedNepalAddress } from './DeliveryMapPicker';
import { BillInvoiceModal } from './BillInvoiceModal';

interface CheckoutViewProps {
  lang: Language;
  config: StoreConfig;
  items: CartItem[];
  appliedCoupon: Coupon | null;
  isSignedIn: boolean;
  userEmail: string;
  userName: string;
  profile: UserProfilePrivate | null;
  e2eeKeyRecord: StoredKeyRecord | null;
  gatewayStatus: { esewaMode: string; khaltiConfigured: boolean };
  activeOrderCallback: OrderRecord | null;
  callbackOutcome: 'esewa-success' | 'esewa-failed' | 'khalti-callback' | null;
  callbackEncodedData?: string | null;
  callbackPidx?: string | null;
  onRequireSignIn: () => void;
  onOrderCompleted: (order: OrderRecord) => void;
  onClearCart: () => void;
  onNavigateTrack: (orderId: string) => void;
}

export function CheckoutView({
  lang,
  config,
  items,
  appliedCoupon,
  isSignedIn,
  userEmail,
  userName,
  profile,
  e2eeKeyRecord,
  gatewayStatus,
  activeOrderCallback,
  callbackOutcome,
  callbackEncodedData,
  callbackPidx,
  onRequireSignIn,
  onOrderCompleted,
  onClearCart,
  onNavigateTrack,
}: CheckoutViewProps) {
  const t = TRANSLATIONS[lang];

  const [customerName, setCustomerName] = useState(userName || '');
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(userEmail || profile?.email || '');
  const [province, setProvince] = useState(profile?.province || 'Bagmati Province');
  const [district, setDistrict] = useState(profile?.district || 'Makwanpur');
  const [municipality, setMunicipality] = useState(profile?.municipality || 'Hetauda');
  const [ward, setWard] = useState(profile?.ward || '');
  const [street, setStreet] = useState(profile?.street || '');
  const [deliveryLat, setDeliveryLat] = useState<number | undefined>(undefined);
  const [deliveryLng, setDeliveryLng] = useState<number | undefined>(undefined);
  const [deliveryLabel, setDeliveryLabel] = useState('');
  const [privateNote, setPrivateNote] = useState('');
  const [encryptNote, setEncryptNote] = useState(true);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('esewa');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // QR preview & post-order state
  const [qrPreview, setQrPreview] = useState<{ qrDataUrl: string; notice: string; payloadString: string; usesConfiguredPayload?: boolean } | null>(null);
  const [qrPreviewLoading, setQrPreviewLoading] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<OrderRecord | null>(activeOrderCallback);
  const [showBillModal, setShowBillModal] = useState(false);
  const [qrData, setQrData] = useState<{ qrDataUrl: string; notice: string; payloadString: string; usesConfiguredPayload?: boolean } | null>(null);
  const [qrProofRef, setQrProofRef] = useState('');
  const [qrSubmitted, setQrSubmitted] = useState(false);
  const [verifyingCallback, setVerifyingCallback] = useState(false);
  const [verificationMsg, setVerificationMsg] = useState('');

  React.useEffect(() => {
    if (profile) {
      if (profile.phone && !customerPhone) setCustomerPhone(profile.phone);
      if (profile.province) setProvince(profile.province);
      if (profile.district) setDistrict(profile.district);
      if (profile.municipality) setMunicipality(profile.municipality);
      if (profile.ward) setWard(profile.ward);
      if (profile.street) setStreet(profile.street);
    }
    if (userEmail && !customerEmail) setCustomerEmail(userEmail);
    if (userName && !customerName) setCustomerName(userName);
  }, [profile, userEmail, userName]);

  // Handle gateway redirect return verification
  React.useEffect(() => {
    if (!activeOrderCallback || !callbackOutcome) return;
    setPlacedOrder(activeOrderCallback);
    if (activeOrderCallback.paymentStatus === 'paid') return;

    const verify = async () => {
      setVerifyingCallback(true);
      try {
        if (callbackOutcome === 'esewa-success') {
          const resp = await authFetch('/api/payments/esewa/verify', {
            method: 'POST',
            body: JSON.stringify({
              encodedData: callbackEncodedData,
              transactionUuid: activeOrderCallback.transactionRef,
              totalAmount: activeOrderCallback.totalNpr,
            }),
          });
          const data = await resp.json();
          await completeVerifiedOnlinePayment(
            activeOrderCallback,
            Boolean(data.verified),
            data.refId || activeOrderCallback.transactionRef,
            data.gatewayFeeNpr || 0,
          );
          setPlacedOrder((prev) =>
            prev
              ? {
                  ...prev,
                  paymentStatus: data.verified ? 'paid' : 'failed',
                  orderStatus: data.verified ? 'Confirmed' : 'Pending Payment',
                  transactionRef: data.refId || prev.transactionRef,
                }
              : prev,
          );
          setVerificationMsg(
            data.verified
              ? 'eSewa payment confirmed! Your order is now being prepared.'
              : 'eSewa payment could not be confirmed. Please try again below.',
          );
        } else if (callbackOutcome === 'esewa-failed') {
          await completeVerifiedOnlinePayment(activeOrderCallback, false, activeOrderCallback.transactionRef, 0);
          setPlacedOrder((prev) => (prev ? { ...prev, paymentStatus: 'failed' } : prev));
          setVerificationMsg('eSewa payment was cancelled or did not finish. You can try again below.');
        } else if (callbackOutcome === 'khalti-callback' && callbackPidx) {
          const resp = await authFetch('/api/payments/khalti/verify', {
            method: 'POST',
            body: JSON.stringify({
              pidx: callbackPidx,
              expectedAmountNpr: activeOrderCallback.totalNpr,
            }),
          });
          const data = await resp.json();
          await completeVerifiedOnlinePayment(
            activeOrderCallback,
            Boolean(data.verified),
            data.refId || callbackPidx,
            data.gatewayFeeNpr || 0,
          );
          setPlacedOrder((prev) =>
            prev
              ? {
                  ...prev,
                  paymentStatus: data.verified ? 'paid' : 'failed',
                  orderStatus: data.verified ? 'Confirmed' : 'Pending Payment',
                  transactionRef: data.refId || prev.transactionRef,
                }
              : prev,
          );
          setVerificationMsg(
            data.verified ? 'Khalti payment confirmed! Your order is ready.' : 'Khalti payment did not finish.',
          );
        }
      } catch (err) {
        setVerificationMsg(err instanceof Error ? err.message : 'Payment verification error.');
      } finally {
        setVerifyingCallback(false);
      }
    };

    verify();
  }, [activeOrderCallback, callbackOutcome, callbackEncodedData, callbackPidx]);

  const districtsForProvince = useMemo(
    () => NEPAL_PROVINCES.find((p) => p.name === province)?.districts || [],
    [province],
  );

  const subtotal = items.reduce((acc, i) => acc + i.unitPriceNpr * i.quantity, 0);
  const discount = appliedCoupon
    ? appliedCoupon.discountType === 'percent'
      ? Math.round((subtotal * appliedCoupon.value) / 100)
      : Math.min(subtotal, appliedCoupon.value)
    : 0;
  const afterDiscount = Math.max(0, subtotal - discount);

  const deliveryCharge = useMemo(() => {
    if (config.freeDeliveryThresholdNpr > 0 && afterDiscount >= config.freeDeliveryThresholdNpr) {
      return 0;
    }
    if (municipality.trim().toLowerCase() === 'hetauda') {
      return config.hetaudaDeliveryNpr;
    }
    if (province === 'Bagmati Province') {
      return config.bagmatiDeliveryNpr;
    }
    return config.nationwideDeliveryNpr;
  }, [config, afterDiscount, municipality, province]);

  const totalPayable = afterDiscount + deliveryCharge;

  const deliveryZoneSummary = useMemo(() => {
    if (municipality.trim().toLowerCase() === 'hetauda') {
      return { zone: 'Hetauda Local Dispatch', eta: 'Same-day / Next-day Rider Delivery' };
    }
    if (province === 'Bagmati Province') {
      return { zone: 'Bagmati Regional Courier', eta: '1–2 Business Days' };
    }
    return { zone: 'Nationwide Nepal Courier', eta: '2–5 Business Days' };
  }, [municipality, province]);

  // Live Merchant QR preview when customer selects Merchant QR Payment
  React.useEffect(() => {
    if (paymentMethod !== 'qr' || placedOrder || config.merchantQrImageUrl) return;
    let cancelled = false;
    setQrPreviewLoading(true);
    fetch('/api/payments/qr/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        totalAmount: totalPayable,
        merchantAccountName: config.merchantQrAccountName,
        merchantProvider: config.merchantQrProvider,
        merchantQrPayload: config.merchantQrPayload,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.qrDataUrl) setQrPreview(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setQrPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [paymentMethod, placedOrder, totalPayable, config.merchantQrImageUrl, config.merchantQrAccountName, config.merchantQrProvider, config.merchantQrPayload]);

  // Ensure post-order QR renders if placedOrder is QR and qrData wasn't fetched yet
  React.useEffect(() => {
    if (!placedOrder || placedOrder.paymentMethod !== 'qr' || qrData?.qrDataUrl || config.merchantQrImageUrl) return;
    if (!isSignedIn) return;
    authFetch('/api/payments/qr/generate', {
      method: 'POST',
      body: JSON.stringify({
        orderId: placedOrder.orderId,
        totalAmount: placedOrder.totalNpr,
        transactionRef: placedOrder.transactionRef,
        merchantAccountName: config.merchantQrAccountName,
        merchantProvider: config.merchantQrProvider,
        merchantQrPayload: config.merchantQrPayload,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.qrDataUrl) setQrData(d);
      })
      .catch(() => {});
  }, [placedOrder, qrData, isSignedIn, config.merchantQrImageUrl, config.merchantQrAccountName, config.merchantQrProvider, config.merchantQrPayload]);



  const launchGatewayFlow = async (order: OrderRecord) => {
    if (order.paymentMethod === 'esewa') {
      const resp = await authFetch('/api/payments/esewa/initiate', {
        method: 'POST',
        body: JSON.stringify({
          orderId: order.orderId,
          totalAmount: order.totalNpr,
          transactionUuid: order.transactionRef,
          originUrl: window.location.origin,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to initiate eSewa');

      // Submit official eSewa v2 form POST
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = data.formUrl;
      Object.entries(data.fields as Record<string, string>).forEach(([k, v]) => {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = k;
        input.value = v;
        form.appendChild(input);
      });
      document.body.appendChild(form);
      form.submit();
      return;
    }

    if (order.paymentMethod === 'khalti') {
      const resp = await authFetch('/api/payments/khalti/initiate', {
        method: 'POST',
        body: JSON.stringify({
          orderId: order.orderId,
          totalAmount: order.totalNpr,
          customerName: order.customerName,
          customerEmail: order.customerEmail,
          customerPhone: order.customerPhone,
          originUrl: window.location.origin,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Khalti initiation failed.');
      }
      window.location.assign(data.paymentUrl);
      return;
    }

    if (order.paymentMethod === 'qr') {
      if (config.merchantQrImageUrl) {
        setQrData({
          qrDataUrl: config.merchantQrImageUrl,
          payloadString: config.merchantQrPayload || order.transactionRef,
          notice: config.merchantQrInstructions || 'Manual Merchant QR Payment — Admin verification required.',
        });
        return;
      }
      const resp = await authFetch('/api/payments/qr/generate', {
        method: 'POST',
        body: JSON.stringify({
          orderId: order.orderId,
          totalAmount: order.totalNpr,
          transactionRef: order.transactionRef,
          merchantAccountName: config.merchantQrAccountName,
          merchantProvider: config.merchantQrProvider,
          merchantQrPayload: config.merchantQrPayload,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to generate Merchant QR.');
      setQrData(data);
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    if (items.length === 0) {
      setError('Your cart is empty.');
      return;
    }
    setSubmitting(true);

    try {
      const orderId = `AVT-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      const txRef = `TX-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

      let encryptedBrief = '';
      if (encryptNote && privateNote.trim() && e2eeKeyRecord && config.adminE2eePubKeyJwk) {
        const adminPub = JSON.parse(config.adminE2eePubKeyJwk) as JsonWebKey;
        const env = await encryptForPeer(e2eeKeyRecord, adminPub, privateNote.trim(), 'avitro-order-brief');
        encryptedBrief = JSON.stringify(env);
      }

      const order = await placeOrderInFirestore({
        orderId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        province,
        district,
        municipality: municipality.trim(),
        ward: ward.trim(),
        street: street.trim(),
        items: items.map((i) => ({
          productId: i.productId,
          variantId: i.variantId,
          sku: i.sku,
          name: i.name,
          size: i.size,
          color: i.color,
          quantity: i.quantity,
          unitPriceNpr: i.unitPriceNpr,
          costPriceNpr: i.costPriceNpr,
        })),
        subtotalNpr: subtotal,
        discountNpr: discount,
        couponCode: appliedCoupon?.code || '',
        couponId: appliedCoupon?.id,
        deliveryChargeNpr: deliveryCharge,
        totalNpr: totalPayable,
        paymentMethod,
        transactionRef: txRef,
        deliveryLat,
        deliveryLng,
        deliveryLabel: deliveryLabel.trim(),
        qrProofNote: paymentMethod === 'qr' ? qrProofRef.trim() : '',
        encryptedBrief,
      });

      if (paymentMethod === 'qr' && qrProofRef.trim()) {
        setQrSubmitted(true);
      }
      setPlacedOrder(order);
      onOrderCompleted(order);
      onClearCart();

      if (paymentMethod === 'esewa' || paymentMethod === 'khalti' || paymentMethod === 'qr') {
        await launchGatewayFlow(order);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitQrRef = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!placedOrder || !qrProofRef.trim()) return;
    await submitQrPaymentReference(placedOrder, qrProofRef.trim());
    setQrSubmitted(true);
  };

  // ==================== POST-ORDER / PAYMENT STATUS SCREEN ====================
  if (placedOrder) {
    const isPaid = placedOrder.paymentStatus === 'paid';
    const isFailed = placedOrder.paymentStatus === 'failed';
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="border border-zinc-200 bg-white p-8 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-zinc-200 pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {isFailed ? (
                  <AlertCircle className="w-6 h-6 text-red-600" />
                ) : (
                  <CheckCircle2 className="w-6 h-6 text-emerald-700" />
                )}
                <h1 className="font-display text-3xl font-bold uppercase tracking-tight">
                  {isFailed ? 'Payment Not Completed' : 'Order Placed!'}
                </h1>
              </div>
              <p className="text-sm text-zinc-600">
                Order Number: <span className="font-mono-num font-semibold text-zinc-950">{placedOrder.orderId}</span>
                {' · '}
                Status: <span className="font-semibold text-zinc-950">{placedOrder.orderStatus}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBillModal(true)}
              className="no-print inline-flex items-center gap-1.5 px-3 py-2 border border-zinc-300 text-xs font-semibold hover:border-zinc-950"
            >
              <Printer className="w-3.5 h-3.5" />
              View / Print Bill
            </button>
          </div>

          {verifyingCallback && (
            <div className="p-4 bg-zinc-50 border border-zinc-200 text-sm text-zinc-700">
              Checking your payment status...
            </div>
          )}

          {verificationMsg && (
            <div
              className={`p-4 border text-sm font-medium ${
                isPaid ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {verificationMsg}
            </div>
          )}

          {/* QR Manual Verification Panel */}
          {placedOrder.paymentMethod === 'qr' && placedOrder.paymentStatus === 'verification_required' && (
            <div className="border border-zinc-300 bg-zinc-50 p-6 space-y-4">
              <div className="flex flex-col sm:flex-row gap-6 items-center">
                {(config.merchantQrImageUrl || qrData?.qrDataUrl) && (
                  <div className="space-y-2 shrink-0 text-center">
                    <img
                      src={config.merchantQrImageUrl || qrData?.qrDataUrl}
                      alt="AVITRO Payment QR Code"
                      className="w-48 h-48 object-contain border border-zinc-300 bg-white p-2"
                    />
                    <a
                      href={config.merchantQrImageUrl || qrData?.qrDataUrl}
                      download={`avitro-qr-${placedOrder.orderId}.png`}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-950 underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Save QR Image
                    </a>
                  </div>
                )}
                <div className="space-y-2 text-sm">
                  <p className="font-semibold text-zinc-950">
                    Scan &amp; Pay with QR Code
                  </p>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    {config.merchantQrAccountName} ({config.merchantQrProvider}). Scan with eSewa, Khalti, or any mobile banking app, then enter your payment code below so our team can confirm your order.
                  </p>
                  <p className="font-mono-num text-sm font-semibold">
                    Amount to Pay: {formatNpr(placedOrder.totalNpr)} · Ref: {placedOrder.transactionRef}
                  </p>
                </div>
              </div>

              {qrSubmitted ? (
                <p className="text-xs font-semibold text-emerald-700">
                  Payment code received ({placedOrder.qrProofNote || qrProofRef}). Our team will confirm your payment soon!
                </p>
              ) : (
                <form onSubmit={handleSubmitQrRef} className="flex flex-col sm:flex-row gap-2 pt-2">
                  <input
                    type="text"
                    required
                    value={qrProofRef}
                    onChange={(e) => setQrProofRef(e.target.value)}
                    placeholder="Enter payment reference code after paying"
                    className="flex-1 px-3 py-2 text-sm border border-zinc-300 bg-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 whitespace-nowrap shrink-0"
                  >
                    Send Code
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Retry failed or pending online payment */}
          {(isFailed || (placedOrder.paymentStatus === 'pending' && (placedOrder.paymentMethod === 'esewa' || placedOrder.paymentMethod === 'khalti'))) && (
            <div className="p-4 border border-zinc-200 bg-zinc-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-zinc-700">
                Waiting for your payment via <strong className="uppercase">{placedOrder.paymentMethod}</strong>.
              </div>
              <button
                type="button"
                onClick={() => launchGatewayFlow(placedOrder).catch((err) => setError(err.message))}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Try {placedOrder.paymentMethod.toUpperCase()} Again
              </button>
            </div>
          )}

          {error && <p className="text-xs text-red-600">{error}</p>}

          {/* Bill Summary */}
          <div className="space-y-3 text-sm">
            <h2 className="font-semibold text-zinc-950">Bill Summary</h2>
            <div className="divide-y divide-zinc-200 border-y border-zinc-200">
              {placedOrder.items.map((item, idx) => (
                <div key={idx} className="py-2.5 flex justify-between text-xs">
                  <span>
                    {item.name} ({item.color} / {item.size}) × {item.quantity}
                  </span>
                  <span className="font-mono-num">{formatNpr(item.unitPriceNpr * item.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1 text-xs text-zinc-600 pt-2">
              <div className="flex justify-between">
                <span>Items Total</span>
                <span className="font-mono-num">{formatNpr(placedOrder.subtotalNpr)}</span>
              </div>
              {placedOrder.discountNpr > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({placedOrder.couponCode})</span>
                  <span className="font-mono-num">-{formatNpr(placedOrder.discountNpr)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Delivery ({placedOrder.municipality}, {placedOrder.district})</span>
                <span className="font-mono-num">{formatNpr(placedOrder.deliveryChargeNpr)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-zinc-950 pt-2 border-t border-zinc-200">
                <span>Total ({placedOrder.paymentMethod.toUpperCase()})</span>
                <span className="font-mono-num">{formatNpr(placedOrder.totalNpr)}</span>
              </div>
            </div>
          </div>

          <div className="no-print flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigateTrack(placedOrder.orderId)}
              className="px-5 py-2.5 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800"
            >
              Track This Order
            </button>
          </div>
        </div>

        {showBillModal && (
          <BillInvoiceModal
            order={placedOrder}
            storeName={config.storeName}
            storeLocation={config.location}
            storePhone={config.supportPhone}
            storeEmail={config.supportEmail}
            onClose={() => setShowBillModal(false)}
          />
        )}
      </section>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="border-b border-zinc-200 pb-5 mb-8">
        <p className="text-xs text-zinc-500">AVITRO Easy Checkout · All Prices in NPR</p>
        <h1 className="font-display text-4xl font-bold uppercase tracking-tight mt-1">{t.checkout}</h1>
      </div>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-7 space-y-8">
          {/* Shipping Details */}
          <div className="border border-zinc-200 p-6 space-y-4 bg-white">
            <h2 className="font-semibold text-base text-zinc-950">1. Customer &amp; Nepal Delivery Address</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Full Name"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Mobile (98XXXXXXXX)"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
              <input
                type="email"
                required
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="Email Address"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-600 mb-1">Province</label>
                <select
                  value={province}
                  onChange={(e) => {
                    const nextProv = e.target.value;
                    setProvince(nextProv);
                    const firstDist = NEPAL_PROVINCES.find((p) => p.name === nextProv)?.districts[0] || '';
                    setDistrict(firstDist);
                  }}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white"
                >
                  {NEPAL_PROVINCES.map((p) => (
                    <option key={p.name} value={p.name}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-600 mb-1">District</label>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white"
                >
                  {districtsForProvince.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
                placeholder="Municipality (e.g. Hetauda)"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
              <input
                type="text"
                required
                value={ward}
                onChange={(e) => setWard(e.target.value)}
                placeholder="Ward No."
                className="px-3 py-2 text-sm border border-zinc-300"
              />
              <input
                type="text"
                required
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="Tole / Street / Landmark"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
            </div>

            {/* Interactive Delivery Location Map & Zone Info */}
            <div className="border border-zinc-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="inline-flex items-center gap-1.5 font-semibold text-zinc-950">
                <Truck className="w-4 h-4 text-zinc-700" />
                <span>Delivery Speed: {deliveryZoneSummary.zone}</span>
              </div>
              <span className="text-zinc-600">{deliveryZoneSummary.eta}</span>
            </div>

            <DeliveryMapPicker
              deliveryLat={deliveryLat}
              deliveryLng={deliveryLng}
              deliveryLabel={deliveryLabel}
              onSelectLocation={({ lat, lng, label }) => {
                setDeliveryLat(lat);
                setDeliveryLng(lng);
                setDeliveryLabel(label);
              }}
              onAddressDetected={(addr: ParsedNepalAddress) => {
                if (addr.province) setProvince(addr.province);
                if (addr.district) setDistrict(addr.district);
                if (addr.municipality) setMunicipality(addr.municipality);
                if (addr.street && !street.trim()) setStreet(addr.street);
                setDeliveryLabel(addr.formattedAddress);
              }}
              onClearLocation={() => {
                setDeliveryLat(undefined);
                setDeliveryLng(undefined);
              }}
            />

            <div className="space-y-1.5 pt-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-700">Delivery Notes for Rider (Optional)</label>
                {config.adminE2eePubKeyJwk && e2eeKeyRecord && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={encryptNote}
                      onChange={(e) => setEncryptNote(e.target.checked)}
                      className="accent-zinc-950"
                    />
                    <Lock className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Keep Note Private</span>
                  </label>
                )}
              </div>
              <input
                type="text"
                value={privateNote}
                onChange={(e) => setPrivateNote(e.target.value)}
                placeholder="Gate color, doorbell info, best time to call..."
                className="w-full px-3 py-2 text-sm border border-zinc-300"
              />
            </div>
          </div>

          {/* Nepal Payment Methods */}
          <div className="border border-zinc-200 p-6 space-y-4 bg-white">
            <h2 className="font-semibold text-base text-zinc-950">2. Choose How You Want to Pay</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {config.esewaEnabled !== false && (
                <label
                  className={`border p-4 cursor-pointer transition-colors ${
                    paymentMethod === 'esewa' ? 'border-zinc-950 bg-zinc-50' : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">eSewa Wallet</span>
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === 'esewa'}
                      onChange={() => setPaymentMethod('esewa')}
                      className="accent-zinc-950"
                    />
                  </div>
                  <p className="text-xs text-zinc-500 mt-1">
                    {gatewayStatus.esewaMode === 'sandbox'
                      ? 'Pay easily with eSewa (Test Mode)'
                      : 'Pay easily with your eSewa wallet'}
                  </p>
                </label>
              )}

              {config.khaltiEnabled !== false && (
                <label
                  className={`border p-4 cursor-pointer transition-colors ${
                    paymentMethod === 'khalti' ? 'border-zinc-950 bg-zinc-50' : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">Khalti Wallet</span>
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === 'khalti'}
                      onChange={() => setPaymentMethod('khalti')}
                      className="accent-zinc-950"
                    />
                  </div>
                  <p className="text-xs text-zinc-500 mt-1">
                    {gatewayStatus.khaltiConfigured
                      ? 'Pay with Khalti Wallet & Mobile Banking'
                      : 'Coming soon — choose eSewa, QR, or Cash on Delivery'}
                  </p>
                </label>
              )}

              {config.qrEnabled !== false && (
                <label
                  className={`border p-4 cursor-pointer transition-colors ${
                    paymentMethod === 'qr' ? 'border-zinc-950 bg-zinc-50' : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">Scan &amp; Pay QR</span>
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === 'qr'}
                      onChange={() => setPaymentMethod('qr')}
                      className="accent-zinc-950"
                    />
                  </div>
                  <p className="text-xs text-zinc-500 mt-1">
                    Scan QR with eSewa, Khalti, or any Bank App
                  </p>
                </label>
              )}

              {config.codEnabled !== false && (
                <label
                  className={`border p-4 cursor-pointer transition-colors ${
                    paymentMethod === 'cod' ? 'border-zinc-950 bg-zinc-50' : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">Cash on Delivery (COD)</span>
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                      className="accent-zinc-950"
                    />
                  </div>
                  <p className="text-xs text-zinc-500 mt-1">
                    Pay cash when your order arrives at your door
                  </p>
                </label>
              )}
            </div>

            {/* Live Scannable Merchant QR Card when QR is selected */}
            {paymentMethod === 'qr' && config.qrEnabled !== false && (
              <div className="border border-zinc-300 bg-zinc-50 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row gap-5 items-center">
                  <div className="space-y-2 shrink-0 text-center">
                    {config.merchantQrImageUrl || qrPreview?.qrDataUrl ? (
                      <>
                        <img
                          src={config.merchantQrImageUrl || qrPreview?.qrDataUrl}
                          alt="AVITRO Payment QR Code"
                          className="w-44 h-44 object-contain border border-zinc-300 bg-white p-2"
                        />
                        <a
                          href={config.merchantQrImageUrl || qrPreview?.qrDataUrl}
                          download="avitro-merchant-qr.png"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-950 underline"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Save QR Image
                        </a>
                      </>
                    ) : (
                      <div className="w-44 h-44 border border-zinc-300 bg-white flex flex-col items-center justify-center text-xs text-zinc-500 gap-2">
                        <QrCode className="w-8 h-8 text-zinc-400" />
                        <span>{qrPreviewLoading ? 'Loading QR...' : 'QR Ready'}</span>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2 text-xs flex-1">
                    <div className="font-semibold text-sm text-zinc-950">
                      Scan &amp; Pay with QR Code
                    </div>
                    <p className="text-zinc-600 leading-relaxed">
                      Account: <strong>{config.merchantQrAccountName}</strong> · App: <strong>{config.merchantQrProvider}</strong>
                    </p>
                    <p className="text-zinc-600 leading-relaxed">
                      Scan the QR code with eSewa, Khalti, or your mobile banking app, then paste your payment code below.
                    </p>
                    <p className="font-mono-num text-sm font-bold text-zinc-950">
                      Amount to Pay: {formatNpr(totalPayable)}
                    </p>
                    <div className="pt-1">
                      <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                        Already Paid? Enter Payment Reference Code (Optional)
                      </label>
                      <input
                        type="text"
                        value={qrProofRef}
                        onChange={(e) => setQrProofRef(e.target.value)}
                        placeholder="You can enter this now or right after placing your order"
                        className="w-full px-3 py-2 text-xs border border-zinc-300 bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Order Summary */}
        <div className="lg:col-span-5 border border-zinc-200 bg-zinc-50 p-6 space-y-5 lg:sticky lg:top-24">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">Your Order</h2>
          <div className="divide-y divide-zinc-200">
            {items.map((item) => (
              <div key={item.variantId} className="py-3 flex justify-between text-xs">
                <div>
                  <div className="font-semibold text-zinc-950">{item.name}</div>
                  <div className="text-zinc-500">
                    {item.color} · {item.size} × {item.quantity}
                  </div>
                </div>
                <span className="font-mono-num font-semibold text-zinc-950">
                  {formatNpr(item.unitPriceNpr * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-2 text-sm border-t border-zinc-200 pt-4">
            <div className="flex justify-between text-zinc-600">
              <span>{t.subtotal}</span>
              <span className="font-mono-num">{formatNpr(subtotal)}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>{t.discount}</span>
                <span className="font-mono-num">-{formatNpr(discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-zinc-600">
              <span>{t.deliveryCharge}</span>
              <span className="font-mono-num">{deliveryCharge === 0 ? 'FREE' : formatNpr(deliveryCharge)}</span>
            </div>
            <div className="flex justify-between font-bold text-base text-zinc-950 pt-3 border-t border-zinc-300">
              <span>{t.totalPayable}</span>
              <span className="font-mono-num">{formatNpr(totalPayable)}</span>
            </div>
          </div>

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={submitting || items.length === 0}
            className="w-full py-3.5 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800 disabled:opacity-50 transition-colors"
          >
            {isSignedIn ? (submitting ? 'Placing Your Order...' : t.placeOrder) : 'Sign In with Google to Place Order'}
          </button>

          <p className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
            <ShieldCheck className="w-4 h-4 text-zinc-700 shrink-0" />
            Safe &amp; verified payment checkout
          </p>
        </div>
      </form>
    </section>
  );
}
