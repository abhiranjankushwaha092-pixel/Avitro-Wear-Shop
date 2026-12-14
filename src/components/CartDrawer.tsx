import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { CartItem, Coupon, Language } from '../types/avitro';
import { TRANSLATIONS } from '../lib/i18n';
import { formatNpr } from '../lib/storeService';
import { GarmentVisual } from './GarmentVisual';

interface CartDrawerProps {
  open: boolean;
  lang: Language;
  items: CartItem[];
  coupons: Coupon[];
  appliedCoupon: Coupon | null;
  onApplyCoupon: (coupon: Coupon | null) => void;
  onClose: () => void;
  onUpdateQty: (variantId: string, qty: number) => void;
  onRemoveItem: (variantId: string) => void;
  onProceedCheckout: () => void;
}

export function CartDrawer({
  open,
  lang,
  items,
  coupons,
  appliedCoupon,
  onApplyCoupon,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onProceedCheckout,
}: CartDrawerProps) {
  const t = TRANSLATIONS[lang];
  const [couponInput, setCouponInput] = useState('');
  const [couponMsg, setCouponMsg] = useState('');

  if (!open) return null;

  const subtotal = items.reduce((acc, i) => acc + i.unitPriceNpr * i.quantity, 0);
  const discount = appliedCoupon
    ? appliedCoupon.discountType === 'percent'
      ? Math.round((subtotal * appliedCoupon.value) / 100)
      : Math.min(subtotal, appliedCoupon.value)
    : 0;

  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    const found = coupons.find((c) => c.code.toUpperCase() === code && c.active);
    if (!found) {
      setCouponMsg('Coupon code not found or inactive.');
      return;
    }
    if (found.usedCount >= found.maxUses) {
      setCouponMsg('Coupon usage limit reached.');
      return;
    }
    if (subtotal < found.minOrderNpr) {
      setCouponMsg(`Minimum order of ${formatNpr(found.minOrderNpr)} required.`);
      return;
    }
    onApplyCoupon(found);
    setCouponMsg(`Applied ${found.code}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
      <div className="w-full max-w-md bg-white h-full flex flex-col border-l border-zinc-200 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">
            {t.cartTitle} ({items.reduce((a, b) => a + b.quantity, 0)})
          </h2>
          <button type="button" onClick={onClose} className="p-2 text-zinc-500 hover:text-zinc-950" aria-label="Close bag">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {items.length === 0 ? (
            <div className="text-center py-16 space-y-2">
              <p className="font-semibold text-zinc-950">Your cart is empty</p>
              <p className="text-sm text-zinc-500">Add clothes from the shop to get started.</p>
            </div>
          ) : (
            items.map((item) => (
              <div key={item.variantId} className="flex gap-4 border-b border-zinc-100 pb-4">
                <div className="w-20 h-20 border border-zinc-200 shrink-0 overflow-hidden">
                  <GarmentVisual
                    name={item.name}
                    categoryName={item.name}
                    color={item.color}
                    imageUrl={item.imageUrl}
                    showPlaceholderBadge={false}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-zinc-950 truncate">{item.name}</h3>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.variantId)}
                      className="text-zinc-400 hover:text-red-600"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {item.color} · Size {item.size}
                  </p>
                  <div className="flex items-center justify-between mt-3">
                    <div className="flex items-center border border-zinc-300">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.variantId, item.quantity - 1)}
                        className="px-2 py-1 text-xs font-semibold hover:bg-zinc-100"
                      >
                        -
                      </button>
                      <span className="px-2.5 text-xs font-mono-num">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.variantId, item.quantity + 1)}
                        className="px-2 py-1 text-xs font-semibold hover:bg-zinc-100"
                      >
                        +
                      </button>
                    </div>
                    <span className="font-mono-num text-sm font-semibold text-zinc-950">
                      {formatNpr(item.unitPriceNpr * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-zinc-200 p-6 space-y-4 bg-zinc-50">
            <form onSubmit={handleApplyCoupon} className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Discount coupon code"
                className="flex-1 px-3 py-2 text-xs border border-zinc-300 bg-white uppercase"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800"
              >
                Apply
              </button>
            </form>
            {couponMsg && <p className="text-xs text-zinc-700">{couponMsg}</p>}
            {appliedCoupon && (
              <div className="flex items-center justify-between text-xs text-emerald-700">
                <span>Coupon: {appliedCoupon.code}</span>
                <button type="button" onClick={() => onApplyCoupon(null)} className="underline">
                  Remove
                </button>
              </div>
            )}

            <div className="space-y-1 text-sm">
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
              <p className="text-xs text-zinc-500">Delivery charge calculated by Nepal district at checkout.</p>
            </div>

            <button
              type="button"
              onClick={onProceedCheckout}
              className="w-full py-3 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800 transition-colors"
            >
              {t.checkout}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
