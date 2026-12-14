import { Printer, X } from 'lucide-react';
import { formatNpr } from '../lib/storeService';
import type { BillRecord, OrderRecord } from '../types/avitro';

interface BillInvoiceModalProps {
  order?: OrderRecord | null;
  bill?: BillRecord | null;
  storeName?: string;
  storeLocation?: string;
  storePhone?: string;
  storeEmail?: string;
  onClose: () => void;
}

function formatFirestoreDate(val: unknown): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (typeof val === 'string') return val.slice(0, 10);
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function BillInvoiceModal({
  order,
  bill,
  storeName = 'AVITRO',
  storeLocation = 'Hetauda, Makwanpur, Nepal',
  storePhone = '9817215639',
  storeEmail = 'Avitro123@gmail.com',
  onClose,
}: BillInvoiceModalProps) {
  if (!order && !bill) return null;

  const docNo = bill ? bill.billNo : order!.orderId;
  const docDate = bill ? bill.billDate : formatFirestoreDate(order!.createdAt);
  const customerName = bill ? bill.customerName : order!.customerName;
  const customerPhone = bill ? bill.customerPhone || '' : order!.customerPhone;
  const customerAddress = bill
    ? bill.customerAddress || ''
    : `${order!.street ? `${order!.street}, ` : ''}${order!.municipality}-${order!.ward}, ${order!.district}, ${order!.province}`;
  const customerPan = bill?.customerPan || '';

  const items = bill
    ? bill.items.map((item) => ({
        name: item.name,
        details: item.details || item.sku || '',
        quantity: item.quantity,
        unitPriceNpr: item.unitPriceNpr,
      }))
    : order!.items.map((item) => ({
        name: item.name,
        details: `${item.color} / ${item.size} (${item.sku})`,
        quantity: item.quantity,
        unitPriceNpr: item.unitPriceNpr,
      }));

  const subtotalNpr = bill ? bill.subtotalNpr : order!.subtotalNpr;
  const discountNpr = bill ? bill.discountNpr : order!.discountNpr;
  const vatEnabled = bill ? bill.vatEnabled : false;
  const vatAmountNpr = bill ? bill.vatAmountNpr : 0;
  const deliveryChargeNpr = bill ? bill.deliveryChargeNpr : order!.deliveryChargeNpr;
  const totalNpr = bill ? bill.totalNpr : order!.totalNpr;
  const paidAmountNpr = bill
    ? bill.paidAmountNpr
    : order!.paymentStatus === 'paid'
      ? order!.amountReceivedNpr || order!.totalNpr
      : 0;
  const dueAmountNpr = bill ? bill.dueAmountNpr : Math.max(0, totalNpr - paidAmountNpr);
  const paymentMethod = bill ? bill.paymentMethod : order!.paymentMethod;
  const paymentStatus = bill ? bill.paymentStatus : order!.paymentStatus;
  const notes = bill ? bill.notes : order!.transactionRef ? `Ref: ${order!.transactionRef}` : '';

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
      <div className="bg-white border border-zinc-300 w-full max-w-2xl shadow-xl print:shadow-none print:border-0 print:max-w-none">
        {/* Top Modal Controls */}
        <div className="no-print flex items-center justify-between px-6 py-3 border-b border-zinc-200 bg-zinc-50">
          <span className="text-xs font-semibold text-zinc-800">
            Sales Bill &amp; Invoice — <span className="font-mono-num">{docNo}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bill preview"
              className="p-1.5 text-zinc-600 hover:text-zinc-950"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Bill Body */}
        <div className="p-6 sm:p-8 space-y-6 text-xs text-zinc-900">
          <div className="flex flex-wrap justify-between gap-4 border-b border-zinc-300 pb-4">
            <div>
              <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-zinc-950">
                {storeName}
              </h2>
              <p className="text-zinc-600">Clothing Retail &amp; Custom Printing Studio</p>
              <p className="text-zinc-600">{storeLocation}</p>
              <p className="text-zinc-600 font-mono-num">
                Phone: {storePhone} · Email: {storeEmail}
              </p>
            </div>
            <div className="text-left sm:text-right space-y-1">
              <div className="font-display text-lg font-bold uppercase tracking-wide text-zinc-950">
                {vatEnabled ? 'TAX INVOICE' : 'SALES BILL'}
              </div>
              <div className="font-mono-num">
                Bill No: <strong>{docNo}</strong>
              </div>
              <div className="font-mono-num">Date: {docDate}</div>
              <div>
                Payment:{' '}
                <strong className="uppercase">{paymentMethod}</strong> ·{' '}
                <strong className="uppercase">{paymentStatus}</strong>
              </div>
            </div>
          </div>

          {/* Customer Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-50 border border-zinc-200 p-4">
            <div className="space-y-1">
              <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">Bill To</div>
              <div className="font-semibold text-sm text-zinc-950">{customerName}</div>
              {customerPhone && <div className="font-mono-num text-zinc-700">Phone: {customerPhone}</div>}
              {customerAddress && <div className="text-zinc-700">{customerAddress}</div>}
              {customerPan && <div className="font-mono-num text-zinc-700">Customer PAN/VAT: {customerPan}</div>}
            </div>
            <div className="space-y-1 sm:text-right">
              <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">Billing Summary</div>
              <div>
                Bill Type:{' '}
                <span className="capitalize font-medium">
                  {bill ? bill.sourceType : 'Online Store Order'}
                </span>
              </div>
              {bill?.linkedOrderId && (
                <div className="font-mono-num">Linked Order: {bill.linkedOrderId}</div>
              )}
              {notes && <div className="text-zinc-600">{notes}</div>}
            </div>
          </div>

          {/* Itemized Table */}
          <div className="overflow-x-auto border border-zinc-200">
            <table className="w-full text-left">
              <thead className="bg-zinc-100 border-b border-zinc-200 text-zinc-700">
                <tr>
                  <th className="py-2.5 px-3 w-10">S.N.</th>
                  <th className="py-2.5 px-3">Item Description</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Rate</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {items.map((item, idx) => (
                  <tr key={`${item.name}-${idx}`}>
                    <td className="py-2.5 px-3 font-mono-num">{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-zinc-950">{item.name}</div>
                      {item.details && <div className="text-[11px] text-zinc-500">{item.details}</div>}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{item.quantity}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatNpr(item.unitPriceNpr)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                      {formatNpr(item.unitPriceNpr * item.quantity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals Breakdown */}
          <div className="flex flex-col sm:flex-row justify-between items-start gap-6 pt-2">
            <div className="text-[11px] text-zinc-500 space-y-1 max-w-xs">
              <p className="font-semibold text-zinc-800">Thank you for shopping with AVITRO!</p>
              <p>Goods once sold can be exchanged within 7 days with original tags attached in Hetauda.</p>
            </div>
            <div className="w-full sm:w-72 space-y-1.5 border border-zinc-200 bg-zinc-50 p-4">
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
                  <span>Delivery Charge</span>
                  <span className="font-mono-num">{formatNpr(deliveryChargeNpr)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-zinc-950 border-t border-zinc-300 pt-2">
                <span>Grand Total</span>
                <span className="font-mono-num">{formatNpr(totalNpr)}</span>
              </div>
              <div className="flex justify-between text-zinc-700 pt-1">
                <span>Paid Amount</span>
                <span className="font-mono-num font-semibold">{formatNpr(paidAmountNpr)}</span>
              </div>
              <div className="flex justify-between font-bold text-zinc-950">
                <span>Balance Due</span>
                <span className={`font-mono-num ${dueAmountNpr > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                  {formatNpr(dueAmountNpr)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
