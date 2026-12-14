import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, Plus, Printer, Receipt, Search, Trash2, XCircle } from 'lucide-react';
import {
  createBillAdmin,
  deleteBillAdmin,
  formatNpr,
  recordBillPaymentAdmin,
  voidBillAdmin,
} from '../lib/storeService';
import type {
  BillItem,
  BillPaymentMethod,
  BillRecord,
  InventoryVariant,
  OrderRecord,
  Product,
  StoreConfig,
} from '../types/avitro';
import { BillInvoiceModal } from './BillInvoiceModal';

interface AdminBillingTabProps {
  config: StoreConfig;
  products: Product[];
  inventory: InventoryVariant[];
  orders: OrderRecord[];
  bills: BillRecord[];
  onReloadAdmin: () => void;
  onRefreshStore: () => void;
  onBanner: (msg: string) => void;
}

export function AdminBillingTab({
  config,
  products,
  inventory,
  orders,
  bills,
  onReloadAdmin,
  onRefreshStore,
  onBanner,
}: AdminBillingTabProps) {
  const [subTab, setSubTab] = useState<'create' | 'ledger' | 'online_bills'>('create');

  // New Bill Form State
  const [billNo, setBillNo] = useState(
    () => `AVT-BILL-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
  );
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sourceType, setSourceType] = useState<BillRecord['sourceType']>('pos');
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('Hetauda, Nepal');
  const [customerPan, setCustomerPan] = useState('');
  const [items, setItems] = useState<BillItem[]>([]);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [catalogQty, setCatalogQty] = useState(1);

  // Custom Line Item Draft
  const [customName, setCustomName] = useState('');
  const [customDetails, setCustomDetails] = useState('');
  const [customQty, setCustomQty] = useState(1);
  const [customRate, setCustomRate] = useState(500);
  const [customCost, setCustomCost] = useState(250);

  // Totals & Settlement
  const [discountNpr, setDiscountNpr] = useState(0);
  const [vatEnabled, setVatEnabled] = useState(false);
  const [deliveryChargeNpr, setDeliveryChargeNpr] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<BillPaymentMethod>('cash');
  const [paidAmountNpr, setPaidAmountNpr] = useState<number | 'auto'>('auto');
  const [deductStock, setDeductStock] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Ledger / Print Modal State
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid' | 'void'>('all');
  const [activeBillModal, setActiveBillModal] = useState<BillRecord | null>(null);
  const [activeOrderModal, setActiveOrderModal] = useState<OrderRecord | null>(null);
  const [settleBillId, setSettleBillId] = useState<string | null>(null);
  const [settleAmount, setSettleAmount] = useState(0);
  const [settleMethod, setSettleMethod] = useState<BillPaymentMethod>('cash');

  const subtotalNpr = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPriceNpr * item.quantity, 0),
    [items],
  );
  const taxableBase = Math.max(0, subtotalNpr - Math.max(0, discountNpr));
  const vatAmountNpr = vatEnabled ? Math.round(taxableBase * 0.13) : 0;
  const totalNpr = taxableBase + vatAmountNpr + Math.max(0, deliveryChargeNpr);
  const resolvedPaidAmount =
    paidAmountNpr === 'auto'
      ? paymentMethod === 'credit'
        ? 0
        : totalNpr
      : Math.min(totalNpr, Math.max(0, paidAmountNpr));
  const dueAmountNpr = Math.max(0, totalNpr - resolvedPaidAmount);

  const ledgerStats = useMemo(() => {
    const valid = bills.filter((b) => b.paymentStatus !== 'void');
    return {
      totalBilled: valid.reduce((s, b) => s + b.totalNpr, 0),
      totalCollected: valid.reduce((s, b) => s + b.paidAmountNpr, 0),
      totalDue: valid.reduce((s, b) => s + b.dueAmountNpr, 0),
      count: valid.length,
    };
  }, [bills]);

  const filteredBills = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return bills.filter((b) => {
      if (statusFilter !== 'all' && b.paymentStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        b.billNo.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        (b.customerPhone || '').toLowerCase().includes(q)
      );
    });
  }, [bills, searchTerm, statusFilter]);

  const handleAddVariantItem = () => {
    const variant = inventory.find((v) => v.id === selectedVariantId);
    if (!variant) return;
    const prod = products.find((p) => p.id === variant.productId);
    const rate = prod?.basePriceNpr ?? 0;
    const cost = prod?.costPriceNpr ?? 0;
    const qty = Math.max(1, Math.round(catalogQty));

    setItems((prev) => {
      const idx = prev.findIndex((i) => i.variantId === variant.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
        return next;
      }
      return [
        ...prev,
        {
          variantId: variant.id,
          sku: variant.sku,
          name: variant.productName,
          details: `${variant.color} / ${variant.size}`,
          quantity: qty,
          unitPriceNpr: rate,
          costPriceNpr: cost,
        },
      ];
    });
    setCatalogQty(1);
  };

  const handleAddCustomItem = () => {
    if (!customName.trim()) return;
    setItems((prev) => [
      ...prev,
      {
        variantId: `custom-${Date.now()}`,
        sku: 'CUSTOM',
        name: customName.trim(),
        details: customDetails.trim() || undefined,
        quantity: Math.max(1, Math.round(customQty)),
        unitPriceNpr: Math.max(0, Math.round(customRate)),
        costPriceNpr: Math.max(0, Math.round(customCost)),
      },
    ]);
    setCustomName('');
    setCustomDetails('');
    setCustomQty(1);
  };

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!customerName.trim()) {
      setFormError('Enter a customer or company name.');
      return;
    }
    if (items.length === 0) {
      setFormError('Add at least one product or custom item to the bill.');
      return;
    }
    setSaving(true);
    try {
      const created = await createBillAdmin({
        billNo,
        billDate,
        sourceType,
        customerName,
        customerPhone,
        customerAddress,
        customerPan,
        items,
        subtotalNpr,
        discountNpr,
        vatEnabled,
        vatAmountNpr,
        deliveryChargeNpr,
        totalNpr,
        paidAmountNpr: resolvedPaidAmount,
        paymentMethod,
        deductStock,
        notes,
      });
      setActiveBillModal(created);
      onBanner(`Bill ${created.billNo} created (${formatNpr(created.totalNpr)}).`);
      setItems([]);
      setDiscountNpr(0);
      setDeliveryChargeNpr(0);
      setPaidAmountNpr('auto');
      setNotes('');
      setBillNo(`AVT-BILL-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
      onRefreshStore();
      onReloadAdmin();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save bill.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Billing KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="border border-zinc-200 bg-white p-4 space-y-1">
          <div className="text-xs text-zinc-500">Total Billed (Counter/POS)</div>
          <div className="font-mono-num text-lg font-bold text-zinc-950">
            {formatNpr(ledgerStats.totalBilled)}
          </div>
        </div>
        <div className="border border-zinc-200 bg-white p-4 space-y-1">
          <div className="text-xs text-zinc-500">Collected Amount</div>
          <div className="font-mono-num text-lg font-bold text-emerald-700">
            {formatNpr(ledgerStats.totalCollected)}
          </div>
        </div>
        <div className="border border-zinc-200 bg-white p-4 space-y-1">
          <div className="text-xs text-zinc-500">Credit / Balance Due</div>
          <div className="font-mono-num text-lg font-bold text-red-600">
            {formatNpr(ledgerStats.totalDue)}
          </div>
        </div>
        <div className="border border-zinc-200 bg-white p-4 space-y-1">
          <div className="text-xs text-zinc-500">Active Bills Issued</div>
          <div className="font-mono-num text-lg font-bold text-zinc-950">{ledgerStats.count}</div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'create', label: 'New POS / Counter Bill' },
          { id: 'ledger', label: `Bills & Due Ledger (${bills.length})` },
          { id: 'online_bills', label: `Online Order Bills (${orders.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubTab(item.id as typeof subTab)}
            className={`px-3.5 py-2 text-xs font-semibold border ${
              subTab === item.id
                ? 'bg-zinc-950 text-white border-zinc-950'
                : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-950'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* CREATE NEW BILL / POS */}
      {subTab === 'create' && (
        <form onSubmit={handleCreateBill} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-6">
            {/* Customer & Invoice Header */}
            <div className="border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex items-center gap-2 font-semibold text-sm text-zinc-950">
                <Receipt className="w-4 h-4" />
                <span>1. Bill &amp; Customer Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-zinc-600 mb-1">Bill Number</label>
                  <input
                    type="text"
                    required
                    value={billNo}
                    onChange={(e) => setBillNo(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-zinc-600 mb-1">Bill Date</label>
                  <input
                    type="date"
                    required
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-zinc-600 mb-1">Bill Type</label>
                  <select
                    value={sourceType}
                    onChange={(e) => setSourceType(e.target.value as BillRecord['sourceType'])}
                    className="w-full px-3 py-2 border border-zinc-300 bg-white"
                  >
                    <option value="pos">Counter / Shop Sale</option>
                    <option value="custom">Custom Printing Job</option>
                    <option value="wholesale">Wholesale / Bulk Order</option>
                    <option value="online">Phone / Direct Order</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer / Business Name"
                  className="px-3 py-2 border border-zinc-300"
                />
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Phone (98...)"
                  className="px-3 py-2 border border-zinc-300 font-mono-num"
                />
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Address (Hetauda...)"
                  className="px-3 py-2 border border-zinc-300"
                />
                <input
                  type="text"
                  value={customerPan}
                  onChange={(e) => setCustomerPan(e.target.value)}
                  placeholder="Customer PAN/VAT (Optional)"
                  className="px-3 py-2 border border-zinc-300 font-mono-num"
                />
              </div>
            </div>

            {/* Add Store Catalog Product */}
            <div className="border border-zinc-200 bg-white p-5 space-y-4">
              <div className="font-semibold text-sm text-zinc-950">2. Add Products or Custom Items</div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs items-end">
                <div className="sm:col-span-7">
                  <label className="block text-zinc-600 mb-1">Pick From Catalog Stock</label>
                  <select
                    value={selectedVariantId}
                    onChange={(e) => setSelectedVariantId(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 bg-white"
                  >
                    <option value="">-- Select Product / Color / Size --</option>
                    {inventory.map((v) => {
                      const prod = products.find((p) => p.id === v.productId);
                      return (
                        <option key={v.id} value={v.id}>
                          {v.productName} · {v.color}/{v.size} ({v.currentStock} in stock) —{' '}
                          {formatNpr(prod?.basePriceNpr ?? 0)}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-zinc-600 mb-1">Qty</label>
                  <input
                    type="number"
                    min={1}
                    value={catalogQty}
                    onChange={(e) => setCatalogQty(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-zinc-300 font-mono-num"
                  />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="button"
                    onClick={handleAddVariantItem}
                    disabled={!selectedVariantId}
                    className="w-full py-2 px-3 bg-zinc-950 text-white font-semibold hover:bg-zinc-800 disabled:opacity-40 inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Product
                  </button>
                </div>
              </div>

              {/* Custom Line Item */}
              <div className="border-t border-zinc-100 pt-3 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs items-end">
                <div className="sm:col-span-4">
                  <label className="block text-zinc-600 mb-1">Custom Item / Print Service</label>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g. Custom Jersey Print"
                    className="w-full px-3 py-2 border border-zinc-300"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-zinc-600 mb-1">Details</label>
                  <input
                    type="text"
                    value={customDetails}
                    onChange={(e) => setCustomDetails(e.target.value)}
                    placeholder="Size / Note"
                    className="w-full px-3 py-2 border border-zinc-300"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-zinc-600 mb-1">Qty</label>
                  <input
                    type="number"
                    min={1}
                    value={customQty}
                    onChange={(e) => setCustomQty(Number(e.target.value))}
                    className="w-full px-2 py-2 border border-zinc-300 font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-zinc-600 mb-1">Rate (NPR)</label>
                  <input
                    type="number"
                    min={0}
                    value={customRate}
                    onChange={(e) => setCustomRate(Number(e.target.value))}
                    className="w-full px-2 py-2 border border-zinc-300 font-mono-num"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-zinc-600 mb-1">Cost</label>
                  <input
                    type="number"
                    min={0}
                    value={customCost}
                    onChange={(e) => setCustomCost(Number(e.target.value))}
                    className="w-full px-2 py-2 border border-zinc-300 font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddCustomItem}
                    className="w-full py-2 px-3 border border-zinc-950 font-semibold hover:bg-zinc-100"
                  >
                    + Custom Row
                  </button>
                </div>
              </div>

              {/* Line Items Table */}
              {items.length > 0 && (
                <div className="border border-zinc-200 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-600">
                      <tr>
                        <th className="p-2.5">Item</th>
                        <th className="p-2.5 w-20 text-right">Qty</th>
                        <th className="p-2.5 w-28 text-right">Rate (NPR)</th>
                        <th className="p-2.5 text-right">Total</th>
                        <th className="p-2.5 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {items.map((item, idx) => (
                        <tr key={`${item.name}-${idx}`}>
                          <td className="p-2.5">
                            <div className="font-semibold text-zinc-950">{item.name}</div>
                            {item.details && <div className="text-[11px] text-zinc-500">{item.details}</div>}
                          </td>
                          <td className="p-2.5 text-right">
                            <input
                              type="number"
                              min={1}
                              value={item.quantity}
                              onChange={(e) => {
                                const q = Math.max(1, Number(e.target.value));
                                setItems((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, quantity: q } : r)),
                                );
                              }}
                              className="w-16 px-2 py-1 border border-zinc-300 text-right font-mono-num"
                            />
                          </td>
                          <td className="p-2.5 text-right">
                            <input
                              type="number"
                              min={0}
                              value={item.unitPriceNpr}
                              onChange={(e) => {
                                const rate = Math.max(0, Number(e.target.value));
                                setItems((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, unitPriceNpr: rate } : r)),
                                );
                              }}
                              className="w-24 px-2 py-1 border border-zinc-300 text-right font-mono-num"
                            />
                          </td>
                          <td className="p-2.5 text-right font-mono-num font-semibold">
                            {formatNpr(item.unitPriceNpr * item.quantity)}
                          </td>
                          <td className="p-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-red-600 hover:bg-red-50 p-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Totals & Payment */}
          <div className="lg:col-span-4 border border-zinc-200 bg-zinc-50 p-5 space-y-4">
            <h3 className="font-semibold text-sm text-zinc-950">3. Bill Totals &amp; Payment</h3>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-zinc-600 mb-1">Discount (NPR)</label>
                <input
                  type="number"
                  min={0}
                  value={discountNpr}
                  onChange={(e) => setDiscountNpr(Math.max(0, Number(e.target.value)))}
                  className="w-full px-2.5 py-2 border border-zinc-300 bg-white font-mono-num"
                />
              </div>
              <div>
                <label className="block text-zinc-600 mb-1">Delivery / Fee (NPR)</label>
                <input
                  type="number"
                  min={0}
                  value={deliveryChargeNpr}
                  onChange={(e) => setDeliveryChargeNpr(Math.max(0, Number(e.target.value)))}
                  className="w-full px-2.5 py-2 border border-zinc-300 bg-white font-mono-num"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={vatEnabled}
                  onChange={(e) => setVatEnabled(e.target.checked)}
                  className="accent-zinc-950"
                />
                <span>Include 13% VAT (Tax Invoice)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductStock}
                  onChange={(e) => setDeductStock(e.target.checked)}
                  className="accent-zinc-950"
                />
                <span>Auto-deduct catalog items from inventory</span>
              </label>
            </div>

            <div className="space-y-1.5 border-y border-zinc-200 py-3 text-xs">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatNpr(subtotalNpr)}</span>
              </div>
              {discountNpr > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono-num">-{formatNpr(discountNpr)}</span>
                </div>
              )}
              {vatEnabled && (
                <div className="flex justify-between text-zinc-600">
                  <span>VAT (13%)</span>
                  <span className="font-mono-num">{formatNpr(vatAmountNpr)}</span>
                </div>
              )}
              {deliveryChargeNpr > 0 && (
                <div className="flex justify-between text-zinc-600">
                  <span>Delivery / Fee</span>
                  <span className="font-mono-num">{formatNpr(deliveryChargeNpr)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-zinc-950 pt-1">
                <span>Grand Total</span>
                <span className="font-mono-num">{formatNpr(totalNpr)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-zinc-600 mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as BillPaymentMethod)}
                  className="w-full px-2.5 py-2 border border-zinc-300 bg-white"
                >
                  <option value="cash">Cash</option>
                  <option value="esewa">eSewa</option>
                  <option value="khalti">Khalti</option>
                  <option value="qr">Fonepay / QR</option>
                  <option value="bank">Bank Transfer</option>
                  <option value="credit">Credit (Pay Later)</option>
                </select>
              </div>
              <div>
                <label className="block text-zinc-600 mb-1">Paid Now (NPR)</label>
                <input
                  type="number"
                  min={0}
                  max={totalNpr}
                  value={paidAmountNpr === 'auto' ? resolvedPaidAmount : paidAmountNpr}
                  onChange={(e) => setPaidAmountNpr(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-zinc-300 bg-white font-mono-num"
                />
              </div>
            </div>

            <div className="flex justify-between text-xs font-semibold">
              <span>Balance Due:</span>
              <span className={`font-mono-num ${dueAmountNpr > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                {formatNpr(dueAmountNpr)}
              </span>
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bill remarks / payment ref (optional)"
              className="w-full px-3 py-2 text-xs border border-zinc-300 bg-white"
            />

            {formError && <p className="text-xs text-red-600 font-medium">{formError}</p>}

            <button
              type="submit"
              disabled={saving || items.length === 0}
              className="w-full py-3 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50"
            >
              {saving ? 'Saving Bill...' : 'Generate & Print Bill'}
            </button>
          </div>
        </form>
      )}

      {/* BILLS & DUE LEDGER */}
      {subTab === 'ledger' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by Bill No, customer name, or phone..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-zinc-300 bg-white"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-3 py-2 text-xs border border-zinc-300 bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="unpaid">Unpaid / Credit Due</option>
              <option value="void">Voided</option>
            </select>
          </div>

          <div className="border border-zinc-200 bg-white divide-y divide-zinc-200">
            {filteredBills.length === 0 ? (
              <p className="p-6 text-xs text-zinc-500">No bills match your filter yet.</p>
            ) : (
              filteredBills.map((b) => (
                <div key={b.id} className="p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono-num font-bold text-sm text-zinc-950">{b.billNo}</span>
                      <span className="text-zinc-500 ml-2 font-mono-num">{b.billDate}</span>
                      <span className="ml-3 font-medium text-zinc-800">
                        {b.customerName}
                        {b.customerPhone ? ` (${b.customerPhone})` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 font-semibold uppercase border ${
                          b.paymentStatus === 'paid'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : b.paymentStatus === 'void'
                              ? 'bg-zinc-100 border-zinc-300 text-zinc-500'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        {b.paymentStatus}
                      </span>
                      <span className="font-mono-num font-bold text-sm">{formatNpr(b.totalNpr)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-zinc-600">
                    <div>
                      {b.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')} ·{' '}
                      <span className="uppercase">{b.paymentMethod}</span> · Paid:{' '}
                      <span className="font-mono-num font-semibold text-zinc-900">
                        {formatNpr(b.paidAmountNpr)}
                      </span>
                      {b.dueAmountNpr > 0 && (
                        <span className="ml-2 font-mono-num font-semibold text-red-600">
                          Due: {formatNpr(b.dueAmountNpr)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveBillModal(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-zinc-300 font-semibold text-zinc-900 hover:border-zinc-950"
                      >
                        <Printer className="w-3 h-3" /> Print Bill
                      </button>
                      {b.dueAmountNpr > 0 && b.paymentStatus !== 'void' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSettleBillId(settleBillId === b.id ? null : b.id);
                            setSettleAmount(b.dueAmountNpr);
                            setSettleMethod(b.paymentMethod === 'credit' ? 'cash' : b.paymentMethod);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-lime-400 text-zinc-950 font-semibold hover:bg-lime-300"
                        >
                          <Banknote className="w-3 h-3" /> Settle Due
                        </button>
                      )}
                      {b.paymentStatus !== 'void' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await voidBillAdmin(b.id);
                            onBanner(`Bill ${b.billNo} marked as void.`);
                            onReloadAdmin();
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 border border-zinc-200 text-zinc-600 hover:text-zinc-950"
                        >
                          <XCircle className="w-3 h-3" /> Void
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteBillAdmin(b.id);
                          onBanner(`Deleted bill ${b.billNo}.`);
                          onReloadAdmin();
                        }}
                        className="p-1 text-red-600 hover:bg-red-50"
                        aria-label={`Delete bill ${b.billNo}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {settleBillId === b.id && (
                    <div className="p-3 bg-zinc-50 border border-zinc-300 flex flex-wrap items-center gap-2">
                      <span className="font-semibold">Record Payment:</span>
                      <input
                        type="number"
                        min={1}
                        max={b.dueAmountNpr}
                        value={settleAmount}
                        onChange={(e) => setSettleAmount(Number(e.target.value))}
                        className="w-28 px-2 py-1 border border-zinc-300 bg-white font-mono-num"
                      />
                      <select
                        value={settleMethod}
                        onChange={(e) => setSettleMethod(e.target.value as BillPaymentMethod)}
                        className="px-2 py-1 border border-zinc-300 bg-white"
                      >
                        <option value="cash">Cash</option>
                        <option value="esewa">eSewa</option>
                        <option value="khalti">Khalti</option>
                        <option value="qr">QR</option>
                        <option value="bank">Bank</option>
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          await recordBillPaymentAdmin(b, settleAmount, settleMethod);
                          setSettleBillId(null);
                          onBanner(`Payment recorded for ${b.billNo}.`);
                          onReloadAdmin();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-zinc-950 text-white font-semibold"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Confirm
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ONLINE ORDER BILLS */}
      {subTab === 'online_bills' && (
        <div className="border border-zinc-200 bg-white divide-y divide-zinc-200 text-xs">
          {orders.length === 0 ? (
            <p className="p-6 text-zinc-500">No online orders yet.</p>
          ) : (
            orders.map((ord) => (
              <div key={ord.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono-num font-bold">{ord.orderId}</span>
                  <span className="ml-3 text-zinc-700">
                    {ord.customerName} ({ord.customerPhone})
                  </span>
                  <span className="ml-3 text-zinc-500 uppercase">
                    {ord.paymentMethod} · {ord.paymentStatus}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num font-bold">{formatNpr(ord.totalNpr)}</span>
                  <button
                    type="button"
                    onClick={() => setActiveOrderModal(ord)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-zinc-950 text-white font-semibold hover:bg-zinc-800"
                  >
                    <Printer className="w-3.5 h-3.5" /> View / Print Bill
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeBillModal && (
        <BillInvoiceModal
          bill={activeBillModal}
          storeName={config.storeName}
          storeLocation={config.location}
          storePhone={config.supportPhone}
          storeEmail={config.supportEmail}
          onClose={() => setActiveBillModal(null)}
        />
      )}
      {activeOrderModal && (
        <BillInvoiceModal
          order={activeOrderModal}
          storeName={config.storeName}
          storeLocation={config.location}
          storePhone={config.supportPhone}
          storeEmail={config.supportEmail}
          onClose={() => setActiveOrderModal(null)}
        />
      )}
    </div>
  );
}
