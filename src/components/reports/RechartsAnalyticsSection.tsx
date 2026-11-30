import React, { useState, useMemo } from 'react';
import { Bill, Expense, Product } from '../../types';
import {
  getMonthlyProfitTrends,
  getCategoryPerformance,
  getStockItemsDistribution,
} from '../../utils/analyticsLogic';
import { InfoTooltipBubble } from '../common/InfoTooltipBubble';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  BarChart3,
  TrendingUp,
  PieChart as PieIcon,
  Package,
  Sparkles,
  Plus,
  Boxes,
  Wallet,
  AlertCircle,
  Banknote,
  Smartphone,
  Users,
  Award,
} from 'lucide-react';

interface RechartsAnalyticsSectionProps {
  bills: Bill[];
  allBills?: Bill[];
  products: Product[];
  expenses?: Expense[];
  onOpenExpenseModal?: () => void;
  lang: 'hi' | 'en';
}

const getLocalDateKey = (isoString: string): string => {
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

const getBillPaidAndPending = (bill: Bill) => {
  if (bill.paymentMethod !== 'udhar') {
    return {
      directCash: bill.paymentMethod === 'cash' ? bill.totalAmount : 0,
      directUpi: bill.paymentMethod === 'upi' ? bill.totalAmount : 0,
      udharCashJama: 0,
      udharUpiJama: 0,
      totalPaid: bill.totalAmount,
      pendingUdhar: 0,
    };
  }

  let udharCashJama = 0;
  let udharUpiJama = 0;

  if (Array.isArray(bill.payments) && bill.payments.length > 0) {
    bill.payments.forEach((p) => {
      if (p.paymentMethod === 'upi') udharUpiJama += Number(p.amount) || 0;
      else udharCashJama += Number(p.amount) || 0;
    });
  } else if (bill.isUdharPaid) {
    udharCashJama = bill.totalAmount;
  } else if (typeof bill.paidAmount === 'number' && bill.paidAmount > 0) {
    udharCashJama = bill.paidAmount;
  }

  const totalPaid = Math.min(bill.totalAmount, udharCashJama + udharUpiJama);
  const pendingUdhar = bill.isUdharPaid
    ? 0
    : Math.max(0, bill.totalAmount - totalPaid);

  return {
    directCash: 0,
    directUpi: 0,
    udharCashJama,
    udharUpiJama,
    totalPaid,
    pendingUdhar,
  };
};

export const RechartsAnalyticsSection: React.FC<RechartsAnalyticsSectionProps> = ({
  bills,
  allBills,
  products,
  expenses = [],
  onOpenExpenseModal,
  lang,
}) => {
  const sourceBills = allBills && allBills.length > 0 ? allBills : bills;

  // Interactive Chart Toggles
  const [dailyWindow, setDailyWindow] = useState<7 | 14 | 30>(7);
  const [pieMode, setPieMode] = useState<'stock' | 'category'>('category');
  const [topProductMetric, setTopProductMetric] = useState<'revenue' | 'ladi'>('revenue');

  // 1. OVERALL FULL INSIGHT KPI SUMMARY (Across active filtered bills or all bills)
  const activeDataset = bills.length > 0 ? bills : sourceBills;
  const fullInsights = useMemo(() => {
    let totalSales = 0;
    let directCash = 0;
    let directUpi = 0;
    let udharBilled = 0;
    let udharCashJama = 0;
    let udharUpiJama = 0;
    let pendingUdhar = 0;

    activeDataset.forEach((b) => {
      totalSales += b.totalAmount;
      const split = getBillPaidAndPending(b);
      directCash += split.directCash;
      directUpi += split.directUpi;
      if (b.paymentMethod === 'udhar') {
        udharBilled += b.totalAmount;
      }
      udharCashJama += split.udharCashJama;
      udharUpiJama += split.udharUpiJama;
      pendingUdhar += split.pendingUdhar;
    });

    const totalCashReceived = directCash + udharCashJama;
    const totalUpiReceived = directUpi + udharUpiJama;
    const totalUdharRecovered = udharCashJama + udharUpiJama;
    const totalCollectionReceived = totalCashReceived + totalUpiReceived;
    const totalExpenses = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const netCollectionAfterExpense = totalCollectionReceived - totalExpenses;
    const collectionEfficiency =
      totalSales > 0 ? Math.round((totalCollectionReceived / totalSales) * 100) : 0;
    const udharRecoveryRate =
      udharBilled > 0 ? Math.round((totalUdharRecovered / udharBilled) * 100) : 100;

    return {
      totalSales,
      directCash,
      directUpi,
      udharBilled,
      udharCashJama,
      udharUpiJama,
      totalUdharRecovered,
      pendingUdhar,
      totalCashReceived,
      totalUpiReceived,
      totalCollectionReceived,
      totalExpenses,
      netCollectionAfterExpense,
      collectionEfficiency,
      udharRecoveryRate,
    };
  }, [activeDataset, expenses]);

  // 2. DAILY SALES vs COLLECTION RECEIVED vs PENDING UDHAR vs EXPENSE CHART (7 / 14 / 30 Days)
  const dailyTrendData = useMemo(() => {
    const today = new Date();
    const daysMap = new Map<
      string,
      {
        dateKey: string;
        day: string;
        sales: number;
        collection: number;
        udharPending: number;
        udharJama: number;
        expense: number;
        netCash: number;
        billsCount: number;
      }
    >();

    for (let i = dailyWindow - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(d.getDate()).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
      });
      daysMap.set(dateKey, {
        dateKey,
        day: label,
        sales: 0,
        collection: 0,
        udharPending: 0,
        udharJama: 0,
        expense: 0,
        netCash: 0,
        billsCount: 0,
      });
    }

    // Populate Sales, Direct Payments & Pending Udhar by bill creation date
    sourceBills.forEach((b) => {
      const bKey = getLocalDateKey(b.createdAt);
      const split = getBillPaidAndPending(b);
      const row = daysMap.get(bKey);
      if (row) {
        row.sales += b.totalAmount;
        row.billsCount += 1;
        row.collection += split.directCash + split.directUpi;
        row.udharPending += split.pendingUdhar;
      }

      // Populate Udhar Jama on the actual payment date
      if (b.paymentMethod === 'udhar') {
        if (Array.isArray(b.payments) && b.payments.length > 0) {
          b.payments.forEach((p) => {
            const pKey = getLocalDateKey(p.date || p.createdAt);
            const pRow = daysMap.get(pKey);
            if (pRow) {
              const amt = Number(p.amount) || 0;
              pRow.collection += amt;
              pRow.udharJama += amt;
            }
          });
        } else if (b.isUdharPaid || (b.paidAmount && b.paidAmount > 0)) {
          const paidAmt = b.isUdharPaid ? b.totalAmount : b.paidAmount || 0;
          const pKey = getLocalDateKey(b.updatedAt || b.createdAt);
          const pRow = daysMap.get(pKey);
          if (pRow) {
            pRow.collection += paidAmt;
            pRow.udharJama += paidAmt;
          }
        }
      }
    });

    // Populate Daily Expenses
    expenses.forEach((e) => {
      const eKey = getLocalDateKey(e.date || e.createdAt);
      const row = daysMap.get(eKey);
      if (row) {
        row.expense += Number(e.amount) || 0;
      }
    });

    return Array.from(daysMap.values()).map((r) => ({
      ...r,
      netCash: r.collection - r.expense,
    }));
  }, [sourceBills, expenses, dailyWindow]);

  const windowTotals = useMemo(() => {
    return dailyTrendData.reduce(
      (acc, r) => ({
        sales: acc.sales + r.sales,
        collection: acc.collection + r.collection,
        udharPending: acc.udharPending + r.udharPending,
        expense: acc.expense + r.expense,
      }),
      { sales: 0, collection: 0, udharPending: 0, expense: 0 }
    );
  }, [dailyTrendData]);

  // 3. UDHAR & COLLECTION BREAKDOWN BAR CHART DATA
  const udharCollectionBreakdownData = useMemo(() => {
    return [
      {
        name: lang === 'hi' ? 'नकद बिल (Direct Cash)' : 'Direct Cash',
        amount: fullInsights.directCash,
        color: '#10b981',
      },
      {
        name: lang === 'hi' ? 'UPI बिल (Direct UPI)' : 'Direct UPI',
        amount: fullInsights.directUpi,
        color: '#3b82f6',
      },
      {
        name: lang === 'hi' ? 'उधार जमा (Udhar Jama)' : 'Udhar Recovered',
        amount: fullInsights.totalUdharRecovered,
        color: '#8b5cf6',
      },
      {
        name: lang === 'hi' ? 'बकाया उधार (Pending)' : 'Pending Udhar',
        amount: fullInsights.pendingUdhar,
        color: '#f59e0b',
      },
      {
        name: lang === 'hi' ? 'दुकान खर्च (Expense)' : 'Shop Expenses',
        amount: fullInsights.totalExpenses,
        color: '#f43f5e',
      },
    ];
  }, [fullInsights, lang]);

  // 4. PAYMENT MODE SPLIT DONUT CHART (Cash Received vs UPI Received vs Pending Udhar)
  const paymentModeSplitData = useMemo(() => {
    const totalBase =
      fullInsights.totalCashReceived +
      fullInsights.totalUpiReceived +
      fullInsights.pendingUdhar;

    const list = [
      {
        name: lang === 'hi' ? 'कुल नकद प्राप्त (Cash)' : 'Total Cash Received',
        value: fullInsights.totalCashReceived,
        color: '#10b981',
        percent:
          totalBase > 0
            ? Math.round((fullInsights.totalCashReceived / totalBase) * 100)
            : 0,
      },
      {
        name: lang === 'hi' ? 'कुल UPI प्राप्त (UPI)' : 'Total UPI Received',
        value: fullInsights.totalUpiReceived,
        color: '#3b82f6',
        percent:
          totalBase > 0
            ? Math.round((fullInsights.totalUpiReceived / totalBase) * 100)
            : 0,
      },
      {
        name: lang === 'hi' ? 'बकाया उधार (Pending Udhar)' : 'Pending Udhar',
        value: fullInsights.pendingUdhar,
        color: '#f59e0b',
        percent:
          totalBase > 0
            ? Math.round((fullInsights.pendingUdhar / totalBase) * 100)
            : 0,
      },
    ];
    return list.filter((item) => item.value > 0);
  }, [fullInsights, lang]);

  // 5. TOP PENDING UDHAR CUSTOMERS CHART
  const topUdharCustomers = useMemo(() => {
    const custMap = new Map<
      string,
      {
        name: string;
        totalBilled: number;
        paid: number;
        pending: number;
        billsCount: number;
      }
    >();

    sourceBills.forEach((b) => {
      if (b.paymentMethod !== 'udhar') return;
      const split = getBillPaidAndPending(b);
      if (split.pendingUdhar <= 0) return;
      const key = (b.customerName || 'Customer').trim();
      const existing = custMap.get(key) || {
        name: key,
        totalBilled: 0,
        paid: 0,
        pending: 0,
        billsCount: 0,
      };
      existing.totalBilled += b.totalAmount;
      existing.paid += split.totalPaid;
      existing.pending += split.pendingUdhar;
      existing.billsCount += 1;
      custMap.set(key, existing);
    });

    return Array.from(custMap.values())
      .sort((a, b) => b.pending - a.pending)
      .slice(0, 6);
  }, [sourceBills]);

  // 6. TOP SELLING PRODUCTS CHART (By Revenue or Ladi Sold)
  const topProductsChartData = useMemo(() => {
    const prodMap = new Map<
      string,
      {
        name: string;
        shortName: string;
        revenue: number;
        ladiSold: number;
        boxesSold: number;
      }
    >();

    activeDataset.forEach((b) => {
      b.items.forEach((it) => {
        const key = it.productId || it.productName;
        const existing = prodMap.get(key) || {
          name: it.productName,
          shortName:
            it.productName.length > 14
              ? it.productName.slice(0, 13) + '…'
              : it.productName,
          revenue: 0,
          ladiSold: 0,
          boxesSold: 0,
        };
        const billedLadi = it.cartonQty * (it.packSize || 1) + it.pieceQty;
        existing.revenue += it.totalAmount;
        existing.ladiSold += billedLadi;
        existing.boxesSold = Math.floor(existing.ladiSold / (it.packSize || 1));
        prodMap.set(key, existing);
      });
    });

    return Array.from(prodMap.values())
      .sort((a, b) =>
        topProductMetric === 'revenue'
          ? b.revenue - a.revenue
          : b.ladiSold - a.ladiSold
      )
      .slice(0, 7);
  }, [activeDataset, topProductMetric]);

  // 7. MONTHLY PROFIT & EXPENSE TRENDS (6 Months)
  const monthlyProfitData = useMemo(
    () => getMonthlyProfitTrends(sourceBills, products, 6, expenses),
    [sourceBills, products, expenses]
  );
  const totalNetProfit6M = useMemo(
    () => monthlyProfitData.reduce((acc, curr) => acc + curr.profit, 0),
    [monthlyProfitData]
  );
  const totalGrossProfit6M = useMemo(
    () => monthlyProfitData.reduce((acc, curr) => acc + curr.grossProfit, 0),
    [monthlyProfitData]
  );
  const totalExpenses6M = useMemo(
    () => monthlyProfitData.reduce((acc, curr) => acc + curr.expenses, 0),
    [monthlyProfitData]
  );

  // 8. CATEGORY & STOCK DISTRIBUTION PIE DATA
  const categoryData = useMemo(
    () => getCategoryPerformance(activeDataset, products),
    [activeDataset, products]
  );
  const topCategory = categoryData[0];

  const stockItemsData = useMemo(
    () => getStockItemsDistribution(products),
    [products]
  );
  const totalGodownStockValue = useMemo(
    () => stockItemsData.reduce((acc, curr) => acc + curr.stockValue, 0),
    [stockItemsData]
  );

  return (
    <div className="space-y-4">
      {/* Section Header */}
      <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 rounded-2xl p-4 text-white shadow-md space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 bg-emerald-500/30 text-emerald-200 border border-emerald-400/30 rounded text-[9px] font-black uppercase tracking-wider">
                {lang === 'hi' ? 'फुल बिज़नेस इनसाइट्स' : 'Full Business Insights'}
              </span>
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            </div>
            <h3 className="text-base font-black mt-1 flex items-center gap-1.5">
              <span>
                {lang === 'hi'
                  ? 'बिक्री, वसूली, उधार व मुनाफा के संपूर्ण ग्राफ़'
                  : 'Complete Sales, Collection, Udhar & Profit Charts'}
              </span>
              <InfoTooltipBubble
                titleHi="फुल चार्ट्स इनसाइट्स (Full Charts)"
                titleEn="Full Visual Insights"
                descHi="यहाँ आपकी दुकान की कुल बिक्री (Sales), प्राप्त वसूली (Cash/UPI Collection), बाज़ार का बकाया उधार (Udhar), खर्च (Expense) और शुद्ध मुनाफे (Net Profit) के सभी ज़रूरी ग्राफ़ एक साथ दिए गए हैं।"
                descEn="View complete visual charts for Daily Sales, Actual Collection Received, Pending Udhar, Top Udhar Customers, Payment Split, Top Items, and Net Profit."
                lang={lang}
                variant="light"
              />
            </h3>
          </div>
        </div>

        {/* 4 Key Insight Summary Cards inside Header */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="bg-white/10 border border-white/15 rounded-xl p-2.5">
            <span className="text-[10px] font-bold text-emerald-200 block">
              {lang === 'hi' ? 'कुल बिक्री (Sales)' : 'Total Sales'}
            </span>
            <span className="text-sm sm:text-base font-black text-white">
              ₹{fullInsights.totalSales.toLocaleString('en-IN')}
            </span>
            <span className="text-[9px] text-emerald-200/90 block mt-0.5">
              {activeDataset.length} {lang === 'hi' ? 'कुल बिल' : 'Bills'}
            </span>
          </div>

          <div className="bg-emerald-500/20 border border-emerald-400/30 rounded-xl p-2.5">
            <span className="text-[10px] font-bold text-emerald-200 block">
              {lang === 'hi' ? 'प्राप्त वसूली (Collection)' : 'Total Received'}
            </span>
            <span className="text-sm sm:text-base font-black text-emerald-300">
              ₹{fullInsights.totalCollectionReceived.toLocaleString('en-IN')}
            </span>
            <span className="text-[9px] text-emerald-200 block mt-0.5">
              {fullInsights.collectionEfficiency}%{' '}
              {lang === 'hi' ? 'रिकवरी दर' : 'Collected'}
            </span>
          </div>

          <div className="bg-amber-500/20 border border-amber-400/30 rounded-xl p-2.5">
            <span className="text-[10px] font-bold text-amber-200 block">
              {lang === 'hi' ? 'बकाया उधार (Pending Udhar)' : 'Pending Udhar'}
            </span>
            <span className="text-sm sm:text-base font-black text-amber-300">
              ₹{fullInsights.pendingUdhar.toLocaleString('en-IN')}
            </span>
            <span className="text-[9px] text-amber-200 block mt-0.5">
              {lang === 'hi'
                ? `उधार वसूली: ₹${fullInsights.totalUdharRecovered.toLocaleString('en-IN')}`
                : `Recovered: ₹${fullInsights.totalUdharRecovered.toLocaleString('en-IN')}`}
            </span>
          </div>

          <div className="bg-blue-500/20 border border-blue-400/30 rounded-xl p-2.5">
            <span className="text-[10px] font-bold text-blue-200 block">
              {lang === 'hi' ? 'खर्च काटकर शुद्ध वसूली' : 'Net After Expense'}
            </span>
            <span className="text-sm sm:text-base font-black text-blue-200">
              ₹{fullInsights.netCollectionAfterExpense.toLocaleString('en-IN')}
            </span>
            <span className="text-[9px] text-rose-300 block mt-0.5">
              {lang === 'hi'
                ? `खर्च: -₹${fullInsights.totalExpenses.toLocaleString('en-IN')}`
                : `Expense: -₹${fullInsights.totalExpenses.toLocaleString('en-IN')}`}
            </span>
          </div>
        </div>
      </div>

      {/* CHART 1: DAILY SALES vs COLLECTION RECEIVED vs PENDING UDHAR (7 / 14 / 30 Days) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <div className="flex items-center gap-1">
              <BarChart3 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                {lang === 'hi'
                  ? `दैनिक बिक्री बनाम वसूली व उधार (पिछले ${dailyWindow} दिन)`
                  : `Daily Sales vs Collection vs Udhar (Last ${dailyWindow} Days)`}
              </span>
              <InfoTooltipBubble
                titleHi="बिक्री बनाम वसूली व उधार ग्राफ़"
                titleEn="Sales vs Collection vs Udhar"
                descHi="हरा बार कुल बिक्री (Sales), नीला बार उस दिन हाथ में आई कुल वसूली (Direct Cash/UPI + उधार जमा) और पीला बार बकाया उधार दिखाता है।"
                descEn="Green bar shows Total Sales, Blue bar shows Actual Money Received (Direct + Udhar Jama), and Amber bar shows Pending Udhar."
                lang={lang}
              />
            </div>
            <div className="flex items-center gap-3 flex-wrap mt-1">
              <div className="text-xs font-black text-slate-900 dark:text-white">
                {lang === 'hi' ? 'बिक्री:' : 'Sales:'}{' '}
                <span className="text-emerald-600 dark:text-emerald-400">
                  ₹{windowTotals.sales.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="text-xs font-black text-slate-900 dark:text-white">
                {lang === 'hi' ? 'वसूली:' : 'Collected:'}{' '}
                <span className="text-blue-600 dark:text-blue-400">
                  ₹{windowTotals.collection.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="text-xs font-black text-slate-900 dark:text-white">
                {lang === 'hi' ? 'उधार:' : 'Udhar:'}{' '}
                <span className="text-amber-600 dark:text-amber-400">
                  ₹{windowTotals.udharPending.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* 7D / 14D / 30D Switcher */}
          <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[10px] font-black shrink-0">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setDailyWindow(days)}
                className={`px-2.5 py-1 rounded-md transition ${
                  dailyWindow === days
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {days} {lang === 'hi' ? 'दिन' : 'Days'}
              </button>
            ))}
          </div>
        </div>

        <div className="h-64 w-full pt-2 -ml-2">
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart
              data={dailyTrendData}
              margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#64748b"
                strokeOpacity={0.2}
              />
              <XAxis
                dataKey="day"
                tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 600 }}
                axisLine={{ stroke: '#475569', strokeOpacity: 0.3 }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 9, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) =>
                  `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`
                }
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const d = payload[0].payload;
                    return (
                      <div className="bg-slate-900 text-white p-3 rounded-xl shadow-xl text-[11px] space-y-1.5 border border-slate-700 min-w-[190px]">
                        <div className="font-extrabold text-emerald-300 text-xs flex items-center justify-between">
                          <span>{d.day}</span>
                          <span className="text-[10px] text-slate-400">
                            {d.billsCount} {lang === 'hi' ? 'बिल' : 'bills'}
                          </span>
                        </div>
                        <div className="space-y-1 pt-1 border-t border-slate-800">
                          <div className="flex justify-between gap-3">
                            <span className="text-emerald-400 font-bold">
                              {lang === 'hi' ? 'कुल बिक्री (Sales):' : 'Total Sales:'}
                            </span>
                            <span className="font-black">
                              ₹{Number(d.sales).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3">
                            <span className="text-blue-400 font-bold">
                              {lang === 'hi'
                                ? 'प्राप्त वसूली (Collected):'
                                : 'Collected:'}
                            </span>
                            <span className="font-black">
                              ₹{Number(d.collection).toLocaleString('en-IN')}
                            </span>
                          </div>
                          {d.udharJama > 0 && (
                            <div className="flex justify-between gap-3 text-[10px]">
                              <span className="text-purple-300">
                                {lang === 'hi' ? '↳ उधार जमा:' : '↳ Udhar Jama:'}
                              </span>
                              <span className="font-bold text-purple-300">
                                ₹{Number(d.udharJama).toLocaleString('en-IN')}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between gap-3">
                            <span className="text-amber-400 font-bold">
                              {lang === 'hi' ? 'बकाया उधार (Udhar):' : 'Pending Udhar:'}
                            </span>
                            <span className="font-black">
                              ₹{Number(d.udharPending).toLocaleString('en-IN')}
                            </span>
                          </div>
                          {d.expense > 0 && (
                            <div className="flex justify-between gap-3">
                              <span className="text-rose-400 font-bold">
                                {lang === 'hi' ? 'दुकान खर्च:' : 'Expense:'}
                              </span>
                              <span className="font-black text-rose-400">
                                -₹{Number(d.expense).toLocaleString('en-IN')}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between gap-3 pt-1 border-t border-slate-800 text-xs">
                            <span className="text-slate-300 font-bold">
                              {lang === 'hi' ? 'शुद्ध गल्ला बचत:' : 'Net Cash:'}
                            </span>
                            <span className="font-black text-white">
                              ₹{Number(d.netCash).toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: '10px', fontWeight: 700 }}
                formatter={(value) => {
                  if (value === 'sales')
                    return lang === 'hi' ? 'कुल बिक्री (Sales)' : 'Total Sales';
                  if (value === 'collection')
                    return lang === 'hi'
                      ? 'प्राप्त वसूली (Collection)'
                      : 'Collection Received';
                  if (value === 'udharPending')
                    return lang === 'hi' ? 'बकाया उधार (Udhar)' : 'Pending Udhar';
                  return value;
                }}
              />
              <Bar
                dataKey="sales"
                fill="#10b981"
                radius={[4, 4, 0, 0]}
                maxBarSize={22}
              />
              <Bar
                dataKey="collection"
                fill="#3b82f6"
                radius={[4, 4, 0, 0]}
                maxBarSize={22}
              />
              <Bar
                dataKey="udharPending"
                fill="#f59e0b"
                radius={[4, 4, 0, 0]}
                maxBarSize={22}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* CHART 2: UDHAR & COLLECTION BREAKDOWN CHART + PAYMENT MODE SPLIT */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left: Collection vs Udhar vs Expense Breakdown Bar Chart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span className="text-[10px] font-black text-blue-700 dark:text-blue-400 uppercase tracking-wide">
                  {lang === 'hi'
                    ? 'वसूली, उधार जमा व बकाया ग्राफ़'
                    : 'Collection & Udhar Breakdown'}
                </span>
                <InfoTooltipBubble
                  titleHi="वसूली और उधार का पूरा ब्रेकअप"
                  titleEn="Collection & Udhar Breakdown"
                  descHi="यहाँ नकद बिल, UPI बिल, पुराने उधार से हुई वसूली (Udhar Jama), बाज़ार में फँसा बकाया उधार और दुकान खर्च की सीधी तुलना दिखती है।"
                  descEn="Compares Direct Cash Bills, Direct UPI Bills, Udhar Recovered (Jama), Pending Udhar Balance, and Shop Expenses."
                  lang={lang}
                />
              </div>
              <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                {lang === 'hi' ? 'कुल वसूली:' : 'Collected:'} ₹
                {fullInsights.totalCollectionReceived.toLocaleString('en-IN')}
              </div>
              <span className="text-[10px] text-slate-500">
                {lang === 'hi'
                  ? `उधार रिकवरी दर: ${fullInsights.udharRecoveryRate}%`
                  : `Udhar Recovery Rate: ${fullInsights.udharRecoveryRate}%`}
              </span>
            </div>
          </div>

          <div className="h-56 w-full pt-1 -ml-2">
            <ResponsiveContainer width="100%" height={210}>
              <BarChart
                data={udharCollectionBreakdownData}
                margin={{ top: 10, right: 10, left: -12, bottom: 5 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#64748b"
                  strokeOpacity={0.2}
                />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 9, fill: '#94a3b8', fontWeight: 700 }}
                  axisLine={{ stroke: '#475569', strokeOpacity: 0.3 }}
                  tickLine={false}
                  interval={0}
                  tickFormatter={(v) =>
                    String(v).length > 12 ? String(v).slice(0, 11) + '…' : v
                  }
                />
                <YAxis
                  tick={{ fontSize: 9, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(val) =>
                    `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`
                  }
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-lg text-[11px] border border-slate-700">
                          <div className="font-bold text-slate-300">{d.name}</div>
                          <div className="font-black text-sm text-white mt-0.5">
                            ₹{Number(d.amount).toLocaleString('en-IN')}
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={38}>
                  {udharCollectionBreakdownData.map((entry, idx) => (
                    <Cell key={`col-cell-${idx}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Payment Mode Split Donut Chart (Cash vs UPI vs Pending Udhar) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-1">
                <PieIcon className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span className="text-[10px] font-black text-purple-700 dark:text-purple-400 uppercase tracking-wide">
                  {lang === 'hi'
                    ? 'पेमेंट माध्यम ग्राफ़ (Cash vs UPI vs Udhar)'
                    : 'Payment Split (Cash vs UPI vs Udhar)'}
                </span>
                <InfoTooltipBubble
                  titleHi="पेमेंट माध्यम शेयर (Cash / UPI / Udhar)"
                  titleEn="Payment Mode Share"
                  descHi="यह चार्ट दिखाता है कि आपकी कुल बिक्री का कितना प्रतिशत नकद (Cash), कितना UPI और कितना अभी उधार (Pending Udhar) में है।"
                  descEn="Shows the exact percentage and Rupee split between Cash Received, UPI Received, and Pending Udhar."
                  lang={lang}
                />
              </div>
              <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                Cash: ₹{fullInsights.totalCashReceived.toLocaleString('en-IN')} • UPI: ₹
                {fullInsights.totalUpiReceived.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <div className="h-44 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height={175}>
              <PieChart>
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-lg text-[11px] border border-slate-700">
                          <div className="font-bold text-emerald-300">{d.name}</div>
                          <div className="font-black text-sm text-white">
                            ₹{Number(d.value).toLocaleString('en-IN')} ({d.percent}%)
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Pie
                  data={paymentModeSplitData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={42}
                  outerRadius={72}
                  paddingAngle={3}
                >
                  {paymentModeSplitData.map((entry, idx) => (
                    <Cell
                      key={`pay-cell-${idx}`}
                      fill={entry.color}
                      stroke="#fff"
                      strokeWidth={2}
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-2 text-center">
              <span className="text-[9px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-0.5">
                <Banknote className="w-3 h-3" />
                <span>Cash</span>
              </span>
              <span className="text-xs font-black text-slate-900 dark:text-white block">
                ₹{fullInsights.totalCashReceived.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 rounded-xl p-2 text-center">
              <span className="text-[9px] font-bold text-blue-700 dark:text-blue-300 flex items-center justify-center gap-0.5">
                <Smartphone className="w-3 h-3" />
                <span>UPI</span>
              </span>
              <span className="text-xs font-black text-slate-900 dark:text-white block">
                ₹{fullInsights.totalUpiReceived.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl p-2 text-center">
              <span className="text-[9px] font-bold text-amber-700 dark:text-amber-300 flex items-center justify-center gap-0.5">
                <AlertCircle className="w-3 h-3" />
                <span>{lang === 'hi' ? 'उधार' : 'Udhar'}</span>
              </span>
              <span className="text-xs font-black text-slate-900 dark:text-white block">
                ₹{fullInsights.pendingUdhar.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* CHART 3: TOP PENDING UDHAR CUSTOMERS BAR CHART */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span className="text-[10px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-wide">
                {lang === 'hi'
                  ? 'सबसे ज़्यादा बकाया उधार वाले ग्राहक (Top Udhar Customers)'
                  : 'Top Customers with Pending Udhar'}
              </span>
              <InfoTooltipBubble
                titleHi="टॉप बकाया उधार ग्राहक"
                titleEn="Top Pending Udhar Customers"
                descHi="यह ग्राफ़ उन ग्राहकों को दिखाता है जिन पर सबसे ज़्यादा उधार बकाया है, ताकि आप समय पर तगादा (वसूली) कर सकें।"
                descEn="Highlights customers with the highest outstanding Udhar balance so you can prioritize collections."
                lang={lang}
              />
            </div>
            <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
              {lang === 'hi' ? 'कुल बाज़ार उधार:' : 'Total Market Udhar:'}{' '}
              <span className="text-amber-600 dark:text-amber-400">
                ₹{fullInsights.pendingUdhar.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>

        {topUdharCustomers.length === 0 ? (
          <div className="p-6 text-center bg-emerald-50/50 dark:bg-emerald-950/20 border border-dashed border-emerald-300 dark:border-emerald-800 rounded-xl">
            <p className="text-xs font-black text-emerald-700 dark:text-emerald-300">
              {lang === 'hi'
                ? '🎉 बहुत बढ़िया! अभी किसी भी ग्राहक पर उधार बकाया नहीं है।'
                : '🎉 Great! No pending Udhar balance across any customer.'}
            </p>
          </div>
        ) : (
          <div className="h-56 w-full pt-1 -ml-2">
            <ResponsiveContainer width="100%" height={210}>
              <BarChart
                data={topUdharCustomers}
                margin={{ top: 10, right: 10, left: -12, bottom: 5 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#64748b"
                  strokeOpacity={0.2}
                />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 700 }}
                  axisLine={{ stroke: '#475569', strokeOpacity: 0.3 }}
                  tickLine={false}
                  interval={0}
                  tickFormatter={(v) =>
                    String(v).length > 11 ? String(v).slice(0, 10) + '…' : v
                  }
                />
                <YAxis
                  tick={{ fontSize: 9, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(val) =>
                    `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`
                  }
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-lg text-[11px] space-y-1 border border-slate-700">
                          <div className="font-extrabold text-amber-300 text-xs">
                            {d.name} ({d.billsCount} {lang === 'hi' ? 'बिल' : 'bills'})
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">
                              {lang === 'hi' ? 'बकाया उधार:' : 'Pending Udhar:'}
                            </span>
                            <span className="font-black text-amber-400">
                              ₹{Number(d.pending).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 text-[10px] text-slate-400 pt-0.5 border-t border-slate-800">
                            <span>
                              {lang === 'hi' ? 'कुल बिल:' : 'Total:'} ₹
                              {Number(d.totalBilled).toLocaleString('en-IN')}
                            </span>
                            <span className="text-emerald-400">
                              {lang === 'hi' ? 'जमा:' : 'Paid:'} ₹
                              {Number(d.paid).toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar
                  dataKey="pending"
                  name={lang === 'hi' ? 'बकाया उधार' : 'Pending Udhar'}
                  fill="#f59e0b"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={38}
                />
                <Bar
                  dataKey="paid"
                  name={lang === 'hi' ? 'जमा राशि' : 'Already Paid'}
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={38}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* CHART 4: TOP SELLING PRODUCTS CHART (By Revenue ₹ or Ladi Sold) */}
      {topProductsChartData.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span className="text-[10px] font-black text-indigo-700 dark:text-indigo-400 uppercase tracking-wide">
                  {lang === 'hi'
                    ? 'सबसे ज़्यादा बिकने वाले आइटम (Top Selling Items)'
                    : 'Top Selling Products Performance'}
                </span>
                <InfoTooltipBubble
                  titleHi="टॉप बिकने वाले आइटम्स"
                  titleEn="Top Selling Products"
                  descHi="जानें कि कौन सा आइटम आपको सबसे ज़्यादा बिक्री (₹) या सबसे ज़्यादा लड़ी (Quantity) दे रहा है।"
                  descEn="Discover which products generate the highest revenue (₹) or highest volume (Ladi sold)."
                  lang={lang}
                />
              </div>
              <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                #1: {topProductsChartData[0]?.name}
              </div>
            </div>

            <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[10px] font-black shrink-0">
              <button
                type="button"
                onClick={() => setTopProductMetric('revenue')}
                className={`px-2 py-1 rounded-md transition ${
                  topProductMetric === 'revenue'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lang === 'hi' ? '₹ बिक्री' : '₹ Revenue'}
              </button>
              <button
                type="button"
                onClick={() => setTopProductMetric('ladi')}
                className={`px-2 py-1 rounded-md transition ${
                  topProductMetric === 'ladi'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lang === 'hi' ? 'लड़ी संख्या' : 'Ladi Qty'}
              </button>
            </div>
          </div>

          <div className="h-56 w-full pt-1 -ml-2">
            <ResponsiveContainer width="100%" height={210}>
              <BarChart
                data={topProductsChartData}
                margin={{ top: 10, right: 10, left: -12, bottom: 5 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#64748b"
                  strokeOpacity={0.2}
                />
                <XAxis
                  dataKey="shortName"
                  tick={{ fontSize: 9, fill: '#94a3b8', fontWeight: 700 }}
                  axisLine={{ stroke: '#475569', strokeOpacity: 0.3 }}
                  tickLine={false}
                  interval={0}
                />
                <YAxis
                  tick={{ fontSize: 9, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(val) =>
                    topProductMetric === 'revenue'
                      ? `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`
                      : `${val}L`
                  }
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-lg text-[11px] space-y-1 border border-slate-700">
                          <div className="font-extrabold text-indigo-300 text-xs">
                            {d.name}
                          </div>
                          <div className="font-black text-white text-sm">
                            ₹{Number(d.revenue).toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10px] text-slate-300 pt-0.5 border-t border-slate-800">
                            {d.ladiSold} {lang === 'hi' ? 'कुल लड़ी बिकी' : 'Total Ladi Sold'} (
                            {d.boxesSold} {lang === 'hi' ? 'बॉक्स' : 'Boxes'})
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar
                  dataKey={topProductMetric === 'revenue' ? 'revenue' : 'ladiSold'}
                  fill="#6366f1"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* CHART 5: MONTHLY GROSS PROFIT, EXPENSES & TRUE NET PROFIT (6 Months) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wide">
                {lang === 'hi'
                  ? 'मासिक मुनाफा बनाम खर्च ग्राफ़ (6 महीने)'
                  : 'Monthly Profit vs Expenses Trend (6M)'}
              </span>
              <InfoTooltipBubble
                titleHi="शुद्ध मासिक मुनाफा व खर्च"
                titleEn="Monthly True Net Profit"
                descHi="यह ग्राफ़ पिछले 6 महीनों का सकल मुनाफा (Gross Profit), दुकान खर्च (Expenses) और खर्च काटने के बाद बचा असली शुद्ध मुनाफा (True Net Profit) दिखाता है।"
                descEn="Shows 6-month Gross Profit, Shop Expenses, and True Net Profit after deducting expenses."
                lang={lang}
              />
            </div>
            <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
              ₹{totalNetProfit6M.toLocaleString('en-IN')}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
              <span>Gross: ₹{totalGrossProfit6M.toLocaleString('en-IN')}</span>
              <span>•</span>
              <span className="text-rose-600 dark:text-rose-400 font-bold">
                Expenses: -₹{totalExpenses6M.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onOpenExpenseModal && (
              <button
                type="button"
                onClick={onOpenExpenseModal}
                className="flex items-center gap-1 px-2 py-1 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 rounded-lg text-[10px] font-extrabold border border-rose-200 dark:border-rose-800 transition active:scale-95"
              >
                <Plus className="w-3 h-3" />
                <span>{lang === 'hi' ? 'खर्च जोड़ें' : '+ Expense'}</span>
              </button>
            )}
            <span className="text-[10px] font-extrabold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-1 rounded-lg border border-teal-200 dark:border-teal-800">
              6 Months
            </span>
          </div>
        </div>

        <div className="h-56 w-full pt-2 -ml-2">
          <ResponsiveContainer width="100%" height={210}>
            <ComposedChart
              data={monthlyProfitData}
              margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#64748b"
                strokeOpacity={0.2}
              />
              <XAxis
                dataKey="shortLabel"
                tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 600 }}
                axisLine={{ stroke: '#475569', strokeOpacity: 0.3 }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 9, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val) =>
                  `₹${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`
                }
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const data = payload[0].payload;
                    return (
                      <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-lg text-[11px] space-y-1.5 border border-slate-700">
                        <div className="font-extrabold text-teal-300 text-xs">
                          {data.label}
                        </div>
                        <div className="flex justify-between gap-3 text-xs">
                          <span className="text-slate-300">
                            {lang === 'hi' ? 'शुद्ध नेट मुनाफा:' : 'True Net Profit:'}
                          </span>
                          <strong className="text-emerald-400 font-black">
                            ₹{Number(data.profit).toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="space-y-0.5 text-[10px] text-slate-300 pt-1 border-t border-slate-800">
                          <div className="flex justify-between gap-3">
                            <span className="text-slate-400">
                              {lang === 'hi' ? 'सकल मुनाफा (Gross):' : 'Gross Profit:'}
                            </span>
                            <span className="text-teal-300 font-semibold">
                              ₹{Number(data.grossProfit).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3">
                            <span className="text-rose-400">
                              {lang === 'hi' ? 'दुकान खर्च (Expenses):' : 'Shop Expenses:'}
                            </span>
                            <span className="text-rose-400 font-bold">
                              -₹{Number(data.expenses).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3 text-slate-400 pt-0.5 border-t border-slate-800/60">
                            <span>
                              {lang === 'hi' ? 'बिक्री:' : 'Sales:'} ₹
                              {Number(data.revenue).toLocaleString('en-IN')}
                            </span>
                            <span className="text-teal-400">{data.marginPercent}% margin</span>
                          </div>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Bar
                dataKey="grossProfit"
                fill="#99f6e4"
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
              />
              <Bar
                dataKey="expenses"
                fill="#fda4af"
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
              />
              <Line
                type="monotone"
                dataKey="profit"
                stroke="#0d9488"
                strokeWidth={3}
                dot={{ r: 4, fill: '#0d9488', strokeWidth: 2, stroke: '#fff' }}
                activeDot={{
                  r: 6,
                  fill: '#14b8a6',
                  stroke: '#0f766e',
                  strokeWidth: 2,
                }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* CHART 6: PIE CHART: Category Sales & Godown Stock Valuation */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1">
              <Boxes className="w-3.5 h-3.5 text-emerald-600" />
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                {pieMode === 'stock'
                  ? lang === 'hi'
                    ? 'गोदाम स्टॉक वैल्यू ग्राफ़ (Stock Valuation)'
                    : 'Godown Stock Valuation'
                  : lang === 'hi'
                  ? 'कैटेगरी बिक्री शेयर ग्राफ़ (Category Share)'
                  : 'Category Sales Share'}
              </span>
              <InfoTooltipBubble
                titleHi="कैटेगरी बिक्री व गोदाम स्टॉक ग्राफ़"
                titleEn="Category & Stock Distribution"
                descHi="कैटेगरी टैब में देखें कि किस कैटेगरी (जैसे Namkeen, Biscuit) की सबसे ज़्यादा बिक्री है, और स्टॉक टैब में देखें कि गोदाम में किस माल में कितना पैसा लगा है।"
                descEn="Toggle between Category Sales Share and Godown Stock Valuation across items."
                lang={lang}
              />
            </div>
            <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
              {pieMode === 'stock'
                ? `₹${totalGodownStockValue.toLocaleString('en-IN')}`
                : topCategory
                ? topCategory.name
                : 'All Categories'}
            </div>
            <span className="text-[10px] text-slate-400 dark:text-slate-500">
              {pieMode === 'stock'
                ? `${stockItemsData.length} ${
                    lang === 'hi' ? 'आइटम गोदाम में' : 'products in godown'
                  }`
                : topCategory
                ? `Top: ${topCategory.percentage}% share`
                : 'Category sales'}
            </span>
          </div>

          <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[10px] font-black shrink-0">
            <button
              type="button"
              onClick={() => setPieMode('category')}
              className={`px-2 py-1 rounded-md transition ${
                pieMode === 'category'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lang === 'hi' ? 'कैटेगरी बिक्री' : 'Categories'}
            </button>
            <button
              type="button"
              onClick={() => setPieMode('stock')}
              className={`px-2 py-1 rounded-md transition ${
                pieMode === 'stock'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lang === 'hi' ? 'गोदाम स्टॉक' : 'Godown Stock'}
            </button>
          </div>
        </div>

        <div className="h-60 w-full flex items-center justify-center">
          <ResponsiveContainer width="100%" height={230}>
            <PieChart>
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const data = payload[0].payload;
                    return (
                      <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-lg text-[11px] space-y-1 border border-slate-700">
                        <div className="font-extrabold text-emerald-300 text-xs truncate max-w-[200px]">
                          {data.name}
                        </div>
                        <div className="font-black text-white text-sm">
                          ₹
                          {Number(
                            pieMode === 'stock' ? data.stockValue : data.value
                          ).toLocaleString('en-IN')}
                        </div>
                        <div className="text-[10px] text-slate-300 flex justify-between gap-3 pt-0.5 border-t border-slate-800">
                          <span>{data.percentage}% of total</span>
                          <span>
                            {pieMode === 'stock'
                              ? `${data.cartons} Box + ${data.loosePieces} Ladi`
                              : `${data.pieces} Ladi sold`}
                          </span>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Pie
                data={pieMode === 'stock' ? stockItemsData : categoryData}
                dataKey={pieMode === 'stock' ? 'stockValue' : 'value'}
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={46}
                outerRadius={82}
                paddingAngle={3}
              >
                {(pieMode === 'stock' ? stockItemsData : categoryData).map(
                  (entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={entry.color}
                      stroke="#fff"
                      strokeWidth={2}
                    />
                  )
                )}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Legend List */}
        <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          {(pieMode === 'stock' ? stockItemsData : categoryData)
            .slice(0, 8)
            .map((item, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between text-[11px] bg-slate-50 dark:bg-slate-800/70 p-1.5 rounded-lg"
              >
                <div className="flex items-center gap-1.5 min-w-0 pr-1">
                  <Package className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="font-bold text-slate-800 dark:text-slate-200 truncate text-[10px]">
                    {item.name}
                  </span>
                </div>
                <span className="font-black text-slate-900 dark:text-white shrink-0 text-[10px]">
                  {item.percentage}%
                </span>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
};
