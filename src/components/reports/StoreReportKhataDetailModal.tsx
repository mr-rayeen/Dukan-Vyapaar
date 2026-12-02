import React, { useState, useMemo } from 'react';
import { Bill, Expense } from '../../types';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import { getLocalDateKey, formatDateGroupHeader } from '../../utils/dateUtils';
import { getNetContraCashDelta, getStoredPaymentTransfers } from '../../utils/storage';
import { InfoTooltipBubble } from '../common/InfoTooltipBubble';
import {
  X,
  ArrowLeft,
  FileText,
  ReceiptText,
  Calendar,
  Search,
  ExternalLink,
  User,
  BookOpen,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { BreakdownMode } from './PaymentModeDetailModal';

interface StoreReportKhataDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  bills: Bill[];
  expenses: Expense[];
  lang: 'hi' | 'en';
  isFullPage?: boolean;
  initialScope?: 'this_month' | 'all_time';
  onViewBill?: (bill: Bill) => void;
  onOpenCustomerLedger?: (name: string, phone?: string) => void;
  onOpenBreakdownMode?: (mode: BreakdownMode) => void;
}

export const StoreReportKhataDetailModal: React.FC<StoreReportKhataDetailModalProps> = ({
  isOpen,
  onClose,
  bills,
  expenses,
  lang,
  isFullPage = true,
  initialScope = 'this_month',
  onViewBill,
  onOpenCustomerLedger,
  onOpenBreakdownMode,
}) => {
  const [scope, setScope] = useState<'this_month' | 'all_time'>(initialScope);
  const [activeTab, setActiveTab] = useState<'overview' | 'daywise' | 'bills'>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});

  React.useEffect(() => {
    setCollapsedDates({});
  }, [activeTab, scope]);

  const currentMonthInfo = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const monthNameHi = now.toLocaleDateString('hi-IN', { month: 'long', year: 'numeric' });
    const monthNameEn = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    return { year, month, monthNameHi, monthNameEn };
  }, []);

  const isInThisMonth = (isoStr?: string) => {
    if (!isoStr) return false;
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return false;
    return (
      d.getFullYear() === currentMonthInfo.year &&
      d.getMonth() === currentMonthInfo.month
    );
  };

  // Filter bills & expenses based on selected scope (This Month vs All Time)
  const scopedBills = useMemo(() => {
    if (scope === 'all_time') return bills;
    return bills.filter((b) => isInThisMonth(b.createdAt));
  }, [bills, scope, currentMonthInfo]);

  const scopedExpenses = useMemo(() => {
    if (scope === 'all_time') return expenses;
    return expenses.filter((e) => isInThisMonth(e.date || e.createdAt));
  }, [expenses, scope, currentMonthInfo]);

  const metrics = useMemo(() => {
    let totalSales = 0;
    let appBillsSales = 0;
    let appBillsCount = 0;
    let padBillsSales = 0;
    let padBillsCount = 0;

    let directCashTotal = 0;
    let directCashCount = 0;
    let directUpiTotal = 0;
    let directUpiCount = 0;

    let udharBilledTotal = 0;
    let udharPendingDue = 0;
    let udharPendingCount = 0;
    let udharRecoveredCash = 0;
    let udharRecoveredUpi = 0;

    // Day-wise map
    const dayMap = new Map<
      string,
      {
        dateKey: string;
        dateObj: Date;
        billedSales: number;
        billsCount: number;
        directCashUpi: number;
        udharRecovered: number;
        totalCollected: number;
        udharNewDue: number;
        expenseTotal: number;
        expensesCount: number;
        dayBills: Bill[];
      }
    >();

    const getOrInitDay = (iso: string) => {
      const d = new Date(iso);
      const validDate = isNaN(d.getTime()) ? new Date() : d;
      const dateKey = `${validDate.getFullYear()}-${String(
        validDate.getMonth() + 1
      ).padStart(2, '0')}-${String(validDate.getDate()).padStart(2, '0')}`;
      const existing = dayMap.get(dateKey);
      if (existing) return existing;
      const created = {
        dateKey,
        dateObj: validDate,
        billedSales: 0,
        billsCount: 0,
        directCashUpi: 0,
        udharRecovered: 0,
        totalCollected: 0,
        udharNewDue: 0,
        expenseTotal: 0,
        expensesCount: 0,
        dayBills: [] as Bill[],
      };
      dayMap.set(dateKey, created);
      return created;
    };

    scopedBills.forEach((b) => {
      totalSales += b.totalAmount;
      const isPad = Boolean(b.isOldPadBill || b.noStockDeduction);
      if (isPad) {
        padBillsSales += b.totalAmount;
        padBillsCount += 1;
      } else {
        appBillsSales += b.totalAmount;
        appBillsCount += 1;
      }

      const billDay = getOrInitDay(b.createdAt);
      billDay.billedSales += b.totalAmount;
      billDay.billsCount += 1;
      billDay.dayBills.push(b);

      if (b.paymentMethod === 'cash') {
        directCashTotal += b.totalAmount;
        directCashCount += 1;
        billDay.directCashUpi += b.totalAmount;
        billDay.totalCollected += b.totalAmount;
      } else if (b.paymentMethod === 'upi') {
        directUpiTotal += b.totalAmount;
        directUpiCount += 1;
        billDay.directCashUpi += b.totalAmount;
        billDay.totalCollected += b.totalAmount;
      } else if (b.paymentMethod === 'udhar') {
        udharBilledTotal += b.totalAmount;
        const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
        const due = Math.max(0, b.totalAmount - paid);
        if (!b.isUdharPaid && due > 0) {
          udharPendingDue += due;
          udharPendingCount += 1;
          billDay.udharNewDue += due;
        }
      }
    });

    // Also include Udhar recoveries that occurred within the selected scope (even if bill was from an earlier month)
    bills.forEach((b) => {
      if (b.payments && b.payments.length > 0) {
        b.payments.forEach((p) => {
          const pTime = p.createdAt || p.date || b.updatedAt || b.createdAt;
          if (scope === 'this_month' && !isInThisMonth(pTime)) return;
          const payDay = getOrInitDay(pTime);
          payDay.udharRecovered += p.amount;
          payDay.totalCollected += p.amount;
          if (p.paymentMethod === 'upi') {
            udharRecoveredUpi += p.amount;
          } else {
            udharRecoveredCash += p.amount;
          }
        });
      } else if (b.paymentMethod === 'udhar' && b.isUdharPaid) {
        const sTime = b.updatedAt || b.createdAt;
        if (scope === 'this_month' && !isInThisMonth(sTime)) return;
        const payDay = getOrInitDay(sTime);
        payDay.udharRecovered += b.totalAmount;
        payDay.totalCollected += b.totalAmount;
        udharRecoveredCash += b.totalAmount;
      }
    });

    let totalExpenses = 0;
    let cashExpenses = 0;
    let upiExpenses = 0;
    scopedExpenses.forEach((e) => {
      totalExpenses += e.amount;
      if (e.paymentMethod === 'upi') {
        upiExpenses += e.amount;
      } else {
        cashExpenses += e.amount;
      }
      const expDay = getOrInitDay(e.date || e.createdAt);
      expDay.expenseTotal += e.amount;
      expDay.expensesCount += 1;
    });

    const allTransfers = getStoredPaymentTransfers();
    const scopedTransfers =
      scope === 'all_time'
        ? allTransfers
        : allTransfers.filter((t) => isInThisMonth(t.createdAt));
    const contraCashDelta = getNetContraCashDelta(scopedTransfers);

    const totalCashReceived = directCashTotal + udharRecoveredCash + contraCashDelta;
    const totalUpiReceived = directUpiTotal + udharRecoveredUpi - contraCashDelta;
    const totalUdharRecovered = udharRecoveredCash + udharRecoveredUpi;
    const totalMoneyCollected = totalCashReceived + totalUpiReceived;
    const netCollectionAfterExpenses = totalMoneyCollected - totalExpenses;
    const netSalesAfterExpenses = totalSales - totalExpenses;

    const dayList = Array.from(dayMap.values())
      .map((d) => {
        d.dayBills.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        return d;
      })
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));

    return {
      totalSales,
      appBillsSales,
      appBillsCount,
      padBillsSales,
      padBillsCount,
      directCashTotal,
      directCashCount,
      directUpiTotal,
      directUpiCount,
      udharBilledTotal,
      udharPendingDue,
      udharPendingCount,
      udharRecoveredCash,
      udharRecoveredUpi,
      totalUdharRecovered,
      totalCashReceived,
      totalUpiReceived,
      totalMoneyCollected,
      totalExpenses,
      cashExpenses,
      upiExpenses,
      netCollectionAfterExpenses,
      netSalesAfterExpenses,
      dayList,
    };
  }, [scopedBills, scopedExpenses, bills, scope, currentMonthInfo]);

  const filteredBills = useMemo(() => {
    const sorted = [...scopedBills].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (!searchQuery.trim()) return sorted;
    return sorted.filter((b) => {
      const dateHeader = formatDateGroupHeader(getLocalDateKey(b.createdAt), lang);
      return matchesSpaceInsensitive(
        searchQuery,
        b.customerName,
        b.customerPhone,
        b.billNumber,
        b.paymentMethod,
        dateHeader
      );
    });
  }, [scopedBills, searchQuery, lang]);

  // Group filteredBills by Date
  const billDateGroups = useMemo(() => {
    const groups: { dateKey: string; totalAmount: number; items: Bill[] }[] = [];
    const map = new Map<string, { dateKey: string; totalAmount: number; items: Bill[] }>();
    filteredBills.forEach((b) => {
      const dKey = getLocalDateKey(b.createdAt);
      let grp = map.get(dKey);
      if (!grp) {
        grp = { dateKey: dKey, totalAmount: 0, items: [] };
        map.set(dKey, grp);
        groups.push(grp);
      }
      grp.items.push(b);
      grp.totalAmount += b.totalAmount;
    });
    return groups;
  }, [filteredBills]);

  if (!isOpen) return null;

  const activeDateKeys =
    activeTab === 'daywise'
      ? metrics.dayList.map((d) => d.dateKey)
      : activeTab === 'bills'
      ? billDateGroups.map((g) => g.dateKey)
      : [];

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
    activeDateKeys.forEach((k) => {
      next[k] = true;
    });
    setCollapsedDates(next);
  };

  const content = (
    <div
      className={
        isFullPage
          ? 'space-y-3.5 pb-28 animate-in fade-in duration-150'
          : 'w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]'
      }
      onClick={(e) => e.stopPropagation()}
    >
      {/* Full-Page Top Navigation Bar */}
      {isFullPage && (
        <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3 shadow-2xs">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 bg-slate-100 dark:bg-slate-700/70 px-3 py-2 rounded-xl active:scale-95 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{lang === 'hi' ? 'रिपोर्ट्स पर वापस' : 'Back to Reports'}</span>
          </button>

          {/* Scope Switcher: This Month vs All Time */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setScope('this_month')}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition ${
                scope === 'this_month'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {lang === 'hi' ? 'इस महीने (This Month)' : 'This Month'}
            </button>
            <button
              type="button"
              onClick={() => setScope('all_time')}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition ${
                scope === 'all_time'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {lang === 'hi' ? 'पूरा खाता (All Time)' : 'All Time'}
            </button>
          </div>
        </div>
      )}

      {/* Top Banner */}
      <div
        className={`bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-4 text-white shrink-0 ${
          isFullPage ? 'rounded-2xl shadow-md' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-300">
                {scope === 'this_month'
                  ? lang === 'hi'
                    ? `इस महीने का दुकान खाता (${currentMonthInfo.monthNameHi})`
                    : `Store Khata Report — This Month (${currentMonthInfo.monthNameEn})`
                  : lang === 'hi'
                  ? 'दुकान हिसाब-किताब संपूर्ण विवरण (All Time)'
                  : 'Store Reports & Khata Full Summary (All Time)'}
              </span>
              <InfoTooltipBubble
                titleHi="दुकान हिसाब-किताब (Store Khata Report)"
                titleEn="Store Khata Report Summary"
                descHi="यहाँ चुने गए समय (इस महीने या पूरे समय) की कुल बिलिंग, नकद/UPI वसूली, बाकी उधार और दुकान खर्च का पूरा निचोड़ एक साथ दिखता है।"
                descEn="Shows complete business summary for the selected period including total billed sales, cash/UPI collected, pending Udhar, and shop expenses."
                lang={lang}
                variant="light"
                align="left"
              />
            </div>
            <h3 className="text-2xl font-black tracking-tight mt-0.5">
              ₹{metrics.totalSales.toLocaleString('en-IN')}
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {scopedBills.length} {lang === 'hi' ? 'कुल बिल' : 'Total Bills'} •{' '}
              {lang === 'hi' ? 'कुल वसूली:' : 'Collected:'} ₹
              {metrics.totalMoneyCollected.toLocaleString('en-IN')} •{' '}
              {lang === 'hi' ? 'खर्च:' : 'Exp:'} ₹
              {metrics.totalExpenses.toLocaleString('en-IN')}
            </p>
          </div>

          {!isFullPage && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Net Cash-in-Hand Highlight */}
        <div className="mt-3 p-2.5 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-emerald-300 uppercase">
                {lang === 'hi'
                  ? 'खर्च काटकर शुद्ध जमा राशि (Net Collection)'
                  : 'Net Collection (After All Expenses)'}
              </span>
              <InfoTooltipBubble
                titleHi="खर्च काटकर शुद्ध जमा राशि (Net Collection)"
                titleEn="Net Collection After Expenses"
                descHi="गल्ले व बैंक में आई कुल पेमेंट (नकद बिल + UPI बिल + उधार वसूली) में से दुकान के खर्च घटाने के बाद आपके हाथ में बची असली रकम।"
                descEn="Actual money remaining in hand/bank calculated as Total Money Collected (Direct Cash/UPI + Udhar Recovered) minus Shop Expenses."
                lang={lang}
                variant="light"
                align="left"
              />
            </div>
            <span className="text-[10px] text-slate-300 block mt-0.5">
              ₹{metrics.totalMoneyCollected.toLocaleString('en-IN')} (जमा) - ₹
              {metrics.totalExpenses.toLocaleString('en-IN')} (खर्च)
            </span>
          </div>
          <span className="text-lg font-black text-emerald-400">
            ₹{metrics.netCollectionAfterExpenses.toLocaleString('en-IN')}
          </span>
        </div>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-3 gap-1.5 mt-3 p-1 bg-black/30 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition ${
              activeTab === 'overview'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {lang === 'hi' ? 'पूरा हिसाब' : 'Full Khata'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('daywise')}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition ${
              activeTab === 'daywise'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {lang === 'hi' ? 'तारीख अनुसार' : 'Day-wise'} ({metrics.dayList.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bills')}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition ${
              activeTab === 'bills'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {lang === 'hi' ? 'सभी बिल' : 'All Bills'} ({scopedBills.length})
          </button>
        </div>
      </div>

      {/* Body */}
      <div className={isFullPage ? 'space-y-3 text-xs' : 'flex-1 overflow-y-auto p-3.5 space-y-3 text-xs'}>
        {activeTab === 'overview' && (
          <>
            {/* 1. Sales Split: App Bills vs Old Pad Bills */}
            <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-2xl p-3.5 space-y-2.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 uppercase flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>
                    {lang === 'hi' ? 'कुल बिलिंग विवरण (Total Billed)' : 'Total Billed Sales Breakdown'}
                  </span>
                  <InfoTooltipBubble
                    titleHi="कुल बिलिंग विवरण (Total Billed Sales)"
                    titleEn="Total Billed Sales Breakdown"
                    descHi="इसमें आपकी दुकान के सारे बिल (नकद, UPI और उधार) शामिल हैं — चाहे वह ऐप से स्टॉक काटकर बने हों या पुराने पैड के उधार बिल हों।"
                    descEn="Total value of all invoices created (Cash, UPI, and Udhar), split between regular App Sale Bills and Old Pad Udhar Bills."
                    lang={lang}
                    align="left"
                  />
                </span>
                <span className="font-black text-slate-900 dark:text-white">
                  ₹{metrics.totalSales.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold text-slate-500">
                      {lang === 'hi' ? 'ऐप बिक्री बिल (App Bills)' : 'App Sale Bills'}
                    </span>
                    <InfoTooltipBubble
                      titleHi="ऐप बिक्री बिल (App Sale Bills)"
                      titleEn="Regular App Sale Bills"
                      descHi="वे बिल जो सामान्य बिलिंग से बनाए गए हैं और जिनसे गोदाम का स्टॉक (Inventory) अपने आप घटा है।"
                      descEn="Standard sale bills created in the app that automatically deduct items from your godown inventory."
                      lang={lang}
                      align="left"
                    />
                  </div>
                  <span className="text-sm font-black text-slate-900 dark:text-white block mt-0.5">
                    ₹{metrics.appBillsSales.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-slate-400 font-semibold">
                    {metrics.appBillsCount} {lang === 'hi' ? 'बिल' : 'Bills'}
                  </span>
                </div>

                <div className="bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                      <BookOpen className="w-3 h-3" />
                      <span>{lang === 'hi' ? 'पैड उधार बिल (Old Pad)' : 'Old Pad Udhar Bills'}</span>
                    </span>
                    <InfoTooltipBubble
                      titleHi="पुराना पैड उधार बिल (Old Pad Bills)"
                      titleEn="Old Pad Udhar Bills"
                      descHi="पहले से कागज़ के पैड पर बिक चुके माल के उधार बिल, जिन्हें सिर्फ उधार वसूली ट्रैक करने के लिए जोड़ा गया है (इनसे स्टॉक दोबारा नहीं कटता)।"
                      descEn="Paper-pad credit bills added only to track customer dues without deducting inventory stock again."
                      lang={lang}
                      align="right"
                    />
                  </div>
                  <span className="text-sm font-black text-amber-900 dark:text-amber-200 block mt-0.5">
                    ₹{metrics.padBillsSales.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold">
                    {metrics.padBillsCount} {lang === 'hi' ? 'पैड बिल' : 'Pad Bills'}
                  </span>
                </div>
              </div>
            </div>

            {/* 2. Payment Modes Grid (Tap any card to open its detailed breakdown) */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* CASH */}
              <div
                onClick={() => {
                  if (onOpenBreakdownMode) {
                    if (!isFullPage) onClose();
                    onOpenBreakdownMode('cash');
                  }
                }}
                className="text-left p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 hover:border-emerald-500 cursor-pointer transition space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black text-emerald-800 dark:text-emerald-300 uppercase flex items-center gap-1">
                    <span>{lang === 'hi' ? 'कुल नकद (CASH)' : 'TOTAL CASH'}</span>
                    <InfoTooltipBubble
                      titleHi="कुल नकद (Total Cash Received)"
                      titleEn="Total Cash Received"
                      descHi="सीधे नकद बिलों की पेमेंट और उधार खाते से नकद (Cash) में हुई वसूली का कुल जोड़।"
                      descEn="Sum of direct Cash sale bills plus Udhar credit payments collected in Cash."
                      lang={lang}
                      align="left"
                    />
                  </span>
                  <ExternalLink className="w-3 h-3 text-emerald-600" />
                </div>
                <div className="text-base font-black text-emerald-700 dark:text-emerald-400">
                  ₹{metrics.totalCashReceived.toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-emerald-800/80 dark:text-emerald-300/80 font-semibold space-y-0.5">
                  <div>
                    {lang === 'hi' ? 'सीधे बिल:' : 'Direct:'} ₹
                    {metrics.directCashTotal.toLocaleString('en-IN')}
                  </div>
                  <div>
                    {lang === 'hi' ? 'उधार वसूली:' : 'Udhar Jama:'} ₹
                    {metrics.udharRecoveredCash.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* UPI */}
              <div
                onClick={() => {
                  if (onOpenBreakdownMode) {
                    if (!isFullPage) onClose();
                    onOpenBreakdownMode('upi');
                  }
                }}
                className="text-left p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 hover:border-blue-500 cursor-pointer transition space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black text-blue-800 dark:text-blue-300 uppercase flex items-center gap-1">
                    <span>{lang === 'hi' ? 'कुल ऑनलाइन (UPI)' : 'TOTAL UPI'}</span>
                    <InfoTooltipBubble
                      titleHi="कुल ऑनलाइन (Total UPI Received)"
                      titleEn="Total UPI Online Received"
                      descHi="QR कोड या UPI से सीधे बिलों पर आई पेमेंट और उधार खाते में UPI से जमा हुई राशि का कुल जोड़।"
                      descEn="Sum of direct UPI sale bills plus Udhar credit payments received via UPI / QR scan."
                      lang={lang}
                      align="right"
                    />
                  </span>
                  <ExternalLink className="w-3 h-3 text-blue-600" />
                </div>
                <div className="text-base font-black text-blue-700 dark:text-blue-400">
                  ₹{metrics.totalUpiReceived.toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-blue-800/80 dark:text-blue-300/80 font-semibold space-y-0.5">
                  <div>
                    {lang === 'hi' ? 'सीधे बिल:' : 'Direct:'} ₹
                    {metrics.directUpiTotal.toLocaleString('en-IN')}
                  </div>
                  <div>
                    {lang === 'hi' ? 'उधार वसूली:' : 'Udhar Jama:'} ₹
                    {metrics.udharRecoveredUpi.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* PENDING UDHAR */}
              <div
                onClick={() => {
                  if (onOpenBreakdownMode) {
                    if (!isFullPage) onClose();
                    onOpenBreakdownMode('udhar');
                  }
                }}
                className="text-left p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 hover:border-amber-500 cursor-pointer transition space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black text-amber-800 dark:text-amber-300 uppercase flex items-center gap-1">
                    <span>{lang === 'hi' ? 'बाकी उधार (UDHAR DUE)' : 'PENDING UDHAR'}</span>
                    <InfoTooltipBubble
                      titleHi="बाकी उधार (Pending Udhar Due)"
                      titleEn="Pending Udhar Balance"
                      descHi="ग्राहकों पर बकाया वह उधार रकम जो अभी तक वसूल नहीं हुई है (कुल उधार बिल में से जमा किश्तें घटाकर)।"
                      descEn="Remaining unpaid credit balance still due from customers after subtracting any partial payments."
                      lang={lang}
                      align="left"
                    />
                  </span>
                  <ExternalLink className="w-3 h-3 text-amber-600" />
                </div>
                <div className="text-base font-black text-amber-700 dark:text-amber-400">
                  ₹{metrics.udharPendingDue.toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-amber-800/80 dark:text-amber-300/80 font-semibold">
                  {metrics.udharPendingCount}{' '}
                  {lang === 'hi' ? 'उधार बिल बकाया' : 'Pending Udhar Bills'}
                </div>
              </div>

              {/* UDHAR JAMA */}
              <div
                onClick={() => {
                  if (onOpenBreakdownMode) {
                    if (!isFullPage) onClose();
                    onOpenBreakdownMode('jama');
                  }
                }}
                className="text-left p-3 rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 hover:border-teal-500 cursor-pointer transition space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black text-teal-800 dark:text-teal-300 uppercase flex items-center gap-1">
                    <span>{lang === 'hi' ? 'उधार वसूली (JAMA)' : 'UDHAR RECOVERED'}</span>
                    <InfoTooltipBubble
                      titleHi="उधार वसूली (Udhar Recovered / Jama)"
                      titleEn="Udhar Credit Recovered"
                      descHi="ग्राहकों के पुराने या नए उधार बिलों में से किश्तों या पूर्ण भुगतान के रूप में वसूल हुई कुल रकम।"
                      descEn="Total money collected from customers against their Udhar bills (partial installments + full settlements)."
                      lang={lang}
                      align="right"
                    />
                  </span>
                  <ExternalLink className="w-3 h-3 text-teal-600" />
                </div>
                <div className="text-base font-black text-teal-700 dark:text-teal-400">
                  ₹{metrics.totalUdharRecovered.toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-teal-800/80 dark:text-teal-300/80 font-semibold">
                  Cash: ₹{metrics.udharRecoveredCash.toLocaleString('en-IN')} • UPI: ₹
                  {metrics.udharRecoveredUpi.toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {/* 3. Expenses & Net Balance Summary Card */}
            <div className="bg-rose-50/60 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/80 rounded-2xl p-3.5 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-rose-800 dark:text-rose-300 uppercase flex items-center gap-1.5">
                  <ReceiptText className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'hi' ? 'दुकान खर्च (Shop Expenses)' : 'Total Shop Expenses'}
                  </span>
                  <InfoTooltipBubble
                    titleHi="दुकान खर्च (Shop Expenses)"
                    titleEn="Total Shop Expenses"
                    descHi="दुकान के रोज़मर्रा के खर्च (जैसे चाय-पानी, भाड़ा, बिजली, मज़दूरी आदि) जो इस अवधि में दर्ज किए गए हैं।"
                    descEn="Daily store operational expenses (transport, tea, electricity, labor, etc.) recorded during this period."
                    lang={lang}
                    align="left"
                  />
                </span>
                <span className="text-sm font-black text-rose-600 dark:text-rose-400">
                  -₹{metrics.totalExpenses.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 font-semibold">
                <span>
                  {scopedExpenses.length} {lang === 'hi' ? 'खर्च एंट्री' : 'Expense Entries'}
                </span>
                <span>
                  Cash Exp: ₹{metrics.cashExpenses.toLocaleString('en-IN')} • UPI Exp: ₹
                  {metrics.upiExpenses.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="pt-2 border-t border-rose-200/80 dark:border-rose-800/60 flex items-center justify-between">
                <span className="font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                  <span>
                    {lang === 'hi'
                      ? 'खर्च काटकर शुद्ध बिक्री (Net Sales - Exp):'
                      : 'Net Billed Sales After Expense:'}
                  </span>
                  <InfoTooltipBubble
                    titleHi="खर्च काटकर शुद्ध बिक्री (Net Sales - Expense)"
                    titleEn="Net Billed Sales After Expense"
                    descHi="कुल बिलिंग राशि (Total Sales) में से दुकान के कुल खर्च घटाने के बाद बची शुद्ध बिक्री राशि।"
                    descEn="Total billed sales amount minus total shop expenses for the selected period."
                    lang={lang}
                    align="left"
                  />
                </span>
                <span className="font-black text-sm text-emerald-700 dark:text-emerald-400">
                  ₹{metrics.netSalesAfterExpenses.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </>
        )}

        {activeTab === 'daywise' && (
          <div className="space-y-2.5">
            {metrics.dayList.length > 0 && (
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                  <span>
                    {lang === 'hi'
                      ? 'तारीख अनुसार हिसाब (टैप कर खोलें/बंद करें)'
                      : 'Day-wise Khata (Tap to expand/collapse)'}
                  </span>
                  <InfoTooltipBubble
                    titleHi="तारीख अनुसार हिसाब (Day-wise Khata)"
                    titleEn="Day-wise Khata Breakdown"
                    descHi="हर तारीख की कुल बिलिंग, उस दिन आई कुल पेमेंट और उस दिन का खर्च काटकर बची शुद्ध रकम यहाँ तारीख-वार दिखती है।"
                    descEn="Shows each date's total billed sales, money collected, daily expenses deducted, and net balance."
                    lang={lang}
                    align="left"
                  />
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={expandAllDates}
                    className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition"
                  >
                    {lang === 'hi' ? 'सब खोलें' : 'Expand All'}
                  </button>
                  <button
                    type="button"
                    onClick={collapseAllDates}
                    className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
                  >
                    {lang === 'hi' ? 'सब बंद' : 'Collapse All'}
                  </button>
                </div>
              </div>
            )}

            {metrics.dayList.length === 0 ? (
              <div className="p-8 text-center text-slate-400 font-bold bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
                {lang === 'hi' ? 'इस अवधि में कोई रिकॉर्ड उपलब्ध नहीं है।' : 'No daily records found in this period.'}
              </div>
            ) : (
              metrics.dayList.map((day) => {
                const netDayCollection = day.totalCollected - day.expenseTotal;
                const isCollapsed = Boolean(collapsedDates[day.dateKey]);
                return (
                  <div
                    key={day.dateKey}
                    className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => toggleDateCollapse(day.dateKey)}
                      className="w-full bg-slate-900 text-white px-3 py-2 flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Calendar className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                        <span className="font-black text-xs truncate">
                          {formatDateGroupHeader(day.dateKey, lang)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-bold bg-white/15 px-2 py-0.5 rounded-full">
                          {day.billsCount} {lang === 'hi' ? 'बिल' : 'Bills'}
                        </span>
                        {isCollapsed ? (
                          <ChevronDown className="w-4 h-4 text-indigo-200" />
                        ) : (
                          <ChevronUp className="w-4 h-4 text-indigo-200" />
                        )}
                      </div>
                    </button>

                    <div className="p-3 space-y-2">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-slate-50 dark:bg-slate-900/70 p-2 rounded-xl">
                          <span className="text-[9px] font-bold text-slate-500 block uppercase">
                            {lang === 'hi' ? 'कुल बिलिंग' : 'Billed Sales'}
                          </span>
                          <span className="font-black text-xs text-slate-900 dark:text-white">
                            ₹{day.billedSales.toLocaleString('en-IN')}
                          </span>
                        </div>

                        <div className="bg-emerald-50/70 dark:bg-emerald-950/40 p-2 rounded-xl">
                          <span className="text-[9px] font-bold text-emerald-700 dark:text-emerald-300 block uppercase">
                            {lang === 'hi' ? 'पेमेंट आई' : 'Collected'}
                          </span>
                          <span className="font-black text-xs text-emerald-700 dark:text-emerald-400">
                            +₹{day.totalCollected.toLocaleString('en-IN')}
                          </span>
                        </div>

                        <div className="bg-rose-50/70 dark:bg-rose-950/40 p-2 rounded-xl">
                          <span className="text-[9px] font-bold text-rose-700 dark:text-rose-300 block uppercase">
                            {lang === 'hi' ? 'दिन का खर्च' : 'Day Expense'}
                          </span>
                          <span className="font-black text-xs text-rose-600 dark:text-rose-400">
                            -₹{day.expenseTotal.toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-700/70 text-[11px]">
                        <span className="font-bold text-slate-600 dark:text-slate-300">
                          {lang === 'hi'
                            ? 'खर्च काटकर उस दिन की शुद्ध पेमेंट:'
                            : 'Net Collection After Day Expense:'}
                        </span>
                        <span
                          className={`font-black text-xs px-2 py-0.5 rounded-lg ${
                            netDayCollection >= 0
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                              : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          ₹{netDayCollection.toLocaleString('en-IN')}
                        </span>
                      </div>

                      {/* Collapsible list of bills inside this day */}
                      {!isCollapsed && day.dayBills.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-700/60 space-y-1.5">
                          {day.dayBills.map((b) => (
                            <div
                              key={b.id}
                              onClick={() => {
                                if (onViewBill) {
                                  if (!isFullPage) onClose();
                                  onViewBill(b);
                                }
                              }}
                              className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700 hover:border-indigo-400 cursor-pointer transition flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-black text-xs text-slate-900 dark:text-white truncate">
                                    {b.customerName || 'Cash Customer'}
                                  </span>
                                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 uppercase">
                                    {b.paymentMethod}
                                  </span>
                                </div>
                                <span className="text-[10px] text-slate-500">
                                  {new Date(b.createdAt).toLocaleTimeString('en-IN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}{' '}
                                  • {b.billNumber}
                                </span>
                              </div>
                              <span className="font-black text-xs text-slate-900 dark:text-white shrink-0">
                                ₹{b.totalAmount.toLocaleString('en-IN')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'bills' && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    lang === 'hi'
                      ? 'ग्राहक नाम, बिल नं या तारीख खोजें...'
                      : 'Search customer, bill #, or date...'
                  }
                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-7 py-1.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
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

              {billDateGroups.length > 0 && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={expandAllDates}
                    className="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition"
                  >
                    {lang === 'hi' ? 'सब खोलें' : 'Expand'}
                  </button>
                  <button
                    type="button"
                    onClick={collapseAllDates}
                    className="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
                  >
                    {lang === 'hi' ? 'सब बंद' : 'Collapse'}
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {billDateGroups.map((group) => {
                const isCollapsed = Boolean(collapsedDates[group.dateKey]);
                return (
                  <div
                    key={group.dateKey}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-900/50 shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => toggleDateCollapse(group.dateKey)}
                      className="w-full bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white px-3.5 py-2 flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Calendar className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                        <span className="text-xs font-black tracking-wide truncate">
                          {formatDateGroupHeader(group.dateKey, lang)}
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
                          <ChevronDown className="w-4 h-4 text-indigo-200" />
                        ) : (
                          <ChevronUp className="w-4 h-4 text-indigo-200" />
                        )}
                      </div>
                    </button>

                    {!isCollapsed && (
                      <div className="p-2 space-y-2">
                        {group.items.map((b) => (
                          <div
                            key={b.id}
                            onClick={() => {
                              if (onViewBill) {
                                if (!isFullPage) onClose();
                                onViewBill(b);
                              }
                            }}
                            className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-indigo-500 cursor-pointer transition flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (onOpenCustomerLedger) {
                                      if (!isFullPage) onClose();
                                      onOpenCustomerLedger(
                                        b.customerName || 'Cash Customer',
                                        b.customerPhone
                                      );
                                    }
                                  }}
                                  className="font-black text-xs text-slate-900 dark:text-white hover:text-indigo-600 hover:underline flex items-center gap-1"
                                >
                                  <User className="w-3 h-3 text-indigo-500" />
                                  <span>{b.customerName || 'Cash Customer'}</span>
                                </button>
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 uppercase">
                                  {b.paymentMethod}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {new Date(b.createdAt).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}{' '}
                                • {b.billNumber}
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <span className="font-black text-xs text-slate-900 dark:text-white block">
                                ₹{b.totalAmount.toLocaleString('en-IN')}
                              </span>
                              {b.paymentMethod === 'udhar' && !b.isUdharPaid && (
                                <span className="text-[9px] font-bold text-rose-600 block">
                                  Due: ₹
                                  {Math.max(
                                    0,
                                    b.totalAmount - (b.paidAmount || 0)
                                  ).toLocaleString('en-IN')}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (isFullPage) {
    return content;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      {content}
    </div>
  );
};
