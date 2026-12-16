import React, { useState, useMemo } from 'react';
import { Bill, Expense, Product } from '../../types';
import { decomposePieces } from '../../utils/stockLogic';
import { getLocalDateKey, formatDateGroupHeader } from '../../utils/dateUtils';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import { InfoTooltipBubble } from '../common/InfoTooltipBubble';
import { RechartsAnalyticsSection } from './RechartsAnalyticsSection';
import {
  TrendingUp,
  Calendar,
  Package,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  Layers,
  Award,
  FileText,
  Banknote,
  Smartphone,
  CreditCard,
  Gift,
  ShoppingBag,
  BarChart3,
} from 'lucide-react';

export type SalesTimeRange = 'daily' | 'weekly' | 'monthly' | 'all_time';

interface SalesReportSectionProps {
  bills: Bill[];
  products: Product[];
  expenses?: Expense[];
  onOpenExpenseModal?: () => void;
  lang: 'hi' | 'en';
  onViewBill?: (bill: Bill) => void;
}

interface AggregatedItemSale {
  productId: string;
  productName: string;
  category: string;
  imageUrl?: string;
  packSize: number;
  billedPieces: number;
  freePieces: number;
  totalPiecesOut: number;
  totalRevenue: number;
  orderCount: number;
  dateBreakdown: {
    dateKey: string;
    billedPieces: number;
    freePieces: number;
    revenue: number;
    orders: number;
  }[];
}

interface DaySalesGroup {
  dateKey: string;
  totalRevenue: number;
  cashRevenue: number;
  upiRevenue: number;
  udharRevenue: number;
  billsCount: number;
  totalBilledLadi: number;
  totalFreeLadi: number;
  itemsSold: {
    productId: string;
    productName: string;
    category: string;
    imageUrl?: string;
    packSize: number;
    billedPieces: number;
    freePieces: number;
    revenue: number;
    ordersCount: number;
  }[];
  bills: Bill[];
}

export const SalesReportSection: React.FC<SalesReportSectionProps> = ({
  bills,
  products,
  expenses = [],
  onOpenExpenseModal,
  lang,
  onViewBill,
}) => {
  const [timeRange, setTimeRange] = useState<SalesTimeRange>('monthly');
  const [viewMode, setViewMode] = useState<'datewise_items' | 'item_ranking' | 'charts'>(
    'datewise_items'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});
  const [expandedItemDatesMap, setExpandedItemDatesMap] = useState<Record<string, boolean>>({});
  const [showDayBillsMap, setShowDayBillsMap] = useState<Record<string, boolean>>({});

  // Product lookup map for category, packSize, and imageUrl
  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  // Filter bills by selected time range (Daily / Weekly / Monthly / All Time)
  const rangedBills = useMemo(() => {
    const now = new Date();
    const todayKey = getLocalDateKey(now.toISOString());

    const startOf7DaysAgo = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 6,
      0,
      0,
      0,
      0
    ).getTime();

    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    return bills.filter((b) => {
      if (timeRange === 'all_time') return true;
      const d = new Date(b.createdAt);
      if (isNaN(d.getTime())) return false;

      if (timeRange === 'daily') {
        return getLocalDateKey(b.createdAt) === todayKey;
      }
      if (timeRange === 'weekly') {
        return d.getTime() >= startOf7DaysAgo;
      }
      if (timeRange === 'monthly') {
        return d.getFullYear() === curYear && d.getMonth() === curMonth;
      }
      return true;
    });
  }, [bills, timeRange]);

  // Comprehensive Sales Aggregation (Overall KPIs, Category Breakdown, Date-wise Item Sales, and Item Ranking)
  const salesData = useMemo(() => {
    let totalRevenue = 0;
    let cashSales = 0;
    let upiSales = 0;
    let udharSales = 0;
    let totalBilledLadi = 0;
    let totalFreeLadi = 0;

    const categoryLadiMap = new Map<string, { ladi: number; revenue: number }>();
    const itemRankMap = new Map<string, AggregatedItemSale>();
    const dayGroupMap = new Map<string, DaySalesGroup>();

    const getOrCreateDayGroup = (dateKey: string): DaySalesGroup => {
      const existing = dayGroupMap.get(dateKey);
      if (existing) return existing;
      const created: DaySalesGroup = {
        dateKey,
        totalRevenue: 0,
        cashRevenue: 0,
        upiRevenue: 0,
        udharRevenue: 0,
        billsCount: 0,
        totalBilledLadi: 0,
        totalFreeLadi: 0,
        itemsSold: [],
        bills: [],
      };
      dayGroupMap.set(dateKey, created);
      return created;
    };

    rangedBills.forEach((bill) => {
      const dateKey = getLocalDateKey(bill.createdAt);
      const dayGrp = getOrCreateDayGroup(dateKey);

      totalRevenue += bill.totalAmount;
      dayGrp.totalRevenue += bill.totalAmount;
      dayGrp.billsCount += 1;
      dayGrp.bills.push(bill);

      if (bill.paymentMethod === 'cash') {
        cashSales += bill.totalAmount;
        dayGrp.cashRevenue += bill.totalAmount;
      } else if (bill.paymentMethod === 'upi') {
        upiSales += bill.totalAmount;
        dayGrp.upiRevenue += bill.totalAmount;
      } else {
        udharSales += bill.totalAmount;
        dayGrp.udharRevenue += bill.totalAmount;
      }

      // Process each item in the bill
      bill.items.forEach((item) => {
        const prod = productMap.get(item.productId);
        const category = prod?.category || (lang === 'hi' ? 'अन्य' : 'General');
        const packSize = item.packSize || prod?.packSize || 1;
        const billedLadi =
          item.totalPieces || item.cartonQty * packSize + item.pieceQty;
        const itemFreeLadi = item.freePieceQty || 0;

        totalBilledLadi += billedLadi;
        totalFreeLadi += itemFreeLadi;
        dayGrp.totalBilledLadi += billedLadi;
        dayGrp.totalFreeLadi += itemFreeLadi;

        // Category aggregation
        const catEntry = categoryLadiMap.get(category) || { ladi: 0, revenue: 0 };
        catEntry.ladi += billedLadi + itemFreeLadi;
        catEntry.revenue += item.totalAmount;
        categoryLadiMap.set(category, catEntry);

        // Day-level item aggregation
        let dayItem = dayGrp.itemsSold.find(
          (x) =>
            x.productId === item.productId ||
            x.productName.toLowerCase() === item.productName.toLowerCase()
        );
        if (!dayItem) {
          dayItem = {
            productId: item.productId,
            productName: item.productName,
            category,
            imageUrl: prod?.image,
            packSize,
            billedPieces: 0,
            freePieces: 0,
            revenue: 0,
            ordersCount: 0,
          };
          dayGrp.itemsSold.push(dayItem);
        }
        dayItem.billedPieces += billedLadi;
        dayItem.freePieces += itemFreeLadi;
        dayItem.revenue += item.totalAmount;
        dayItem.ordersCount += 1;

        // Overall Item Ranking aggregation
        const rankKey = item.productId || item.productName.toLowerCase();
        let rankItem = itemRankMap.get(rankKey);
        if (!rankItem) {
          rankItem = {
            productId: item.productId,
            productName: item.productName,
            category,
            imageUrl: prod?.image,
            packSize,
            billedPieces: 0,
            freePieces: 0,
            totalPiecesOut: 0,
            totalRevenue: 0,
            orderCount: 0,
            dateBreakdown: [],
          };
          itemRankMap.set(rankKey, rankItem);
        }
        rankItem.billedPieces += billedLadi;
        rankItem.freePieces += itemFreeLadi;
        rankItem.totalPiecesOut += billedLadi + itemFreeLadi;
        rankItem.totalRevenue += item.totalAmount;
        rankItem.orderCount += 1;

        let rankDateEntry = rankItem.dateBreakdown.find((d) => d.dateKey === dateKey);
        if (!rankDateEntry) {
          rankDateEntry = {
            dateKey,
            billedPieces: 0,
            freePieces: 0,
            revenue: 0,
            orders: 0,
          };
          rankItem.dateBreakdown.push(rankDateEntry);
        }
        rankDateEntry.billedPieces += billedLadi;
        rankDateEntry.freePieces += itemFreeLadi;
        rankDateEntry.revenue += item.totalAmount;
        rankDateEntry.orders += 1;
      });

      // Whole-cart scheme free Ladi (if any)
      if ((bill.cartSchemeFreeQty || 0) > 0) {
        const schemeFree = bill.cartSchemeFreeQty || 0;
        totalFreeLadi += schemeFree;
        dayGrp.totalFreeLadi += schemeFree;

        const schemeProd = bill.cartSchemeFreeProductId
          ? productMap.get(bill.cartSchemeFreeProductId)
          : undefined;
        const schemeCat =
          schemeProd?.category || (lang === 'hi' ? 'स्कीम फ्री' : 'Scheme Free');
        const catEntry = categoryLadiMap.get(schemeCat) || { ladi: 0, revenue: 0 };
        catEntry.ladi += schemeFree;
        categoryLadiMap.set(schemeCat, catEntry);
      }
    });

    // Sort day groups newest date first, and sort items within each day by highest revenue/quantity
    const dayGroups = Array.from(dayGroupMap.values())
      .map((grp) => {
        grp.itemsSold.sort(
          (a, b) => b.billedPieces - a.billedPieces || b.revenue - a.revenue
        );
        grp.bills.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        return grp;
      })
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));

    // Sort overall items ranking by highest pieces sold then revenue
    const itemRankings = Array.from(itemRankMap.values())
      .map((it) => {
        it.dateBreakdown.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
        return it;
      })
      .sort((a, b) => b.billedPieces - a.billedPieces || b.totalRevenue - a.totalRevenue);

    const categoryBreakdown = Array.from(categoryLadiMap.entries())
      .map(([category, stats]) => ({
        category,
        ladi: stats.ladi,
        revenue: stats.revenue,
      }))
      .sort((a, b) => b.ladi - a.ladi);

    const avgBillValue =
      rangedBills.length > 0 ? Math.round(totalRevenue / rangedBills.length) : 0;

    return {
      totalRevenue,
      cashSales,
      upiSales,
      udharSales,
      totalBilledLadi,
      totalFreeLadi,
      totalOutLadi: totalBilledLadi + totalFreeLadi,
      billsCount: rangedBills.length,
      avgBillValue,
      uniqueItemsSoldCount: itemRankings.length,
      categoryBreakdown,
      dayGroups,
      itemRankings,
    };
  }, [rangedBills, productMap, lang]);

  // All unique categories present in sales
  const availableCategories = useMemo(() => {
    return salesData.categoryBreakdown.map((c) => c.category);
  }, [salesData.categoryBreakdown]);

  // Filtered Day Groups (filters items inside each day if searchQuery or selectedCategory is active)
  const filteredDayGroups = useMemo(() => {
    return salesData.dayGroups
      .map((grp) => {
        const dateHeader = formatDateGroupHeader(grp.dateKey, lang);
        const dateMatchesSearch =
          searchQuery.trim() !== '' &&
          matchesSpaceInsensitive(searchQuery, dateHeader, grp.dateKey);

        const matchingItems = grp.itemsSold.filter((it) => {
          const catOk = selectedCategory === 'all' || it.category === selectedCategory;
          if (!catOk) return false;
          if (!searchQuery.trim() || dateMatchesSearch) return true;
          return matchesSpaceInsensitive(searchQuery, it.productName, it.category);
        });

        return {
          ...grp,
          itemsSold: matchingItems,
        };
      })
      .filter((grp) => grp.itemsSold.length > 0);
  }, [salesData.dayGroups, searchQuery, selectedCategory, lang]);

  // Filtered Item Rankings
  const filteredItemRankings = useMemo(() => {
    return salesData.itemRankings.filter((it) => {
      const catOk = selectedCategory === 'all' || it.category === selectedCategory;
      if (!catOk) return false;
      if (!searchQuery.trim()) return true;
      return matchesSpaceInsensitive(searchQuery, it.productName, it.category);
    });
  }, [salesData.itemRankings, searchQuery, selectedCategory]);

  const toggleDateCollapse = (dateKey: string) => {
    setCollapsedDates((prev) => ({
      ...prev,
      [dateKey]: !prev[dateKey],
    }));
  };

  const expandAllDates = () => {
    setCollapsedDates({});
  };

  const collapseAllDates = () => {
    const next: Record<string, boolean> = {};
    filteredDayGroups.forEach((g) => {
      next[g.dateKey] = true;
    });
    setCollapsedDates(next);
  };

  const formatBoxAndLadi = (pieces: number, packSize: number) => {
    if (packSize <= 1) return `${pieces} Ladi`;
    const { cartons, loosePieces } = decomposePieces(pieces, packSize);
    if (cartons > 0 && loosePieces > 0) {
      return `${cartons} Box + ${loosePieces} Ladi (${pieces} Ladi)`;
    }
    if (cartons > 0) {
      return `${cartons} Box (${pieces} Ladi)`;
    }
    return `${loosePieces} Ladi`;
  };

  const rangeTitleLabel =
    timeRange === 'daily'
      ? lang === 'hi'
        ? 'आज की बिक्री (Daily Sales)'
        : "Today's Daily Sales"
      : timeRange === 'weekly'
      ? lang === 'hi'
        ? 'साप्ताहिक बिक्री (Last 7 Days)'
        : 'Weekly Sales (Last 7 Days)'
      : timeRange === 'monthly'
      ? lang === 'hi'
        ? 'मासिक बिक्री (This Month)'
        : 'Monthly Sales (This Month)'
      : lang === 'hi'
      ? 'कुल बिक्री (All Time Sales)'
      : 'All-Time Total Sales';

  return (
    <div className="space-y-3">
      {/* 1. Time Range Selector Bar: Daily | Weekly | Monthly | All Time */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-2 shadow-2xs">
        <div className="flex items-center justify-between px-1.5 pb-1.5">
          <span className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Calendar className="w-3 h-3 text-emerald-600" />
            <span>
              {lang === 'hi' ? 'बिक्री की समयावधि चुनें:' : 'Select Sales Period:'}
            </span>
            <InfoTooltipBubble
              titleHi="बिक्री समयावधि (Sales Time Period)"
              titleEn="Sales Timeframe Filter"
              descHi="यहाँ से आप आज (Daily), पिछले 7 दिन (Weekly), इस महीने (Monthly) या अब तक की पूरी (All Time) बिक्री और आइटम रिपोर्ट देख सकते हैं।"
              descEn="Switch between Today (Daily), Last 7 Days (Weekly), This Month (Monthly), or All-Time sales & item movement."
              lang={lang}
            />
          </span>
          <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400">
            {salesData.billsCount} {lang === 'hi' ? 'बिल' : 'Bills'}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl">
          {(
            [
              { id: 'daily', hi: 'आज (Daily)', en: 'Daily' },
              { id: 'weekly', hi: 'हफ़्ता (7d)', en: 'Weekly' },
              { id: 'monthly', hi: 'महीना (Month)', en: 'Monthly' },
              { id: 'all_time', hi: 'पूरा (All)', en: 'All Time' },
            ] as { id: SalesTimeRange; hi: string; en: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setTimeRange(tab.id);
                setCollapsedDates({});
              }}
              className={`py-2 px-1.5 rounded-lg text-[11px] font-black transition truncate ${
                timeRange === tab.id
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800'
              }`}
            >
              {lang === 'hi' ? tab.hi : tab.en}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Main Sales Hero Banner with (i) Info Mini Bubbles */}
      <div className="bg-gradient-to-br from-emerald-800 via-teal-900 to-slate-900 text-white rounded-2xl p-4 shadow-md space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-200">
                {rangeTitleLabel}
              </span>
              <InfoTooltipBubble
                titleHi="कुल बिक्री रिपोर्ट (Total Sales Report)"
                titleEn="Total Sales Revenue"
                descHi="चुनी गई अवधि में आपकी दुकान से बने सभी बिलों (नकद, UPI और उधार) की कुल बिक्री राशि और कुल कितने लड़ी/बॉक्स माल बिका।"
                descEn="Total value of all goods sold across Cash, UPI, and Udhar bills during the selected timeframe."
                lang={lang}
                variant="dark"
              />
            </div>
            <div className="text-2xl font-black tracking-tight mt-0.5">
              ₹{salesData.totalRevenue.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-emerald-100 mt-0.5 flex items-center gap-1.5 flex-wrap font-semibold">
              <span>
                {salesData.billsCount} {lang === 'hi' ? 'बिल' : 'Bills'}
              </span>
              <span>•</span>
              <span>
                {salesData.uniqueItemsSoldCount}{' '}
                {lang === 'hi' ? 'तरह के आइटम बिके' : 'Unique Items Sold'}
              </span>
              <span>•</span>
              <span>
                {lang === 'hi' ? 'औसत बिल:' : 'Avg Bill:'} ₹
                {salesData.avgBillValue.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5 text-emerald-300" />
          </div>
        </div>

        {/* 3-Column Sales KPI Strip: Total Ladi Sold | Payment Split | Scheme Free Ladi */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/15 text-[11px]">
          <div className="bg-black/25 p-2 rounded-xl">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9px] font-bold text-emerald-200 uppercase truncate">
                {lang === 'hi' ? 'कुल बिकी लड़ी' : 'Total Ladi Sold'}
              </span>
              <InfoTooltipBubble
                titleHi="कुल बिकी लड़ी (Total Ladi Sold)"
                titleEn="Total Ladi Quantity Sold"
                descHi="चुनी गई अवधि में ग्राहकों को बेची गई कुल लड़ी संख्या (बॉक्स की लड़ी + खुली लड़ी मिलाकर)।"
                descEn="Total number of Ladi units sold across all bills (Carton boxes converted to Ladi + loose Ladi)."
                lang={lang}
                variant="dark"
              />
            </div>
            <span className="text-sm font-black text-white block mt-0.5">
              {salesData.totalBilledLadi.toLocaleString('en-IN')}{' '}
              <span className="text-[10px] font-bold text-emerald-300">Ladi</span>
            </span>
            {salesData.totalFreeLadi > 0 && (
              <span className="text-[9px] text-amber-300 font-bold block">
                +{salesData.totalFreeLadi} Free Ladi
              </span>
            )}
          </div>

          <div className="bg-black/25 p-2 rounded-xl">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9px] font-bold text-blue-200 uppercase truncate">
                {lang === 'hi' ? 'नकद / UPI बिक्री' : 'Cash / UPI'}
              </span>
              <InfoTooltipBubble
                titleHi="नकद व UPI बिक्री (Cash & UPI Sales)"
                titleEn="Cash & UPI Sales Split"
                descHi="कुल बिक्री में से कितने रुपये के बिल सीधे नकद (Cash) और कितने रुपये के बिल UPI पर बने।"
                descEn="Portion of total sales billed directly under Cash vs online UPI."
                lang={lang}
                variant="dark"
              />
            </div>
            <span className="text-[11px] font-black text-emerald-300 block mt-0.5 truncate">
              Cash: ₹{salesData.cashSales.toLocaleString('en-IN')}
            </span>
            <span className="text-[10px] font-bold text-blue-300 block truncate">
              UPI: ₹{salesData.upiSales.toLocaleString('en-IN')}
            </span>
          </div>

          <div className="bg-black/25 p-2 rounded-xl">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9px] font-bold text-amber-200 uppercase truncate">
                {lang === 'hi' ? 'उधार बिक्री' : 'Udhar Sales'}
              </span>
              <InfoTooltipBubble
                titleHi="उधार बिक्री (Udhar Credit Sales)"
                titleEn="Udhar Credit Sales"
                descHi="चुनी गई अवधि में उधार खाते (Udhar) पर बेचे गए माल की कुल बिल राशि।"
                descEn="Total amount of goods billed on credit (Udhar) during this period."
                lang={lang}
                variant="dark"
              />
            </div>
            <span className="text-sm font-black text-amber-300 block mt-0.5">
              ₹{salesData.udharSales.toLocaleString('en-IN')}
            </span>
            <span className="text-[9px] text-white/70 block">
              {salesData.totalRevenue > 0
                ? `${Math.round((salesData.udharSales / salesData.totalRevenue) * 100)}% of sales`
                : '0%'}
            </span>
          </div>
        </div>

        {/* Category-wise Ladi Sold Breakdown inside Hero */}
        {salesData.categoryBreakdown.length > 0 && (
          <div className="pt-2 border-t border-white/15 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-extrabold text-emerald-200 uppercase flex items-center gap-1">
                <Layers className="w-3 h-3" />
                <span>
                  {lang === 'hi'
                    ? 'कैटेगरी अनुसार बिकी लड़ी (Category Sales):'
                    : 'Category-wise Ladi Sold:'}
                </span>
                <InfoTooltipBubble
                  titleHi="कैटेगरी अनुसार बिकी लड़ी (Category-wise Ladi)"
                  titleEn="Category-wise Sales Breakdown"
                  descHi="किस कैटेगरी (जैसे नमकीन, बिस्किट, कन्फेक्शनरी आदि) की कुल कितनी लड़ी और कितने रुपये का माल बिका। किसी भी कैटेगरी पर टैप करके उसे फ़िल्टर करें।"
                  descEn="Shows how many Ladi and how much revenue came from each product category. Tap any category chip to filter items."
                  lang={lang}
                  variant="dark"
                />
              </span>
              {selectedCategory !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className="text-[10px] font-black text-amber-300 underline"
                >
                  {lang === 'hi' ? 'सभी दिखाएं' : 'Show All'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 border transition ${
                  selectedCategory === 'all'
                    ? 'bg-white text-slate-900 border-white'
                    : 'bg-black/25 text-white border-white/20 hover:bg-white/10'
                }`}
              >
                {lang === 'hi' ? 'सभी' : 'All'} ({salesData.totalOutLadi} Ladi)
              </button>
              {salesData.categoryBreakdown.map((cat) => (
                <button
                  key={cat.category}
                  type="button"
                  onClick={() =>
                    setSelectedCategory(
                      selectedCategory === cat.category ? 'all' : cat.category
                    )
                  }
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 border transition flex items-center gap-1 ${
                    selectedCategory === cat.category
                      ? 'bg-amber-400 text-slate-950 border-amber-300 font-black'
                      : 'bg-black/25 text-emerald-100 border-white/15 hover:bg-white/10'
                  }`}
                >
                  <span>{cat.category}:</span>
                  <span className="font-black">{cat.ladi} Ladi</span>
                  <span className="opacity-75">(₹{cat.revenue.toLocaleString('en-IN')})</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3. Sub-View Toggle: Date-wise Daily Item Sales vs Top Selling Items vs Visual Charts */}
      <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
        <button
          type="button"
          onClick={() => setViewMode('datewise_items')}
          className={`py-2 px-2 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1 transition ${
            viewMode === 'datewise_items'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {lang === 'hi' ? 'तारीख-वार आइटम' : 'Date-wise Items'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('item_ranking')}
          className={`py-2 px-2 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1 transition ${
            viewMode === 'item_ranking'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
          }`}
        >
          <Award className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {lang === 'hi'
              ? `टॉप आइटम (${salesData.uniqueItemsSoldCount})`
              : `Top Items (${salesData.uniqueItemsSoldCount})`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('charts')}
          className={`py-2 px-2 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1 transition ${
            viewMode === 'charts'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {lang === 'hi' ? 'ग्राफ़ (Charts)' : 'Charts'}
          </span>
        </button>
      </div>

      {/* 4. Search Bar & Expand/Collapse All Controls (Only for item views) */}
      {viewMode !== 'charts' && (
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'आइटम का नाम, कैटेगरी या तारीख खोजें...'
                  : 'Search item name, category, or date...'
              }
              className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-7 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500 shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {viewMode === 'datewise_items' && filteredDayGroups.length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={expandAllDates}
                className="px-2 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-emerald-400 transition"
              >
                {lang === 'hi' ? 'सब खोलें' : 'Expand All'}
              </button>
              <button
                type="button"
                onClick={collapseAllDates}
                className="px-2 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
              >
                {lang === 'hi' ? 'सब बंद' : 'Collapse All'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* 5. VIEW MODE 1: DATE-WISE DAILY ITEM SALES (Grouped by Date with Expand/Collapse) */}
      {viewMode === 'datewise_items' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 uppercase tracking-wide flex items-center gap-1.5">
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {lang === 'hi'
                  ? 'तारीख अनुसार: किस दिन कौन-सा आइटम कितना बिका'
                  : 'Date-wise: Which Item Sold How Much Each Day'}
              </span>
              <InfoTooltipBubble
                titleHi="तारीख अनुसार आइटम बिक्री (Daily Item Sales)"
                titleEn="Date-wise Item Sales Breakdown"
                descHi="यहाँ हर तारीख के ग्रुप के अंदर उस दिन बिके सारे आइटम, उनकी कुल लड़ी/बॉक्स संख्या और उस आइटम से हुई कुल बिक्री राशि दिखती है।"
                descEn="Grouped by date: shows every product sold on each day, exact Box/Ladi quantity sold, and revenue earned per item."
                lang={lang}
              />
            </span>
            <span className="text-[10px] font-bold text-slate-400">
              {filteredDayGroups.length} {lang === 'hi' ? 'दिन' : 'Days'}
            </span>
          </div>

          {filteredDayGroups.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-slate-800 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-400 space-y-1.5">
              <Package className="w-8 h-8 mx-auto opacity-40 text-emerald-600" />
              <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {lang === 'hi'
                  ? 'इस समयावधि में कोई बिक्री रिकॉर्ड नहीं मिला।'
                  : 'No sales records found for this timeframe.'}
              </p>
              {timeRange === 'daily' && (
                <button
                  type="button"
                  onClick={() => setTimeRange('monthly')}
                  className="mt-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-black"
                >
                  {lang === 'hi' ? 'इस महीने की बिक्री देखें' : 'View This Month Sales'}
                </button>
              )}
            </div>
          ) : (
            filteredDayGroups.map((dayGrp) => {
              const isCollapsed = Boolean(collapsedDates[dayGrp.dateKey]);
              const showBillsForDay = Boolean(showDayBillsMap[dayGrp.dateKey]);

              return (
                <div
                  key={dayGrp.dateKey}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 overflow-hidden shadow-2xs"
                >
                  {/* Collapsible Date Group Header */}
                  <button
                    type="button"
                    onClick={() => toggleDateCollapse(dayGrp.dateKey)}
                    className="w-full bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-xs font-black tracking-wide block truncate">
                          {formatDateGroupHeader(dayGrp.dateKey, lang)}
                        </span>
                        <span className="text-[10px] text-emerald-200 font-semibold block">
                          {dayGrp.itemsSold.length}{' '}
                          {lang === 'hi' ? 'आइटम बिके' : 'Items'} •{' '}
                          {dayGrp.totalBilledLadi} Ladi
                          {dayGrp.totalFreeLadi > 0 ? ` (+${dayGrp.totalFreeLadi} Free)` : ''} •{' '}
                          {dayGrp.billsCount} {lang === 'hi' ? 'बिल' : 'Bills'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <span className="text-[9px] font-bold text-slate-300 uppercase block">
                          {lang === 'hi' ? 'कुल बिक्री' : 'Day Sales'}
                        </span>
                        <span className="text-xs font-black text-emerald-300">
                          ₹{dayGrp.totalRevenue.toLocaleString('en-IN')}
                        </span>
                      </div>
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4 text-emerald-200" />
                      ) : (
                        <ChevronUp className="w-4 h-4 text-emerald-200" />
                      )}
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="p-2.5 space-y-2.5">
                      {/* Day Payment Split Mini Bar */}
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700 text-[10px] font-bold">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-0.5">
                            <Banknote className="w-3 h-3" /> Cash: ₹
                            {dayGrp.cashRevenue.toLocaleString('en-IN')}
                          </span>
                          <span>•</span>
                          <span className="text-blue-700 dark:text-blue-400 flex items-center gap-0.5">
                            <Smartphone className="w-3 h-3" /> UPI: ₹
                            {dayGrp.upiRevenue.toLocaleString('en-IN')}
                          </span>
                          <span>•</span>
                          <span className="text-amber-700 dark:text-amber-400 flex items-center gap-0.5">
                            <CreditCard className="w-3 h-3" /> Udhar: ₹
                            {dayGrp.udharRevenue.toLocaleString('en-IN')}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setShowDayBillsMap((prev) => ({
                              ...prev,
                              [dayGrp.dateKey]: !prev[dayGrp.dateKey],
                            }))
                          }
                          className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-extrabold shrink-0 hover:border-emerald-500"
                        >
                          {showBillsForDay
                            ? lang === 'hi'
                              ? 'आइटम देखें'
                              : 'Show Items'
                            : lang === 'hi'
                            ? `बिल देखें (${dayGrp.billsCount})`
                            : `View Bills (${dayGrp.billsCount})`}
                        </button>
                      </div>

                      {!showBillsForDay ? (
                        /* List of Items Sold on That Specific Date */
                        <div className="space-y-1.5">
                          {dayGrp.itemsSold.map((item, idx) => (
                            <div
                              key={`${dayGrp.dateKey}-${item.productId}-${idx}`}
                              className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {item.imageUrl ? (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.productName}
                                    className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-black text-xs flex items-center justify-center shrink-0">
                                    #{idx + 1}
                                  </div>
                                )}

                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-black text-xs text-slate-900 dark:text-white truncate">
                                      {item.productName}
                                    </span>
                                    <span className="px-1.5 py-0.2 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-[9px] font-bold">
                                      {item.category}
                                    </span>
                                  </div>

                                  <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                                    <span>
                                      {formatBoxAndLadi(item.billedPieces, item.packSize)}
                                    </span>
                                    {item.freePieces > 0 && (
                                      <span className="px-1.5 py-0.2 rounded bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300 text-[9px] font-black flex items-center gap-0.5">
                                        <Gift className="w-2.5 h-2.5" /> +{item.freePieces} Free
                                      </span>
                                    )}
                                    <span className="text-[10px] text-slate-400 font-semibold">
                                      • {item.ordersCount}{' '}
                                      {lang === 'hi' ? 'बिल में' : 'bills'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <span className="font-black text-xs text-slate-900 dark:text-white block">
                                  ₹{item.revenue.toLocaleString('en-IN')}
                                </span>
                                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                                  {item.billedPieces + item.freePieces} Ladi
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        /* Bills of That Specific Date */
                        <div className="space-y-1.5">
                          {dayGrp.bills.map((b) => (
                            <div
                              key={b.id}
                              onClick={() => onViewBill && onViewBill(b)}
                              className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 cursor-pointer transition flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span className="font-black text-xs text-slate-900 dark:text-white truncate min-w-0">
                                    {b.customerName || 'Cash Customer'}
                                  </span>
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 shrink-0 whitespace-nowrap">
                                    {b.paymentMethod}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                  <span className="whitespace-nowrap">
                                    {new Date(b.createdAt).toLocaleTimeString('en-IN', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                  <span>•</span>
                                  <span className="font-mono whitespace-nowrap">{b.billNumber}</span>
                                  <span>•</span>
                                  <span className="whitespace-nowrap">
                                    {b.items.length} {lang === 'hi' ? 'आइटम' : 'Items'}
                                  </span>
                                </div>
                              </div>
                              <span className="font-black text-xs text-slate-900 dark:text-white shrink-0 whitespace-nowrap">
                                ₹{b.totalAmount.toLocaleString('en-IN')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 6. VIEW MODE 2: OVERALL TOP SELLING ITEMS RANKING (With Per-Item Date Breakdown) */}
      {viewMode === 'item_ranking' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 uppercase tracking-wide flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-amber-500" />
              <span>
                {lang === 'hi'
                  ? 'सबसे ज़्यादा बिकने वाले आइटम (Top Selling Items)'
                  : 'Top Selling Items Ranking'}
              </span>
              <InfoTooltipBubble
                titleHi="आइटम बिक्री रैंकिंग (Top Selling Products)"
                titleEn="Product Sales Ranking"
                descHi="चुनी गई समयावधि में कौन-सा आइटम कुल कितनी लड़ी/बॉक्स बिका और उससे कुल कितने रुपये की बिक्री हुई। किसी भी आइटम पर टैप करके उसकी तारीख-वार बिक्री भी देख सकते हैं।"
                descEn="Ranks products by total quantity and revenue sold. Tap any product card to see its date-by-date sales history."
                lang={lang}
              />
            </span>
            <span className="text-[10px] font-bold text-slate-400">
              {filteredItemRankings.length} {lang === 'hi' ? 'आइटम' : 'Items'}
            </span>
          </div>

          {filteredItemRankings.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-slate-800 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-400 font-bold text-xs">
              {lang === 'hi'
                ? 'कोई आइटम बिक्री रिकॉर्ड नहीं मिला।'
                : 'No item sales found.'}
            </div>
          ) : (
            filteredItemRankings.map((item, idx) => {
              const isDatesOpen = Boolean(expandedItemDatesMap[item.productId || item.productName]);
              const revenueSharePct =
                salesData.totalRevenue > 0
                  ? Math.round((item.totalRevenue / salesData.totalRevenue) * 100)
                  : 0;

              return (
                <div
                  key={item.productId || item.productName}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 overflow-hidden shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedItemDatesMap((prev) => ({
                        ...prev,
                        [item.productId || item.productName]: !prev[
                          item.productId || item.productName
                        ],
                      }))
                    }
                    className="w-full p-3 text-left flex items-center justify-between gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl font-black text-xs flex items-center justify-center shrink-0 ${
                          idx === 0
                            ? 'bg-amber-400 text-slate-950 shadow-2xs'
                            : idx === 1
                            ? 'bg-slate-300 text-slate-900'
                            : idx === 2
                            ? 'bg-amber-700/80 text-white'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        #{idx + 1}
                      </div>

                      {item.imageUrl && (
                        <img
                          src={item.imageUrl}
                          alt={item.productName}
                          className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-xs text-slate-900 dark:text-white truncate">
                            {item.productName}
                          </span>
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[9px] font-bold">
                            {item.category}
                          </span>
                        </div>
                        <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {formatBoxAndLadi(item.billedPieces, item.packSize)}
                          {item.freePieces > 0 ? ` (+${item.freePieces} Free)` : ''}
                        </div>
                        <div className="text-[10px] text-slate-400 font-semibold">
                          {item.orderCount} {lang === 'hi' ? 'बार बिका' : 'orders'} •{' '}
                          {item.dateBreakdown.length} {lang === 'hi' ? 'दिन' : 'days'} •{' '}
                          {revenueSharePct}% {lang === 'hi' ? 'बिक्री हिस्सा' : 'of sales'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <span className="font-black text-sm text-slate-900 dark:text-white block">
                          ₹{item.totalRevenue.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block">
                          {lang === 'hi' ? 'तारीख-वार देखें' : 'Day-wise'}
                        </span>
                      </div>
                      {isDatesOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {/* Collapsible Date-wise Sales Breakdown for This Specific Item */}
                  {isDatesOpen && (
                    <div className="px-3 pb-3 pt-1.5 border-t border-slate-100 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5">
                      <span className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 block">
                        {lang === 'hi'
                          ? `${item.productName} — किस तारीख को कितना बिका:`
                          : `${item.productName} — Date-wise Sales History:`}
                      </span>
                      {item.dateBreakdown.map((d) => (
                        <div
                          key={d.dateKey}
                          className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between text-xs"
                        >
                          <div>
                            <span className="font-bold text-slate-800 dark:text-slate-200 block">
                              {formatDateGroupHeader(d.dateKey, lang)}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {formatBoxAndLadi(d.billedPieces, item.packSize)}
                              {d.freePieces > 0 ? ` (+${d.freePieces} Free)` : ''} • {d.orders}{' '}
                              {lang === 'hi' ? 'बिल' : 'bills'}
                            </span>
                          </div>
                          <span className="font-black text-emerald-700 dark:text-emerald-400">
                            ₹{d.revenue.toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 7. VIEW MODE 3: VISUAL SALES, UDHAR & COLLECTION CHARTS (Merged cleanly inside Sales) */}
      {viewMode === 'charts' && (
        <div className="space-y-3">
          <RechartsAnalyticsSection
            bills={rangedBills}
            allBills={bills}
            products={products}
            expenses={expenses}
            onOpenExpenseModal={onOpenExpenseModal}
            lang={lang}
          />
        </div>
      )}
    </div>
  );
};
