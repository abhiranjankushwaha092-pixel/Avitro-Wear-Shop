import React, { useMemo, useState } from 'react';
import { Download, Printer, Trash2 } from 'lucide-react';
import {
  addAccountingEntryAdmin,
  addExpenseAdmin,
  deleteAccountingEntryAdmin,
  deleteExpenseAdmin,
  formatNpr,
} from '../lib/storeService';
import type {
  AccountingEntry,
  AccountingEntryType,
  BillRecord,
  ExpenseRecord,
  InventoryVariant,
  OrderRecord,
  Product,
} from '../types/avitro';

interface AdminAccountingTabProps {
  products: Product[];
  inventory: InventoryVariant[];
  orders: OrderRecord[];
  bills: BillRecord[];
  expenses: ExpenseRecord[];
  accountingEntries: AccountingEntry[];
  onReloadAdmin: () => void;
  onBanner: (msg: string) => void;
}

type DatePreset = 'all' | 'today' | 'month' | 'custom';

function getRecordDateStr(val: unknown, fallback?: string): string {
  if (fallback && /^\d{4}-\d{2}-\d{2}/.test(fallback)) return fallback.slice(0, 10);
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function AdminAccountingTab({
  products,
  inventory,
  orders,
  bills,
  expenses,
  accountingEntries,
  onReloadAdmin,
  onBanner,
}: AdminAccountingTabProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);

  const [preset, setPreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState(monthPrefix + '-01');
  const [toDate, setToDate] = useState(todayStr);
  const [daybookFilter, setDaybookFilter] = useState<'all' | AccountingEntryType>('all');

  // Journal Voucher Form
  const [entryDate, setEntryDate] = useState(todayStr);
  const [entryType, setEntryType] = useState<AccountingEntryType>('expense');
  const [account, setAccount] = useState('Cash in Hand');
  const [category, setCategory] = useState('Supplies & Ink');
  const [title, setTitle] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [amountNpr, setAmountNpr] = useState(0);
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  // Quick Expense Form (legacy expense ledger compatibility)
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Printing Ink & Film');
  const [expAmount, setExpAmount] = useState(0);
  const [expDate, setExpDate] = useState(todayStr);
  const [expNote, setExpNote] = useState('');

  const inRange = (dateStr: string) => {
    if (preset === 'all') return true;
    if (preset === 'today') return dateStr === todayStr;
    if (preset === 'month') return dateStr.startsWith(monthPrefix);
    return (!fromDate || dateStr >= fromDate) && (!toDate || dateStr <= toDate);
  };

  // All-time Account Balances (real ledger computed from orders, bills, expenses & accountingEntries)
  const accountBalances = useMemo(() => {
    let cash = 0;
    let esewa = 0;
    let khalti = 0;
    let bank = 0;
    let receivables = 0;
    let capitalNet = 0;

    orders.forEach((o) => {
      if (o.orderStatus === 'Cancelled' || o.orderStatus === 'Refunded') return;
      const received = o.amountReceivedNpr || 0;
      const net = Math.max(0, received - (o.gatewayFeeNpr || 0) - (o.refundAmountNpr || 0));
      if (o.paymentMethod === 'cod') {
        if (o.paymentStatus === 'paid') cash += net || o.totalNpr;
        else receivables += o.totalNpr;
      } else if (o.paymentMethod === 'esewa' && o.paymentStatus === 'paid') {
        esewa += net;
      } else if (o.paymentMethod === 'khalti' && o.paymentStatus === 'paid') {
        khalti += net;
      } else if (o.paymentMethod === 'qr' && o.paymentStatus === 'paid') {
        bank += net;
      }
    });

    bills.forEach((b) => {
      if (b.paymentStatus === 'void') return;
      receivables += b.dueAmountNpr || 0;
      const paid = b.paidAmountNpr || 0;
      if (paid <= 0) return;
      if (b.paymentMethod === 'cash') cash += paid;
      else if (b.paymentMethod === 'esewa') esewa += paid;
      else if (b.paymentMethod === 'khalti') khalti += paid;
      else if (b.paymentMethod === 'qr' || b.paymentMethod === 'bank') bank += paid;
    });

    expenses.forEach((e) => {
      cash -= e.amountNpr || 0;
    });

    accountingEntries.forEach((e) => {
      const sign = e.entryType === 'income' || e.entryType === 'equity' ? 1 : e.entryType === 'expense' ? -1 : 0;
      const amt = e.amountNpr || 0;
      if (e.account === 'Cash in Hand') cash += sign * amt;
      else if (e.account === 'eSewa Wallet') esewa += sign * amt;
      else if (e.account === 'Khalti Wallet') khalti += sign * amt;
      else if (e.account === 'Bank Account') bank += sign * amt;
      else if (e.account === 'COD Receivable') receivables += sign * amt;

      if (e.entryType === 'equity') capitalNet += amt;
      if (e.entryType === 'liability') capitalNet -= amt;
    });

    const stockCostValue = inventory.reduce((acc, v) => {
      const prod = products.find((p) => p.id === v.productId);
      return acc + v.currentStock * (prod?.costPriceNpr || 0);
    }, 0);
    const stockRetailValue = inventory.reduce((acc, v) => {
      const prod = products.find((p) => p.id === v.productId);
      return acc + v.currentStock * (prod?.basePriceNpr || 0);
    }, 0);

    return { cash, esewa, khalti, bank, receivables, stockCostValue, stockRetailValue, capitalNet };
  }, [orders, bills, expenses, accountingEntries, inventory, products]);

  // Period-filtered P&L and Sales Reports
  const report = useMemo(() => {
    const fOrders = orders.filter((o) => inRange(getRecordDateStr(o.createdAt)));
    const fBills = bills.filter((b) => b.paymentStatus !== 'void' && inRange(b.billDate));
    const fExpenses = expenses.filter((e) => inRange(e.date));
    const fEntries = accountingEntries.filter((e) => inRange(e.entryDate));

    const validOrders = fOrders.filter((o) => o.orderStatus !== 'Cancelled' && o.orderStatus !== 'Refunded');
    const onlineSales = validOrders.reduce((s, o) => s + o.totalNpr, 0);
    const posBillSales = fBills.reduce((s, b) => s + b.totalNpr, 0);
    const otherIncome = fEntries.filter((e) => e.entryType === 'income').reduce((s, e) => s + e.amountNpr, 0);

    const discountsGiven =
      validOrders.reduce((s, o) => s + (o.discountNpr || 0), 0) +
      fBills.reduce((s, b) => s + (b.discountNpr || 0), 0);
    const refundsIssued = fOrders.reduce((s, o) => s + (o.refundAmountNpr || 0), 0);
    const netRevenue = Math.max(0, onlineSales + posBillSales + otherIncome - refundsIssued);

    const orderCogs = validOrders.reduce(
      (s, o) => s + o.items.reduce((acc, i) => acc + (i.costPriceNpr || 0) * i.quantity, 0),
      0,
    );
    const billCogs = fBills.reduce(
      (s, b) => s + b.items.reduce((acc, i) => acc + (i.costPriceNpr || 0) * i.quantity, 0),
      0,
    );
    const totalCogs = orderCogs + billCogs;
    const grossProfit = netRevenue - totalCogs;
    const grossMarginPct = netRevenue > 0 ? Math.round((grossProfit / netRevenue) * 100) : 0;

    const gatewayFees = fOrders.reduce((s, o) => s + (o.gatewayFeeNpr || 0), 0);
    const operatingExpenses =
      fExpenses.reduce((s, e) => s + e.amountNpr, 0) +
      fEntries.filter((e) => e.entryType === 'expense').reduce((s, e) => s + e.amountNpr, 0);
    const netProfit = grossProfit - gatewayFees - operatingExpenses;

    // Daily Sales Grouping
    const dailyMap: Record<string, { date: string; count: number; gross: number; received: number }> = {};
    validOrders.forEach((o) => {
      const d = getRecordDateStr(o.createdAt);
      if (!dailyMap[d]) dailyMap[d] = { date: d, count: 0, gross: 0, received: 0 };
      dailyMap[d].count += 1;
      dailyMap[d].gross += o.totalNpr;
      dailyMap[d].received += o.amountReceivedNpr || 0;
    });
    fBills.forEach((b) => {
      const d = b.billDate;
      if (!dailyMap[d]) dailyMap[d] = { date: d, count: 0, gross: 0, received: 0 };
      dailyMap[d].count += 1;
      dailyMap[d].gross += b.totalNpr;
      dailyMap[d].received += b.paidAmountNpr || 0;
    });
    const dailySales = Object.values(dailyMap).sort((a, b) => b.date.localeCompare(a.date));

    // Monthly Sales Grouping
    const monthlyMap: Record<string, { month: string; count: number; gross: number; received: number }> = {};
    dailySales.forEach((row) => {
      const m = row.date.slice(0, 7);
      if (!monthlyMap[m]) monthlyMap[m] = { month: m, count: 0, gross: 0, received: 0 };
      monthlyMap[m].count += row.count;
      monthlyMap[m].gross += row.gross;
      monthlyMap[m].received += row.received;
    });
    const monthlySales = Object.values(monthlyMap).sort((a, b) => b.month.localeCompare(a.month));

    // Top Selling Products
    const prodMap: Record<string, { name: string; qty: number; sales: number; cost: number }> = {};
    validOrders.forEach((o) => {
      o.items.forEach((i) => {
        if (!prodMap[i.name]) prodMap[i.name] = { name: i.name, qty: 0, sales: 0, cost: 0 };
        prodMap[i.name].qty += i.quantity;
        prodMap[i.name].sales += i.unitPriceNpr * i.quantity;
        prodMap[i.name].cost += (i.costPriceNpr || 0) * i.quantity;
      });
    });
    fBills.forEach((b) => {
      b.items.forEach((i) => {
        if (!prodMap[i.name]) prodMap[i.name] = { name: i.name, qty: 0, sales: 0, cost: 0 };
        prodMap[i.name].qty += i.quantity;
        prodMap[i.name].sales += i.unitPriceNpr * i.quantity;
        prodMap[i.name].cost += (i.costPriceNpr || 0) * i.quantity;
      });
    });
    const topProducts = Object.values(prodMap).sort((a, b) => b.sales - a.sales).slice(0, 10);

    return {
      onlineSales,
      posBillSales,
      otherIncome,
      discountsGiven,
      refundsIssued,
      netRevenue,
      totalCogs,
      grossProfit,
      grossMarginPct,
      gatewayFees,
      operatingExpenses,
      netProfit,
      dailySales,
      monthlySales,
      topProducts,
    };
  }, [orders, bills, expenses, accountingEntries, preset, fromDate, toDate, todayStr, monthPrefix]);

  const handleExportAccountingCsv = () => {
    const headers = ['Date', 'Type', 'Account', 'Category', 'Title', 'Counterparty', 'Ref', 'Amount NPR'];
    const rows = [
      ...accountingEntries.map((e) => [
        e.entryDate,
        e.entryType,
        e.account,
        e.category,
        `"${e.title.replace(/"/g, '""')}"`,
        `"${(e.counterparty || '').replace(/"/g, '""')}"`,
        e.referenceNo || '',
        e.amountNpr,
      ]),
      ...expenses.map((ex) => [
        ex.date,
        'expense',
        'Cash in Hand',
        ex.category,
        `"${ex.title.replace(/"/g, '""')}"`,
        '',
        ex.referenceNote || '',
        ex.amountNpr,
      ]),
    ];
    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `avitro-accounting-${todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {/* Period Controls & Export */}
      <div className="no-print border border-zinc-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-zinc-700 mr-1">Report Period:</span>
          {[
            { id: 'all', label: 'All Time' },
            { id: 'today', label: 'Today' },
            { id: 'month', label: 'This Month' },
            { id: 'custom', label: 'Custom Range' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id as DatePreset)}
              className={`px-3 py-1.5 border font-semibold ${
                preset === p.id
                  ? 'bg-zinc-950 text-white border-zinc-950'
                  : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-950'
              }`}
            >
              {p.label}
            </button>
          ))}
          {preset === 'custom' && (
            <div className="flex items-center gap-2 ml-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2 py-1 border border-zinc-300 font-mono-num"
              />
              <span>to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2 py-1 border border-zinc-300 font-mono-num"
              />
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportAccountingCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-zinc-300 text-xs font-semibold hover:border-zinc-950"
          >
            <Download className="w-3.5 h-3.5" /> Export Accounting CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800"
          >
            <Printer className="w-3.5 h-3.5" /> Print Statement
          </button>
        </div>
      </div>

      {/* Account Balances Strip */}
      <div>
        <h2 className="font-semibold text-sm text-zinc-950 mb-3">Live Account Balances &amp; Valuation</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: 'Cash in Hand', val: formatNpr(accountBalances.cash) },
            { label: 'eSewa Wallet', val: formatNpr(accountBalances.esewa) },
            { label: 'Khalti Wallet', val: formatNpr(accountBalances.khalti) },
            { label: 'Bank / QR Account', val: formatNpr(accountBalances.bank) },
            { label: 'Receivables (COD & Due)', val: formatNpr(accountBalances.receivables) },
            { label: 'Stock Value (Cost)', val: formatNpr(accountBalances.stockCostValue) },
            { label: 'Owner Capital Net', val: formatNpr(accountBalances.capitalNet) },
          ].map((c) => (
            <div key={c.label} className="border border-zinc-200 bg-white p-3.5 space-y-1">
              <div className="text-[11px] text-zinc-500">{c.label}</div>
              <div className="font-mono-num text-sm font-bold text-zinc-950">{c.val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Profit & Loss Statement + Top Selling Products */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 border border-zinc-200 bg-white p-5 space-y-3 text-xs">
          <h3 className="font-semibold text-sm text-zinc-950">Profit &amp; Loss Statement (P&amp;L)</h3>
          <div className="divide-y divide-zinc-100">
            <div className="py-2 flex justify-between">
              <span className="text-zinc-600">Online Store Revenue</span>
              <span className="font-mono-num">{formatNpr(report.onlineSales)}</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-zinc-600">POS / Counter Bill Revenue</span>
              <span className="font-mono-num">{formatNpr(report.posBillSales)}</span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-zinc-600">Other Operating Income</span>
              <span className="font-mono-num">{formatNpr(report.otherIncome)}</span>
            </div>
            <div className="py-2 flex justify-between text-zinc-500">
              <span>Discounts Given (Info)</span>
              <span className="font-mono-num">{formatNpr(report.discountsGiven)}</span>
            </div>
            <div className="py-2 flex justify-between text-red-600">
              <span>Less: Refunds Issued</span>
              <span className="font-mono-num">-{formatNpr(report.refundsIssued)}</span>
            </div>
            <div className="py-2 flex justify-between font-bold text-zinc-950">
              <span>Net Sales Revenue</span>
              <span className="font-mono-num">{formatNpr(report.netRevenue)}</span>
            </div>
            <div className="py-2 flex justify-between text-red-600">
              <span>Less: Cost of Goods Sold (COGS)</span>
              <span className="font-mono-num">-{formatNpr(report.totalCogs)}</span>
            </div>
            <div className="py-2 flex justify-between font-semibold text-zinc-950 bg-zinc-50 px-2">
              <span>Gross Profit ({report.grossMarginPct}% Margin)</span>
              <span className="font-mono-num">{formatNpr(report.grossProfit)}</span>
            </div>
            <div className="py-2 flex justify-between text-red-600">
              <span>Less: Gateway Fees</span>
              <span className="font-mono-num">-{formatNpr(report.gatewayFees)}</span>
            </div>
            <div className="py-2 flex justify-between text-red-600">
              <span>Less: Operating Expenses</span>
              <span className="font-mono-num">-{formatNpr(report.operatingExpenses)}</span>
            </div>
            <div className="py-2.5 flex justify-between text-sm font-bold border-t border-zinc-300">
              <span>Net Profit / (Loss)</span>
              <span className={`font-mono-num ${report.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                {formatNpr(report.netProfit)}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 border border-zinc-200 bg-white p-5 space-y-3 text-xs">
          <h3 className="font-semibold text-sm text-zinc-950">Top-Selling Products</h3>
          {report.topProducts.length === 0 ? (
            <p className="text-zinc-500">No sales recorded in this period.</p>
          ) : (
            <table className="w-full text-left font-mono-num">
              <thead className="border-b border-zinc-200 text-zinc-500 font-sans">
                <tr>
                  <th className="py-2">Product</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Sales</th>
                  <th className="py-2 text-right">Est. Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {report.topProducts.map((p) => (
                  <tr key={p.name}>
                    <td className="py-2 font-sans font-medium text-zinc-950">{p.name}</td>
                    <td className="py-2 text-right">{p.qty}</td>
                    <td className="py-2 text-right">{formatNpr(p.sales)}</td>
                    <td className="py-2 text-right text-emerald-700">{formatNpr(p.sales - p.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Daily & Monthly Sales Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-zinc-200 bg-white p-5 space-y-3 text-xs">
          <h3 className="font-semibold text-sm text-zinc-950">Daily Sales Report</h3>
          {report.dailySales.length === 0 ? (
            <p className="text-zinc-500">No daily sales in selected range.</p>
          ) : (
            <div className="max-h-60 overflow-y-auto">
              <table className="w-full text-left font-mono-num">
                <thead className="border-b border-zinc-200 text-zinc-500 font-sans">
                  <tr>
                    <th className="py-1.5">Date</th>
                    <th className="py-1.5 text-right">Orders/Bills</th>
                    <th className="py-1.5 text-right">Gross</th>
                    <th className="py-1.5 text-right">Collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {report.dailySales.map((d) => (
                    <tr key={d.date}>
                      <td className="py-1.5">{d.date}</td>
                      <td className="py-1.5 text-right">{d.count}</td>
                      <td className="py-1.5 text-right">{formatNpr(d.gross)}</td>
                      <td className="py-1.5 text-right text-emerald-700">{formatNpr(d.received)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="border border-zinc-200 bg-white p-5 space-y-3 text-xs">
          <h3 className="font-semibold text-sm text-zinc-950">Monthly Sales Report</h3>
          {report.monthlySales.length === 0 ? (
            <p className="text-zinc-500">No monthly sales in selected range.</p>
          ) : (
            <table className="w-full text-left font-mono-num">
              <thead className="border-b border-zinc-200 text-zinc-500 font-sans">
                <tr>
                  <th className="py-1.5">Month</th>
                  <th className="py-1.5 text-right">Orders/Bills</th>
                  <th className="py-1.5 text-right">Gross</th>
                  <th className="py-1.5 text-right">Collected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {report.monthlySales.map((m) => (
                  <tr key={m.month}>
                    <td className="py-1.5">{m.month}</td>
                    <td className="py-1.5 text-right">{m.count}</td>
                    <td className="py-1.5 text-right">{formatNpr(m.gross)}</td>
                    <td className="py-1.5 text-right text-emerald-700">{formatNpr(m.received)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Journal Voucher + Quick Expense Forms */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!title.trim() || amountNpr <= 0) return;
            await addAccountingEntryAdmin({
              entryDate,
              entryType,
              account,
              category,
              title: title.trim(),
              counterparty: counterparty.trim(),
              amountNpr,
              paymentMode,
              referenceNo: referenceNo.trim(),
              notes: notes.trim(),
            });
            setTitle('');
            setCounterparty('');
            setAmountNpr(0);
            setReferenceNo('');
            setNotes('');
            onBanner('Accounting journal entry saved.');
            onReloadAdmin();
          }}
          className="lg:col-span-7 border border-zinc-200 bg-white p-5 space-y-3 text-xs"
        >
          <h3 className="font-semibold text-sm text-zinc-950">Record Journal / Cashbook Entry</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-zinc-600 mb-1">Date</label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full px-2.5 py-2 border border-zinc-300 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Entry Type</label>
              <select
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as AccountingEntryType)}
                className="w-full px-2.5 py-2 border border-zinc-300 bg-white"
              >
                <option value="income">Income (+)</option>
                <option value="expense">Expense (-)</option>
                <option value="asset_transfer">Account Transfer</option>
                <option value="equity">Owner Capital (+)</option>
                <option value="liability">Loan / Payable (-)</option>
              </select>
            </div>
            <div>
              <label className="block text-zinc-600 mb-1">Account</label>
              <select
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                className="w-full px-2.5 py-2 border border-zinc-300 bg-white"
              >
                <option value="Cash in Hand">Cash in Hand</option>
                <option value="eSewa Wallet">eSewa Wallet</option>
                <option value="Khalti Wallet">Khalti Wallet</option>
                <option value="Bank Account">Bank Account</option>
                <option value="COD Receivable">COD Receivable</option>
                <option value="Accounts Payable">Accounts Payable</option>
                <option value="Owner Capital">Owner Capital</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (e.g. Shop Rent / Fabric Purchase)"
              className="px-3 py-2 border border-zinc-300 sm:col-span-2"
            />
            <input
              type="number"
              required
              min={1}
              value={amountNpr}
              onChange={(e) => setAmountNpr(Number(e.target.value))}
              placeholder="Amount NPR"
              className="px-3 py-2 border border-zinc-300 font-mono-num"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Category"
              className="px-3 py-2 border border-zinc-300"
            />
            <input
              type="text"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder="Vendor / Party Name"
              className="px-3 py-2 border border-zinc-300"
            />
            <input
              type="text"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="Voucher / Cheque Ref"
              className="px-3 py-2 border border-zinc-300 font-mono-num"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <input
              type="text"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              placeholder="Payment Mode"
              className="px-3 py-2 border border-zinc-300"
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="px-3 py-2 border border-zinc-300 sm:col-span-2"
            />
          </div>
          <button type="submit" className="px-4 py-2 bg-zinc-950 text-white font-semibold hover:bg-zinc-800">
            Post Journal Entry
          </button>
        </form>

        {/* Quick Expense Box */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!expTitle.trim() || expAmount <= 0) return;
            await addExpenseAdmin({
              title: expTitle.trim(),
              category: expCategory,
              amountNpr: expAmount,
              date: expDate,
              referenceNote: expNote.trim(),
            });
            setExpTitle('');
            setExpAmount(0);
            setExpNote('');
            onBanner('Expense saved to ledger.');
            onReloadAdmin();
          }}
          className="lg:col-span-5 border border-zinc-200 bg-white p-5 space-y-3 text-xs"
        >
          <h3 className="font-semibold text-sm text-zinc-950">Quick Daily Expense Entry</h3>
          <input
            type="text"
            required
            value={expTitle}
            onChange={(e) => setExpTitle(e.target.value)}
            placeholder="Expense Title (e.g. DTF Ink Bottle)"
            className="w-full px-3 py-2 border border-zinc-300"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              placeholder="Category"
              className="px-3 py-2 border border-zinc-300"
            />
            <input
              type="number"
              required
              min={1}
              value={expAmount}
              onChange={(e) => setExpAmount(Number(e.target.value))}
              placeholder="Amount NPR"
              className="px-3 py-2 border border-zinc-300 font-mono-num"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="px-3 py-2 border border-zinc-300 font-mono-num"
            />
            <input
              type="text"
              value={expNote}
              onChange={(e) => setExpNote(e.target.value)}
              placeholder="Receipt / Vendor note"
              className="px-3 py-2 border border-zinc-300"
            />
          </div>
          <button type="submit" className="px-4 py-2 bg-zinc-950 text-white font-semibold hover:bg-zinc-800">
            Save Quick Expense
          </button>
        </form>
      </div>

      {/* Unified Daybook / Ledger */}
      <div className="border border-zinc-200 bg-white p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold text-sm text-zinc-950">
            General Daybook &amp; Expense Ledger ({accountingEntries.length + expenses.length})
          </h3>
          <select
            value={daybookFilter}
            onChange={(e) => setDaybookFilter(e.target.value as typeof daybookFilter)}
            className="px-3 py-1.5 border border-zinc-300 bg-white"
          >
            <option value="all">All Entry Types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
            <option value="asset_transfer">Asset Transfer</option>
            <option value="equity">Owner Capital</option>
            <option value="liability">Liability</option>
          </select>
        </div>

        <div className="divide-y divide-zinc-100 max-h-80 overflow-y-auto">
          {accountingEntries
            .filter((e) => daybookFilter === 'all' || e.entryType === daybookFilter)
            .map((e) => (
              <div key={e.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono-num text-zinc-500 mr-2">{e.entryDate}</span>
                  <span className="uppercase font-semibold px-1.5 py-0.5 bg-zinc-100 border border-zinc-200 mr-2">
                    {e.entryType}
                  </span>
                  <span className="font-semibold text-zinc-950">{e.title}</span>
                  <span className="text-zinc-500 ml-2">
                    [{e.account}] · {e.category}
                    {e.counterparty ? ` · ${e.counterparty}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num font-bold text-zinc-950">{formatNpr(e.amountNpr)}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteAccountingEntryAdmin(e.id);
                      onReloadAdmin();
                    }}
                    className="p-1 text-red-600 hover:bg-red-50"
                    aria-label="Delete accounting entry"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

          {(daybookFilter === 'all' || daybookFilter === 'expense') &&
            expenses.map((ex) => (
              <div key={ex.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono-num text-zinc-500 mr-2">{ex.date}</span>
                  <span className="uppercase font-semibold px-1.5 py-0.5 bg-zinc-100 border border-zinc-200 mr-2">
                    expense
                  </span>
                  <span className="font-semibold text-zinc-950">{ex.title}</span>
                  <span className="text-zinc-500 ml-2">
                    [Cash in Hand] · {ex.category}
                    {ex.referenceNote ? ` · ${ex.referenceNote}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num font-bold text-red-600">-{formatNpr(ex.amountNpr)}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteExpenseAdmin(ex.id);
                      onReloadAdmin();
                    }}
                    className="p-1 text-red-600 hover:bg-red-50"
                    aria-label="Delete expense"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

          {accountingEntries.length === 0 && expenses.length === 0 && (
            <p className="py-4 text-zinc-500">No cashbook entries or expenses recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
