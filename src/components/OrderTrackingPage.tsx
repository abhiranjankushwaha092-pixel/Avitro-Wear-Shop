import React, { useState } from 'react';
import { PackageSearch, CheckCircle2, Truck } from 'lucide-react';
import { ORDER_STATUS_STEPS, type Language, type OrderRecord, type OrderStatus, type PaymentMethod, type PaymentStatus } from '../types/avitro';
import { TRANSLATIONS } from '../lib/i18n';
import { formatNpr, trackOrderPublic } from '../lib/storeService';
import { DeliveryRouteMap } from './DeliveryRouteMap';

interface OrderTrackingPageProps {
  lang: Language;
  initialOrderId?: string;
  myOrders: OrderRecord[];
}

export function OrderTrackingPage({ lang, initialOrderId = '', myOrders }: OrderTrackingPageProps) {
  const t = TRANSLATIONS[lang];
  const [orderIdInput, setOrderIdInput] = useState(initialOrderId);
  const [phoneLast4, setPhoneLast4] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    orderId: string;
    orderStatus: OrderStatus;
    paymentStatus: PaymentStatus;
    paymentMethod: PaymentMethod;
    totalNpr: number;
    courierName?: string;
    courierTrackingRef?: string;
    deliveryEtaNote?: string;
  } | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await trackOrderPublic(orderIdInput, phoneLast4);
      if (!data) {
        setResult(null);
        setError('We could not find that order. Check your Order Number and the last 4 digits of your phone.');
      } else {
        setResult(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to look up order.');
    } finally {
      setLoading(false);
    }
  };

  const activeStepIndex = result ? ORDER_STATUS_STEPS.indexOf(result.orderStatus) : -1;
  const matchedSignedInOrder = result
    ? myOrders.find((o) => o.orderId === result.orderId)
    : undefined;

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="border-b border-zinc-200 pb-6">
        <p className="text-xs text-zinc-500">Check Your Delivery Progress</p>
        <h1 className="font-display text-4xl font-bold uppercase tracking-tight mt-1">{t.trackOrderTitle}</h1>
      </div>

      <form onSubmit={handleLookup} className="border border-zinc-200 bg-zinc-50 p-6 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-6">
          <label className="block text-xs font-semibold text-zinc-700 mb-1">Order Number</label>
          <input
            type="text"
            required
            value={orderIdInput}
            onChange={(e) => setOrderIdInput(e.target.value)}
            placeholder="AVT-2026-XXXXXX"
            className="w-full px-3 py-2.5 text-sm border border-zinc-300 bg-white font-mono-num"
          />
        </div>
        <div className="sm:col-span-3">
          <label className="block text-xs font-semibold text-zinc-700 mb-1">Last 4 Digits of Phone</label>
          <input
            type="text"
            required
            maxLength={4}
            value={phoneLast4}
            onChange={(e) => setPhoneLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="e.g. 4510"
            className="w-full px-3 py-2.5 text-sm border border-zinc-300 bg-white font-mono-num"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800 inline-flex items-center justify-center gap-2"
          >
            <PackageSearch className="w-4 h-4" />
            {loading ? 'Checking...' : 'Check Order'}
          </button>
        </div>
      </form>

      {error && <p className="text-sm text-red-600 font-medium">{error}</p>}

      {result && (
        <div className="border border-zinc-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-4">
            <div>
              <p className="text-xs text-zinc-500">Order Number</p>
              <h2 className="font-mono-num text-xl font-bold text-zinc-950">{result.orderId}</h2>
            </div>
            <div className="text-right">
              <p className="text-xs text-zinc-500">Order &amp; Payment ({result.paymentMethod.toUpperCase()})</p>
              <p className="text-sm font-bold text-zinc-950">
                {result.orderStatus} · {result.paymentStatus} · <span className="font-mono-num">{formatNpr(result.totalNpr)}</span>
              </p>
            </div>
          </div>

          {result.orderStatus === 'Cancelled' || result.orderStatus === 'Refunded' ? (
            <div className="p-4 border border-red-200 bg-red-50 text-sm text-red-800 font-medium">
              Order Status: {result.orderStatus}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ORDER_STATUS_STEPS.map((step, idx) => {
                const done = activeStepIndex >= idx;
                return (
                  <div
                    key={step}
                    className={`p-3 border text-xs ${
                      done ? 'border-zinc-950 bg-zinc-950 text-white' : 'border-zinc-200 bg-zinc-50 text-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono-num">0{idx + 1}</span>
                      {done && <CheckCircle2 className="w-3.5 h-3.5 text-lime-400" />}
                    </div>
                    <div className="font-medium">{step}</div>
                  </div>
                );
              })}
            </div>
          )}

          {(result.courierName || result.courierTrackingRef || result.deliveryEtaNote) && (
            <div className="p-4 border border-zinc-200 bg-zinc-50 flex items-center gap-3 text-sm">
              <Truck className="w-5 h-5 text-zinc-700 shrink-0" />
              <div className="space-y-0.5">
                <div className="font-semibold text-zinc-950">
                  Courier: {result.courierName || 'AVITRO Local / Nepal Delivery'}
                </div>
                {result.courierTrackingRef && (
                  <div className="text-xs text-zinc-600 font-mono-num">Tracking Number: {result.courierTrackingRef}</div>
                )}
                {result.deliveryEtaNote && (
                  <div className="text-xs text-emerald-800 font-medium">Delivery Update: {result.deliveryEtaNote}</div>
                )}
              </div>
            </div>
          )}

          {matchedSignedInOrder &&
            typeof matchedSignedInOrder.deliveryLat === 'number' &&
            typeof matchedSignedInOrder.deliveryLng === 'number' && (
              <DeliveryRouteMap
                destinationLat={matchedSignedInOrder.deliveryLat}
                destinationLng={matchedSignedInOrder.deliveryLng}
                destinationLabel={matchedSignedInOrder.deliveryLabel}
                title="Your Delivery Map & Route"
              />
            )}
        </div>
      )}

      {myOrders.length > 0 && (
        <div className="space-y-3 pt-4">
          <h3 className="font-semibold text-sm text-zinc-950">Your Recent Orders</h3>
          <div className="divide-y divide-zinc-200 border border-zinc-200">
            {myOrders.slice(0, 5).map((ord) => (
              <div key={ord.id} className="p-4 flex flex-wrap items-center justify-between gap-4 text-sm bg-white">
                <div>
                  <span className="font-mono-num font-semibold">{ord.orderId}</span>
                  <span className="text-zinc-500 ml-3 text-xs">{ord.orderStatus} · {ord.paymentStatus}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const last4 = ord.customerPhone.replace(/\D/g, '').slice(-4);
                    setOrderIdInput(ord.orderId);
                    setPhoneLast4(last4);
                    setResult({
                      orderId: ord.orderId,
                      orderStatus: ord.orderStatus,
                      paymentStatus: ord.paymentStatus,
                      paymentMethod: ord.paymentMethod,
                      totalNpr: ord.totalNpr,
                      courierName: ord.courierName,
                      courierTrackingRef: ord.courierTrackingRef,
                      deliveryEtaNote: ord.deliveryEtaNote,
                    });
                  }}
                  className="text-xs font-semibold underline underline-offset-4 hover:text-zinc-600"
                >
                  View Progress
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
