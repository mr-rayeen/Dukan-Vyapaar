import React, { useState, useMemo } from 'react';
import { Bill, Expense, Product, ShopSettings } from '../../types';
import { EXPENSE_CATEGORIES } from '../expenses/ExpenseModal';
import {
  calculateBillProfitBreakdown,
  formatPerLadiAmount,
  BillProfitSummary,
} from '../../utils/analyticsLogic';
import {
  TrendingUp,
  ReceiptText,
  Calendar,
  Share2,
  ChevronDown,
  ChevronUp,
  User,
  FileText,
  Boxes,
  Search,
  X,
  ChevronRight,
  Phone,
  Eye,
  Calculator,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

interface ProfitAnalysisSectionProps {
  bills: Bill[];
  products: Product[];
  expenses?: Expense[];
  settings: ShopSettings;
  onOpenExpenseModal?: () => void;
  onViewBill?: (bill: Bill) => void;
  lang: 'hi' | 'en';
}

type RangeOption = 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'last30' | 'custom';

export const ProfitAnalysisSection: React.FC<ProfitAnalysisSectionProps> = ({
  bills,
  products,
  expenses = [],
  settings,
  onOpenExpenseModal,
  onViewBill,
  lang,
}) => {
  // Default to 'today' so Main Screen Today's Profit and Profit Section match immediately
  const [selectedRange, setSelectedRange] = useState<RangeOption>('today');

  // Custom date inputs (YYYY-MM-DD)
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [customStartDate, setCustomStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().split('T')[0];
  });
  const [customEndDate, setCustomEndDate] = useState<string>(todayStr);
  const [showDayBreakdown, setShowDayBreakdown] = useState<boolean>(true);

  // Bill-wise & Customer-wise Profit List states
  const [profitListViewMode, setProfitListViewMode] = useState<'bills' | 'customers'>('bills');
  const [profitSearchQuery, setProfitSearchQuery] = useState<string>('');
  const [selectedBillSummary, setSelectedBillSummary] = useState<BillProfitSummary | null>(null);
  const [expandedCustomerKey, setExpandedCustomerKey] = useState<string | null>(null);

  // Compute start and end dates based on selection
  const { startDate, endDate, daysCount, rangeLabel } = useMemo(() => {
    const now = new Date();
    let start = new Date();
    let end = new Date();
    let label = '';

    if (selectedRange === 'today') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
      label = lang === 'hi' ? 'आज (Today)' : "Today's Profit";
    } else if (selectedRange === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      start = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 0, 0, 0);
      end = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59);
      label = lang === 'hi' ? 'कल (Yesterday)' : "Yesterday's Profit";
    } else if (selectedRange === 'last7') {
      const past = new Date(now);
      past.setDate(past.getDate() - 6);
      start = new Date(past.getFullYear(), past.getMonth(), past.getDate(), 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
      label = lang === 'hi' ? 'पिछले 7 दिन (Last 7 Days)' : 'Last 7 Days';
    } else if (selectedRange === 'thisMonth') {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
      label = lang === 'hi' ? 'इस महीने (This Month)' : 'This Month';
    } else if (selectedRange === 'last30') {
      const past = new Date(now);
      past.setDate(past.getDate() - 29);
      start = new Date(past.getFullYear(), past.getMonth(), past.getDate(), 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
      label = lang === 'hi' ? 'पिछले 30 दिन (Last 30 Days)' : 'Last 30 Days';
    } else {
      // Custom range
      const s = new Date(customStartDate);
      const e = new Date(customEndDate);
      start = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0);
      end = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59);
      label = `${s.toLocaleDateString([], { day: 'numeric', month: 'short' })} - ${e.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
    }

    const diffMs = end.getTime() - start.getTime();
    const count = Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24)));

    return {
      startDate: start,
      endDate: end,
      daysCount: count,
      rangeLabel: label,
    };
  }, [selectedRange, customStartDate, customEndDate, lang]);

  // Product lookup map for purchase rate calculation
  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  // Filter bills & expenses within the chosen range (sorted newest first)
  const rangeBills = useMemo(() => {
    return bills
      .filter((b) => {
        const d = new Date(b.createdAt);
        return d >= startDate && d <= endDate;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [bills, startDate, endDate]);

  const rangeExpenses = useMemo(() => {
    return expenses.filter((e) => {
      const d = new Date(e.date || e.createdAt);
      return d >= startDate && d <= endDate;
    });
  }, [expenses, startDate, endDate]);

  // Compute profit breakdown for every bill in the selected range
  const billProfitSummaries = useMemo(() => {
    return rangeBills.map((b) => calculateBillProfitBreakdown(b, productMap));
  }, [rangeBills, productMap]);

  // Filtered bill profit summaries based on search query
  const filteredBillSummaries = useMemo(() => {
    const q = profitSearchQuery.trim().toLowerCase();
    if (!q) return billProfitSummaries;
    return billProfitSummaries.filter(
      (s) =>
        s.customerName.toLowerCase().includes(q) ||
        s.billNumber.toLowerCase().includes(q) ||
        (s.customerPhone && s.customerPhone.toLowerCase().includes(q)) ||
        s.lines.some((l) => l.title.toLowerCase().includes(q))
    );
  }, [billProfitSummaries, profitSearchQuery]);

  // Customer-wise Profit Aggregation
  const customerProfitList = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        customerName: string;
        customerPhone?: string;
        billsCount: number;
        totalLadi: number;
        totalSale: number;
        totalBuyCost: number;
        totalProfit: number;
        bills: BillProfitSummary[];
      }
    >();

    filteredBillSummaries.forEach((summary) => {
      const key = (summary.customerName || 'Cash Customer').trim().toLowerCase();
      const existing = map.get(key) || {
        key,
        customerName: summary.customerName || 'Cash Customer',
        customerPhone: summary.customerPhone,
        billsCount: 0,
        totalLadi: 0,
        totalSale: 0,
        totalBuyCost: 0,
        totalProfit: 0,
        bills: [],
      };
      existing.billsCount += 1;
      existing.totalLadi += summary.totalLadiSold;
      existing.totalSale += summary.totalSaleAmount;
      existing.totalBuyCost += summary.totalBuyCost;
      existing.totalProfit += summary.totalProfit;
      if (!existing.customerPhone && summary.customerPhone) {
        existing.customerPhone = summary.customerPhone;
      }
      existing.bills.push(summary);
      map.set(key, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.totalProfit - a.totalProfit);
  }, [filteredBillSummaries]);

  // Comprehensive financial aggregations using unified calculateBillProfitBreakdown
  const {
    totalRevenue,
    totalCOGS,
    grossProfit,
    grossMarginPercent,
    totalExpenses,
    netProfit,
    netMarginPercent,
    estimatedDailyNetProfit,
    estimatedDailyRevenue,
    estimatedDailyExpenses,
    cashAndUpiReceived,
    pendingUdharInRange,
  } = useMemo(() => {
    let rev = 0;
    let cogs = 0;
    let gross = 0;
    let pendingUdhar = 0;
    let received = 0;

    rangeBills.forEach((b, idx) => {
      const summary = billProfitSummaries[idx] || calculateBillProfitBreakdown(b, productMap);
      rev += summary.totalSaleAmount;
      cogs += summary.totalBuyCost;
      gross += summary.totalProfit;

      if (b.paymentMethod === 'udhar') {
        const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
        const rem = Math.max(0, b.totalAmount - paid);
        pendingUdhar += rem;
        received += paid;
      } else {
        received += b.totalAmount;
      }
    });

    const exp = rangeExpenses.reduce((acc, curr) => acc + curr.amount, 0);
    const grossMarg = rev > 0 ? (gross / rev) * 100 : 0;
    const net = gross - exp;
    const netMarg = rev > 0 ? (net / rev) * 100 : 0;

    const dailyNet = net / daysCount;
    const dailyRev = rev / daysCount;
    const dailyExp = exp / daysCount;

    return {
      totalRevenue: rev,
      totalCOGS: cogs,
      grossProfit: gross,
      grossMarginPercent: grossMarg,
      totalExpenses: exp,
      netProfit: net,
      netMarginPercent: netMarg,
      estimatedDailyNetProfit: dailyNet,
      estimatedDailyRevenue: dailyRev,
      estimatedDailyExpenses: dailyExp,
      cashAndUpiReceived: received,
      pendingUdharInRange: pendingUdhar,
    };
  }, [rangeBills, billProfitSummaries, rangeExpenses, productMap, daysCount]);

  // Day-by-Day data for Recharts chart & Table
  const dailyChartData = useMemo(() => {
    const map = new Map<
      string,
      {
        dateKey: string;
        label: string;
        revenue: number;
        cogs: number;
        expenses: number;
        netProfit: number;
        billsCount: number;
      }
    >();

    const toLocalYMD = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const cur = new Date(startDate);
    const end = new Date(endDate);
    while (cur <= end) {
      const dateKey = toLocalYMD(cur);
      const label = cur.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      map.set(dateKey, {
        dateKey,
        label,
        revenue: 0,
        cogs: 0,
        expenses: 0,
        netProfit: 0,
        billsCount: 0,
      });
      cur.setDate(cur.getDate() + 1);
    }

    rangeBills.forEach((b, idx) => {
      const dKey = toLocalYMD(new Date(b.createdAt));
      const entry = map.get(dKey);
      if (entry) {
        const summary = billProfitSummaries[idx] || calculateBillProfitBreakdown(b, productMap);
        entry.revenue += summary.totalSaleAmount;
        entry.cogs += summary.totalBuyCost;
        entry.billsCount += 1;
      }
    });

    rangeExpenses.forEach((e) => {
      const dKey = toLocalYMD(new Date(e.date || e.createdAt));
      const entry = map.get(dKey);
      if (entry) {
        entry.expenses += e.amount;
      }
    });

    map.forEach((entry) => {
      entry.netProfit = entry.revenue - entry.cogs - entry.expenses;
    });

    return Array.from(map.values());
  }, [startDate, endDate, rangeBills, billProfitSummaries, rangeExpenses, productMap]);

  // Expenses category breakdown for the range
  const categoryExpenses = useMemo(() => {
    return EXPENSE_CATEGORIES.map((cat) => {
      const total = rangeExpenses
        .filter((e) => e.category === cat.key)
        .reduce((acc, curr) => acc + curr.amount, 0);
      const percentage = totalExpenses > 0 ? (total / totalExpenses) * 100 : 0;
      return {
        ...cat,
        total,
        percentage,
      };
    }).filter((c) => c.total > 0);
  }, [rangeExpenses, totalExpenses]);

  // WhatsApp Share Function
  const handleShareReport = () => {
    const isProfit = netProfit >= 0;
    const msg = `📊 *PROFIT ANALYSIS REPORT*
🏪 *${settings.shopName || 'Retail Store'}*
📅 *Period:* ${rangeLabel} (${daysCount} ${daysCount === 1 ? 'day' : 'days'})
--------------------------------
💰 *Total Revenue (बिक्री):* ₹${totalRevenue.toLocaleString('en-IN')}
📦 *Cost of Goods (लागत):* ₹${Math.round(totalCOGS).toLocaleString('en-IN')}
📈 *Gross Profit (सकल लाभ):* ₹${Math.round(grossProfit).toLocaleString('en-IN')} (${grossMarginPercent.toFixed(1)}%)
🧾 *Shop Expenses (दुकान खर्च):* ₹${totalExpenses.toLocaleString('en-IN')}
--------------------------------
${isProfit ? '✨ *ESTIMATED NET PROFIT:*' : '⚠️ *NET LOSS:*'} ₹${Math.round(netProfit).toLocaleString('en-IN')}
⚡ *Daily Net Profit (प्रतिदिन):* ₹${Math.round(estimatedDailyNetProfit).toLocaleString('en-IN')} / दिन
📊 *Net Profit Margin:* ${netMarginPercent.toFixed(1)}%
--------------------------------
💳 *Received (Cash/UPI):* ₹${cashAndUpiReceived.toLocaleString('en-IN')}
⏳ *Pending Udhar:* ₹${pendingUdharInRange.toLocaleString('en-IN')}

_Generated via Store POS & Inventory_`;

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="space-y-3 animate-in fade-in duration-200">
      {/* 1. Date Range Filter Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wide flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{lang === 'hi' ? 'अवधि चुनें (Select Period)' : 'Date Range Filter'}</span>
          </span>
          <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full">
            {rangeLabel} ({daysCount} {daysCount === 1 ? (lang === 'hi' ? 'दिन' : 'day') : (lang === 'hi' ? 'दिन' : 'days')})
          </span>
        </div>

        {/* Quick Range Selector Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setSelectedRange('today')}
            className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap shrink-0 transition active:scale-95 ${
              selectedRange === 'today'
                ? 'bg-emerald-600 text-white shadow-xs font-black'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {lang === 'hi' ? 'आज (Today)' : 'Today'}
          </button>

          <button
            type="button"
            onClick={() => setSelectedRange('yesterday')}
            className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap shrink-0 transition active:scale-95 ${
              selectedRange === 'yesterday'
                ? 'bg-emerald-600 text-white shadow-xs font-black'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {lang === 'hi' ? 'कल (Yesterday)' : 'Yesterday'}
          </button>

          <button
            type="button"
            onClick={() => setSelectedRange('last7')}
            className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap shrink-0 transition active:scale-95 ${
              selectedRange === 'last7'
                ? 'bg-emerald-600 text-white shadow-xs font-black'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {lang === 'hi' ? 'पिछले 7 दिन' : 'Last 7 Days'}
          </button>

          <button
            type="button"
            onClick={() => setSelectedRange('thisMonth')}
            className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap shrink-0 transition active:scale-95 ${
              selectedRange === 'thisMonth'
                ? 'bg-emerald-600 text-white shadow-xs font-black'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {lang === 'hi' ? 'इस महीने' : 'This Month'}
          </button>

          <button
            type="button"
            onClick={() => setSelectedRange('last30')}
            className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap shrink-0 transition active:scale-95 ${
              selectedRange === 'last30'
                ? 'bg-emerald-600 text-white shadow-xs font-black'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {lang === 'hi' ? 'पिछले 30 दिन' : 'Last 30 Days'}
          </button>

          <button
            type="button"
            onClick={() => setSelectedRange('custom')}
            className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap shrink-0 transition active:scale-95 ${
              selectedRange === 'custom'
                ? 'bg-emerald-600 text-white shadow-xs font-black'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {lang === 'hi' ? 'कस्टम तारीख' : 'Custom'}
          </button>
        </div>

        {/* Custom Date Pickers */}
        {selectedRange === 'custom' && (
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 animate-in fade-in">
            <div>
              <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                {lang === 'hi' ? 'शुरुआती तारीख (From)' : 'Start Date'}
              </label>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                {lang === 'hi' ? 'अंतिम तारीख (To)' : 'End Date'}
              </label>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* 2. Hero Net Profit Banner */}
      <div
        className={`rounded-3xl p-4 text-white shadow-md relative overflow-hidden transition-all ${
          netProfit >= 0
            ? 'bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-900'
            : 'bg-gradient-to-br from-rose-800 via-rose-900 to-slate-900'
        }`}
      >
        <div className="relative z-10 space-y-3">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-200">
                  {lang === 'hi' ? 'अनुमानित शुद्ध लाभ (Estimated Net Profit)' : 'Estimated Net Profit'}
                </span>
                <span className="text-[10px] font-bold bg-white/20 px-2 py-0.2 rounded-full">
                  {daysCount} {daysCount === 1 ? 'day' : 'days'}
                </span>
              </div>
              <h2 className="text-3xl font-black mt-1 tracking-tight text-white">
                ₹{Math.round(netProfit).toLocaleString('en-IN')}
              </h2>
              <div className="text-xs text-emerald-100 font-semibold mt-0.5 flex items-center gap-2">
                <span>
                  {netProfit >= 0 ? '+' : ''}{netMarginPercent.toFixed(1)}% {lang === 'hi' ? 'शुद्ध मार्जिन' : 'Net Margin'}
                </span>
                <span>•</span>
                <span>{rangeBills.length} {lang === 'hi' ? 'बिक्री बिल' : 'bills'}</span>
              </div>
            </div>

            {/* Daily Net Profit Callout Card */}
            <div className="bg-black/25 backdrop-blur-xs border border-white/15 rounded-2xl p-2.5 text-right shrink-0">
              <span className="text-[10px] font-bold text-emerald-200 block uppercase">
                {lang === 'hi' ? 'प्रतिदिन शुद्ध लाभ' : 'Estimated Net Daily'}
              </span>
              <span className="text-lg font-black text-white mt-0.5 block">
                ₹{Math.round(estimatedDailyNetProfit).toLocaleString('en-IN')}
              </span>
              <span className="text-[9px] text-emerald-100 block font-medium">
                {lang === 'hi' ? 'प्रतिदिन औसत' : 'Daily Average'}
              </span>
            </div>
          </div>

          {/* Formula calculation visualization strip */}
          <div className="bg-black/30 backdrop-blur-xs rounded-2xl p-2.5 border border-white/10 text-[11px] font-bold flex items-center justify-between flex-wrap gap-1">
            <div className="flex items-center gap-1 text-emerald-300">
              <span>Sale:</span>
              <span className="text-white">₹{totalRevenue.toLocaleString('en-IN')}</span>
            </div>
            <span className="text-white/60">−</span>
            <div className="flex items-center gap-1 text-blue-300">
              <span>Buy Cost:</span>
              <span className="text-white">₹{Math.round(totalCOGS).toLocaleString('en-IN')}</span>
            </div>
            <span className="text-white/60">−</span>
            <div className="flex items-center gap-1 text-rose-300">
              <span>Exp:</span>
              <span className="text-white">₹{totalExpenses.toLocaleString('en-IN')}</span>
            </div>
            <span className="text-white/60">=</span>
            <div className="flex items-center gap-1 text-amber-300">
              <span>Net:</span>
              <span className="text-white">₹{Math.round(netProfit).toLocaleString('en-IN')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Financial Metrics 4-Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Total Revenue */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
            {lang === 'hi' ? 'कुल बिक्री (Total Revenue)' : 'Total Revenue'}
          </span>
          <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
            ₹{totalRevenue.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium flex items-center justify-between">
            <span>{rangeBills.length} {lang === 'hi' ? 'बिल कटे' : 'bills'}</span>
            <span className="text-emerald-600 font-bold">₹{Math.round(estimatedDailyRevenue)}/day</span>
          </div>
        </div>

        {/* Total Cost of Goods */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
            {lang === 'hi' ? 'माल खरीद लागत (Buy Cost)' : 'Cost of Goods Sold'}
          </span>
          <div className="text-lg font-black text-blue-700 dark:text-blue-400 mt-1">
            ₹{Math.round(totalCOGS).toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
            {totalRevenue > 0 ? ((totalCOGS / totalRevenue) * 100).toFixed(1) : 0}% of revenue
          </div>
        </div>

        {/* Gross Profit Margin */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
            {lang === 'hi' ? 'सकल मुनाफ़ा (Gross Profit)' : 'Gross Profit'}
          </span>
          <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">
            ₹{Math.round(grossProfit).toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium flex items-center justify-between">
            <span>{grossMarginPercent.toFixed(1)}% Margin</span>
            <span className="text-slate-400">Custom Sale − Buy</span>
          </div>
        </div>

        {/* Total Expenses */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
              {lang === 'hi' ? 'कुल दुकान खर्च (Expenses)' : 'Shop Expenses'}
            </span>
            {onOpenExpenseModal && (
              <button
                type="button"
                onClick={onOpenExpenseModal}
                className="text-[10px] font-bold text-rose-600 dark:text-rose-400 hover:underline"
              >
                + {lang === 'hi' ? 'जोड़ें' : 'Add'}
              </button>
            )}
          </div>
          <div className="text-lg font-black text-rose-600 dark:text-rose-400 mt-1">
            ₹{totalExpenses.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium flex items-center justify-between">
            <span>{rangeExpenses.length} {lang === 'hi' ? 'खर्च' : 'entries'}</span>
            <span className="text-rose-600 font-bold">₹{Math.round(estimatedDailyExpenses)}/day</span>
          </div>
        </div>
      </div>

      {/* 4. BILL-WISE & CUSTOMER-WISE PROFIT LIST (Click any bill for complete per-ladi & item profit breakdown) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-2xs space-y-3">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h3 className="font-extrabold text-xs text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                {lang === 'hi'
                  ? 'बिल एवं ग्राहक अनुसार मुनाफ़ा (Bill & Customer Profit List)'
                  : 'Bill-wise & Customer Profit List'}
              </span>
            </h3>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'hi'
                ? 'किस बिल और किस ग्राहक से कितना मुनाफ़ा हुआ — पूरी डिटेल देखने के लिए किसी भी बिल पर क्लिक करें'
                : 'Tap any bill below to open full per-ladi sell price, buy cost, and profit breakdown'}
            </p>
          </div>

          {/* Toggle: Bill-wise vs Customer-wise */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[10px] font-extrabold shrink-0">
            <button
              type="button"
              onClick={() => setProfitListViewMode('bills')}
              className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition ${
                profitListViewMode === 'bills'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <FileText className="w-3 h-3" />
              <span>{lang === 'hi' ? 'बिल सूची' : 'By Bill'} ({filteredBillSummaries.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setProfitListViewMode('customers')}
              className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition ${
                profitListViewMode === 'customers'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Users className="w-3 h-3" />
              <span>{lang === 'hi' ? 'ग्राहक अनुसार' : 'By Customer'} ({customerProfitList.length})</span>
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={profitSearchQuery}
            onChange={(e) => setProfitSearchQuery(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'ग्राहक का नाम, बिल नंबर (#INV...) या आइटम खोजें...'
                : 'Search customer name, bill number, or item...'
            }
            className="w-full pl-8 pr-8 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
          />
          {profitSearchQuery && (
            <button
              type="button"
              onClick={() => setProfitSearchQuery('')}
              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Empty State */}
        {filteredBillSummaries.length === 0 ? (
          <div className="py-8 text-center bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 space-y-2">
            <Calculator className="w-7 h-7 text-slate-400 mx-auto opacity-60" />
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {lang === 'hi'
                ? 'इस अवधि में कोई बिल नहीं मिला।'
                : 'No bills found in this selected period.'}
            </p>
            {selectedRange === 'today' && bills.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedRange('last7')}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-extrabold shadow-xs hover:bg-emerald-700 transition"
              >
                {lang === 'hi' ? 'पिछले 7 दिन के बिल देखें' : 'View Last 7 Days Bills'}
              </button>
            )}
          </div>
        ) : profitListViewMode === 'bills' ? (
          /* BILL-WISE PROFIT LIST */
          <div className="space-y-2 max-h-[480px] overflow-y-auto pr-0.5">
            {filteredBillSummaries.map((summary) => {
              const isPos = summary.totalProfit >= 0;
              const dateObj = new Date(summary.createdAt);
              const dateFormatted = dateObj.toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
              });
              const timeFormatted = dateObj.toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={summary.billId}
                  onClick={() => setSelectedBillSummary(summary)}
                  className="p-3 bg-slate-50 hover:bg-emerald-50/50 dark:bg-slate-800/70 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:border-emerald-400 dark:hover:border-emerald-500/70 rounded-2xl cursor-pointer transition active:scale-[0.99] space-y-2 shadow-2xs"
                >
                  {/* Top Row: Customer Name & Bill Profit */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <User className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="font-black text-sm text-slate-900 dark:text-white truncate">
                          {summary.customerName}
                        </span>
                        <span
                          className={`text-[9px] font-black uppercase px-1.5 py-0.2 rounded ${
                            summary.paymentMethod === 'cash'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : summary.paymentMethod === 'upi'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                        >
                          {summary.paymentMethod}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap">
                        <span className="text-slate-700 dark:text-slate-300 font-extrabold">
                          #{summary.billNumber}
                        </span>
                        <span>•</span>
                        <span>
                          {dateFormatted}, {timeFormatted}
                        </span>
                        <span>•</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-extrabold">
                          {summary.totalBoxesSold > 0 ? `${summary.totalBoxesSold} Box • ` : ''}
                          {summary.totalLadiSold} Ladi
                        </span>
                        {summary.totalFreeLadi > 0 && (
                          <>
                            <span>•</span>
                            <span className="text-rose-600 dark:text-rose-400 font-extrabold bg-rose-50 dark:bg-rose-950/60 px-1.5 py-0.2 rounded">
                              +{summary.totalFreeLadi} Free Ladi (−₹{Math.round(summary.totalFreeLadiBuyCost)} Buy)
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Right Profit Badge */}
                    <div className="text-right shrink-0">
                      <div
                        className={`text-base font-black ${
                          isPos
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isPos ? '+' : ''}₹{Math.round(summary.totalProfit).toLocaleString('en-IN')}
                      </div>
                      <span className="text-[9px] font-extrabold text-slate-500 dark:text-slate-400 block">
                        {lang === 'hi' ? 'मुनाफ़ा' : 'Profit'} ({summary.marginPercent.toFixed(1)}%)
                      </span>
                    </div>
                  </div>

                  {/* Middle Financial Strip: Sale, Buy Cost & Per-Ladi Breakdown */}
                  <div className="grid grid-cols-3 gap-1.5 bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/70 rounded-xl p-2 text-[10px]">
                    <div>
                      <span className="text-slate-400 font-bold block">
                        {lang === 'hi' ? 'कुल बिक्री (Sale)' : 'Bill Sale'}
                      </span>
                      <span className="font-black text-slate-900 dark:text-white text-xs">
                        ₹{Math.round(summary.totalSaleAmount).toLocaleString('en-IN')}
                      </span>
                      {summary.totalLadiSold > 0 && (
                        <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold block">
                          ₹{formatPerLadiAmount(summary.avgSellPricePerLadi)}/Ladi
                        </span>
                      )}
                    </div>

                    <div>
                      <span className="text-slate-400 font-bold block">
                        {lang === 'hi' ? 'खरीद लागत (Buy)' : 'Buy Cost'}
                      </span>
                      <span className="font-black text-blue-700 dark:text-blue-400 text-xs">
                        ₹{Math.round(summary.totalBuyCost).toLocaleString('en-IN')}
                      </span>
                      {summary.totalLadiSold > 0 && (
                        <span className="text-[9px] text-blue-600 dark:text-blue-400 font-bold block">
                          ₹{formatPerLadiAmount(summary.avgBuyPricePerLadi)}/Ladi
                        </span>
                      )}
                    </div>

                    <div className="text-right">
                      <span className="text-slate-400 font-bold block">
                        {lang === 'hi' ? 'प्रति लड़ी बचत' : 'Profit / Ladi'}
                      </span>
                      <span
                        className={`font-black text-xs ${
                          summary.avgProfitPerLadi >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {summary.avgProfitPerLadi >= 0 ? '+' : ''}₹
                        {formatPerLadiAmount(summary.avgProfitPerLadi)}/Ladi
                      </span>
                      <span className="text-[9px] text-slate-400 font-bold block">
                        {summary.totalLadiSold} Ladi × ₹{formatPerLadiAmount(summary.avgProfitPerLadi)}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Row: Line Preview + Click Prompt */}
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px]">
                    <span className="text-slate-600 dark:text-slate-300 font-semibold truncate">
                      {summary.lines.map((l) => `${l.title} (${l.totalLadiQty} Ladi)`).join(' • ')}
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-black shrink-0 flex items-center gap-0.5">
                      <span>{lang === 'hi' ? 'पूरी डिटेल' : 'Details'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* CUSTOMER-WISE PROFIT LIST */
          <div className="space-y-2 max-h-[480px] overflow-y-auto pr-0.5">
            {customerProfitList.map((cust) => {
              const isExpanded = expandedCustomerKey === cust.key;
              const custMargin = cust.totalSale > 0 ? (cust.totalProfit / cust.totalSale) * 100 : 0;
              return (
                <div
                  key={cust.key}
                  className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCustomerKey(isExpanded ? null : cust.key)
                    }
                    className="w-full p-3 text-left flex items-center justify-between gap-2 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="font-black text-sm text-slate-900 dark:text-white truncate">
                          {cust.customerName}
                        </span>
                      </div>
                      <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{cust.billsCount} {lang === 'hi' ? 'बिल' : 'Bills'}</span>
                        <span>•</span>
                        <span>{cust.totalLadi} Ladi</span>
                        <span>•</span>
                        <span>Sale: ₹{Math.round(cust.totalSale).toLocaleString('en-IN')}</span>
                        <span>•</span>
                        <span>Buy: ₹{Math.round(cust.totalBuyCost).toLocaleString('en-IN')}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div
                          className={`text-sm font-black ${
                            cust.totalProfit >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {cust.totalProfit >= 0 ? '+' : ''}₹{Math.round(cust.totalProfit).toLocaleString('en-IN')}
                        </div>
                        <span className="text-[9px] font-bold text-slate-400 block">
                          {custMargin.toFixed(1)}% Margin
                        </span>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="p-2.5 pt-1 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1.5 bg-white dark:bg-slate-900/50">
                      {cust.bills.map((bSum) => (
                        <div
                          key={bSum.billId}
                          onClick={() => setSelectedBillSummary(bSum)}
                          className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50/60 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2 cursor-pointer transition"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>#{bSum.billNumber}</span>
                              <span className="text-[10px] font-semibold text-slate-400">
                                {new Date(bSum.createdAt).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                })}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                              {bSum.totalLadiSold} Ladi • Sale: ₹{Math.round(bSum.totalSaleAmount)} • Buy: ₹{Math.round(bSum.totalBuyCost)}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`text-xs font-black ${
                                bSum.totalProfit >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {bSum.totalProfit >= 0 ? '+' : ''}₹{Math.round(bSum.totalProfit).toLocaleString('en-IN')}
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-emerald-600" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Daily Revenue vs Expenses & Net Profit Trend Chart */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-extrabold text-xs text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {lang === 'hi'
                  ? 'दैनिक बिक्री, खर्च व नेट मुनाफ़ा ट्रेंड'
                  : 'Revenue vs Expenses & Net Profit'}
              </span>
            </h3>
            <p className="text-[10px] text-slate-400 mt-0.5">
              {lang === 'hi'
                ? 'प्रतिदिन का शुद्ध लाभ (Bars = Revenue & Expenses, Line = Net Profit)'
                : 'Daily estimated net profit over the selected period'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleShareReport}
            className="px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-[11px] font-extrabold rounded-xl transition flex items-center gap-1 shrink-0"
            title="Share Statement"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'शेयर' : 'Share'}</span>
          </button>
        </div>

        {/* Recharts Composed Chart */}
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={dailyChartData}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.5} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 9, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 9, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const data = payload[0].payload;
                    return (
                      <div className="bg-slate-900 text-white p-2.5 rounded-xl text-xs shadow-xl border border-slate-700 space-y-1">
                        <div className="font-extrabold border-b border-slate-700 pb-1 text-[11px] text-slate-300">
                          {data.label} ({data.dateKey})
                        </div>
                        <div className="flex justify-between gap-4 text-emerald-400 font-bold">
                          <span>Revenue:</span>
                          <span>₹{data.revenue.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between gap-4 text-blue-300">
                          <span>Goods Cost:</span>
                          <span>₹{Math.round(data.cogs).toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between gap-4 text-rose-400 font-bold">
                          <span>Expenses:</span>
                          <span>₹{data.expenses.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex justify-between gap-4 text-teal-300 font-black border-t border-slate-700 pt-1">
                          <span>Net Profit:</span>
                          <span>₹{Math.round(data.netProfit).toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Legend
                verticalAlign="top"
                align="right"
                wrapperStyle={{ paddingBottom: '8px', fontSize: '10px' }}
                iconType="circle"
              />
              <Bar dataKey="revenue" name="Revenue" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={24} />
              <Bar dataKey="expenses" name="Expenses" fill="#f43f5e" radius={[4, 4, 0, 0]} maxBarSize={24} />
              <Line
                type="monotone"
                dataKey="netProfit"
                name="Net Profit"
                stroke="#0d9488"
                strokeWidth={2.5}
                dot={{ r: 3, fill: '#0d9488' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 6. Expense Categories Breakdown for this Period */}
      {categoryExpenses.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold text-xs text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-1.5">
              <ReceiptText className="w-3.5 h-3.5 text-rose-600" />
              <span>{lang === 'hi' ? 'इस अवधि के दुकान खर्च (Expenses Breakdown)' : 'Expenses in Selected Period'}</span>
            </h3>
            <span className="text-[10px] font-bold text-slate-400">
              ₹{totalExpenses.toLocaleString('en-IN')} Total
            </span>
          </div>

          <div className="space-y-2">
            {categoryExpenses.map((cat) => {
              const Icon = cat.icon;
              return (
                <div key={cat.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <div className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${cat.color}`}>
                        <Icon className="w-3 h-3" />
                      </div>
                      <span>{lang === 'hi' ? cat.labelHi : cat.labelEn}</span>
                    </div>
                    <span>₹{cat.total.toLocaleString('en-IN')} ({cat.percentage.toFixed(0)}%)</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-rose-500 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(5, cat.percentage))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 7. Day-by-Day Detailed Profit Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-2xs space-y-3">
        <button
          type="button"
          onClick={() => setShowDayBreakdown(!showDayBreakdown)}
          className="w-full flex items-center justify-between text-left"
        >
          <div>
            <h3 className="font-extrabold text-xs text-slate-900 dark:text-white uppercase tracking-wide">
              {lang === 'hi' ? 'प्रतिदिन का विस्तृत हिसाब (Daily Breakdown Table)' : 'Daily Profit & Loss Ledger'}
            </h3>
            <p className="text-[10px] text-slate-400 mt-0.5">
              {lang === 'hi'
                ? 'तारीख अनुसार बिक्री, दुकान खर्च व शुद्ध बचत'
                : 'Date-wise revenue, expenses, and net profit ledger'}
            </p>
          </div>
          <div className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            {showDayBreakdown ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {showDayBreakdown && (
          <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
            {dailyChartData.length === 0 ? (
              <p className="text-center py-4 text-xs text-slate-400">
                {lang === 'hi' ? 'इस अवधि में कोई बिक्री या खर्च नहीं हुआ।' : 'No activity in this period.'}
              </p>
            ) : (
              [...dailyChartData].reverse().map((day) => {
                const dayMargin = day.revenue > 0 ? (day.netProfit / day.revenue) * 100 : 0;
                return (
                  <div
                    key={day.dateKey}
                    className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-black text-slate-900 dark:text-white">
                        {day.label}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                        <span className="whitespace-nowrap">{day.billsCount} bills</span>
                        <span>•</span>
                        <span className="text-emerald-600 font-bold whitespace-nowrap">Sale: ₹{day.revenue}</span>
                        <span>•</span>
                        <span className="text-blue-500 font-bold whitespace-nowrap">Buy: ₹{Math.round(day.cogs)}</span>
                        <span>•</span>
                        <span className="text-rose-600 font-bold whitespace-nowrap">Exp: ₹{day.expenses}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-black text-sm ${
                          day.netProfit >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {day.netProfit >= 0 ? '+' : ''}₹{Math.round(day.netProfit).toLocaleString('en-IN')}
                      </div>
                      <span className="text-[9px] font-bold text-slate-400 block">
                        {dayMargin.toFixed(0)}% Margin
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* 8. Footer Sharing Button */}
      <button
        type="button"
        onClick={handleShareReport}
        className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-black text-xs rounded-2xl shadow-md active:scale-98 transition flex items-center justify-center gap-2"
      >
        <Share2 className="w-4 h-4" />
        <span>
          {lang === 'hi'
            ? `व्हाट्सएप पर शेयर करें (${rangeLabel} का लाभ रिपोर्ट)`
            : `Share ${rangeLabel} Profit Analysis on WhatsApp`}
        </span>
      </button>

      {/* 9. DETAILED BILL PROFIT BREAKDOWN MODAL (Opens when clicking any bill in the list) */}
      {selectedBillSummary && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
          onClick={() => setSelectedBillSummary(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-lg max-h-[90vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 text-white px-4 py-3.5 flex items-start justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-white/15 px-2 py-0.5 rounded-full text-emerald-200">
                    #{selectedBillSummary.billNumber}
                  </span>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/30 text-white">
                    {selectedBillSummary.paymentMethod}
                  </span>
                  <span className="text-[10px] text-emerald-100 font-semibold">
                    {new Date(selectedBillSummary.createdAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                <h3 className="text-base font-black mt-1 flex items-center gap-1.5 truncate">
                  <User className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span className="truncate">{selectedBillSummary.customerName}</span>
                </h3>
                {selectedBillSummary.customerPhone && (
                  <p className="text-[11px] text-emerald-200 flex items-center gap-1 mt-0.5">
                    <Phone className="w-3 h-3" />
                    <span>{selectedBillSummary.customerPhone}</span>
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedBillSummary(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-4 overflow-y-auto space-y-3 flex-1">
              {/* Top Bill Profit Summary Hero Box */}
              <div className="bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase text-emerald-800 dark:text-emerald-300 block">
                      {lang === 'hi' ? 'इस बिल से कुल मुनाफ़ा (Total Bill Profit)' : 'Total Profit from This Bill'}
                    </span>
                    <div
                      className={`text-2xl font-black mt-0.5 ${
                        selectedBillSummary.totalProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {selectedBillSummary.totalProfit >= 0 ? '+' : ''}₹
                      {Math.round(selectedBillSummary.totalProfit).toLocaleString('en-IN')}
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                      {lang === 'hi' ? 'मार्जिन (Margin)' : 'Profit Margin'}
                    </span>
                    <span className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                      {selectedBillSummary.marginPercent.toFixed(1)}%
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                      {selectedBillSummary.totalLadiSold} Ladi Sold
                    </span>
                  </div>
                </div>

                {/* 3-Box Summary: Sale vs Buy Cost vs Per-Ladi Profit */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-emerald-200/70 dark:border-emerald-900/60">
                    <span className="text-[9px] font-bold text-slate-400 uppercase block">
                      {lang === 'hi' ? 'बिक्री (Custom/Sale)' : 'Sale Amount'}
                    </span>
                    <span className="text-xs font-black text-slate-900 dark:text-white block mt-0.5">
                      ₹{Math.round(selectedBillSummary.totalSaleAmount).toLocaleString('en-IN')}
                    </span>
                    <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 block">
                      ₹{formatPerLadiAmount(selectedBillSummary.avgSellPricePerLadi)}/Ladi
                    </span>
                  </div>

                  <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-blue-200/70 dark:border-blue-900/60">
                    <span className="text-[9px] font-bold text-slate-400 uppercase block">
                      {lang === 'hi' ? 'खरीद (Buy Cost)' : 'Buy Cost'}
                    </span>
                    <span className="text-xs font-black text-blue-700 dark:text-blue-400 block mt-0.5">
                      ₹{Math.round(selectedBillSummary.totalBuyCost).toLocaleString('en-IN')}
                    </span>
                    <span className="text-[9px] font-bold text-blue-600 dark:text-blue-400 block">
                      ₹{formatPerLadiAmount(selectedBillSummary.avgBuyPricePerLadi)}/Ladi
                    </span>
                  </div>

                  <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-emerald-200/70 dark:border-emerald-900/60">
                    <span className="text-[9px] font-bold text-slate-400 uppercase block">
                      {lang === 'hi' ? 'मुनाफ़ा / लड़ी' : 'Profit / Ladi'}
                    </span>
                    <span
                      className={`text-xs font-black block mt-0.5 ${
                        selectedBillSummary.avgProfitPerLadi >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {selectedBillSummary.avgProfitPerLadi >= 0 ? '+' : ''}₹
                      {formatPerLadiAmount(selectedBillSummary.avgProfitPerLadi)}
                    </span>
                    <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 block">
                      {formatPerLadiAmount(selectedBillSummary.avgSellPricePerLadi)} −{' '}
                      {formatPerLadiAmount(selectedBillSummary.avgBuyPricePerLadi)}
                    </span>
                  </div>
                </div>

                {/* Free Scheme Ladi / Free Pouch Buy Cost Deduction Summary Banner */}
                {(selectedBillSummary.totalFreeLadi > 0 || selectedBillSummary.totalFreePouch > 0) && (
                  <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/80 rounded-xl p-2.5 text-[11px] space-y-1">
                    <div className="flex items-center justify-between text-slate-700 dark:text-slate-300 font-bold">
                      <span>
                        {lang === 'hi'
                          ? `बिक्री आइटम्स का मुनाफ़ा (${selectedBillSummary.totalLadiSold} Ladi):`
                          : `Billed Items Profit (${selectedBillSummary.totalLadiSold} Ladi):`}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-black">
                        +₹{formatPerLadiAmount(selectedBillSummary.profitBeforeFreeLadi)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-rose-700 dark:text-rose-300 font-extrabold">
                      <span>
                        {lang === 'hi'
                          ? `फ्री स्कीम खरीद लागत घटाई (${[
                              selectedBillSummary.totalFreeLadi > 0
                                ? `+${selectedBillSummary.totalFreeLadi} Free Ladi`
                                : '',
                              selectedBillSummary.totalFreePouch > 0
                                ? `+${selectedBillSummary.totalFreePouch} Free Pouch`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' + ')}):`
                          : `Free Scheme Buy Cost Deducted (${[
                              selectedBillSummary.totalFreeLadi > 0
                                ? `+${selectedBillSummary.totalFreeLadi} Free Ladi`
                                : '',
                              selectedBillSummary.totalFreePouch > 0
                                ? `+${selectedBillSummary.totalFreePouch} Free Pouch`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' + ')}):`}
                      </span>
                      <span className="font-black">
                        −₹{formatPerLadiAmount(selectedBillSummary.totalFreeLadiBuyCost)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-rose-200/70 dark:border-rose-800/70 font-black text-xs">
                      <span className="text-slate-900 dark:text-white">
                        {lang === 'hi' ? 'शुद्ध बिल मुनाफ़ा (Final Net Bill Profit):' : 'Final Net Bill Profit:'}
                      </span>
                      <span
                        className={
                          selectedBillSummary.totalProfit >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        ₹{formatPerLadiAmount(selectedBillSummary.profitBeforeFreeLadi)} − ₹
                        {formatPerLadiAmount(selectedBillSummary.totalFreeLadiBuyCost)} ={' '}
                        {selectedBillSummary.totalProfit >= 0 ? '+' : ''}₹
                        {formatPerLadiAmount(selectedBillSummary.totalProfit)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Line-by-Line (Mix Box / Pack & Single Ladi) Detailed Breakdown */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-black uppercase tracking-wide text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Boxes className="w-3.5 h-3.5 text-emerald-600" />
                  <span>
                    {lang === 'hi'
                      ? 'पैक / बॉक्स और आइटम अनुसार मुनाफ़ा हिसाब'
                      : 'Pack / Box & Item-wise Profit Calculation'}
                  </span>
                </h4>

                {selectedBillSummary.lines.map((line) => (
                  <div
                    key={line.id}
                    className={`border rounded-2xl p-3 space-y-2.5 ${
                      line.isFreeSchemeLine
                        ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70'
                        : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {/* Line Title & Total Profit */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-xs text-slate-900 dark:text-white">
                            {line.title}
                          </span>
                          {line.isFreeSchemeLine && (
                            <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                              {line.isFreePouchLine
                                ? 'FREE POUCH BUY DEDUCTED'
                                : 'FREE LADI BUY DEDUCTED'}
                            </span>
                          )}
                          {line.isMixBox && (
                            <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                              MIX BOX / PACK
                            </span>
                          )}
                          {line.isCustomPrice && (
                            <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                              CUSTOM PRICE
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                          {line.qtyText}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-sm font-black ${
                            line.totalProfit >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {line.totalProfit >= 0 ? '+' : ''}₹
                          {formatPerLadiAmount(line.totalProfit)}
                        </div>
                        <span className="text-[9px] font-bold text-slate-400 block">
                          ₹{Math.round(line.totalSellAmount)} Sale − ₹{formatPerLadiAmount(line.totalBuyCost)} Buy
                        </span>
                      </div>
                    </div>

                    {/* Per-Ladi Formula Box (Shows 900/21 = 42.85, 42.85 - 38 = 4.85 or Free Ladi / Free Pouch Buy Cost Deduction) */}
                    {line.isFreeSchemeLine ? (
                      <div className="bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-800/80 rounded-xl p-2.5 space-y-1 text-[11px]">
                        <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                          <span className="font-semibold">
                            {line.isFreePouchLine
                              ? lang === 'hi'
                                ? 'फ्री पाउच बिक्री भाव (₹10 नमकीन):'
                                : 'Free Pouch Sell Price:'
                              : lang === 'hi'
                              ? 'फ्री लड़ी बिक्री भाव (Sell/Ladi):'
                              : 'Free Ladi Sell Price:'}
                          </span>
                          <span className="font-black text-slate-900 dark:text-white">
                            ₹0 (Free Scheme)
                          </span>
                        </div>
                        {line.isFreePouchLine ? (
                          <>
                            <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                              <span className="font-semibold">
                                {lang === 'hi'
                                  ? '1 पाउच खरीद भाव (1 Ladi = 10 Pouch):'
                                  : '1 Pouch Buy Cost (1 Ladi = 10 Pouch):'}
                              </span>
                              <span className="font-black text-blue-700 dark:text-blue-400">
                                ₹{formatPerLadiAmount(line.buyPricePerLadi)} ÷ 10 = ₹
                                {formatPerLadiAmount(line.buyPricePerPouch || line.buyPricePerLadi / 10)}/Pouch
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                              <span className="font-semibold">
                                {lang === 'hi'
                                  ? 'फ्री पाउच खरीद लागत घटाई:'
                                  : 'Free Pouch Buy Cost Deducted:'}
                              </span>
                              <span className="font-black text-rose-600 dark:text-rose-400">
                                {line.freePouchQty} Pouch × ₹
                                {formatPerLadiAmount(line.buyPricePerPouch || line.buyPricePerLadi / 10)} = −₹
                                {formatPerLadiAmount(line.totalBuyCost)}
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                            <span className="font-semibold">
                              {lang === 'hi' ? 'फ्री लड़ी खरीद लागत (Buy/Ladi):' : 'Free Ladi Buy Price:'}
                            </span>
                            <span className="font-black text-rose-600 dark:text-rose-400">
                              {line.freeLadiQty} Ladi × ₹{formatPerLadiAmount(line.buyPricePerLadi)}/Ladi = −₹
                              {formatPerLadiAmount(line.totalBuyCost)}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 rounded-xl p-2.5 space-y-1 text-[11px]">
                        <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                          <span className="font-semibold">
                            {lang === 'hi' ? 'बिक्री भाव प्रति लड़ी (Sell/Ladi):' : 'Sell Price / Ladi:'}
                          </span>
                          <span className="font-black text-slate-900 dark:text-white">
                            ₹{Math.round(line.totalSellAmount)} ÷ {line.packedLadiQty} Ladi ={' '}
                            <span className="text-emerald-600 dark:text-emerald-400">
                              ₹{formatPerLadiAmount(line.sellPricePerLadi)}/Ladi
                            </span>
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                          <span className="font-semibold">
                            {lang === 'hi' ? 'खरीद भाव प्रति लड़ी (Buy/Ladi):' : 'Buy Price / Ladi:'}
                          </span>
                          <span className="font-black text-blue-700 dark:text-blue-400">
                            ₹{formatPerLadiAmount(line.buyPricePerLadi)}/Ladi{' '}
                            <span className="text-[10px] font-semibold text-slate-400">
                              (Total Buy: ₹{formatPerLadiAmount(line.totalBuyCost)})
                            </span>
                          </span>
                        </div>

                        {(line.freeLadiQty > 0 || (line.freePouchQty || 0) > 0) && (
                          <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 font-bold">
                            <span>
                              {lang === 'hi'
                                ? `${[
                                    line.freeLadiQty > 0 ? `+${line.freeLadiQty} फ्री लड़ी` : '',
                                    (line.freePouchQty || 0) > 0
                                      ? `+${line.freePouchQty} फ्री पाउच`
                                      : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' व ')} खरीद लागत घटाई:`
                                : `${[
                                    line.freeLadiQty > 0 ? `+${line.freeLadiQty} Free Ladi` : '',
                                    (line.freePouchQty || 0) > 0
                                      ? `+${line.freePouchQty} Free Pouch`
                                      : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' & ')} Buy Cost Deducted:`}
                            </span>
                            <span>−₹{formatPerLadiAmount(line.freeLadiBuyCost || 0)}</span>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800 font-black">
                          <span className="text-emerald-800 dark:text-emerald-300">
                            {lang === 'hi' ? 'प्रति लड़ी मुनाफ़ा (Profit/Ladi):' : 'Profit / Ladi:'}
                          </span>
                          <span
                            className={
                              line.profitPerLadi >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            ₹{formatPerLadiAmount(line.sellPricePerLadi)} − ₹
                            {formatPerLadiAmount(line.buyPricePerLadi)} ={' '}
                            {line.profitPerLadi >= 0 ? '+' : ''}₹
                            {formatPerLadiAmount(line.profitPerLadi)}/Ladi
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Inside Mix Box or Item Free Scheme Breakdown */}
                    {line.components && line.components.length > 0 && (line.isMixBox || line.freeLadiQty > 0 || (line.freePouchQty || 0) > 0) && (
                      <div className="space-y-1 pt-0.5">
                        <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase block">
                          {lang === 'hi'
                            ? 'आइटम और फ्री स्कीम का पूरा हिसाब:'
                            : 'Items & Free Scheme Breakdown:'}
                        </span>
                        <div className="divide-y divide-slate-200/60 dark:divide-slate-700/60 bg-white dark:bg-slate-900/70 rounded-xl border border-slate-200/70 dark:border-slate-700/70 overflow-hidden">
                          {line.components.map((comp, cIdx) => (
                            <div
                              key={`${comp.productId}-${cIdx}`}
                              className={`px-2.5 py-2 flex items-center justify-between gap-2 text-[10px] ${
                                comp.isFreeScheme ? 'bg-rose-50/60 dark:bg-rose-950/30' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-extrabold text-slate-800 dark:text-slate-200 truncate">
                                  {comp.isFreePouchScheme
                                    ? `${comp.productName}`
                                    : `${comp.productName} (${comp.ladiQty} Ladi)`}
                                </div>
                                {comp.isFreeScheme ? (
                                  <div className="text-rose-600 dark:text-rose-400 font-bold">
                                    {comp.isFreePouchScheme
                                      ? `Free Pouch (1 Ladi = 10 Pouch) • ${comp.pouchQty} Pouch × ₹${formatPerLadiAmount(
                                          comp.buyPricePerPouch || comp.buyPricePerLadi / 10
                                        )}/Pouch`
                                      : `Free Scheme Ladi • Buy Price Deducted: −₹${formatPerLadiAmount(
                                          comp.buyPricePerLadi
                                        )}/Ladi`}
                                  </div>
                                ) : (
                                  <div className="text-slate-500 dark:text-slate-400 font-medium">
                                    Sell: ₹{formatPerLadiAmount(comp.sellPricePerLadi)} − Buy: ₹
                                    {formatPerLadiAmount(comp.buyPricePerLadi)} ={' '}
                                    <strong
                                      className={
                                        comp.profitPerLadi >= 0
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : 'text-rose-600 dark:text-rose-400'
                                      }
                                    >
                                      {comp.profitPerLadi >= 0 ? '+' : ''}₹
                                      {formatPerLadiAmount(comp.profitPerLadi)}/Ladi
                                    </strong>
                                  </div>
                                )}
                              </div>
                              <div
                                className={`text-right shrink-0 font-black ${
                                  comp.totalProfit >= 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {comp.totalProfit >= 0 ? '+' : ''}₹{formatPerLadiAmount(comp.totalProfit)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Discount notice if bill had extra discount */}
              {selectedBillSummary.discountAmount > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between text-xs font-bold text-amber-800 dark:text-amber-300">
                  <span>{lang === 'hi' ? 'बिल छूट / डिस्काउंट (Discount):' : 'Bill Discount / Waiver:'}</span>
                  <span>−₹{selectedBillSummary.discountAmount.toLocaleString('en-IN')}</span>
                </div>
              )}
            </div>

            {/* Modal Footer Buttons */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
              {onViewBill && (
                <button
                  type="button"
                  onClick={() => {
                    const found = bills.find((b) => b.id === selectedBillSummary.billId);
                    if (found) {
                      setSelectedBillSummary(null);
                      onViewBill(found);
                    }
                  }}
                  className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'पूरा बिल / इनवॉइस खोलें' : 'Open Full Invoice'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedBillSummary(null)}
                className="py-2.5 px-4 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-extrabold text-xs rounded-xl transition"
              >
                {lang === 'hi' ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
