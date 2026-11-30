import React, { useState, useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bill, Expense, PaymentRecord, Product, ShopSettings } from '../../types';
import { decomposePieces } from '../../utils/stockLogic';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import {
  Calendar,
  CreditCard,
  TrendingUp,
  Boxes,
  CheckCircle,
  Phone,
  UserCheck,
  Share2,
  DollarSign,
  Download,
  AlertCircle,
  Trash2,
  BarChart3,
  ReceiptText,
  Plus,
  Coffee,
  Truck,
  Users,
} from 'lucide-react';
import { shareViaWhatsApp } from '../../utils/printerService';
import { generateBillPDF } from '../../utils/pdfGenerator';
import { SalesAnalyticsGraphs } from './SalesAnalyticsGraphs';
import { RechartsAnalyticsSection } from './RechartsAnalyticsSection';
import { EXPENSE_CATEGORIES } from '../expenses/ExpenseModal';
import { PartPaymentModal } from './PartPaymentModal';
import { CustomerLedgerModal } from './CustomerLedgerModal';
import { ProfitAnalysisSection } from './ProfitAnalysisSection';
import { PaymentModeDetailModal, BreakdownMode } from './PaymentModeDetailModal';
import { StoreReportKhataDetailModal } from './StoreReportKhataDetailModal';
import { TotalCollectionDetailModal } from './TotalCollectionDetailModal';
import { SalesReportSection } from './SalesReportSection';
import { InfoTooltipBubble } from '../common/InfoTooltipBubble';
import { getLocalDateKey, formatDateGroupHeader } from '../../utils/dateUtils';
import {
  Wallet,
  User,
  History,
  ArrowDownRight,
  BookOpen,
  FileText,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  ShoppingBag,
} from 'lucide-react';

interface ReportsScreenProps {
  bills: Bill[];
  products: Product[];
  settings: ShopSettings;
  expenses?: Expense[];
  initialTab?: 'graphs' | 'sales' | 'daily' | 'expenses' | 'profit' | 'udhar' | 'stock' | 'collections';
  onOpenExpenseModal?: () => void;
  onDeleteExpense?: (id: string) => void;
  onSettleUdhar: (billId: string) => void;
  onRecordPartPayment?: (payment: {
    billId?: string;
    customerName: string;
    customerPhone?: string;
    amount: number;
    paymentMethod: 'cash' | 'upi';
    notes?: string;
  }) => void;
  onViewBill?: (bill: Bill) => void;
  onDeleteBill?: (billId: string) => void;
  lang: 'hi' | 'en';
}

export const ReportsScreen: React.FC<ReportsScreenProps> = ({
  bills,
  products,
  settings,
  expenses = [],
  initialTab,
  onOpenExpenseModal,
  onDeleteExpense,
  onSettleUdhar,
  onRecordPartPayment,
  onViewBill,
  onDeleteBill,
  lang,
}) => {
  // Default tab is 'daily' (Bills) as requested
  const [activeReportTab, setActiveReportTab] = useState<
    'graphs' | 'sales' | 'daily' | 'expenses' | 'profit' | 'udhar' | 'stock' | 'collections'
  >(initialTab || 'daily');

  // Synchronize tab if navigated from outside (e.g. Dashboard Today's Collection click)
  useEffect(() => {
    if (initialTab) {
      setActiveReportTab(initialTab);
    }
  }, [initialTab]);

  const [udharFilterQuery, setUdharFilterQuery] = useState('');
  const [billSearchQuery, setBillSearchQuery] = useState('');
  const [deletingBillId, setDeletingBillId] = useState<string | null>(null);
  const [collectionViewMode, setCollectionViewMode] = useState<'datewise' | 'customers'>('datewise');
  const [collectionKindFilter, setCollectionKindFilter] = useState<'all' | 'udhar' | 'direct'>('all');

  // Date group collapse/expand states across tabs
  const [collapsedBillDates, setCollapsedBillDates] = useState<Record<string, boolean>>({});
  const [collapsedUdharDates, setCollapsedUdharDates] = useState<Record<string, boolean>>({});
  const [collapsedCollectionDates, setCollapsedCollectionDates] = useState<Record<string, boolean>>({});
  const [collapsedExpenseDates, setCollapsedExpenseDates] = useState<Record<string, boolean>>({});

  // Customer Ledger Modal State
  const [selectedLedgerCustomer, setSelectedLedgerCustomer] = useState<{ name: string; phone?: string } | null>(null);

  // Payment Mode Breakdown Pop-up State (Cash / UPI / Udhar / Jama)
  const [selectedBreakdownMode, setSelectedBreakdownMode] = useState<BreakdownMode | null>(null);

  // Store Reports & Khata Full Summary Pop-up State
  const [isStoreKhataDetailOpen, setIsStoreKhataDetailOpen] = useState<boolean>(false);

  // Total Received Payment & Day-wise Net After Expense Pop-up State
  const [isTotalCollectionDetailOpen, setIsTotalCollectionDetailOpen] = useState<boolean>(false);

  // Part Payment Modal State
  const [activePaymentTarget, setActivePaymentTarget] = useState<{
    bill: Bill | null;
    customerName: string;
    customerPhone?: string;
  } | null>(null);

  // Daily Sales calculation
  const totalSales = bills.reduce((acc, b) => acc + b.totalAmount, 0);

  // Collect all part payments across Udhar & Old Pad Udhar bills
  const allPartPayments: PaymentRecord[] = [];
  bills.forEach((b) => {
    if (b.payments && b.payments.length > 0) {
      allPartPayments.push(...b.payments);
    }
  });

  const partPaymentsCash = allPartPayments
    .filter((p) => p.paymentMethod === 'cash')
    .reduce((acc, p) => acc + p.amount, 0);
  const partPaymentsUpi = allPartPayments
    .filter((p) => p.paymentMethod === 'upi')
    .reduce((acc, p) => acc + p.amount, 0);

  const directCashBillsTotal = bills
    .filter((b) => b.paymentMethod === 'cash')
    .reduce((acc, b) => acc + b.totalAmount, 0);

  const directUpiBillsTotal = bills
    .filter((b) => b.paymentMethod === 'upi')
    .reduce((acc, b) => acc + b.totalAmount, 0);

  const directBillsPaidTotal = directCashBillsTotal + directUpiBillsTotal;

  const cashSales = directCashBillsTotal + partPaymentsCash;
  const upiSales = directUpiBillsTotal + partPaymentsUpi;

  // True Pending Udhar (Total billed minus all part payments received)
  const udharTotal = bills
    .filter((b) => b.paymentMethod === 'udhar' && !b.isUdharPaid)
    .reduce((acc, b) => {
      const paid = b.paidAmount || 0;
      return acc + Math.max(0, b.totalAmount - paid);
    }, 0);

  // Total Udhar Recovered / Collected
  const udharRecoveredTotal = bills.reduce((acc, b) => {
    if (b.paymentMethod === 'udhar') {
      const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
      return acc + paid;
    }
    return acc;
  }, 0);

  // Total Money Collected (Direct Cash/UPI Bills + Udhar Collections)
  const totalAllCollections = directBillsPaidTotal + udharRecoveredTotal;

  // Total Expenses calculation
  const totalExpenseAmount = expenses.reduce((acc, e) => acc + e.amount, 0);

  // This Month's Store Report Khata Summary (shown on the top Store Report Khata banner)
  const thisMonthReport = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const monthNameHi = now.toLocaleDateString('hi-IN', { month: 'long', year: 'numeric' });
    const monthNameEn = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    const isSameMonth = (isoStr?: string) => {
      if (!isoStr) return false;
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return false;
      return d.getFullYear() === curYear && d.getMonth() === curMonth;
    };

    const monthBills = bills.filter((b) => isSameMonth(b.createdAt));
    const monthSales = monthBills.reduce((acc, b) => acc + b.totalAmount, 0);

    const monthDirectCash = monthBills
      .filter((b) => b.paymentMethod === 'cash')
      .reduce((acc, b) => acc + b.totalAmount, 0);
    const monthDirectUpi = monthBills
      .filter((b) => b.paymentMethod === 'upi')
      .reduce((acc, b) => acc + b.totalAmount, 0);

    let monthUdharCash = 0;
    let monthUdharUpi = 0;
    bills.forEach((b) => {
      if (b.payments && b.payments.length > 0) {
        b.payments.forEach((p) => {
          const pTime = p.createdAt || p.date || b.updatedAt || b.createdAt;
          if (!isSameMonth(pTime)) return;
          if (p.paymentMethod === 'upi') {
            monthUdharUpi += p.amount;
          } else {
            monthUdharCash += p.amount;
          }
        });
      } else if (b.paymentMethod === 'udhar' && b.isUdharPaid) {
        const sTime = b.updatedAt || b.createdAt;
        if (isSameMonth(sTime)) {
          monthUdharCash += b.totalAmount;
        }
      }
    });

    const monthExpenses = expenses
      .filter((e) => isSameMonth(e.date || e.createdAt))
      .reduce((acc, e) => acc + e.amount, 0);

    return {
      monthNameHi,
      monthNameEn,
      billsCount: monthBills.length,
      totalSales: monthSales,
      cashSales: monthDirectCash + monthUdharCash,
      upiSales: monthDirectUpi + monthUdharUpi,
      expenseAmount: monthExpenses,
    };
  }, [bills, expenses]);

  // Udhar / Khata Bills
  const outstandingBills = useMemo(() => {
    let list = bills.filter((b) => b.paymentMethod === 'udhar' && !b.isUdharPaid);
    if (udharFilterQuery.trim()) {
      list = list.filter((b) =>
        matchesSpaceInsensitive(udharFilterQuery, b.customerName, b.customerPhone, b.billNumber)
      );
    }
    return list;
  }, [bills, udharFilterQuery]);

  // Bills search by customer name, bill number, payment method, or date (space-insensitive) — always sorted newest-first
  const filteredBills = useMemo(() => {
    const sorted = [...bills].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (!billSearchQuery.trim()) return sorted;
    return sorted.filter((b) => {
      const d = new Date(b.createdAt);
      const localDateStr = d.toLocaleDateString().toLowerCase();
      const isoStr = b.createdAt.toLowerCase();
      const monthNamesEn = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
      const monthName = monthNamesEn[d.getMonth()] || '';
      const dayStr = String(d.getDate());
      const yearStr = String(d.getFullYear());
      const customDateStr = `${dayStr} ${monthName} ${yearStr}`.toLowerCase();

      return matchesSpaceInsensitive(
        billSearchQuery,
        b.customerName,
        b.customerPhone,
        b.billNumber,
        b.paymentMethod,
        localDateStr,
        isoStr,
        customDateStr
      );
    });
  }, [bills, billSearchQuery]);

  // Stock Report metrics
  let totalGodownCartons = 0;
  let totalGodownPieces = 0;
  let totalStockPurchaseCost = 0;
  let totalStockSaleValue = 0;

  products.forEach((p) => {
    totalGodownPieces += p.totalPieces;
    const { cartons } = decomposePieces(p.totalPieces, p.packSize);
    totalGodownCartons += cartons;
    const costPerPiece = p.purchaseRateCarton / (p.packSize || 1);
    totalStockPurchaseCost += p.totalPieces * costPerPiece;
    totalStockSaleValue += p.totalPieces * p.salePricePiece;
  });

  return (
    <div className="space-y-3 pb-24">
      {isStoreKhataDetailOpen ? (
        /* FULL-PAGE STORE REPORT KHATA VIEW (No Popup — Opens as Full Page on Click!) */
        <StoreReportKhataDetailModal
          isOpen={isStoreKhataDetailOpen}
          isFullPage={true}
          initialScope="this_month"
          onClose={() => setIsStoreKhataDetailOpen(false)}
          bills={bills}
          expenses={expenses}
          lang={lang}
          onViewBill={onViewBill}
          onOpenCustomerLedger={(name, phone) => {
            setSelectedLedgerCustomer({ name, phone });
          }}
          onOpenBreakdownMode={(mode) => {
            setSelectedBreakdownMode(mode);
          }}
        />
      ) : (
        <>
          {/* Top Banner: Store Report Khata (Shows THIS MONTH'S Report & opens Full Page on click) */}
          <div
            onClick={() => setIsStoreKhataDetailOpen(true)}
            className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-2xl p-4 text-white shadow-md cursor-pointer hover:ring-2 hover:ring-indigo-400/60 transition active:scale-[0.99]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wide">
                    {lang === 'hi'
                      ? `इस महीने का दुकान खाता (${thisMonthReport.monthNameHi})`
                      : `Store Khata Report — This Month (${thisMonthReport.monthNameEn})`}
                  </span>
                  <InfoTooltipBubble
                    titleHi="इस महीने का दुकान खाता (This Month's Store Khata)"
                    titleEn="Store Khata Report (This Month)"
                    descHi="यह चालू महीने की कुल बिलिंग, नकद व UPI वसूली और इस महीने के खर्च दिखाता है। इस कार्ड पर टैप करने पर पूरे पेज में महीने का विस्तृत हिसाब खुल जाएगा।"
                    descEn="Displays current month's billed sales, Cash/UPI collections, and monthly expenses. Tap anywhere on this card to open the full-page detailed Khata report."
                    lang={lang}
                    variant="light"
                    align="left"
                  />
                  <span className="px-1.5 py-0.2 rounded bg-white/15 text-[9px] text-indigo-200 font-extrabold">
                    {lang === 'hi' ? 'फुल पेज खोलें ↗' : 'Open Full Page ↗'}
                  </span>
                </div>
                <h2 className="text-xl font-black mt-0.5 tracking-tight">
                  ₹{thisMonthReport.totalSales.toLocaleString('en-IN')}
                </h2>
                <div className="text-xs text-slate-300 mt-0.5 flex flex-wrap gap-1.5 items-center">
                  <span>
                    {thisMonthReport.billsCount} {lang === 'hi' ? 'बिल (इस माह)' : 'Bills (This Month)'}
                  </span>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedBreakdownMode('cash');
                    }}
                    className="text-emerald-400 hover:underline font-semibold cursor-pointer"
                  >
                    Cash: ₹{thisMonthReport.cashSales.toLocaleString('en-IN')}
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedBreakdownMode('upi');
                    }}
                    className="text-blue-400 hover:underline font-semibold cursor-pointer"
                  >
                    UPI: ₹{thisMonthReport.upiSales.toLocaleString('en-IN')}
                  </button>
                  <span>•</span>
                  <span className="text-rose-400 font-bold">
                    Exp: ₹{thisMonthReport.expenseAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div
                className="flex items-center gap-1.5 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setActiveReportTab('sales')}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1 transition active:scale-95 shadow-xs ${
                    activeReportTab === 'sales'
                      ? 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-400'
                      : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                  title="Sales & Item Breakdown"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'बिक्री' : 'Sales'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveReportTab('profit')}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1 transition active:scale-95 shadow-xs ${
                    activeReportTab === 'profit'
                      ? 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-400'
                      : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                  title="Profit Analysis"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'मुनाफ़ा' : 'Profit'}</span>
                </button>
              </div>
            </div>
          </div>

      {/* Report Type Selector Tabs - Horizontally Scrollable with larger tap targets */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth p-1.5 bg-slate-100 dark:bg-slate-800/90 rounded-2xl">
        {/* 1. Sales (Daily / Weekly / Monthly / All-Time & Item Sales) */}
        <button
          type="button"
          onClick={() => setActiveReportTab('sales')}
          className={`px-3.5 py-2.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 active:scale-95 transition ${
            activeReportTab === 'sales'
              ? 'bg-emerald-600 text-white shadow-xs font-black'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-700/50'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? 'बिक्री (Sales)' : 'Sales'}</span>
        </button>

        {/* 2. Bills */}
        <button
          type="button"
          onClick={() => setActiveReportTab('daily')}
          className={`px-3.5 py-2.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 active:scale-95 transition ${
            activeReportTab === 'daily'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-black'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-700/50'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? 'बिल' : 'Bills'}</span>
        </button>

        {/* 3. Graphs */}
        <button
          type="button"
          onClick={() => setActiveReportTab('graphs')}
          className={`px-3.5 py-2.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 active:scale-95 transition ${
            activeReportTab === 'graphs'
              ? 'bg-emerald-600 text-white shadow-xs font-black'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-700/50'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? 'ग्राफ़' : 'Graphs'}</span>
        </button>

        {/* 3. Expenses */}
        <button
          type="button"
          onClick={() => setActiveReportTab('expenses')}
          className={`px-3.5 py-2.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 active:scale-95 transition ${
            activeReportTab === 'expenses'
              ? 'bg-rose-600 text-white shadow-xs font-black'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-700/50'
          }`}
        >
          <ReceiptText className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? 'दुकान खर्च' : 'Expenses'}</span>
        </button>

        {/* 4. Profit Analysis (New Tab) */}
        <button
          type="button"
          onClick={() => setActiveReportTab('profit')}
          className={`px-3.5 py-2.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 active:scale-95 transition ${
            activeReportTab === 'profit'
              ? 'bg-emerald-700 text-white shadow-xs font-black ring-2 ring-emerald-400'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-700/50'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? 'मुनाफ़ा विश्लेषण' : 'Profit Analysis'}</span>
        </button>

        {/* 5. Udhar */}
        <button
          type="button"
          onClick={() => setActiveReportTab('udhar')}
          className={`px-3.5 py-2.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 relative active:scale-95 transition ${
            activeReportTab === 'udhar'
              ? 'bg-amber-500 text-slate-950 shadow-xs font-black'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-700/50'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? 'उधार' : 'Udhar'}</span>
          {outstandingBills.length > 0 && (
            <span className="px-1.5 py-0.2 text-[9px] font-black bg-rose-600 text-white rounded-full">
              {outstandingBills.length}
            </span>
          )}
        </button>

        {/* 5. Stock */}
        <button
          type="button"
          onClick={() => setActiveReportTab('stock')}
          className={`px-3.5 py-2.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 active:scale-95 transition ${
            activeReportTab === 'stock'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-black'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-700/50'
          }`}
        >
          <Boxes className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? 'स्टॉक' : 'Stock'}</span>
        </button>

        {/* 6. Collections (Right next to Stock!) */}
        <button
          type="button"
          onClick={() => setActiveReportTab('collections')}
          className={`px-3.5 py-2.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 active:scale-95 transition ${
            activeReportTab === 'collections'
              ? 'bg-teal-600 text-white shadow-xs font-black ring-2 ring-teal-400'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-700/50'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? 'कलेक्शन (वसूली)' : 'Collections'}</span>
        </button>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeReportTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="space-y-3"
        >
          {/* 0. SALES & UDHARI GRAPHS TAB */}
          {activeReportTab === 'graphs' && (
        <div className="space-y-4">
          <RechartsAnalyticsSection
            bills={bills}
            products={products}
            expenses={expenses}
            onOpenExpenseModal={onOpenExpenseModal}
            lang={lang}
          />

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <span className="text-[11px] font-black text-slate-800 dark:text-slate-200 uppercase tracking-wide block px-1">
              {lang === 'hi' ? 'दैनिक/मासिक/तिमाही तुलना व उधार ट्रैकर' : 'Timeframe Filters & Udhar Tracker'}
            </span>
            <SalesAnalyticsGraphs
              bills={bills}
              products={products}
              settings={settings}
              lang={lang}
            />
          </div>
        </div>
      )}

      {/* EXPENSES TAB */}
      {activeReportTab === 'expenses' && (
        <div className="space-y-3">
          {/* Expense KPI Banner */}
          <div className="bg-gradient-to-r from-rose-600 to-amber-600 rounded-2xl p-4 text-white shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-rose-100 uppercase tracking-wide">
                {lang === 'hi' ? 'कुल दर्ज दुकान खर्च' : 'Total Recorded Expenses'}
              </span>
              <div className="text-xl font-black mt-0.5">
                ₹{totalExpenseAmount.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-rose-100 mt-0.5">
                {expenses.length} {lang === 'hi' ? 'खर्च प्रविष्टियाँ (चाय, भाड़ा, मजदूरी)' : 'entries logged'}
              </div>
            </div>

            {onOpenExpenseModal && (
              <button
                type="button"
                onClick={onOpenExpenseModal}
                className="bg-white text-rose-700 hover:bg-rose-50 text-xs font-black px-3 py-2 rounded-xl shadow-xs active:scale-95 transition flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4 text-rose-600" />
                <span>{lang === 'hi' ? 'नया खर्च' : 'Add Expense'}</span>
              </button>
            )}
          </div>

          {/* Category breakdown pills */}
          <div className="grid grid-cols-3 gap-2">
            {EXPENSE_CATEGORIES.slice(0, 3).map((cat) => {
              const catTotal = expenses
                .filter((e) => e.category === cat.key)
                .reduce((acc, curr) => acc + curr.amount, 0);
              const Icon = cat.icon;
              return (
                <div
                  key={cat.key}
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-xl p-2.5 text-center shadow-2xs"
                >
                  <div className="flex items-center justify-center mb-1">
                    <div className={`w-6 h-6 rounded-md flex items-center justify-center ${cat.color}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block truncate">
                    {lang === 'hi' ? cat.labelHi : cat.labelEn}
                  </span>
                  <div className="text-xs font-black text-slate-900 dark:text-white mt-0.5">
                    ₹{catTotal.toLocaleString('en-IN')}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Expenses Log List (Date-grouped & Collapsible) */}
          <div className="space-y-2">
            {(() => {
              const sortedExpenses = [...expenses].sort(
                (a, b) =>
                  new Date(b.date || b.createdAt).getTime() -
                  new Date(a.date || a.createdAt).getTime()
              );

              const expenseDateGroups: {
                dateKey: string;
                totalAmount: number;
                items: Expense[];
              }[] = [];
              const expGroupMap = new Map<
                string,
                { dateKey: string; totalAmount: number; items: Expense[] }
              >();

              sortedExpenses.forEach((exp) => {
                const dKey = getLocalDateKey(exp.date || exp.createdAt);
                let grp = expGroupMap.get(dKey);
                if (!grp) {
                  grp = { dateKey: dKey, totalAmount: 0, items: [] };
                  expGroupMap.set(dKey, grp);
                  expenseDateGroups.push(grp);
                }
                grp.items.push(exp);
                grp.totalAmount += exp.amount;
              });

              const expandAllExpenses = () => setCollapsedExpenseDates({});
              const collapseAllExpenses = () => {
                const next: Record<string, boolean> = {};
                expenseDateGroups.forEach((g) => {
                  next[g.dateKey] = true;
                });
                setCollapsedExpenseDates(next);
              };

              return (
                <>
                  <div className="flex items-center justify-between px-1 gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                      {lang === 'hi'
                        ? 'तारीख अनुसार खर्च सूची (All Expenses)'
                        : `All Expenses (${expenses.length})`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {expenseDateGroups.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={expandAllExpenses}
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-rose-400 transition"
                          >
                            {lang === 'hi' ? 'सब खोलें' : 'Expand All'}
                          </button>
                          <button
                            type="button"
                            onClick={collapseAllExpenses}
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
                          >
                            {lang === 'hi' ? 'सब बंद' : 'Collapse All'}
                          </button>
                        </>
                      )}
                      {onOpenExpenseModal && (
                        <button
                          type="button"
                          onClick={onOpenExpenseModal}
                          className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1 hover:underline ml-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{lang === 'hi' ? 'खर्च जोड़ें' : 'Add New'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {expenses.length === 0 ? (
                    <div className="bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center text-slate-400">
                      <ReceiptText className="w-8 h-8 mx-auto mb-2 opacity-40 text-rose-500" />
                      <p className="font-semibold text-xs">
                        {lang === 'hi' ? 'कोई दुकान खर्च दर्ज नहीं है।' : 'No expenses recorded.'}
                      </p>
                      {onOpenExpenseModal && (
                        <button
                          type="button"
                          onClick={onOpenExpenseModal}
                          className="mt-3 px-3 py-1.5 bg-rose-600 text-white font-bold text-xs rounded-lg shadow-xs flex items-center justify-center gap-1 mx-auto"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{lang === 'hi' ? 'खर्च दर्ज करें' : 'Record Expense'}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {expenseDateGroups.map((group) => {
                        const isCollapsed = Boolean(collapsedExpenseDates[group.dateKey]);
                        return (
                          <div
                            key={group.dateKey}
                            className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-900/50 shadow-2xs"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedExpenseDates((prev) => ({
                                  ...prev,
                                  [group.dateKey]: !prev[group.dateKey],
                                }))
                              }
                              className="w-full bg-gradient-to-r from-rose-900 via-rose-800 to-slate-900 text-white px-3.5 py-2 flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Calendar className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                                <span className="text-xs font-black tracking-wide truncate">
                                  {formatDateGroupHeader(group.dateKey, lang)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] font-bold bg-white/15 px-2 py-0.5 rounded-full text-rose-100">
                                  {group.items.length} {lang === 'hi' ? 'खर्च' : 'Entries'}
                                </span>
                                <span className="text-xs font-black text-rose-200">
                                  -₹{group.totalAmount.toLocaleString('en-IN')}
                                </span>
                                {isCollapsed ? (
                                  <ChevronDown className="w-4 h-4 text-rose-200" />
                                ) : (
                                  <ChevronUp className="w-4 h-4 text-rose-200" />
                                )}
                              </div>
                            </button>

                            {!isCollapsed && (
                              <div className="p-2 space-y-2">
                                {group.items.map((exp) => {
                                  const catConfig =
                                    EXPENSE_CATEGORIES.find((c) => c.key === exp.category) ||
                                    EXPENSE_CATEGORIES[6];
                                  const Icon = catConfig.icon;
                                  return (
                                    <div
                                      key={exp.id}
                                      className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 shadow-2xs flex items-center justify-between gap-2"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div
                                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${catConfig.color}`}
                                        >
                                          <Icon className="w-4 h-4" />
                                        </div>
                                        <div className="min-w-0">
                                          <h4 className="font-bold text-xs text-slate-900 dark:text-white truncate">
                                            {exp.title}
                                          </h4>
                                          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                                            <span>
                                              {new Date(
                                                exp.date || exp.createdAt
                                              ).toLocaleTimeString('en-IN', {
                                                hour: '2-digit',
                                                minute: '2-digit',
                                              })}
                                            </span>
                                            <span>•</span>
                                            <span className="uppercase text-[9px] font-bold px-1 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                                              {exp.paymentMethod}
                                            </span>
                                            {exp.notes && (
                                              <>
                                                <span>•</span>
                                                <span className="truncate max-w-[120px]">
                                                  {exp.notes}
                                                </span>
                                              </>
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-2 shrink-0">
                                        <div className="text-right">
                                          <span className="font-black text-rose-600 dark:text-rose-400 text-sm">
                                            -₹{exp.amount.toLocaleString('en-IN')}
                                          </span>
                                        </div>
                                        {onDeleteExpense && (
                                          <button
                                            type="button"
                                            onClick={() => onDeleteExpense(exp.id)}
                                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                                            title="Delete"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* PROFIT ANALYSIS TAB (Total Revenue vs Total Expenses for chosen date range) */}
      {activeReportTab === 'profit' && (
        <ProfitAnalysisSection
          bills={bills}
          products={products}
          expenses={expenses}
          settings={settings}
          onOpenExpenseModal={onOpenExpenseModal}
          lang={lang}
        />
      )}

      {/* DEDICATED SALES TAB (Daily / Weekly / Monthly / All-Time Sales + Date-grouped Item Sales + Info Bubbles) */}
      {activeReportTab === 'sales' && (
        <SalesReportSection
          bills={bills}
          products={products}
          lang={lang}
          onViewBill={onViewBill}
        />
      )}

      {/* 1. DAILY SALES REPORT */}
      {activeReportTab === 'daily' && (
        <div className="space-y-3">
          {/* Interactive Sales Breakdown by Mode (Tap any card for detailed pop-up) */}
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedBreakdownMode('cash')}
              className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 hover:border-emerald-500 dark:hover:border-emerald-500 rounded-xl p-2 text-center transition active:scale-95 shadow-2xs cursor-pointer group"
            >
              <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase block">
                CASH (नकद)
              </span>
              <div className="text-sm font-black text-emerald-950 dark:text-white mt-0.5">
                ₹{cashSales.toLocaleString('en-IN')}
              </div>
              <span className="text-[8px] font-bold text-emerald-600 dark:text-emerald-400 block mt-0.5 group-hover:underline">
                {lang === 'hi' ? 'विवरण देखें →' : 'View Details →'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedBreakdownMode('upi')}
              className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 hover:border-blue-500 dark:hover:border-blue-500 rounded-xl p-2 text-center transition active:scale-95 shadow-2xs cursor-pointer group"
            >
              <span className="text-[10px] font-bold text-blue-800 dark:text-blue-300 uppercase block">
                UPI (ऑनलाइन)
              </span>
              <div className="text-sm font-black text-blue-950 dark:text-white mt-0.5">
                ₹{upiSales.toLocaleString('en-IN')}
              </div>
              <span className="text-[8px] font-bold text-blue-600 dark:text-blue-400 block mt-0.5 group-hover:underline">
                {lang === 'hi' ? 'विवरण देखें →' : 'View Details →'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedBreakdownMode('udhar')}
              className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 hover:border-amber-500 dark:hover:border-amber-500 rounded-xl p-2 text-center transition active:scale-95 shadow-2xs cursor-pointer group"
            >
              <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase block">
                UDHAR (बाकी)
              </span>
              <div className="text-sm font-black text-amber-950 dark:text-white mt-0.5">
                ₹{udharTotal.toLocaleString('en-IN')}
              </div>
              <span className="text-[8px] font-bold text-amber-700 dark:text-amber-400 block mt-0.5 group-hover:underline">
                {lang === 'hi' ? 'विवरण देखें →' : 'View Details →'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedBreakdownMode('jama')}
              className="bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 hover:border-teal-500 dark:hover:border-teal-500 rounded-xl p-2 text-center transition active:scale-95 shadow-2xs cursor-pointer group"
            >
              <span className="text-[10px] font-bold text-teal-800 dark:text-teal-300 uppercase block">
                JAMA (वसूली)
              </span>
              <div className="text-sm font-black text-teal-950 dark:text-white mt-0.5">
                ₹{udharRecoveredTotal.toLocaleString('en-IN')}
              </div>
              <span className="text-[8px] font-bold text-teal-700 dark:text-teal-400 block mt-0.5 group-hover:underline">
                {lang === 'hi' ? 'विवरण देखें →' : 'View Details →'}
              </span>
            </button>
          </div>

          {/* Bills Search Bar */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder={
                  lang === 'hi'
                    ? 'ग्राहक का नाम, बिल नं (#INV...) या तारीख से खोजें...'
                    : 'Search bills by customer name, bill #, or date...'
                }
                value={billSearchQuery}
                onChange={(e) => setBillSearchQuery(e.target.value)}
                className="w-full pl-9 pr-9 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500 shadow-2xs"
              />
              {billSearchQuery && (
                <button
                  type="button"
                  onClick={() => setBillSearchQuery('')}
                  className="absolute right-2.5 top-2.5 p-0.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Quick Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setBillSearchQuery('')}
                className={`px-2.5 py-1 rounded-lg font-bold border transition shrink-0 ${
                  billSearchQuery === ''
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {lang === 'hi' ? 'सभी बिल' : 'All Bills'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const today = new Date();
                  const day = String(today.getDate());
                  const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
                  setBillSearchQuery(`${day} ${monthNames[today.getMonth()]}`);
                }}
                className="px-2.5 py-1 rounded-lg font-bold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 shrink-0"
              >
                {lang === 'hi' ? 'आज के बिल (Today)' : "Today's Bills"}
              </button>

              <button
                type="button"
                onClick={() => setBillSearchQuery('udhar')}
                className="px-2.5 py-1 rounded-lg font-bold bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-400 border border-slate-200 dark:border-slate-700 hover:border-amber-400 shrink-0"
              >
                {lang === 'hi' ? 'उधार बिल (Udhar)' : 'Udhar Bills'}
              </button>

              <button
                type="button"
                onClick={() => setBillSearchQuery('cash')}
                className="px-2.5 py-1 rounded-lg font-bold bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 shrink-0"
              >
                Cash
              </button>

              <button
                type="button"
                onClick={() => setBillSearchQuery('upi')}
                className="px-2.5 py-1 rounded-lg font-bold bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 border border-slate-200 dark:border-slate-700 hover:border-blue-400 shrink-0"
              >
                UPI
              </button>
            </div>
          </div>

          {/* Bills Log List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide block">
                {billSearchQuery
                  ? lang === 'hi'
                    ? `खोज परिणाम: ${filteredBills.length} / ${bills.length} बिल`
                    : `Search Results: ${filteredBills.length} of ${bills.length} bills`
                  : lang === 'hi'
                  ? `सभी बिक्री बिल (${bills.length})`
                  : `All Sales Bills (${bills.length})`}
              </span>
              <span className="text-[10px] text-slate-400">
                {lang === 'hi' ? 'क्लिक करके बिल देखें / प्रिंट करें' : 'Click to view & print bill'}
              </span>
            </div>

            {filteredBills.length === 0 ? (
              <div className="bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center text-slate-400 space-y-2">
                <ReceiptText className="w-8 h-8 mx-auto opacity-40 text-emerald-600" />
                <p className="font-extrabold text-xs text-slate-700 dark:text-slate-300">
                  {lang === 'hi'
                    ? `"${billSearchQuery}" से संबंधित कोई बिल नहीं मिला।`
                    : `No bills found matching "${billSearchQuery}".`}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {lang === 'hi'
                    ? 'कृपया ग्राहक का नाम, बिल नंबर या तारीख जांचें।'
                    : 'Check customer name, bill number, or date.'}
                </p>
                <button
                  type="button"
                  onClick={() => setBillSearchQuery('')}
                  className="mt-2 px-3.5 py-1.5 bg-emerald-600 text-white font-extrabold text-xs rounded-xl shadow-xs active:scale-95 transition"
                >
                  {lang === 'hi' ? 'खोज रीसेट करें (Show All)' : 'Clear Search (Show All)'}
                </button>
              </div>
            ) : (
              (() => {
                // Helper to get YYYY-MM-DD in local time
                const getLocalBillDateKey = (isoStr: string) => {
                  const d = new Date(isoStr);
                  if (isNaN(d.getTime())) return 'unknown';
                  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
                    d.getDate()
                  ).padStart(2, '0')}`;
                };

                const formatBillDateHeader = (dateKey: string) => {
                  const todayKey = getLocalBillDateKey(new Date().toISOString());
                  const yest = new Date();
                  yest.setDate(yest.getDate() - 1);
                  const yesterdayKey = getLocalBillDateKey(yest.toISOString());

                  const [y, m, d] = dateKey.split('-').map(Number);
                  const dt = new Date(y, (m || 1) - 1, d || 1);
                  const formatted = dt.toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  });
                  const weekday = dt.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
                    weekday: 'short',
                  });

                  if (dateKey === todayKey) {
                    return lang === 'hi' ? `आज (Today) • ${formatted}` : `Today • ${formatted}`;
                  }
                  if (dateKey === yesterdayKey) {
                    return lang === 'hi' ? `कल (Yesterday) • ${formatted}` : `Yesterday • ${formatted}`;
                  }
                  return `${formatted} (${weekday})`;
                };

                // Group already newest-first sorted filteredBills by dateKey
                const billDateGroups: {
                  dateKey: string;
                  totalAmount: number;
                  items: Bill[];
                }[] = [];
                const groupMap = new Map<
                  string,
                  { dateKey: string; totalAmount: number; items: Bill[] }
                >();

                filteredBills.forEach((bill) => {
                  const dKey = getLocalBillDateKey(bill.createdAt);
                  let grp = groupMap.get(dKey);
                  if (!grp) {
                    grp = { dateKey: dKey, totalAmount: 0, items: [] };
                    groupMap.set(dKey, grp);
                    billDateGroups.push(grp);
                  }
                  grp.items.push(bill);
                  grp.totalAmount += bill.totalAmount;
                });

                const expandAllBillDates = () => setCollapsedBillDates({});
                const collapseAllBillDates = () => {
                  const next: Record<string, boolean> = {};
                  billDateGroups.forEach((g) => {
                    next[g.dateKey] = true;
                  });
                  setCollapsedBillDates(next);
                };

                return (
                  <div className="space-y-3">
                    {billDateGroups.length > 0 && (
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          {billDateGroups.length} {lang === 'hi' ? 'तारीख समूह (टैप करके खोलें/बंद करें)' : 'Date Groups (Tap date to expand/collapse)'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={expandAllBillDates}
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-emerald-400 transition"
                          >
                            {lang === 'hi' ? 'सब खोलें' : 'Expand All'}
                          </button>
                          <button
                            type="button"
                            onClick={collapseAllBillDates}
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
                          >
                            {lang === 'hi' ? 'सब बंद' : 'Collapse All'}
                          </button>
                        </div>
                      </div>
                    )}

                    {billDateGroups.map((group) => {
                      const isCollapsed = Boolean(collapsedBillDates[group.dateKey]);
                      return (
                        <div
                          key={group.dateKey}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-900/50 shadow-2xs"
                        >
                          {/* Distinct Collapsible Date Header Bar */}
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedBillDates((prev) => ({
                                ...prev,
                                [group.dateKey]: !prev[group.dateKey],
                              }))
                            }
                            className="w-full bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span className="text-xs font-black tracking-wide truncate">
                                {formatBillDateHeader(group.dateKey)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[10px] font-bold bg-white/15 px-2 py-0.5 rounded-full text-slate-200">
                                {group.items.length} {lang === 'hi' ? 'बिल' : 'Bills'}
                              </span>
                              <span className="text-xs font-black text-emerald-300">
                                ₹{group.totalAmount.toLocaleString('en-IN')}
                              </span>
                              {isCollapsed ? (
                                <ChevronDown className="w-4 h-4 text-emerald-200" />
                              ) : (
                                <ChevronUp className="w-4 h-4 text-emerald-200" />
                              )}
                            </div>
                          </button>

                          {/* All Bills of this Date (Latest Time First) */}
                          {!isCollapsed && (
                            <div className="p-2 space-y-2">
                              {group.items.map((bill) => {
                            const isUdhar = bill.paymentMethod === 'udhar';
                            const paid = bill.paidAmount || (bill.isUdharPaid ? bill.totalAmount : 0);
                            const remaining = Math.max(0, bill.totalAmount - paid);
                            const isFullyPaid = !isUdhar || bill.isUdharPaid || remaining === 0;
                            const isPartPaid = isUdhar && paid > 0 && remaining > 0;

                            return (
                              <div
                                key={bill.id}
                                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-2xs space-y-2 hover:border-emerald-300 dark:hover:border-emerald-700 transition"
                              >
                                <div
                                  className="flex items-start justify-between cursor-pointer"
                                  onClick={() => onViewBill && onViewBill(bill)}
                                >
                                  <div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedLedgerCustomer({
                                            name: bill.customerName,
                                            phone: bill.customerPhone,
                                          });
                                        }}
                                        title={
                                          lang === 'hi'
                                            ? `${bill.customerName} का खाता लेजर खोलें`
                                            : `Open ${bill.customerName}'s Ledger`
                                        }
                                        className="text-xs font-extrabold text-slate-900 dark:text-white hover:text-teal-600 dark:hover:text-teal-400 hover:underline flex items-center gap-1 transition text-left cursor-pointer"
                                      >
                                        <span>{bill.customerName}</span>
                                        <BookOpen className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0 opacity-85" />
                                      </button>
                                      {(bill.isOldPadBill || bill.noStockDeduction) && (
                                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                                          {lang === 'hi' ? 'पैड बिल (No Stock Cut)' : 'PAD BILL'}
                                        </span>
                                      )}
                                      <span
                                        className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase ${
                                          !isUdhar
                                            ? bill.paymentMethod === 'upi'
                                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                            : isFullyPaid
                                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                            : isPartPaid
                                            ? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                        }`}
                                      >
                                        {!isUdhar
                                          ? bill.paymentMethod
                                          : isFullyPaid
                                          ? lang === 'hi'
                                            ? 'उधार चुकता'
                                            : 'Paid / Settled'
                                          : isPartPaid
                                          ? lang === 'hi'
                                            ? `जमा ₹${paid}`
                                            : `Paid ₹${paid}`
                                          : lang === 'hi'
                                          ? 'उधार बाकी'
                                          : 'Udhar Due'}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1.5 font-medium">
                                      <span className="font-bold text-slate-600 dark:text-slate-300">
                                        {new Date(bill.createdAt).toLocaleTimeString('en-IN', {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}
                                      </span>
                                      <span>•</span>
                                      <span>{bill.billNumber}</span>
                                    </div>
                                  </div>

                                  <div className="text-right">
                                    {isPartPaid ? (
                                      <>
                                        <div className="text-sm font-black text-rose-600 dark:text-rose-400">
                                          ₹{remaining.toLocaleString('en-IN')}{' '}
                                          <span className="text-[10px] font-bold">
                                            {lang === 'hi' ? 'बाकी' : 'Due'}
                                          </span>
                                        </div>
                                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                                          {lang === 'hi'
                                            ? `बिल ₹${bill.totalAmount} (₹${paid} जमा)`
                                            : `Total ₹${bill.totalAmount} (₹${paid} paid)`}
                                        </div>
                                      </>
                                    ) : isUdhar && !isFullyPaid ? (
                                      <>
                                        <div className="text-sm font-black text-rose-600 dark:text-rose-400">
                                          ₹{bill.totalAmount.toLocaleString('en-IN')}
                                        </div>
                                        <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                          {lang === 'hi' ? 'पूरा बकाया' : 'Full Pending'}
                                        </div>
                                      </>
                                    ) : (
                                      <>
                                        <div className="text-sm font-black text-slate-900 dark:text-white">
                                          ₹{bill.totalAmount.toLocaleString('en-IN')}
                                        </div>
                                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                          {bill.items.length} items{' '}
                                          {isUdhar && isFullyPaid ? '• Cleared' : ''}
                                        </div>
                                      </>
                                    )}
                                  </div>
                                </div>

                                {/* Part payment history logs inside bill if any */}
                                {bill.payments && bill.payments.length > 0 && (
                                  <div className="bg-slate-50 dark:bg-slate-800/80 p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] space-y-1">
                                    <div className="flex justify-between font-bold text-teal-700 dark:text-teal-400">
                                      <span>
                                        {bill.payments.length}{' '}
                                        {lang === 'hi'
                                          ? 'किश्त जमा प्राप्त हुई'
                                          : 'Part Payments Received'}
                                      </span>
                                      <span>+₹{(bill.paidAmount || 0).toLocaleString('en-IN')}</span>
                                    </div>
                                    <div className="text-slate-500 dark:text-slate-400 truncate">
                                      {bill.payments
                                        .map((p) => `+₹${p.amount} (${p.paymentMethod})`)
                                        .join(' • ')}
                                    </div>
                                  </div>
                                )}

                                {/* Actions for this bill */}
                                {deletingBillId === bill.id ? (
                                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                                    <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-900 rounded-xl flex items-center justify-between text-xs animate-in fade-in">
                                      <div className="min-w-0 flex-1 pr-2">
                                        <span className="text-[11px] font-bold text-rose-900 dark:text-rose-200 block truncate">
                                          {lang === 'hi' ? 'गलत बिल हटाएं?' : 'Delete wrong bill?'}
                                        </span>
                                        <span className="text-[10px] text-rose-700 dark:text-rose-400 block">
                                          {bill.isOldPadBill || bill.noStockDeduction
                                            ? lang === 'hi'
                                              ? 'यह पुराना पैड बिल हट जाएगा (स्टॉक में कोई बदलाव नहीं)।'
                                              : 'Old Pad bill will be removed (stock unchanged).'
                                            : lang === 'hi'
                                            ? 'सामान गोदाम स्टॉक में वापस जुड़ जाएगा।'
                                            : 'Items will be restored to godown stock.'}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (onDeleteBill) onDeleteBill(bill.id);
                                            setDeletingBillId(null);
                                          }}
                                          className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-lg shadow-xs active:scale-95 transition"
                                        >
                                          {lang === 'hi' ? 'हटाएं' : 'Delete'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeletingBillId(null)}
                                          className="px-2.5 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-lg active:scale-95 transition"
                                        >
                                          {lang === 'hi' ? 'रद्द' : 'Cancel'}
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs gap-1.5 flex-wrap">
                                    <span className="text-[10px] text-slate-600 dark:text-slate-400 font-medium truncate max-w-[140px]">
                                      {bill.items
                                        .map((i) => {
                                          let qty = '';
                                          if (i.cartonQty > 0 && i.pieceQty > 0) {
                                            qty = `${i.cartonQty} Box + ${i.pieceQty} Ladi`;
                                          } else if (i.cartonQty > 0) {
                                            qty = `${i.cartonQty} Box`;
                                          } else {
                                            qty = `${i.pieceQty} Ladi`;
                                          }
                                          return `${qty} ${i.productName}`;
                                        })
                                        .join(', ')}
                                    </span>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {isUdhar && !isFullyPaid && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setActivePaymentTarget({
                                                bill,
                                                customerName: bill.customerName,
                                                customerPhone: bill.customerPhone,
                                              })
                                            }
                                            className="px-2 py-1 bg-amber-500 hover:bg-amber-600 active:scale-95 text-slate-950 rounded-lg text-[10px] font-black shadow-xs flex items-center gap-1 transition"
                                            title={
                                              lang === 'hi'
                                                ? 'पार्ट पेमेंट जमा करें'
                                                : 'Record Part Payment'
                                            }
                                          >
                                            <Wallet className="w-3 h-3" />
                                            <span>{lang === 'hi' ? 'किश्त' : 'Part Pay'}</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => onSettleUdhar(bill.id)}
                                            className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-lg text-[10px] font-black shadow-xs flex items-center gap-1 transition"
                                            title={lang === 'hi' ? 'पूर्ण चुकता' : 'Full Settle'}
                                          >
                                            <CheckCircle className="w-3 h-3" />
                                            <span>{lang === 'hi' ? 'चुकता' : 'Settle'}</span>
                                          </button>
                                        </>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => onViewBill && onViewBill(bill)}
                                        className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 transition active:scale-95"
                                        title="View / Print Bill"
                                      >
                                        <FileText className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => shareViaWhatsApp(bill, settings)}
                                        className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950 hover:bg-emerald-100 transition active:scale-95"
                                        title="WhatsApp"
                                      >
                                        <Share2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => generateBillPDF(bill, settings)}
                                        className="p-1.5 rounded-lg text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950 hover:bg-blue-100 transition active:scale-95"
                                        title="PDF"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                      </button>
                                      {onDeleteBill && (
                                        <button
                                          type="button"
                                          onClick={() => setDeletingBillId(bill.id)}
                                          className="p-1.5 rounded-lg text-rose-600 bg-rose-50 dark:bg-rose-950 hover:bg-rose-100 transition active:scale-95"
                                          title={lang === 'hi' ? 'गलत बिल हटाएं' : 'Delete Bill'}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* 2. UDHAR KHATA REPORT (Date-grouped & Collapsible) */}
      {activeReportTab === 'udhar' && (
        <div className="space-y-3">
          {/* Outstanding Banner with (i) Info Mini Bubbles */}
          <div className="bg-amber-500 text-slate-950 rounded-xl p-3.5 flex items-center justify-between shadow-xs">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wide">
                  Total Pending Udhar (कुल बकाया)
                </span>
                <InfoTooltipBubble
                  titleHi="कुल बकाया उधार (Total Pending Udhar)"
                  titleEn="Total Pending Udhar Balance"
                  descHi="सभी ग्राहकों पर बकाया कुल उधार रकम (नए उधार बिल + पुराने पैड उधार बिल), जिसमें से जमा की गई किश्तें (Part Payments) घटा दी गई हैं।"
                  descEn="Total unpaid credit balance remaining across all customers (both App Udhar bills and Old Pad bills) after subtracting partial payments."
                  lang={lang}
                  align="left"
                />
              </div>
              <div className="text-2xl font-black mt-0.5">
                ₹{udharTotal.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="text-right">
              <div className="flex items-center justify-end gap-1 text-xs font-bold text-amber-950">
                <span>
                  {outstandingBills.length} {lang === 'hi' ? 'बिल बकाया' : 'Bills Unpaid'}
                </span>
                <InfoTooltipBubble
                  titleHi="बकाया उधार बिल (Bills Unpaid)"
                  titleEn="Unpaid Udhar Bills Count"
                  descHi="उन उधार बिलों की संख्या जिनका पूरा भुगतान अभी बाकी है। नीचे किसी भी बिल पर 'किश्त' या 'चुकता' दबाकर पेमेंट जमा करें।"
                  descEn="Number of credit bills that still have an unpaid balance. Tap 'Part Pay' or 'Settle' on any bill below to record payment."
                  lang={lang}
                  align="right"
                />
              </div>
            </div>
          </div>

          {/* Search Khata */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder={
                lang === 'hi'
                  ? 'ग्राहक नाम, मोबाइल या बिल नं से खोजें...'
                  : 'Search customer name, phone or bill #...'
              }
              value={udharFilterQuery}
              onChange={(e) => setUdharFilterQuery(e.target.value)}
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-8 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 shadow-2xs"
            />
            {udharFilterQuery && (
              <button
                type="button"
                onClick={() => setUdharFilterQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Udhar List (Date-grouped & Collapsible) */}
          <div className="space-y-2">
            {outstandingBills.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-6 text-center text-slate-500 dark:text-slate-400 space-y-1">
                <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">No Pending Udhar!</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  All customers have settled their credit balance.
                </p>
              </div>
            ) : (
              (() => {
                const sortedUdhar = [...outstandingBills].sort(
                  (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                );

                const udharDateGroups: {
                  dateKey: string;
                  totalDue: number;
                  items: Bill[];
                }[] = [];
                const udharGroupMap = new Map<
                  string,
                  { dateKey: string; totalDue: number; items: Bill[] }
                >();

                sortedUdhar.forEach((bill) => {
                  const dKey = getLocalDateKey(bill.createdAt);
                  let grp = udharGroupMap.get(dKey);
                  if (!grp) {
                    grp = { dateKey: dKey, totalDue: 0, items: [] };
                    udharGroupMap.set(dKey, grp);
                    udharDateGroups.push(grp);
                  }
                  grp.items.push(bill);
                  const paid = bill.paidAmount || 0;
                  grp.totalDue += Math.max(0, bill.totalAmount - paid);
                });

                const expandAllUdharDates = () => setCollapsedUdharDates({});
                const collapseAllUdharDates = () => {
                  const next: Record<string, boolean> = {};
                  udharDateGroups.forEach((g) => {
                    next[g.dateKey] = true;
                  });
                  setCollapsedUdharDates(next);
                };

                return (
                  <div className="space-y-3">
                    {udharDateGroups.length > 0 && (
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          {udharDateGroups.length}{' '}
                          {lang === 'hi'
                            ? 'तारीख अनुसार उधार बिल (टैप करके खोलें/बंद करें)'
                            : 'Date-wise Udhar Bills (Tap date to expand/collapse)'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={expandAllUdharDates}
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-amber-400 transition"
                          >
                            {lang === 'hi' ? 'सब खोलें' : 'Expand All'}
                          </button>
                          <button
                            type="button"
                            onClick={collapseAllUdharDates}
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
                          >
                            {lang === 'hi' ? 'सब बंद' : 'Collapse All'}
                          </button>
                        </div>
                      </div>
                    )}

                    {udharDateGroups.map((group) => {
                      const isCollapsed = Boolean(collapsedUdharDates[group.dateKey]);
                      return (
                        <div
                          key={group.dateKey}
                          className="rounded-2xl border border-amber-200 dark:border-amber-900/60 overflow-hidden bg-amber-50/30 dark:bg-slate-900/50 shadow-2xs"
                        >
                          {/* Collapsible Date Header Bar */}
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedUdharDates((prev) => ({
                                ...prev,
                                [group.dateKey]: !prev[group.dateKey],
                              }))
                            }
                            className="w-full bg-gradient-to-r from-amber-800 via-orange-900 to-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Calendar className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              <span className="text-xs font-black tracking-wide truncate">
                                {formatDateGroupHeader(group.dateKey, lang)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[10px] font-bold bg-white/15 px-2 py-0.5 rounded-full text-amber-100">
                                {group.items.length} {lang === 'hi' ? 'उधार बिल' : 'Bills'}
                              </span>
                              <span className="text-xs font-black text-amber-300">
                                ₹{group.totalDue.toLocaleString('en-IN')}
                              </span>
                              {isCollapsed ? (
                                <ChevronDown className="w-4 h-4 text-amber-200" />
                              ) : (
                                <ChevronUp className="w-4 h-4 text-amber-200" />
                              )}
                            </div>
                          </button>

                          {!isCollapsed && (
                            <div className="p-2 space-y-2">
                              {group.items.map((bill) => {
                                const paid = bill.paidAmount || 0;
                                const remaining = Math.max(0, bill.totalAmount - paid);

                                return (
                                  <div
                                    key={bill.id}
                                    className="bg-white dark:bg-slate-900 border-2 border-amber-200 dark:border-amber-800 rounded-xl p-3.5 shadow-2xs space-y-2.5"
                                  >
                                    <div className="flex items-start justify-between">
                                      <div>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setSelectedLedgerCustomer({
                                                name: bill.customerName,
                                                phone: bill.customerPhone,
                                              })
                                            }
                                            title={
                                              lang === 'hi'
                                                ? `${bill.customerName} का खाता लेजर खोलें`
                                                : `Open ${bill.customerName}'s Ledger`
                                            }
                                            className="text-xs font-black text-slate-900 dark:text-white hover:text-teal-600 dark:hover:text-teal-400 hover:underline flex items-center gap-1 transition text-left cursor-pointer"
                                          >
                                            <span>{bill.customerName}</span>
                                            <BookOpen className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0 opacity-85" />
                                          </button>
                                          {(bill.isOldPadBill || bill.noStockDeduction) && (
                                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                                              {lang === 'hi' ? 'पैड बिल (No Stock Cut)' : 'PAD BILL'}
                                            </span>
                                          )}
                                        </div>
                                        {bill.customerPhone && (
                                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                                            <Phone className="w-3 h-3 text-slate-400" />
                                            <span>{bill.customerPhone}</span>
                                          </div>
                                        )}
                                        <span className="text-[10px] text-slate-400 block mt-0.5 font-medium">
                                          <strong className="text-slate-600 dark:text-slate-300">
                                            {new Date(bill.createdAt).toLocaleTimeString('en-IN', {
                                              hour: '2-digit',
                                              minute: '2-digit',
                                            })}
                                          </strong>{' '}
                                          • {bill.billNumber}
                                        </span>
                                      </div>

                                      <div className="text-right">
                                        <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 block uppercase">
                                          {paid > 0
                                            ? lang === 'hi'
                                              ? 'बाकी बकाया'
                                              : 'Remaining Due'
                                            : lang === 'hi'
                                            ? 'कुल बकाया'
                                            : 'Pending'}
                                        </span>
                                        <div className="text-base font-black text-rose-600 dark:text-rose-400">
                                          ₹{remaining.toLocaleString('en-IN')}
                                        </div>
                                        {paid > 0 && (
                                          <span className="text-[10px] text-teal-600 dark:text-teal-400 font-bold block">
                                            ₹{paid} {lang === 'hi' ? 'जमा' : 'paid'} (कुल ₹
                                            {bill.totalAmount})
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    {/* Part payment history logs if any */}
                                    {bill.payments && bill.payments.length > 0 && (
                                      <div className="bg-amber-50/70 dark:bg-amber-950/30 p-2 rounded-lg border border-amber-200/60 dark:border-amber-900/40 text-[10px] space-y-1">
                                        <div className="flex justify-between font-bold text-amber-900 dark:text-amber-300">
                                          <span>
                                            {bill.payments.length}{' '}
                                            {lang === 'hi'
                                              ? 'किश्त जमा प्राप्त हुई'
                                              : 'Part Payments Received'}
                                          </span>
                                          <span className="text-teal-600 dark:text-teal-400">
                                            +₹{(bill.paidAmount || 0).toLocaleString('en-IN')}
                                          </span>
                                        </div>
                                        <div className="text-slate-500 dark:text-slate-400 truncate">
                                          {bill.payments
                                            .map((p) => `+₹${p.amount} (${p.paymentMethod})`)
                                            .join(' • ')}
                                        </div>
                                      </div>
                                    )}

                                    {/* Settle Udhar Action Button */}
                                    {deletingBillId === bill.id ? (
                                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                                        <div className="p-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-lg flex items-center justify-between text-xs animate-in fade-in">
                                          <span className="text-[11px] font-bold text-rose-800 dark:text-rose-300">
                                            {bill.isOldPadBill || bill.noStockDeduction
                                              ? lang === 'hi'
                                                ? 'पुराना पैड उधार बिल हटाएं?'
                                                : 'Delete Old Pad udhar bill?'
                                              : lang === 'hi'
                                              ? 'उधार बिल हटाएं और माल वापस लें?'
                                              : 'Delete udhar bill & restore stock?'}
                                          </span>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                if (onDeleteBill) onDeleteBill(bill.id);
                                                setDeletingBillId(null);
                                              }}
                                              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded shadow-xs active:scale-95 transition"
                                            >
                                              {lang === 'hi' ? 'हटाएं' : 'Delete'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setDeletingBillId(null)}
                                              className="px-2 py-1 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded active:scale-95 transition"
                                            >
                                              {lang === 'hi' ? 'रद्द' : 'Cancel'}
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1.5 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedLedgerCustomer({
                                              name: bill.customerName,
                                              phone: bill.customerPhone,
                                            })
                                          }
                                          className="px-2 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold flex items-center gap-1 transition active:scale-95"
                                        >
                                          <BookOpen className="w-3.5 h-3.5 text-teal-600" />
                                          <span>{lang === 'hi' ? 'खाता लेजर' : 'Ledger'}</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            setActivePaymentTarget({
                                              bill,
                                              customerName: bill.customerName,
                                              customerPhone: bill.customerPhone,
                                            })
                                          }
                                          className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-slate-950 rounded-lg text-xs font-black shadow-xs flex items-center gap-1 transition"
                                        >
                                          <Wallet className="w-3.5 h-3.5" />
                                          <span>{lang === 'hi' ? 'पार्ट पेमेंट' : 'Part Pay'}</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => onSettleUdhar(bill.id)}
                                          className="flex-1 min-w-[100px] py-1.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-lg text-xs font-black shadow-xs flex items-center justify-center gap-1 transition"
                                        >
                                          <CheckCircle className="w-3.5 h-3.5" />
                                          <span>{lang === 'hi' ? 'पूर्ण चुकता' : 'Full Settle'}</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => shareViaWhatsApp(bill, settings)}
                                          className="p-1.5 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400 transition active:scale-95"
                                          title="WhatsApp"
                                        >
                                          <Share2 className="w-3.5 h-3.5" />
                                        </button>

                                        {onDeleteBill && (
                                          <button
                                            type="button"
                                            onClick={() => setDeletingBillId(bill.id)}
                                            className="p-1.5 text-rose-600 hover:bg-rose-50 border border-rose-200 dark:border-rose-900 rounded-lg transition active:scale-95"
                                            title={
                                              lang === 'hi' ? 'उधार बिल हटाएं' : 'Delete Udhar Bill'
                                            }
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* 2.5 COLLECTIONS & CUSTOMER KHATA SECTION */}
      {activeReportTab === 'collections' && (
        <div className="space-y-3">
          {/* Collection Banner & KPI Summary (Tap Total Received Payment to view full details & Day-wise Net after Expense) */}
          <div
            onClick={() => setIsTotalCollectionDetailOpen(true)}
            className="bg-gradient-to-r from-teal-700 via-emerald-800 to-slate-900 text-white rounded-2xl p-4 shadow-sm space-y-3 cursor-pointer hover:ring-2 hover:ring-teal-300/70 transition active:scale-[0.99]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold text-teal-200 uppercase tracking-wide flex items-center gap-1.5 flex-wrap">
                  <span>
                    {lang === 'hi'
                      ? 'कुल प्राप्त पेमेंट (नकद/UPI बिल + उधार वसूली)'
                      : 'Total Received Payments (Cash/UPI Bills + Udhar)'}
                  </span>
                  <InfoTooltipBubble
                    titleHi="कुल प्राप्त पेमेंट (Total Received Payments)"
                    titleEn="Total Received Payments"
                    descHi="आपकी दुकान में आया कुल पैसा = सीधे नकद/UPI बिलों की पेमेंट + ग्राहकों के उधार खाते से वसूल हुई रकम। इस कार्ड पर टैप करके हर दिन का खर्च काटकर शुद्ध हिसाब देखें।"
                    descEn="Total money received in your shop = Direct Cash/UPI sale bills + Udhar credit recoveries. Tap this card to view day-wise net collection after deducting daily expenses."
                    lang={lang}
                    variant="light"
                    align="left"
                  />
                  <span className="px-1.5 py-0.2 rounded bg-white/15 text-[9px] text-amber-200 font-extrabold">
                    {lang === 'hi' ? 'दिन-वार खर्च काटकर देखें ↗' : 'Day-wise Net Details ↗'}
                  </span>
                </div>
                <div className="text-2xl font-black mt-0.5 tracking-tight text-white">
                  ₹{totalAllCollections.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-teal-100 mt-1 font-bold bg-black/25 px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5 flex-wrap">
                  <span>
                    {lang === 'hi' ? 'सीधी बिल पेमेंट:' : 'Direct Bills:'} ₹
                    {directBillsPaidTotal.toLocaleString('en-IN')}
                  </span>
                  <span>+</span>
                  <span className="text-orange-300">
                    {lang === 'hi' ? 'उधार वसूली:' : 'Udhar Jama:'} ₹
                    {udharRecoveredTotal.toLocaleString('en-IN')}
                  </span>
                  <span>•</span>
                  <span className="text-emerald-300">
                    {lang === 'hi' ? 'खर्च काटकर शुद्ध:' : 'Net After Exp:'} ₹
                    {(totalAllCollections - totalExpenseAmount).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActivePaymentTarget({ bill: null, customerName: '', customerPhone: '' });
                }}
                className="px-3 py-2 bg-white text-teal-900 hover:bg-teal-50 text-xs font-black rounded-xl shadow-xs active:scale-95 transition flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-teal-600" />
                <span>{lang === 'hi' ? 'पेमेंट जमा करें' : 'Collect Pay'}</span>
              </button>
            </div>

            {/* Quick Stats Grid with (i) Info Mini Bubbles */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-teal-600/50 text-[11px]">
              <div className="bg-black/20 p-2 rounded-xl">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-teal-200 font-bold truncate">
                    {lang === 'hi' ? 'सीधी बिल पेमेंट' : 'Direct Cash/UPI'}
                  </span>
                  <InfoTooltipBubble
                    titleHi="सीधी बिल पेमेंट (Direct Cash/UPI Bills)"
                    titleEn="Direct Cash & UPI Sale Bills"
                    descHi="बिल बनाते समय तुरंत नकद (Cash) या ऑनलाइन (UPI) में मिली पेमेंट।"
                    descEn="Payments received immediately at the time of billing via Cash or UPI."
                    lang={lang}
                    variant="light"
                    align="left"
                  />
                </div>
                <span className="font-black text-sm text-emerald-300 block mt-0.5">
                  ₹{directBillsPaidTotal.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="bg-orange-950/60 border-2 border-orange-400/80 p-2 rounded-xl">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-orange-200 font-bold truncate">
                    {lang === 'hi' ? 'उधार वसूली (Jama)' : 'Udhar Recovery'}
                  </span>
                  <InfoTooltipBubble
                    titleHi="उधार वसूली (Udhar Recovery / Jama)"
                    titleEn="Udhar Credit Recovery"
                    descHi="ग्राहकों के बकाया उधार बिलों या पुराने पैड बिलों में से बाद में वसूल की गई कुल रकम (नारंगी बॉर्डर से हाइलाइट)।"
                    descEn="Money collected from customers against their pending Udhar or Old Pad credit bills."
                    lang={lang}
                    variant="light"
                    align="center"
                  />
                </div>
                <span className="font-black text-sm text-orange-300 block mt-0.5">
                  ₹{udharRecoveredTotal.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="bg-black/20 p-2 rounded-xl">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-teal-200 font-bold truncate">
                    {lang === 'hi' ? 'नकद / UPI कुल' : 'Total Cash / UPI'}
                  </span>
                  <InfoTooltipBubble
                    titleHi="नकद व UPI कुल वसूली (Cash vs UPI Split)"
                    titleEn="Total Cash vs Total UPI"
                    descHi="कुल प्राप्त पेमेंट में से कितना पैसा नकद (गल्ले में) आया और कितना पैसा UPI (बैंक खाते में) आया।"
                    descEn="Breakdown of total collected money between physical Cash and online UPI bank transfers."
                    lang={lang}
                    variant="light"
                    align="right"
                  />
                </div>
                <span className="font-black text-xs text-white block mt-0.5">
                  ₹{cashSales.toLocaleString('en-IN')} / ₹{upiSales.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* Search bar, Type Filter Chips & View Toggle */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder={
                  lang === 'hi'
                    ? 'ग्राहक नाम, मोबाइल, बिल नं, रिमार्क या तारीख खोजें...'
                    : 'Search by customer, phone, bill #, remark or date...'
                }
                value={udharFilterQuery}
                onChange={(e) => setUdharFilterQuery(e.target.value)}
                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-8 py-2.5 text-xs font-semibold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-teal-500 shadow-2xs"
              />
              {udharFilterQuery && (
                <button
                  type="button"
                  onClick={() => setUdharFilterQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Filter Chips: All Payments vs Udhar Recovery (Orange Outline) vs Direct Cash/UPI Bills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setCollectionKindFilter('all')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap transition flex items-center gap-1 ${
                  collectionKindFilter === 'all'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-2xs'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                <span>{lang === 'hi' ? 'सभी पेमेंट (All)' : 'All Payments'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCollectionKindFilter('udhar')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap transition flex items-center gap-1.5 ${
                  collectionKindFilter === 'udhar'
                    ? 'bg-orange-600 text-white shadow-2xs ring-2 ring-orange-300'
                    : 'bg-orange-50 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300 border-2 border-orange-400 dark:border-orange-600'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
                <span>
                  {lang === 'hi'
                    ? `उधार वसूली (₹${udharRecoveredTotal.toLocaleString('en-IN')})`
                    : `Udhar Recovery (₹${udharRecoveredTotal.toLocaleString('en-IN')})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCollectionKindFilter('direct')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap transition flex items-center gap-1 ${
                  collectionKindFilter === 'direct'
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
                }`}
              >
                <span>
                  {lang === 'hi'
                    ? `सीधी बिल पेमेंट (₹${directBillsPaidTotal.toLocaleString('en-IN')})`
                    : `Direct Cash/UPI (₹${directBillsPaidTotal.toLocaleString('en-IN')})`}
                </span>
              </button>
            </div>

            {/* Toggle between Date-wise Received Payments (Default) and Customer Summary */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setCollectionViewMode('datewise')}
                className={`py-2 px-2.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                  collectionViewMode === 'datewise'
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  {lang === 'hi'
                    ? 'तारीख अनुसार पेमेंट (Date-wise)'
                    : 'Date-wise Payments'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCollectionViewMode('customers')}
                className={`py-2 px-2.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                  collectionViewMode === 'customers'
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {lang === 'hi'
                    ? 'ग्राहक अनुसार खाता (By Customer)'
                    : 'Customer Summary'}
                </span>
              </button>
            </div>
          </div>

          {/* Collections Content */}
          {(() => {
            // 1. Build customer summary map & pending balance lookup
            const customerMap = new Map<
              string,
              {
                name: string;
                phone?: string;
                totalBought: number;
                totalPaid: number;
                totalDue: number;
                billsCount: number;
                pendingBillsCount: number;
                partPaymentsCount: number;
                udharCollectionsCount: number;
                udharCollectionsTotal: number;
                directPaymentsCount: number;
                partPaymentCash: number;
                partPaymentUpi: number;
                totalCollected: number;
                lastPaymentDate: string;
                latestPaymentNote?: string;
              }
            >();

            // 2. Build flat list of all received payments (BOTH Direct Cash/UPI Bills AND Udhar/Old Pad Udhar recoveries)
            interface ReceivedPaymentItem {
              id: string;
              billId?: string;
              billNumber: string;
              customerName: string;
              customerPhone?: string;
              amount: number;
              paymentMethod: 'cash' | 'upi';
              notes: string;
              timestamp: string;
              isUdharCollection: boolean;
              isPadBill?: boolean;
            }

            const allReceivedPayments: ReceivedPaymentItem[] = [];

            bills.forEach((b) => {
              const key = (b.customerName || 'Cash Customer').trim().toLowerCase();
              if (!key) return;
              const existing = customerMap.get(key) || {
                name: b.customerName || 'Cash Customer',
                phone: b.customerPhone,
                totalBought: 0,
                totalPaid: 0,
                totalDue: 0,
                billsCount: 0,
                pendingBillsCount: 0,
                partPaymentsCount: 0,
                udharCollectionsCount: 0,
                udharCollectionsTotal: 0,
                directPaymentsCount: 0,
                partPaymentCash: 0,
                partPaymentUpi: 0,
                totalCollected: 0,
                lastPaymentDate: b.createdAt,
                latestPaymentNote: undefined,
              };

              existing.billsCount += 1;
              existing.totalBought += b.totalAmount;
              if (!existing.phone && b.customerPhone) existing.phone = b.customerPhone;

              const isPad = Boolean(b.isOldPadBill || b.noStockDeduction);

              // Process part payments attached to this bill (Udhar recoveries)
              if (b.payments && b.payments.length > 0) {
                b.payments.forEach((p, pIdx) => {
                  const pTime = p.createdAt || p.date || b.updatedAt || b.createdAt;
                  existing.partPaymentsCount += 1;
                  existing.udharCollectionsCount += 1;
                  existing.udharCollectionsTotal += p.amount;
                  existing.totalCollected += p.amount;
                  if (p.paymentMethod === 'cash') {
                    existing.partPaymentCash += p.amount;
                  } else {
                    existing.partPaymentUpi += p.amount;
                  }
                  if (
                    !existing.lastPaymentDate ||
                    new Date(pTime).getTime() > new Date(existing.lastPaymentDate).getTime()
                  ) {
                    existing.lastPaymentDate = pTime;
                    if (p.notes) existing.latestPaymentNote = p.notes;
                  }

                  allReceivedPayments.push({
                    id: p.id || `pay-${b.id}-${pIdx}`,
                    billId: p.billId || b.id,
                    billNumber: p.billNumber || b.billNumber,
                    customerName: p.customerName || b.customerName,
                    customerPhone: p.customerPhone || b.customerPhone,
                    amount: p.amount,
                    paymentMethod: p.paymentMethod,
                    notes:
                      p.notes ||
                      (lang === 'hi' ? 'उधार किश्त जमा (Udhar Recovery)' : 'Udhar Part Payment Received'),
                    timestamp: pTime,
                    isUdharCollection: true,
                    isPadBill: isPad,
                  });
                });
              }

              if (b.paymentMethod === 'udhar') {
                const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
                const due = Math.max(0, b.totalAmount - paid);
                existing.totalPaid += paid;
                existing.totalDue += due;
                if (due > 0 && !b.isUdharPaid) {
                  existing.pendingBillsCount += 1;
                }
                // If settled fully without granular payments array
                if (b.isUdharPaid && (!b.payments || b.payments.length === 0)) {
                  const sTime = b.updatedAt || b.createdAt;
                  existing.partPaymentsCount += 1;
                  existing.udharCollectionsCount += 1;
                  existing.udharCollectionsTotal += b.totalAmount;
                  existing.totalCollected += b.totalAmount;
                  existing.partPaymentCash += b.totalAmount;
                  if (new Date(sTime).getTime() > new Date(existing.lastPaymentDate).getTime()) {
                    existing.lastPaymentDate = sTime;
                  }
                  allReceivedPayments.push({
                    id: `settled-${b.id}`,
                    billId: b.id,
                    billNumber: b.billNumber,
                    customerName: b.customerName,
                    customerPhone: b.customerPhone,
                    amount: b.totalAmount,
                    paymentMethod: 'cash',
                    notes: lang === 'hi' ? 'पूर्ण उधार चुकता (Full Settlement)' : 'Full Udhar Settled',
                    timestamp: sTime,
                    isUdharCollection: true,
                    isPadBill: isPad,
                  });
                }
              } else {
                // Direct Cash or UPI sale received at billing time — ALSO show in Collections!
                const directMethod = b.paymentMethod === 'upi' ? 'upi' : 'cash';
                existing.totalPaid += b.totalAmount;
                existing.directPaymentsCount += 1;

                if (!b.payments || b.payments.length === 0) {
                  existing.partPaymentsCount += 1;
                  existing.totalCollected += b.totalAmount;
                  if (directMethod === 'cash') {
                    existing.partPaymentCash += b.totalAmount;
                  } else {
                    existing.partPaymentUpi += b.totalAmount;
                  }
                  if (
                    !existing.lastPaymentDate ||
                    new Date(b.createdAt).getTime() > new Date(existing.lastPaymentDate).getTime()
                  ) {
                    existing.lastPaymentDate = b.createdAt;
                  }

                  allReceivedPayments.push({
                    id: `direct-${b.id}`,
                    billId: b.id,
                    billNumber: b.billNumber,
                    customerName: b.customerName || 'Cash Customer',
                    customerPhone: b.customerPhone,
                    amount: b.totalAmount,
                    paymentMethod: directMethod,
                    notes:
                      lang === 'hi'
                        ? `सीधी बिक्री पेमेंट (${directMethod.toUpperCase()} बिल)`
                        : `Direct Bill Payment (${directMethod.toUpperCase()})`,
                    timestamp: b.createdAt,
                    isUdharCollection: false,
                    isPadBill: false,
                  });
                }
              }

              customerMap.set(key, existing);
            });

            // MODE 1: DATE-WISE PAYMENTS (Latest payment on top, grouped under each Date header)
            if (collectionViewMode === 'datewise') {
              let filteredPayments = [...allReceivedPayments];

              if (collectionKindFilter === 'udhar') {
                filteredPayments = filteredPayments.filter((p) => p.isUdharCollection);
              } else if (collectionKindFilter === 'direct') {
                filteredPayments = filteredPayments.filter((p) => !p.isUdharCollection);
              }

              if (udharFilterQuery.trim()) {
                filteredPayments = filteredPayments.filter((p) => {
                  const d = new Date(p.timestamp);
                  const dateFormatted = d
                    .toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                    .toLowerCase();
                  return matchesSpaceInsensitive(
                    udharFilterQuery,
                    p.customerName,
                    p.customerPhone,
                    p.billNumber,
                    p.notes,
                    dateFormatted
                  );
                });
              }

              // Sort strictly by latest timestamp first (newest payment on top, oldest at bottom)
              filteredPayments.sort(
                (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
              );

              // Group by local calendar date (YYYY-MM-DD), preserving newest-date-first order
              const dateGroupsMap = new Map<
                string,
                {
                  dateKey: string;
                  dateObj: Date;
                  payments: ReceivedPaymentItem[];
                  totalAmount: number;
                }
              >();

              filteredPayments.forEach((pay) => {
                const d = new Date(pay.timestamp);
                const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
                  2,
                  '0'
                )}-${String(d.getDate()).padStart(2, '0')}`;

                const group = dateGroupsMap.get(dateKey) || {
                  dateKey,
                  dateObj: d,
                  payments: [],
                  totalAmount: 0,
                };
                group.payments.push(pay);
                group.totalAmount += pay.amount;
                dateGroupsMap.set(dateKey, group);
              });

              const dateGroups = Array.from(dateGroupsMap.values());

              const todayKey = (() => {
                const now = new Date();
                return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
                  now.getDate()
                ).padStart(2, '0')}`;
              })();

              const yesterdayKey = (() => {
                const yest = new Date(Date.now() - 86400000);
                return `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(
                  2,
                  '0'
                )}-${String(yest.getDate()).padStart(2, '0')}`;
              })();

              const formatGroupDateHeader = (dateKey: string, dateObj: Date) => {
                const formatted = dateObj.toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                });
                const weekday = dateObj.toLocaleDateString('en-IN', { weekday: 'short' });
                if (dateKey === todayKey) {
                  return lang === 'hi' ? `आज (Today) • ${formatted}` : `Today • ${formatted}`;
                }
                if (dateKey === yesterdayKey) {
                  return lang === 'hi'
                    ? `कल (Yesterday) • ${formatted}`
                    : `Yesterday • ${formatted}`;
                }
                return `${formatted} (${weekday})`;
              };

              const expandAllCollectionDates = () => setCollapsedCollectionDates({});
              const collapseAllCollectionDates = () => {
                const next: Record<string, boolean> = {};
                dateGroups.forEach((g) => {
                  next[g.dateKey] = true;
                });
                setCollapsedCollectionDates(next);
              };

              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1 gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>
                        {lang === 'hi'
                          ? 'तारीख अनुसार प्राप्त पेमेंट (Latest सबसे ऊपर)'
                          : 'Received Payments by Date (Latest First)'}
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-orange-600 dark:text-orange-400 font-extrabold flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-orange-500 inline-block" />
                        <span>{lang === 'hi' ? 'नारंगी = उधार वसूली' : 'Orange = Udhar'}</span>
                      </span>
                      {dateGroups.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={expandAllCollectionDates}
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-teal-400 transition"
                          >
                            {lang === 'hi' ? 'सब खोलें' : 'Expand All'}
                          </button>
                          <button
                            type="button"
                            onClick={collapseAllCollectionDates}
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
                          >
                            {lang === 'hi' ? 'सब बंद' : 'Collapse All'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {dateGroups.length === 0 ? (
                    <div className="bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center text-slate-400">
                      <Wallet className="w-8 h-8 mx-auto mb-2 opacity-40 text-teal-600" />
                      <p className="font-bold text-xs">
                        {lang === 'hi'
                          ? 'कोई पेमेंट रिकॉर्ड नहीं मिला। ऊपर "+ पेमेंट जमा करें" से जोड़ें।'
                          : 'No payment records found. Tap "+ Collect Pay" above to add.'}
                      </p>
                    </div>
                  ) : (
                    dateGroups.map((group) => {
                      const isCollapsed = Boolean(collapsedCollectionDates[group.dateKey]);
                      return (
                        <div
                          key={group.dateKey}
                          className="bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs"
                        >
                          {/* Distinct Collapsible Date Header Bar */}
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedCollectionDates((prev) => ({
                                ...prev,
                                [group.dateKey]: !prev[group.dateKey],
                              }))
                            }
                            className="w-full bg-gradient-to-r from-teal-800 to-slate-800 text-white px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Calendar className="w-4 h-4 text-teal-300 shrink-0" />
                              <span className="text-xs font-black tracking-wide truncate">
                                {formatGroupDateHeader(group.dateKey, group.dateObj)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[10px] font-bold bg-white/15 px-2 py-0.5 rounded-full text-teal-100">
                                {group.payments.length}{' '}
                                {lang === 'hi'
                                  ? 'पेमेंट'
                                  : group.payments.length === 1
                                  ? 'Payment'
                                  : 'Payments'}
                              </span>
                              <span className="text-xs font-black text-emerald-300 bg-black/25 px-2.5 py-0.5 rounded-lg">
                                +₹{group.totalAmount.toLocaleString('en-IN')}
                              </span>
                              {isCollapsed ? (
                                <ChevronDown className="w-4 h-4 text-teal-200" />
                              ) : (
                                <ChevronUp className="w-4 h-4 text-teal-200" />
                              )}
                            </div>
                          </button>

                          {/* All Payments Received on This Date (Sorted Latest Time First) */}
                          {!isCollapsed && (
                            <div className="p-2.5 space-y-2">
                              {group.payments.map((pay) => {
                                const custSummary = customerMap.get(
                                  pay.customerName.trim().toLowerCase()
                                );
                                const remainingCustomerDue = custSummary ? custSummary.totalDue : 0;

                                return (
                                  <div
                                    key={pay.id}
                                    onClick={() =>
                                      setSelectedLedgerCustomer({
                                        name: pay.customerName,
                                        phone: pay.customerPhone,
                                      })
                                    }
                                    className={`p-3 rounded-xl hover:shadow-sm cursor-pointer transition active:scale-99 flex items-start justify-between gap-2.5 group ${
                                      pay.isUdharCollection
                                        ? 'bg-orange-50/50 dark:bg-orange-950/30 border-2 border-orange-400 dark:border-orange-500 hover:border-orange-600 shadow-2xs'
                                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 hover:border-teal-500'
                                    }`}
                                  >
                                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                      <div
                                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition ${
                                          pay.isUdharCollection
                                            ? 'bg-orange-100 dark:bg-orange-900/70 text-orange-600 dark:text-orange-300 border border-orange-300 dark:border-orange-700'
                                            : 'bg-emerald-50 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400'
                                        }`}
                                      >
                                        <ArrowDownRight className="w-4 h-4" />
                                      </div>

                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <h4 className="font-black text-xs text-slate-900 dark:text-white truncate">
                                            {pay.customerName}
                                          </h4>
                                          <span
                                            className={`px-1.5 py-0.2 rounded text-[9px] font-black uppercase ${
                                              pay.paymentMethod === 'cash'
                                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                                : 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300'
                                            }`}
                                          >
                                            {pay.paymentMethod}
                                          </span>
                                          {pay.isUdharCollection ? (
                                            <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-orange-500 text-white shadow-2xs">
                                              {lang === 'hi' ? 'उधार वसूली' : 'UDHAR COLLECTION'}
                                            </span>
                                          ) : (
                                            <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                                              {lang === 'hi' ? 'सीधा बिल' : 'Direct Bill'}
                                            </span>
                                          )}
                                          {pay.isPadBill && (
                                            <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                                              PAD BILL
                                            </span>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap">
                                          <span className="font-extrabold text-slate-700 dark:text-slate-300">
                                            {new Date(pay.timestamp).toLocaleTimeString([], {
                                              hour: '2-digit',
                                              minute: '2-digit',
                                            })}
                                          </span>
                                          <span>•</span>
                                          <span
                                            className={`font-mono font-semibold ${
                                              pay.isUdharCollection
                                                ? 'text-orange-700 dark:text-orange-300'
                                                : 'text-blue-600 dark:text-blue-400'
                                            }`}
                                          >
                                            {pay.billNumber}
                                          </span>
                                        </div>

                                        {pay.notes && (
                                          <div
                                            className={`mt-1.5 px-2 py-1 rounded-lg text-[10px] font-bold flex items-start gap-1 ${
                                              pay.isUdharCollection
                                                ? 'bg-orange-100/80 dark:bg-orange-950/60 text-orange-950 dark:text-orange-200 border border-orange-200 dark:border-orange-800/80'
                                                : 'bg-slate-100 dark:bg-slate-700/60 text-slate-700 dark:text-slate-300'
                                            }`}
                                          >
                                            <span className="shrink-0">💬</span>
                                            <span className="break-words">{pay.notes}</span>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                                      <span
                                        className={`text-sm font-black block ${
                                          pay.isUdharCollection
                                            ? 'text-orange-600 dark:text-orange-400'
                                            : 'text-emerald-600 dark:text-emerald-400'
                                        }`}
                                      >
                                        +₹{pay.amount.toLocaleString('en-IN')}
                                      </span>
                                      {remainingCustomerDue > 0 ? (
                                        <span className="text-[9px] font-extrabold text-rose-600 dark:text-rose-400 block">
                                          {lang === 'hi' ? 'शेष बाकी:' : 'Bal Due:'} ₹
                                          {remainingCustomerDue.toLocaleString('en-IN')}
                                        </span>
                                      ) : (
                                        <span className="text-[9px] font-bold text-teal-600 dark:text-teal-400 block">
                                          {lang === 'hi' ? 'खाता क्लियर' : 'All Clear'}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              );
            }

            // MODE 2: CUSTOMER-WISE COLLECTION SUMMARY (Sorted by latest payment date first)
            let customerList = Array.from(customerMap.values());
            if (collectionKindFilter === 'udhar') {
              customerList = customerList.filter((c) => c.udharCollectionsCount > 0);
            } else if (collectionKindFilter === 'direct') {
              customerList = customerList.filter((c) => c.directPaymentsCount > 0);
            }

            if (udharFilterQuery.trim()) {
              customerList = customerList.filter((c) =>
                matchesSpaceInsensitive(
                  udharFilterQuery,
                  c.name,
                  c.phone,
                  c.latestPaymentNote
                )
              );
            }

            // Sort by latest payment date first (newest on top, oldest at bottom)
            customerList.sort(
              (a, b) =>
                new Date(b.lastPaymentDate).getTime() - new Date(a.lastPaymentDate).getTime()
            );

            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>
                      {lang === 'hi'
                        ? 'ग्राहक अनुसार कुल कलेक्शन (Latest सबसे ऊपर)'
                        : 'Customer Collection Summary (Latest First)'}
                    </span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-semibold">
                    {lang === 'hi' ? 'लेजर देखने हेतु टैप करें' : 'Tap card for full ledger'}
                  </span>
                </div>

                {customerList.length === 0 ? (
                  <div className="bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center text-slate-400">
                    <Wallet className="w-8 h-8 mx-auto mb-2 opacity-40 text-teal-600" />
                    <p className="font-bold text-xs">
                      {lang === 'hi' ? 'कोई कलेक्शन रिकॉर्ड नहीं मिला।' : 'No collection records found.'}
                    </p>
                  </div>
                ) : (
                  customerList.map((cust, idx) => (
                    <div
                      key={idx}
                      onClick={() => setSelectedLedgerCustomer({ name: cust.name, phone: cust.phone })}
                      className={`p-3.5 bg-white dark:bg-slate-800 rounded-2xl shadow-2xs hover:shadow-md cursor-pointer transition active:scale-99 space-y-2.5 group ${
                        cust.udharCollectionsCount > 0
                          ? 'border-2 border-orange-400 dark:border-orange-500 hover:border-orange-600'
                          : 'border border-slate-200 dark:border-slate-700/80 hover:border-teal-500'
                      }`}
                    >
                      {/* Customer Info & Prominent Collected Amount */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-black text-sm group-hover:scale-105 transition ${
                              cust.udharCollectionsCount > 0
                                ? 'bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300'
                                : 'bg-teal-50 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300'
                            }`}
                          >
                            <User className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="font-black text-sm text-slate-900 dark:text-white truncate">
                                {cust.name}
                              </h4>
                              {cust.udharCollectionsCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-orange-500 text-white">
                                  {lang === 'hi' ? 'उधार वसूली' : 'Udhar Jama'}: ₹
                                  {cust.udharCollectionsTotal.toLocaleString('en-IN')}
                                </span>
                              )}
                              {cust.pendingBillsCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                                  {cust.pendingBillsCount} {lang === 'hi' ? 'बिल बकाया' : 'due'}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {cust.phone && <span className="font-semibold">{cust.phone}</span>}
                              {cust.phone && <span>•</span>}
                              <span>
                                {cust.partPaymentsCount > 0
                                  ? `${cust.partPaymentsCount} ${lang === 'hi' ? 'पेमेंट जमा' : 'payments'}`
                                  : `${cust.billsCount} ${lang === 'hi' ? 'बिल कटे' : 'bills'}`}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Prominent Collection Amount */}
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 uppercase block tracking-wider">
                            {lang === 'hi' ? 'कुल जमा (Collected)' : 'Total Collected'}
                          </span>
                          <span className="text-base font-black text-emerald-600 dark:text-emerald-400 block">
                            ₹{cust.totalCollected.toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>

                      {/* Latest Remark if present */}
                      {cust.latestPaymentNote && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-orange-50/70 dark:bg-orange-950/40 border border-orange-200/70 dark:border-orange-800/60 text-[10px] font-bold text-orange-900 dark:text-orange-200 flex items-center gap-1.5">
                          <span>📝</span>
                          <span className="truncate">{cust.latestPaymentNote}</span>
                        </div>
                      )}

                      {/* Payment Details & Due Balance Strip */}
                      <div className="p-2 bg-slate-50 dark:bg-slate-900/60 rounded-xl flex items-center justify-between text-[11px] gap-2">
                        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          <span className="px-1.5 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 rounded">
                            Cash: ₹{cust.partPaymentCash.toLocaleString('en-IN')}
                          </span>
                          <span className="px-1.5 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 rounded">
                            UPI: ₹{cust.partPaymentUpi.toLocaleString('en-IN')}
                          </span>
                        </div>

                        <div className="text-right shrink-0">
                          {cust.totalDue > 0 ? (
                            <span className="text-[10px] font-black text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-md">
                              {lang === 'hi' ? 'बाकी:' : 'Due:'} ₹{cust.totalDue.toLocaleString('en-IN')}
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                              <CheckCircle className="w-3 h-3" />
                              <span>All Clear</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Footer Action: Tap to view ledger & date */}
                      <div className="flex items-center justify-between text-[10px] pt-1 text-slate-400 dark:text-slate-500">
                        <span>
                          {cust.lastPaymentDate
                            ? `${lang === 'hi' ? 'अंतिम जमा' : 'Last Payment'}: ${new Date(
                                cust.lastPaymentDate
                              ).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })} • ${new Date(cust.lastPaymentDate).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : ''}
                        </span>

                        <span className="font-extrabold text-teal-600 dark:text-teal-400 flex items-center gap-0.5 group-hover:underline">
                          <BookOpen className="w-3 h-3" />
                          <span>{lang === 'hi' ? 'खाता लेजर खोलें →' : 'View Full Ledger →'}</span>
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* 3. STOCK VALUATION REPORT */}
      {activeReportTab === 'stock' && (
        <div className="space-y-3">
          {/* Stock Metrics Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-2xs space-y-3">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
              Godown Stock Valuation (माल का कुल मूल्य)
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg border border-slate-100 dark:border-slate-700/60">
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">Total Boxes (कुल बॉक्स)</span>
                <span className="text-base font-black text-slate-900 dark:text-white mt-0.5 block">{totalGodownCartons} Boxes</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg border border-slate-100 dark:border-slate-700/60">
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">Total Ladi (कुल लड़ी)</span>
                <span className="text-base font-black text-slate-900 dark:text-white mt-0.5 block">{totalGodownPieces.toLocaleString('en-IN')} Ladi</span>
              </div>
              <div className="bg-blue-50 dark:bg-blue-950/40 p-2.5 rounded-lg border border-blue-100 dark:border-blue-900/50">
                <span className="text-[10px] font-bold text-blue-800 dark:text-blue-300 uppercase block">Purchase Cost</span>
                <span className="text-base font-black text-blue-950 dark:text-blue-100 mt-0.5 block">₹{Math.round(totalStockPurchaseCost).toLocaleString('en-IN')}</span>
              </div>
              <div className="bg-emerald-50 dark:bg-emerald-950/40 p-2.5 rounded-lg border border-emerald-100 dark:border-emerald-900/50">
                <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase block">Selling Value</span>
                <span className="text-base font-black text-emerald-950 dark:text-emerald-100 mt-0.5 block">₹{Math.round(totalStockSaleValue).toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="p-3 bg-gradient-to-r from-emerald-600 to-teal-700 rounded-xl text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-emerald-100 uppercase">Potential Godown Profit</span>
                <div className="text-lg font-black mt-0.5">
                  ₹{Math.round(totalStockSaleValue - totalStockPurchaseCost).toLocaleString('en-IN')}
                </div>
              </div>
              <span className="text-xs font-extrabold bg-white/20 px-2 py-1 rounded">
                +{(((totalStockSaleValue - totalStockPurchaseCost) / (totalStockPurchaseCost || 1)) * 100).toFixed(1)}%
              </span>
            </div>
          </div>

          {/* Product-wise Stock Table */}
          <div className="space-y-1.5">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide block px-1">
              Product-wise Inventory Breakdown
            </span>
            <div className="space-y-1.5">
              {products.map((p) => {
                const { cartons, loosePieces } = decomposePieces(p.totalPieces, p.packSize);
                const costPerPiece = p.purchaseRateCarton / (p.packSize || 1);
                const totalCost = p.totalPieces * costPerPiece;
                return (
                  <div
                    key={p.id}
                    className="p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-extrabold text-slate-900 dark:text-white truncate">{p.name}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Pack: 1 Box = {p.packSize} Ladi • {cartons} Box + {loosePieces} Ladi
                      </div>
                    </div>
                    <div className="text-right pl-2">
                      <div className="font-bold text-slate-900 dark:text-white">{p.totalPieces} Ladi</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">₹{Math.round(totalCost)} cost</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
        </motion.div>
      </AnimatePresence>
        </>
      )}

      {/* CUSTOMER LEDGER MODAL */}
      {selectedLedgerCustomer && (
        <CustomerLedgerModal
          isOpen={Boolean(selectedLedgerCustomer)}
          onClose={() => setSelectedLedgerCustomer(null)}
          customerName={selectedLedgerCustomer.name}
          customerPhone={selectedLedgerCustomer.phone}
          bills={bills}
          onOpenPartPayment={(targetBill, name, phone) => {
            setActivePaymentTarget({
              bill: targetBill,
              customerName: name,
              customerPhone: phone,
            });
          }}
          onViewBill={onViewBill}
          lang={lang}
        />
      )}

      {/* PART PAYMENT COLLECTION MODAL */}
      {activePaymentTarget && (
        <PartPaymentModal
          isOpen={Boolean(activePaymentTarget)}
          onClose={() => setActivePaymentTarget(null)}
          bill={activePaymentTarget.bill}
          customerName={activePaymentTarget.customerName}
          customerPhone={activePaymentTarget.customerPhone}
          bills={bills}
          onRecordPayment={(payment) => {
            if (onRecordPartPayment) {
              onRecordPartPayment(payment);
            }
            setActivePaymentTarget(null);
            setSelectedLedgerCustomer(null);
          }}
          onSettleUdhar={onSettleUdhar}
          lang={lang}
        />
      )}

      {/* PAYMENT MODE BREAKDOWN POP-UP MODAL (CASH / UPI / UDHAR / JAMA) */}
      {selectedBreakdownMode && (
        <PaymentModeDetailModal
          isOpen={Boolean(selectedBreakdownMode)}
          mode={selectedBreakdownMode}
          onClose={() => setSelectedBreakdownMode(null)}
          bills={bills}
          lang={lang}
          onViewBill={onViewBill}
          onOpenCustomerLedger={(name, phone) => {
            setSelectedLedgerCustomer({ name, phone });
          }}
          onOpenPartPayment={(bill, name, phone) => {
            setActivePaymentTarget({
              bill,
              customerName: name,
              customerPhone: phone,
            });
          }}
          onSwitchReportTab={(tab) => {
            setIsStoreKhataDetailOpen(false);
            setActiveReportTab(tab);
          }}
        />
      )}

      {/* TOTAL RECEIVED PAYMENTS & DAY-WISE NET AFTER EXPENSE POP-UP MODAL */}
      <TotalCollectionDetailModal
        isOpen={isTotalCollectionDetailOpen}
        onClose={() => setIsTotalCollectionDetailOpen(false)}
        bills={bills}
        expenses={expenses}
        lang={lang}
        onOpenCustomerLedger={(name, phone) => {
          setSelectedLedgerCustomer({ name, phone });
        }}
      />
    </div>
  );
};
